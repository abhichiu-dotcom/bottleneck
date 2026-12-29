import { CELL, directions, makeGrid, travelTime, type Grid } from "./field.ts";
import { solids } from "./geometry.ts";
import type { Outcome, Plan, Seg } from "./types.ts";

/** Densities in people per square metre. Around 6, published guidance says movement stops being voluntary. */
export const CROWDED = 4, RISK = 6;

/**
 * Model constants. The contact model follows Helbing, Farkas & Vicsek (Nature, 2000); values marked
 * "fitted" were tuned here to published door-flow and walking-speed measurements (npm run validate).
 */
export const K = {
  dt: 0.01,
  mass: 80,
  tau: 0.5,             // s, time to reach the wanted velocity
  social: 2000 / 80,    // A / m, m/s^2
  range: 0.08,          // B, m
  body: 1.2e5 / 80,     // k / m, 1/s^2
  friction: 2.4e5 / 80, // kappa / m, 1/(m s)
  rMin: 0.17, rMax: 0.21, // m, circle with roughly the area of a standing adult seen from above
  v0: 1.34, v0sd: 0.26, // m/s, Weidmann's free walking speed
  headway: 0.32,        // s, calm following time; fitted
  grip: 0.5,            // cap on friction as a share of contact force; fitted
  stride: 2.3, stridePush: 0.6, // people/(m s) that can step through dense space, calm and extra when urgent; fitted
  aside: 2.2,           // m/s^2, side-step to the right when someone is coming the other way
  sway: 0.7,            // how wide a path each person needs ahead; fitted
};

const DENS = 0.5; // density grid spacing, m

