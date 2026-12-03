"use client";

import {
  maxBasketLeverage,
  planBasket,
  type BasketPlan,
  type LegIssue,
  type PhoenixAccounts,
} from "@equinox/client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useHold } from "../../components/use-hold";
import {
  MAX_LEGS,
  MIN_AMOUNT,
  TEMPLATES,
  healthLabel,
  pct,
  usd,
  type Side,
} from "../data";
import type { LiveMarket } from "../markets";
import { saveBasketRecord } from "../baskets";
import { describeError } from "../errors";
import { client, useAccount } from "../providers";
import { AllocationBar } from "./allocation-bar";
import { openBasket, type OpenedBasket } from "./open-basket";
import { useOrderBooks } from "./use-order-books";
import type { CatalogBasket } from "../catalog";

type Sending =
  | { state: "idle" }
  | { state: "sending" }
  | { state: "failed"; message: string }
  | { state: "opened"; result: OpenedBasket };

type Draft = { ticker: string; side: Side; weight: number };
type Template = (typeof TEMPLATES)[number];

/**
 * SOL a first basket can need: registering the Phoenix account (~0.0085 SOL in
 * deposits), up to three token accounts (~0.0061), and network fees.
 */
const MIN_SOL = 0.015;

const LEVERAGE = [1, 2, 3, 5, 10, 20, 25];
/** The app's ceiling, even where Phoenix allows more (FX goes to 100×). */
const MAX_LEVERAGE = 25;
/** Room left under the basket's limit for "Max", since the mark price and price impact move the real margin. */
const MAX_HEADROOM = 0.98;
/** Above this, the builder spells out how close liquidation is. */
const HIGH_LEVERAGE = 10;
/** Worst price move accepted on any leg; past it, the whole basket stays closed. */
const SLIPPAGE_BPS = 50;

const ISSUE: Record<LegIssue, string> = {
  "no-price": "has no live price right now",
  "below-minimum": "is below the smallest size this market takes",
  "above-maximum": "is above the largest size this market allows",
  "thin-book": "doesn't have enough orders to fill this size",
  slippage: `would move the price more than ${SLIPPAGE_BPS / 100}%`,
};

/** Splits 100 evenly, giving the remainder to the first legs. */
const even = (n: number) =>
  Array.from(
    { length: n },
    (_, i) => Math.floor(100 / n) + (i < 100 % n ? 1 : 0),
  );

const fromTemplate = (t: Template): { name: string; legs: Draft[] } => {
  const w = even(t.legs.length);
  return { name: t.name, legs: t.legs.map((l, j) => ({ ...l, weight: w[j] })) };
};

/** Margin health once open: 1 with no losses, 0 at liquidation. */
const healthOf = (plan: BasketPlan, amount: number) =>
  Math.max(
    0,
    Math.min(
      1,
      (plan.equityUsd - plan.maintenanceUsd) /
        Math.max(1e-9, amount - plan.maintenanceUsd),
    ),
  );

const solscan = (sig: string) => `https://solscan.io/tx/${sig}`;

