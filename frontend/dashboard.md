# Equinox dashboard layout

The layout spec for the app at `/app`. It covers the shell, the three screens, the funds drawer and the setup checklist. Colours, fonts and spacing come from `design.md`; this file says where things go and how they behave.

- **Mode:** Operate. People come here to check baskets, open them and close them. Clarity and scan speed come first. The landing page sells; the app gets out of the way.
- **Layouts stay:** "Basket desk" for the portfolio and basket pages, "split builder with a live ticket" for `/app/new` (chosen 2026-12-01). This redesign changes the visual layer and tightens the structure. It doesn't add features.
- **Everything here is real.** The app reads live baskets from Phoenix and signs with the user's wallet. No example numbers appear in the app. Empty, loading and error states replace them.

---

## 1. Shared rules

### Look
| Thing | Rule |
|---|---|
| Background | `--bg` `#000` |
| Panels | `--surface-1` `#0B0B0B`, 1px `--line-2` `#262626` border, radius 0 |
| Raised bits inside panels | `--surface-3` `#141414` (inputs, segmented controls, table header) |
| Hover | `--surface-4` `#1C1C1C` |
| Dividers | 1px `--line-2`; faint rules `--line-3` `#1C1C1C` |
| Radius | 0 everywhere. 50% only on dots and the health gauge |
| Shadows | None, except the funds drawer and popovers (`0 16px 40px rgba(0,0,0,.6)`) |

### Type
| Use | Font | Size |
|---|---|---|
| Page title | Geist 400 | 32px, −0.015em |
| Big figure (equity, P&L) | Geist 400, tabular nums | 48px, −0.03em |
| Panel title | Geist 500 | 15px |
| Body, labels | Geist 400 | 14px |
| Every number, ticker, price, address | JetBrains Mono, tabular nums | 13–15px |
| Small caps labels (column heads, stat names) | JetBrains Mono 500, uppercase, +0.06em | 11px, `#777` |
| Pixel font | Geist Pixel | Wordmark only. Not used for data |

### Colour meaning
| Colour | Means | Never used for |
|---|---|---|
| Orange `#FF571A` | Long legs, and the one primary action per screen | P&L, warnings |
| White `#F8F8F8` | Short legs | P&L |
| Gain / loss | See open decision 1 | Long / short |
| Yellow `#F9C425` | "Watch" health, warnings that need a look | Decoration |
| Red (`#FF4D4D`, to confirm) | "At risk" health, failed transactions | Long |

Long and short are always shown with a word ("Long", "Short") as well as a colour. P&L always carries its sign (`+$12.40`, `−$3.10`).

### Controls
- **Buttons:** square. Primary = orange fill, black text. Secondary = white fill. Ghost = 1px `--line` outline. Sizes: 44px default, 36px small. Hover shifts the outline 3px out, as on the landing page.
- **Segmented control:** `--surface-3` track, the selected segment is `--surface-4` with white text and a 1px orange underline. Used for leverage, chart range and funds tabs.
- **Hold-to-confirm button:** full-width, 52px. An orange fill grows left to right while held (1.4s, from `use-hold.ts`); letting go early cancels and says so. Used for open basket and close basket only.
- **Inputs:** 48px, `--surface-3`, 1px `--line-2`, mono text. Focus: 1px orange border. A `$` prefix sits inside the field for amounts.
- **Focus:** 2px orange outline, offset 2px, on everything you can tab to.

### Health
Health is one number from 1 (no losses) to 0 (liquidation). Three labels, from `data.ts`: **Healthy** (≥ 0.6), **Watch** (0.3–0.6), **At risk** (< 0.3).
- **Dots:** five square dots, lit from the left, in the label's colour. Used on cards and in the summary.
- **Gauge:** an 76px ring with the percentage in mono in the middle. Used on the basket page only.

---

## 2. The shell

```
┌──────────────┬──────────────────────────────────────────────────────────┐
│ E Equinox    │ Portfolio                       Balance $1,240.00  [7xQ…f2]│  ← top bar 56px
│              ├──────────────────────────────────────────────────────────┤
│ MENU         │                                                          │
│ ▪ Portfolio  │                                                          │
│ ▫ New basket │                     page content                         │
│ ▫ Funds      │                  max-width 1200px                        │
│              │                                                          │
│              │                                                          │
│ Solana       │                                                          │
│ mainnet ·    │                                                          │
│ Phoenix      │                                                          │
└──────────────┴──────────────────────────────────────────────────────────┘
   sidebar 232px
```

