"use client";

import { useEffect, useRef, useState } from "react";
import { APP_URL, templates } from "../../landing-data";
import { EquinoxGlobe } from "./equinox-globe";

/** Hero: pixel headline, actions, a basket picker, and the equinox globe. */
export function Hero() {
  const [index, setIndex] = useState(1); // Risk-off: has both sides
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const t = templates[index];
  const recipe = [t.long.length ? `long ${t.long.join(" ")}` : "", t.short.length ? `short ${t.short.join(" ")}` : ""]
    .filter(Boolean)
    .join(" · ");

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${t.name}: ${recipe}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {}
  };

  return (
    <section className="lp-hero lp-wrap" aria-labelledby="hero-title">
      <div className="lp-hero-copy">
        <h1 id="hero-title" className="lp-h1" data-hero-title>
          Baskets of perps,
          <br /> long or short,
          <br /> in one click.
        </h1>
        <p className="lp-hero-lede" data-hero-in>
          Pick a theme or build your own. Go long, short, or both across crypto, stocks, gold and FX. Every position
          opens together, or none do.
        </p>
        <div className="lp-hero-ctas" data-hero-in>
          <a href={APP_URL} className="lp-btn lp-btn-primary">
            Build a basket
          </a>
          <a href="#themes" className="lp-btn lp-btn-light">
            Browse themes
          </a>
        </div>
        <div className="lp-prompt" ref={box} data-hero-in>
          <span className="lp-prompt-dot" aria-hidden />
          <span className="lp-prompt-text">
            <b>{t.name}</b> <span>{recipe}</span>
          </span>
          <button type="button" className="lp-prompt-icon" onClick={copy} aria-label={`Copy the ${t.name} basket`}>
            {copied ? <Tick /> : <CopyIcon />}
          </button>
          <span className="lp-prompt-rule" aria-hidden />
          <button
            type="button"
            className="lp-prompt-icon"
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-label="Show another example basket"
            onClick={() => setOpen((o) => !o)}
          >
            <Chevron up={open} />
          </button>
          {open ? (
            <ul className="lp-prompt-menu" role="listbox" aria-label="Example baskets">
              {templates.map((x, i) => (
                <li key={x.name}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={i === index}
                    onClick={() => {
                      setIndex(i);
                      setOpen(false);
                    }}
                  >
                    <span>{x.name}</span>
                    <small>{x.view}</small>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <p className="lp-hero-note" data-hero-in>
          Example basket. Copy it or pick another.
        </p>
      </div>
      <div className="lp-hero-visual" data-hero-in>
        <EquinoxGlobe />
      </div>
    </section>
  );
}

function CopyIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
      <rect x="4.5" y="4.5" width="8" height="8" stroke="currentColor" />
      <path d="M2.5 9.5V1.5h8" stroke="currentColor" />
    </svg>
  );
}

function Tick() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
      <path d="m2.5 7.5 3 3 6-7" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

function Chevron({ up }: { up: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden style={{ rotate: up ? "180deg" : "0deg" }}>
      <path d="m3 5.5 4 4 4-4" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}
