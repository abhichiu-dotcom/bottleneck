import { BrickWall, DoorOpen, Info, Link2, MicVocal, MousePointer2, RotateCcw, Trash2, Undo2, UsersRound } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { decode, encode, MAX_PEOPLE } from "./share.ts";
import { FRESH, study, type Fix, type Study, type Tested } from "./sim/fixes.ts";
import { Pool, record, type Recording } from "./sim/pool.ts";
import { blank, SCENARIOS } from "./sim/scenarios.ts";
import type { Plan } from "./sim/types.ts";
import { About } from "./ui/About.tsx";
import { SCALE } from "./ui/colour.ts";
import { Editor, Results, StudyProgress, StudyResult } from "./ui/Panels.tsx";
import { PlanCanvas, type Picked, type Tool } from "./ui/PlanCanvas.tsx";
import { Timeline } from "./ui/Timeline.tsx";

const TOOLS: { key: Tool; label: string; icon: typeof BrickWall; hint: string }[] = [
  { key: "select", label: "Select", icon: MousePointer2, hint: "" }, { key: "wall", label: "Wall", icon: BrickWall, hint: "Drag to draw a wall." },
  { key: "exit", label: "Exit", icon: DoorOpen, hint: "Drag along a wall or the outer edge to make a door." }, { key: "area", label: "Crowd", icon: UsersRound, hint: "Drag a box where people start or arrive." },
  { key: "stage", label: "Stage", icon: MicVocal, hint: "Drag a line that people will press towards." },
];
type Finding = { done: number; total: number; stage: string; tested: Tested[] };

