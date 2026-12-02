// Phoenix accounts that Equinox instructions pass through, and the markets a
// basket can trade. Both come from Phoenix's public exchange snapshot, so the
// client never hard-codes Phoenix's mutable addresses.
import {
  EMBER_STATE_ADDRESS,
  ExchangeSnapshotViewSchema,
  getEmberVaultAddress,
  type ExchangeMarketSnapshot,
  type ExchangeSnapshotView,
} from "@ellipsis-labs/rise";
import { address, type Address } from "@solana/kit";

export const PHOENIX_API_URL = "https://perp-api.phoenix.trade";

/** Phoenix and Ember accounts shared by every basket. */
export interface PhoenixAccounts {
  /** Wallet USDC, which Ember wraps into Phoenix collateral. */
  usdcMint: Address;
  /** Phoenix collateral (Ember's canonical mint). */
  collateralMint: Address;
  emberState: Address;
  emberVault: Address;
  globalVault: Address;
  perpAssetMap: Address;
  withdrawQueue: Address;
  globalTraderIndex: Address[];
  activeTraderBuffer: Address[];
}

/** A Phoenix perp market, with what sizing needs. */
export interface Market {
  symbol: string;
  assetId?: number;
  orderbook: Address;
  spline: Address;
  /** Tick size in quote lots per base lot. */
  tickSize: bigint;
  baseLotsDecimals: number;
}

/** Fetch Phoenix's exchange snapshot: exchange accounts plus every market. */
export async function fetchExchangeSnapshot(
  apiUrl: string = PHOENIX_API_URL,
  fetchImpl: typeof fetch = fetch,
): Promise<ExchangeSnapshotView> {
  const response = await fetchImpl(`${apiUrl}/v1/exchange/snapshot`);
  if (!response.ok) {
    throw new Error(`Phoenix exchange snapshot: HTTP ${response.status}`);
  }
  return ExchangeSnapshotViewSchema.parse(await response.json());
}

export async function phoenixAccountsFromSnapshot(
  snapshot: ExchangeSnapshotView,
): Promise<PhoenixAccounts> {
  const e = snapshot.exchange;
  return {
    usdcMint: address(e.usdcMint),
    collateralMint: address(e.canonicalMint),
    emberState: EMBER_STATE_ADDRESS,
    emberVault: await getEmberVaultAddress(),
    globalVault: address(e.globalVault),
    perpAssetMap: address(e.perpAssetMap),
    withdrawQueue: address(e.withdrawQueue),
    globalTraderIndex: e.globalTraderIndex.map((k) => address(k)),
    activeTraderBuffer: e.activeTraderBuffer.map((k) => address(k)),
  };
}

export function marketFromSnapshot(market: ExchangeMarketSnapshot): Market {
  return {
    symbol: market.symbol,
    assetId: market.assetId,
    orderbook: address(market.marketPubkey),
    spline: address(market.splinePubkey),
    tickSize: BigInt(market.tickSize),
    baseLotsDecimals: market.baseLotsDecimals,
  };
}

/**
 * Whether a basket can trade this market. A basket trades from its trader's
 * cross-margin account, and Phoenix rejects cross-margin orders on markets
 * flagged isolated-only (GOLD, SILVER and WTIOIL among them).
 */
export function isBasketMarket(market: ExchangeMarketSnapshot): boolean {
  return market.marketStatus === "active" && !market.isolatedOnly;
}

/** Markets a basket can trade, by symbol. */
export function activeMarkets(snapshot: ExchangeSnapshotView): Map<string, Market> {
  return new Map(snapshot.markets.filter(isBasketMarket).map((m) => [m.symbol, marketFromSnapshot(m)]));
}

/** A market's fee and margin terms, for previews. */
export interface MarketTerms {
  /** Taker fee as a fraction of notional (0.00035 = 3.5 bps). */
  takerFee: number;
  /** Maximum leverage at the smallest size tier. */
  maxLeverage: number;
  /** Largest position, in base lots, that the smallest tier allows. */
  maxBaseLots: bigint;
  /** Maintenance margin as a fraction of notional: maintenance factor / max leverage. */
  maintenanceRatio: number;
}

export function marketTermsFromSnapshot(market: ExchangeMarketSnapshot): MarketTerms {
  const tier = market.leverageTiers[0];
  if (!tier) throw new Error(`${market.symbol}: no leverage tiers`);
  const maintenance = market.riskFactors.maintenanceBps ?? market.riskFactors.maintenance * 100;
  return {
    takerFee: market.takerFee,
    maxLeverage: tier.maxLeverage,
    maxBaseLots: BigInt(tier.maxSizeBaseLots),
    maintenanceRatio: maintenance / 10_000 / tier.maxLeverage,
  };
}

/** Live figures for one market, from Phoenix's market stats. */
export interface MarketStats {
  markPrice: number;
  /** Funding per 8 hours as a fraction of notional; positive means longs pay shorts. */
  funding8h: number;
}

/** Latest mark price and funding rate for every market, by symbol. */
export async function fetchMarketStats(
  apiUrl: string = PHOENIX_API_URL,
  fetchImpl: typeof fetch = fetch,
): Promise<Map<string, MarketStats>> {
  const response = await fetchImpl(`${apiUrl}/v1/markets/stats/latest`);
  if (!response.ok) throw new Error(`Phoenix market stats: HTTP ${response.status}`);
  const body = (await response.json()) as {
    markets: { symbol: string; mark_price: number; eight_hour_funding_rate: number }[];
  };
  // Phoenix quotes funding rates in percent.
  return new Map(
    body.markets.map((m) => [m.symbol, { markPrice: m.mark_price, funding8h: m.eight_hour_funding_rate / 100 }]),
  );
}