export function rng(seed: number) {
  let a = (seed * 2654435761) >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export class PlanError extends Error {}

export class Sim {
  readonly n: number; readonly plan: Plan; readonly walls: Seg[]; readonly grid: Grid;
  readonly x: Float64Array; readonly y: Float64Array; readonly vx: Float64Array; readonly vy: Float64Array;
  readonly r: Float32Array; readonly v0: Float32Array;
  /** 0 waiting to appear, 1 present, 2 left */
  readonly state: Uint8Array;
  /** Local density and running maximum contact load per person. */
  readonly rho: Float32Array; readonly load: Float32Array; readonly maxLoad: Float32Array;
  t = 0;
  risk = 0;

  private goalOf: Int16Array; private dirs: Float32Array[] = []; private times: Float32Array[] = []; private stage: Uint8Array;
  private zoneOf: Int16Array; private due: Float32Array; private rand: () => number;
  private ax: Float64Array; private ay: Float64Array; private room: Float32Array;
  private gx: number; private gy: number; private head: Int32Array; private next: Int32Array;
  private wallFlat: Float64Array; private wallFrom: Int32Array; private wallAt: Int32Array; private exits: { a: number; seg: Seg; id: string }[];
  readonly dnx: number; readonly dny: number; readonly density: Float32Array; readonly worst: Float32Array;
  private open: Float32Array; private held: Float32Array; private tmp: Float32Array;
  private leftAt: number[] = []; private perGoal: Record<string, number> = {};
  private peak = 0; private peakCell = 0; private peakTime = 0;
  private exiting = 0;

  constructor(plan: Plan, seed: number) {
    this.plan = plan;
    this.rand = rng(seed);
    this.walls = solids(plan);
    this.grid = makeGrid(plan.w, plan.h, this.walls);
    const exits = plan.goals.filter((g) => g.kind === "exit");
    if (!plan.goals.length) throw new PlanError("Add an exit or a stage, so people have somewhere to go.");
    if (!plan.zones.some((z) => z.count > 0)) throw new PlanError("Add a crowd area with at least one person.");

    const n = (this.n = plan.zones.reduce((a, z) => a + Math.round(z.count), 0));
    const f64 = () => new Float64Array(n), f32 = () => new Float32Array(n);
    this.x = f64(); this.y = f64(); this.vx = f64(); this.vy = f64(); this.ax = f64(); this.ay = f64();
    this.r = f32(); this.v0 = f32(); this.rho = f32(); this.load = f32(); this.maxLoad = f32(); this.due = f32(); this.room = f32();
    this.state = new Uint8Array(n); this.goalOf = new Int16Array(n); this.zoneOf = new Int16Array(n);

    // One walking-time field per distinct destination.
    const fields = new Map<string, number>();
    const stage: number[] = [];
    const fieldFor = (goal: string) => {
      const chosen = plan.goals.filter((g) => g.id === goal);
      const set = chosen.length ? chosen : exits.length ? exits : plan.goals;
      const key = set.map((g) => g.id).join();
      if (!fields.has(key)) {
        const T = travelTime(this.grid, set);
        fields.set(key, this.dirs.length);
        this.times.push(T); this.dirs.push(directions(this.grid, T)); stage.push(set.every((g) => g.kind === "stage") ? 1 : 0);
      }
      return fields.get(key)!;
    };
    let i = 0;
    plan.zones.forEach((z, zi) => {
      const f = fieldFor(z.goal), c = Math.round(z.count);
      if (z.over === 0 && c / (z.w * z.h) > 5.5) throw new PlanError(`${z.name} can't hold ${c} people at the start. Make it bigger or spread their arrival over time.`);
      for (let q = 0; q < c; q++, i++) {
        this.goalOf[i] = f; this.zoneOf[i] = zi;
        this.r[i] = K.rMin + (K.rMax - K.rMin) * this.rand();
        const g = Math.sqrt(-2 * Math.log(1 - this.rand())) * Math.cos(2 * Math.PI * this.rand());
        this.v0[i] = Math.max(0.6, Math.min(2.1, K.v0 + K.v0sd * g)) * (1 + 0.4 * plan.urgency);
        this.due[i] = z.over > 0 ? (z.over * (q + this.rand())) / c : 0;
        if (!stage[f]) this.exiting++;
      }
    });
    this.stage = Uint8Array.from(stage);
    this.exits = exits.map((g, a) => ({ a, seg: g, id: g.id }));
    for (const g of exits) this.perGoal[g.id] = 0;

    this.gx = Math.ceil(plan.w) + 1; this.gy = Math.ceil(plan.h) + 1;
    this.head = new Int32Array(this.gx * this.gy); this.next = new Int32Array(n);
    // Walls that can touch each 1 m cell, so nobody checks every wall.
    const lists = Array.from({ length: this.gx * this.gy }, (_, k) => {
      const cx = (k % this.gx) + 0.5, cy = Math.floor(k / this.gx) + 0.5;
      const near: number[] = [];
      this.walls.forEach((s, w) => {
        const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((cx - s.a.x) * dx + (cy - s.a.y) * dy) / l2));
        if (Math.hypot(cx - s.a.x - t * dx, cy - s.a.y - t * dy) < 1.4) near.push(w);
      });
      return near;
    });
    this.wallFrom = new Int32Array(lists.length + 1);
    lists.forEach((l, k) => { this.wallFrom[k + 1] = this.wallFrom[k]! + l.length; });
    this.wallAt = Int32Array.from(lists.flat());
    this.wallFlat = Float64Array.from(this.walls.flatMap((s) => [s.a.x, s.a.y, s.b.x - s.a.x, s.b.y - s.a.y]));

    this.dnx = Math.ceil(plan.w / DENS); this.dny = Math.ceil(plan.h / DENS);
    const m = this.dnx * this.dny;
    this.density = new Float32Array(m); this.worst = new Float32Array(m); this.held = new Float32Array(m); this.tmp = new Float32Array(m);
    // Share of each smoothing window that people can stand in, so density is right beside walls.
    const open = new Float32Array(m);
    for (let j = 0; j < this.dny; j++) for (let ii = 0; ii < this.dnx; ii++) {
      const c = Math.min(this.grid.ny - 1, Math.floor(((j + 0.5) * DENS) / CELL)) * this.grid.nx + Math.min(this.grid.nx - 1, Math.floor(((ii + 0.5) * DENS) / CELL));
      open[j * this.dnx + ii] = this.times.some((T) => [0, 1, -1, this.grid.nx, -this.grid.nx].some((o) => Number.isFinite(T[c + o] ?? Infinity))) ? 1 : 0;
    }
    this.open = open.slice();
    this.smooth(this.open);

    this.place();
    this.bin();
    this.measure();
  }

  private place() {
    // Everyone present at the start stands on a jittered hexagonal grid inside their area.
    this.plan.zones.forEach((z, zi) => {
      if (z.over > 0) return;
      const ids: number[] = [];
      for (let i = 0; i < this.n; i++) if (this.zoneOf[i] === zi) ids.push(i);
      let gap = Math.sqrt((z.w * z.h) / Math.max(1, ids.length)) * 1.07;
      let spots: { x: number; y: number }[] = [];
      for (let tries = 0; tries < 40; tries++, gap *= 0.96) {
        spots = [];
        const rowH = gap * 0.866;
        for (let y = z.y + 0.25, row = 0; y <= z.y + z.h - 0.25; y += rowH, row++) for (let x = z.x + 0.25 + (row % 2 ? gap / 2 : 0); x <= z.x + z.w - 0.25; x += gap) if (this.free(x, y, zi)) spots.push({ x, y });
        if (spots.length >= ids.length) break;
      }
      if (spots.length < ids.length) throw new PlanError(`${z.name} doesn't have enough open floor that can reach its destination.`);
      for (let q = spots.length - 1; q > 0; q--) { const w = Math.floor(this.rand() * (q + 1)); [spots[q], spots[w]] = [spots[w]!, spots[q]!]; }
      const jig = Math.max(0, Math.min(0.12, gap - 0.42));
      ids.forEach((i, q) => { this.x[i] = spots[q]!.x + (this.rand() - 0.5) * jig; this.y[i] = spots[q]!.y + (this.rand() - 0.5) * jig; this.state[i] = 1; });
    });
  }
  private free(x: number, y: number, zone: number) {
    if (x < 0.2 || y < 0.2 || x > this.plan.w - 0.2 || y > this.plan.h - 0.2) return false;
    const k = Math.floor(y / CELL) * this.grid.nx + Math.floor(x / CELL);
    const i = this.zoneOf.indexOf(zone);
    return i >= 0 && this.grid.speed[k]! > 0 && Number.isFinite(this.times[this.goalOf[i]!]![k]!);
  }

  /** Bring in people whose time has come, if there is room for them. */
  private arrive() {
    for (let i = 0; i < this.n; i++) {
      if (this.state[i] !== 0 || this.due[i]! > this.t) continue;
      const z = this.plan.zones[this.zoneOf[i]!]!;
      for (let tries = 0; tries < 6; tries++) {
        const x = z.x + this.rand() * z.w, y = z.y + this.rand() * z.h;
        if (!this.free(x, y, this.zoneOf[i]!) || this.crowdedAt(x, y)) continue;
        this.x[i] = x; this.y[i] = y; this.state[i] = 1;
        const k = Math.floor(y / CELL) * this.grid.nx + Math.floor(x / CELL), d = this.dirs[this.goalOf[i]!]!;
        this.vx[i] = d[2 * k]! * 0.8; this.vy[i] = d[2 * k + 1]! * 0.8;
        break;
      }
    }
  }
  private crowdedAt(x: number, y: number) {
    const ci = Math.floor(x), cj = Math.floor(y);
    for (let j = Math.max(0, cj - 1); j <= Math.min(this.gy - 1, cj + 1); j++) for (let i = Math.max(0, ci - 1); i <= Math.min(this.gx - 1, ci + 1); i++)
      for (let q = this.head[j * this.gx + i]!; q >= 0; q = this.next[q]!) if (Math.hypot(this.x[q]! - x, this.y[q]! - y) < 0.5) return true;
    return false;
  }

  private bin() {
    this.head.fill(-1);
    for (let i = 0; i < this.n; i++) if (this.state[i] === 1) {
      const c = Math.min(this.gy - 1, Math.max(0, Math.floor(this.y[i]!))) * this.gx + Math.min(this.gx - 1, Math.max(0, Math.floor(this.x[i]!)));
      this.next[i] = this.head[c]!; this.head[c] = i;
    }
  }

  step() {
    const { x, y, vx, vy, ax, ay, r, room, load, state, n, gx, gy, head, next, tmpx: ex0, tmpy: ey0, wallFlat, wallFrom, wallAt } = this;
    const { tau, range, body, friction, grip, sway } = K, soft = K.social * 0.12;
    const dt = K.dt, urgency = this.plan.urgency, headway = K.headway * (1 - 0.85 * urgency), CUT = 0.45, stride = K.stride + K.stridePush * urgency;
    if (Math.round(this.t / dt) % 10 === 0) this.arrive();
    this.bin();

    for (let i = 0; i < n; i++) if (state[i] === 1) {
      const nxg = this.grid.nx, nyg = this.grid.ny, d = this.dirs[this.goalOf[i]!]!;
      // Bilinear direction lookup keeps turns smooth.
      const fx = x[i]! / CELL - 0.5, fy = y[i]! / CELL - 0.5, i0 = Math.floor(fx), j0 = Math.floor(fy);
      let ex = 0, ey = 0;
      for (let q = 0; q < 4; q++) {
        const ii = i0 + (q & 1), jj = j0 + (q >> 1);
        if (ii < 0 || jj < 0 || ii >= nxg || jj >= nyg) continue;
        const w = (q & 1 ? fx - i0 : 1 - fx + i0) * (q >> 1 ? fy - j0 : 1 - fy + j0), k = jj * nxg + ii;
        ex += w * d[2 * k]!; ey += w * d[2 * k + 1]!;
      }
      const l = Math.sqrt(ex * ex + ey * ey) || 1; ex /= l; ey /= l;
      // Calm people match their pace to the gap ahead. Urgent people leave less of a gap and keep pushing.
      const stage = this.stage[this.goalOf[i]!]!, push = stage ? 0.02 + 0.16 * urgency : 0.1 + 0.7 * urgency;
      let want = Math.min(this.v0[i]!, Math.max(push, room[i]! / headway));
      if (stage) {
        const k = Math.min(nyg - 1, Math.max(0, Math.floor(y[i]! / CELL))) * nxg + Math.min(nxg - 1, Math.max(0, Math.floor(x[i]! / CELL)));
        const togo = this.times[this.goalOf[i]!]![k]!;
        if (togo < 0.8) want = Math.min(want, 0.25);
      }
      ax[i] = (want * ex - vx[i]!) / tau; ay[i] = (want * ey - vy[i]!) / tau;
      ex0[i] = ex; ey0[i] = ey;
      room[i] = 3; load[i] = 0;
    }

    for (let j = 0; j < gy; j++) for (let c = 0; c < gx; c++) for (let i = head[j * gx + c]!; i >= 0; i = next[i]!) {
      const xi = x[i]!, yi = y[i]!, ri = r[i]!;
      for (let q = 0; q < 5; q++) { // self cell, then half of the neighbours: each pair once
        const cc = q === 0 ? c : q === 1 ? c + 1 : c + q - 3, jj = q < 2 ? j : j + 1;
        if (cc < 0 || cc >= gx || jj >= gy) continue;
        for (let o = q === 0 ? next[i]! : head[jj * gx + cc]!; o >= 0; o = next[o]!) {
          const dx = xi - x[o]!, dy = yi - y[o]!, d2 = dx * dx + dy * dy, rr = ri + r[o]!;
          if (d2 > 1.7 || d2 < 1e-10) continue;
          const d = Math.sqrt(d2), nxv = dx / d, nyv = dy / d, gap = d - rr;
          // Free space ahead of each person, within their own shoulder width.
          const fi = -(dx * ex0[i]! + dy * ey0[i]!), fo = dx * ex0[o]! + dy * ey0[o]!;
          if (fi > 0 && d2 - fi * fi < rr * rr * sway && fi - rr * 0.85 < room[i]!) room[i] = Math.max(0, fi - rr * 0.85);
          if (fo > 0 && d2 - fo * fo < rr * rr * sway && fo - rr * 0.85 < room[o]!) room[o] = Math.max(0, fo - rr * 0.85);
          // Two people walking at each other both drift to their right, which is what lets lanes form.
          if (d < 1.3 && fi > 0 && fo > 0 && ex0[i]! * ex0[o]! + ey0[i]! * ey0[o]! < -0.2) {
            const push = K.aside * (1.3 - d);
            ax[i]! -= push * ey0[i]!; ay[i]! += push * ex0[i]!; ax[o]! -= push * ey0[o]!; ay[o]! += push * ex0[o]!;
          }
          if (gap > CUT) continue;
          let f = soft * Math.exp(-gap / range);
          if (gap < 0) {
            const press = body * -gap;
            f = soft + press;
            const tvx = -nyv, tvy = nxv, slip = (vx[o]! - vx[i]!) * tvx + (vy[o]! - vy[i]!) * tvy;
            const ft = Math.max(-grip * press, Math.min(grip * press, friction * -gap * slip));
            ax[i]! += ft * tvx; ay[i]! += ft * tvy; ax[o]! -= ft * tvx; ay[o]! -= ft * tvy;
            // A little damping along the contact stops bodies ringing like springs.
            const close = (vx[o]! - vx[i]!) * nxv + (vy[o]! - vy[i]!) * nyv;
            f = Math.max(0, f + 12 * close);
            load[i]! += press; load[o]! += press;
          }
          ax[i]! += f * nxv; ay[i]! += f * nyv; ax[o]! -= f * nxv; ay[o]! -= f * nyv;
        }
      }
      const cell = j * gx + c;
      for (let q = wallFrom[cell]!; q < wallFrom[cell + 1]!; q++) {
        const w = 4 * wallAt[q]!, ox = wallFlat[w]!, oy = wallFlat[w + 1]!, sx = wallFlat[w + 2]!, sy = wallFlat[w + 3]!, l2 = sx * sx + sy * sy || 1;
        let t = ((xi - ox) * sx + (yi - oy) * sy) / l2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const dx = xi - ox - t * sx, dy = yi - oy - t * sy, d = Math.sqrt(dx * dx + dy * dy) || 1e-6, gap = d - ri;
        if (gap > 0.35) continue;
        let f = soft * Math.exp(-Math.max(0, gap) / range);
        const nxv = dx / d, nyv = dy / d;
        if (gap < 0) {
          const press = 2 * body * -gap;
          f = Math.max(0, f + press - 12 * (vx[i]! * nxv + vy[i]! * nyv));
          const slip = -vx[i]! * nyv + vy[i]! * nxv, ft = Math.max(-grip * press, Math.min(grip * press, friction * -gap * slip));
          ax[i]! += ft * nyv; ay[i]! -= ft * nxv;
          load[i]! += press;
        }
        ax[i]! += f * nxv; ay[i]! += f * nyv;
      }
    }

    for (let i = 0; i < n; i++) if (state[i] === 1) {
      vx[i]! += ax[i]! * dt; vy[i]! += ay[i]! * dt;
      const v = Math.sqrt(vx[i]! * vx[i]! + vy[i]! * vy[i]!), cap = Math.min(this.v0[i]! * 1.4, stride / Math.max(0.5, this.rho[i]!));
      if (v > cap) { vx[i]! *= cap / v; vy[i]! *= cap / v; }
      const px = x[i]!, py = y[i]!;
      x[i] = px + vx[i]! * dt; y[i] = py + vy[i]! * dt;
      load[i] = (load[i]! * K.mass) / (2 * Math.PI * r[i]!);
      if (load[i]! > this.maxLoad[i]!) this.maxLoad[i] = load[i]!;
      if (!this.stage[this.goalOf[i]!]) this.leave(i);
      else this.keepIn(i);
    }
    this.t += dt;
    if (Math.round(this.t / dt) % 20 === 0) this.measure();
  }
  private tmpx = new Float32Array(0); private tmpy = new Float32Array(0);

  private keepIn(i: number) {
    this.x[i] = Math.max(0.1, Math.min(this.plan.w - 0.1, this.x[i]!)); this.y[i] = Math.max(0.1, Math.min(this.plan.h - 0.1, this.y[i]!));
  }
  /** Someone has left once their centre reaches the exit line. */
  private leave(i: number) {
    const px = this.x[i]!, py = this.y[i]!;
    for (const e of this.exits) {
      const { a, b } = e.seg, sx = b.x - a.x, sy = b.y - a.y, l = Math.hypot(sx, sy) || 1, t = ((px - a.x) * sx + (py - a.y) * sy) / (l * l);
      if (t < -0.02 || t > 1.02 || Math.abs((px - a.x) * sy - (py - a.y) * sx) / l > 0.15) continue;
      const zone = this.plan.zones[this.zoneOf[i]!]!;
      if (zone.goal !== "nearest" && zone.goal !== e.id && this.plan.goals.some((g) => g.id === zone.goal)) continue;
      this.state[i] = 2; this.leftAt.push(this.t); this.perGoal[e.id]!++;
      return;
    }
    this.keepIn(i);
  }

  private smooth(a: Float32Array) {
    // Gaussian window, sigma 0.5 m: roughly one square metre.
    const { dnx, dny, tmp } = this, w0 = 0.4026, w1 = 0.2442, w2 = 0.0545;
    for (let j = 0; j < dny; j++) for (let i = 0; i < dnx; i++) { const k = j * dnx + i; tmp[k] = w0 * a[k]! + w1 * ((i > 0 ? a[k - 1]! : 0) + (i < dnx - 1 ? a[k + 1]! : 0)) + w2 * ((i > 1 ? a[k - 2]! : 0) + (i < dnx - 2 ? a[k + 2]! : 0)); }
    for (let j = 0; j < dny; j++) for (let i = 0; i < dnx; i++) { const k = j * dnx + i; a[k] = w0 * tmp[k]! + w1 * ((j > 0 ? tmp[k - dnx]! : 0) + (j < dny - 1 ? tmp[k + dnx]! : 0)) + w2 * ((j > 1 ? tmp[k - 2 * dnx]! : 0) + (j < dny - 2 ? tmp[k + 2 * dnx]! : 0)); }
  }

  /** Density five times a second, plus the running risk measures. */
  private measure() {
    if (this.tmpx.length !== this.n) { this.tmpx = new Float32Array(this.n); this.tmpy = new Float32Array(this.n); this.room.fill(3); }
    const { density: D, dnx, dny, open } = this;
    D.fill(0);
    for (let i = 0; i < this.n; i++) if (this.state[i] === 1) {
      // Share each person between the four nearest cells, so density doesn't flicker as they cross lines.
      const fx = this.x[i]! / DENS - 0.5, fy = this.y[i]! / DENS - 0.5, i0 = Math.floor(fx), j0 = Math.floor(fy);
      for (let q = 0; q < 4; q++) {
        const ii = Math.max(0, Math.min(dnx - 1, i0 + (q & 1))), jj = Math.max(0, Math.min(dny - 1, j0 + (q >> 1)));
        D[jj * dnx + ii]! += (q & 1 ? fx - i0 : 1 - fx + i0) * (q >> 1 ? fy - j0 : 1 - fy + j0) / (DENS * DENS);
      }
    }
    this.smooth(D);
    for (let k = 0; k < D.length; k++) {
      D[k] = open[k]! > 0.25 ? D[k]! / open[k]! : 0;
      // "Held" follows density down at once but only climbs over about two seconds.
      this.held[k] = Math.min(D[k]!, this.held[k]! + (D[k]! / 2) * 0.2);
      if (this.held[k]! > this.worst[k]!) this.worst[k] = this.held[k]!;
      if (this.held[k]! > this.peak) { this.peak = this.held[k]!; this.peakCell = k; this.peakTime = this.t; }
    }
    for (let i = 0; i < this.n; i++) if (this.state[i] === 1) {
      const k = Math.min(dny - 1, Math.floor(this.y[i]! / DENS)) * dnx + Math.min(dnx - 1, Math.floor(this.x[i]! / DENS));
      this.rho[i] = D[k]!;
      if (this.t > 0 && D[k]! >= RISK) this.risk += 0.2;
    }
  }

  get finished() { return this.t >= this.plan.duration - 1e-6 || (this.exiting === this.n && this.leftAt.length === this.n); }

  outcome(): Outcome {
    const need = Math.ceil(0.95 * this.exiting), sorted = Array.from(this.maxLoad).sort((a, b) => a - b);
    return {
      risk: this.risk, peak: this.peak, peakTime: this.peakTime,
      peakAt: { x: ((this.peakCell % this.dnx) + 0.5) * DENS, y: (Math.floor(this.peakCell / this.dnx) + 0.5) * DENS },
      clear95: this.exiting > 0 && this.leftAt.length >= need ? this.leftAt[need - 1]! : null,
      left: this.leftAt.length, total: this.n, exiting: this.exiting,
      load99: sorted[Math.floor(0.99 * (this.n - 1))] ?? 0, perGoal: { ...this.perGoal },
    };
  }
  get departures(): readonly number[] { return this.leftAt; }
}

export function simulate(plan: Plan, seed: number): Outcome {
  const s = new Sim(plan, seed);
  while (!s.finished) s.step();
  return s.outcome();
}
