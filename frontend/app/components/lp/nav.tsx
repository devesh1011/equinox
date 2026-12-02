"use client";

import { useEffect, useState } from "react";
import { APP_URL } from "../../landing-data";
import { Logo } from "./logo";

const LINKS = [
  { id: "how", label: "How it works" },
  { id: "themes", label: "Themes" },
  { id: "compare", label: "Compare" },
  { id: "faq", label: "FAQ" },
];

/** Top bar. The link for the section in view stays filled (scroll spy). */
export function Nav() {
  const [current, setCurrent] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    const sections = LINKS.map((l) => document.getElementById(l.id)).filter((s): s is HTMLElement => !!s);
    const update = () => {
      const line = window.innerHeight * 0.4;
      let id: string | null = null;
      for (const s of sections) if (s.getBoundingClientRect().top <= line) id = s.id;
      setCurrent(id);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  return (
    <header className="lp-nav" data-menu={menu || undefined}>
      <div className="lp-nav-inner lp-wrap">
        <a href="#top" className="lp-logo" aria-label="Equinox home">
          <Logo />
          Equinox
        </a>
        <nav className="lp-nav-links" aria-label="Sections">
          {LINKS.map((l) => (
            <a
              key={l.id}
              href={`#${l.id}`}
              aria-current={current === l.id ? "location" : undefined}
              onClick={() => setMenu(false)}
            >
              {l.label}
            </a>
          ))}
        </nav>
        <div className="lp-nav-end">
          <a href={APP_URL} className="lp-btn lp-btn-primary lp-btn-sm">
            Launch app
          </a>
          <button
            type="button"
            className="lp-burger"
            aria-label={menu ? "Close menu" : "Open menu"}
            aria-expanded={menu}
            onClick={() => setMenu((m) => !m)}
          >
            <span />
            <span />
          </button>
        </div>
      </div>
    </header>
  );
}
