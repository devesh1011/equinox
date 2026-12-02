"use client";

import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import type { Side } from "../data";

const MIN = 5;

/**
 * One bar split into the legs' weights. Dragging a divider moves weight between
 * the two legs beside it, so the total stays at 100. Arrow keys move it by 1%.
 * Pattern after 21st.dev's Allocation Slider.
 */
export function AllocationBar({
  legs,
  onChange,
}: {
  legs: { ticker: string; side: Side; weight: number }[];
  onChange: (weights: number[]) => void;
}) {
  const bar = useRef<HTMLDivElement>(null);

  const move = (i: number, to: number) => {
    // `to` is the new cumulative position (0..100) of divider i, between leg i and i+1.
    const w = legs.map((l) => l.weight);
    const before = w.slice(0, i).reduce((a, b) => a + b, 0);
    const pair = w[i] + w[i + 1];
    const left = Math.round(Math.max(MIN, Math.min(pair - MIN, to - before)));
    w[i] = left;
    w[i + 1] = pair - left;
    onChange(w);
  };

  const onPointerDown = (e: PointerEvent<HTMLSpanElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (i: number) => (e: PointerEvent<HTMLSpanElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId) || !bar.current) return;
    const r = bar.current.getBoundingClientRect();
    move(i, ((e.clientX - r.left) / r.width) * 100);
  };
  const onKey = (i: number, at: number) => (e: KeyboardEvent<HTMLSpanElement>) => {
    const step = e.shiftKey ? 5 : 1;
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") move(i, at - step);
    else if (e.key === "ArrowRight" || e.key === "ArrowUp") move(i, at + step);
    else return;
    e.preventDefault();
  };

  // Where each segment ends, as a running total of the weights
  const ends = legs.reduce<number[]>((acc, l) => [...acc, (acc.at(-1) ?? 0) + l.weight], []);

  return (
    <div className="alloc" ref={bar}>
      {legs.map((l, i) => {
        const divider = ends[i];
        const start = divider - l.weight;
        return (
          <div
            key={l.ticker + i}
            className={`alloc-seg alloc-${l.side}`}
            style={{ left: `${start}%`, width: `${l.weight}%` }}
          >
            <span className="alloc-name">{l.ticker}</span>
            <span className="alloc-pct">{l.weight}%</span>
            {i < legs.length - 1 ? (
              <span
                className="alloc-handle"
                role="slider"
                tabIndex={0}
                aria-label={`Split between ${l.ticker} and ${legs[i + 1].ticker}`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={divider}
                aria-valuetext={`${l.ticker} ${l.weight}%, ${legs[i + 1].ticker} ${legs[i + 1].weight}%`}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove(i)}
                onKeyDown={onKey(i, divider)}
              />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
