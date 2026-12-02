import "./landing.css";
import { Hero } from "./components/lp/hero";
import { Logo } from "./components/lp/logo";
import { Motion } from "./components/lp/motion";
import { Nav } from "./components/lp/nav";
import { ScenarioPanel } from "./components/lp/scenario-panel";
import { ThemeExplorer } from "./components/lp/theme-explorer";
import { APP_URL, facts, faqs, markets, pillars, templates, waysIn } from "./landing-data";

export default function Home() {
  return (
    <div className="lp" id="top">
      <Nav />

      <main>
        <Hero />

        <div className="lp-marquee" aria-label="Markets you can trade">
          <p className="lp-marquee-title">Crypto, stocks, gold and FX in one basket</p>
          <div className="lp-marquee-window">
            <div className="lp-marquee-track" data-marquee>
              {[0, 1].map((copy) => (
                <ul key={copy} aria-hidden={copy === 1 || undefined}>
                  {markets.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              ))}
            </div>
          </div>
        </div>

        {/* 1. Why a basket: statement, numbered row, two diagram panels */}
        <section id="how" className="lp-section">
          <div className="lp-wrap">
            <h2 className="lp-h2" data-reveal>
              Why a basket?
            </h2>
            <p className="lp-lead" data-reveal>
              One idea usually needs several trades. A basket opens all of them together, sized and checked in one
              step.
            </p>

            <p className="lp-label" data-reveal>
              Every basket:
            </p>
            <ol className="lp-numbered" data-reveal>
              {pillars.map((p, i) => (
                <li key={p}>
                  <span className="lp-num">{String(i + 1).padStart(2, "0")}</span>
                  {p}
                </li>
              ))}
            </ol>

            <div className="lp-diagram" data-reveal>
              <p className="lp-eyebrow">How a basket opens</p>
              <div className="lp-flow">
                <div className="lp-node lp-node-sm">You</div>
                <Connector />
                <div className="lp-node">
                  <b>Equinox basket</b>
                  <span>checks every leg · one transaction</span>
                </div>
                <Connector />
                <div className="lp-flow-legs">
                  {[
                    { t: "GOLD", s: "long" },
                    { t: "TLT", s: "long" },
                    { t: "QQQ", s: "short" },
                  ].map((l) => (
                    <div key={l.t} className={`lp-node lp-node-dashed lp-node-${l.s}`}>
                      <b>{l.t} perp</b>
                      <span>{l.s === "long" ? "Long" : "Short"} · on Phoenix</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="lp-diagram" data-reveal>
              <p className="lp-eyebrow">Each basket stands alone</p>
              <p className="lp-diagram-sub">Its own balance, its own risk. A bad run in one can&apos;t drain another.</p>
              <div className="lp-frame-dashed">
                <p className="lp-frame-title">Your account · separate margin for every basket</p>
                <div className="lp-silos">
                  {templates.slice(0, 2).map((t) => (
                    <div key={t.name} className="lp-node lp-silo">
                      <b>{t.name}</b>
                      <span>
                        {[...t.long.map((x) => `${x} long`), ...t.short.map((x) => `${x} short`)].join(" · ")}
                      </span>
                    </div>
                  ))}
                  <div className="lp-node lp-silo lp-node-dashed">
                    <b>Your next idea</b>
                    <span>up to six legs</span>
                  </div>
                </div>
              </div>
              <div className="lp-drops" aria-hidden>
                {[0, 1, 2].map((i) => (
                  <svg key={i} width="12" height="40" viewBox="0 0 12 40">
                    <path d="M6 0V34" data-ants />
                    <path d="m2 30 4 5 4-5" className="lp-drop-head" />
                  </svg>
                ))}
              </div>
              <div className="lp-outcomes">
                <p className="lp-outcomes-title">
                  When you open <span>· every leg is checked first</span>
                </p>
                <div className="lp-outcome-row">
                  <div className="lp-outcome lp-outcome-ok">
                    <b>All legs fill</b>
                    <span>GOLD, TLT and QQQ filled · basket open</span>
                  </div>
                  <span className="lp-outcome-or">or</span>
                  <div className="lp-outcome">
                    <b>Any leg can&apos;t fill</b>
                    <span>nothing opens · funds stay put</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Themes: numbered grid, then the explorer */}
        <section id="themes" className="lp-section">
          <div className="lp-wrap">
            <p className="lp-lead lp-lead-top" data-reveal>
              Start from a theme, or build your own with up to six legs
            </p>
            <ol className="lp-grid-list" data-reveal>
              {templates.map((t, i) => (
                <li key={t.name}>
                  <span className="lp-num">{String(i + 1).padStart(2, "0")}</span>
                  {t.name}
                </li>
              ))}
              <li>
                <span className="lp-num">06</span>
                Your own theme
              </li>
            </ol>
            <p className="lp-lead" data-reveal>
              Every leg can be long or short, so a theme can ride a rise, bet on a fall, or both.
            </p>
            <div data-reveal>
              <ThemeExplorer />
            </div>
          </div>
        </section>

        {/* 3. Facts */}
        <section className="lp-section lp-facts-section">
          <div className="lp-wrap">
            <h2 className="lp-h2" data-reveal>
              Built for perps, not just tokens.
            </h2>
            <p className="lp-lead" data-reveal>
              US stocks and ETFs, crypto, gold, silver, oil and FX, all on Phoenix, an exchange on Solana.
            </p>
          </div>
          <div className="lp-facts">
            <ul className="lp-wrap lp-facts-row">
              {facts.map((f) => (
                <li key={f.caption} data-reveal>
                  <span className="lp-stat" data-count={f.value}>
                    {f.value}
                  </span>
                  <span className="lp-stat-caption">{f.caption}</span>
                  <span className="lp-stat-label">{f.label}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* 4. Compare */}
        <section id="compare" className="lp-section">
          <div className="lp-wrap">
            <h2 className="lp-h2">
              Most basket apps only buy. <span className="lp-scrub">Equinox goes long, short, or both.</span>
            </h2>
            <p className="lp-lead" data-reveal>
              Each side of a basket moves on its own, and the basket adds them up into one result. Here is how the
              Risk-off example could play out.
            </p>
            <div data-reveal>
              <ScenarioPanel />
            </div>
          </div>
        </section>

        {/* 5. Ways in: framed cards */}
        <section className="lp-framed-band">
          <div className="lp-wrap lp-framed">
            <h2 className="lp-h2 lp-framed-title" data-reveal>
              Two ways in. <span className="lp-scrub">The same baskets.</span>
            </h2>
            <ul className="lp-cards">
              {waysIn.map((w) => (
                <li key={w.name} className="lp-card" data-reveal>
                  <div className="lp-card-top">
                    <h3 className="lp-h4">{w.name}</h3>
                    <p>{w.blurb}</p>
                  </div>
                  <div className="lp-card-body">
                    <p className="lp-h4">{w.headline}</p>
                    <ul className="lp-bullets">
                      {w.points.map((p) => (
                        <li key={p}>{p}</li>
                      ))}
                    </ul>
                    <a href={APP_URL} className={`lp-btn ${w.primary ? "lp-btn-light" : "lp-btn-outline"} lp-btn-block`}>
                      {w.cta}
                    </a>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* 6. FAQ */}
        <section id="faq" className="lp-framed-band">
          <div className="lp-wrap lp-framed lp-faq">
            <div className="lp-faq-head">
              <h2 className="lp-h2" data-reveal>
                Questions, answered.
              </h2>
              <div className="lp-pixels" data-pixels aria-hidden>
                {Array.from({ length: 40 }, (_, i) => (
                  <span key={i} className={i === 26 ? "lp-px-on" : undefined} />
                ))}
              </div>
            </div>
            <div className="lp-faq-list">
              {faqs.map((f) => (
                <details key={f.q}>
                  <summary>
                    {f.q}
                    <Plus />
                  </summary>
                  <p>{f.a}</p>
                </details>
              ))}
              <a href={APP_URL} className="lp-faq-more">
                Still curious? Open the app and build one
                <ArrowRight />
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-framed-band lp-footer-band">
        <div className="lp-wrap lp-framed lp-footer">
          <Roots />
          <div className="lp-footer-top">
            <div className="lp-footer-brand">
              <a href="#top" className="lp-logo lp-logo-lg">
                <Logo size={24} />
                Equinox
              </a>
              <p>Perp baskets on Solana.</p>
            </div>
            <nav className="lp-footer-cols" aria-label="Footer">
              <div>
                <p>Product</p>
                <ul>
                  <li>
                    <a href="#how">How it works</a>
                  </li>
                  <li>
                    <a href="#themes">Themes</a>
                  </li>
                  <li>
                    <a href="#faq">FAQ</a>
                  </li>
                  <li>
                    <a href={APP_URL}>Launch app</a>
                  </li>
                </ul>
              </div>
              <div>
                <p>Built on</p>
                <ul>
                  <li>
                    <a href="https://solana.com" target="_blank" rel="noreferrer">
                      Solana ↗
                    </a>
                  </li>
                  <li>
                    <a href="https://www.phoenix.trade" target="_blank" rel="noreferrer">
                      Phoenix ↗
                    </a>
                  </li>
                </ul>
              </div>
            </nav>
          </div>
          <p className="lp-mission">Trade the whole idea, not one leg at a time</p>
          <div className="lp-legal">
            <p>© 2026 Equinox</p>
            <p>
              Perpetual futures are leveraged and can lose more than you expect. Equinox doesn&apos;t give investment
              advice. Figures marked Example are illustrations, not results.
            </p>
          </div>
        </div>
      </footer>

      <Motion />
    </div>
  );
}

/** Dashed connector with flowing dashes and an orange square where the flow starts. */
function Connector() {
  return (
    <svg className="lp-connector" width="56" height="12" viewBox="0 0 56 12" aria-hidden>
      <rect x="0" y="3" width="6" height="6" fill="var(--accent)" />
      <path d="M8 6H50" data-ants />
      <path d="m46 2 4 4-4 4" className="lp-connector-head" />
    </svg>
  );
}

/** Footer background: vertical lines that bend inward and merge into one dotted line. */
function Roots() {
  const W = 1310;
  const H = 720;
  const cx = W / 2;
  const n = 40;
  const paths = Array.from({ length: n }, (_, i) => {
    const x = 32 + (i * (W - 64)) / (n - 1);
    const d = Math.abs(x - cx) / cx; // 0 at centre, 1 at edges
    const bend = 120 + (1 - d) * 300; // centre lines run deeper before bending
    const end = H * 0.62 + (1 - d) * 90;
    return `M${x.toFixed(1)} 0V${bend.toFixed(1)}C${x.toFixed(1)} ${(end - 40).toFixed(1)} ${cx} ${(end - 60).toFixed(1)} ${cx} ${end.toFixed(1)}`;
  });
  return (
    <svg className="lp-roots" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" data-roots aria-hidden>
      {paths.map((d, i) => (
        <path key={i} d={d} />
      ))}
      <path d={`M${cx} ${H * 0.62 + 96}V${H * 0.62 + 150}`} data-dotted className="lp-roots-dotted" />
    </svg>
  );
}

function Plus() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden className="lp-plus">
      <path d="M9 2v14M2 9h14" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

function ArrowRight() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden>
      <path d="M2 9h13m-5-5 5 5-5 5" stroke="currentColor" strokeWidth="1.3" />
    </svg>
  );
}