**Sidebar (≥ 1024px)**
- Width 232px, `--bg`, 1px `--line-2` on the right, full height, sticky.
- Top: the pixel "E" logo from the landing page and "Equinox" in Geist 17px. Links to `/`.
- "MENU" label (mono caps), then three items, 40px tall, square icons at 18px:
  - Portfolio (`/app`, also active on `/app/basket/*`)
  - New basket (`/app/new`)
  - Funds (opens the funds drawer)
- Active item: `--surface-4` fill and a 2px orange bar on the left edge.
- Bottom: "Solana mainnet · trades on Phoenix" in mono 11px `#777`.

**Top bar**
- 56px, sticky, `--bg` with a 1px `--line-2` bottom rule.
- Left: the page name ("Portfolio", "New basket"), or a breadcrumb on a basket ("Portfolio / Risk-off").
- Right: the wallet bar.
  - Disconnected: "Connect wallet" (orange, small). It opens a popover listing the wallets found (Phantom, Solflare, Backpack), or a note when none are installed.
  - Connected: "Balance" label + wallet USDC in mono, then the short address (`7xQ…f2`) as a ghost button. Clicking the address opens a popover with Copy address, Funds and Disconnect.

**Content area**
- Padding 40px top, 48px sides, 80px bottom. Max width 1200px, left-aligned with the top bar's page name.

**Phones (< 1024px)**
- No sidebar. The top bar shows the logo, the page name and the wallet button.
- A bottom tab bar (64px, `--bg`, 1px top rule) holds Portfolio, New basket and Funds. Safe-area padding on iOS.
- Content padding 20px.

---

## 3. Portfolio `/app`

```
┌──────────────────────────────────────────────────────────────────────┐
│ EQUITY IN BASKETS                                [Add funds] [New basket]│
│ $1,482.16                                                            │
│ +$42.16 since opened                                                 │
├──────────────┬──────────────┬──────────────┬─────────────────────────┤
│ OPEN BASKETS │ WALLET USDC  │ LOWEST HEALTH│ UNREALISED P&L TODAY *   │
│ 3            │ $1,240.00    │ ■■■■□ Healthy│ (only if Phoenix has it) │
└──────────────┴──────────────┴──────────────┴─────────────────────────┘

Your baskets                                              3 open
┌───────────────────────┐ ┌───────────────────────┐ ┌───────────────────────┐
│ Risk-off          2.0×│ │ AI leaders        3.0×│ │                       │
│ Gold and bonds hold   │ │ The companies leading │ │          +            │
│ up while tech falls.  │ │ AI keep climbing.     │ │     New basket        │
│ ████████████░░░░░░░░  │ │ ████████████████████  │ │ Start from a theme or │
│ Long  GOLD · TLT      │ │ Long  NVDA·GOOGL·META │ │ pick your markets.    │
│ Short QQQ             │ │                       │ │                       │
│ +$29.40  +5.9%  ■■■■□ │ │ −$3.10  −0.6%  ■■■□□ │ │                       │
└───────────────────────┘ └───────────────────────┘ └───────────────────────┘
```

**Summary band** (one panel, full width)
- Left: "EQUITY IN BASKETS" label, the equity figure at 48px mono, and the P&L since opened below it (signed).
- Right: "Add funds" (secondary) and "New basket" (primary orange). These are the screen's two actions.
- Below a hairline: a stat row of equal cells split by vertical rules, like the landing facts row. Cells: Open baskets, Wallet USDC, Lowest health (dots + label). Each cell: mono caps label on top, value in mono 20px.
- The fourth cell only appears if we have a real number for it. Don't fill it with something invented.

**Basket grid**
- Heading row: "Your baskets" (Geist 20px) and a count on the right in mono.
- Grid: 3 columns ≥ 1280px, 2 columns ≥ 768px, 1 below. Gap 16px.
- **Card** (whole card is a link to the basket page, min height 220px, padding 20px):
  1. Name (Geist 18px) and leverage tag on the right (`2.0×` in mono, inset-ring chip). A closed basket shows "Closed" instead.
  2. The view line in `#999`, two lines max. Fallbacks: "Opened in another browser." / "Positions closed. Funds are ready to withdraw."
  3. Split bar, 6px tall, full width: orange part = long value, white part = short value.
  4. Legs: "Long" tag + tickers, then "Short" tag + tickers, in mono 13px.
  5. Footer on a hairline: P&L in mono 17px, % change in mono 13px, health dots + label on the right.
