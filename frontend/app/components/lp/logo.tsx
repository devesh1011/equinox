/** Pixel "E": the spine is orange (long), the arms white (short). */
export function Logo({ size = 18 }: { size?: number }) {
  const cells: [number, number, string][] = [
    [0, 0, "var(--accent)"],
    [0, 1, "var(--accent)"],
    [0, 2, "var(--accent)"],
    [0, 3, "var(--accent)"],
    [0, 4, "var(--accent)"],
    [1, 0, "var(--white)"],
    [2, 0, "var(--white)"],
    [1, 2, "var(--white)"],
    [1, 4, "var(--white)"],
    [2, 4, "var(--white)"],
  ];
  return (
    <svg width={(size * 3) / 5} height={size} viewBox="0 0 3 5" shapeRendering="crispEdges" aria-hidden className="lp-logo-mark">
      {cells.map(([x, y, fill]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={fill} />
      ))}
    </svg>
  );
}
