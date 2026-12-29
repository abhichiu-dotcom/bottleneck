import { segDist } from "./geometry.ts";
import type { Goal, Seg } from "./types.ts";

export const CELL = 0.25;

export interface Grid { nx: number; ny: number; /** Walking speed factor per cell; 0 is solid. */ speed: Float32Array }

/** Rasterise walls. Cells close to a wall are slower to cross, so routes keep a natural distance. */
export function makeGrid(w: number, h: number, walls: Seg[]): Grid {
  const nx = Math.ceil(w / CELL), ny = Math.ceil(h / CELL), speed = new Float32Array(nx * ny).fill(1);
  const near = 0.6;
  for (const s of walls) {
    const x0 = Math.max(0, Math.floor((Math.min(s.a.x, s.b.x) - near) / CELL)), x1 = Math.min(nx - 1, Math.floor((Math.max(s.a.x, s.b.x) + near) / CELL));
    const y0 = Math.max(0, Math.floor((Math.min(s.a.y, s.b.y) - near) / CELL)), y1 = Math.min(ny - 1, Math.floor((Math.max(s.a.y, s.b.y) + near) / CELL));
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const d = segDist({ x: (i + 0.5) * CELL, y: (j + 0.5) * CELL }, s);
      const v = d < CELL * 0.71 ? 0 : d < near ? 0.35 + 0.65 * (d / near) : 1;
      const k = j * nx + i;
      if (v < speed[k]!) speed[k] = v;
    }
  }
  return { nx, ny, speed };
}

/**
 * Walking time to a set of goals from every cell, by the fast marching method. It solves
 * |grad T| = 1/speed, so unlike grid shortest paths it has no bias towards 45-degree routes.
 */
export function travelTime(g: Grid, goals: Goal[]): Float32Array {
  const { nx, ny, speed } = g, n = nx * ny;
  const T = new Float32Array(n).fill(Infinity), done = new Uint8Array(n);
  const heapK: number[] = [], heapT: number[] = [];
  const push = (k: number, t: number) => {
    let i = heapK.length;
    heapK.push(k); heapT.push(t);
    while (i > 0) { const p = (i - 1) >> 1; if (heapT[p]! <= t) break; heapK[i] = heapK[p]!; heapT[i] = heapT[p]!; i = p; }
    heapK[i] = k; heapT[i] = t;
  };
  const pop = (): number => {
    const top = heapK[0]!, k = heapK.pop()!, t = heapT.pop()!, m = heapK.length;
    if (m > 0) {
      let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= m) break; if (c + 1 < m && heapT[c + 1]! < heapT[c]!) c++; if (heapT[c]! >= t) break; heapK[i] = heapK[c]!; heapT[i] = heapT[c]!; i = c; }
      heapK[i] = k; heapT[i] = t;
    }
    return top;
  };
  for (const goal of goals) {
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const d = segDist({ x: (i + 0.5) * CELL, y: (j + 0.5) * CELL }, goal), k = j * nx + i;
      // A stage front is solid, so start one cell off it.
      if (d < (goal.kind === "stage" ? CELL * 2 : CELL * 0.75) && speed[k]! > 0 && d < T[k]!) { T[k] = d; push(k, d); }
    }
  }
  const at = (i: number, j: number) => (i < 0 || j < 0 || i >= nx || j >= ny ? Infinity : T[j * nx + i]!);
  while (heapK.length) {
    const k = pop();
    if (done[k]) continue;
    done[k] = 1;
    const i = k % nx, j = (k / nx) | 0;
    for (let q = 0; q < 4; q++) {
      const ii = i + (q === 0 ? 1 : q === 1 ? -1 : 0), jj = j + (q === 2 ? 1 : q === 3 ? -1 : 0);
      if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue;
      const m = jj * nx + ii;
      if (done[m] || speed[m] === 0) continue;
      const a = Math.min(at(ii - 1, jj), at(ii + 1, jj)), b = Math.min(at(ii, jj - 1), at(ii, jj + 1)), c = CELL / speed[m]!;
      const t = Math.abs(a - b) >= c ? Math.min(a, b) + c : (a + b + Math.sqrt(2 * c * c - (a - b) * (a - b))) / 2;
      if (t < T[m]!) { T[m] = t; push(m, t); }
    }
  }
  return T;
}

/** Unit vectors pointing downhill on the travel-time surface. */
export function directions(g: Grid, T: Float32Array): Float32Array {
  const { nx, ny } = g, out = new Float32Array(nx * ny * 2);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, t = T[k]!;
    let gx = 0, gy = 0;
    if (Number.isFinite(t)) {
      const get = (ii: number, jj: number) => (ii < 0 || jj < 0 || ii >= nx || jj >= ny || !Number.isFinite(T[jj * nx + ii]!) ? NaN : T[jj * nx + ii]!);
      const slope = (lo: number, hi: number) => { const l = Number.isNaN(lo) ? 0 : t - lo, r = Number.isNaN(hi) ? 0 : hi - t; return Number.isNaN(lo) || Number.isNaN(hi) ? (Number.isNaN(lo) ? Math.min(0, r) : Math.max(0, l)) : (l + r) / 2; };
      gx = -slope(get(i - 1, j), get(i + 1, j)); gy = -slope(get(i, j - 1), get(i, j + 1));
    } else {
      // Inside a wall: point to the best open neighbour, so anyone squeezed into it is steered out.
      let best = Infinity;
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue;
        const v = T[jj * nx + ii]! + Math.hypot(di, dj) * CELL * 4;
        if (v < best) { best = v; gx = di; gy = dj; }
      }
    }
    const l = Math.hypot(gx, gy);
    if (l > 1e-6) { out[2 * k] = gx / l; out[2 * k + 1] = gy / l; }
  }
  return out;
}