- Hover: surface steps to `--surface-2`, border to `--line`. No lift, no scale.
- The last card is always **New basket**: dashed 1px `--line` border, a large thin "+" in a square, title and one line of copy.

**States**
| State | What shows |
|---|---|
| No wallet | Page title "Your baskets", one line "Connect a wallet to see your baskets.", "Connect wallet" and "Build a basket" buttons |
| Loading | The summary band and three card frames as skeletons: flat `--surface-2` blocks, a slow 1.6s shimmer, `role="status"` text "Loading your baskets from Phoenix…" |
| Error | An inline panel with the error message and "Try again". Keep any cards already loaded |
| Connected, no baskets | Summary shows $0.00. The grid holds only the New basket card, made wider (2 columns), with the copy "Pick a theme or your own markets. Every leg opens together." |

Data refreshes every 15 seconds. Numbers that change get a 600ms fade of their background to `--surface-4` and back. No flashing colours.

---

## 4. Basket `/app/basket/[id]`

```
Portfolio / Risk-off
Risk-off
Gold and bonds hold up while tech stocks fall.
Opened Dec 2 · 3 legs · 2.0× · own margin account

┌──────────────────────────────────────────────┐ ┌──────────────────────┐
│ PROFIT AND LOSS          [1D][1W][1M][ALL]   │ │  ◯ 82%    Healthy    │
│ +$29.40   +5.9%                              │ │  Every leg can move  │
│      ╱‾‾╲    ╱‾‾‾‾                           │ │  31% against you     │
│ ‾‾‾‾╱    ╲__╱                                │ │  before liquidation  │
│ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ 0 ─ ─ ─ ─              │ ├──────────────────────┤
└──────────────────────────────────────────────┘ │ Equity      $529.40  │
┌──────────────────────────────────────────────┐ │ Position size $1,000 │
│ LEGS                                         │ │ P&L          +$29.40 │
│ MARKET   SIDE   SIZE   ENTRY  MARK  P&L  FUND│ │ Withdrawable $12.00  │
│ GOLD     Long   $350.00  …      …     +$14 …  │ ├──────────────────────┤
│ TLT      Long   $350.00  …      …     +$1  …  │ │ Add funds            │
│ QQQ      Short  $300.00  …      …     +$15 …  │ │ [$ 0        ][Add]   │
└──────────────────────────────────────────────┘ ├──────────────────────┤
                                                 │ [ Hold to close    ] │
                                                 │ Closes every leg at  │
                                                 │ once.                │
                                                 └──────────────────────┘
        main column (fluid)                         ticket 340px, sticky
```

**Header** (no panel)
- Breadcrumb lives in the top bar.
- Name as page title (32px), the view in `#999` 17px, then a mono meta line: opened date · legs · leverage · "own margin account".

**Grid**
- Two columns ≥ 1100px: main column fluid, ticket 340px, gap 24px. The ticket is sticky at 56px + 24px from the top.
- Below 1100px the ticket moves above the main column, not below, so health and close are seen first.

**P&L chart panel**
- Head: "PROFIT AND LOSS" label, the signed figure at 32px mono with the % beside it, range segmented control on the right (only ranges Phoenix history can fill).
- Chart: 240px tall, a single 1.5px line, a dashed zero line in `--line`, crosshair on hover with a mono value tag. The line uses the gain or loss colour for the current total (decision 1). No area fill gradients.
- Empty: "No history yet. Phoenix records it as the basket trades."

**Legs panel**
- Table, 48px rows, hairline rules, mono numbers right-aligned.
- Columns: Market (ticker + full name below in `#777`), Side (Long/Short tag), Size, Entry, Mark, P&L (signed, % below), Funding (signed).
- Under 768px Entry, Mark and Funding hide; tapping a row expands it to show them.
- All legs closed: "Every leg is closed. Withdraw to move the funds back to your wallet."

