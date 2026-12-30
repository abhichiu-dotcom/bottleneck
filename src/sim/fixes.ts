import { CELL, makeGrid, travelTime } from "./field.ts";
import { dist, lerp, project, segDist, solids } from "./geometry.ts";
import type { Outcome, Plan, Pt, Seg } from "./types.ts";

export interface Fix { id: string; label: string; why: string; plan: Plan; mark: Seg[] }

const copy = (p: Plan): Plan => structuredClone(p);
const edges = (p: Plan): Seg[] => [
  { a: { x: 0, y: 0 }, b: { x: p.w, y: 0 } }, { a: { x: p.w, y: 0 }, b: { x: p.w, y: p.h } }, { a: { x: p.w, y: p.h }, b: { x: 0, y: p.h } }, { a: { x: 0, y: p.h }, b: { x: 0, y: 0 } },
];
const side = (p: Plan, m: Pt) => (m.y < 0.5 ? "top" : m.y > p.h - 0.5 ? "bottom" : m.x < 0.5 ? "left" : "right");

/**
 * Every single change worth testing on this plan: one door, one barrier, one opening or one instruction.
 * `base` says where the crowd was worst, which is where barriers and openings are tried.
 */
export function candidates(plan: Plan, base: Outcome): Fix[] {
  const out: Fix[] = [];
  const exits = plan.goals.filter((g) => g.kind === "exit");
  const add = (label: string, why: string, mark: Seg[], change: (p: Plan) => void) => { const p = copy(plan); change(p); out.push({ id: `f${out.length}`, label, why, plan: p, mark }); };

  for (const g of exits) {
    const host = [...plan.walls, ...edges(plan)].find((w) => segDist(g.a, w) < 0.35 && segDist(g.b, w) < 0.35);
    if (!host) continue;
    const L = dist(host.a, host.b), [t0, t1] = [project(g.a, host) * L, project(g.b, host) * L].sort((a, b) => a - b) as [number, number];
    const a = Math.max(0.2, t0 - 0.5), b = Math.min(L - 0.2, a === 0.2 ? t1 + 1 - (t0 - 0.2) : t1 + 0.5);
    if (b - a < t1 - t0 + 0.6) continue;
    const wide: Seg = { a: lerp(host.a, host.b, a / L), b: lerp(host.a, host.b, b / L) };
    add(`Widen ${g.name} by 1 m`, `${(t1 - t0).toFixed(1)} m becomes ${(b - a).toFixed(1)} m.`, [wide], (p) => { const e = p.goals.find((q) => q.id === g.id)!; e.a = wide.a; e.b = wide.b; });
  }

  const free = plan.zones.filter((z) => z.goal === "nearest" || !plan.goals.some((g) => g.id === z.goal));
  if (exits.length && free.length) {
    const grid = makeGrid(plan.w, plan.h, solids(plan)), T = travelTime(grid, exits);
    const reach = (q: Pt) => { const i = Math.floor(q.x / CELL), j = Math.floor(q.y / CELL); return i >= 0 && j >= 0 && i < grid.nx && j < grid.ny && Number.isFinite(T[j * grid.nx + i]!); };
    for (const e of edges(plan)) {
      const L = dist(e.a, e.b), nx = -(e.b.y - e.a.y) / L, ny = (e.b.x - e.a.x) / L;
      for (let t = 2.5; t <= L - 2.5; t += Math.max(4, L / 7)) {
        const m = lerp(e.a, e.b, t / L), door: Seg = { a: lerp(e.a, e.b, (t - 1) / L), b: lerp(e.a, e.b, (t + 1) / L) };
        const clear = [0.6, 1.2].every((d) => [door.a, m, door.b].every((q) => reach({ x: q.x + nx * d, y: q.y + ny * d })));
        if (!clear || exits.some((g) => segDist(m, g) < 3)) continue;
        add("Add a 2 m exit", `On the ${side(plan, m)} edge, ${t.toFixed(0)} m along.`, [door], (p) => { p.goals.push({ id: "new", kind: "exit", name: "New exit", ...door }); });
      }
    }
  }
  if (exits.length > 1) for (const z of plan.zones) {
    if (z.goal === "nearest" || !exits.some((g) => g.id === z.goal)) continue;
    // Only sensible when everyone here is simply trying to get out.
    const others = plan.zones.some((q) => q.id !== z.id && q.goal !== "nearest" && q.goal !== z.goal);
    if (!others) { add("Send everyone to their nearest exit", "Staff, signs and announcements. No building work.", [], (p) => p.zones.forEach((q) => { q.goal = "nearest"; })); break; }
  }
  for (const z of plan.zones) if (z.over > 0) add(`Spread out ${z.name.toLowerCase()}`, `Over ${Math.round(z.over * 1.5)} s instead of ${z.over} s.`, [], (p) => { p.zones.find((q) => q.id === z.id)!.over = Math.round(z.over * 1.5); });

  const hot = base.peakAt;
  // Not with a stage: people would only pour in behind it, which looks good on paper and helps nobody.
  if (!plan.goals.some((g) => g.kind === "stage")) plan.walls.forEach((w, i) => {
    const L = dist(w.a, w.b);
    if (L < 2.5 || segDist(hot, w) > 5) return;
    const t = Math.max(1, Math.min(L - 1, project(hot, w) * L)), a = t < 2 ? 0 : t > L - 2 ? L - 2 : t - 1;
    const gap: Seg = { a: lerp(w.a, w.b, a / L), b: lerp(w.a, w.b, (a + 2) / L) };
    add("Open 2 m of wall", `Beside the jam, ${lerp(gap.a, gap.b, 0.5).x.toFixed(0)} m across and ${lerp(gap.a, gap.b, 0.5).y.toFixed(0)} m down.`, [gap], (p) => p.walls.splice(i, 1, ...[{ a: w.a, b: gap.a }, { a: gap.b, b: w.b }].filter((q) => dist(q.a, q.b) > 0.1)));
  });

  const barrier = (label: string, why: string, segs: Seg[]) => {
    const ok = segs.every((q) => [q.a, q.b].every((e) => e.x > 0.5 && e.y > 0.5 && e.x < plan.w - 0.5 && e.y < plan.h - 0.5) && plan.goals.every((g) => segDist(lerp(q.a, q.b, 0.5), g) > 0.8));
    if (ok) add(label, why, segs, (p) => p.walls.push(...segs));
  };
  for (const g of plan.goals.filter((q) => q.kind === "stage")) {
    const L = dist(g.a, g.b), ux = (g.b.x - g.a.x) / L, uy = (g.b.y - g.a.y) / L, c = lerp(g.a, g.b, 0.5);
    const flip = (c.x + -uy * 2 - plan.w / 2) ** 2 + (c.y + ux * 2 - plan.h / 2) ** 2 < (c.x + uy * 2 - plan.w / 2) ** 2 + (c.y - ux * 2 - plan.h / 2) ** 2 ? 1 : -1, nx = -uy * flip, ny = ux * flip;
    const from = g.name === "Stage" ? "the stage" : g.name;
    const at = (u: number, v: number): Pt => ({ x: c.x + ux * u + nx * v, y: c.y + uy * u + ny * v });
    barrier("Divide the front with a centre barrier", `A 9 m rail running out from ${from}.`, [{ a: at(0, 1), b: at(0, 10) }]);
    for (const d of [4, 7]) {
      barrier(`Add a crowd barrier ${d} m from ${from}`, "Two rails with a gap in the middle, to take the push from behind.", [{ a: at(-L / 2, d), b: at(-1.2, d) }, { a: at(1.2, d), b: at(L / 2, d) }]);
      barrier(`Add an arc of barrier ${d} m from ${from}`, "One rail across the middle. People go round the ends.", [{ a: at(-L / 3, d), b: at(0, d + 1.5) }, { a: at(0, d + 1.5), b: at(L / 3, d) }]);
    }
  }
  const near = exits.reduce<{ g: Seg; d: number } | null>((m, g) => { const d = segDist(hot, g); return !m || d < m.d ? { g, d } : m; }, null);
  if (near && near.d < 6) {
    const c = lerp(near.g.a, near.g.b, 0.5), l = dist(c, hot) || 1, ux = (hot.x - c.x) / l, uy = (hot.y - c.y) / l, at = (u: number, v: number): Pt => ({ x: c.x + ux * u - uy * v, y: c.y + uy * u + ux * v });
    barrier("Put a post in front of the door", "A 1 m obstacle, off centre, to break up the arch of people.", [{ a: at(1.8, -0.1), b: at(1.8, 0.9) }]);
    barrier("Put a queue rail at the door", "A 4 m rail that splits the approach in two.", [{ a: at(1, 0), b: at(5, 0) }]);
  }
  const crossing = plan.zones.length > 1 && exits.length > 1 && new Set(plan.zones.map((z) => z.goal)).size > 1;
  if (crossing) barrier("Separate the two directions", "A 6 m rail through the most crowded spot.", [{ a: { x: hot.x - 3, y: hot.y }, b: { x: hot.x + 3, y: hot.y } }]);
  return out;
}

