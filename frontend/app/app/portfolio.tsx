"use client";

import type { PhoenixAccounts } from "@equinox/client";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { useBaskets, type LiveBasket } from "./baskets";
import { CATALOG } from "./catalog";
import { MIN_AMOUNT, healthLabel, healthTone, pct, tone, usd } from "./data";
import { useOpenFunds } from "./funds";
import { useAccount } from "./providers";
import { ThemeCard } from "./theme-card";

export function Portfolio({ phoenix }: { phoenix: PhoenixAccounts }) {
  const account = useAccount();
  const openFunds = useOpenFunds();
  const state = useBaskets(phoenix);

  if (state.status === "disconnected") {
    return (
      <div className="page">
        <StatePanel
          title="Your baskets live here"
          copy="Connect a wallet to see your baskets, their P&L and margin health."
          actions={
            <>
              <button type="button" className="btn btn-long btn-sm" popoverTarget="wallet">
                Connect wallet
              </button>
              <Link href="/app/explore" className="btn btn-ghost btn-sm">
                Browse baskets
              </Link>
            </>
          }
        />
        <FeaturedThemes title="Popular baskets" />
      </div>
    );
  }
  if (state.status === "loading") {
    return (
      <div className="page" aria-busy="true">
        <p className="sr-only" role="status">
          Loading your baskets from Phoenix…
        </p>
        <div className="skeleton skeleton-summary" />
        <ul className="cards">
          {Array.from({ length: 3 }, (_, i) => (
            <li key={i}>
              <span className="card skeleton skeleton-card" />
            </li>
          ))}
        </ul>
      </div>
    );
  }
  if (state.status === "error") {
    return (
      <div className="page">
        <StatePanel
          alert
          title="Couldn't load your baskets"
          copy={state.message}
          actions={
            <button type="button" className="btn btn-light btn-sm" onClick={state.refresh}>
              Try again
            </button>
          }
        />
      </div>
    );
  }
  if (state.baskets.length === 0) {
    const short = account?.usdc != null && account.usdc < MIN_AMOUNT;
    return (
      <div className="page">
        <StatePanel
          title="No baskets yet"
          copy="A basket turns one market view into one position. Every leg opens together in one transaction, or none do."
          actions={
            <>
              <Link href="/app/new" className="btn btn-long btn-sm">
                New basket
              </Link>
              <button type="button" className="btn btn-light btn-sm" onClick={() => openFunds()}>
                Add funds
              </button>
            </>
          }
          aside={
            <div className="state-stat">
              <p className="label">Wallet USDC</p>
              <p className="figure-lg">{account?.usdc == null ? "…" : usd(account.usdc, { cents: true })}</p>
              <p className="input-hint">
                {short ? `Add at least ${usd(MIN_AMOUNT)} to open a basket.` : "Ready to trade."}
              </p>
            </div>
          }
        />
        <FeaturedThemes title="Start from a theme" />
      </div>
    );
  }

  const { baskets } = state;
  const equity = baskets.reduce((a, b) => a + b.view.portfolioValue, 0);
  const pnl = baskets.reduce((a, b) => a + b.pnl, 0);
  const weakest = Math.min(...baskets.map((b) => b.health));

  return (
    <div className="page">
      <section className="summary" aria-label="Portfolio summary">
        <div className="summary-main">
          <div>
            <p className="label">Equity in baskets</p>
            <p className="figure-xl">{usd(equity, { cents: true })}</p>
            <p className={`figure-sub ${tone(pnl)}`}>{usd(pnl, { sign: true, cents: true })} since opened</p>
          </div>
          <div className="summary-actions">
            <button type="button" className="btn btn-light btn-sm" onClick={() => openFunds()}>
              Add funds
            </button>
            <Link href="/app/new" className="btn btn-long btn-sm">
              New basket
            </Link>
          </div>
        </div>
        <dl className="summary-stats">
          <div>
            <dt>Open baskets</dt>
            <dd>{baskets.length}</dd>
          </div>
          <div>
            <dt>Wallet USDC</dt>
            <dd>{account?.usdc == null ? "…" : usd(account.usdc, { cents: true })}</dd>
          </div>
          <div>
            <dt>Lowest health</dt>
            <dd>
              <span className={`dot dot-${healthTone(weakest)}`} aria-hidden /> {healthLabel(weakest)}
            </dd>
          </div>
        </dl>
      </section>

      <div className="section-row">
        <h1 className="section-title">Your baskets</h1>
        <span className="section-count">{baskets.length} open</span>
      </div>

      <ul className="cards">
        {baskets.map((b, i) => (
          <li key={b.id.toString()} className="reveal" style={{ "--i": i } as CSSProperties}>
            <BasketCard b={b} />
          </li>
        ))}
        <li className="reveal" style={{ "--i": baskets.length } as CSSProperties}>
          <Link href="/app/new" className="card card-new">
            <span className="card-new-plus" aria-hidden>
              +
            </span>
            <span className="card-title">New basket</span>
            <span className="card-view">Start from a theme or pick your own markets.</span>
          </Link>
        </li>
      </ul>
    </div>
  );
}

