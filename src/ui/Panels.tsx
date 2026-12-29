import type { Fix, Study, Tested } from "../sim/fixes.ts";
import type { Outcome, Plan } from "../sim/types.ts";
import { MAX_PEOPLE } from "../share.ts";
import type { Picked } from "./PlanCanvas.tsx";

export const minutes = (s: number) => (s >= 100 ? `${Math.floor(Math.round(s) / 60)} min${Math.round(s) % 60 ? ` ${Math.round(s) % 60} s` : ""}` : `${Math.round(s)} s`);
const whole = (v: number) => Math.round(v).toLocaleString("en");
const pct = (v: number) => { const a = Math.abs(v); return a > 0.995 && a < 1 ? "over 99%" : `${Math.round(a * 100)}%`; };

export function verdict(o: Outcome): string {
  if (o.peak >= 7) return "Dangerous. People would be pressed together with no control over where they go.";
  if (o.peak >= 6) return "Dangerous in places. People would struggle to move by choice.";
  if (o.peak >= 4) return "Crowded, but below the danger level.";
  return "Comfortable. Nobody is pressed together.";
}
export function Results({ o, plan }: { o: Outcome; plan: Plan }) {
  return (
    <section aria-live="polite">
      <p className="verdict">{verdict(o)}</p>
      <dl className="facts">
        <div><dt>Worst crowding</dt><dd>{o.peak.toFixed(1)} <small>people per m²</small></dd></div>
        <div><dt>When</dt><dd>{minutes(o.peakTime)} <small>in</small></dd></div>
        <div><dt>Time in danger, all added up</dt><dd>{minutes(o.risk / o.total)} <small>per person</small></dd></div>
        {o.exiting > 0 ? <div><dt>95% of people out</dt><dd>{o.clear95 === null ? <>Not within {minutes(plan.duration)}</> : minutes(o.clear95)}</dd></div> : <div><dt>People at the end</dt><dd>{whole(o.total)}</dd></div>}
      </dl>
      {o.exiting > 0 && Object.keys(o.perGoal).length > 1 && <p className="note" style={{ marginTop: 14 }}>{plan.goals.filter((g) => g.kind === "exit").map((g) => `${g.name}: ${whole(o.perGoal[g.id] ?? 0)}`).join(" · ")}</p>}
    </section>
  );
}

export function StudyProgress({ done, total, stage, tested, cancel }: { done: number; total: number; stage: string; tested: Tested[]; cancel: () => void }) {
  return <section><h2>Looking for a fix</h2><div className="progress" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={total} aria-label="Simulations finished"><i style={{ width: `${(done / total) * 100}%` }} /></div><p className="note">{stage}. {done} of {total} simulations.</p>{tested.length > 0 && <Ranking tested={[...tested].sort((a, b) => a.risk - b.risk).slice(0, 5)} />}<button className="btn small" style={{ marginTop: 14 }} onClick={cancel}>Stop</button></section>;
}
function Ranking({ tested, base, win, total }: { tested: Tested[]; base?: number; win?: string; total?: number }) {
  const top = Math.max(base ?? 0, ...tested.map((t) => t.risk), 1);
  return <ol className="rank" style={{ marginTop: 10 }}>{tested.map((t) => (
    <li key={t.fix.id} className={t.fix.id === win ? "win" : ""}><span><b>{t.fix.label}</b><br /><small>{t.fix.why}</small></span><span className="v">{base ? (t.risk < base ? `−${pct(1 - t.risk / base)}` : `+${pct(t.risk / base - 1)}`) : total ? minutes(t.risk / total) : ""}</span><span className="meter"><i style={{ width: `${(t.risk / top) * 100}%` }} /></span></li>))}</ol>;
}

