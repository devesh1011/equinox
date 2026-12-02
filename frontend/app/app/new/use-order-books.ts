"use client";

import { fetchOrderBook, type OrderBook } from "@equinox/client";
import { useEffect, useState } from "react";

const REFRESH_MS = 10_000;

/**
 * Live Phoenix order books for `tickers`, refreshed every 10 seconds while the
 * tab is visible. A book that fails to refresh keeps its last copy; `failed`
 * lists tickers whose latest refresh failed.
 */
export function useOrderBooks(tickers: string[]) {
  const [books, setBooks] = useState<Record<string, OrderBook>>({});
  const [failed, setFailed] = useState<string[]>([]);
  const key = [...new Set(tickers)].sort().join(",");

  useEffect(() => {
    const wanted = key ? key.split(",") : [];
    let cancelled = false;

    const load = async () => {
      if (document.visibilityState === "hidden") return;
      const results = await Promise.allSettled(wanted.map((t) => fetchOrderBook(t)));
      if (cancelled) return;
      setBooks((prev) => {
        const next: Record<string, OrderBook> = {};
        wanted.forEach((t, i) => {
          const r = results[i];
          if (r.status === "fulfilled") next[t] = r.value;
          else if (prev[t]) next[t] = prev[t];
        });
        return next;
      });
      setFailed(wanted.filter((t, i) => results[i].status === "rejected"));
    };

    load();
    const timer = setInterval(load, REFRESH_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [key]);

  return { books, failed };
}
