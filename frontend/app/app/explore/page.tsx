import Link from "next/link";
import { Suspense, type CSSProperties } from "react";
import { CATEGORIES, fundingPerDay, tradable, type Category } from "../catalog";
import { pct } from "../data";
import { getExchange } from "../markets";
import { BasketArt } from "./basket-art";

export default function ExplorePage({ searchParams }: PageProps<"/app/explore">) {
  return (
    <div className="page">
      <div className="explore-head">
        <h1 className="page-title">Explore</h1>
        <p className="panel-copy">Ready-made baskets. Open one as it is or change it first.</p>
      </div>
      <Suspense fallback={<ExploreSkeleton />}>
        <Catalog searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Catalog({ searchParams }: { searchParams: PageProps<"/app/explore">["searchParams"] }) {
  const { c } = await searchParams;
  const active = CATEGORIES.find((x) => x.toLowerCase() === c) ?? null;

  let markets;
  try {
    ({ markets } = await getExchange());
  } catch {
    return (
      <div className="explore-note">
        <p>Couldn&apos;t load markets, so we can&apos;t tell which baskets can open right now.</p>
        <Link href={active ? `/app/explore?c=${active.toLowerCase()}` : "/app/explore"} className="btn btn-sm">
          Try again
        </Link>
      </div>
    );
  }

  const shown = tradable(markets).filter((b) => !active || b.category === active);
  return (
    <>
      <nav className="seg explore-filter" aria-label="Category">
        {[null, ...CATEGORIES].map((x: Category | null) => (
          <Link
            key={x ?? "all"}
            href={x ? `/app/explore?c=${x.toLowerCase()}` : "/app/explore"}
            aria-current={x === active ? "page" : undefined}
            scroll={false}
          >
            {x ?? "All"}
          </Link>
        ))}
      </nav>

      {shown.length ? (
        <ul className="cards">
          {shown.map((b, i) => {
            const longs = b.legs.filter((l) => l.side === "long");
            const shorts = b.legs.filter((l) => l.side === "short");
            const funding = fundingPerDay(b, markets);
            return (
              <li key={b.id} className="reveal" style={{ "--i": i } as CSSProperties}>
                <Link href={`/app/new?basket=${b.id}`} className="card explore-card">
                  <BasketArt basket={b} />
                  <span className="card-head">
                    <span className="card-title">{b.name}</span>
                    <span className="tag">{b.category}</span>
                  </span>
                  <span className="card-view">{b.view}</span>
                  <span className="split" aria-hidden>
                    {longs.length ? <span className="split-long" style={{ flexGrow: longs.length }} /> : null}
                    {shorts.length ? <span className="split-short" style={{ flexGrow: shorts.length }} /> : null}
                  </span>
                  <span className="card-legs">
                    {longs.length ? (
                      <span>
                        <span className="side side-long">Long</span> {longs.map((l) => l.ticker).join(" · ")}
                      </span>
                    ) : null}
                    {shorts.length ? (
                      <span>
                        <span className="side side-short">Short</span> {shorts.map((l) => l.ticker).join(" · ")}
                      </span>
                    ) : null}
                  </span>
                  <span className="card-foot">
                    <span className="explore-funding" title="Funding for the whole basket, per day, as a share of position size">
                      Funding{" "}
                      <span className="mono">
                        {Math.abs(funding) < 0.000005
                          ? "about 0%/day"
                          : `${funding > 0 ? "pay" : "earn"} ${pct(Math.abs(funding), { digits: 3 })}/day`}
                      </span>
                    </span>
                    <span className="btn btn-sm explore-open" aria-hidden>
                      Open
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="explore-note">
          <p>Nothing here yet.</p>
          <Link href="/app/new" className="btn btn-sm">
            Build your own
          </Link>
        </div>
      )}
    </>
  );
}

function ExploreSkeleton() {
  return (
    <ul className="cards" aria-busy="true" aria-label="Loading baskets">
      {Array.from({ length: 6 }, (_, i) => (
        <li key={i}>
          <span className="card explore-skeleton" />
        </li>
      ))}
    </ul>
  );
}
