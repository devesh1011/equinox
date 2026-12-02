# Equinox design system (from hydradb.com)

The Equinox landing page and dashboard copy the visual system of [hydradb.com](https://hydradb.com): its theme, fonts, type scale, colours, spacing, components, section structure and motion. This file records all of it, measured from the live site on 2026-12-02, so the rebuild can follow it exactly.

How it was measured: computed styles, `@font-face` rules, CSS variables and keyframes were read from the rendered page at 1440×900 and 390×844 in a real browser, plus screenshots of every section, the hover states and the hero load sequence. The site is built in Framer.



**What we copy:** the design language (tokens, type, layout, components, motion patterns).
**What we don't copy:** HydraDB's words, logo, customer logos, tweets, benchmark numbers, illustrations or font files. Equinox keeps its own content and the rules in PRODUCT.md: no invented users, volume or testimonials, and example numbers are labelled as examples.

---

## 1. The look in one paragraph

Pure black page, white text, one hot orange accent (`#FF571A`). Everything is square: buttons have no radius, list bullets are small squares, the logo is made of pixel squares, and decorative blocks are pixel grids. Large headlines are set in a pixel font (hero) or a tight grotesk (sections). Structure is drawn with 1px grey hairlines, not shadows: sections sit inside framed boxes whose side lines run down the page at the gutter. Diagrams are code-drawn: dot grids, dashed connectors with marching-ants motion, node boxes, and animated canvas graphs. Grey does most of the work; orange marks the one thing that matters in each view.

---

## 2. Colour tokens

Dark only. The site sets `color-scheme: light dark` but renders no light theme.

### Core

| Token | Value | Use |
|---|---|---|
| `--bg` | `#000000` | Page background, FAQ and footer boxes |
| `--accent` | `#FF571A` | Primary button, active tab, small markers, section eyebrow titles, chart line for "us" |
| `--accent-soft` | `rgba(255, 87, 25, 0.12)` → `0.04` → transparent | Vertical gradient wash on the active card |
| `--accent-ring` | `rgba(255, 87, 26, 0.12)` 3px spread | Focus/glow ring around an orange marker |
| `--yellow` | `#F9C425` (also seen `#FFC422`) | Third chart series only |
| `--white` | `#FFFFFF` | Headlines, primary text, secondary button |
| `--white-2` | `#F8F8F8` | Nav links, pricing titles, pricing buttons |

### Text greys

| Token | Value | Use |
|---|---|---|
| `--text` | `#FFFFFF` | Headlines, active items |
| `--text-2` | `#DEDEDE` / `#EEEEEE` | Pricing bullet text, h3 in panels |
| `--text-sub` | `#A6A6A6` | Hero paragraph, small labels, numbered-list numbers |
| `--text-muted` | `#999999` | Section sub-headlines, stat captions, inactive tab text |
| `--text-dim` | `#8C8C8C` | Mono metadata |
| `--text-faint` | `#777777` | Mono uppercase labels (benchmark names) |
| Alpha whites | `rgba(255,255,255, .72 / .62 / .55 / .44 / .32)` | Same steps as above, used inside interactive components. `.44` = inactive tab title, `.32` = inactive tab caption |

### Surfaces (darkest to lightest)

| Token | Value | Use |
|---|---|---|
| `--surface-0` | `#050505` | Deepest inset |
| `--surface-1` | `#0A0A0A` / `#0B0B0B` | Big panels (architecture diagram, comparison panel) |
| `--surface-2` | `#0D0D0D` / `#101010` | Pricing cards, active tab |
| `--surface-3` | `#121212` / `#141414` | Node boxes in diagrams |
| `--surface-4` | `#1C1C1C` / `#222222` | Nav link hover/active pill, diagram node fill |
| `--surface-glass` | `rgba(8, 8, 8, 0.88)` + `backdrop-filter: blur(24px) saturate(1.8)` | Floating bars |
| `--surface-menu` | `rgba(12, 12, 13, 0.94)` | Dropdown menu |
| `--surface-card` | `rgba(255, 255, 255, 0.10)` | Testimonial cards (reads as about `#1A1A1A`) |

### Lines

| Token | Value | Use |
|---|---|---|
| `--line` | `#353535` (1px solid) | Default borders: buttons, boxes, framed sections |
| `--line-2` | `#262626` (1px solid) | Hairline dividers, list rules, table rows |
| `--line-3` | `#1C1C1C` | Faintest rule |
| `--line-accent` | `#FF571A` (1px) | Selected tab or selected node border |
| Inset ring | `inset 0 0 0 1px rgba(255,255,255,.16)` | Small chips and toggles |
| Dashed | `1px dashed #353535` | Diagram groups ("plugin" boxes, namespace frame) |

### Patterns (all CSS, no images)

```css
/* dot grid behind diagrams */
background-image: radial-gradient(rgba(255,255,255,.16) 1px, transparent 1.2px);
background-size: 16px 16px;            /* fainter variant: .075 alpha, 1.3px */

/* vertical hairline rhythm (column guides) */
background: repeating-linear-gradient(90deg, #202020 0 1px, transparent 1px 32px);

/* "barcode" texture, used on small strips */
background: repeating-linear-gradient(90deg, rgba(255,255,255,.09) 0 5px, transparent 5px 7px);

/* edge fades on marquees and long panels */
background: linear-gradient(transparent, #000 72px);     /* also 78% stop variant */

/* soft spotlight */
background: radial-gradient(closest-side, rgba(255,255,255,.035), transparent);
```

---

## 3. Typography

### Families on the site

| Role | HydraDB font | Licence | Equinox uses |
|---|---|---|---|
| Hero headline, marquee caption | **Geist Pixel** 400 | Free (OFL), on Google Fonts | `next/font/google` → `Geist_Pixel` (same font) |
| Section headlines, all UI text, buttons | **Aeonik** Regular 400 + Medium 500 (CoType Foundry) | **Commercial.** HydraDB serves the *TRIAL* files | **Geist** 400/500 (closest free match), or buy Aeonik and drop it in via `next/font/local` |
| Hero paragraph, small numbered lists | **Inter** 400 | Free | `next/font/google` → `Inter` |
| Code, labels, counts, paths | **JetBrains Mono** 400/500, **Geist Mono** 400 | Free | `JetBrains_Mono` + `Geist_Mono` |
| (loaded, rarely used) | Fragment Mono 400 | Free | Skip |

Rule of thumb: **pixel** for the one hero statement, **grotesk** for every other heading and the UI, **Inter** for long reading text, **mono** for anything that's data, a label, a path or a count.

Do not hotlink or self-host HydraDB's Aeonik files. They are trial copies and not licensed for our use.

### Type scale (desktop, 1440)

Line heights are given as ratios so they carry to other sizes.

| Style | Font | Size | Weight | Line height | Tracking | Colour | Where |
|---|---|---|---|---|---|---|---|
| `display-pixel` | Geist Pixel | 60px | 400 | 1.06 | −0.01em (−0.6px) | `#FFF` | Hero h1 only |
| `display` | Aeonik/Geist | 60px | 400 | 1.10 | −0.025em (−1.5px) | `#FFF` | Every section h2 |
| `stat` | Aeonik/Geist | 48px | 400 | 1.00 | −0.03em (−1.44px) | `#FFF` | Big numbers |
| `h3` | Aeonik/Geist | 36px | 400 | 1.15 | −0.01em | `#EEE` | Heading inside a panel |
| `h4` | Aeonik/Geist | 32px | 400 | 1.1–1.2 | −0.015em | `#F8F8F8` | Pricing tier name and price |
| `list-xl` | Aeonik/Geist | 26px | 400 | 1.23 | −0.015em | `#FFF` | Big numbered grid items |
| `faq-q` | Aeonik/Geist | 24px | 400 | 1.10 | −0.01em | `#FFF` | Accordion questions, footer wordmark |
| `lead` | Aeonik/Geist | 23px | 400 | 1.20 | −0.01em | `#999` | Sub-headline under an h2 |
| `lead-2` | Aeonik/Geist | 20–22px | 400 | 1.2–1.4 | −0.01em | `#999` or `.5`–`.62` white | Smaller sub-headlines |
| `quote` | Aeonik/Geist | 20px | 400 | 1.35 | 0 | `#FFF` | Question in the demo panel |
| `hero-body` | Inter | 19px | 400 | 1.45 | −0.006em | `#A6A6A6` | Hero paragraph |
| `body-lg` | Inter / Aeonik | 18px | 400 | 1.35–1.40 | −0.01em | `#A6A6A6` / `#999` | Panel paragraphs |
| `ui` | Aeonik Medium/Geist 500 | 17px | 500 | 1.40 | −0.01em | `#FFF` | Buttons, tabs, diagram node titles |
| `body` | Aeonik/Geist | 16px | 400 | 1.2–1.5 | −0.01em | `#DEDEDE` / `.72` | Lists, FAQ answers (lh 1.5) |
| `nav` | Aeonik/Geist | 15px | 400 | normal | 0 | `#F8F8F8` | Nav links, "Log in" |
| `small` | Aeonik/Geist | 14–14.5px | 400 | 1.3–1.45 | −0.01em | `.6` white | Captions, sub-labels |
| `micro` | Inter | 12px | 400 | 1.4 | −0.02em | `#A6A6A6` | "01" "02" list numbers |
| `mono` | JetBrains Mono | 14px | 400 | 1.0 | −0.01em | `#FFF` + `.55` | Copy-prompt box |
| `mono-sm` | JetBrains Mono | 12–13px | 400 | 1.2 | 0 | `#8C8C8C` / `#E1E1E1` | Paths, metadata |
| `label` | JetBrains Mono | 12px | 500 | 1.2 | +0.06em, UPPERCASE | `#777` | Benchmark names, edge labels (11px) |
| `chip-mono` | Geist Mono | 11px | 400 | 1.0 | +0.02em | `#F8F8F8` / `.5` | Human/AI toggle |
| `count` | Geist Mono | 13px | 400 | 1.0 | 0 | `.62` white | GitHub star count |
| `mission` | Aeonik/Geist | 18px | 400 | 1.0 | +0.06em | `#EDEDEA` | Footer mission line |

Mobile (390): hero pixel h1 about **40px** (5 lines), hero paragraph about **18px** with taller line height, section h2 about **40px**. Body sizes stay the same.

Text treatments:
- Headings use sentence case except the community heading, which uses `text-transform: capitalize`.
- One phrase per heading can be dimmed instead of coloured: "relevance & **Postgres isn't enough**" with the tail at `.4` white that scrubs to white on scroll (see Motion).
- Benchmark stats: big number + a small grey `%` set at half size (24px, `#999`) and raised.

---

## 4. Layout and spacing

| Thing | Value |
|---|---|
| Design width | 1440px |
| Side gutter | **65px** desktop (content width 1310px), **20px** mobile |
| Base unit | 4px |
| Section padding | 80–96px top, 56–80px bottom |
| Hero | starts 113px from the top; copy column about 790px wide; 605×605 graph canvas on the right |
| Heading → sub-headline gap | about 24px |
| Sub-headline → content gap | 56–80px |
| Grid gaps | 16–24px between cards; 3- and 4-column grids |
| Radius | **0** for buttons, inputs, tabs, cards, sections. **6px** only for the big diagram panels. 2px on tiny chips, 50% on dots and avatars |
| Shadows | Almost none. Depth comes from surface steps and 1px lines. The only real shadow is on the dropdown (`0 16px 40px rgba(0,0,0,.6)`) |

**Framed sections.** From pricing down, each section sits in a box drawn with 1px `#353535` lines at the 65px gutters. The vertical lines carry on between sections, so the lower half of the page reads like one long ruled sheet. Full-width horizontal rules (`#262626`) separate the major bands: above benchmarks, above pricing, above the footer.

**Numbered rows.** Lists are rows with a 1px top rule, a tiny grey number (`01`, mono or Inter 12px) top-left, and the item text beside it.

---

## 5. Components

### Navigation bar
- Not a floating pill. A full-width transparent bar, 56px tall, content aligned to the 65px gutters.
- Left: logo (pixel "H" mark in orange + "HydraDB" 17px medium, −0.01em).
- Centre: links at 15px, `#F8F8F8`, padding 8px 12px. **Hover and active:** a square-cornered `#1C1C1C` fill. **Scroll spy:** the link for the section in view stays filled (Architecture → Evals → Pricing → Resources as you scroll).
- "Resources ⌄" opens a dropdown: `rgba(12,12,13,.94)`, 1px inset white `.1` ring, big soft shadow, items as a title (15px white) over a caption (13px grey). It enters with a 4px drop and fade (`nxbIn`). External links get a small `↗`.
- Right: a split GitHub button (bordered `#353535`, h36: "Star" | mono count), "Log in" text link, orange "Sign up" (h36, padding 0 16px, 15px medium).
- Mobile: logo, a bordered GitHub count chip, and a two-line hamburger.

### Buttons (all square)
| Variant | Spec |
|---|---|
| Primary | `#FF571A` fill, white text, 17px medium, h48, padding 12px 18px, radius 0 |
| Secondary | `#FFFFFF` / `#F8F8F8` fill, `#0A0A0A` text, same size |
| Outline | transparent, 1px `#353535`, `#F8F8F8` text (for example "View on GitHub ↗") |
| Small (nav) | h36, 15px |
| Hover | a 1px outline drawn ~3px outside the button (focus-ring style). No colour shift, no lift |
- Hero buttons are equal width (191px), side by side with an 8px gap. On mobile they split the row 50/50.

### Copy-prompt box
A one-line mono command box under the hero buttons, the same width as the two buttons together:
- h43, 1px `#353535` border, near-black fill.
- Content: a 6px orange square, then "Copy setup prompt" in white and "for your agent" at `.55`, all JetBrains Mono 14px.
- Right side: a copy icon, a 1px divider, and a chevron that opens more options.
- For Equinox this becomes a one-line action: for example a copyable basket share link or a CLI/agent prompt.

### Logo marquee
- Caption centred in **Geist Pixel 20px**.
- A row of grey-scale (`filter: grayscale(1)`) logos scrolling left on a linear loop (`translate3d(-1800px)`), with black edge fades on both sides.

### Numbered feature row
- 3 columns separated only by a top 1px rule.
- Each item has a small number (`01`) and 18px white text. A grey label sits above the row ("Database that continuously improves:").

### Diagram panel
- `#0B0B0B` panel, 1px `#262626` border, radius 6px, padding 20–24px.
- Orange 20px bold eyebrow title ("Complete architecture"), then grey 17px subtitle.
- Node boxes: `#141414`, 1px `#353535`, a 17px title and a 14px grey caption, centred.
- Optional nodes use a **dashed** border.
- Connectors are dashed SVG lines with **marching ants** (`stroke-dashoffset` loop) and a small orange square where a flow starts.
- Storage tiers use mono text and `→` arrows.

### Tabbed explorer (use cases)
- Left column, 280px: a vertical list of tabs, each 111px tall with padding 16px and a 1px top rule. Each tab has an icon, a title (16px) and a caption (14.5px).
  - Inactive: title `.44`, caption `.32`.
  - Active: `#0D0D0D` fill, white text, and a thin orange progress line along the bottom (auto-advance timer).
- Right: a dot-grid canvas with node boxes joined by right-angle dotted connectors, edge labels in mono UPPERCASE, and the active path lit in orange. A small "01" step badge (white square, black 9px mono) sits on the active node.
- Under the canvas sits a Q&A panel:
  - "Ask" label, then the question in 20px quotes.
  - Three numbered steps (Traverse / Search / Resolve). The active step is white; the others are at `.3`–`.38`.
  - An "Answer" row, with a right-aligned grey note.
- Mobile: tabs become a horizontal scroll row of bordered chips with the active one outlined in orange.

### Stat row (benchmarks)
- Full-bleed band between two horizontal rules. Five equal cells split by vertical 1px lines.
- Each cell has padding 24px, then:
  - 48px number with a small grey `%`.
  - 17px grey caption.
  - Mono uppercase label (`#777`, +0.06em) with a `↗` arrow on the right.
- The whole cell is a link.

### Segmented tabs (comparison)
- A grey "Comparison" label (14px medium, `.45`).
- A bordered group of two tabs, 17px medium. Active: orange fill, white text, enters with a colour fade (`hdTabOn`). Inactive: grey text.
- Switching swaps the content below with a 10px rise and fade (`hdSwapIn`).

### Line chart card
- `#0A0A0A` card with a 1px border and a 17px title.
- Axes in 12px grey, faint horizontal gridlines.
- Series: orange for "us", white for competitor A, yellow for competitor B. Each series has an end dot and an inline value label in the series colour.
- A square-swatch legend sits below.

### Pricing cards
- Four columns inside the framed section. Each card is `#0D0D0D` with a 1px border and a horizontal rule between its two halves.
- Top half: name (32px) and one-line description (17px grey).
- Bottom half:
  - Price (32px) with a grey "min usage" line.
  - Square-bullet list (16px, `#DEDEDE`, grey 5px squares).
  - Full-width h48 button pinned to the bottom. The free tier uses an outline button; paid tiers use the white button.

### Testimonial wall
- Two rows of 380×314 cards scrolling in opposite directions (`tw3`, translate −50%), with black edge fades.
- Card: `rgba(255,255,255,.10)` fill, padding 24px, 16px text at `.55`. Footer: avatar circle, name (14px medium), handle (12px), and an X logo on the right.
- **For Equinox:** do not fill this with invented quotes. Use it only for real posts, or swap it for a factual strip such as live markets or supported assets.

### FAQ
- Framed box with a 60px heading. Top-right: an animated **pixel-block canvas**, a grid of grey squares that flicker, with one orange square.
- Rows: a 24px question, a `+` icon on the right, and a 1px `#262626` divider. The answer opens below at 16px, line height 1.5, `.72` white. Opening fades the answer up 6px; the bullet flashes orange then settles (`hfaq-born`).
- Last row: "Ask anything else" at `.4` white with a `→`. It's an input that sends the question to an assistant.

### Footer
- Framed box. Left: logo (24px) and three square social icons.
- Four link columns. Each column has a title (18px) and links (15px, `.72`, line height 30px) with tiny white square bullets.
- Background: a **canvas of vertical lines that curve inward and merge into one dotted line** at the centre, like roots or a funnel.
- Centred mission line (18px, +0.06em).
- Bottom bar under a rule: `© 2026 …` at 13px on the left, compliance badges on the right.

### Global floating pieces
- **Human / AI toggle**, fixed bottom-centre: a bordered 2-segment chip in Geist Mono 11px. "AI" swaps the page for its Markdown version (`GET / Accept: text/markdown`, with Copy and Raw buttons).
- **Chat bubble**, fixed bottom-right: a 56px orange circle with a white chat icon.

---

## 6. Motion

All motion is short, sharp and functional. Nothing bounces.

| Name | What | Spec |
|---|---|---|
| Hero words | Each word of the h1 is an inline-block that fades and rises in, staggered | per word ~60ms apart, 16px rise (`hdUp`) |
| Section reveal | Blocks fade and rise as they enter, with a blur-in on some | `hdUp` 16px; blur 14–16px → 0 |
| Scroll-scrub heading | Words of an h2 go from `.4` white to white as you scroll past | tie to `animation-timeline: view()` |
| Hero graph | Canvas of ~150 nodes and edges, grey, drifting slowly. Orange highlights travel along a path (a "traversal") and an orange edge lights up | canvas 2D, about 30fps is enough |
| Marching ants | Dashed connectors flow along their path | `stroke-dasharray` + `stroke-dashoffset: 0 → -6`, linear, infinite |
| Logo marquee | Constant leftward scroll | linear, infinite, translate −1800px |
| Testimonial marquee | Two rows, opposite directions | translate −50%, linear |
| Tab swap | Content under segmented tabs | 10px rise + fade, about 300ms |
| Tab auto-advance | Orange line fills along the active tab, then moves to the next | width 0 → 100% over a few seconds |
| Dropdown | Menu drops in | 4px down + fade (`nxbIn`), about 150ms |
| Caret | Blinking cursor in mono text | `opacity` 50% step (`hnblink`) |
| Pixel blocks | FAQ corner grid flickers square by square | canvas, random cells, orange accent cell |
| Footer roots | Converging line field | canvas, slow |

Reduced motion: stop the marquees, canvases and marching ants, and show final states.

---

## 7. Section structure of hydradb.com

Measured order and heights at 1440px (total about 9,260px).

| # | Section | Height | Layout |
|---|---|---|---|
| 0 | Nav | 56 | Transparent bar, scroll spy |
| 1 | Hero | ~830 | Left: pixel h1, grey paragraph, 2 buttons, copy box. Right: animated graph canvas. Bottom: logo marquee |
| 2 | Why (architecture) | ~1,550 | h2 + sub, numbered 3-col row, then two diagram panels (application flow, core database + storage tiers) |
| 3 | Primitives / use cases | ~1,270 | Lead line + 3×2 numbered grid, then a 3-col "what / when / why" row, then a sub-line, then the tabbed explorer with canvas and Q&A |
| 4 | Benchmarks | ~475 | h2 + sub with inline link, full-bleed 5-cell stat row |
| 5 | Versus | ~1,470 | h2 with scroll-scrub tail + sub, panel with segmented tabs, h3, paragraph and line chart |
| 6 | Pricing | ~655 | 4 cards in a framed box |
| 7 | Community | ~1,050 | Capitalised h2 with scroll-scrub tail, 2-row testimonial marquee |
| 8 | FAQ | ~785 | Framed box, h2 + pixel canvas, accordion, "ask anything" row |
| 9 | Footer | ~1,030 | Framed box, logo + socials, 4 link columns, roots canvas, mission line, legal bar |

The page alternates: **statement** (big h2 + grey sub on open black) → **proof** (a framed panel or diagram drawn in code) → **statement** → **proof**. Each proof is something you can watch work, not a picture of it.

---

## 8. Mapping to Equinox

Our content in their structure. The copy is drafted later; this is the skeleton.

| HydraDB section | Equinox section | Content |
|---|---|---|
| Nav | Nav | Logo, links (Baskets, How it works, FAQ, Docs ↗), "Launch app" in orange. No GitHub count unless the repo is public and the number is real |
| Hero (pixel h1 + graph) | Hero | Pixel h1 about baskets of perps in one click. Paragraph, "Launch app" + "How it works", copy box (copyable example basket, labelled as an example). Right canvas: a live **basket graph**, a centre basket node with leg nodes (BTC, SOL, NVDA, GOLD…), long legs lit orange, short legs white, with fills travelling along the edges together ("all legs or none") |
| Logo marquee | Market marquee | "Trade across crypto, stocks, gold and FX" in pixel 20px over a scrolling row of tickers in mono. No partner logos we don't have |
| Why + architecture diagrams | How a basket works | Numbered row (Pick a theme · Set long/short weights · Open every leg at once). Diagram panel: You → Equinox basket → Phoenix perps per leg, with marching-ants connectors. Second panel: one margin account, legs, health |
| Primitives grid + tabbed explorer | Themes / templates | 3×2 numbered grid of the five templates + Custom. Tabbed explorer: each tab is a theme, the canvas shows its legs and weights, the Q&A becomes "What you're betting on" → legs → "What happens if…" |
| Benchmarks stat row | Facts row | Only true facts: number of markets, max legs per basket, minimum size, fees. Anything illustrative gets an "Example" label |
| Versus + chart | Basket vs. single trades | Segmented tabs ("One trade at a time" / "Spreadsheet hedging"), h3, paragraph, and a chart labelled as an example |
| Pricing | Fees | Cards for what a basket costs (Phoenix fees, funding, no Equinox fee if true). Only verified numbers |
| Community wall | Skip until real | Replace with a ticker strip or remove |
| FAQ | FAQ | Same component, our questions |
| Footer | Footer | Same frame, link columns (Product, Built on, Legal), the roots canvas, mission line, `© 2026 Equinox` |

### Long and short colours
HydraDB has one accent. Equinox needs two sides. Recommended: **long = orange `#FF571A`**, **short = white `#F8F8F8`**, the same pairing HydraDB's own chart uses for "us vs. them". Yellow `#F9C425` stays for a third series or warnings. This replaces the old amber/indigo pair.

### Dashboard
The app screens (`/app`, `/app/basket/[id]`, `/app/new`) move to the same tokens:
- Black background with `#0A0A0A`–`#141414` panels and 1px `#262626`/`#353535` lines.
- Radius 0, square buttons, square bullets.
- Mono for every number and ticker, grotesk for labels.
- Orange only for the primary action and long legs.

The layouts we chose stay (basket desk, split builder with live ticket); only the visual layer changes.

---

## 9. Implementation notes

- **Fonts:** `Geist_Pixel`, `Geist`, `Geist_Mono`, `Inter`, `JetBrains_Mono` from `next/font/google` (all available in our Next version). They replace Bricolage Grotesque and Hanken Grotesk.
- **Tokens:** put sections 2–4 into `:root` custom properties in `globals.css`. Components read tokens only.
- **Canvases** (hero graph, pixel blocks, footer roots): small client components using `<canvas>` and `requestAnimationFrame`. Pause them when off-screen (IntersectionObserver) and stop them under reduced motion.
- **Tailwind clash:** avoid class names that collide with Tailwind utilities (`ring`, `grid`, `border`, `shadow`, `container`…). Prefix our component classes.
- **CSS:** don't hand-write `-webkit-` duplicates next to `backdrop-filter` or `mask-image`. Lightning CSS drops the unprefixed one.
- **Copy rules (PRODUCT.md):** no invented users, volume or testimonials. Example numbers are labelled. Never call Equinox a copy of another product.
