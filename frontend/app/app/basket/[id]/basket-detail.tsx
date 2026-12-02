"use client";

import type { PhoenixAccounts } from "@equinox/client";
import Link from "next/link";
import { useMemo } from "react";
import { BasketActions } from "../../basket-actions";
import { useBaskets } from "../../baskets";
import { pct, price, tone, usd } from "../../data";
import type { LiveMarket } from "../../markets";
import { PnlChart } from "../../pnl-chart";
import { basketName } from "../../portfolio";

export function BasketDetail({
  basketId,
  markets,
  phoenix,
}: {
  basketId: string;
  markets: LiveMarket[];
  phoenix: PhoenixAccounts;
}) {
  const state = useBaskets(phoenix);
  const names = useMemo(() => new Map(markets.map((m) => [m.ticker, m.name])), [markets]);
  const tradable = useMemo(() => new Map(markets.map((m) => [m.ticker, m.market])), [markets]);

  if (state.status === "disconnected") return <p className="panel-copy">Connect a wallet to see this basket.</p>;
  if (state.status === "loading")
    return (
      <p className="panel-copy" role="status">
        Loading the basket from Phoenix…
      </p>
    );
  if (state.status === "error")
    return (
      <p className="panel-copy" role="alert">
        Couldn&apos;t load the basket: {state.message}
      </p>
    );

  const b = state.baskets.find((x) => x.id.toString() === basketId);
  if (!b) {
    return (
      <div className="basket-head">
        <h1 className="page-title">No open basket here</h1>
        <p className="panel-copy">
          This wallet has no open basket with this number. It may be closed and withdrawn already.
        </p>
        <Link href="/app" className="btn btn-ghost btn-sm">
          Back to your baskets
        </Link>
      </div>
    );
  }

  const { positions } = b.view;
  const leverage = b.view.portfolioValue > 0 ? b.notional / b.view.portfolioValue : 0;
  const opened = b.record
    ? new Date(b.record.openedAt * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric" })
    : null;

  return (
    <>
      <div className="basket-head">
        <h1 className="page-title">{basketName(b)}</h1>
        {b.record?.view ? <p className="basket-view">{b.record.view}</p> : null}
        <p className="basket-meta">
          {opened ? `Opened ${opened} · ` : ""}
          {positions.length ? `${positions.length} legs · ${leverage.toFixed(1)}× · ` : "Positions closed · "}
          own margin account
        </p>
      </div>

      <div className="basket-grid">
        <div className="basket-main">
          <div className="panel">
            <PnlChart series={b.history} />
          </div>

          <div className="panel">
            <h2 className="panel-title">Legs</h2>
            {positions.length === 0 ? (
              <p className="panel-copy">Every leg is closed. Withdraw to move the funds back to your wallet.</p>
            ) : (
              <table className="legs-table">
                <thead>
                  <tr>
                    <th scope="col">Market</th>
                    <th scope="col">Side</th>
                    <th scope="col" className="num">
                      Size
                    </th>
                    <th scope="col" className="num hide-sm">
                      Entry
                    </th>
                    <th scope="col" className="num hide-sm">
                      Mark
                    </th>
                    <th scope="col" className="num">
                      P&amp;L
                    </th>
                    <th scope="col" className="num hide-sm">
                      Funding
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {positions.map((p) => {
                    const cost = p.size * p.entryPrice;
                    const funding = p.accumulatedFunding + p.unsettledFunding;
                    return (
                      <tr key={p.symbol}>
                        <th scope="row">
                          <span className="leg-ticker">{p.symbol}</span>
                          <span className="leg-name">{names.get(p.symbol) ?? p.symbol}</span>
                        </th>
                        <td>
                          <span className={`side side-${p.side}`}>{p.side === "long" ? "Long" : "Short"}</span>
                        </td>
                        <td className="num">{usd(p.value, { cents: true })}</td>
                        <td className="num hide-sm">{price(p.entryPrice)}</td>
                        <td className="num hide-sm">{price(p.markPrice)}</td>
                        <td className={`num ${tone(p.unrealizedPnl)}`}>
                          {usd(p.unrealizedPnl, { sign: true, cents: true })}
                          <span className="cell-sub">{cost > 0 ? pct(p.unrealizedPnl / cost, { sign: true }) : ""}</span>
                        </td>
                        <td className="num hide-sm">{usd(funding, { sign: true, cents: true })}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <BasketActions basket={b} markets={tradable} phoenix={phoenix} onChange={state.refresh} />
      </div>
    </>
  );
}
