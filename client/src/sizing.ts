// Turn a dollar amount and a price into the exact leg sizes and price limits
// the program takes. Sizes round down to whole base lots, and price limits
// round to the tick that is no looser than the requested slippage.
import {
  baseUnitsToBaseLotsWithMarketParams,
  orderPriceUsdToTicksWithMarketParams,
  Side as PhoenixSide,
  ticksToUsdWithMarketParams,
} from "@ellipsis-labs/rise";

import type { CloseLegInput, OpenLegInput, Side } from "./basket";
import type { Market } from "./phoenix";

const BPS = 10_000;

const params = (m: Market) => ({ tickSize: m.tickSize, baseLotsDecimals: m.baseLotsDecimals });

function checkBps(slippageBps: number): void {
  if (!Number.isInteger(slippageBps) || slippageBps < 0 || slippageBps >= BPS) {
    throw new Error(`slippageBps must be a whole number from 0 to 9999, got ${slippageBps}`);
  }
}

/**
 * Worst acceptable price for a buy or sell, `slippageBps` away from
 * `priceUsd`, in ticks. Buys round down and sells round up.
 */
export function limitPriceInTicks(
  market: Market,
  orderSide: "buy" | "sell",
  priceUsd: number,
  slippageBps: number,
): bigint {
  checkBps(slippageBps);
  const factor = orderSide === "buy" ? 1 + slippageBps / BPS : 1 - slippageBps / BPS;
  const side = orderSide === "buy" ? PhoenixSide.Bid : PhoenixSide.Ask;
  return BigInt(orderPriceUsdToTicksWithMarketParams(priceUsd * factor, params(market), side));
}

/** Base lots for `notionalUsd` at `priceUsd`, rounded down. */
export function baseLotsForNotional(market: Market, notionalUsd: number, priceUsd: number): bigint {
  if (!(notionalUsd > 0) || !(priceUsd > 0)) {
    throw new Error("notionalUsd and priceUsd must be positive");
  }
  return BigInt(baseUnitsToBaseLotsWithMarketParams(notionalUsd / priceUsd, params(market)));
}

export interface SizeLegInput {
  market: Market;
  side: Side;
  /** Position value in USD (margin x leverage for this leg). */
  notionalUsd: number;
  /** Reference price, usually the mid. */
  priceUsd: number;
  slippageBps: number;
}

/** Size one leg. Throws if the amount is below one base lot. */
export function sizeLeg(input: SizeLegInput): OpenLegInput {
  const numBaseLots = baseLotsForNotional(input.market, input.notionalUsd, input.priceUsd);
  if (numBaseLots === 0n) {
    throw new Error(`${input.market.symbol}: $${input.notionalUsd} is below one base lot`);
  }
  const orderSide = input.side === "long" ? "buy" : "sell";
  return {
    market: input.market,
    side: input.side,
    numBaseLots,
    limitPriceInTicks: limitPriceInTicks(input.market, orderSide, input.priceUsd, input.slippageBps),
  };
}

/** Close limit for a position: selling a long, or buying back a short. */
export function closeLeg(
  market: Market,
  positionSide: Side,
  priceUsd: number,
  slippageBps: number,
): CloseLegInput {
  const orderSide = positionSide === "long" ? "sell" : "buy";
  return { market, limitPriceInTicks: limitPriceInTicks(market, orderSide, priceUsd, slippageBps) };
}

export function ticksToUsd(market: Market, ticks: bigint): number {
  return ticksToUsdWithMarketParams(ticks, params(market));
}
