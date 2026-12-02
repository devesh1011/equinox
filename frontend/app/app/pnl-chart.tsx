"use client";

import { useId, useState, type PointerEvent } from "react";
import { usd } from "./data";

const DAY_MS = 86_400_000;
const RANGES = [
  { id: "1D", ms: DAY_MS, label: "24 hours" },
  { id: "1W", ms: 7 * DAY_MS, label: "7 days" },
  { id: "ALL", ms: Infinity, label: "all time" },
] as const;

const when = (t: number) =>
  new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

const W = 640;
const H = 220;
const PAD = 10;

/**
 * Basket P&L over time (hourly points from Phoenix): a line that's green above
 * zero and red below, a range switch and a crosshair readout. Pattern after
 * 21st.dev's Portfolio Chart.
 */
export function PnlChart({ series }: { series: { t: number; v: number }[] }) {
  const [range, setRange] = useState<(typeof RANGES)[number]["id"]>("ALL");
  const [hover, setHover] = useState<number | null>(null);
  const id = useId();

  if (series.length === 0) {
    return (
      <div className="chart">
        <p className="label">Profit and loss</p>
        <p className="panel-copy">No history yet. Phoenix records it as the basket trades.</p>
      </div>
    );
  }
  const r = RANGES.find((x) => x.id === range)!;
  const end = series[series.length - 1].t;
  const inRange = series.filter((p) => p.t >= end - r.ms);
  // A line needs two points; a brand-new basket has one.
  const pts = (inRange.length === 1 ? [inRange[0], inRange[0]] : inRange).map((p) => ({ ...p, label: when(p.t) }));
  const vals = pts.map((p) => p.v);
  const lo = Math.min(0, ...vals);
  const hi = Math.max(0, ...vals);
  const span = hi - lo || 1;
  const x = (i: number) => (i / Math.max(1, pts.length - 1)) * W;
  const y = (v: number) => PAD + (1 - (v - lo) / span) * (H - PAD * 2);
  const zero = y(0);

  const line = pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join("");

  const shown = hover ?? pts.length - 1;
  const first = pts[0].v;
  const current = pts[shown];
  const change = current.v - first;

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - box.left) / box.width) * (pts.length - 1));
    setHover(Math.max(0, Math.min(pts.length - 1, i)));
  };

  return (
    <div className="chart">
      <div className="chart-head">
        <div>
          <p className="label">{hover === null ? "Profit and loss" : current.label}</p>
          <p className={`figure-lg ${current.v >= 0 ? "gain" : "loss"}`}>{usd(current.v, { sign: true, cents: true })}</p>
          <p className="chart-delta">
            {usd(change, { sign: true, cents: true })} over {r.label}
          </p>
        </div>
        <div className="seg" role="group" aria-label="Chart range">
          {RANGES.map((x) => (
            <button
              key={x.id}
              type="button"
              aria-pressed={range === x.id}
              onClick={() => {
                setRange(x.id);
                setHover(null);
              }}
            >
              {x.id}
            </button>
          ))}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="chart-svg"
        role="img"
        aria-label={`Profit and loss, ${pts[0].label} to ${pts[pts.length - 1].label}: from ${usd(first, { sign: true })} to ${usd(pts[pts.length - 1].v, { sign: true })}`}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      >
        <defs>
          <clipPath id={`${id}-up`}>
            <rect x="0" y="0" width={W} height={zero} />
          </clipPath>
          <clipPath id={`${id}-down`}>
            <rect x="0" y={zero} width={W} height={H - zero} />
          </clipPath>
        </defs>
        <line x1="0" x2={W} y1={zero} y2={zero} className="chart-zero" vectorEffect="non-scaling-stroke" />
        <path d={line} className="chart-line chart-line-up" clipPath={`url(#${id}-up)`} vectorEffect="non-scaling-stroke" />
        <path d={line} className="chart-line chart-line-down" clipPath={`url(#${id}-down)`} vectorEffect="non-scaling-stroke" />
        {hover !== null ? (
          <line x1={x(hover)} x2={x(hover)} y1="0" y2={H} className="chart-cross" vectorEffect="non-scaling-stroke" />
        ) : null}
      </svg>
      <div className="chart-axis" aria-hidden>
        <span>{pts[0].label}</span>
        <span>{pts[pts.length - 1].label}</span>
      </div>
    </div>
  );
}