**Ticket** (one panel, sections split by hairlines)
1. **Health:** gauge, label, and the liquidation sentence: "Every leg can move N% against you before liquidation."
2. **Facts list:** Equity, Position size, P&L, Withdrawable (mono values, right-aligned).
3. **Add funds:** amount input with `$` prefix and an "Add" button; a hint line shows wallet USDC.
4. **Close:** "Hold to close basket" (hold button, white fill turning orange as held) and one line: "Closes every leg at once."
5. **After close:** the close block is replaced by "Withdraw $X to wallet" (primary) and the note "Withdraw sends the funds back to your wallet as USDC."

**Transaction status** (shared by add, close, withdraw): one status line under the action, mono 13px, `aria-live="polite"`. Steps: "Confirm in your wallet…" → "Closing every leg at once…" → "Closed every leg" with a link to the transaction. Errors show in red with "Try again".

**Not found:** "No open basket here", one line of explanation, "Back to your baskets".

---

## 5. New basket `/app/new`

```
START FROM  [AI leaders] [Risk-off] [Tech pullback] [SOL over ETH] [Hard assets] [Blank]

┌──────────────────────────────────────────────┐ ┌──────────────────────┐
│ Risk-off                          ✎ rename   │ │ AMOUNT               │
│ Gold and bonds hold up while tech stocks fall.│ │ $ 500         Max    │
├──────────────────────────────────────────────┤ │ Wallet $1,240.00     │
│ LEGS                                  3 of 4 │ ├──────────────────────┤
│ GOLD  Gold          [Long|Short]   33%   ✕   │ │ LEVERAGE             │
│ TLT   20Y Treasury  [Long|Short]   33%   ✕   │ │ [1×][2×][3×][5×]     │
│ QQQ   Nasdaq 100    [Long|Short]   34%   ✕   │ ├──────────────────────┤
│ [+ Add market ▾ search]                       │ │ ████████████░░░░░░░  │
├──────────────────────────────────────────────┤ │ Long $666  Short $334│
│ WEIGHTS                                       │ │ GOLD  long   $333    │
│ ███████████│███████████│░░░░░░░░░░░          │ │ TLT   long   $333    │
│ GOLD 33%    TLT 33%     QQQ 34%               │ │ QQQ   short  $334    │
│ Drag a divider, or focus it and use arrows.   │ ├──────────────────────┤
└──────────────────────────────────────────────┘ │ Position size $1,000 │
                                                 │ Fees          $0.40  │
                                                 │ Price impact  0.02%  │
                                                 │ Funding/day  −$0.06  │
                                                 │ Liquidation  ~31%    │
                                                 ├──────────────────────┤
                                                 │ [ Hold to open     ] │
                                                 │ Opens every leg      │
                                                 │ together, or none.   │
                                                 └──────────────────────┘
```

**Template strip**
- A row of square chips: the five themes from `landing-data.ts` plus "Blank". Mono caps label "START FROM" before it.
- Selected chip: orange 1px border and white text; others `--surface-3`. Scrolls sideways on phones.
- Picking a theme replaces the legs and the name. If the user has edited the legs, ask first with an inline "Replace your legs with Risk-off? [Replace] [Keep mine]".
- Themes whose markets aren't all live are hidden (current behaviour).

**Builder panel (left)**
1. **Name:** the basket name as an inline-editable title (Geist 24px). The theme's view line below, or nothing for Blank.
2. **Legs:** rows of ticker (mono) + market name, a two-option Long/Short toggle (selected Long = orange fill, selected Short = white fill), the weight in mono, and a remove "✕" icon button. Header shows "N of 4" (`MAX_LEGS`).
3. **Add market:** a ghost row that opens a searchable list of live markets grouped Crypto / Stocks / Commodities / FX, each with ticker, name and mark price. Markets already in the basket are disabled. Hidden at 4 legs, with the note "Up to 4 legs for now."
4. **Weights:** the allocation bar. One 40px bar with segments in each leg's side colour, divider handles you drag or move with arrow keys, ticker and % under each segment. Hint line under it.

