/**
 * Shared app constants, basket themes and number formatting. Markets and
 * baskets are live: see markets.ts and baskets.ts.
 */
import { templates, type Side } from "../landing-data";

export type { Side };

/**
 * Legs per basket in the app. The program allows 6, but a close has to flatten
 * every leg in one transaction under the 1.4M compute limit. On mainnet a
 * 5-leg close (NVDA, GOOGL, META, SOL, ETH) cost 765k on 2026-12-04; per leg
 * that ranges from 153k to 215k (SOL/ETH about 430k on 2026-12-02). Measure a
 * 6-leg close before raising this.
 */
export const MAX_LEGS = 5;
export const MIN_AMOUNT = 10;

/** Builder starting points: the landing page's themes, split evenly. */
export const TEMPLATES = templates.map((t) => {
  const tickers = [
    ...t.long.map((x) => ({ ticker: x, side: "long" as Side })),
    ...t.short.map((x) => ({ ticker: x, side: "short" as Side })),
  ];
  return { name: t.name, view: t.view, legs: tickers };
});

export const healthLabel = (h: number) => (h >= 0.6 ? "Healthy" : h >= 0.3 ? "Watch" : "At risk");
export const healthTone = (h: number) => (h >= 0.6 ? "good" : h >= 0.3 ? "watch" : "risk");

// Signs follow the value as shown, so a loss that rounds to $0.00 reads "$0.00", not "−$0.00".
export const usd = (n: number, opts: { sign?: boolean; cents?: boolean } = {}) => {
  const digits = opts.cents ? 2 : 0;
  const shown = Number(n.toFixed(digits));
  const abs = Math.abs(shown).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const sign = shown < 0 ? "−" : opts.sign && shown > 0 ? "+" : "";
  return `${sign}$${abs}`;
};

export const pct = (n: number, opts: { sign?: boolean; digits?: number } = {}) => {
  const v = (Math.abs(n) * 100).toFixed(opts.digits ?? 1);
  const shown = Number(v) * Math.sign(n);
  const sign = shown < 0 ? "−" : opts.sign && shown > 0 ? "+" : "";
  return `${sign}${v}%`;
};

export const price = (n: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: n < 10 ? 3 : 2, maximumFractionDigits: n < 10 ? 3 : 2 });

/** Colour for a dollar amount: anything that rounds to $0.00 is flat. */
export const tone = (n: number) => (n >= 0.005 ? "gain" : n <= -0.005 ? "loss" : "flat");
