import type { Goal, Plan, Pt, Seg } from "./types.ts";

export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
export const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** Position of p along the segment, 0 at a and 1 at b, clamped. */
export function project(p: Pt, s: Seg): number {
  const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y, l2 = dx * dx + dy * dy;
  return l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - s.a.x) * dx + (p.y - s.a.y) * dy) / l2));
}
export const segDist = (p: Pt, s: Seg) => dist(p, lerp(s.a, s.b, project(p, s)));

/** Cut each exit's opening out of any wall it lies on, so a door is just an exit drawn over a wall. */
export function cutDoors(walls: Seg[], goals: Goal[]): Seg[] {
  let out = walls.filter((w) => dist(w.a, w.b) > 0.01);
  for (const g of goals) {
    if (g.kind !== "exit") continue;
    out = out.flatMap((w) => {
      if (segDist(g.a, w) > 0.35 || segDist(g.b, w) > 0.35) return [w];
      const [t0, t1] = [project(g.a, w), project(g.b, w)].sort((p, q) => p - q) as [number, number];
      const parts: Seg[] = [];
      if (t0 * dist(w.a, w.b) > 0.05) parts.push({ a: w.a, b: lerp(w.a, w.b, t0) });
      if ((1 - t1) * dist(w.a, w.b) > 0.05) parts.push({ a: lerp(w.a, w.b, t1), b: w.b });
      return parts;
    });
  }
  return out;
}

/** Everything solid: walls with door gaps, stage fronts, and the edge of the plan except at exits. */
export function solids(plan: Plan): Seg[] {
  const { w, h } = plan;
  const edge: Seg[] = [
    { a: { x: 0, y: 0 }, b: { x: w, y: 0 } }, { a: { x: w, y: 0 }, b: { x: w, y: h } },
    { a: { x: w, y: h }, b: { x: 0, y: h } }, { a: { x: 0, y: h }, b: { x: 0, y: 0 } },
  ];
  return [...cutDoors([...plan.walls, ...edge], plan.goals), ...plan.goals.filter((g) => g.kind === "stage").map(({ a, b }) => ({ a, b }))];
}
