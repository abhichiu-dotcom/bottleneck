import { describe, expect, it } from "vitest";
import { flow } from "../scripts/validate.ts";
import { K, Sim, simulate } from "../src/sim/engine.ts";
import { CELL, makeGrid, travelTime } from "../src/sim/field.ts";
import { candidates, paired, study } from "../src/sim/fixes.ts";
import { cutDoors, solids } from "../src/sim/geometry.ts";
import { SCENARIOS, blank } from "../src/sim/scenarios.ts";
import type { Goal, Outcome, Plan } from "../src/sim/types.ts";

const exit = (x1: number, y1: number, x2: number, y2: number, id = "e"): Goal => ({ id, kind: "exit", name: id, a: { x: x1, y: y1 }, b: { x: x2, y: y2 } });
const room = (over: Partial<Plan> = {}): Plan => ({ ...blank(), w: 12, h: 10, goals: [exit(12, 4, 12, 6)], zones: [{ id: "z", name: "Room", x: 1, y: 1, w: 7, h: 8, count: 60, over: 0, goal: "nearest" }], ...over });

describe("geometry", () => {
  it("cuts a door out of a wall and leaves the rest standing", () => {
    const parts = cutDoors([{ a: { x: 0, y: 0 }, b: { x: 10, y: 0 } }], [exit(4, 0, 6, 0)]);
    expect(parts.map((p) => [p.a.x, p.b.x])).toEqual([[0, 4], [6, 10]]);
  });
  it("walks a straight line at one second per metre, in any direction", () => {
    const g = makeGrid(40, 40, []), T = travelTime(g, [exit(20, 20, 20.1, 20)]), at = (x: number, y: number) => T[Math.floor(y / CELL) * g.nx + Math.floor(x / CELL)]!;
    expect(at(35, 20)).toBeCloseTo(15, 0);
    expect(at(30.6, 30.6)).toBeCloseTo(15, 0); // a grid shortest path would be about 8% out here or worse
  });
});

