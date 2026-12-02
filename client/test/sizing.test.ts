import { address } from "@solana/kit";
import { describe, expect, it } from "vitest";

import { baseLotsForNotional, closeLeg, limitPriceInTicks, sizeLeg, ticksToUsd, type Market } from "../src";

// Shaped like Phoenix's SOL market: tick 100 quote lots per base lot, 2 base-lot
// decimals, so 1 tick = $0.01 and 1 base lot = 0.01 SOL.
const SOL: Market = {
  symbol: "SOL",
  orderbook: address("CByKdU5zCv8Z6Wf99nv7AbfXiLk1fCptyhAkq7cTJgAD"),
  spline: address("4NQqRHeBdLx9rcyNUoAfHkFmpk28JDNcAEmdMiTviYsn"),
  tickSize: 100n,
  baseLotsDecimals: 2,
};

describe("baseLotsForNotional", () => {
  it("rounds down to whole base lots", () => {
    // $100 at $150 = 0.6666 SOL -> 66 lots of 0.01.
    expect(baseLotsForNotional(SOL, 100, 150)).toBe(66n);
  });

  it("is exact when the amount divides evenly", () => {
    expect(baseLotsForNotional(SOL, 150, 150)).toBe(100n);
  });

  it("rejects zero or negative inputs", () => {
    expect(() => baseLotsForNotional(SOL, 0, 150)).toThrow();
    expect(() => baseLotsForNotional(SOL, 100, -1)).toThrow();
  });
});

describe("limitPriceInTicks", () => {
  it("puts a buy limit above the price and a sell limit below", () => {
    const mid = limitPriceInTicks(SOL, "buy", 150, 0);
    expect(limitPriceInTicks(SOL, "buy", 150, 100)).toBeGreaterThan(mid);
    expect(limitPriceInTicks(SOL, "sell", 150, 100)).toBeLessThan(mid);
  });

  it("never loosens the requested slippage when rounding", () => {
    // 1% around $123.457: buy limit $124.69157 rounds down, sell $122.22243 rounds up.
    expect(ticksToUsd(SOL, limitPriceInTicks(SOL, "buy", 123.457, 100))).toBeCloseTo(124.69, 6);
    expect(ticksToUsd(SOL, limitPriceInTicks(SOL, "sell", 123.457, 100))).toBeCloseTo(122.23, 6);
  });

  it("rejects slippage outside 0..9999 bps", () => {
    expect(() => limitPriceInTicks(SOL, "buy", 150, -1)).toThrow();
    expect(() => limitPriceInTicks(SOL, "buy", 150, 10_000)).toThrow();
    expect(() => limitPriceInTicks(SOL, "buy", 150, 0.5)).toThrow();
  });
});

describe("sizeLeg and closeLeg", () => {
  it("a long buys with a limit above the price", () => {
    const leg = sizeLeg({ market: SOL, side: "long", notionalUsd: 300, priceUsd: 150, slippageBps: 200 });
    expect(leg.numBaseLots).toBe(200n);
    expect(ticksToUsd(SOL, leg.limitPriceInTicks)).toBeCloseTo(153, 6);
  });

  it("a short sells with a limit below the price", () => {
    const leg = sizeLeg({ market: SOL, side: "short", notionalUsd: 300, priceUsd: 150, slippageBps: 200 });
    expect(leg.numBaseLots).toBe(200n);
    expect(ticksToUsd(SOL, leg.limitPriceInTicks)).toBeCloseTo(147, 6);
  });

  it("rejects an amount below one base lot", () => {
    expect(() =>
      sizeLeg({ market: SOL, side: "long", notionalUsd: 1, priceUsd: 150, slippageBps: 50 }),
    ).toThrow(/below one base lot/);
  });

  it("closing a long sells (limit below), closing a short buys (limit above)", () => {
    expect(ticksToUsd(SOL, closeLeg(SOL, "long", 150, 200).limitPriceInTicks)).toBeCloseTo(147, 6);
    expect(ticksToUsd(SOL, closeLeg(SOL, "short", 150, 200).limitPriceInTicks)).toBeCloseTo(153, 6);
  });
});