**Ticket (right, 340px, sticky)**
1. Amount input (large, 32px mono) with "Max" and the wallet balance hint. Minimum $10 (`MIN_AMOUNT`); below it, the hint turns into the reason.
2. Leverage segmented control: 1×, 2×, 3×, 5×.
3. Split preview: the long/short bar, "Long $X · Short $Y", then one line per leg with side and dollar size.
4. Facts list: Position size, Fees, Price impact, Funding per day, Liquidation (how far legs can move), Max price move. All from the live order books; "Loading live prices…" until ready.
5. "Hold to open basket" and the line "Opens every leg together, or none."
6. Blocking reasons replace the button label's hint line, one at a time, most important first: connect wallet → add a market → amount too small → not enough USDC → a market rejects the size ("QQQ would move the price more than 0.5%").

**Done state**
- The page swaps to a centred panel: "Basket 3" label, "Risk-off is open" title, the legs with their fills, and two actions: "View basket" (primary) and "Build another" (ghost).
- A short GSAP sequence: legs tick to filled one after another (60ms stagger), then the title fades up. Skipped under reduced motion.

**Phones**
- One column: template strip, builder, then the ticket. The hold button moves into a sticky bottom bar (above the tab bar) showing the amount and "Hold to open".

---

## 6. Funds drawer

Opened from the sidebar, the top bar wallet popover, the summary "Add funds", and the ticket.

- A right-side drawer, 420px wide (full screen on phones), `--surface-1`, 1px `--line` left border, dimmed backdrop `rgba(0,0,0,.6)`. Closes on Escape, backdrop click and the close icon. Focus is trapped while open.
- Head: "Funds", a close icon, and "USDC in your wallet" with the balance at 32px mono.
- Tabs (segmented, full width): **Deposit**, **Swap**, **Withdraw**.
  - **Deposit:** the wallet address in mono with Copy, a short note that baskets open with USDC on Solana, and a QR code if we add one later (not required).
  - **Swap:** "From" token (SOL by default) with amount and balance, the quote "You get about X USDC", the line "Routed by Jupiter. The price can move a little before it lands.", then "Swap". Errors inline ("More than you can swap.").
  - **Withdraw:** a list of baskets with withdrawable USDC: name, amount, "Withdraw" per row. Baskets with open positions show "Positions open. Close it first to withdraw." Note at the bottom: "Each withdrawal is one approval in your wallet."

---

## 7. Setup checklist

For a wallet with no baskets yet.
- A floating panel bottom-right (bottom of the screen above the tab bar on phones), 320px, `--surface-2`, 1px `--line`.
- Title "Get started" with a "2 of 3" count in mono and a dismiss icon.
- Three numbered rows like the landing's numbered list: 01 Connect your wallet (Phantom, Solflare or Backpack) · 02 Fund your account · 03 Open your first basket (Pick your view. Every leg opens together.). Done rows show a check and go `#777`.
- Collapses to a small pill ("Setup 2/3") after dismiss or once you scroll; disappears when all three are done.

---

## 8. Explore `/app/explore`

Ready-made baskets, so a new user can start without picking markets. **Status: planned, not built.** The basket list below is a draft for approval.

**Why it exists:** today the themes only show up as "Start from" chips in the builder. Explore turns them into a catalog, puts it first in the sidebar, and makes it the page signed-out and new users land on.

**How it differs from other basket apps:** every basket can short. Pairs (one side up, the other down) get their own category, because they only work on Equinox.

### Layout

```
┌──────────────────────────────────────────────────────────────────────┐
│ Explore                                                              │
│ Ready-made baskets. Open one as it is or change it first.            │
│                                                                      │
│ [All] [AI] [Crypto] [Pairs] [Macro]                                  │
│                                                                      │
│ ┌────────────────────┐ ┌────────────────────┐ ┌────────────────────┐ │
│ │ ▓▓▓▓▓▓▓▓░░░░ pixel │ │                    │ │                    │ │
│ │ ▓▓▓▓▓▓▓▓░░░░  art  │ │                    │ │                    │ │
│ │ SOL over ETH  PAIR │ │                    │ │                    │ │
│ │ Solana keeps …     │ │                    │ │                    │ │
│ │ ████████░░░░ split │ │                    │ │                    │ │
│ │ LONG  SOL          │ │                    │ │                    │ │
│ │ SHORT ETH          │ │                    │ │                    │ │
│ │ Funding  pay 0.02%/day        [Open →]   │ │                    │ │
│ └────────────────────┘ └────────────────────┘ └────────────────────┘ │
└──────────────────────────────────────────────────────────────────────┘
```