const T95 = [0, 12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179];
export interface Paired { mean: number; lo: number; hi: number; better: number; n: number }
/** Mean change (after minus before) on matched crowds, with a 95% paired-t interval. */
export function paired(before: number[], after: number[]): Paired {
  const d = after.map((v, i) => v - before[i]!), n = d.length, mean = d.reduce((a, b) => a + b, 0) / n;
  const sd = n > 1 ? Math.sqrt(d.reduce((a, v) => a + (v - mean) ** 2, 0) / (n - 1)) : 0, half = n > 1 ? ((T95[n - 1] ?? 1.96) * sd) / Math.sqrt(n) : Infinity;
  return { mean, lo: mean - half, hi: mean + half, better: d.filter((v) => v < 0).length, n };
}

export type Runner = (plan: Plan, seed: number) => Promise<Outcome>;
export interface Tested { fix: Fix; risk: number; peak: number; clear95: number | null; seeds: number }
export interface Study {
  tested: Tested[]; baseRisk: number; best: Fix | null; runs: number;
  confirm: { risk: Paired; before: Outcome[]; after: Outcome[]; seeds: number[] } | null;
}
export const PICK = [11, 12, 13, 14], FRESH = [101, 102, 103, 104, 105, 106, 107, 108];
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

/**
 * 1. Screen every candidate on one crowd.  2. Re-test the best six on four crowds and pick a winner.
 * 3. Judge that winner on eight crowds it has never seen, because the best of many always looks
 *    better than it is on the crowds that picked it.
 * A change that stops people getting out is thrown away, however calm it looks.
 */
