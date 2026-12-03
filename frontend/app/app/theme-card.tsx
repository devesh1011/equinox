/**
 * A ready-made basket as a card that opens it in the builder. Used on Explore
 * and in the empty portfolio.
 */
import Link from "next/link";
import type { CatalogBasket } from "./catalog";
import { pct } from "./data";
import { BasketArt } from "./explore/basket-art";

export function ThemeCard({
  basket,
  fundingPerDay,
}: {
  basket: CatalogBasket;
  /** The basket's funding per day as a share of position size; omitted when live rates aren't loaded. */
  fundingPerDay?: number;
}) {
  const longs = basket.legs.filter((l) => l.side === "long");
  const shorts = basket.legs.filter((l) => l.side === "short");
  return (
    <Link href={`/app/new?basket=${basket.id}`} className="card explore-card">
      <BasketArt basket={basket} />
      <span className="card-head">
        <span className="card-title">{basket.name}</span>
        <span className="tag">{basket.category}</span>
      </span>
      <span className="card-view">{basket.view}</span>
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
        {fundingPerDay === undefined ? (
          <span />
        ) : (
          <span className="explore-funding" title="Funding for the whole basket, per day, as a share of position size">
            Funding{" "}
            <span className="mono">
              {Math.abs(fundingPerDay) < 0.000005
                ? "about 0%/day"
                : `${fundingPerDay > 0 ? "pay" : "earn"} ${pct(Math.abs(fundingPerDay), { digits: 3 })}/day`}
            </span>
          </span>
        )}
        <span className="btn btn-sm explore-open" aria-hidden>
          Open
        </span>
      </span>
    </Link>
  );
}
