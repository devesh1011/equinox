"use client";

import { useRef, useState } from "react";
import { scenarios } from "../../landing-data";
import { gsap, MOTION, useGSAP } from "./gsap";

const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}$${Math.abs(n)}`;
const max = Math.max(...scenarios.map((s) => Math.max(Math.abs(s.longPnl), Math.abs(s.shortPnl), Math.abs(s.longPnl + s.shortPnl))));

/** Segmented what-ifs for the Risk-off example: each side moves on its own, the basket adds them up. */
export function ScenarioPanel() {
  const [index, setIndex] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const s = scenarios[index];
  const rows = [
    { label: "Long side", note: "GOLD, TLT · $350", value: s.longPnl, kind: "long" },
    { label: "Short side", note: "QQQ · $150", value: s.shortPnl, kind: "short" },
    { label: "Basket", note: "What you see", value: s.longPnl + s.shortPnl, kind: "total" },
  ];

  useGSAP(
    () => {
      gsap.matchMedia().add(MOTION, () => {
        gsap.from(".lp-sc-swap", { autoAlpha: 0, y: 10, duration: 0.35, ease: "power2.out" });
        gsap.from(".lp-sc-fill", { scaleX: 0, duration: 0.7, stagger: 0.08, ease: "power3.out" });
        gsap.from(".lp-seg [aria-pressed='true']", { backgroundColor: "rgba(255,87,26,0)", duration: 0.3 });
      });
    },
    { scope: root, dependencies: [index], revertOnUpdate: true },
  );

  return (
    <div className="lp-panel lp-sc" ref={root}>
      <p className="lp-sc-label">
        Risk-off basket <span className="lp-chip">Example</span>
      </p>
      <div className="lp-seg" role="group" aria-label="What happens if">
        {scenarios.map((x, i) => (
          <button key={x.id} type="button" aria-pressed={i === index} onClick={() => setIndex(i)}>
            {x.label}
          </button>
        ))}
      </div>
      <div className="lp-sc-swap">
        <h3 className="lp-h3">{s.label}</h3>
        <p className="lp-sc-story">{s.story}</p>
      </div>
      <div className="lp-sc-chart" role="table" aria-label={`Profit and loss if ${s.label.toLowerCase()}`}>
        {rows.map((r) => (
          <div key={r.label} className={`lp-sc-row lp-sc-${r.kind}`} role="row">
            <span className="lp-sc-name" role="rowheader">
              <span className="lp-sc-swatch" aria-hidden />
              {r.label}
              <small>{r.note}</small>
            </span>
            <span className="lp-sc-track" aria-hidden>
              <span
                className="lp-sc-fill"
                data-neg={r.value < 0 || undefined}
                style={{ width: `${(Math.abs(r.value) / max) * 50}%` }}
              />
            </span>
            <span className="lp-sc-value" role="cell" data-neg={r.value < 0 || undefined}>
              {signed(r.value)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
