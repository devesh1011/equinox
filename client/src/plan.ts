// Plan a basket open from live order books: the exact size and price limit of
// each leg, plus the preview figures (price impact, fees, funding, margin).
// The orders it returns go straight into `buildOpenInstruction`.
import type { OpenLegInput, Side } from "./basket";
import { MAX_LEGS } from "./generated";
import { PHOENIX_API_URL, type Market, type MarketTerms } from "./phoenix";
import { baseLotsForNotional, sizeLeg } from "./sizing";

/** One price level: price in USD, size in base units. */
export type Level = readonly [price: number, size: number];

/** An order book, best level first on each side. */
export interface OrderBook {
  bids: Level[];
  asks: Level[];
}

export async function fetchOrderBook(
  symbol: string,
  apiUrl: string = PHOENIX_API_URL,
  fetchImpl: typeof fetch = fetch,
): Promise<OrderBook> {
  const response = await fetchImpl(`${apiUrl}/v1/view/orderbook/${encodeURIComponent(symbol)}`);
  if (!response.ok) throw new Error(`Phoenix order book ${symbol}: HTTP ${response.status}`);
  const body = (await response.json()) as { bids?: Level[] | null; asks?: Level[] | null };
  return { bids: body.bids ?? [], asks: body.asks ?? [] };
}

export function midPrice(book: OrderBook): number | null {
  const bid = book.bids[0]?.[0];
  const ask = book.asks[0]?.[0];
  return bid && ask ? (bid + ask) / 2 : null;
}

/** Average price to take `baseUnits` from `levels`, or null if the book is too thin. */
export function averageFillPrice(levels: readonly Level[], baseUnits: number): number | null {
  let left = baseUnits;
  let cost = 0;
  for (const [price, size] of levels) {
    const take = Math.min(left, size);
    cost += take * price;
    left -= take;
    if (left <= baseUnits * 1e-12) return cost / baseUnits;
  }
  return null;
}

export interface PlanLegInput {
  market: Market;
  terms: MarketTerms;
  side: Side;
  /** Share of the basket in percent; weights must add up to 100. */
  weight: number;
  book: OrderBook;
  /** Funding per 8 hours as a fraction of notional; positive means longs pay. */
  funding8h?: number;
}

export interface PlanInput {
  /** USDC deposited as the basket's margin. */
  amountUsd: number;
  leverage: number;
  /** Worst price move accepted on any leg, from the mid. */
  slippageBps: number;
  legs: PlanLegInput[];
}

/** Why a leg can't open as planned. */
export type LegIssue =
  | "no-price" // the book has no bid or no ask
  | "below-minimum" // smaller than one base lot
  | "above-maximum" // larger than the smallest leverage tier allows
  | "thin-book" // not enough depth to fill
  | "slippage"; // the fill would move the price past the slippage limit

export interface PlannedLeg {
  symbol: string;
  side: Side;
  weight: number;
  /** Target value: amount × leverage × weight. */
  targetUsd: number;
  numBaseLots: bigint;
  baseUnits: number;
  mid: number | null;
  /** Expected average fill price from the current book. */
  fillPrice: number | null;
  /** Value at the expected fill price (at the mid if the book is too thin). */
  notionalUsd: number;
  /** Cost of the fill against the mid, in USD. */
  impactUsd: number;
  impactBps: number;
  feeUsd: number;
  maintenanceUsd: number;
  /** Funding per day in USD; positive means the leg pays. */
  fundingPerDayUsd: number;
  issue: LegIssue | null;
  /** The order for `buildOpenInstruction`, or null if the leg has an issue. */
  order: OpenLegInput | null;
}

export interface BasketPlan {
  legs: PlannedLeg[];
  notionalUsd: number;
  longUsd: number;
  shortUsd: number;
  impactUsd: number;
  feesUsd: number;
  fundingPerDayUsd: number;
  maintenanceUsd: number;
  /** Phoenix's initial margin for the whole basket: each leg's value over its market's max leverage. */
  initialMarginUsd: number;
  /** The most leverage these legs and weights allow; see `maxBasketLeverage`. */
  maxLeverage: number;
  /**
   * True when the initial margin is more than the margin left after fees and
   * price impact, so Phoenix would reject the open. `orders` is then null.
   */
  overLeveraged: boolean;
  /** Margin left once the basket is open: the amount minus fees and price impact. */
  equityUsd: number;
  /**
   * How far every leg can move against the basket, as a fraction, before
   * equity falls to maintenance margin and the basket can be liquidated.
   */
  liquidationMove: number;
  /** Every leg's order, in leg order, once no leg has an issue and the basket isn't over-leveraged; otherwise null. */
  orders: OpenLegInput[] | null;
}

const BPS = 10_000;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/**
 * The most leverage a basket with these weights can open at.
 *
 * Phoenix checks margin across the whole account: the sum of each position's
 * value over its market's max leverage must stay within the collateral left
 * after the taker fee. With amount A, leverage L and weights w (fractions),
 * that is A·L·Σ w·(1/maxLeverage + fee) ≤ A, so L ≤ 1 / Σ w·(1/maxLeverage + fee).
 * A high-leverage leg makes room for a low-leverage one. Price impact also
 * uses up margin, so `planBasket` checks the real figures as well.
 */
