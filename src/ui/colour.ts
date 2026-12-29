/** Density (people per square metre) to colour: grey-blue, then amber at 4, red at 6, dark red at 8. */
const STOPS: [number, [number, number, number]][] = [[0, [85, 113, 122]], [3, [85, 113, 122]], [4.5, [217, 138, 20]], [6, [207, 58, 32]], [8, [122, 20, 16]]];
export function densityRgb(d: number): [number, number, number] {
  for (let i = 1; i < STOPS.length; i++) { const [b, cb] = STOPS[i]!, [a, ca] = STOPS[i - 1]!; if (d <= b) { const t = Math.max(0, (d - a) / (b - a)); return ca.map((v, k) => Math.round(v + (cb[k]! - v) * t)) as [number, number, number]; } }
  return STOPS.at(-1)![1];
}
/** Pre-mixed fills, one per tenth of a person per square metre. */
export const FILLS = Array.from({ length: 101 }, (_, i) => `rgb(${densityRgb(i / 10).join(" ")})`);
export const SCALE = `linear-gradient(90deg, ${[0, 2, 3, 4, 5, 6, 7, 8].map((d) => `${FILLS[d * 10]} ${(d / 8) * 100}%`).join(", ")})`;
