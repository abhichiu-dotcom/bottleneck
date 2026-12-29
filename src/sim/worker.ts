import { PlanError, Sim, simulate } from "./engine.ts";
import type { Outcome, Plan } from "./types.ts";

/** Positions are recorded five times a second and played back smoothly by the page. */
export const FPS = 5;
export type Ask = { id: number; kind: "record"; plan: Plan; seed: number } | { id: number; kind: "score"; plan: Plan; seed: number };
export type Tell =
  | { id: number; kind: "frames"; n: number; from: number; pos: Float32Array; rho: Uint8Array }
  | { id: number; kind: "done"; outcome: Outcome; worst?: Float32Array; dnx?: number; dny?: number; departures?: Float32Array }
  | { id: number; kind: "error"; message: string };

const send = (m: Tell, move: Transferable[] = []) => (self as unknown as Worker).postMessage(m, move);

self.onmessage = (e: MessageEvent<Ask>) => {
  const { id, plan, seed, kind } = e.data;
  try {
    if (kind === "score") return send({ id, kind: "done", outcome: simulate(plan, seed) });
    const sim = new Sim(plan, seed), CHUNK = 25;
    let pos = new Float32Array(CHUNK * sim.n * 2), rho = new Uint8Array(CHUNK * sim.n), k = 0, from = 0;
    const flush = () => { if (!k) return; const p = pos.slice(0, k * sim.n * 2), r = rho.slice(0, k * sim.n); send({ id, kind: "frames", n: sim.n, from, pos: p, rho: r }, [p.buffer, r.buffer]); from += k; k = 0; };
    const snap = () => {
      for (let i = 0; i < sim.n; i++) {
        const here = sim.state[i] === 1, o = (k * sim.n + i) * 2;
        pos[o] = here ? sim.x[i]! : NaN; pos[o + 1] = here ? sim.y[i]! : NaN;
        rho[k * sim.n + i] = here ? Math.min(255, Math.round(sim.rho[i]! * 20)) : 0;
      }
      if (++k === CHUNK) flush();
    };
    snap();
    for (let step = 1; !sim.finished; step++) { sim.step(); if (step % (100 / FPS) === 0) snap(); }
    flush();
    send({ id, kind: "done", outcome: sim.outcome(), worst: sim.worst, dnx: sim.dnx, dny: sim.dny, departures: Float32Array.from(sim.departures) });
  } catch (err) {
    send({ id, kind: "error", message: err instanceof PlanError ? err.message : "The simulation stopped unexpectedly. Check for overlapping walls or areas." });
  }
};
