/**
 * Live Phoenix markets a basket can trade, loaded on the server. Order books
 * for the preview are fetched in the browser, per leg, by the builder.
 */
import {
  activeMarkets,
  fetchExchangeSnapshot,
  fetchMarketStats,
  marketTermsFromSnapshot,
  phoenixAccountsFromSnapshot,
  type Market,
  type MarketTerms,
  type PhoenixAccounts,
} from "@equinox/client";
import { cacheLife } from "next/cache";

export type MarketGroup = "Crypto" | "US stocks" | "FX";

export type LiveMarket = {
  ticker: string;
  name: string;
  group: MarketGroup;
  /** Mark price when the list was loaded; the preview prices from the live order book. */
  mark: number;
  /** Funding per 8 hours as a fraction; positive means longs pay shorts. */
  funding8h: number;
  market: Market;
  terms: MarketTerms;
};

const GROUP: Record<string, MarketGroup> = { crypto: "Crypto", equities: "US stocks" };

/** Basket markets, plus the Phoenix accounts every basket transaction passes. */
export async function getExchange(): Promise<{ markets: LiveMarket[]; phoenix: PhoenixAccounts }> {
  "use cache";
  cacheLife("minutes");
  const [snapshot, stats] = await Promise.all([fetchExchangeSnapshot(), fetchMarketStats()]);
  const tradable = activeMarkets(snapshot);
  const markets = snapshot.markets
    .filter((m) => tradable.has(m.symbol) && stats.has(m.symbol))
    .map((m) => ({
      ticker: m.symbol,
      name: m.metadata?.name ?? m.symbol,
      // Phoenix gives FX pairs no asset class.
      group: GROUP[m.metadata?.assetClass ?? ""] ?? "FX",
      mark: stats.get(m.symbol)!.markPrice,
      funding8h: stats.get(m.symbol)!.funding8h,
      market: tradable.get(m.symbol)!,
      terms: marketTermsFromSnapshot(m),
    }))
    .sort((a, b) => a.ticker.localeCompare(b.ticker));
  return { markets, phoenix: await phoenixAccountsFromSnapshot(snapshot) };
}
