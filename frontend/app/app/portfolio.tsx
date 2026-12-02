"use client";

import type { PhoenixAccounts } from "@equinox/client";
import Link from "next/link";
import type { CSSProperties } from "react";
import { useBaskets, type LiveBasket } from "./baskets";
import { healthLabel, healthTone, pct, tone, usd } from "./data";
import { useOpenFunds } from "./funds";
import { useAccount } from "./providers";

export function Portfolio({ phoenix }: { phoenix: PhoenixAccounts }) {
  const account = useAccount();
  const openFunds = useOpenFunds();
  const state = useBaskets(phoenix);

  if (state.status === "disconnected") {
    return (
      <div className="page">
        <h1 className="page-title">Your baskets</h1>
        <p className="panel-copy">Connect a wallet to see your baskets.</p>
        <div className="summary-actions">
          <button type="button" className="btn btn-long btn-sm" popoverTarget="wallet">
            Connect wallet
          </button>
          <Link href="/app/explore" className="btn btn-ghost btn-sm">
            Browse baskets
          </Link>
        </div>
      </div>
    );
  }
  if (state.status === "loading") {
    return (
      <div className="page">
        <h1 className="page-title">Your baskets</h1>
        <p className="panel-copy" role="status">
          Loading your baskets from Phoenix…
        </p>
      </div>
    );
  }
  if (state.status === "error") {
    return (
      <div className="page">
        <h1 className="page-title">Your baskets</h1>
        <p className="panel-copy" role="alert">
          Couldn&apos;t load your baskets: {state.message}
        </p>
        <button type="button" className="btn btn-ghost btn-sm" onClick={state.refresh}>
          Try again
        </button>
      </div>
    );
  }

  const { baskets } = state;
  const equity = baskets.reduce((a, b) => a + b.view.portfolioValue, 0);
  const pnl = baskets.reduce((a, b) => a + b.pnl, 0);
  const weakest = baskets.length ? Math.min(...baskets.map((b) => b.health)) : 1;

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
              {baskets.length ? (
                <>
                  <span className={`dot dot-${healthTone(weakest)}`} aria-hidden /> {healthLabel(weakest)}
                </>
              ) : (
                "—"
              )}
            </dd>
          </div>
        </dl>
      </section>

      <div className="section-row">
        <h1 className="section-title">Your baskets</h1>
        <span className="section-count">{baskets.length} open</span>
      </div>

      <ul className={baskets.length ? "cards" : "cards cards-empty"}>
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
            <span className="card-view">
              {baskets.length
                ? "Start from a theme or pick your own markets."
                : "Pick a theme or your own markets. Every leg opens together."}
            </span>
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
