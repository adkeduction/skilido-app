// The Operations command centre: the overview, the work handed to departments, and the proof and check on each piece.
import { useState, type ReactNode } from "react"; import { Check, Plus, RotateCcw } from "lucide-react";
import { api, day, refresh, s, toast, useBoot, useGet, type Any } from "./lib.tsx"; import { Do, Due, Empty, FormModal, Load, Pill, Seg, useGo, useParam } from "./ui.tsx"; import { FileField, Files } from "./files.tsx";
import { NeedsToday } from "./operations.tsx";
import "./opsdesk.css";

const TONE: Any = { green: "ok", yellow: "warn", red: "bad", grey: "" }, HEALTH: Any = { red: "At risk", yellow: "Needs attention", green: "Healthy", grey: "Not enough data" };
export const STATE: Record<string, [string, string]> = { late: ["bad", "Late"], new: ["", "Not started"], working: ["accent", "In progress"], waiting: ["warn", "Waiting"], check: ["warn", "To check"], closed: ["ok", "Checked"] };

/** Asks what still needs doing before finished work goes back to its department. */
function SendBack({ kind, id, close }: { kind: string; id: string; close: () => void }) {
  return <FormModal title="Send it back" go="Reopen" fields={{ reason: { t: "long", label: "What still needs doing", req: true } }} close={close}
    send={async (v) => { await api(`/ops/tasks/${kind}/${id}/reopen`, v); toast("Reopened"); refresh(); }} />;
}
const accept = async (kind: string, id: string) => { try { await api(`/ops/tasks/${kind}/${id}/verify`, {}); toast("Checked and closed"); refresh(); } catch (e: any) { toast(e.message, true); } };

/** In an issue's or task's side panel: the proof, who checked it, and the two answers to finished work. */
export function Proof({ kind, id }: { kind: string; id: string }) {
  const q = useGet<Any>("/proof/", `${kind}/${id}`), [ids, set] = useState<string[]>([]), [back, setBack] = useState(false), d = q.data;
  if (!d) return null;
  return <section className="od-proof" aria-label="Proof of completion"><h3>Proof of completion</h3>
    {d.files.length ? <Files list={d.files} pics /> : <p className="soft small">Nothing attached yet.</p>}
    {d.canAdd && <><FileField key={d.files.length} set={set} label="Attach a photo or document" />{ids.length > 0 && <Do cls="btn s" run={async () => { await api(`/proof/${kind}/${id}`, { files: ids }); set([]); refresh(); toast("Proof attached"); }}>Attach</Do>}</>}
    {d.verified && <p className="od-ok"><Check aria-hidden />Checked by {d.verified.name} on {day(d.verified.at)}</p>}
    {d.canCheck && <div className="od-answer"><button type="button" className="btn yes" onClick={() => accept(kind, id)}><Check aria-hidden />Accept and close</button><button type="button" className="btn" onClick={() => setBack(true)}><RotateCcw aria-hidden />Send back</button></div>}
    {back && <SendBack kind={kind} id={id} close={() => setBack(false)} />}
  </section>;
}

export function Assign({ school, close }: { school?: string; close: () => void }) {
  const b = useBoot(), f = b.kinds.issue.f, depts = ["OPS", "LND", "LOGI", "TECH", "FIN", "MKT", "SALES", "HR"].map((c) => [c, b.depts.find((d: Any) => d.code === c)?.name || c]);
  return <FormModal title="Assign work to a department" go="Assign" close={close} init={school ? { school_id: school } : {}} more={["severity", "detail"]}
    fields={{ title: { t: "text", label: "What needs doing", req: true }, ...(school ? {} : { school_id: { ...f.school_id, req: true } }), dept: { t: "select", label: "Department", o: depts, req: true, list: true }, due_on: { t: "date", label: "Needed by", req: true }, severity: f.severity, detail: f.detail }}
    send={async (v) => { await api("/ops/tasks", { ...v, school_id: v.school_id || school }); toast("Assigned"); refresh(); }} />;
}

