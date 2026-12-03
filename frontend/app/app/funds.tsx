"use client";

/**
 * The Funds window: get USDC into the wallet (deposit by transfer, or swap
 * SOL through Jupiter) and bring it back from closed baskets. The wallet's
 * USDC is the account balance; each basket draws from it when it opens.
 */
import type { PhoenixAccounts } from "@equinox/client";
import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { collect, withdraw } from "./basket-tx";
import { useBaskets, type LiveBasket } from "./baskets";
import { usd } from "./data";
import { quoteSolToUsdc, swapSolToUsdc } from "./jupiter";
import { basketName } from "./portfolio";
import { describeError } from "./errors";
import { client, useAccount, type Account } from "./providers";

export type FundsTab = "deposit" | "swap" | "withdraw";

const TABS: { id: FundsTab; label: string }[] = [
  { id: "deposit", label: "Deposit" },
  { id: "swap", label: "Swap" },
  { id: "withdraw", label: "Withdraw" },
];

/** SOL kept back from a swap: network fees, the USDC account, and the first basket's Phoenix account. */
const SOL_RESERVE = 0.02;
const LAMPORTS = 1e9;
const DEPOSIT_REFRESH_MS = 5_000;
const QUOTE_DELAY_MS = 600;

const solscan = (sig: string) => `https://solscan.io/tx/${sig}`;

const FundsContext = createContext<(tab?: FundsTab) => void>(() => {});

/** Opens the Funds window on a tab. */
export const useOpenFunds = () => useContext(FundsContext);

