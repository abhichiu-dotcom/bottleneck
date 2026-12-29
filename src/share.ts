import type { Goal, Plan, Pt, Seg, Zone } from "./sim/types.ts";

export const MAX_PEOPLE = 2000;
const num = (v: unknown, lo: number, hi: number): number => { if (typeof v !== "number" || !Number.isFinite(v)) throw new Error("bad number"); return Math.max(lo, Math.min(hi, v)); };
const text = (v: unknown) => (typeof v === "string" ? v.slice(0, 40) : "");

/** Links come from other people, so rebuild the plan field by field instead of trusting its shape. */
export function parsePlan(raw: unknown): Plan {
  const p = raw as Partial<Plan>;
  const w = num(p.w, 6, 80), h = num(p.h, 6, 60);
  const pt = (q: Pt): Pt => ({ x: num(q.x, 0, w), y: num(q.y, 0, h) }), seg = (q: Seg): Seg => ({ a: pt(q.a), b: pt(q.b) });
  const list = <T,>(v: unknown, max: number): T[] => (Array.isArray(v) ? v.slice(0, max) : []);
  const goals = list<Goal>(p.goals, 20).map((g, i): Goal => ({ id: text(g.id) || `g${i}`, name: text(g.name) || "Exit", kind: g.kind === "stage" ? "stage" : "exit", ...seg(g) }));
  let left = MAX_PEOPLE;
  const zones = list<Zone>(p.zones, 20).map((z, i): Zone => {
    const x = num(z.x, 0, w - 1), y = num(z.y, 0, h - 1), count = Math.min(left, Math.round(num(z.count, 0, MAX_PEOPLE)));
    left -= count;
    return { id: text(z.id) || `z${i}`, name: text(z.name) || "Crowd", x, y, w: num(z.w, 1, w - x), h: num(z.h, 1, h - y), count, over: Math.round(num(z.over, 0, 300)), goal: goals.some((g) => g.id === z.goal) ? z.goal : "nearest" };
  });
  return { name: text(p.name) || "Shared plan", w, h, urgency: num(p.urgency, 0, 1), duration: Math.round(num(p.duration, 20, 300)), walls: list<Seg>(p.walls, 200).map(seg), goals, zones };
}
export function encode(plan: Plan): string {
  const bytes = new TextEncoder().encode(JSON.stringify(plan, (_, v) => (typeof v === "number" ? Math.round(v * 100) / 100 : v)));
  return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join("")).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
export function decode(s: string): Plan | null {
  try { return parsePlan(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0))))); } catch { return null; }
}