/** A basket's display name: its saved name, or its legs. */
export const basketName = (b: LiveBasket) =>
  b.record?.name ?? (b.view.positions.map((p) => p.symbol).join(" · ") || `Basket ${b.id}`);

function BasketCard({ b }: { b: LiveBasket }) {
  const longs = b.view.positions.filter((p) => p.side === "long");
  const shorts = b.view.positions.filter((p) => p.side === "short");
  const longValue = longs.reduce((a, p) => a + p.value, 0);
  const shortValue = shorts.reduce((a, p) => a + p.value, 0);
  const leverage = b.view.portfolioValue > 0 ? b.notional / b.view.portfolioValue : 0;
  return (
    <Link href={`/app/basket/${b.id}`} className="card">
      <span className="card-head">
        <span className="card-title">{basketName(b)}</span>
        <span className="tag">{b.view.positions.length ? `${leverage.toFixed(1)}×` : "Closed"}</span>
      </span>
      <span className="card-view">
        {b.record?.view ??
          (b.view.positions.length ? "Opened in another browser." : "Positions closed. Funds are ready to withdraw.")}
      </span>

      <span className="split" aria-hidden>
        {longValue > 0 ? <span className="split-long" style={{ flexGrow: longValue }} /> : null}
        {shortValue > 0 ? <span className="split-short" style={{ flexGrow: shortValue }} /> : null}
      </span>
      <span className="card-legs">
        {longs.length ? (
          <span>
            <span className="side side-long">Long</span> {longs.map((p) => p.symbol).join(" · ")}
          </span>
        ) : null}
        {shorts.length ? (
          <span>
            <span className="side side-short">Short</span> {shorts.map((p) => p.symbol).join(" · ")}
          </span>
        ) : null}
      </span>

      <span className="card-foot">
        <span>
          <span className={`card-pnl ${tone(b.pnl)}`}>{usd(b.pnl, { sign: true, cents: true })}</span>
          <span className={`card-pct ${tone(b.pnl)}`}>
            {b.view.portfolioValue > 0 ? pct(b.pnl / (b.view.portfolioValue - b.pnl || 1), { sign: true }) : ""}
          </span>
        </span>
        <span className="card-health">
          <HealthDots h={b.health} />
          {healthLabel(b.health)}
        </span>
      </span>
    </Link>
  );
}

function HealthDots({ h }: { h: number }) {
  const lit = Math.max(1, Math.round(h * 5));
  return (
    <span className={`dots dots-${healthTone(h)}`} aria-hidden>
      {[0, 1, 2, 3, 4].map((i) => (
        <span key={i} data-on={i < lit ? "" : undefined} />
      ))}
    </span>
  );
}

/** Themes to suggest when there are no baskets to show. */
const FEATURED = ["sol-over-eth", "ai-leaders", "btc-over-alts"];

function FeaturedThemes({ title }: { title: string }) {
  const themes = CATALOG.filter((b) => FEATURED.includes(b.id));
  return (
    <section className="featured" aria-labelledby="featured-title">
      <div className="section-row">
        <h2 id="featured-title" className="section-title">
          {title}
        </h2>
        <Link href="/app/explore" className="panel-link">
          See all
        </Link>
      </div>
      <ul className="cards">
        {themes.map((b, i) => (
          <li key={b.id} className="reveal" style={{ "--i": i } as CSSProperties}>
            <ThemeCard basket={b} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A page-level message with actions: signed out, failed, or nothing yet. */
function StatePanel({
  title,
  copy,
  actions,
  aside,
  alert = false,
}: {
  title: string;
  copy: string;
  actions: ReactNode;
  aside?: ReactNode;
  alert?: boolean;
}) {
  return (
    <section className="state-panel" role={alert ? "alert" : undefined}>
      <div className="state-main">
        <h1 className="state-title">{title}</h1>
        <p className="state-copy">{copy}</p>
        <div className="summary-actions">{actions}</div>
      </div>
      {aside}
    </section>
  );
}