export function FundsProvider({ phoenix, children }: { phoenix: PhoenixAccounts; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<FundsTab | null>(null);

  const open = useCallback((t: FundsTab = "deposit") => {
    setTab(t);
    dialog.current?.showModal();
  }, []);

  return (
    <FundsContext.Provider value={open}>
      {children}
      <dialog
        ref={dialog}
        className="funds"
        aria-labelledby="funds-title"
        onClose={() => setTab(null)}
        onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
      >
        {tab ? <FundsBody tab={tab} setTab={setTab} phoenix={phoenix} close={() => dialog.current?.close()} /> : null}
      </dialog>
    </FundsContext.Provider>
  );
}

function FundsBody({
  tab,
  setTab,
  phoenix,
  close,
}: {
  tab: FundsTab;
  setTab: (t: FundsTab) => void;
  phoenix: PhoenixAccounts;
  close: () => void;
}) {
  const account = useAccount();
  return (
    <div className="funds-body">
      <div className="funds-head">
        <h2 id="funds-title" className="panel-title">
          Funds
        </h2>
        <button type="button" className="icon-btn" aria-label="Close" onClick={close}>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
            <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      <div className="seg seg-wide" role="group" aria-label="Funds">
        {TABS.map((t) => (
          <button key={t.id} type="button" aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {!account ? (
        <p className="panel-copy">Connect a wallet first. Your wallet&apos;s USDC is what baskets open with.</p>
      ) : tab === "deposit" ? (
        <DepositTab account={account} onSwap={() => setTab("swap")} />
      ) : tab === "swap" ? (
        <SwapTab account={account} />
      ) : (
        <WithdrawTab account={account} phoenix={phoenix} close={close} />
      )}
    </div>
  );
}

function Balance({ account }: { account: Account }) {
  return (
    <div className="funds-balance">
      <span className="label">USDC in your wallet</span>
      <span className="figure-lg">
        {account.usdc === null ? (account.usdcFailed ? "Unavailable" : "…") : usd(account.usdc, { cents: true })}
      </span>
    </div>
  );
}

function DepositTab({ account, onSwap }: { account: Account; onSwap: () => void }) {
  const [copied, setCopied] = useState(false);
  const { refresh } = account;

  // Watch for the transfer to arrive while this tab is open.
  useEffect(() => {
    const timer = setInterval(refresh, DEPOSIT_REFRESH_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  return (
    <>
      <Balance account={account} />
      <p className="panel-copy">
        Send USDC on Solana to your wallet address, from an exchange or another wallet. It shows up here within a
        minute.
      </p>
      <div className="funds-address">
        <code>{account.address}</code>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() =>
            navigator.clipboard.writeText(account.address).then(
              () => setCopied(true),
              () => setCopied(false),
            )
          }
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <p className="input-hint">
        Only USDC on the Solana network. USDC sent on another network, like Ethereum or Base, won&apos;t arrive here.
      </p>
      <button type="button" className="panel-link" onClick={onSwap}>
        Have SOL instead? Swap it to USDC
      </button>
    </>
  );
}

type Quote = { amount: string } & ({ usdc: number } | { error: string });
type SwapStatus =
  { state: "idle" } | { state: "sending" } | { state: "done"; sig: string } | { state: "failed"; message: string };

function SwapTab({ account }: { account: Account }) {
  const [sol, setSol] = useState<number | null>(null);
  const [tick, setTick] = useState(0);
  const [amount, setAmount] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [status, setStatus] = useState<SwapStatus>({ state: "idle" });
  const owner = account.address;

  useEffect(() => {
    let cancelled = false;
    client.rpc
      .getBalance(owner)
      .send()
      .then(({ value }) => !cancelled && setSol(Number(value) / LAMPORTS))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [owner, tick]);

  const value = Number(amount);
  const max = sol === null ? 0 : Math.max(0, sol - SOL_RESERVE);
  const valid = value > 0 && value <= max;
  const lamports = BigInt(Math.floor(value * LAMPORTS));

  // Jupiter allows one keyless request every two seconds, so price only once typing pauses.
  useEffect(() => {
    if (!valid) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      quoteSolToUsdc(lamports)
        .then((usdc) => !cancelled && setQuote({ amount, usdc }))
        .catch((e: unknown) => !cancelled && setQuote({ amount, error: describeError(e) }));
    }, QUOTE_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [amount, lamports, valid]);

  const current = quote?.amount === amount ? quote : null;
  const busy = status.state === "sending";

  const swap = () => {
    if (!account.signer || !valid) return;
    setStatus({ state: "sending" });
    swapSolToUsdc(account.signer, lamports)
      .then((sig) => {
        setStatus({ state: "done", sig });
        setAmount("");
        setTick((t) => t + 1);
        account.refresh();
      })
      .catch((e: unknown) => setStatus({ state: "failed", message: describeError(e) }));
  };

  return (
    <>
      <Balance account={account} />
      <form
        className="add-funds"
        onSubmit={(e) => {
          e.preventDefault();
          swap();
        }}
      >
        <label htmlFor="swap-amount" className="label">
          Swap SOL to USDC
        </label>
        <div className="input-row">
          <input
            id="swap-amount"
            inputMode="decimal"
            placeholder="0"
            value={amount}
            disabled={busy}
            onChange={(e) => {
              setAmount(e.target.value.replace(/[^\d.]/g, ""));
              setStatus({ state: "idle" });
            }}
          />
          <span className="input-prefix">SOL</span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={busy || max <= 0}
            onClick={() => setAmount(String(Math.floor(max * 1e4) / 1e4))}
          >
            Max
          </button>
        </div>
        <p className="input-hint">
          {sol === null ? "…" : sol.toFixed(4)} SOL in your wallet. {SOL_RESERVE} SOL stays for network fees and your
          first basket&apos;s Phoenix account.
        </p>

        <p className="funds-quote" aria-live="polite">
          {!amount || value === 0
            ? " "
            : value > max
              ? "More than you can swap."
              : !current
                ? "Getting a price…"
                : "error" in current
                  ? current.error
                  : `You get about ${current.usdc.toFixed(2)} USDC`}
        </p>

        <button
          type="submit"
          className="btn btn-light panel-btn"
          disabled={!account.signer || !valid || !current || "error" in current || busy}
        >
          {busy ? "Confirm in your wallet…" : "Swap"}
        </button>
      </form>
      <p className="panel-status" role="status">
        {status.state === "done" ? (
          <>
            Swapped.{" "}
            <a href={solscan(status.sig)} target="_blank" rel="noreferrer">
              View on Solscan
            </a>
          </>
        ) : status.state === "failed" ? (
          status.message
        ) : !account.signer ? (
          "This wallet can't sign transactions."
        ) : (
          "Routed by Jupiter. The price can move a little before it lands."
        )}
      </p>
    </>
  );
}

type WithdrawStatus =
  | { state: "idle" }
  | { state: "sending"; id: bigint }
  | { state: "done"; sig: string }
  | { state: "failed"; message: string };

function WithdrawTab({ account, phoenix, close }: { account: Account; phoenix: PhoenixAccounts; close: () => void }) {
  const baskets = useBaskets(phoenix);
  const [status, setStatus] = useState<WithdrawStatus>({ state: "idle" });
  const busy = status.state === "sending";

  const run = (b: LiveBasket, action: (tx: Parameters<typeof withdraw>[0]) => Promise<string>) => {
    if (!account.signer) return;
    setStatus({ state: "sending", id: b.id });
    action({ client, owner: account.signer, phoenix, basketId: b.id })
      .then((sig) => {
        setStatus({ state: "done", sig });
        account.refresh();
        baskets.refresh();
      })
      .catch((e: unknown) => setStatus({ state: "failed", message: describeError(e) }));
  };

  if (baskets.status === "loading" || baskets.status === "disconnected") {
    return <p className="panel-copy">Loading your baskets from Phoenix…</p>;
  }
  if (baskets.status === "error")
    return <p className="panel-copy">Couldn&apos;t load your baskets: {baskets.message}</p>;

  const withFunds = baskets.baskets.filter((b) => b.view.withdrawable > 0n || b.claimable > 0n);
  return (
    <>
      <Balance account={account} />
      {withFunds.length === 0 ? (
        <p className="panel-copy">
          Nothing to withdraw. When you close a basket, its money shows up here to send back to your wallet.
        </p>
      ) : (
        <ul className="funds-list">
          {withFunds.map((b) => {
            const open = b.view.positions.length > 0;
            const amount = Number(b.view.withdrawable + b.claimable) / 1e6;
            return (
              <li key={b.id.toString()}>
                <span>
                  <span className="funds-list-name">{basketName(b)}</span>
                  <span className="input-hint">
                    {open ? "Positions open. Close it first to withdraw." : usd(amount, { cents: true })}
                  </span>
                </span>
                {open ? (
                  <Link href={`/app/basket/${b.id}`} className="btn btn-ghost btn-sm" onClick={close}>
                    Open
                  </Link>
                ) : b.view.withdrawable > 0n ? (
                  <button
                    type="button"
                    className="btn btn-light btn-sm"
                    disabled={!account.signer || busy}
                    onClick={() => run(b, (tx) => withdraw(tx, b.view.withdrawable))}
                  >
                    {status.state === "sending" && status.id === b.id ? "Confirm…" : "Withdraw"}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-light btn-sm"
                    disabled={!account.signer || busy}
                    onClick={() => run(b, collect)}
                  >
                    {status.state === "sending" && status.id === b.id ? "Confirm…" : "Collect"}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="panel-status" role="status">
        {status.state === "done" ? (
          <>
            Sent to your wallet.{" "}
            <a href={solscan(status.sig)} target="_blank" rel="noreferrer">
              View on Solscan
            </a>
          </>
        ) : status.state === "failed" ? (
          status.message
        ) : withFunds.length ? (
          "Each withdrawal is one approval in your wallet."
        ) : null}
      </p>
    </>
  );
}