export function maxBasketLeverage(legs: readonly { weight: number; terms: MarketTerms }[]): number {
  const perDollar = sum(legs.map((l) => (l.weight / 100) * (1 / l.terms.maxLeverage + l.terms.takerFee)));
  return perDollar > 0 ? 1 / perDollar : 0;
}

function checkInput(input: PlanInput): void {
  const { legs } = input;
  if (legs.length < 1 || legs.length > MAX_LEGS) throw new Error(`a basket has 1 to ${MAX_LEGS} legs`);
  if (new Set(legs.map((l) => l.market.symbol)).size !== legs.length) throw new Error("each market can appear once");
  if (Math.abs(sum(legs.map((l) => l.weight)) - 100) > 1e-9) throw new Error("leg weights must add up to 100");
  if (legs.some((l) => !(l.weight > 0))) throw new Error("every leg needs a positive weight");
  if (!(input.amountUsd > 0) || !(input.leverage > 0)) throw new Error("amount and leverage must be positive");
}

function planLeg(leg: PlanLegInput, input: PlanInput): PlannedLeg {
  const { market, terms, side, weight, book } = leg;
  const targetUsd = (input.amountUsd * input.leverage * weight) / 100;
  const mid = midPrice(book);
  const base = {
    symbol: market.symbol,
    side,
    weight,
    targetUsd,
    mid,
    fillPrice: null,
    impactUsd: 0,
    impactBps: 0,
  };
  const empty = { numBaseLots: 0n, baseUnits: 0, notionalUsd: 0, feeUsd: 0, maintenanceUsd: 0, fundingPerDayUsd: 0 };
  if (mid === null) return { ...base, ...empty, issue: "no-price", order: null };

  const numBaseLots = baseLotsForNotional(market, targetUsd, mid);
  const baseUnits = Number(numBaseLots) / 10 ** market.baseLotsDecimals;
  const fillPrice = numBaseLots > 0n ? averageFillPrice(side === "long" ? book.asks : book.bids, baseUnits) : null;
  const notionalUsd = baseUnits * (fillPrice ?? mid);
  const impactUsd = fillPrice === null ? 0 : Math.abs(fillPrice - mid) * baseUnits;
  const impactBps = fillPrice === null ? 0 : (Math.abs(fillPrice - mid) / mid) * BPS;
  const sized = {
    ...base,
    numBaseLots,
    baseUnits,
    fillPrice,
    notionalUsd,
    impactUsd,
    impactBps,
    feeUsd: notionalUsd * terms.takerFee,
    maintenanceUsd: notionalUsd * terms.maintenanceRatio,
    fundingPerDayUsd: (side === "long" ? 1 : -1) * (leg.funding8h ?? 0) * 3 * notionalUsd,
  };

  const issue: LegIssue | null =
    numBaseLots === 0n
      ? "below-minimum"
      : numBaseLots > terms.maxBaseLots
        ? "above-maximum"
        : fillPrice === null
          ? "thin-book"
          : impactBps > input.slippageBps
            ? "slippage"
            : null;
  const order =
    issue === null ? sizeLeg({ market, side, notionalUsd: targetUsd, priceUsd: mid, slippageBps: input.slippageBps }) : null;
  return { ...sized, issue, order };
}

/** Plan a basket open. Throws on malformed input; leg-level problems are reported per leg. */
export function planBasket(input: PlanInput): BasketPlan {
  checkInput(input);
  const legs = input.legs.map((leg) => planLeg(leg, input));
  const initialMarginUsd = sum(legs.map((l, i) => l.notionalUsd / input.legs[i].terms.maxLeverage));
  const notionalUsd = sum(legs.map((l) => l.notionalUsd));
  const longUsd = sum(legs.filter((l) => l.side === "long").map((l) => l.notionalUsd));
  const impactUsd = sum(legs.map((l) => l.impactUsd));
  const feesUsd = sum(legs.map((l) => l.feeUsd));
  const maintenanceUsd = sum(legs.map((l) => l.maintenanceUsd));
  const equityUsd = input.amountUsd - feesUsd - impactUsd;
  const overLeveraged = initialMarginUsd > equityUsd;
  const orders = !overLeveraged && legs.every((l) => l.order) ? legs.map((l) => l.order!) : null;
  return {
    legs,
    notionalUsd,
    longUsd,
    shortUsd: notionalUsd - longUsd,
    impactUsd,
    feesUsd,
    fundingPerDayUsd: sum(legs.map((l) => l.fundingPerDayUsd)),
    maintenanceUsd,
    initialMarginUsd,
    maxLeverage: maxBasketLeverage(input.legs),
    overLeveraged,
    equityUsd,
    liquidationMove: notionalUsd > 0 ? Math.max(0, (equityUsd - maintenanceUsd) / notionalUsd) : 1,
    orders,
  };
}
