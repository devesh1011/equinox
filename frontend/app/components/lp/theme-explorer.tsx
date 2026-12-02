"use client";

import { useRef, useState } from "react";
import { templateLegs, templates } from "../../landing-data";
import { gsap, MOTION, REDUCE, ScrollTrigger, useGSAP } from "./gsap";

const W = 840;
const H = 380;
const HUB = { x: W / 2, y: H / 2, w: 180, h: 54 };
const NODE = { w: 132, h: 54 };
const SLOTS = [
  { x: 120, y: 74 },
  { x: 720, y: 74 },
  { x: 120, y: 306 },
  { x: 720, y: 306 },
  { x: 250, y: 342 },
  { x: 590, y: 342 },
];
const STEP_AT = [0, 2.6, 5.2];
const TAB_TIME = 8;

/** Right-angle path from the basket node to a leg node, through a midline. */
function route(s: { x: number; y: number }) {
  const dir = s.x < HUB.x ? -1 : 1;
  const x0 = HUB.x + (dir * HUB.w) / 2;
  const x1 = s.x - (dir * NODE.w) / 2;
  const mx = Math.round((x0 + x1) / 2);
  return { d: `M${x0} ${HUB.y} H${mx} V${s.y} H${x1}`, mx, my: Math.round((HUB.y + s.y) / 2) };
}

