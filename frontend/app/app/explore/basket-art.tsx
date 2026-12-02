import type { CatalogBasket } from "../catalog";

const COLS = 32;
const ROWS = 10;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/**
 * A basket drawn as pixels: one vertical band per leg, as wide as its weight,
 * orange for long and white for short. Each band is thinned with ordered dither
 * at a density taken from its ticker, so baskets with the same split still differ.
 */
export function BasketArt({ basket }: { basket: CatalogBasket }) {
  const n = basket.legs.length;
  const cells: { x: number; y: number; side: string }[] = [];
  for (let x = 0; x < COLS; x++) {
    const leg = basket.legs[Math.min(n - 1, Math.floor((x / COLS) * n))];
    const h = hash(leg.ticker);
    const base = 0.42 + (h % 37) / 100;
    for (let y = 0; y < ROWS; y++) {
      const density = base + 0.22 * Math.sin((x + (h % 11)) * 0.45 + y * 0.6);
      if ((BAYER[(x % 4) + (y % 4) * 4] + 0.5) / 16 < density) cells.push({ x, y, side: leg.side });
    }
  }
  const label = basket.legs.map((l) => `${l.side} ${l.ticker}`).join(", ");
  return (
    <svg className="art" viewBox={`0 0 ${COLS * 10} ${ROWS * 10}`} role="img" aria-label={`Pixel pattern: ${label}`}>
      {cells.map((c) => (
        <rect key={`${c.x}-${c.y}`} x={c.x * 10 + 1} y={c.y * 10 + 1} width={8} height={8} className={`art-${c.side}`} />
      ))}
    </svg>
  );
}
