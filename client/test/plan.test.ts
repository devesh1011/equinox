import type { ExchangeMarketSnapshot, ExchangeSnapshotView } from "@ellipsis-labs/rise";
import { address } from "@solana/kit";
import { describe, expect, it } from "vitest";

import {
  activeMarkets,
  averageFillPrice,
  fetchMarketStats,
  fetchOrderBook,
  limitPriceInTicks,
  marketTermsFromSnapshot,
  maxBasketLeverage,
  midPrice,
  planBasket,
  type Market,
  type MarketTerms,
  type OrderBook,
  type PlanLegInput,
} from "../src";

// Shaped like Phoenix's SOL market: 1 tick = $0.01, 1 base lot = 0.01 SOL.
const SOL: Market = {
  symbol: "SOL",
  orderbook: address("CByKdU5zCv8Z6Wf99nv7AbfXiLk1fCptyhAkq7cTJgAD"),
  spline: address("4NQqRHeBdLx9rcyNUoAfHkFmpk28JDNcAEmdMiTviYsn"),
  tickSize: 100n,
  baseLotsDecimals: 2,
};
const ETH: Market = { ...SOL, symbol: "ETH", orderbook: address("So11111111111111111111111111111111111111112") };
const TERMS: MarketTerms = { takerFee: 0.00035, maxLeverage: 25, maxBaseLots: 1_000_000n, maintenanceRatio: 0.02 };

// Bid 99.9 / ask 100.1, so the mid is 100.
const BOOK: OrderBook = {
  bids: [
    [99.9, 2],
    [99.5, 10],
  ],
  asks: [
    [100.1, 2],
    [100.5, 10],
  ],
};

const leg = (patch: Partial<PlanLegInput> = {}): PlanLegInput => ({
  market: SOL,
  terms: TERMS,
  side: "long",
  weight: 100,
  book: BOOK,
  ...patch,
});

describe("order book math", () => {
  it("mid is halfway between the best bid and ask", () => {
    expect(midPrice(BOOK)).toBe(100);
    expect(midPrice({ bids: [], asks: BOOK.asks })).toBeNull();
  });

  it("walks levels for the average fill price", () => {
    expect(averageFillPrice(BOOK.asks, 1)).toBeCloseTo(100.1);
    // 2 at 100.1 + 2 at 100.5 = 401.2 / 4
    expect(averageFillPrice(BOOK.asks, 4)).toBeCloseTo(100.3);
    expect(averageFillPrice(BOOK.asks, 12)).toBeCloseTo((2 * 100.1 + 10 * 100.5) / 12);
  });

  it("returns null when the book is too thin", () => {
    expect(averageFillPrice(BOOK.asks, 12.01)).toBeNull();
  });

  it("reads Phoenix's order book endpoint", async () => {
    const fakeFetch = (async (url: string) => {
      expect(url).toBe("https://api.test/v1/view/orderbook/SOL");
      return new Response(JSON.stringify({ symbol: "SOL", bids: BOOK.bids, asks: BOOK.asks, mid: 100 }));
    }) as typeof fetch;
    expect(await fetchOrderBook("SOL", "https://api.test", fakeFetch)).toEqual(BOOK);
  });
});

