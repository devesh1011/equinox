"use client";

/**
 * The connected wallet's baskets, live from Phoenix.
 *
 * A basket is basket id n of the owner. Ids are used lowest first (empty
 * baskets are reused), so the wallet's baskets are ids 0..k with a registered
 * Phoenix trader account; the scan stops at the first id without one.
 *
 * Names, themes and the P&L starting point live in this browser only. A basket
 * opened elsewhere shows its legs instead of a name, and its P&L since the
 * account was first used.
 */
import {
  fetchPnlHistory,
  fetchTraderView,
  getBasketAddresses,
  totalPnl,
  type PhoenixAccounts,
  type PnlPoint,
  type TraderView,
} from "@equinox/client";
import { createNoopSigner, type Address } from "@solana/kit";
import { useCallback, useEffect, useState } from "react";
import { describeError } from "./errors";
import { client, useAccount } from "./providers";

const REFRESH_MS = 15_000;
const SCAN_BATCH = 10;

export type BasketRecord = {
  name: string;
  view?: string;
  /** Unix seconds when it was opened in this browser. */
  openedAt: number;
  /** Total P&L of the trader account before this basket, when an empty account was reused. */
  pnlBaseline: number;
};

export type LiveBasket = {
  id: bigint;
  basket: Address;
  trader: Address;
  view: TraderView;
  /** Total P&L history since this basket opened, oldest first. */
  history: { t: number; v: number }[];
  /** Current total P&L in USD. */
  pnl: number;
  /** USDC (base units) waiting in the basket's own token accounts, e.g. a queued withdrawal. */
  claimable: bigint;
  record: BasketRecord | null;
  /** 1 with no losses, 0 at liquidation. */
  health: number;
  /** How far every leg can move against the basket before liquidation, as a fraction. */
  liquidationMove: number;
  notional: number;
};

const storageKey = (owner: Address) => `equinox:baskets:${owner}`;

function loadRecords(owner: Address): Record<string, BasketRecord> {
  try {
    return JSON.parse(localStorage.getItem(storageKey(owner)) ?? "{}");
  } catch {
    return {};
  }
}

export function saveBasketRecord(owner: Address, id: bigint, record: BasketRecord) {
  try {
    const records = loadRecords(owner);
    records[id.toString()] = record;
    localStorage.setItem(storageKey(owner), JSON.stringify(records));
  } catch {
    // Storage unavailable: the basket still works, it just shows its legs instead of a name.
  }
}

/** Total P&L of a trader account right now, from its latest history point (0 if it has none). */
export async function currentTotalPnl(trader: Address): Promise<number> {
  const history = await fetchPnlHistory(trader, "1h");
  return history.length ? totalPnl(history[history.length - 1]) : 0;
}

function sinceOpen(history: PnlPoint[], record: BasketRecord | null) {
  const from = record?.openedAt ?? 0;
  const base = record?.pnlBaseline ?? 0;
  return history.filter((p) => p.timestamp >= from).map((p) => ({ t: p.timestamp * 1000, v: totalPnl(p) - base }));
}

async function tokenBalances(accounts: Address[]): Promise<bigint> {
  const { value } = await client.rpc.getMultipleAccounts(accounts, { encoding: "jsonParsed" }).send();
  return value.reduce((sum, a) => {
    const data = a?.data as { parsed?: { info?: { tokenAmount?: { amount?: string } } } } | undefined;
    return sum + BigInt(data?.parsed?.info?.tokenAmount?.amount ?? "0");
  }, 0n);
}

async function loadBasket(
  owner: Address,
  id: bigint,
  phoenix: PhoenixAccounts,
  records: Record<string, BasketRecord>,
): Promise<LiveBasket | null> {
  const a = await getBasketAddresses({ owner: createNoopSigner(owner), basketId: id, phoenix });
  const [view, history, claimable] = await Promise.all([
    fetchTraderView(a.traderAccount),
    fetchPnlHistory(a.traderAccount, "1h"),
    tokenBalances([a.basketCollateral, a.basketUsdc]),
  ]);
  if (view.collateral === 0n && view.positions.length === 0 && claimable === 0n) return null; // empty, reusable

  const record = records[id.toString()] ?? null;
  const points = sinceOpen(history, record);
  const notional = view.positions.reduce((s, p) => s + p.value, 0);
  const equity = view.portfolioValue;
  return {
    id,
    basket: a.basket,
    trader: a.traderAccount,
    view,
    history: points,
    pnl: points.length ? points[points.length - 1].v : 0,
    claimable,
    record,
    health: equity > 0 ? Math.max(0, Math.min(1, (equity - view.maintenanceMargin) / equity)) : 0,
    liquidationMove: notional > 0 ? Math.max(0, (equity - view.maintenanceMargin) / notional) : 1,
    notional,
  };
}

export async function findBaskets(owner: Address, phoenix: PhoenixAccounts): Promise<LiveBasket[]> {
  const records = loadRecords(owner);
  const ids: bigint[] = [];
  for (let start = 0n; ; start += BigInt(SCAN_BATCH)) {
    const batch = Array.from({ length: SCAN_BATCH }, (_, i) => start + BigInt(i));
    const traders = await Promise.all(
      batch.map(async (id) => (await getBasketAddresses({ owner: createNoopSigner(owner), basketId: id, phoenix })).traderAccount),
    );
    const { value } = await client.rpc.getMultipleAccounts(traders, { encoding: "base64" }).send();
    const firstMissing = value.findIndex((acc) => acc === null);
    ids.push(...batch.slice(0, firstMissing < 0 ? SCAN_BATCH : firstMissing));
    if (firstMissing >= 0) break;
  }
  const baskets = await Promise.all(ids.map((id) => loadBasket(owner, id, phoenix, records)));
  return baskets.filter((b): b is LiveBasket => b !== null);
}

export type BasketsState =
  | { status: "disconnected" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; baskets: LiveBasket[] };

/** The connected wallet's baskets, refreshed every 15 seconds. */
export function useBaskets(phoenix: PhoenixAccounts): BasketsState & { refresh: () => void } {
  const account = useAccount();
  const owner = account?.address ?? null;
  const [state, setState] = useState<{ owner: Address; result: BasketsState } | null>(null);
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (!owner) return;
    let cancelled = false;
    const load = () =>
      findBaskets(owner, phoenix)
        .then((baskets) => !cancelled && setState({ owner, result: { status: "ready", baskets } }))
        .catch(
          (e: unknown) =>
            !cancelled &&
            setState((prev) =>
              // Keep showing the last good data; report only if there is none.
              prev?.owner === owner && prev.result.status === "ready"
                ? prev
                : { owner, result: { status: "error", message: describeError(e) } },
            ),
        );
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [owner, phoenix, tick]);

  if (!owner) return { status: "disconnected", refresh };
  if (state?.owner !== owner) return { status: "loading", refresh };
  return { ...state.result, refresh };
}
