import { useRef, useState } from "react"; import { Link } from "wouter"; import { ArrowLeft, Download, FileUp, Plus, X } from "lucide-react";
import { api, refresh, s, toast, useGet, type Any } from "./lib.tsx"; import { Do, Head, Load, toPaise } from "./ui.tsx"; import { sendRaw } from "./files.tsx"; import { csv } from "./sheet.tsx"; import "./kpis.css";

const PERIOD: [string, string][] = [["week", "Each week"], ["month", "Each month"], ["quarter", "Each quarter"], ["year", "Each year"]];
type Line = { key: string; dept: string; person_id: string; metric: string | null; label: string; text: string; period: string; was: string | null };
const show = (target: number, unit?: string) => unit === "money" ? (target / 100).toLocaleString("en-IN") : String(target);
const stored = (l: Line, unit?: string) => (unit === "money" ? toPaise(l.text) : Number(l.text.replace(/,/g, "")));
let n = 0; const key = () => "k" + ++n;

export default function Kpis() {
  const q = useGet("/kpis/board");
  return <><Link href="/calendar" className="kp-back"><ArrowLeft />Calendar</Link><Head title="Set KPIs" sub="Targets for every department head on one page. Upload a sheet or type them in." /><Load q={q}>{(d) => <Board depts={d.depts} />}</Load></>;
}
function Board({ depts }: { depts: Any[] }) {
  const unitOf = (l: Line) => depts.find((d) => d.code === l.dept)?.metrics.find((m: Any) => m.id === l.metric)?.unit as string | undefined;
  const start = (): Line[] => depts.flatMap((d) => d.current.map((k: Any) => { const unit = d.metrics.find((m: Any) => m.id === k.metric)?.unit, text = show(k.target, unit); return { key: key(), dept: d.code, person_id: k.person_id, metric: k.metric, label: "", text, period: k.period, was: text }; }));
  const [lines, set] = useState<Line[]>(start), [left, setLeft] = useState<Any[]>([]), [e, err] = useState(""), [busy, wait] = useState(false), [over, drag] = useState(false), file = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState<string[]>([]), changed = lines.filter((l) => l.text.trim() !== "" && l.text !== l.was);
  const put = (k: string, b: Partial<Line>) => { err(""); set((all) => all.map((l) => (l.key === k ? { ...l, ...b } : l))); };
  const template = () => csv("skilido-kpis", ["Department", "Responsible", "KPI", "Target", "Measured each"], depts.flatMap((d) => d.metrics.map((m: Any) => { const k = d.current.find((x: Any) => x.metric === m.id && x.person_id === d.head_id); return [d.name, d.head || "", m.label, k ? show(k.target, m.unit) : "", k?.period || "month"]; })));
  const read = async (f: File) => {
    wait(true); err("");
    try {
      const g = await sendRaw("/kpis/read", f), bad = g.rows.filter((r: Any) => r.problem);
      set((all) => { const next = [...all]; for (const r of g.rows.filter((x: Any) => !x.problem)) { const unit = depts.find((d) => d.code === r.dept)?.metrics.find((m: Any) => m.id === r.metric)?.unit, text = show(r.target, unit), at = next.findIndex((l) => l.person_id === r.person_id && l.period === r.period && (r.metric ? l.metric === r.metric : !l.metric && l.label.toLowerCase() === r.label.toLowerCase())); if (at >= 0) next[at] = { ...next[at], text }; else next.push({ key: key(), dept: r.dept, person_id: r.person_id, metric: r.metric, label: r.metric ? "" : r.label, text, period: r.period, was: null }); } return next; });
      setLeft(bad); toast(`${s(g.rows.length - bad.length, "target")} read from the sheet. Check them, then save.`);
    } catch (z: any) { err(z.message); }
    wait(false);
  };
  const save = async () => {
    try {
      const g = await api("/kpis/save", { rows: changed.map((l) => ({ dept: l.dept, person_id: l.person_id, metric: l.metric, label: l.label, period: l.period, target: stored(l, unitOf(l)) })) });
      refresh(); setLeft([]); set((all) => all.map((l) => (l.text.trim() ? { ...l, was: l.text } : l)));
      toast([g.set ? `${s(g.set, "target")} set` : "", g.tasks ? `${s(g.tasks, "task")} saved` : "", !g.set && !g.tasks ? "Nothing had changed" : ""].filter(Boolean).join(", "));
    } catch (z: any) { err(z.message); throw z; }
  };
  return <>
    <div className={"kp-drop" + (over ? " over" : "")} onDragOver={(x) => { x.preventDefault(); drag(true); }} onDragLeave={() => drag(false)} onDrop={(x) => { x.preventDefault(); drag(false); const f = x.dataTransfer.files[0]; if (f) void read(f); }}>
      <div className="grow"><h2>Upload all targets at once</h2><p className="soft small">Download the sheet, which already lists each head and their KPIs. Fill in the Target column and upload it. Excel, CSV or Word.</p></div>
      <div className="row wrap"><button type="button" className="btn" onClick={template}><Download />Download sheet</button><button type="button" className="btn p" disabled={busy} onClick={() => file.current?.click()}><FileUp />{busy ? "Reading…" : "Upload targets"}</button><input ref={file} type="file" className="vh" accept=".xlsx,.csv,.txt,.docx" tabIndex={-1} aria-label="Targets file" onChange={(x) => { const f = x.target.files?.[0]; if (f) void read(f); x.target.value = ""; }} /></div>
    </div>
    {!!left.length && <div className="note kp-left" role="alert"><b>{s(left.length, "row")} not read</b>{left.slice(0, 8).map((r) => <p key={r.n}>Row {r.n}, {r.label}: {r.problem}</p>)}</div>}
    <div className="kp-grid">{depts.map((d) => { const all = lines.filter((l) => l.dept === d.code), team = all.filter((l) => l.person_id !== d.head_id), more = open.includes(d.code), mine = [...all.filter((l) => l.person_id === d.head_id), ...(more ? team : team.filter((l) => l.text !== l.was))]; return <section className="list kp-card" key={d.code} aria-label={d.name}>
      <header><h3>{d.name}</h3><span className="soft small">{d.head || "No head yet"}</span></header>
      {mine.map((l) => { const unit = unitOf(l), who = d.people.find((p: Any) => p.id === l.person_id)?.name; return <div className={"kp-line" + (l.text !== l.was && l.text.trim() ? " new" : "")} key={l.key}>
        <div className="kp-what">{l.was != null || !l.metric && l.label ? <span className="kp-name">{d.metrics.find((m: Any) => m.id === l.metric)?.label || l.label}</span> : <select className="in" aria-label="KPI" value={l.metric || ""} onChange={(x) => put(l.key, { metric: x.target.value || null, text: "" })}><option value="">Choose a KPI</option>{d.metrics.map((m: Any) => <option key={m.id} value={m.id}>{m.label}</option>)}</select>}
          <span className="tiny faint">{[who && who !== d.head ? who : "", !l.metric && l.label ? "Saved as a task; the owner records the result" : ""].filter(Boolean).join(". ")}</span></div>
        <label className="kp-num"><span className="vh">Target</span>{unit === "money" && <i>₹</i>}<input className="in num" inputMode="decimal" placeholder="Target" value={l.text} onChange={(x) => put(l.key, { text: x.target.value })} />{unit === "pct" && <i>%</i>}</label>
        <select className="in kp-per" aria-label="How often" value={l.period} disabled={l.was != null} onChange={(x) => put(l.key, { period: x.target.value })}>{PERIOD.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
        {l.was == null ? <button type="button" className="btn q i" aria-label="Remove" onClick={() => set((all) => all.filter((y) => y.key !== l.key))}><X /></button> : <span className="kp-gap" />}
      </div>; })}
      {!!team.length && <button type="button" className="kp-add kp-team" aria-expanded={more} onClick={() => setOpen((o) => (more ? o.filter((c) => c !== d.code) : [...o, d.code]))}>{more ? "Hide team targets" : `Show ${s(team.length, "team target")}`}</button>}
      <button type="button" className="kp-add" disabled={!d.head_id} onClick={() => set((all) => [...all, { key: key(), dept: d.code, person_id: d.head_id, metric: null, label: "", text: "", period: "month", was: null }])}><Plus />Add a KPI</button>
    </section>; })}</div>
    <div className={"kp-bar" + (changed.length || e ? " on" : "")} role="status"><span className="grow">{e ? <span className="bad">{e}</span> : changed.length ? `${s(changed.length, "change")} not saved yet` : ""}</span>{!!changed.length && <><button type="button" className="btn q" onClick={() => { set(start()); setLeft([]); err(""); }}>Discard</button><Do cls="btn p" run={save}>{`Save ${s(changed.length, "target")}`}</Do></>}</div>
  </>;
}