describe("engine", () => {
  it("empties a room through a door on the outer edge", () => {
    const o = simulate(room(), 1);
    expect(o.left).toBe(60);
    expect(o.perGoal.e).toBe(60);
    expect(o.clear95).toBeGreaterThan(5);
  });
  it("gives identical results for the same seed and different ones for another", () => {
    expect(simulate(room(), 3)).toEqual(simulate(room(), 3));
    expect(simulate(room(), 3).clear95).not.toBe(simulate(room(), 4).clear95);
  });
  it("uses the same people for the same seed whatever the layout, so comparisons are fair", () => {
    const a = new Sim(room(), 5), b = new Sim(room({ goals: [exit(12, 2, 12, 8)] }), 5);
    expect(Array.from(a.v0)).toEqual(Array.from(b.v0));
    expect(Array.from(a.x)).toEqual(Array.from(b.x));
  });
  it("never lets anyone walk through a wall", () => {
    const p = room({ walls: [{ a: { x: 9, y: 0 }, b: { x: 9, y: 4 } }, { a: { x: 9, y: 6 }, b: { x: 9, y: 10 } }], urgency: 1 });
    p.zones[0]!.count = 180;
    const s = new Sim(p, 2);
    let before = Float64Array.from(s.x);
    while (!s.finished) {
      s.step();
      for (let i = 0; i < s.n; i++) if (s.state[i] === 1 && before[i]! < 9 !== s.x[i]! < 9) expect(Math.abs(s.y[i]! - 5)).toBeLessThan(1.05);
      before = Float64Array.from(s.x);
    }
  });
  it("measures the density of a standing crowd correctly, also beside a wall", () => {
    const p = room({ w: 20, h: 20, goals: [exit(20, 9, 20, 11)], zones: [{ id: "z", name: "z", x: 0, y: 0, w: 10, h: 20, count: 600, over: 0, goal: "nearest" }] }), s = new Sim(p, 1);
    expect(s.density[20 * s.dnx + 8]!).toBeCloseTo(3, 0);
    expect(s.density[20 * s.dnx + 0]!).toBeGreaterThan(2);
  });
  it("walks at the chosen speed when nobody is in the way", () => {
    const p = room({ w: 40, h: 6, goals: [exit(40, 1, 40, 5)], zones: [{ id: "z", name: "z", x: 1, y: 2, w: 1.5, h: 2, count: 1, over: 0, goal: "nearest" }] }), s = new Sim(p, 9);
    for (let i = 0; i < 1000; i++) s.step();
    expect(s.vx[0]).toBeCloseTo(s.v0[0]!, 1);
  });
  it("explains plans that can't run", () => {
    expect(() => new Sim(blank(), 1)).toThrow(/exit or a stage/);
    expect(() => new Sim(room({ zones: [] }), 1)).toThrow(/crowd area/);
    const full = room(); full.zones[0]!.count = 2000;
    expect(() => new Sim(full, 1)).toThrow(/can't hold/);
    const boxed = room({ walls: [{ a: { x: 9, y: 0 }, b: { x: 9, y: 10 } }] });
    expect(() => new Sim(boxed, 1)).toThrow(/open floor/);
  });
  it("lets everyone out of the church, subway and school, and clears the church's front doors both ways", () => {
    for (const key of ["church", "subway", "school"]) { const p = SCENARIOS.find((s) => s.key === key)!.plan, o = simulate(p, 1); expect(o.left, key).toBe(o.total); }
    expect(simulate(SCENARIOS.find((s) => s.key === "church")!.plan, 1).perGoal).toEqual({ street: 380, hall: 260 });
  }, 60_000);
  it("runs every built-in scenario", () => { for (const s of SCENARIOS) { const sim = new Sim(s.plan, 1); for (let i = 0; i < 300; i++) sim.step(); expect(sim.x.every(Number.isFinite)).toBe(true); } });
});

describe("against measurements", () => {
  it("passes people through a doorway at close to the laboratory rate", () => {
    for (const b of [1.6, 2.5]) { const { J } = flow(b, 150, [1]); expect(J / (1.9 * b)).toBeGreaterThan(0.75); expect(J / (1.9 * b)).toBeLessThan(1.25); }
  }, 60_000);
  it("keeps the published contact constants", () => { expect(K.body * K.mass).toBeCloseTo(1.2e5); expect(K.friction * K.mass).toBeCloseTo(2.4e5); });
});

describe("finding a fix", () => {
  const fake = (risk: number): Outcome => ({ risk, peak: risk, peakAt: { x: 11, y: 5 }, peakTime: 1, clear95: 10, left: 1, total: 1, exiting: 1, load99: 0, perGoal: {} });
  it("computes a paired t interval", () => {
    const p = paired([10, 12, 14, 16], [8, 9, 13, 12]); // changes -2 -3 -1 -4: mean -2.5, sd 1.291
    expect(p.mean).toBeCloseTo(-2.5); expect(p.hi).toBeCloseTo(-2.5 + 3.182 * 1.29099 / 2, 3); expect(p.better).toBe(4);
  });
  it("only proposes plans that differ from the original by one change and can be drawn", () => {
    for (const s of SCENARIOS) for (const c of candidates(s.plan, fake(1))) { expect(JSON.stringify(c.plan)).not.toBe(JSON.stringify(s.plan)); expect(solids(c.plan).every((q) => [q.a.x, q.a.y, q.b.x, q.b.y].every(Number.isFinite))).toBe(true); }
  });
  it("never opens a wall beside a stage", () => { const c = SCENARIOS.find((s) => s.key === "concert")!; expect(candidates(c.plan, { ...fake(1), peakAt: { x: 22, y: 5 } }).some((f) => f.label.startsWith("Open"))).toBe(false); });
  it("names what people are pressing towards", () => { const c = SCENARIOS.find((s) => s.key === "store")!, l = candidates(c.plan, fake(1)).map((f) => f.label + f.why).join(); expect(l).toContain("from TV deals"); expect(l).not.toContain("the stage"); });
  it("checks the winner on crowds that did not choose it", async () => {
    const seen: number[] = [];
    const r = await study(room(), async (p, seed) => { if (JSON.stringify(p) !== JSON.stringify(room())) seen.push(seed); return fake(p.goals.length > 1 ? 5 : 9); }, () => {}, () => false);
    expect(r!.best!.label).toMatch(/exit/);
    expect(r!.confirm!.seeds.every((s) => s > 100)).toBe(true);
    expect(seen.filter((s) => s > 100)).toHaveLength(8);
    expect(r!.confirm!.risk.mean).toBe(-4);
  });
  it("exposes a lucky winner: with pure noise, the fresh crowds show no real gain", async () => {
    let k = 1; const noise = () => { k = (k * 16807) % 2147483647; return 100 + 40 * (k / 2147483647 - 0.5); };
    const r = await study(room(), async () => fake(noise()), () => {}, () => false);
    expect(r!.confirm!.risk.hi).toBeGreaterThan(0);
  });
  it("never picks a change that keeps people from getting out", async () => {
    const r = await study(room(), async (p) => (p.goals.length > 1 ? { ...fake(0), clear95: null } : fake(p.walls.length ? 5 : 9)), () => {}, () => false);
    expect(r!.best!.label).not.toMatch(/exit/); expect(r!.tested.some((t) => t.fix.label.includes("2 m exit"))).toBe(false);
  });
  it("says so when there is nothing to fix", async () => { expect((await study(room(), async () => fake(0), () => {}, () => false))!.best).toBeNull(); });
});
