"use client";

/**
 * First-run checklist: connect a wallet, fund it with USDC, open a basket.
 * It disappears once all three are done, or when dismissed in this browser.
 */
import { getBasketAddress, getBasketTraderAccount } from "@equinox/client";
import type { Address } from "@solana/kit";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { MIN_AMOUNT, usd } from "./data";
import { useOpenFunds } from "./funds";
import { client, useAccount } from "./providers";

const DISMISSED_KEY = "equinox:setup-dismissed";
const COLLAPSED_KEY = "equinox:setup-collapsed";
const CHECK_MS = 20_000;

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const noop = () => () => {};

/** A stored yes/no, or null when never set or storage is unavailable. */
function storedFlag(key: string): boolean | null {
  try {
    const v = localStorage.getItem(key);
    return v === null ? null : v === "1";
  } catch {
    return null;
  }
}

const readFlag = (key: string) => storedFlag(key) ?? false;

function writeFlag(key: string, on: boolean) {
  try {
    localStorage.setItem(key, on ? "1" : "0");
  } catch {
    // Storage unavailable: the choice lasts until reload.
  }
}

/**
 * Whether the owner has opened a basket before. Ids are used lowest first, so
 * that is whether basket 0's Phoenix trader account exists. Null until known.
 */
function useHasBasket(owner: Address | null): boolean | null {
  const [state, setState] = useState<{ owner: Address; has: boolean } | null>(null);
  const known = state?.owner === owner ? state.has : null;

  useEffect(() => {
    if (!owner || known) return;
    let cancelled = false;
    const check = async () => {
      const trader = await getBasketTraderAccount(await getBasketAddress(owner, 0n));
      const { value } = await client.rpc.getAccountInfo(trader, { encoding: "base64" }).send();
      if (!cancelled) setState({ owner, has: value !== null });
    };
    const run = () => void check().catch(() => {}); // the next check retries
    run();
    const timer = setInterval(run, CHECK_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [owner, known]);

  return owner ? known : null;
}

export function SetupChecklist() {
  const hydrated = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
  return hydrated ? <Checklist /> : null;
}

function Checklist() {
  const account = useAccount();
  const openFunds = useOpenFunds();
  const hasBasket = useHasBasket(account?.address ?? null);
  const [dismissed, setDismissed] = useState(() => readFlag(DISMISSED_KEY));
  // Until the user chooses, start open on wide screens and collapsed on phones, where it would cover the page.
  const [collapsed, setCollapsed] = useState(
    () => storedFlag(COLLAPSED_KEY) ?? window.matchMedia("(max-width: 640px)").matches,
  );

  const connected = account !== null;
  const funded = (account?.usdc ?? 0) >= MIN_AMOUNT;
  const opened = hasBasket === true;
  const done = [connected, funded || opened, opened].filter(Boolean).length;

  // Wait until the wallet's state is known, so a returning user never sees it flash.
  if (dismissed || (connected && (account.usdc === null || hasBasket === null)) || done === 3) return null;

  const toggle = () => {
    writeFlag(COLLAPSED_KEY, !collapsed);
    setCollapsed(!collapsed);
  };

  if (collapsed) {
    return (
      <button type="button" className="setup setup-pill" onClick={toggle} aria-expanded={false}>
        Finish setup <span className="setup-count">{done}/3</span>
      </button>
    );
  }

  return (
    <section className="setup" aria-labelledby="setup-title">
      <div className="setup-head">
        <button type="button" id="setup-title" className="setup-title" onClick={toggle} aria-expanded>
          Finish setup
        </button>
        <span className="setup-count">{done}/3</span>
        <button
          type="button"
          className="icon-btn"
          aria-label="Dismiss setup"
          onClick={() => {
            writeFlag(DISMISSED_KEY, true);
            setDismissed(true);
          }}
        >
          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
            <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      <ol className="setup-steps">
        <Step
          done={connected}
          title="Connect your wallet"
          detail={account ? short(account.address) : "Phantom, Solflare or Backpack"}
          action={
            <button type="button" className="btn btn-ghost btn-sm" popoverTarget="wallet">
              Connect
            </button>
          }
        />
        <Step
          done={funded || opened}
          title="Fund your account"
          detail={`Add at least ${usd(MIN_AMOUNT)} of USDC to start trading`}
          action={
            <button type="button" className="btn btn-ghost btn-sm" disabled={!connected} onClick={() => openFunds()}>
              Deposit
            </button>
          }
        />
        <Step
          done={opened}
          title="Open your first basket"
          detail="Pick your view. Every leg opens together."
          action={
            <Link href="/app/new" className="btn btn-ghost btn-sm">
              Open
            </Link>
          }
        />
      </ol>
    </section>
  );
}

function Step({
  done,
  title,
  detail,
  action,
}: {
  done: boolean;
  title: string;
  detail: string;
  action: React.ReactNode;
}) {
  return (
    <li className={done ? "setup-step setup-step-done" : "setup-step"}>
      <span className="setup-mark" aria-hidden>
        {done ? (
          <svg width="12" height="12" viewBox="0 0 12 12">
            <path
              d="M2.5 6.2l2.3 2.3 4.7-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>
        ) : null}
      </span>
      <span className="setup-text">
        <span className="setup-step-title">
          {title}
          {done ? <span className="sr-only"> (done)</span> : null}
        </span>
        <span className="setup-detail">{detail}</span>
      </span>
      {done ? null : action}
    </li>
  );
}