export default function App() {
  const [linked] = useState(() => { const m = /^#p=(.+)/.exec(location.hash); return m ? { plan: decode(m[1]!) } : null; });
  const [key, setKey] = useState<string>(linked?.plan ? "link" : "club");
  const [plan, setPlan] = useState<Plan>(() => linked?.plan ?? structuredClone(SCENARIOS[0]!.plan));
  const [past, setPast] = useState<Plan[]>([]);
  const settled = useRef(plan);
  const [tool, setTool] = useState<Tool>("select");
  const [picked, setPicked] = useState<Picked>(null);
  const [view, setView] = useState<"people" | "worst">("people");
  const [rec, setRec] = useState<Recording | null>(null);
  const [version, bump] = useState(0);
  const [error, setError] = useState<string | null>(linked && !linked.plan ? "That link is damaged, so here's an example instead." : null);
  const [playing, setPlaying] = useState(true);
  const [finding, setFinding] = useState<Finding | null>(null);
  const [found, setFound] = useState<Study | null>(null);
  const [showing, setShowing] = useState<"before" | "after">("before");
  const [about, setAbout] = useState(false);
  const [copied, setCopied] = useState(false);
  const clock = useRef(0);
  const stop = useRef<() => void>(() => {});
  const shown = found?.best && showing === "after" ? found.best.plan : plan;
  const studying = !!finding || !!found;

  // Any change to the plan re-runs the simulation after a short pause.
  useEffect(() => {
    let cancel = () => {};
    const wait = setTimeout(() => {
      clock.current = 0; setRec(null); setPlaying(true);
      if (!shown.goals.length || !shown.zones.some((z) => z.count > 0)) { setError(null); return; }
      cancel = record(shown, found ? FRESH[0]! : 1, (r) => { setError(null); setRec(r); bump((v) => v + 1); }, setError);
    }, 250);
    return () => { clearTimeout(wait); cancel(); };
  }, [shown, found]);

  const change = useCallback((p: Plan, done: boolean) => {
    setPlan(p);
    if (done && JSON.stringify(p) !== JSON.stringify(settled.current)) { const before = settled.current; setPast((h) => [...h.slice(-49), before]); settled.current = p; }
  }, []);
  const load = (k: string, p: Plan) => { stop.current(); setFinding(null); setFound(null); setShowing("before"); setKey(k); setPlan(p); settled.current = p; setPast([]); setPicked(null); setTool("select"); setView("people"); if (location.hash) history.replaceState(null, "", location.pathname + location.search); };
  const undo = () => { const p = past.at(-1); if (!p) return; setPast(past.slice(0, -1)); settled.current = p; setPlan(p); setPicked(null); };
  const remove = () => {
    if (!picked) return;
    const n = structuredClone(plan);
    if (picked.kind === "wall") n.walls.splice(picked.i, 1);
    else if (picked.kind === "goal") { n.goals = n.goals.filter((g) => g.id !== picked.id); for (const z of n.zones) if (z.goal === picked.id) z.goal = "nearest"; } else n.zones = n.zones.filter((z) => z.id !== picked.id);
    setPicked(null); change(n, true);
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input,select,dialog") || studying) return;
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); remove(); } else if ((e.metaKey || e.ctrlKey) && e.key === "z") { e.preventDefault(); undo(); } else if (e.key === "Escape") { setTool("select"); setPicked(null); }
    };
    window.addEventListener("keydown", on); return () => window.removeEventListener("keydown", on);
  });

  const find = async () => {
    const pool = new Pool(); let halted = false;
    stop.current = () => { halted = true; pool.close(); stop.current = () => {}; };
    setPicked(null); setTool("select"); setPlaying(false); setFinding({ done: 0, total: 1, stage: "Starting", tested: [] });
    try {
      const s = await study(plan, pool.run, (done, total, stage, tested) => setFinding({ done, total, stage, tested: [...tested] }), () => halted);
      if (s && !halted) { setFound(s); setShowing(s.confirm && s.confirm.risk.hi < 0 ? "after" : "before"); }
    } catch (e) { if (!halted) setError(e instanceof Error ? e.message : "The search stopped."); }
    if (!halted) { pool.close(); setFinding(null); }
  };
  const share = async () => {
    const hash = `#p=${encode(plan)}`; history.replaceState(null, "", hash);
    try { await navigator.clipboard.writeText(location.href); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { setError("Copy the address from your browser's address bar to share this plan."); }
  };
  const keep = (f: Fix) => { setFound(null); setShowing("before"); setKey("own"); change(structuredClone(f.plan), true); };
  const scenario = SCENARIOS.find((s) => s.key === key), people = plan.zones.reduce((a, z) => a + z.count, 0);
  const hint = !plan.goals.length || !people ? (plan.goals.length ? "Now add a crowd area with the Crowd tool." : "Start by drawing an exit on the outer edge, then a crowd area.") : TOOLS.find((t) => t.key === tool)!.hint;
  const full = people >= MAX_PEOPLE;

  return (
    <div className="app">
      <header className="top">
        <h1 className="brand" style={{ margin: 0 }}><img src="./favicon.svg" alt="" width="28" height="28" />Bottleneck</h1>
        <nav className="tabs" aria-label="Example venues">{SCENARIOS.map((s) => <button key={s.key} aria-pressed={key === s.key} onClick={() => load(s.key, structuredClone(s.plan))}>{s.plan.name}</button>)}<button aria-pressed={key === "own" || key === "link"} onClick={() => load("own", blank())}>Draw your own</button></nav>
        <div className="end"><button className="btn small" onClick={() => void share()}><Link2 size={16} />{copied ? "Link copied" : "Copy link"}</button><button className="btn small" onClick={() => setAbout(true)}><Info size={16} />How it works</button></div>
      </header>
      <main className="stagearea">
        <div className="canvaswrap">
          <PlanCanvas plan={shown} rec={rec} view={view} tool={tool} picked={picked} mark={found?.best && showing === "after" ? found.best.mark : []} editable={!studying} clock={clock} onPick={setPicked} onPlan={change} onTool={setTool} />
          {!studying && <div className="tools" role="toolbar" aria-label="Drawing tools">
            {TOOLS.map((t) => <button key={t.key} aria-pressed={tool === t.key} aria-label={t.label} disabled={t.key === "area" && full} onClick={() => { setTool(t.key); if (t.key !== "select") setPicked(null); }}><t.icon /><span>{t.label}</span></button>)}<hr />
            <button aria-label="Undo" onClick={undo} disabled={!past.length}><Undo2 /><span>Undo</span></button><button aria-label="Delete" onClick={remove} disabled={!picked}><Trash2 /><span>Delete</span></button>
            {scenario && past.length > 0 && <button aria-label="Reset" onClick={() => load(key, structuredClone(scenario.plan))}><RotateCcw /><span>Reset</span></button>}</div>}
          {error ? <div className="hint bad" role="alert">{error}</div> : hint && !studying && <div className="hint">{hint}</div>}
          <div className="legend"><div className="row" style={{ justifyContent: "space-between" }}><span>People per m²</span><div className="seg" role="group" aria-label="Map view"><button style={{ padding: "2px 9px" }} aria-pressed={view === "people"} onClick={() => setView("people")}>People</button><button style={{ padding: "2px 9px" }} aria-pressed={view === "worst"} disabled={!rec?.done} onClick={() => setView("worst")}>Worst spots</button></div></div><div className="bar" style={{ background: SCALE }} /><div className="ticks"><span>0</span><span>2</span><span>4 tight</span><span>6 danger</span><span>8</span></div></div>
        </div>
        <Timeline rec={rec} version={version} duration={shown.duration} clock={clock} playing={playing} setPlaying={setPlaying} />
      </main>
      <aside className="side" aria-label="Results and settings">
        {!found && scenario && past.length === 0 && <section><h2>{scenario.title}</h2><p className="story">{scenario.story}</p></section>}
        {finding ? <StudyProgress {...finding} cancel={() => { stop.current(); setFinding(null); }} />
          : found ? <StudyResult s={found} showing={showing} setShowing={setShowing} apply={keep} close={() => { setFound(null); setShowing("before"); }} />
            : <>
              {rec?.outcome ? <Results o={rec.outcome} plan={shown} /> : <section><p className="note" role="status">{!error && plan.goals.length > 0 && people > 0 ? `Simulating ${people.toLocaleString("en")} people…` : "Results appear here once people have somewhere to go."}</p></section>}
              {rec?.outcome && <section><h2>What would help most?</h2><p className="story">Tests dozens of single changes, such as wider doors, new exits, barriers and better directions, then checks the winner on new crowds.</p><button className="btn main" style={{ marginTop: 12, width: "100%", minHeight: 44 }} onClick={() => void find()}>Find a fix</button></section>}
              <Editor plan={plan} picked={picked} onPlan={change} onPick={setPicked} />
            </>}
        <p className="foot">A learning tool. It can't certify that a venue is safe. <button className="link" onClick={() => setAbout(true)}>See how accurate it is</button></p>
      </aside>
      {about && <About close={() => setAbout(false)} />}
    </div>
  );
}