describe("planBasket", () => {
  it("sizes a long leg and prices it against the asks", () => {
    // $100 × 2 = $200 at mid 100 -> 2 SOL = 200 lots, filled at 100.1.
    const plan = planBasket({ amountUsd: 100, leverage: 2, slippageBps: 50, legs: [leg()] });
    const [l] = plan.legs;
    expect(l.numBaseLots).toBe(200n);
    expect(l.fillPrice).toBeCloseTo(100.1);
    expect(l.notionalUsd).toBeCloseTo(200.2);
    expect(l.impactUsd).toBeCloseTo(0.2);
    expect(l.impactBps).toBeCloseTo(10);
    expect(l.feeUsd).toBeCloseTo(200.2 * 0.00035);
    expect(l.maintenanceUsd).toBeCloseTo(200.2 * 0.02);
    expect(l.issue).toBeNull();
    expect(plan.orders).toEqual([
      { market: SOL, side: "long", numBaseLots: 200n, limitPriceInTicks: limitPriceInTicks(SOL, "buy", 100, 50) },
    ]);
  });

  it("prices a short leg against the bids and sells at the limit", () => {
    const plan = planBasket({ amountUsd: 100, leverage: 2, slippageBps: 50, legs: [leg({ side: "short" })] });
    expect(plan.legs[0].fillPrice).toBeCloseTo(99.9);
    expect(plan.orders![0].limitPriceInTicks).toBe(limitPriceInTicks(SOL, "sell", 100, 50));
  });

  it("splits by weight and adds up the totals", () => {
    const plan = planBasket({
      amountUsd: 100,
      leverage: 1,
      slippageBps: 50,
      legs: [leg({ weight: 60 }), leg({ market: ETH, side: "short", weight: 40, funding8h: 0.001 })],
    });
    expect(plan.legs.map((l) => l.numBaseLots)).toEqual([60n, 40n]);
    expect(plan.longUsd).toBeCloseTo(0.6 * 100.1);
    expect(plan.shortUsd).toBeCloseTo(0.4 * 99.9);
    expect(plan.notionalUsd).toBeCloseTo(plan.longUsd + plan.shortUsd);
    // A short receives positive funding: -0.001 × 3 × $39.96.
    expect(plan.fundingPerDayUsd).toBeCloseTo(-0.001 * 3 * 0.4 * 99.9);
    expect(plan.equityUsd).toBeCloseTo(100 - plan.feesUsd - plan.impactUsd);
    expect(plan.liquidationMove).toBeCloseTo((plan.equityUsd - plan.maintenanceUsd) / plan.notionalUsd);
    expect(plan.orders).toHaveLength(2);
  });

  it("flags each kind of leg problem and withholds the orders", () => {
    const issue = (patch: Partial<PlanLegInput>, amountUsd = 100, leverage = 2, slippageBps = 50) =>
      planBasket({ amountUsd, leverage, slippageBps, legs: [leg(patch)] });

    expect(issue({ book: { bids: [], asks: [] } }).legs[0].issue).toBe("no-price");
    expect(issue({}, 0.4, 2).legs[0].issue).toBe("below-minimum"); // $0.80 < one 0.01 SOL lot at $100
    expect(issue({ terms: { ...TERMS, maxBaseLots: 100n } }).legs[0].issue).toBe("above-maximum");
    expect(issue({}, 1000, 2).legs[0].issue).toBe("thin-book"); // 20 SOL > 12 on the asks
    // 10 SOL fills at 100.42 on average: 42 bps from the mid, over a 20 bps limit.
    const slipped = issue({}, 500, 2, 20);
    expect(slipped.legs[0].issue).toBe("slippage");
    expect(slipped.orders).toBeNull();
  });

  it("sets the leverage limit for the whole basket, as Phoenix's cross margin does", () => {
    const noFee = (maxLeverage: number) => ({ ...TERMS, takerFee: 0, maxLeverage });
    // 50% at 40× and 50% at 10×: 1 / (0.5/40 + 0.5/10) = 16×, above the 10× leg's own limit.
    expect(maxBasketLeverage([{ weight: 50, terms: noFee(40) }, { weight: 50, terms: noFee(10) }])).toBeCloseTo(16);
    // The taker fee comes out of the margin first, so one 25× market tops out just under 25×.
    expect(maxBasketLeverage([{ weight: 100, terms: TERMS }])).toBeCloseTo(1 / (1 / 25 + 0.00035));

    // SOL at 25× and ETH at 5×, half each: about 8.3× for the basket.
    const legs = [leg({ weight: 50 }), leg({ market: ETH, weight: 50, terms: { ...TERMS, maxLeverage: 5 } })];
    const at = (leverage: number) => planBasket({ amountUsd: 10, leverage, slippageBps: 50, legs });
    expect(at(5).maxLeverage).toBeCloseTo(1 / (0.5 * (1 / 25 + 0.00035) + 0.5 * (1 / 5 + 0.00035)));

    const ok = at(8); // over ETH's own 5×, within the basket's limit
    expect(ok.overLeveraged).toBe(false);
    expect(ok.orders).toHaveLength(2);
    expect(ok.initialMarginUsd).toBeCloseTo(ok.legs[0].notionalUsd / 25 + ok.legs[1].notionalUsd / 5);

    const over = at(10);
    expect(over.overLeveraged).toBe(true);
    expect(over.legs.every((l) => l.issue === null)).toBe(true);
    expect(over.orders).toBeNull();
  });

  it("rejects malformed baskets", () => {
    const plan = (legs: PlanLegInput[]) => () => planBasket({ amountUsd: 100, leverage: 1, slippageBps: 50, legs });
    expect(plan([])).toThrow("1 to 6 legs");
    expect(plan([leg({ weight: 50 }), leg({ weight: 50 })])).toThrow("once");
    expect(plan([leg({ weight: 90 })])).toThrow("add up to 100");
  });
});

describe("market stats", () => {
  it("converts Phoenix's percent funding rates to fractions", async () => {
    const fakeFetch = (async () =>
      new Response(
        JSON.stringify({ markets: [{ symbol: "AAPL", mark_price: 350.79, eight_hour_funding_rate: 0.0049 }] }),
      )) as unknown as typeof fetch;
    const stats = await fetchMarketStats("https://api.test", fakeFetch);
    expect(stats.get("AAPL")!.markPrice).toBe(350.79);
    expect(stats.get("AAPL")!.funding8h).toBeCloseTo(0.000049);
  });
});

describe("markets from the snapshot", () => {
  const snapshotMarket = (symbol: string, patch: Partial<ExchangeMarketSnapshot> = {}) =>
    ({
      symbol,
      assetId: 1,
      marketStatus: "active",
      marketPubkey: "CByKdU5zCv8Z6Wf99nv7AbfXiLk1fCptyhAkq7cTJgAD",
      splinePubkey: "4NQqRHeBdLx9rcyNUoAfHkFmpk28JDNcAEmdMiTviYsn",
      tickSize: 100,
      baseLotsDecimals: 2,
      takerFee: 0.00035,
      isolatedOnly: false,
      leverageTiers: [{ maxLeverage: 20, maxSizeBaseLots: 5000n, limitOrderRiskFactor: 10000 }],
      riskFactors: { maintenance: 50, maintenanceBps: 5000 },
      ...patch,
    }) as unknown as ExchangeMarketSnapshot;

  it("leaves out isolated-only and inactive markets", () => {
    const snapshot = {
      markets: [
        snapshotMarket("SOL"),
        snapshotMarket("GOLD", { isolatedOnly: true }),
        snapshotMarket("OLD", { marketStatus: "closed" } as Partial<ExchangeMarketSnapshot>),
      ],
    } as unknown as ExchangeSnapshotView;
    expect([...activeMarkets(snapshot).keys()]).toEqual(["SOL"]);
  });

  it("derives maintenance margin from the factor and max leverage", () => {
    // Phoenix: maintenance = notional / max leverage × maintenance factor = 1/20 × 50%.
    expect(marketTermsFromSnapshot(snapshotMarket("NVDA"))).toEqual({
      takerFee: 0.00035,
      maxLeverage: 20,
      maxBaseLots: 5000n,
      maintenanceRatio: 0.025,
    });
  });
});
