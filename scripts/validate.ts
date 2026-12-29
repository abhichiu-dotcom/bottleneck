/** Compares the model with published measurements. Run: npm run validate */
import { K, Sim } from "../src/sim/engine.ts";
import type { Plan, Seg } from "../src/sim/types.ts";

const seg = (x1: number, y1: number, x2: number, y2: number): Seg => ({ a: { x: x1, y: y1 }, b: { x: x2, y: y2 } });

/** A holding area narrowing into a 2.8 m long passage, like the laboratory experiments. */
function lab(width: number, count: number, urgency = 0): Plan {
  const w = 24, h = 10, y0 = (h - width) / 2, y1 = (h + width) / 2;
  return { name: "lab", w, h, urgency, duration: 240, zones: [{ id: "z", name: "Crowd", x: 13 - Math.min(12, count / (3.3 * 8)) , y: 1, w: Math.min(12, count / (3.3 * 8)), h: 8, count, over: 0, goal: "nearest" }],
    walls: [seg(14, 0, 14, y0), seg(14, y1, 14, h), seg(14, y0, 16.8, y0), seg(14, y1, 16.8, y1)], goals: [{ id: "e", kind: "exit", name: "Exit", ...seg(16.8, y0, 16.8, y1) }] };
}
function flow(width: number, count: number, seeds: number[], urgency = 0) {
  const J: number[] = [], rho: number[] = [];
  for (const s of seeds) {
    const sim = new Sim(lab(width, count, urgency), s);
    let sum = 0, k = 0;
    while (!sim.finished) {
      sim.step();
      const got = sim.departures.length;
      if (Math.round(sim.t * 100) % 20 === 0 && got > count * 0.25 && got < count * 0.65) { // queue density 1 m upstream
        const c = sim.density, j = Math.floor(5 / 0.5), i = Math.floor(12.6 / 0.5);
        sum += (c[j * sim.dnx + i]! + c[(j - 1) * sim.dnx + i]!) / 2; k++;
      }
    }
    const d = sim.departures, a = Math.floor(count * 0.2), b = Math.floor(count * 0.7);
    J.push((b - a) / (d[b]! - d[a]!)); rho.push(sum / Math.max(1, k));
  }
  const mean = (v: number[]) => v.reduce((p, q) => p + q, 0) / v.length;
  return { J: mean(J), rho: mean(rho) };
}
/** Average speed in a ring-like corridor: people re-enter by starting spread along a long corridor. */
function speedAt(density: number, seed: number) {
  const L = 60, W = 4, n = Math.round(density * 30 * W);
  const sim = new Sim({ name: "corridor", w: L, h: W, urgency: 0, duration: 60, walls: [], zones: [{ id: "z", name: "z", x: 1, y: 0.1, w: 30, h: W - 0.2, count: n, over: 0, goal: "nearest" }], goals: [{ id: "e", kind: "exit", name: "e", ...seg(L, 0, L, W) }] }, seed);
  // Watch the middle of the block, before the front's extra space reaches it.
  let v = 0, r = 0, k = 0;
  while (sim.t < 6) {
    sim.step();
    if (sim.t > 2.5 && Math.round(sim.t * 100) % 20 === 0) for (let i = 0; i < sim.n; i++) if (sim.x[i]! > 8 && sim.x[i]! < 16) { v += sim.vx[i]!; r += sim.rho[i]!; k++; }
  }
  return { rho: r / k, v: v / k };
}
const weidmann = (rho: number) => K.v0 * (1 - Math.exp(-1.913 * (1 / rho - 1 / 5.4)));
const f = (v: number, d = 2) => v.toFixed(d).padStart(6);

export { flow, speedAt, weidmann };
if (process.argv[1]?.endsWith("validate.ts")) await report();
async function report() {
console.log("Door flow (people/s). Measured: 1.9 per metre of width (arXiv:0911.4350)");
const out: { doors: object[]; speeds: object[] } = { doors: [], speeds: [] };
for (const b of [0.9, 1.2, 1.6, 2.0, 2.5]) {
  const r = flow(b, 180, [1, 2, 3]);
  const lab: Record<string, number> = { 0.9: 5.46, 1.6: 4.79, 2.5: 3.52 };
  console.log(`  ${b.toFixed(1)} m  model ${f(r.J)}  measured ${f(1.9 * b)}  (${((r.J / (1.9 * b) - 1) * 100).toFixed(0)}%)   queue density ${f(r.rho)}${lab[b] ? `  measured ${lab[b]}` : ""}`);
  out.doors.push({ width: b, model: +r.J.toFixed(2), measured: +(1.9 * b).toFixed(2), queue: +r.rho.toFixed(2), queueMeasured: lab[b] ?? null });
}
console.log("Walking speed (m/s) against density. Reference: Weidmann (1993)");
for (const d of [0.5, 1, 1.5, 2, 2.5, 3, 4]) {
  const r = [1, 2, 3].map((s) => speedAt(d, s)), rho = r.reduce((a, q) => a + q.rho, 0) / 3, v = r.reduce((a, q) => a + q.v, 0) / 3;
  console.log(`  ${f(rho)} /m2  model ${f(v)}  reference ${f(weidmann(rho))}`);
  out.speeds.push({ density: +rho.toFixed(2), model: +v.toFixed(2), reference: +weidmann(rho).toFixed(2) });
}
console.log("Urgency at a 1.2 m door:", [0, 0.5, 1].map((u) => { const r = flow(1.2, 180, [1, 2], u); return `${u}: ${r.J.toFixed(2)}/s at ${r.rho.toFixed(1)}/m2`; }).join("   "));
if (process.argv[2] === "--write") (await import("node:fs")).writeFileSync(new URL("../src/sim/validation.json", import.meta.url), JSON.stringify(out, null, 1));
}
