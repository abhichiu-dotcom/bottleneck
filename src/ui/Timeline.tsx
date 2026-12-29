import { Pause, Play } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { RISK } from "../sim/engine.ts";
import type { Recording } from "../sim/pool.ts";
import { FPS } from "../sim/worker.ts";

/** People at or above the danger density, for each recorded frame. */
export function atRisk(rec: Recording): number[] {
  const out: number[] = [];
  for (const r of rec.rho) for (let f = 0; f < r.length / rec.n; f++) { let c = 0; for (let i = f * rec.n; i < (f + 1) * rec.n; i++) if (r[i]! >= RISK * 20) c++; out.push(c); }
  return out;
}

export function Timeline({ rec, version, duration, clock, playing, setPlaying }: { rec: Recording | null; version: number; duration: number; clock: React.RefObject<number>; playing: boolean; setPlaying: (p: boolean) => void }) {
  const [t, setT] = useState(0);
  const [speed, setSpeed] = useState(2);
  const state = useRef({ rec, playing, speed, duration });
  state.current = { rec, playing, speed, duration };
  const end = rec?.done ? (rec.frames - 1) / FPS : duration;
  useEffect(() => {
    let raf = 0, last = performance.now(), shown = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const { rec: r, playing: on, speed: s } = state.current, dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (on && r?.frames) {
        const ready = (r.frames - 1) / FPS;
        clock.current = Math.min(ready, clock.current + dt * s);
        if (r.done && clock.current >= ready) setPlaying(false);
      }
      if (now - shown > 80) { shown = now; setT(clock.current); }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [clock, setPlaying]);

  const series = useMemo(() => (rec?.frames ? atRisk(rec) : []), [rec, version]);
  const top = Math.max(20, ...series), path = series.map((v, i) => `${((i / FPS / end) * 100).toFixed(2)},${(54 - (v / top) * 44).toFixed(1)}`).join(" L");
  const seek = (v: number) => { clock.current = Math.min(v, rec ? (rec.frames - 1) / FPS : 0); setT(clock.current); };
  const toggle = () => { if (!playing && rec?.done && clock.current >= end - 0.05) clock.current = 0; setPlaying(!playing); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.code === "Space" && !(e.target as HTMLElement).closest("input,button,select,dialog,[role=dialog]")) { e.preventDefault(); toggle(); } };
    window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key);
  });
  return (
    <div className="player">
      <button className="play" aria-label={playing ? "Pause" : "Play"} onClick={toggle} disabled={!rec?.frames}>{playing ? <Pause size={19} fill="currentColor" /> : <Play size={19} fill="currentColor" style={{ marginLeft: 2 }} />}</button>
      <span className="clock">{Math.floor(t / 60)}:{String(Math.floor(t % 60)).padStart(2, "0")}</span>
      <div className="track">
        <span className="cap">People in danger: {series[Math.min(series.length - 1, Math.round(t * FPS))] ?? 0}</span>
        <svg viewBox="0 0 100 56" preserveAspectRatio="none" aria-hidden><line x1="0" x2="100" y1="54" y2="54" stroke="#aab4ad" vectorEffect="non-scaling-stroke" />{series.length > 1 && <><path d={`M0,54 L${path} L${(((series.length - 1) / FPS / end) * 100).toFixed(2)},54 Z`} fill="#cf3a2033" /><path d={`M${path}`} fill="none" stroke="#cf3a20" strokeWidth="1.6" vectorEffect="non-scaling-stroke" /></>}<line x1={(t / end) * 100} x2={(t / end) * 100} y1="4" y2="56" stroke="#17211d" strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg>
        <input type="range" aria-label="Time" min={0} max={end} step={0.2} value={Math.min(t, end)} onChange={(e) => seek(e.target.valueAsNumber)} />
      </div>
      <div className="seg" role="group" aria-label="Speed">{[1, 2, 4, 8].map((s) => <button key={s} aria-pressed={speed === s} onClick={() => setSpeed(s)}>{s}×</button>)}</div>
    </div>
  );
}