export function Builder({
  markets,
  phoenix,
  preset,
}: {
  markets: LiveMarket[];
  phoenix: PhoenixAccounts;
  /** An Explore basket to start from; it joins the "Start from" chips, selected. */
  preset?: CatalogBasket;
}) {
  const account = useAccount();
  const byTicker = useMemo(
    () => new Map(markets.map((m) => [m.ticker, m])),
    [markets],
  );
  const groups = useMemo(
    () => [...new Set(markets.map((m) => m.group))],
    [markets],
  );
  // Themes whose every market a basket can trade (GOLD, SILVER and oil are isolated-only on Phoenix).
  const templates = useMemo(() => {
    const live = (t: Template) => t.legs.every((l) => byTicker.has(l.ticker));
    const list = TEMPLATES.filter(live);
    return preset && live(preset) && !list.some((t) => t.name === preset.name)
      ? [preset, ...list]
      : list;
  }, [byTicker, preset]);
  const first = preset
    ? Math.max(
        0,
        templates.findIndex((t) => t.name === preset.name),
      )
    : 0;

  const [template, setTemplate] = useState<number | null>(
    templates.length ? first : null,
  );
  const [name, setName] = useState(() =>
    templates.length ? templates[first].name : "My basket",
  );
  const [legs, setLegs] = useState<Draft[]>(() =>
    templates.length
      ? fromTemplate(templates[first]).legs
      : [{ ticker: "BTC", side: "long", weight: 100 }],
  );
  const [amount, setAmount] = useState("500");
  const [leverage, setLeverage] = useState(2);
  const [sending, setSending] = useState<Sending>({ state: "idle" });
  const { books, failed } = useOrderBooks(legs.map((l) => l.ticker));

  const pick = (i: number | null) => {
    setTemplate(i);
    if (i === null) {
      setName("My basket");
      setLegs([{ ticker: "BTC", side: "long", weight: 100 }]);
    } else {
      const t = fromTemplate(templates[i]);
      setName(t.name);
      setLegs(t.legs);
    }
    open.reset();
    setSending({ state: "idle" });
  };

  const rebalance = (next: Omit<Draft, "weight">[]) => {
    const w = even(next.length);
    setLegs(next.map((l, i) => ({ ...l, weight: w[i] })));
  };
  const update = (i: number, patch: Partial<Draft>) =>
    setLegs(legs.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const addLeg = () => {
    const free = markets.find((m) => !legs.some((l) => l.ticker === m.ticker));
    if (free) rebalance([...legs, { ticker: free.ticker, side: "long" }]);
  };

  // Phoenix margins the whole basket together, so high-leverage legs make room for low-leverage ones.
  const limit = maxBasketLeverage(
    legs.flatMap((l) => {
      const m = byTicker.get(l.ticker);
      return m ? [{ weight: l.weight, terms: m.terms }] : [];
    }),
  );
  const maxPick = Math.max(
    1,
    Math.min(MAX_LEVERAGE, Math.floor(limit * MAX_HEADROOM)),
  );

  // Preview, sized from the live order books.
  const value = Number(amount) || 0;
  const tickers = legs.map((l) => l.ticker);
  const distinct = new Set(tickers).size === tickers.length;
  const loading = legs.some((l) => !books[l.ticker]);
  const plan =
    distinct && value > 0 && !loading
      ? planBasket({
          amountUsd: value,
          leverage,
          slippageBps: SLIPPAGE_BPS,
          legs: legs.map((l) => {
            const m = byTicker.get(l.ticker)!;
            return {
              market: m.market,
              terms: m.terms,
              side: l.side,
              weight: l.weight,
              book: books[l.ticker],
              funding8h: m.funding8h,
            };
          }),
        })
      : null;
  // useHold always calls the latest version of this callback, so it sees the current plan.
  const open = useHold(1400, () => {
    if (!account?.signer || !plan?.orders) return;
    setSending({ state: "sending" });
    openBasket({
      client,
      owner: account.signer,
      phoenix,
      amountUsd: value,
      orders: plan.orders,
    })
      .then((result) => {
        saveBasketRecord(account.address, result.basketId, {
          name: name.trim() || "My basket",
          view: template !== null ? templates[template].view : undefined,
          openedAt: result.openedAt,
          pnlBaseline: result.pnlBaseline,
        });
        setSending({ state: "opened", result });
        account.refresh();
      })
      .catch((e: unknown) =>
        setSending({
          state: "failed",
          message: describeError(e),
        }),
      );
  });
  const notional = plan?.notionalUsd ?? value * leverage;
  const longSize = plan?.longUsd ?? 0;
  const sizeOf = (i: number) =>
    plan?.legs[i].notionalUsd ?? (value * leverage * legs[i].weight) / 100;
  const badLeg = plan?.legs.find((l) => l.issue);
  const unpriced = legs.find(
    (l) => !books[l.ticker] && failed.includes(l.ticker),
  );
  const balance = account?.usdc ?? null;
  const sol = account?.sol ?? null;

  const problem =
    legs.length === 0
      ? "Add at least one market."
      : !distinct
        ? "Each market can appear once."
        : value < MIN_AMOUNT
          ? `Enter at least ${usd(MIN_AMOUNT)}.`
          : balance !== null && value > balance
            ? `You have ${usd(balance, { cents: true })} USDC in your wallet.`
            : sol !== null && sol < MIN_SOL
              ? `Your wallet has ${sol.toFixed(4)} SOL. Opening a basket can need up to ${MIN_SOL} SOL for network fees and account setup. Add some SOL and try again.`
              : unpriced
                ? `Couldn't load prices for ${unpriced.ticker}. Retrying…`
                : loading
                  ? "Loading live prices…"
                  : badLeg
                    ? `${badLeg.symbol} ${ISSUE[badLeg.issue!]}.`
                    : plan?.overLeveraged
                      ? `This basket allows up to ${maxPick}× leverage. Lower it, or give more weight to markets that allow more.`
                      : !account
                        ? "Connect a wallet to open this basket."
                        : !account.signer
                          ? "This wallet can't sign transactions."
                          : null;

  if (sending.state === "opened") {
    const { result } = sending;
    return (
      <div className="page builder-done">
        <p className="label">Basket {result.basketId.toString()}</p>
        <h1 className="page-title">{name} is open</h1>
        <p className="panel-copy">
          All {legs.length} legs filled together: {usd(notional)} across{" "}
          {tickers.join(", ")}.
        </p>
        <p className="panel-copy">
          {result.registerSignature ? (
            <>
              <a
                href={solscan(result.registerSignature)}
                target="_blank"
                rel="noreferrer"
              >
                Basket account on Solscan
              </a>{" "}
              ·{" "}
            </>
          ) : null}
          {result.depositSignature === result.openSignature ? (
            <a
              href={solscan(result.openSignature)}
              target="_blank"
              rel="noreferrer"
            >
              Deposit and open on Solscan
            </a>
          ) : (
            <>
              <a
                href={solscan(result.depositSignature)}
                target="_blank"
                rel="noreferrer"
              >
                Deposit on Solscan
              </a>{" "}
              ·{" "}
              <a
                href={solscan(result.openSignature)}
                target="_blank"
                rel="noreferrer"
              >
                Open on Solscan
              </a>
            </>
          )}
        </p>
        <div className="done-actions">
          <Link
            href={`/app/basket/${result.basketId}`}
            className="btn btn-light"
          >
            Go to basket
          </Link>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              open.reset();
              setSending({ state: "idle" });
            }}
          >
            Build another
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      {/* The top bar already shows the page name; the heading stays for screen readers. */}
      <h1 className="sr-only">New basket</h1>

      <div className="templates" role="group" aria-label="Start from">
        <span className="label templates-label" aria-hidden>
          Start from
        </span>
        {templates.map((t, i) => (
          <button
            key={t.name}
            type="button"
            className="chip"
            aria-pressed={template === i}
            onClick={() => pick(i)}
          >
            {t.name}
          </button>
        ))}
        <button
          type="button"
          className="chip"
          aria-pressed={template === null}
          onClick={() => pick(null)}
        >
          Blank
        </button>
      </div>

      <div className="basket-grid">
        <div className="basket-main">
          <div className="panel">
            <label className="label" htmlFor="basket-name">
              Name
            </label>
            <input
              id="basket-name"
              className="name-input"
              value={name}
              maxLength={40}
              onChange={(e) => setName(e.target.value)}
            />
            {template !== null ? (
              <p className="panel-copy">{templates[template].view}</p>
            ) : null}
          </div>

          <div className="panel">
            <div className="panel-row">
              <h2 className="panel-title">Legs</h2>
              <span className="panel-copy">
                {legs.length} of {MAX_LEGS}
              </span>
            </div>

            <ul className="draft-legs">
              {legs.map((l, i) => (
                <li key={i} className="draft-leg">
                  <select
                    aria-label={`Market for leg ${i + 1}`}
                    value={l.ticker}
                    onChange={(e) => update(i, { ticker: e.target.value })}
                  >
                    {groups.map((g) => (
                      <optgroup key={g} label={g}>
                        {markets
                          .filter((m) => m.group === g)
                          .map((m) => (
                            <option key={m.ticker} value={m.ticker}>
                              {m.ticker} · {m.name}
                            </option>
                          ))}
                      </optgroup>
                    ))}
                  </select>
                  <div
                    className="side-toggle"
                    role="group"
                    aria-label={`Side for ${l.ticker}`}
                  >
                    {(["long", "short"] as const).map((s) => (
                      <button
                        key={s}
                        type="button"
                        aria-pressed={l.side === s}
                        className={`side-btn side-btn-${s}`}
                        onClick={() => update(i, { side: s })}
                      >
                        {s === "long" ? "Long" : "Short"}
                      </button>
                    ))}
                  </div>
                  <span className="draft-weight">{l.weight}%</span>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Remove ${l.ticker}`}
                    disabled={legs.length === 1}
                    onClick={() => rebalance(legs.filter((_, j) => j !== i))}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>

            {legs.length < MAX_LEGS ? (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={addLeg}
              >
                Add market
              </button>
            ) : null}

            <div className="alloc-wrap">
              <div className="panel-row">
                <p className="label">Weights</p>
                <button
                  type="button"
                  className="panel-link"
                  onClick={() => rebalance(legs)}
                >
                  Split evenly
                </button>
              </div>
              <AllocationBar
                legs={legs}
                onChange={(w) =>
                  setLegs(legs.map((l, i) => ({ ...l, weight: w[i] })))
                }
              />
              <p className="input-hint">
                Drag a divider, or focus it and use the arrow keys.
              </p>
            </div>
          </div>
        </div>

        <aside className="ticket-panel" aria-label="Order preview">
          <label htmlFor="amount" className="label">
            Amount
          </label>
          <div className="amount">
            <span className="amount-prefix">$</span>
            <input
              id="amount"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
            />
            {balance !== null ? (
              <button
                type="button"
                className="panel-link"
                onClick={() => setAmount(String(Math.floor(balance)))}
              >
                Max
              </button>
            ) : null}
          </div>
          <p className="input-hint">
            {!account
              ? "Connect a wallet to see your USDC."
              : balance === null
                ? account.usdcFailed
                  ? "Couldn't load your balance. Retrying…"
                  : "Loading your balance…"
                : `${usd(balance, { cents: true })} USDC in your wallet`}
          </p>

          <div className="panel-row">
            <p className="label">Leverage</p>
            <button
              type="button"
              className="panel-link"
              aria-pressed={leverage === maxPick}
              onClick={() => setLeverage(maxPick)}
            >
              Max {maxPick}×
            </button>
          </div>
          <div
            className="seg seg-wide seg-leverage"
            role="group"
            aria-label="Leverage"
          >
            {LEVERAGE.map((x) => (
              <button
                key={x}
                type="button"
                aria-pressed={leverage === x}
                disabled={x > maxPick}
                title={
                  x > maxPick
                    ? `This basket allows up to ${maxPick}×`
                    : undefined
                }
                onClick={() => setLeverage(x)}
              >
                {x}×
              </button>
            ))}
          </div>
          {plan && leverage > HIGH_LEVERAGE ? (
            <p className="input-hint input-hint-warn">
              At {leverage}×, a {pct(plan.liquidationMove)} move against this
              basket can liquidate it.
            </p>
          ) : !LEVERAGE.includes(leverage) ? (
            <p className="input-hint">Using {leverage}×.</p>
          ) : null}

          <div
            className="preview-split"
            aria-label={`Long ${usd(longSize)}, short ${usd(notional - longSize)}`}
          >
            <span className="split" aria-hidden>
              {longSize > 0 ? (
                <span className="split-long" style={{ flexGrow: longSize }} />
              ) : null}
              {notional - longSize > 0 ? (
                <span
                  className="split-short"
                  style={{ flexGrow: notional - longSize }}
                />
              ) : null}
            </span>
            <span className="preview-split-labels">
              <span>Long {usd(longSize)}</span>
              <span>Short {usd(notional - longSize)}</span>
            </span>
          </div>

          <ul className="preview-legs">
            {legs.map((l, i) => (
              <li key={i}>
                <span>
                  <span className={`side side-${l.side}`}>
                    {l.side === "long" ? "L" : "S"}
                  </span>{" "}
                  {l.ticker}
                </span>
                <span>{usd(sizeOf(i))}</span>
              </li>
            ))}
          </ul>

          <dl className="facts-list">
            <div>
              <dt>Position size</dt>
              <dd>{usd(notional)}</dd>
            </div>
            <div>
              <dt>Price impact</dt>
              <dd>
                {plan ? `≈ ${usd(plan.impactUsd, { cents: true })}` : "…"}
              </dd>
            </div>
            <div>
              <dt>Fees</dt>
              <dd>{plan ? usd(plan.feesUsd, { cents: true }) : "…"}</dd>
            </div>
            <div>
              <dt>Funding per day</dt>
              <dd>
                {!plan
                  ? "…"
                  : Math.abs(plan.fundingPerDayUsd) < 0.01
                    ? "Under $0.01"
                    : `${plan.fundingPerDayUsd >= 0 ? "Pay" : "Get"} ${usd(Math.abs(plan.fundingPerDayUsd), { cents: true })}`}
              </dd>
            </div>
            <div>
              <dt>Max price move</dt>
              <dd>{pct(SLIPPAGE_BPS / 10_000)} per market, or nothing opens</dd>
            </div>
            <div>
              <dt>Liquidation</dt>
              <dd>
                {plan
                  ? `${pct(plan.liquidationMove, { digits: 0 })} move against you · ${healthLabel(healthOf(plan, value))}`
                  : "…"}
              </dd>
            </div>
          </dl>

          <button
            type="button"
            className="hold"
            {...open.bind}
            disabled={problem !== null || sending.state === "sending"}
            aria-describedby="open-status"
          >
            <span
              className="hold-fill"
              style={{ transform: `scaleX(${open.progress})` }}
              aria-hidden
            />
            <span className="hold-label">Hold to open basket</span>
          </button>
          <p id="open-status" className="panel-status" role="status">
            {sending.state === "sending"
              ? "Confirm in your wallet…"
              : sending.state === "failed"
                ? sending.message
                : (problem ??
                  (open.phase === "holding"
                    ? "Opening every leg at once…"
                    : open.phase === "released"
                      ? "You let go early. Nothing opened."
                      : `All ${legs.length} legs open together, or none do.`))}
          </p>
          {sending.state === "failed" ? (
            <button
              type="button"
              className="panel-link"
              onClick={() => {
                open.reset();
                setSending({ state: "idle" });
              }}
            >
              Try again
            </button>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
