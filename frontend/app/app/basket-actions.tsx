"use client";

import type { Market, PhoenixAccounts } from "@equinox/client";
import { useState } from "react";
import { useHold } from "../components/use-hold";
import { addFunds, closeBasket, collect, withdraw } from "./basket-tx";
import type { LiveBasket } from "./baskets";
import { healthLabel, healthTone, pct, usd } from "./data";
import { describeError } from "./errors";
import { client, useAccount } from "./providers";

type Status = { state: "idle" } | { state: "sending"; what: string } | { state: "done"; what: string; sig: string } | { state: "failed"; message: string };

const solscan = (sig: string) => `https://solscan.io/tx/${sig}`;
const usdc = (base: bigint) => Number(base) / 1e6;

/**
 * The basket's sticky ticket: health, liquidation distance, add funds and hold
 * to close while positions are open; withdraw once they're closed; collect a
 * withdrawal Phoenix queued. Every action is one transaction from the wallet.
 */
export function BasketActions({
  basket,
  markets,
  phoenix,
  onChange,
}: {
  basket: LiveBasket;
  markets: Map<string, Market>;
  phoenix: PhoenixAccounts;
  onChange: () => void;
}) {
  const account = useAccount();
  const [amount, setAmount] = useState("");
  const [status, setStatus] = useState<Status>({ state: "idle" });
  const { view } = basket;
  const open = view.positions.length > 0;
  const busy = status.state === "sending";

  const run = (what: string, action: () => Promise<string>) => {
    setStatus({ state: "sending", what });
    action()
      .then((sig) => {
        setStatus({ state: "done", what, sig });
        account?.refresh();
        onChange();
      })
      .catch((e: unknown) => setStatus({ state: "failed", message: describeError(e) }));
  };
  const tx = account?.signer ? { client, owner: account.signer, phoenix, basketId: basket.id } : null;

  const close = useHold(1400, () => {
    if (tx) run("Closed every leg", () => closeBasket(tx, view.positions, markets));
  });

  const value = Number(amount);
  const walletUsdc = account?.usdc ?? 0;
  const canAdd = tx !== null && !busy && value > 0 && value <= walletUsdc;
  const noSigner = !tx ? "Connect a wallet that can sign to manage this basket." : null;

  return (
    <aside className="ticket-panel" aria-label="Basket actions">
      {open ? (
        <div className="health">
          <HealthRing h={basket.health} />
          <div>
            <p className="label">Margin health</p>
            <p className="health-label">{healthLabel(basket.health)}</p>
            <p className="panel-copy">
              Liquidation needs a {pct(basket.liquidationMove, { digits: 0 })} move against the whole basket.
            </p>
          </div>
        </div>
      ) : (
        <p className="panel-title">Positions closed</p>
      )}

      <dl className="facts-list">
        <div>
          <dt>Equity</dt>
          <dd>{usd(view.portfolioValue, { cents: true })}</dd>
        </div>
        <div>
          <dt>Profit and loss</dt>
          <dd>{usd(basket.pnl, { sign: true, cents: true })}</dd>
        </div>
        {open ? (
          <div>
            <dt>Position size</dt>
            <dd>
              {usd(basket.notional, { cents: true })} ·{" "}
              {view.portfolioValue > 0 ? (basket.notional / view.portfolioValue).toFixed(1) : "0"}×
            </dd>
          </div>
        ) : null}
        <div>
          <dt>Withdrawable</dt>
          <dd>{usd(usdc(view.withdrawable), { cents: true })}</dd>
        </div>
      </dl>

      {open ? (
        <>
          <form
            className="add-funds"
            onSubmit={(e) => {
              e.preventDefault();
              if (canAdd && tx) run(`Added ${usd(value, { cents: true })}`, () => addFunds(tx, value));
              setAmount("");
            }}
          >
            <label htmlFor="add-amount" className="label">
              Add funds
            </label>
            <div className="input-row">
              <span className="input-prefix">$</span>
              <input
                id="add-amount"
                inputMode="decimal"
                placeholder="0"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
              />
              <button type="submit" className="btn btn-ghost btn-sm" disabled={!canAdd}>
                Add
              </button>
            </div>
            <p className="input-hint">
              {account?.usdc == null ? "…" : usd(walletUsdc, { cents: true })} USDC in your wallet. More funds push
              liquidation further away.
            </p>
          </form>

          <button type="button" className="hold" {...close.bind} disabled={!tx || busy}>
            <span className="hold-fill" style={{ transform: `scaleX(${close.progress})` }} aria-hidden />
            <span className="hold-label">Hold to close basket</span>
          </button>
        </>
      ) : view.withdrawable > 0n ? (
        <button
          type="button"
          className="btn btn-light panel-btn"
          disabled={!tx || busy}
          onClick={() => tx && run("Withdrew to your wallet", () => withdraw(tx, view.withdrawable))}
        >
          Withdraw {usd(usdc(view.withdrawable), { cents: true })} to wallet
        </button>
      ) : null}

      {basket.claimable > 0n ? (
        <button
          type="button"
          className="btn btn-ghost panel-btn"
          disabled={!tx || busy}
          onClick={() => tx && run("Collected to your wallet", () => collect(tx))}
        >
          Collect {usd(usdc(basket.claimable), { cents: true })} waiting from a withdrawal
        </button>
      ) : null}

      <p className="panel-status" role="status">
        {status.state === "sending" ? (
          "Confirm in your wallet…"
        ) : status.state === "done" ? (
          <>
            {status.what}.{" "}
            <a href={solscan(status.sig)} target="_blank" rel="noreferrer">
              View on Solscan
            </a>
          </>
        ) : status.state === "failed" ? (
          status.message
        ) : (
          noSigner ??
          (open
            ? close.phase === "holding"
              ? "Closing every leg at once…"
              : close.phase === "released"
                ? "You let go early. Nothing closed."
                : `Closes all ${view.positions.length} legs together, or none.`
            : "Withdraw sends the funds back to your wallet as USDC.")
        )}
      </p>
      {status.state === "failed" || status.state === "done" ? (
        <button
          type="button"
          className="panel-link"
          onClick={() => {
            close.reset();
            setStatus({ state: "idle" });
          }}
        >
          {status.state === "failed" ? "Try again" : "OK"}
        </button>
      ) : null}
    </aside>
  );
}

function HealthRing({ h }: { h: number }) {
  const r = 30;
  const c = 2 * Math.PI * r;
  return (
    <svg width="76" height="76" viewBox="0 0 76 76" className={`gauge gauge-${healthTone(h)}`} aria-hidden>
      <circle cx="38" cy="38" r={r} className="gauge-track" />
      <circle
        cx="38"
        cy="38"
        r={r}
        className="gauge-value"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - h)}
        transform="rotate(-90 38 38)"
      />
      <text x="38" y="43" textAnchor="middle" className="gauge-text">
        {Math.round(h * 100)}
      </text>
    </svg>
  );
}