export async function study(plan: Plan, run: Runner, tell: (done: number, total: number, stage: string, tested: Tested[]) => void, stop: () => boolean): Promise<Study | null> {
  const first = await run(plan, PICK[0]!);
  const fixes = candidates(plan, first), finalists = Math.min(6, fixes.length);
  const total = 1 + fixes.length + finalists * 3 + 3 + FRESH.length * 2;
  let done = 1;
  const tested: Tested[] = [];
  const traps = (r: Outcome) => first.clear95 !== null && r.clear95 === null;
  const go = async (p: Plan, seed: number, stage: string) => { const r = await run(p, seed); done++; if (!stop()) tell(done, total, stage, tested); return r; };
  tell(done, total, `Trying ${fixes.length} changes`, tested);
  await Promise.all(fixes.map(async (fix) => {
    try { const r = await go(fix.plan, PICK[0]!, `Trying ${fixes.length} changes`); if (!traps(r)) tested.push({ fix, risk: r.risk, peak: r.peak, clear95: r.clear95, seeds: 1 }); } catch { done++; /* a change that makes the plan unusable is simply not a candidate */ }
  }));
  if (stop()) return null;
  // Lower risk first; ties go to the lower peak density.
  const order = (a: Tested, b: Tested) => a.risk - b.risk || a.peak - b.peak;
  tested.sort(order);
  let top = tested.slice(0, finalists); const rest = PICK.slice(1);
  const baseline = Promise.all(rest.map((s) => go(plan, s, "Re-testing the best")));
  const trapped = new Set<Tested>();
  await Promise.all(top.map(async (t) => {
    const r = await Promise.all(rest.map((s) => go(t.fix.plan, s, "Re-testing the best")));
    if (r.some(traps)) trapped.add(t);
    t.risk = mean([t.risk, ...r.map((q) => q.risk)]); t.peak = mean([t.peak, ...r.map((q) => q.peak)]); t.seeds = PICK.length;
  }));
  const baseRisk = mean([first.risk, ...(await baseline).map((b) => b.risk)]);
  if (stop()) return null;
  for (const t of trapped) tested.splice(tested.indexOf(t), 1);
  top = top.filter((t) => !trapped.has(t)).sort(order);
  tested.sort((a, b) => b.seeds - a.seeds || order(a, b));
  const best = top[0]?.fix ?? null;
  if (!best || baseRisk === 0) return { tested, baseRisk, best: null, confirm: null, runs: done };
  const [before, after] = await Promise.all([Promise.all(FRESH.map((s) => go(plan, s, "Checking on new crowds"))), Promise.all(FRESH.map((s) => go(best.plan, s, "Checking on new crowds")))]);
  if (stop()) return null;
  return { tested, baseRisk, best, runs: done, confirm: { risk: paired(before.map((b) => b.risk), after.map((a) => a.risk)), before, after, seeds: FRESH } };
}