export function StudyResult({ s, showing, setShowing, apply, close }: { s: Study; showing: "before" | "after"; setShowing: (v: "before" | "after") => void; apply: (f: Fix) => void; close: () => void }) {
  if (!s.best || !s.confirm) return <section><h2>Nothing to fix here</h2><p className="story">{s.baseRisk === 0 ? "Crowding never reached the danger level in four test crowds, so there's no danger to reduce. Try more people or more urgency." : "None of the changes on the list can be made to this plan."}</p><button className="btn small" style={{ marginTop: 12 }} onClick={close}>Close</button></section>;
  const { risk, before, after } = s.confirm, avg = before.reduce((a, b) => a + b.risk, 0) / before.length, real = risk.hi < 0, people = before[0]!.total;
  const clear = (os: Outcome[]) => (os.every((o) => o.clear95 !== null) ? os.reduce((a, o) => a + o.clear95!, 0) / os.length : null), c0 = clear(before), c1 = clear(after);
  return (
    <section aria-live="polite">
      <h2>{real ? "Best single change" : "No reliable fix found"}</h2>
      <p className="verdict" style={{ marginTop: 6 }}>{real ? s.best.label : `“${s.best.label}” looked best, but it didn't hold up`}</p>
      <p className="story">{s.best.why} {real
        ? <>On eight new crowds it cut the time people spent in danger by <b>{pct(risk.mean / avg)}</b>, and it helped in {risk.better} of 8.</>
        : <>It helped in {risk.better} of 8 new crowds, which could be luck. A bigger change, or two together, may be needed.</>}</p>
      <Pairs before={before.map((o) => o.risk / people)} after={after.map((o) => o.risk / people)} />
      <p className="note">Average change {minutesSigned(risk.mean / people)} per person. 95% interval: {minutesSigned(risk.lo / people)} to {minutesSigned(risk.hi / people)}.{c0 !== null && c1 !== null && ` Time to clear: ${minutes(c0)} before, ${minutes(c1)} after.`}</p>
      <div className="row" style={{ marginTop: 14 }}><div className="seg" role="group" aria-label="Version shown"><button aria-pressed={showing === "before"} onClick={() => setShowing("before")}>Before</button><button aria-pressed={showing === "after"} onClick={() => setShowing("after")}>With the change</button></div><button className="btn small" onClick={() => apply(s.best!)}>Keep this change</button></div>
      <h2 style={{ marginTop: 26 }}>Everything it tried</h2>
      <p className="note" style={{ marginTop: 4 }}>{s.tested.length} changes in {s.runs} simulations. Change in time spent in danger, compared with your plan. The first {s.tested.filter((t) => t.seeds > 1).length} were re-tested on four crowds, the rest on one.</p>
      <Ranking tested={s.tested.slice(0, 12)} base={s.baseRisk} win={s.best.id} />
      <button className="btn small" style={{ marginTop: 14 }} onClick={close}>Close the results</button>
    </section>
  );
}
const minutesSigned = (s: number) => `${s < 0 ? "−" : "+"}${Math.abs(s) < 10 ? Math.abs(s).toFixed(1) : Math.round(Math.abs(s))} s`;

/** One line per fresh crowd, so the reader sees every result and not only the average. */
function Pairs({ before, after }: { before: number[]; after: number[] }) {
  const top = Math.max(...before, ...after, 0.1) * 1.08, y = (v: number) => 128 - (v / top) * 108;
  return <svg className="pairs" viewBox="0 0 330 156" role="img" aria-label={`Seconds in danger per person in eight new crowds. Before: ${before.map((v) => v.toFixed(1)).join(", ")}. After: ${after.map((v) => v.toFixed(1)).join(", ")}.`}>
    <text x="0" y="12">Seconds in danger, per person</text><line x1="34" x2="330" y1="128" y2="128" stroke="#aab4ad" /><text x="26" y="132" textAnchor="end">0</text><text x="26" y={y(Math.max(...before)) + 4} textAnchor="end">{Math.round(Math.max(...before))}</text>
    {before.map((b, i) => <g key={i}><line x1="110" x2="250" y1={y(b)} y2={y(after[i]!)} stroke={after[i]! < b ? "#0d6b62" : "#cf3a20"} strokeOpacity=".55" strokeWidth="1.6" /><circle cx="110" cy={y(b)} r="4.5" fill="#55717a" stroke="#f8f9f6" strokeWidth="1.5" /><circle cx="250" cy={y(after[i]!)} r="4.5" fill="#0d6b62" stroke="#f8f9f6" strokeWidth="1.5" /></g>)}
    <text x="110" y="149" textAnchor="middle">Before</text><text x="250" y="149" textAnchor="middle">With the change</text></svg>;
}