const VIEWS: [string, string][] = [["open", "Open"], ["late", "Late"], ["check", "To check"], ["closed", "Closed"]];
const inView = (r: Any, v: string) => (v === "open" ? !r.closed_at : r.state === v);
/** One piece of department work: what, for which school, whose, by when, what came back, and the next press. */
export function WorkRow({ r, depts, school = true }: { r: Any; depts: Any[]; school?: boolean }) {
  const go = useGo(), [back, setBack] = useState(false), open = () => go(`?r=${r.kind}:${r.id}`), name = depts.find((d: Any) => d.code === r.dept)?.name || r.dept;
  return <li data-tone={r.state === "late" || r.priority === "Critical" && !r.closed_at ? "bad" : r.state === "check" || r.state === "waiting" ? "warn" : r.state === "closed" ? "done" : ""}>
    <div className="od-what"><button type="button" className="ol-open" onClick={open}><b>{r.title}</b><small>{[school && r.school, name, r.owner || "Nobody", r.priority && r.priority !== "Normal" && r.priority].filter(Boolean).join(", ")}</small></button>
      {r.closed_at && r.resolution && <p className="od-said">{r.resolution}</p>}{r.files.length > 0 && <Files list={r.files} />}</div>
    <span className="od-when"><Pill t={STATE[r.state][0]}>{r.state === "late" ? `${s(r.late, "day")} late` : STATE[r.state][1]}</Pill>{!r.closed_at && r.due_on && r.state !== "late" && <Due d={r.due_on} />}</span>
    <span className="od-do">{r.state === "check" ? <><button type="button" className="btn s yes" onClick={() => accept(r.kind, r.id)}><Check aria-hidden />Accept</button><button type="button" className="btn s" onClick={() => setBack(true)}>Send back</button></> : <button type="button" className="btn q s" onClick={open}>Open</button>}</span>
    {back && <SendBack kind={r.kind} id={r.id} close={() => setBack(false)} />}
  </li>;
}

/** Everything Operations is waiting on from every department. */
export function OpsTasks() {
  const b = useBoot(), q = useGet<Any>("/ops/tasks"), [view, setView] = useParam("show", "open"), [dept, setDept] = useParam("dept"), [find, setFind] = useState(""), [add, setAdd] = useState(false), want = find.trim().toLowerCase();
  return <Load q={q} n={6}>{(d) => {
    const mine = d.rows.filter((r: Any) => (!dept || r.dept === dept) && (!want || `${r.title} ${r.school || ""} ${r.owner || ""}`.toLowerCase().includes(want))), rows = mine.filter((r: Any) => inView(r, view));
    return <>
      <div className="ol-bar"><Seg label="Show" v={view} set={setView} o={VIEWS.map(([k, l]) => { const n = mine.filter((r: Any) => inView(r, k)).length; return [k, k !== "closed" && n ? `${l} ${n}` : l] as [string, string]; })} />
        <select className="in" aria-label="Department" value={dept} onChange={(e) => setDept(e.target.value)}><option value="">All departments</option>{b.depts.map((x: Any) => <option key={x.code} value={x.code}>{x.name}</option>)}</select>
        <input type="search" className="in" aria-label="Find work" placeholder="Find by school or title" value={find} onChange={(e) => setFind(e.target.value)} />
        <span className="grow" />{b.kinds.issue?.create && <button type="button" className="btn p" onClick={() => setAdd(true)}><Plus aria-hidden />Assign work</button>}</div>
      {rows.length ? <ul className="od-list">{rows.map((r: Any) => <WorkRow key={r.id} r={r} depts={b.depts} />)}</ul>
        : <div className="list"><Empty>{view === "check" ? "Nothing is waiting to be checked." : view === "late" ? "Nothing is past its date." : want ? `Nothing matches “${find.trim()}”.` : "No work here. Assign some to a department."}</Empty></div>}
      {add && <Assign close={() => setAdd(false)} />}
    </>;
  }}</Load>;
}

const Stat = ({ label, v, sub, bad, go, children }: { label: string; v: ReactNode; sub: ReactNode; bad?: boolean; go: () => void; children?: ReactNode }) => <button type="button" className="od-stat" onClick={go}><span>{label}</span><b className={"num" + (bad ? " bad" : "")}>{v}</b><small>{sub}</small>{children}</button>;