- **Header:** page title, one line of copy, then the category filter. The filter is a segmented control (orange underline on the active one, as elsewhere). It filters in place and writes `?c=pairs` to the URL so a filter can be linked.
- **Grid:** 3 columns at ≥ 1280px, 2 at ≥ 768px, 1 below. Same card surface and line as the portfolio cards.
- **Card, top to bottom:**
  1. **Pixel art**, 16:5, drawn in code from the basket's legs (see below). No photos or generated images.
  2. **Name** and a **category chip** (mono, uppercase, like the LONG/SHORT tags).
  3. **The view**, one sentence, 2 lines max.
  4. **Split bar**: orange long share, white short share, the same bar as the portfolio cards.
  5. **Legs** with LONG/SHORT tags, tickers in mono.
  6. **Footer:** live funding for the whole basket per day ("Funding  pay 0.02%/day" or "earn …"), worked out from each leg's live 8-hour rate and its weight. Then an **Open** button (`btn btn-sm`, white).
- **Open** goes to `/app/new?basket=<id>` with the legs and weights filled in. The amount and leverage are still set there, and the user still holds to open. Explore never opens a position in one click.
- **Whole card** is a link to the same place; the Open button is there for clarity, not a second action.

### Pixel art

A 32 × 10 grid of square cells with the same 0.8 fill and gaps as the landing globe. Each leg gets a vertical band as wide as its weight: orange for long, white for short. Inside each band, the cells are thinned with the 4 × 4 Bayer pattern at a density picked from the ticker's letters, so two baskets with the same split still look different. Pairs therefore read as half orange, half white at a glance, the same picture as the landing globe at the equinox. Static (no animation), `role="img"` with the legs in the label.

### Data

- The catalog lives in one file, `app/app/catalog.ts`: `{ id, name, view, category, legs: { ticker, side, weight }[] }`. The landing page keeps its own five themes.
- **Only tradable baskets show.** A basket appears only if every leg is in the live basket market list (the same rule the builder already uses for its "Start from" chips). GOLD, SILVER and OIL are isolated-only on Phoenix, so baskets that need them wait until Phoenix allows them in cross-margin.
- **No performance numbers.** There is no price history for markets in our client, and "1 week return" figures would read as a promise. Cards show legs, split and live funding only. If we add returns later, they need a real source and an "if opened 7 days ago" label.
- **Copy rules:** each view is one plain sentence about the idea, not advice. No "will", no targets, no claims about results.
- Weights are equal unless noted. Max 4 legs (the basket limit).

### Draft basket list (for approval)

Checked against the live basket market list on 2026-12-02. Every ticker below is tradable in a basket today.

| # | Name | Category | Long | Short | View |
|---|------|----------|------|-------|------|
| 1 | AI leaders | AI | NVDA, GOOGL, META | | The companies leading AI keep climbing. |
| 2 | AI chips | AI | NVDA, AMD, AVGO, TSM | | The chips behind AI stay in short supply. |
| 3 | AI cloud | AI | MSFT, ORCL, CRWV, NBIS | | Companies renting out AI computing keep growing. |
| 4 | Memory squeeze | AI | MU, SKHY, SNDK | | AI needs more memory than the world can make. |
| 5 | Solana apps | Crypto | SOL, JUP, JTO, RAY | | Solana's apps grow with the chain. |
| 6 | Crypto stocks | Crypto | COIN, HOOD, MSTR, CRCL | | Listed crypto companies ride the next run. |
| 7 | AI tokens | Crypto | TAO, RENDER, FET, VIRTUAL | | Tokens tied to AI keep pace with the AI trade. |
| 8 | SOL over ETH | Pairs | SOL | ETH | Solana keeps gaining on Ethereum. |
| 9 | Bitcoin over alts | Pairs | BTC | ETH, XRP, DOGE | Bitcoin keeps taking share from the rest. |
| 10 | Chips over software | Pairs | NVDA, AVGO | CRM, SNOW | AI budgets go to hardware, not software seats. |
| 11 | Tech pullback | Macro | | NVDA, META, QQQ | Big tech has run too far, too fast. |
| 12 | Bonds over stocks | Macro | TLT | QQQ, SPY | Bonds hold up while stocks fall. |
| 13 | Weaker dollar | Macro | EURUSD, GBPUSD | USDJPY | The dollar loses ground to other currencies. |

