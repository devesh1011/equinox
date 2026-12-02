export const APP_URL = "/app";

export type Side = "long" | "short";

export type Leg = {
  ticker: string;
  name: string;
  side: Side;
  size: number;
};

export type Template = {
  name: string;
  view: string;
  long: string[];
  short: string[];
};

export const templates: Template[] = [
  {
    name: "AI leaders",
    view: "The companies leading AI keep climbing.",
    long: ["NVDA", "GOOGL", "META"],
    short: [],
  },
  {
    name: "Risk-off",
    view: "Gold and bonds hold up while tech stocks fall.",
    long: ["GOLD", "TLT"],
    short: ["QQQ"],
  },
  {
    name: "Tech pullback",
    view: "Big tech has run too far, too fast.",
    long: [],
    short: ["NVDA", "META", "QQQ"],
  },
  {
    name: "SOL over ETH",
    view: "Solana keeps gaining on Ethereum.",
    long: ["SOL"],
    short: ["ETH"],
  },
  {
    name: "Hard assets",
    view: "Things you can't print beat cash.",
    long: ["GOLD", "SILVER", "OIL", "BTC"],
    short: [],
  },
];

export const markets = [
  "BTC",
  "ETH",
  "SOL",
  "NVDA",
  "GOOGL",
  "META",
  "AAPL",
  "QQQ",
  "SPY",
  "GOLD",
  "SILVER",
  "OIL",
  "EURUSD",
  "TLT",
];

export type Scenario = {
  id: string;
  label: string;
  story: string;
  longPnl: number;
  shortPnl: number;
};

/** What-ifs for the hero's Risk-off basket ($350 long gold and bonds, $150 short QQQ). */
export const scenarios: Scenario[] = [
  {
    id: "tech-sells-off",
    label: "Tech sells off",
    story: "The Nasdaq falls 10% while gold and bonds rise 4%. Both sides of the basket gain.",
    longPnl: 14,
    shortPnl: 15,
  },
  {
    id: "everything-rallies",
    label: "Everything rallies",
    story:
      "Every market rises 4%. The Nasdaq short loses a little, but the larger long side gains more.",
    longPnl: 14,
    shortPnl: -6,
  },
  {
    id: "tech-rallies-alone",
    label: "Tech rallies alone",
    story: "The Nasdaq rises 10% while gold and bonds slip 2%. Your view was wrong, so the basket loses.",
    longPnl: -7,
    shortPnl: -15,
  },
];

export const faqs = [
  {
    q: "What is a basket?",
    a: "A basket is one idea made of several positions. Instead of opening four trades and sizing each one yourself, you open the whole idea at once and track it as a single position with one profit and loss.",
  },
  {
    q: "What do long and short mean here?",
    a: "Long means you gain when that market goes up. Short means you gain when it goes down. A basket can be all long, all short, or a mix, so it can bet on a rise, a fall, or one market beating another.",
  },
  {
    q: "What happens if one leg can't be filled?",
    a: "Then nothing opens. Every leg goes through together, or the whole basket is cancelled and your funds stay where they were. You never end up half in a trade.",
  },
  {
    q: "Can a losing basket hurt my other baskets?",
    a: "No. Each basket has its own balance. If one basket runs out of margin, your other baskets are not touched.",
  },
  {
    q: "Do I need a crypto wallet?",
    a: "No. You can sign in with your email and fund with a card. If you already use Phantom, Backpack or another Solana wallet, you can connect it and sign every trade yourself.",
  },
  {
    q: "What does it cost?",
    a: "Each position pays the market's trading fee, and perpetual positions pay or receive funding over time. Before you open a basket, Equinox shows every leg's size, expected price impact, fees and funding.",
  },
  {
    q: "What can I trade?",
    a: "Crypto, US stocks and ETFs, gold, silver, oil and the euro against the dollar. Trades run on Phoenix, an exchange on Solana. Phoenix isn't available in every country.",
  },
];

/** A template's legs as one list, longs first. */
export function templateLegs(t: Template) {
  return [
    ...t.long.map((ticker) => ({ ticker, side: "long" as const })),
    ...t.short.map((ticker) => ({ ticker, side: "short" as const })),
  ];
}

export const pillars = [
  "Goes long, short, or both on every leg",
  "Opens every leg together, or none at all",
  "Keeps its own balance, apart from your other baskets",
];

export const facts = [
  { value: markets.length, caption: "Markets you can trade", label: "Crypto · stocks · gold · FX" },
  { value: 6, caption: "Legs in one basket", label: "Long or short each" },
  { value: 1, caption: "Transaction to open it", label: "Every leg together" },
  { value: 0, caption: "Half-open baskets", label: "All legs or none" },
];

export const waysIn = [
  {
    name: "Email",
    blurb: "For anyone new to Solana.",
    headline: "No wallet needed",
    points: ["Sign in with your email", "Fund with a card", "Network fees covered"],
    cta: "Start with email",
    primary: true,
  },
  {
    name: "Wallet",
    blurb: "For people who already have one.",
    headline: "Sign it yourself",
    points: ["Phantom, Backpack or any Solana wallet", "Approve every trade yourself", "Same baskets, same app"],
    cta: "Connect a wallet",
    primary: false,
  },
  {
    name: "What you pay",
    blurb: "Shown before you open anything.",
    headline: "Market fees",
    points: [
      "Each leg pays its market's trading fee",
      "Perp positions pay or receive funding",
      "Size, price impact, fees and funding, up front",
    ],
    cta: "See a basket ticket",
    primary: false,
  },
];
