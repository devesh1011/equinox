import { describe, expect, it } from "vitest";

import view from "./fixtures/trader-view-basket0.json";
import { parseTraderView, totalPnl } from "../src";

// Captured from mainnet on 2026-12-02: basket 0 of the deploy wallet, long
// 0.04 SOL and short 0.001 ETH opened by scripts/mainnet-round-trip.ts.
describe("parseTraderView", () => {
  const v = parseTraderView(view as Parameters<typeof parseTraderView>[0]);

  it("reads collateral as base units", () => {
    expect(v.collateral).toBe(BigInt(view.collateralBalance.value));
    expect(v.withdrawable).toBe(BigInt(view.withdrawableQuoteCollateral.value));
  });

  it("turns signed sizes into a side and a positive size", () => {
    const sol = v.positions.find((p) => p.symbol === "SOL")!;
    const eth = v.positions.find((p) => p.symbol === "ETH")!;
    expect(sol).toMatchObject({ side: "long", size: 0.04 });
    expect(eth).toMatchObject({ side: "short", size: 0.001 });
    expect(sol.markPrice).toBeCloseTo(sol.value / 0.04);
    // Phoenix reports a short's value as negative; the parser keeps sizes and values positive.
    expect(view.positions.find((p) => p.symbol === "ETH")!.positionValue.value).toBeLessThan(0);
    expect(eth.value).toBeGreaterThan(0);
    expect(eth.markPrice).toBeGreaterThan(1000);
  });

  it("treats Phoenix's -1 liquidation price as none", () => {
    expect(v.positions.every((p) => p.liquidationPrice === null || p.liquidationPrice > 0)).toBe(true);
  });
});

describe("totalPnl", () => {
  it("matches the USDC lost on the first mainnet round trip", () => {
    const point = {
      timestamp: 1796187480,
      cumulativePnl: -0.0005,
      unrealizedPnl: 0,
      cumulativeFundingPayment: 0,
      cumulativeTakerFee: 0.003209,
      cumulativeMakerFee: 0,
    };
    expect(totalPnl(point)).toBeCloseTo(-0.003709, 9);
  });
});
