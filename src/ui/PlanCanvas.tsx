import { useEffect, useRef, useState } from "react";
import { FPS } from "../sim/worker.ts";
import type { Recording } from "../sim/pool.ts";
import { dist, lerp, project, segDist, solids } from "../sim/geometry.ts";
import type { Plan, Pt, Seg } from "../sim/types.ts";
import { densityRgb, FILLS } from "./colour.ts";

export type Tool = "select" | "wall" | "exit" | "stage" | "area";
export type Picked = { kind: "wall"; i: number } | { kind: "goal"; id: string } | { kind: "zone"; id: string } | null;
interface Props {
  plan: Plan; rec: Recording | null; view: "people" | "worst"; tool: Tool; picked: Picked; mark: Seg[]; editable: boolean;
  clock: React.RefObject<number>; onPick: (p: Picked) => void; onPlan: (p: Plan, settled: boolean) => void; onTool: (t: Tool) => void;
}
type Drag = { mode: "draw"; a: Pt; b: Pt } | { mode: "move"; from: Pt; plan: Plan; part: "all" | "a" | "b" | "corner" } | null;
const snap = (v: number) => Math.round(v * 2) / 2;

export function PlanCanvas(p: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drag = useRef<Drag>(null);
  const live = useRef(p);
  live.current = p;
  const [cursor, setCursor] = useState("default");
  const [, bump] = useState(0);

  const fit = () => {
    const c = ref.current!, { plan } = live.current, narrow = c.clientWidth < 700, left = narrow ? 14 : 208, top = narrow ? 58 : 34, right = !narrow && plan.goals.some((q) => Math.min(q.a.x, q.b.x) > plan.w - 1.5) ? 124 : 26, bottom = narrow ? 84 : 98;
    const s = Math.min((c.clientWidth - left - right) / plan.w, (c.clientHeight - top - bottom) / plan.h);
    return { s, ox: left + (c.clientWidth - left - right - plan.w * s) / 2, oy: top + (c.clientHeight - top - bottom - plan.h * s) / 2 };
  };
  const toPlan = (e: { clientX: number; clientY: number }): Pt => { const c = ref.current!.getBoundingClientRect(), f = fit(); return { x: (e.clientX - c.left - f.ox) / f.s, y: (e.clientY - c.top - f.oy) / f.s }; };
  const inside = (q: Pt): Pt => ({ x: Math.max(0, Math.min(p.plan.w, snap(q.x))), y: Math.max(0, Math.min(p.plan.h, snap(q.y))) });

  useEffect(() => {
    let raf = 0;
    const heat = document.createElement("canvas");
    let heatOf: Float32Array | undefined;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const c = ref.current!, g = c.getContext("2d")!, dpr = Math.min(2, window.devicePixelRatio || 1), W = c.clientWidth, H = c.clientHeight;
      if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
      const { plan, rec, view, picked, mark, clock, editable } = live.current, { s, ox, oy } = fit(), X = (x: number) => ox + x * s, Y = (y: number) => oy + y * s;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      g.fillStyle = "#fcfdfa"; g.fillRect(ox, oy, plan.w * s, plan.h * s);
      g.lineWidth = 1; g.strokeStyle = "#e6eae4"; g.beginPath();
      for (let x = 1; x < plan.w; x++) { if (x % 5) continue; g.moveTo(X(x), oy); g.lineTo(X(x), oy + plan.h * s); }
      for (let y = 1; y < plan.h; y++) { if (y % 5) continue; g.moveTo(ox, Y(y)); g.lineTo(ox + plan.w * s, Y(y)); }
      g.stroke();

      if (view === "worst" && rec?.worst) {
        if (heatOf !== rec.worst) {
          heatOf = rec.worst; heat.width = rec.dnx!; heat.height = rec.dny!;
          const hg = heat.getContext("2d")!, img = hg.createImageData(rec.dnx!, rec.dny!);
          rec.worst.forEach((d, i) => { const [r, gg, b] = densityRgb(d); img.data.set([r, gg, b, Math.round(255 * Math.min(0.92, d / 5))], i * 4); });
          hg.putImageData(img, 0, 0);
        }
        g.imageSmoothingEnabled = true; g.drawImage(heat, ox, oy, rec.dnx! * 0.5 * s, rec.dny! * 0.5 * s);
      }

      for (const z of plan.zones) {
        const on = picked?.kind === "zone" && picked.id === z.id;
        g.fillStyle = on ? "#0d6b6218" : "#17211d08"; g.fillRect(X(z.x), Y(z.y), z.w * s, z.h * s);
        g.setLineDash([5, 4]); g.strokeStyle = on ? "#0d6b62" : "#9aa69f"; g.lineWidth = on ? 2 : 1; g.strokeRect(X(z.x), Y(z.y), z.w * s, z.h * s); g.setLineDash([]);
      }

      if (rec && view === "people") {
        const f = Math.min(rec.frames - 1, clock.current! * FPS), f0 = Math.floor(f), f1 = Math.min(rec.frames - 1, f0 + 1), t = f - f0, n = rec.n;
        const P0 = rec.pos[Math.floor(f0 / rec.chunk)], P1 = rec.pos[Math.floor(f1 / rec.chunk)], R = rec.rho[Math.floor(f0 / rec.chunk)], o0 = (f0 % rec.chunk) * n, o1 = (f1 % rec.chunk) * n;
        if (P0 && P1 && R) {
          const buckets: number[][] = [];
          for (let i = 0; i < n; i++) if (P0[(o0 + i) * 2]! >= 0) (buckets[Math.min(100, Math.round(R[o0 + i]! / 2))] ??= []).push(i);
          const rad = Math.max(1.6, 0.2 * s);
          buckets.forEach((ids, b) => {
            g.fillStyle = FILLS[b]!; g.beginPath();
            for (const i of ids) {
              const x0 = P0[(o0 + i) * 2]!, y0 = P0[(o0 + i) * 2 + 1]!, x1 = P1[(o1 + i) * 2]!, y1 = P1[(o1 + i) * 2 + 1]!, gone = !(x1 >= 0), x = X(gone ? x0 : x0 + (x1 - x0) * t), y = Y(gone ? y0 : y0 + (y1 - y0) * t);
              g.moveTo(x + rad, y); g.arc(x, y, rad, 0, 6.2832);
            }
            g.fill();
          });
        }
      }

      const line = (q: Seg, width: number, colour: string) => { g.lineWidth = width; g.strokeStyle = colour; g.beginPath(); g.moveTo(X(q.a.x), Y(q.a.y)); g.lineTo(X(q.b.x), Y(q.b.y)); g.stroke(); };
      g.lineCap = "round";
      for (const w of solids(plan)) line(w, Math.max(3, 0.2 * s), "#17211d");
      if (picked?.kind === "wall" && plan.walls[picked.i]) line(plan.walls[picked.i]!, Math.max(4, 0.26 * s), "#0d6b62");
      g.font = "600 13px Barlow, sans-serif"; g.textBaseline = "middle";
      const label = (text: string, x: number, y: number, bg: string) => { const w = g.measureText(text).width + 14, lx = Math.max(w / 2 + 2, Math.min(W - w / 2 - 2, x)); g.fillStyle = bg; g.beginPath(); g.roundRect(lx - w / 2, y - 11, w, 22, 4); g.fill(); g.fillStyle = "#fff"; g.textAlign = "center"; g.fillText(text, lx, y + 0.5); };
      for (const q of plan.goals) {
        const on = picked?.kind === "goal" && picked.id === q.id, colour = q.kind === "exit" ? "#0d6b62" : "#4a3a78", m = lerp(q.a, q.b, 0.5);
        line(q, Math.max(5, 0.32 * s) + (on ? 3 : 0), colour);
        const L = dist(q.a, q.b) || 1, nx = -(q.b.y - q.a.y) / L, ny = (q.b.x - q.a.x) / L, out = (m.x + nx - plan.w / 2) ** 2 + (m.y + ny - plan.h / 2) ** 2 > (m.x - nx - plan.w / 2) ** 2 + (m.y - ny - plan.h / 2) ** 2 ? 1 : -1;
        const half = Math.abs(nx) > 0.7 ? (g.measureText(q.name).width + 14) / 2 : 11;
        label(q.name, X(m.x) + nx * out * (half + 8), Y(m.y) + ny * out * 20, colour);
      }
      for (const q of mark) { line(q, Math.max(10, 0.6 * s), "#0d6b6240"); line(q, Math.max(4, 0.26 * s), "#12a594"); }

      if (editable) {
        const dot = (q: Pt) => { g.fillStyle = "#fff"; g.strokeStyle = "#0d6b62"; g.lineWidth = 2; g.beginPath(); g.arc(X(q.x), Y(q.y), 6, 0, 7); g.fill(); g.stroke(); };
        for (const z of plan.zones) { const text = `${z.name}: ${z.count}`; g.font = "600 12.5px Barlow, sans-serif"; g.textAlign = "left"; const w = g.measureText(text).width + 10; g.fillStyle = "#ffffffd8"; g.fillRect(X(z.x) + 3, Y(z.y) + 3, w, 19); g.fillStyle = "#17211d"; g.fillText(text, X(z.x) + 8, Y(z.y) + 13); }
        const q = picked?.kind === "wall" ? plan.walls[picked.i] : picked?.kind === "goal" ? plan.goals.find((e) => e.id === picked.id) : null;
        if (q) { dot(q.a); dot(q.b); }
        const z = picked?.kind === "zone" ? plan.zones.find((e) => e.id === picked.id) : null;
        if (z) dot({ x: z.x + z.w, y: z.y + z.h });
        const d = drag.current;
        if (d?.mode === "draw") {
          const { a, b } = d;
          if (live.current.tool === "area") { g.fillStyle = "#0d6b6222"; g.fillRect(X(Math.min(a.x, b.x)), Y(Math.min(a.y, b.y)), Math.abs(b.x - a.x) * s, Math.abs(b.y - a.y) * s); label(`${Math.abs(b.x - a.x)} × ${Math.abs(b.y - a.y)} m`, X((a.x + b.x) / 2), Y((a.y + b.y) / 2), "#17211d"); }
          else { line({ a, b }, 5, "#0d6b62"); label(`${dist(a, b).toFixed(1)} m`, X((a.x + b.x) / 2), Y((a.y + b.y) / 2) - 18, "#17211d"); }
        }
      }
      g.fillStyle = "#64716b"; g.font = "13px Barlow, sans-serif"; g.textAlign = "left"; g.fillText("5 m", ox + 5 * s + 7, oy + plan.h * s + 17);
      line({ a: { x: 0, y: plan.h + 17 / s }, b: { x: 5, y: plan.h + 17 / s } }, 2, "#64716b");
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  const hit = (q: Pt): { picked: Picked; part: "all" | "a" | "b" | "corner" } => {
    const near = 12 / fit().s;
    const ends = (seg: Seg) => (dist(q, seg.a) < near ? "a" : dist(q, seg.b) < near ? "b" : "all");
    if (p.picked?.kind === "zone") { const z = p.plan.zones.find((e) => e.id === (p.picked as { id: string }).id); if (z && dist(q, { x: z.x + z.w, y: z.y + z.h }) < near * 1.3) return { picked: p.picked, part: "corner" }; }
    const goal = p.plan.goals.find((g) => segDist(q, g) < near); if (goal) return { picked: { kind: "goal", id: goal.id }, part: ends(goal) };
    const i = p.plan.walls.findIndex((w) => segDist(q, w) < near * 0.8); if (i >= 0) return { picked: { kind: "wall", i }, part: ends(p.plan.walls[i]!) };
    const z = p.plan.zones.find((e) => q.x >= e.x && q.x <= e.x + e.w && q.y >= e.y && q.y <= e.y + e.h); if (z) return { picked: { kind: "zone", id: z.id }, part: "all" };
    return { picked: null, part: "all" };
  };
  /** Doors only make sense on a wall, so pull new exits onto the nearest wall or outer edge. */
  const onWall = (a: Pt, b: Pt): Seg => {
    const { w, h, walls } = p.plan, edges: Seg[] = [{ a: { x: 0, y: 0 }, b: { x: w, y: 0 } }, { a: { x: w, y: 0 }, b: { x: w, y: h } }, { a: { x: w, y: h }, b: { x: 0, y: h } }, { a: { x: 0, y: h }, b: { x: 0, y: 0 } }];
    const m = lerp(a, b, 0.5), host = [...walls, ...edges].reduce((x, y) => (segDist(m, y) < segDist(m, x) ? y : x), edges[0]!);
    if (segDist(m, host) > 1.5) return { a, b };
    const L = dist(host.a, host.b), ta = project(a, host), tb = project(b, host), half = Math.max(0.6, (Math.abs(ta - tb) * L) / 2) / L, mid = Math.max(half, Math.min(1 - half, (ta + tb) / 2));
    return { a: lerp(host.a, host.b, mid - half), b: lerp(host.a, host.b, mid + half) };
  };

  const down = (e: React.PointerEvent) => {
    if (!p.editable) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const q = toPlan(e);
    if (p.tool !== "select") { const a = inside(q); drag.current = { mode: "draw", a, b: a }; return; }
    const h = hit(q); p.onPick(h.picked);
    if (h.picked) drag.current = { mode: "move", from: q, plan: p.plan, part: h.part };
  };
  const move = (e: React.PointerEvent) => {
    const q = toPlan(e), d = drag.current;
    if (!d) { setCursor(!p.editable ? "default" : p.tool !== "select" ? "crosshair" : hit(q).picked ? "move" : "default"); return; }
    if (d.mode === "draw") { d.b = inside(q); bump((v) => v + 1); return; }
    const dx = snap(q.x - d.from.x), dy = snap(q.y - d.from.y), n = structuredClone(d.plan), k = p.picked; if (!k) return;
    if (k.kind === "zone") {
      const z = n.zones.find((v) => v.id === k.id)!;
      if (d.part === "corner") { z.w = Math.max(1, Math.min(n.w - z.x, z.w + dx)); z.h = Math.max(1, Math.min(n.h - z.y, z.h + dy)); } else { z.x = Math.max(0, Math.min(n.w - z.w, z.x + dx)); z.y = Math.max(0, Math.min(n.h - z.h, z.y + dy)); }
    } else {
      const seg: Seg = k.kind === "wall" ? n.walls[k.i]! : n.goals.find((g) => g.id === k.id)!, shift = (o: Pt): Pt => ({ x: Math.max(0, Math.min(n.w, o.x + dx)), y: Math.max(0, Math.min(n.h, o.y + dy)) });
      if (d.part !== "b") seg.a = shift(seg.a); if (d.part !== "a") seg.b = shift(seg.b);
      if (k.kind === "goal" && n.goals.find((g) => g.id === k.id)!.kind === "exit") Object.assign(seg, onWall(seg.a, seg.b));
    }
    p.onPlan(n, false);
  };
  const up = () => {
    const d = drag.current; drag.current = null;
    if (!d) return;
    if (d.mode === "move") { p.onPlan(live.current.plan, true); return; }
    const { a, b } = d, n = structuredClone(p.plan), id = Math.random().toString(36).slice(2, 7);
    if (p.tool === "area") {
      const w = Math.abs(a.x - b.x), h = Math.abs(a.y - b.y); if (w < 1 || h < 1) return;
      n.zones.push({ id, name: `Crowd ${n.zones.length + 1}`, x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w, h, count: Math.min(400, Math.round(w * h * 2)), over: 0, goal: "nearest" }); p.onPick({ kind: "zone", id });
    } else {
      if (dist(a, b) < 0.5 && p.tool !== "exit") return;
      if (p.tool === "wall") { n.walls.push({ a, b }); p.onPick({ kind: "wall", i: n.walls.length - 1 }); }
      else { const seg = p.tool === "exit" ? onWall(a, b) : { a, b }; n.goals.push({ id, kind: p.tool === "stage" ? "stage" : "exit", name: p.tool === "stage" ? "Stage" : `Exit ${n.goals.filter((g) => g.kind === "exit").length + 1}`, ...seg }); p.onPick({ kind: "goal", id }); }
    }
    p.onPlan(n, true);
    if (p.tool !== "wall") p.onTool("select");
  };
  return <canvas ref={ref} style={{ cursor }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; }} role="img" aria-label={`Floor plan of ${p.plan.name}: ${p.plan.walls.length} walls, ${p.plan.goals.map((g) => g.name).join(", ")}, ${p.plan.zones.reduce((a, z) => a + z.count, 0)} people`} />;
}
