"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

export type HoldPhase = "idle" | "holding" | "released" | "done";

const DRAIN_MS = 320;

/**
 * Hold-to-confirm: progress fills while the pointer or Space/Enter is held,
 * drains if released early, and reaches "done" after `ms`. Spread `bind` on a
 * <button>. Used by the landing demo and by the app's open/close actions.
 */
export function useHold(ms = 1400, onDone?: () => void) {
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<HoldPhase>("idle");
  const frame = useRef<number | null>(null);
  const progressRef = useRef(0);
  const onDoneRef = useRef(onDone);

  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  const stop = () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
  };

  const set = (p: number) => {
    progressRef.current = p;
    setProgress(p);
  };

  const start = useCallback(() => {
    if (phase === "done") return;
    stop();
    setPhase("holding");
    const t0 = performance.now() - progressRef.current * ms;
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / ms);
      set(p);
      if (p >= 1) {
        frame.current = null;
        setPhase("done");
        onDoneRef.current?.();
        return;
      }
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }, [phase, ms]);

  const release = useCallback(() => {
    if (phase !== "holding") return;
    stop();
    setPhase("released");
    const from = progressRef.current;
    const t0 = performance.now();
    const drain = (now: number) => {
      const p = Math.max(0, from * (1 - (now - t0) / DRAIN_MS));
      set(p);
      frame.current = p > 0 ? requestAnimationFrame(drain) : null;
    };
    frame.current = requestAnimationFrame(drain);
  }, [phase]);

  const reset = useCallback(() => {
    stop();
    set(0);
    setPhase("idle");
  }, []);

  useEffect(() => stop, []);

  const bind = {
    "data-active": progress > 0,
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      start();
    },
    onPointerUp: release,
    onPointerCancel: release,
    onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => {
      if ((e.key === " " || e.key === "Enter") && !e.repeat) {
        e.preventDefault();
        start();
      }
    },
    onKeyUp: (e: KeyboardEvent<HTMLButtonElement>) => {
      if (e.key === " " || e.key === "Enter") release();
    },
    onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
  };

  return { progress, phase, bind, reset };
}