Notes on the list:
- **Bonds over stocks** stands in for the landing page's "Risk-off", which needs GOLD.
- **Weaker dollar:** shorting USDJPY is a bet on the yen rising, so all three legs point the same way: against the dollar.
- **To confirm:** SKHY and SNDK are taken to be SK Hynix and SanDisk, and CRWV and NBIS to be CoreWeave and Nebius, from their tickers. Check the names Phoenix gives them before shipping.

### States

- **Loading:** 6 card skeletons (`--surface-2` blocks, no shimmer).
- **Markets failed to load:** one line, "Couldn't load markets. Try again." with a retry button. No cards, because we can't tell which baskets are tradable.
- **A filter with no tradable baskets:** "Nothing here yet." and a link to build your own.

### Shell changes

- Sidebar and phone tab bar: **Explore, Portfolio, New basket, Funds**, in that order.
- `/app` stays Portfolio for users with baskets. Signed-out users and users with no baskets get a "Browse ready-made baskets" link to Explore in the Portfolio empty state.

---

## 9. Motion

Restrained. Motion confirms a change; it doesn't decorate.

| Where | What | Time |
|---|---|---|
| Page enter | Cards and panels fade up 8px, 40ms stagger | 300ms, ease-out |
| Live number change | Background fades to `--surface-4` and back | 600ms |
| Hold buttons | Fill grows while held; drains back on release | 1.4s hold, 320ms drain |
| Drawer | Slides in 24px + fade; backdrop fades | 220ms |
| Popover / menu | Fade + 4px drop | 160ms |
| Chart | Line draws in once on first load | 500ms |
| Builder done | Legs tick to filled, then title fades up | ~800ms total |

GSAP for the done sequence and chart draw; CSS transitions for the rest. Everything turns off under `prefers-reduced-motion`. No three.js in the app.

---

## 10. Responsive summary

| Width | Shell | Portfolio | Basket | Builder |
|---|---|---|---|---|
| ≥ 1280 | Sidebar + top bar | 3 card columns | Main + 340px ticket | Builder + 340px ticket |
| 1024–1279 | Sidebar + top bar | 2 columns | Main + ticket | Builder + ticket |
| 768–1023 | Top bar + bottom tabs | 2 columns | Ticket above main | One column, ticket below |
| < 768 | Top bar + bottom tabs | 1 column | Ticket above, table rows expand | One column, sticky hold bar |

---

## 11. Implementation notes

- **Files:** the screens live in `app/app/`. Styles in `app/app/app.css` get rewritten to the new tokens, scoped under `.app` with `app-` prefixed classes where they could clash with Tailwind (same approach as `.lp`).
- **Tokens:** move the colour, type and spacing tokens from `landing.css` into one shared `:root` block in `globals.css`, so the landing page and the app read the same values. Then delete the old amber/indigo tokens and `ui.css` once nothing uses them.
- **Fonts:** the app switches from Bricolage Grotesque / Hanken Grotesk to Geist, JetBrains Mono and Geist Pixel. Drop the old two from `layout.tsx` when the app no longer uses them.
- **Logo:** replace the half-orange/half-white circle `Mark` in `app/app/layout.tsx` with the landing's pixel "E" (`app/components/lp/logo.tsx`).
- **Behaviour doesn't change:** data loading (`baskets.ts`, `markets.ts`), transactions (`basket-tx.ts`, `open-basket.ts`), Jupiter swaps and the hold hook stay as they are. This is a visual and layout pass.
- **Checks:** screenshot all three screens at 1440, 1024 and 390, in each state (no wallet, loading, empty, with baskets, error). Run tsc, eslint and the impeccable detector.

---

## 12. Open decisions

1. **Gain and loss colours.** Orange already means long and white means short, so P&L needs its own pair. Options:
   - **(Recommended) Muted green and red** for P&L only (`#3FCF8E` / `#FF4D4D`), always with a sign. Familiar to traders; doesn't collide with orange or white.
   - Monochrome P&L: white text, sign only, loss in `#999`. Purest to the palette, slower to scan.
2. **Fourth summary stat.** Leave it out unless Phoenix gives us a real daily P&L or funding figure.
3. **Deposit QR code.** Nice for phone wallets, not needed for launch.
4. **Explore basket list.** Approve, cut or add to the draft in section 8 before it's built.