/** Tabbed theme explorer: each tab draws its basket, then walks through the three steps. */
export function ThemeExplorer() {
  const [index, setIndex] = useState(1);
  const [step, setStep] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const t = templates[index];
  const legs = templateLegs(t);
  const n = legs.length;
  const share = Math.round(100 / n);
  const longPct = Math.round((t.long.length / n) * 100);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(REDUCE, () => setStep(2));
      mm.add(MOTION, () => {
        setStep(0);
        const paths = gsap.utils.toArray<SVGPathElement>(".lp-x-route");
        paths.forEach((p) => {
          const len = p.getTotalLength();
          gsap.set(p, { strokeDasharray: `${len} ${len}`, strokeDashoffset: len });
        });
        gsap.from(".lp-x-leg", { autoAlpha: 0, y: 8, duration: 0.4, stagger: 0.06, ease: "power2.out" });
        gsap.from(".lp-x-swap", { autoAlpha: 0, y: 10, duration: 0.35, ease: "power2.out" });

        const tl = gsap.timeline({ onComplete: () => setIndex((i) => (i + 1) % templates.length) });
        tl.fromTo(".lp-x-tab[aria-selected='true'] .lp-x-bar", { scaleX: 0 }, { scaleX: 1, duration: TAB_TIME, ease: "none" }, 0)
          .to(paths, { strokeDashoffset: 0, duration: 0.8, stagger: 0.08, ease: "power2.out" }, 0.1)
          .add(() => paths.forEach((p) => gsap.set(p, { strokeDasharray: "2 4", strokeDashoffset: 0 })), 1.2)
          .call(() => setStep(1), [], STEP_AT[1])
          .call(() => setStep(2), [], STEP_AT[2])
          .add(() => {}, STEP_AT[2]);
        // Every fill leaves the basket together and lands together
        gsap.utils.toArray<SVGRectElement>(".lp-x-fill").forEach((f, i) => {
          tl.fromTo(
            f,
            { autoAlpha: 1 },
            {
              motionPath: { path: paths[i], align: paths[i], alignOrigin: [0.5, 0.5] },
              duration: 1.1,
              ease: "power2.inOut",
            },
            STEP_AT[2] + 0.2,
          );
        });
        tl.to(".lp-x-fill", { autoAlpha: 0, duration: 0.2 })
          .fromTo(".lp-x-node-box", { stroke: "#ff571a" }, { stroke: (i: number, el: Element) => el.getAttribute("data-rest") ?? "#353535", duration: 0.8 }, "<");

        const ants = gsap.to(paths, { strokeDashoffset: -12, duration: 1, repeat: -1, ease: "none", paused: true });
        tl.add(() => {
          ants.play();
        }, 1.2);

        // Pause while hovered or off screen
        const el = root.current!;
        let hover = false;
        let seen = true;
        const sync = () => (hover || !seen ? tl.pause() : tl.resume());
        const on = () => ((hover = true), sync());
        const off = () => ((hover = false), sync());
        el.addEventListener("pointerenter", on);
        el.addEventListener("pointerleave", off);
        el.addEventListener("focusin", on);
        el.addEventListener("focusout", off);
        ScrollTrigger.create({ trigger: el, start: "top bottom", end: "bottom top", onToggle: (s) => ((seen = s.isActive), sync()) });
        return () => {
          el.removeEventListener("pointerenter", on);
          el.removeEventListener("pointerleave", off);
          el.removeEventListener("focusin", on);
          el.removeEventListener("focusout", off);
        };
      });
      return () => mm.revert();
    },
    { scope: root, dependencies: [index], revertOnUpdate: true },
  );

  const steps = [
    { n: "01", title: "Legs", body: legs.map((l) => `${l.ticker} ${l.side}`).join(" · ") },
    {
      n: "02",
      title: "Sizes",
      body:
        longPct === 100 || longPct === 0
          ? `Split evenly to start, about ${share}% each. Change any leg.`
          : `Split evenly to start: ${longPct}% long, ${100 - longPct}% short. Change any leg.`,
    },
    { n: "03", title: "Open", body: `All ${n} legs open in one transaction, or none do.` },
  ];

  return (
    <div className="lp-x" ref={root}>
      <div className="lp-x-tabs" role="tablist" aria-label="Themes">
        {templates.map((x, i) => (
          <button
            key={x.name}
            type="button"
            role="tab"
            id={`x-tab-${i}`}
            aria-selected={i === index}
            aria-controls="x-panel"
            className="lp-x-tab"
            onClick={() => setIndex(i)}
          >
            <SplitIcon long={x.long.length} short={x.short.length} />
            <span className="lp-x-tab-title">{x.name}</span>
            <span className="lp-x-tab-sub">{x.view}</span>
            <span className="lp-x-bar" aria-hidden />
          </button>
        ))}
      </div>

      <div className="lp-x-panel" id="x-panel" role="tabpanel" aria-labelledby={`x-tab-${index}`}>
        <div className="lp-x-canvas">
          <svg viewBox={`0 0 ${W} ${H}`} className="lp-x-svg" role="img" aria-label={`${t.name} basket: ${steps[0].body}`}>
            {legs.map((l, i) => {
              const s = SLOTS[i];
              const r = route(s);
              return (
                <g key={`${l.ticker}-r`}>
                  <path className={`lp-x-route lp-x-route-${l.side}`} d={r.d} />
                  <text x={r.mx + 8} y={r.my + 4} className="lp-x-edge">
                    {l.side === "long" ? "LONG" : "SHORT"}
                  </text>
                </g>
              );
            })}
            <g className="lp-x-hub">
              <rect x={HUB.x - HUB.w / 2} y={HUB.y - HUB.h / 2} width={HUB.w} height={HUB.h} className="lp-x-hub-box" />
              <text x={HUB.x} y={HUB.y + 6} textAnchor="middle" className="lp-x-hub-text">
                {t.name}
              </text>
            </g>
            {legs.map((l, i) => {
              const s = SLOTS[i];
              const rest = l.side === "long" ? "#ff571a" : "#f8f8f8";
              return (
                <g key={l.ticker} className="lp-x-leg">
                  <rect
                    x={s.x - NODE.w / 2}
                    y={s.y - NODE.h / 2}
                    width={NODE.w}
                    height={NODE.h}
                    className="lp-x-node-box"
                    data-rest={step >= 1 ? rest : "#353535"}
                    style={{ stroke: step >= 1 ? rest : undefined }}
                  />
                  <text x={s.x} y={s.y - 2} textAnchor="middle" className="lp-x-node-title">
                    {l.ticker}
                  </text>
                  <text x={s.x} y={s.y + 15} textAnchor="middle" className="lp-x-node-sub">
                    {step >= 1 ? `${l.side.toUpperCase()} · ${share}%` : l.side.toUpperCase()}
                  </text>
                </g>
              );
            })}
            {legs.map((l) => (
              <rect key={`${l.ticker}-f`} x={-4} y={-4} width="8" height="8" className={`lp-x-fill lp-x-fill-${l.side}`} />
            ))}
          </svg>
        </div>

        <div className="lp-x-qa lp-x-swap">
          <p className="lp-x-label">Your view</p>
          <p className="lp-x-quote">“{t.view}”</p>
          <ol className="lp-x-steps">
            {steps.map((s, i) => (
              <li key={s.n} data-on={i <= step || undefined}>
                <span className="lp-x-step-n">{s.n}</span>
                <span className="lp-x-step-title">{s.title}</span>
                <p>{s.body}</p>
              </li>
            ))}
          </ol>
          <div className="lp-x-answer">
            <p className="lp-x-label">Opens as</p>
            <p className="lp-x-note">Example sizes</p>
            <p className="lp-x-answer-text">One position, one profit and loss, one click to close.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Tiny bar: how much of the theme is long (orange) vs short (white). */
function SplitIcon({ long, short }: { long: number; short: number }) {
  return (
    <span className="lp-x-split" aria-hidden>
      {long ? <span className="lp-x-split-long" style={{ flexGrow: long }} /> : null}
      {short ? <span className="lp-x-split-short" style={{ flexGrow: short }} /> : null}
    </span>
  );
}