export function Editor({ plan, picked, onPlan, onPick }: { plan: Plan; picked: Picked; onPlan: (p: Plan, settled: boolean) => void; onPick: (p: Picked) => void }) {
  const edit = (f: (p: Plan) => void) => { const n = structuredClone(plan); f(n); onPlan(n, true); };
  const people = plan.zones.reduce((a, z) => a + z.count, 0);
  const zone = picked?.kind === "zone" ? plan.zones.find((z) => z.id === picked.id) : undefined, goal = picked?.kind === "goal" ? plan.goals.find((g) => g.id === picked.id) : undefined;
  const field = (label: string, value: number, min: number, max: number, set: (p: Plan, v: number) => void) => <label className="field">{label}<input type="number" min={min} max={max} value={value} onChange={(e) => { const v = e.target.valueAsNumber; if (Number.isFinite(v)) edit((p) => set(p, Math.max(min, Math.min(max, Math.round(v))))); }} /></label>;
  return (
    <section>
      {zone ? <><h2>Crowd area</h2><div className="grid2">
        <label className="field">Name<input type="text" maxLength={40} value={zone.name} onChange={(e) => edit((p) => { p.zones.find((z) => z.id === zone.id)!.name = e.target.value; })} /></label>
        {field(`People (up to ${MAX_PEOPLE - people + zone.count})`, zone.count, 0, MAX_PEOPLE - people + zone.count, (p, v) => { p.zones.find((z) => z.id === zone.id)!.count = v; })}
        {field("Arrive over (seconds)", zone.over, 0, 300, (p, v) => { p.zones.find((z) => z.id === zone.id)!.over = v; })}
        <label className="field">Heading for<select value={zone.goal} onChange={(e) => edit((p) => { p.zones.find((z) => z.id === zone.id)!.goal = e.target.value; })}><option value="nearest">Nearest exit</option>{plan.goals.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label></div><p className="note" style={{ marginTop: 8 }}>0 seconds means everyone is there at the start.</p></>
        : goal ? <><h2>{goal.kind === "exit" ? "Exit" : "Stage"}</h2><div className="grid2"><label className="field">Name<input type="text" maxLength={40} value={goal.name} onChange={(e) => edit((p) => { p.goals.find((g) => g.id === goal.id)!.name = e.target.value; })} /></label><div className="field">Width<span style={{ color: "var(--ink)", padding: "6px 0" }}>{Math.hypot(goal.a.x - goal.b.x, goal.a.y - goal.b.y).toFixed(1)} m</span></div></div><p className="note" style={{ marginTop: 8 }}>Drag its ends on the plan to resize it.</p></>
          : picked?.kind === "wall" ? <><h2>Wall</h2><p className="note" style={{ marginTop: 6 }}>Drag the wall or its ends to change it.</p></>
            : <><h2>The crowd</h2><label className="field" style={{ marginTop: 10 }}><span className="row" style={{ justifyContent: "space-between" }}>How urgently people move<b style={{ color: "var(--ink)" }}>{plan.urgency < 0.2 ? "Relaxed" : plan.urgency < 0.5 ? "Hurried" : plan.urgency < 0.8 ? "Pushing" : "Desperate"}</b></span><input type="range" min={0} max={1} step={0.05} value={plan.urgency} onChange={(e) => edit((p) => { p.urgency = e.target.valueAsNumber; })} /></label>
              <div className="grid2">{field("Plan width (m)", plan.w, 6, 80, (p, v) => { p.w = v; for (const q of [...p.walls, ...p.goals]) { q.a.x = Math.min(v, q.a.x); q.b.x = Math.min(v, q.b.x); } for (const z of p.zones) { z.w = Math.min(z.w, v); z.x = Math.min(z.x, v - z.w); } })}{field("Plan depth (m)", plan.h, 6, 60, (p, v) => { p.h = v; for (const q of [...p.walls, ...p.goals]) { q.a.y = Math.min(v, q.a.y); q.b.y = Math.min(v, q.b.y); } for (const z of p.zones) { z.h = Math.min(z.h, v); z.y = Math.min(z.y, v - z.h); } })}{field("Run for (seconds)", plan.duration, 20, 300, (p, v) => { p.duration = v; })}<div className="field">People<span style={{ color: "var(--ink)", padding: "6px 0" }}>{whole(people)}</span></div></div><p className="note" style={{ marginTop: 10 }}>Click a wall, exit or crowd area on the plan to change it.</p></>}
      {picked && <button className="btn small" style={{ marginTop: 12 }} onClick={() => onPick(null)}>Done</button>}
    </section>
  );
}
