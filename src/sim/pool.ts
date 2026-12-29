import type { Ask, Tell } from "./worker.ts";
import type { Outcome, Plan } from "./types.ts";

const spawn = () => new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });

/** Runs many simulations at once, one per spare processor core. */
export class Pool {
  readonly size = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1));
  private workers: Worker[] = []; private idle: Worker[] = [];
  private queue: { plan: Plan; seed: number; ok: (o: Outcome) => void; no: (e: Error) => void }[] = [];
  private busy = new Map<Worker, { ok: (o: Outcome) => void; no: (e: Error) => void }>();
  constructor() {
    for (let i = 0; i < this.size; i++) {
      const w = spawn();
      w.onmessage = (e: MessageEvent<Tell>) => { const job = this.busy.get(w); this.busy.delete(w); this.idle.push(w); if (e.data.kind === "done") job?.ok(e.data.outcome); else if (e.data.kind === "error") job?.no(new Error(e.data.message)); this.next(); };
      w.onerror = () => { const job = this.busy.get(w); this.busy.delete(w); job?.no(new Error("A simulation worker stopped.")); };
      this.workers.push(w); this.idle.push(w);
    }
  }
  run = (plan: Plan, seed: number) => new Promise<Outcome>((ok, no) => { this.queue.push({ plan, seed, ok, no }); this.next(); });
  private next() { while (this.idle.length && this.queue.length) { const w = this.idle.pop()!, { ok, no, plan, seed } = this.queue.shift()!; this.busy.set(w, { ok, no }); w.postMessage({ id: 0, kind: "score", plan, seed } satisfies Ask); } }
  close() { this.workers.forEach((w) => w.terminate()); this.queue = []; }
}

export interface Recording { n: number; frames: number; pos: Float32Array[]; rho: Uint8Array[]; chunk: number; done: boolean; outcome?: Outcome; worst?: Float32Array; dnx?: number; dny?: number; departures?: Float32Array }
/** Simulate once, streaming frames as they are ready. Returns a function that cancels it. */
export function record(plan: Plan, seed: number, on: (r: Recording) => void, fail: (message: string) => void): () => void {
  const w = spawn(), r: Recording = { n: 0, frames: 0, pos: [], rho: [], chunk: 25, done: false };
  w.onmessage = (e: MessageEvent<Tell>) => {
    const m = e.data;
    if (m.kind === "error") { fail(m.message); w.terminate(); return; }
    if (m.kind === "frames") { r.n = m.n; r.pos.push(m.pos); r.rho.push(m.rho); r.frames += m.rho.length / m.n; } else { Object.assign(r, { done: true, outcome: m.outcome, worst: m.worst, dnx: m.dnx, dny: m.dny, departures: m.departures }); w.terminate(); }
    on(r);
  };
  w.onerror = () => fail("The simulation couldn't start in this browser.");
  w.postMessage({ id: 1, kind: "record", plan, seed } satisfies Ask);
  return () => w.terminate();
}
