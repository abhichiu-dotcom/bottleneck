import { useEffect, useRef } from "react";
import data from "../sim/validation.json";

export function About({ close }: { close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const off = data.doors.map((d) => Math.abs(d.model / d.measured - 1));
  return (
    <dialog ref={ref} onClose={close} onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}>
      <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap", alignItems: "start" }}><h2>How it works, and how far to trust it</h2><button className="btn small" onClick={() => ref.current?.close()}>Close</button></div>
      <p><b>This is a learning tool. It can't certify that a venue is safe.</b> For a real event, use qualified crowd-safety professionals and your local rules.</p>
      <h3>The people</h3>
      <p>Everyone is simulated separately, 100 times a second. Each person knows the quickest walk to their destination, matches their pace to the space ahead, and pushes back when squeezed. Contact between bodies follows Helbing, Farkas and Vicsek's 2000 model of escape panic. The jams, lanes and waves you see aren't scripted.</p>
      <h3>What “danger” means here</h3>
      <p>Red starts at 6 people per square metre, averaged over about a square metre. Around that point, crowd researchers say people are packed too tightly to choose where they go. Real risk also depends on things this leaves out, such as falls, slopes, stairs, heat and health.</p>
      <h3>How the fix is chosen</h3>
      <p>Each change is tried on the same simulated people as the original plan, so differences come from the change and not from who turned up. The best six are tried on more crowds. The winner is then judged on eight new crowds that had no part in choosing it, because the best of many always looks better than it really is. If the improvement could be luck, the app says so.</p>
      <h3>Checked against real measurements</h3>
      <p>People walking through a narrowing, compared with laboratory experiments with up to 250 people. Across these widths the flow is off by {Math.round(Math.min(...off) * 100)}% to {Math.round(Math.max(...off) * 100)}%.</p>
      <div className="tablewrap"><table><thead><tr><th>Door width</th><th>People per second, model</th><th>Measured</th><th>Queue density, model</th><th>Measured</th></tr></thead><tbody>{data.doors.map((d) => <tr key={d.width}><td>{d.width.toFixed(1)} m</td><td>{d.model.toFixed(2)}</td><td>{d.measured.toFixed(2)}</td><td>{d.queue.toFixed(1)}</td><td>{d.queueMeasured?.toFixed(1) ?? "–"}</td></tr>)}</tbody></table></div>
      <p>Walking speed is right in open space, but people walk too fast in moderately dense moving crowds:</p>
      <div className="tablewrap"><table><thead><tr><th>People per m²</th><th>Speed, model</th><th>Reference curve</th></tr></thead><tbody>{data.speeds.map((d) => <tr key={d.density}><td>{d.density.toFixed(1)}</td><td>{d.model.toFixed(2)} m/s</td><td>{d.reference.toFixed(2)} m/s</td></tr>)}</tbody></table></div>
      <h3>What it leaves out</h3>
      <ul><li>Falls, injuries, stairs, slopes, wheelchairs, children and groups who stay together.</li><li>People changing their minds when a queue looks long.</li><li>Two changes at once. It tests one at a time.</li></ul>
      <h3>Sources</h3>
      <ul><li><a href="https://arxiv.org/abs/cond-mat/0009448">Helbing, Farkas and Vicsek (2000), Simulating dynamical features of escape panic</a></li><li><a href="https://arxiv.org/abs/0911.4350">An experimental study of pedestrian congestions: influence of bottleneck width and length</a></li><li>Weidmann (1993), speed and density curve, as given in the <a href="https://journals.open.tudelft.nl/ejtir/article/download/4235/4136">European Journal of Transport and Infrastructure Research</a></li></ul>
      <p style={{ marginTop: 18 }}><a href="https://github.com/abhichiu-dotcom/bottleneck">Source code on GitHub</a></p>
    </dialog>
  );
}
