import { useId } from "react";

/**
 * The Equinox wordmark: "equal night". EQU is day (orange, long), NOX is night
 * (white, short), and the middle I is the yellow seam where they meet. The
 * letters next to the seam fade out in ordered dither, like light across a
 * planet's terminator.
 *
 * Drawn from strokes, not a font, so it renders the same everywhere.
 * Units: cap height 100, stroke 16.
 */

const S = 16; // stroke width
const GAP = 26; // space between letters
const PX = 4; // dither pixel
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

// Letter widths, left to right: E Q U I N O X.
const WIDTHS = [78, 100, 84, S, 86, 100, 92];
const X0 = WIDTHS.reduce<number[]>((acc, w, i) => [...acc, i ? acc[i - 1] + WIDTHS[i - 1] + GAP : 0], []);
const WIDTH = X0[6] + WIDTHS[6];
const TOP = -12;
const HEIGHT = 124;

/**
 * Squares to cut out of a stroke so it fades toward the seam.
 * `fromRight` fades the right-hand columns (the U); otherwise the left (the N).
 */
function dither(x: number, fromRight: boolean) {
  const cols = S / PX;
  const cut: { x: number; y: number }[] = [];
  for (let c = 0; c < cols; c++) {
    // Share of pixels kept: column 0 touches the seam and keeps least.
    const keep = (c + 1) / (cols + 1);
    const cx = fromRight ? x - (c + 1) * PX : x + c * PX;
    for (let r = 0; r < 100 / PX; r++) {
      if ((BAYER[(c % 4) + (r % 4) * 4] + 0.5) / 16 > keep) cut.push({ x: cx, y: r * PX });
    }
  }
  return cut;
}

const CUTS = [...dither(X0[2] + WIDTHS[2], true), ...dither(X0[4], false)];
// One path, so neighbouring squares don't leave anti-aliased seams between them.
const CUT_PATH = CUTS.map((c) => `M${c.x} ${c.y}h${PX}v${PX}h-${PX}z`).join("");

export function Logo({ height = 18, dithered = height >= 28 }: { height?: number; dithered?: boolean }) {
  const h = S / 2;
  const id = useId();
  const [e, q, u, i, n, o, x] = X0;
  return (
    <svg
      width={(height * WIDTH) / HEIGHT}
      height={height}
      viewBox={`0 ${TOP} ${WIDTH} ${HEIGHT}`}
      className="logo"
      role="img"
      aria-label="Equinox"
    >
      <defs>
        <clipPath id={`${id}cap`}>
          <rect x="0" y="0" width={WIDTH} height="100" />
        </clipPath>
        {dithered ? (
          <mask id={`${id}fade`} maskUnits="userSpaceOnUse" x="0" y={TOP} width={WIDTH} height={HEIGHT}>
            <rect x="0" y={TOP} width={WIDTH} height={HEIGHT} fill="#fff" />
            <path d={CUT_PATH} fill="#000" shapeRendering="crispEdges" />
          </mask>
        ) : null}
      </defs>

      <g fill="none" strokeWidth={S} strokeLinecap="butt" strokeLinejoin="miter" mask={dithered ? `url(#${id}fade)` : undefined}>
        {/* EQU: day */}
        <g stroke="var(--accent, #ff571a)">
          <path d={`M${e + 78} ${h}H${e + h}V${100 - h}H${e + 78}M${e + h} 50H${e + 70}`} />
          <circle cx={q + 50} cy="50" r={50 - h} />
          <path d={`M${q + 64} 66L${q + 98} 106`} />
          <path d={`M${u + h} 0V58A${42 - h} ${42 - h} 0 0 0 ${u + 84 - h} 58V0`} />
        </g>
        {/* NOX: night */}
        <g stroke="var(--white-2, #f8f8f8)">
          <path clipPath={`url(#${id}cap)`} d={`M${n + h} 104V${h}L${n + 86 - h} ${100 - h}V-4`} />
          <circle cx={o + 50} cy="50" r={50 - h} />
          <path clipPath={`url(#${id}cap)`} d={`M${x + 2} -6L${x + 90} 106M${x + 90} -6L${x + 2} 106`} />
        </g>
      </g>
      {/* I: the seam */}
      <rect x={i} y={TOP} width={S} height={HEIGHT} fill="var(--yellow, #f9c425)" />
    </svg>
  );
}

/** The wordmark folded into a square: day, the seam, night. For tight spots and the favicon. */
export function Mark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className="logo" role="img" aria-label="Equinox">
      <rect x="2" y="7" width="11" height="18" fill="var(--accent, #ff571a)" />
      <rect x="14.5" y="3" width="3" height="26" fill="var(--yellow, #f9c425)" />
      <rect x="19" y="7" width="11" height="18" fill="var(--white-2, #f8f8f8)" />
    </svg>
  );
}