/** How every school and department stands, with what needs a person today first. */
export function OpsHome() {
  const q = useGet<Any>("/ops/command"), go = useGo(), [add, setAdd] = useState(false), b = useBoot();
  return <>
    <NeedsToday />
    <Load q={q} n={6}>{(d) => { const h = d.health, rated = h.green + h.yellow + h.red + h.grey || 1, sv = d.service, ob = d.onboarding; return <>
      <div className="od-stats">
        <Stat label="Active schools" v={d.schools.live + d.schools.onboarding} sub={`${d.schools.onboarding} onboarding, ${d.schools.renewing} renewing in 90 days`} go={() => go("/w/OPS/launch")} />
        <Stat label="Onboarding steps done" v={ob.steps ? `${Math.round((100 * ob.done) / ob.steps)}%` : "–"} sub={ob.late ? `${s(ob.late, "step")} late` : "Nothing late"} go={() => go("/w/OPS/launch?show=onboarding")}>
          <i className="od-bar" aria-hidden><i style={{ width: `${ob.steps ? (100 * ob.done) / ob.steps : 0}%` }} /></i></Stat>
        <Stat label="Services this month" v={`${sv.done} of ${sv.month}`} sub={sv.late ? `${sv.late} past their date` : "Nothing past its date"} go={() => go("/w/OPS/delivery")}>
          <i className="od-bar" aria-hidden><i style={{ width: `${sv.month ? (100 * sv.done) / sv.month : 0}%` }} /></i></Stat>
        <Stat label="Department work open" v={d.work.open} bad={d.work.late > 0} sub={`${d.work.late} late, ${d.work.check} to check`} go={() => go("/w/OPS/issue" + (d.work.check && !d.work.late ? "?show=check" : ""))} />
      </div>
      <section className="od-card" aria-label="Relationship health"><header><h2>Relationship health</h2></header>
        <div className="od-rag" role="img" aria-label={Object.keys(HEALTH).map((k) => `${HEALTH[k]} ${h[k]}`).join(", ")}>{["red", "yellow", "green", "grey"].map((k) => h[k] > 0 && <i key={k} data-t={k} style={{ flexGrow: h[k] / rated }} />)}</div>
        <ul className="od-key">{["red", "yellow", "green", "grey"].map((k) => <li key={k} data-t={k}><b className="num">{h[k]}</b>{HEALTH[k]}</li>)}</ul>
        {d.watch.length > 0 && <ul className="od-watch">{d.watch.map((x: Any) => <li key={x.id}><button type="button" onClick={() => go(`?r=school:${x.id}`)}><span><b>{x.name}</b><small>{x.why.join(", ") || x.city}</small></span><Pill t={TONE[x.tone]}>{HEALTH[x.tone]}</Pill></button></li>)}</ul>}
      </section>
      <section className="od-card" aria-label="Departments"><header><h2>Departments</h2>{b.kinds.issue?.create && <button type="button" className="btn s" onClick={() => setAdd(true)}><Plus aria-hidden />Assign work</button>}</header>
        <div className="od-scroll"><table className="od-table"><thead><tr><th scope="col">Department</th><th scope="col">Services on time</th><th scope="col">Late services</th><th scope="col">Open work</th><th scope="col">Late work</th><th scope="col">To check</th></tr></thead>
          <tbody>{d.depts.map((x: Any) => <tr key={x.code}>
            <th scope="row"><button type="button" onClick={() => go(`/w/OPS/issue?dept=${x.code}`)}><b>{x.name}</b><small>{x.head || "No head yet"}</small></button></th>
            <td>{x.onTime == null ? <span className="faint">Nothing due yet</span> : <span className="od-meter" data-t={x.onTime >= 90 ? "green" : x.onTime >= 70 ? "yellow" : "red"}><i aria-hidden><i style={{ width: `${x.onTime}%` }} /></i><span className="num">{x.onTime}%</span></span>}</td>
            <td className={"num" + (x.late ? " bad" : "")}>{x.late}</td><td className="num">{x.open}</td><td className={"num" + (x.overdue ? " bad" : "")}>{x.overdue}</td><td className="num">{x.check}</td></tr>)}</tbody></table></div>
      </section>
    </>; }}</Load>
    {add && <Assign close={() => setAdd(false)} />}
  </>;
}
