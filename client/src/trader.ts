// A basket's live state and P&L history, read from Phoenix's trader API.
// Dollar amounts are numbers in USD; collateral amounts for instructions are
// bigints in collateral base units (6 decimals).
import type { Address } from "@solana/kit";

import { PHOENIX_API_URL } from "./phoenix";

type Amount = { value: number; decimals: number; ui: string };
const usd = (a: Amount) => Number(a.ui);

export interface TraderPosition {
  symbol: string;
  side: "long" | "short";
  /** Base units, always positive. */
  size: number;
  entryPrice: number;
  /** Current value in USD (size × mark), always positive. */
  value: number;
  markPrice: number;
  unrealizedPnl: number;
  /** Funding settled into this position so far, in USD. */
  accumulatedFunding: number;
  unsettledFunding: number;
  maintenanceMargin: number;
  /** Null when no move can liquidate this position on its own. */
  liquidationPrice: number | null;
}

export interface TraderView {
  collateral: bigint;
  withdrawable: bigint;
  lockedDepositRemaining: bigint;
  /** Collateral plus open P&L, in USD. */
  portfolioValue: number;
  unrealizedPnl: number;
  maintenanceMargin: number;
  riskState: string;
  positions: TraderPosition[];
}

type RawPosition = {
  symbol: string;
  positionSize: Amount;
  entryPrice: Amount;
  positionValue: Amount;
  unrealizedPnl: Amount;
  accumulatedFunding: Amount;
  unsettledFunding: Amount;
  maintenanceMargin: Amount;
  liquidationPrice: Amount;
};

export function parseTraderView(body: {
  collateralBalance: Amount;
  withdrawableQuoteCollateral: Amount;
  lockedDepositRemaining: Amount;
  portfolioValue: Amount;
  unrealizedPnl: Amount;
  maintenanceMargin: Amount;
  riskState: string;
  positions: RawPosition[];
}): TraderView {
  return {
    collateral: BigInt(body.collateralBalance.value),
    withdrawable: BigInt(body.withdrawableQuoteCollateral.value),
    lockedDepositRemaining: BigInt(body.lockedDepositRemaining.value),
    portfolioValue: usd(body.portfolioValue),
    unrealizedPnl: usd(body.unrealizedPnl),
    maintenanceMargin: usd(body.maintenanceMargin),
    riskState: body.riskState,
    positions: body.positions
      .filter((p) => p.positionSize.value !== 0)
      .map((p) => {
        const size = Math.abs(Number(p.positionSize.ui));
        // Phoenix signs positionValue like the size: negative for a short.
        const value = Math.abs(usd(p.positionValue));
        const liq = usd(p.liquidationPrice);
        return {
          symbol: p.symbol,
          side: p.positionSize.value > 0 ? "long" : "short",
          size,
          entryPrice: usd(p.entryPrice),
          value,
          markPrice: size > 0 ? value / size : 0,
          unrealizedPnl: usd(p.unrealizedPnl),
          accumulatedFunding: usd(p.accumulatedFunding),
          unsettledFunding: usd(p.unsettledFunding),
          maintenanceMargin: usd(p.maintenanceMargin),
          liquidationPrice: liq > 0 ? liq : null,
        };
      }),
  };
}

export async function fetchTraderView(
  traderAccount: Address,
  apiUrl: string = PHOENIX_API_URL,
  fetchImpl: typeof fetch = fetch,
): Promise<TraderView> {
  const response = await fetchImpl(`${apiUrl}/v1/view/trader/${traderAccount}`);
  if (!response.ok) throw new Error(`Phoenix trader view ${traderAccount}: HTTP ${response.status}`);
  return parseTraderView(await response.json());
}

/** One point of a trader's P&L history. Amounts in USD, cumulative since the account was registered. */
export interface PnlPoint {
  /** Unix seconds. */
  timestamp: number;
  cumulativePnl: number;
  unrealizedPnl: number;
  cumulativeFundingPayment: number;
  cumulativeTakerFee: number;
  cumulativeMakerFee: number;
}

/**
 * Total P&L at a point: realized and open trading P&L, minus fees and funding
 * paid. Matches the USDC an owner gets back: the 2026-12-02 mainnet round trip
 * (-0.0005 trading, 0.003209 fees) lost exactly 0.003709 USDC.
 * `cumulativeFundingPayment` is taken as positive when paid.
 */
export const totalPnl = (p: PnlPoint) =>
  p.cumulativePnl + p.unrealizedPnl - p.cumulativeTakerFee - p.cumulativeMakerFee - p.cumulativeFundingPayment;

export async function fetchPnlHistory(
  traderAccount: Address,
  resolution: "1m" | "1h" | "1d" = "1h",
  apiUrl: string = PHOENIX_API_URL,
  fetchImpl: typeof fetch = fetch,
): Promise<PnlPoint[]> {
  const response = await fetchImpl(
    `${apiUrl}/v1/traders/${traderAccount}/pnl?resolution=${resolution}&includeLatest=true`,
  );
  if (!response.ok) throw new Error(`Phoenix P&L history ${traderAccount}: HTTP ${response.status}`);
  return (await response.json()) as PnlPoint[];
}
