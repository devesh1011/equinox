/**
 * Ready-made baskets for Explore. Legs are equal weight, at most `MAX_LEGS`. A
 * basket only shows when every leg is in the live basket market list (see
 * `tradable`).
 */
import { MAX_LEGS, type Side } from "./data";
import type { LiveMarket } from "./markets";

export const CATEGORIES = ["Trending", "AI", "Crypto", "Pairs", "Macro"] as const;
export type Category = (typeof CATEGORIES)[number];

export type CatalogBasket = {
  id: string;
  name: string;
  view: string;
  category: Category;
  legs: { ticker: string; side: Side }[];
};

const basket = (id: string, name: string, category: Category, view: string, long: string[], short: string[] = []) => ({
  id,
  name,
  view,
  category,
  legs: [
    ...long.map((ticker) => ({ ticker, side: "long" as Side })),
    ...short.map((ticker) => ({ ticker, side: "short" as Side })),
  ],
});

export const CATALOG: CatalogBasket[] = [
  // Trending: the stories that moved markets in the week to 3 Dec 2026. Refresh as the news moves on.
  basket("post-quantum-security", "Post-quantum security", "Trending", "Every network has to replace its encryption, and security firms get the work.", ["PANW", "CRWD", "NET", "CSCO", "IBM"]),
  basket("fixers-over-bitcoin", "Encryption fixers over Bitcoin", "Trending", "The encryption scare lifts security firms and weighs on Bitcoin.", ["NET", "PANW", "CRWD"], ["BTC", "MSTR"]),
  basket("new-ai-listings", "New AI listings", "Trending", "This year's big AI listings keep repricing higher.", ["ANT", "CBRS", "SPCX"]),
  basket("neoclouds", "Neoclouds", "Trending", "GPU rental firms outgrow the big clouds.", ["NBIS", "CRWV", "IREN"]),
  basket("crypto-capitulation", "Crypto capitulation", "Trending", "The crypto sell-off isn't done.", [], ["BTC", "ETH", "SOL", "MSTR", "COIN"]),
  basket("privacy-over-bitcoin", "Privacy over Bitcoin", "Trending", "Privacy coins keep gaining on Bitcoin.", ["ZEC"], ["BTC"]),
  basket("hardware-over-saas", "Hardware over SaaS", "Trending", "AI spending goes to chips, not software seats.", ["MU", "AMD", "MRVL"], ["CRM", "MSFT"]),
  basket("space-compute", "Space compute", "Trending", "Computing moves into orbit.", ["SPCX", "NVDA"]),

  basket("ai-leaders", "AI leaders", "AI", "The companies leading AI keep climbing.", ["NVDA", "GOOGL", "META"]),
  basket("ai-chips", "AI chips", "AI", "The chips behind AI stay in short supply.", ["NVDA", "AMD", "AVGO", "TSM"]),
  basket("ai-cloud", "AI cloud", "AI", "Companies renting out AI computing keep growing.", ["MSFT", "ORCL", "CRWV", "NBIS"]),
  basket("memory-squeeze", "Memory squeeze", "AI", "AI needs more memory than the world can make.", ["MU", "SKHY", "SNDK"]),
  basket("solana-apps", "Solana apps", "Crypto", "Solana's apps grow with the chain.", ["SOL", "JUP", "JTO", "RAY"]),
  basket("crypto-stocks", "Crypto stocks", "Crypto", "Listed crypto companies ride the next run.", ["COIN", "HOOD", "MSTR", "CRCL"]),
  basket("ai-tokens", "AI tokens", "Crypto", "Tokens tied to AI keep pace with the AI trade.", ["TAO", "RENDER", "FET", "VIRTUAL"]),
  basket("sol-over-eth", "SOL over ETH", "Pairs", "Solana keeps gaining on Ethereum.", ["SOL"], ["ETH"]),
  basket("btc-over-alts", "Bitcoin over alts", "Pairs", "Bitcoin keeps taking share from the rest.", ["BTC"], ["ETH", "XRP", "DOGE"]),
  basket("chips-over-software", "Chips over software", "Pairs", "AI budgets go to hardware, not software seats.", ["NVDA", "AVGO"], ["CRM", "SNOW"]),
  basket("tech-pullback", "Tech pullback", "Macro", "Big tech has run too far, too fast.", [], ["NVDA", "META", "QQQ"]),
  basket("bonds-over-stocks", "Bonds over stocks", "Macro", "Bonds hold up while stocks fall.", ["TLT"], ["QQQ", "SPY"]),
  basket("weaker-dollar", "Weaker dollar", "Macro", "The dollar loses ground to other currencies.", ["EURUSD", "GBPUSD"], ["USDJPY"]),
];

/** Catalog baskets whose every leg a basket can trade right now. */
export const tradable = (markets: LiveMarket[]) => {
  const live = new Set(markets.map((m) => m.ticker));
  return CATALOG.filter((b) => b.legs.length <= MAX_LEGS && b.legs.every((l) => live.has(l.ticker)));
};

/**
 * Funding for the whole basket per day, as a fraction of position size, at equal
 * weights. Positive means the basket pays; negative means it earns.
 */
export const fundingPerDay = (b: CatalogBasket, markets: LiveMarket[]) => {
  const rate = new Map(markets.map((m) => [m.ticker, m.funding8h]));
  const w = 1 / b.legs.length;
  return b.legs.reduce((sum, l) => sum + w * 3 * (rate.get(l.ticker) ?? 0) * (l.side === "long" ? 1 : -1), 0);
};
