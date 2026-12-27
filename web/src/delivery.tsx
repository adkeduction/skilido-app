// The delivery plan and school health: what is promised to each live school, what is late, and who needs attention.
import { useState } from "react";
import { FileField, Files } from "./files.tsx";
import { api, day, iso, refresh, toast, useGet } from "./lib.tsx";
import { Empty, Field, Head, Load, Modal, Pill, useGo, useParam } from "./ui.tsx";
import "./srm.css";

type Any = any;
const soon = () => iso(new Date(Date.now() + 14 * 864e5));
const TONE: Any = { green: ["ok", "Healthy"], yellow: ["warn", "Needs attention"], red: ["bad", "At risk"], grey: ["", "Not enough information"] };
export const HealthPill = ({ tone }: { tone: string }) => <Pill t={TONE[tone][0]}>{TONE[tone][1]}</Pill>;
const STATE: Any = { planned: "Not started", doing: "In progress", done: "Done", skipped: "Dropped" };

/** The health block on a school's page: one verdict, then each measure it came from. */
export function Health({ h }: { h: Any }) {
  const value = (f: Any) => f.value == null ? "No data yet" : f.key === "renewal" ? (f.value < 0 ? `${-f.value} days overdue` : `${f.value} days left`) : `${f.value} ${f.unit}`;
  return <section className="sect"><header><h2>Relationship health</h2><span className="acts"><HealthPill tone={h.tone} /></span></header>
    <dl className="hl">{h.factors.map((f: Any) => <div key={f.key} className={"hl-" + f.tone}><dt>{f.label}</dt><dd>{value(f)}<span className="sr">, {TONE[f.tone][1]}</span></dd></div>)}</dl></section>;
}

/** Delivery tasks in date order, each opening in place. Used on the plan page and on a school's page. */
export function DeliveryList({ rows, school, open: first }: { rows: Any[]; school?: boolean; open?: string }) {
  const [open, set] = useState(first || "");
  return <div className="steps">{rows.map((x) => {
    const done = x.stage === "done" || x.stage === "skipped", late = !done && x.planned_on < iso();
    return <div key={x.id}><div className="step"><span className={"dl-dot " + (done ? "ok" : late ? "bad" : x.planned_on <= soon() ? "warn" : "")} aria-hidden="true" />
      <button type="button" className="grow step-open" aria-expanded={open === x.id} onClick={() => set(open === x.id ? "" : x.id)}><span className={done ? "soft" : ""}>{x.title}</span>
        <span className="small faint">{[school && x.school, x.programme, x.owner || "Nobody", x.waiting && !done ? `after “${x.waits_for}”` : "", x.stage === "doing" ? "in progress" : "", x.stage === "skipped" ? "dropped" : "", late && x.delay_reason ? `late: ${x.delay_reason}` : ""].filter(Boolean).join(", ")}</span></button>
      <span className="small"><Pill t={done ? "" : late ? "bad" : x.planned_on <= soon() ? "warn" : ""}>{done ? day(x.done_on) : day(x.planned_on)}</Pill></span></div>
      {open === x.id && <Detail x={x} close={() => set("")} />}</div>;
  })}</div>;
}
function Detail({ x, close }: { x: Any; close: () => void }) {
  const [v, set] = useState<Any>({ stage: x.stage, owner_id: x.owner_id, planned_on: x.planned_on, delay_reason: x.delay_reason, note: x.note }), [add, setAdd] = useState<string[]>([]), [e, err] = useState(""), [busy, setBusy] = useState(false), put = (k: string) => (n: any) => set((o: Any) => ({ ...o, [k]: n ?? "" }));
  if (!x.can) return <div className="step-more">{x.note && <p className="small">{x.note}</p>}{!!x.files.length && <Files list={x.files} />}<p className="small soft">{STATE[x.stage]}.</p></div>;
  const save = async () => { err(""); setBusy(true); try { const change = Object.fromEntries(Object.entries(v).filter(([k, val]) => String(val ?? "") !== String(x[k] ?? ""))); await api(`/delivery/${x.id}`, { ...change, ...(add.length ? { files: add } : {}) }); refresh(); toast("Saved"); close(); } catch (z: any) { err(z.message); } finally { setBusy(false); } };
  const states = ["planned", "doing", "done", ...(x.manage ? ["skipped"] : [])].map((k) => [k, STATE[k]]);
  return <div className="step-more">
    <div className="pr-grid"><Field f={{ t: "select", label: "Status", req: true, o: states }} v={v.stage} set={put("stage")} />{x.manage && <><Field f={{ t: "person", label: "Who does it", req: true }} v={v.owner_id} set={put("owner_id")} /><Field f={{ t: "date", label: "Planned for", req: true }} v={v.planned_on} set={put("planned_on")} /></>}</div>
    {(x.planned_on < iso() || v.delay_reason) && x.stage !== "done" && <Field f={{ t: "text", label: "Why is it late?" }} v={v.delay_reason} set={put("delay_reason")} />}
    <Field f={{ t: "text", label: v.stage === "skipped" ? "Why is it being dropped?" : "Note" }} v={v.note} set={put("note")} />
    {!!x.files.length && <Files list={x.files} />}<FileField set={setAdd} label={x.needs_proof ? "Add proof (needed to finish)" : "Add a document or photo"} />
    {e && <p className="err" role="alert">{e}</p>}<div className="row"><span className="grow" /><button type="button" className="btn q s" onClick={close}>Cancel</button><button type="button" className="btn p s" disabled={busy} onClick={save}>Save</button></div>
  </div>;
}

/** A school's own plan, with the button that writes it. */
export function SchoolPlan({ id, rows, can }: { id: string; rows: Any[]; can: boolean }) {
  const [all, set] = useState(false), [busy, setBusy] = useState(false), open = rows.filter((x) => x.stage === "planned" || x.stage === "doing"), show = all ? rows : open.slice(0, 8);
  const make = async () => { setBusy(true); try { const r = await api("/delivery/plan", { school_id: id }); refresh(); toast(r.made ? `${r.made} tasks added to the plan` : "The plan is already complete"); } catch (z: any) { toast(z.message); } finally { setBusy(false); } };
  if (!rows.length && !can) return null;
  return <section className="sect"><header><h2>Delivery plan</h2><span className="n small">{rows.length ? `${rows.filter((x) => x.stage === "done").length} of ${rows.length} done` : ""}</span>{can && <span className="acts"><button className="btn s" disabled={busy} onClick={make}>{rows.length ? "Add missing tasks" : "Make the plan"}</button></span>}</header>
    {!rows.length && <p className="small soft">No plan yet. It is written from the delivery templates for each active programme.</p>}
    {!!show.length && <DeliveryList rows={show} />}
    {rows.length > show.length || all ? <button className="btn q s" onClick={() => set(!all)}>{all ? "Show what's open" : `Show all ${rows.length}`}</button> : null}</section>;
}

export default function Delivery({ dept }: { /** Only this department's share of the school year. */ dept?: string }) {
  const [f, setF] = useState("soon"), [pick] = useParam("d"), [edit, setEdit] = useState<"" | "plan" | "health">(""), go = useGo();
  const q = useGet<Any>(pick ? `/delivery?id=${pick}` : `/delivery?filter=${f}${dept ? `&dept=${dept}` : ""}`), h = useGet<Any>("/health/schools"), attention: Any[] = h.data?.rows.filter((r: Any) => r.tone === "red" || r.tone === "yellow") || [], manage = q.data?.can.manage;
  return <>{!dept && <Head title="Delivery" />}
    <div className="row wrap" style={{ marginBottom: 12 }}>{!pick && <select className="in" style={{ width: "auto" }} aria-label="Which work" value={f} onChange={(z) => setF(z.target.value)}><option value="soon">Due in 30 days</option><option value="late">Overdue</option><option value="all">Everything open</option><option value="done">Finished</option></select>}
      {pick && <button className="btn s" onClick={() => go("/delivery")}>Show all work</button>}<span className="grow" />{manage && !dept && <><button className="btn s" onClick={() => setEdit("plan")}>Delivery templates</button><button className="btn s" onClick={() => setEdit("health")}>Health rules</button></>}</div>
    {!!attention.length && !pick && !dept && <section className="sect"><header><h2>Schools needing attention</h2><span className="n small">{attention.length}</span></header><div className="list">{attention.slice(0, 8).map((r: Any) => <button key={r.id} className="item go" onClick={() => go(`?r=school:${r.id}`)}><span className="grow"><span className="ttl">{r.name}</span><span className="sub">{r.why.slice(0, 2).join(", ")}{r.owner ? `. With ${r.owner}` : ""}</span></span><HealthPill tone={r.tone} /></button>)}</div></section>}
    <Load q={q}>{(d) => <section className="sect"><header><h2>Work to deliver</h2><span className="n small">{d.count.late} overdue, {d.count.soon} due in 30 days</span></header>
      {d.rows.length ? <DeliveryList key={f + pick} rows={d.rows} school open={pick} /> : <Empty>{d.on ? "Nothing matches this view." : "The delivery plan is not switched on yet. Check the templates, then switch it on."}</Empty>}</section>}</Load>
    {edit === "plan" && <Templates close={() => setEdit("")} />}{edit === "health" && <Rules close={() => setEdit("")} />}</>;
}

function Templates({ close }: { close: () => void }) {
  const q = useGet<Any>("/delivery/templates");
  return <Modal big title="Delivery templates" close={close}>{q.data ? <Editor d={q.data} close={close} /> : <div className="db"><p className="soft">Loading</p></div>}</Modal>;
}
function Editor({ d, close }: { d: Any; close: () => void }) {
  const [L, set] = useState<Any[]>(d.rows), [on, setOn] = useState<boolean>(d.on), [prog, setProg] = useState(d.programmes[0]), [e, err] = useState(""), ed = (x: Any, c: Any) => set(L.map((y) => (y === x ? { ...y, ...c } : y)));
  const save = () => api("/delivery/templates", { rows: L, on }).then(() => { refresh(); toast("Saved"); close(); }).catch((z: any) => err(z.message)), shown = L.filter((x) => x.programme === prog);
  return <><div className="db pr"><p className="soft">These start from the Skilido services and implementation calendar. Changes apply to plans made from now on.</p>
    <label className="row"><input type="checkbox" checked={on} onChange={(z) => setOn(z.target.checked)} />Make a plan automatically when a school goes live</label>
    <div className="row wrap" role="group" aria-label="Programme">{d.programmes.map((p: string) => <button key={p} type="button" className={"btn s" + (p === prog ? " p" : " q")} aria-pressed={p === prog} onClick={() => setProg(p)}>{p}</button>)}</div>
    {shown.map((x) => <div className="tp" key={L.indexOf(x)}>
      <input className="in tp-name" aria-label="Task" value={x.title} onChange={(z) => ed(x, { title: z.target.value })} />
      <label>Type<select className="in" value={x.kind} onChange={(z) => ed(x, { kind: z.target.value })}>{d.kinds.map((k: string) => <option key={k}>{k}</option>)}</select></label>
      <label>Department<select className="in" value={x.dept} onChange={(z) => ed(x, { dept: z.target.value })}>{["OPS", "LND", "LOGI", "SALES", "TECH", "MKT", "FIN", "HR"].map((k) => <option key={k} value={k}>{DEPT[k]}</option>)}</select></label>
      <label>From<select className="in" value={x.m_from ?? ""} onChange={(z) => ed(x, z.target.value === "" ? { m_from: null, m_to: null } : { m_from: +z.target.value, m_to: Math.max(+z.target.value, x.m_to ?? +z.target.value), start_day: 0, times: 1, every_days: x.every_days ? 30 : 0 })}><option value="">Days after go-live</option>{MONTHS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      {x.m_from != null ? <><label>Until<select className="in" value={x.m_to ?? x.m_from} onChange={(z) => ed(x, { m_to: +z.target.value })}>{MONTHS.filter(([v]) => v >= x.m_from).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label className="row"><input type="checkbox" checked={!!x.every_days} onChange={(z) => ed(x, { every_days: z.target.checked ? 30 : 0 })} />Every month</label></>
        : <><label>First on day<input className="in" inputMode="numeric" value={x.start_day} onChange={(z) => ed(x, { start_day: z.target.value })} /></label>
          <label>Times<input className="in" inputMode="numeric" value={x.times} onChange={(z) => ed(x, { times: z.target.value })} /></label>
          <label>Days between<input className="in" inputMode="numeric" value={x.every_days} onChange={(z) => ed(x, { every_days: z.target.value })} /></label></>}
      <label>Waits for<select className="in" value={x.after_title} onChange={(z) => ed(x, { after_title: z.target.value })}><option value="">Nothing</option>{L.filter((y) => y !== x && (y.programme === x.programme || y.programme === d.programmes[0])).map((y) => <option key={L.indexOf(y)} value={y.title}>{y.title}</option>)}</select></label>
      <label className="row"><input type="checkbox" checked={!!x.needs_proof} onChange={(z) => ed(x, { needs_proof: z.target.checked })} />Needs proof</label>
      <button type="button" className="btn q s" onClick={() => set(L.filter((y) => y !== x))}>Remove</button></div>)}
    <div><button type="button" className="btn s" onClick={() => set([...L, { programme: prog, title: "", kind: "Milestone", dept: "OPS", m_from: 1, m_to: 1, lane: "other", start_day: 0, times: 1, every_days: 0, after_title: "", needs_proof: true }])}>Add a task for {prog}</button></div></div>
    <div className="df">{e && <span className="err grow" role="alert">{e}</span>}<button className="btn q x-cancel" onClick={close}>Cancel</button><button className="btn p" onClick={save}>Save</button></div></>;
}
const MONTHS: [number, string][] = [[-6, "Before the year (Dec–Apr)"], [-1, "May"], [0, "June"], [1, "July"], [2, "August"], [3, "September"], [4, "October"], [5, "November"], [6, "December"], [7, "January"], [8, "February"], [9, "March"], [10, "April"]];
const DEPT: Any = { OPS: "Operations", LND: "Learning & Development", LOGI: "Logistics", SALES: "Sales", TECH: "Technology", MKT: "Marketing", FIN: "Finance", HR: "HR" };

function Rules({ close }: { close: () => void }) {
  const q = useGet<Any>("/health/schools");
  return <Modal big title="Health rules" close={close}>{q.data ? <RuleForm d={q.data} close={close} /> : <div className="db"><p className="soft">Loading</p></div>}</Modal>;
}
function RuleForm({ d, close }: { d: Any; close: () => void }) {
  const [v, set] = useState<Any>({ ...d.rules, alerts: d.rules.alerts.join(", ") }), [e, err] = useState(""), ed = (k: string, c: Any) => set({ ...v, factors: { ...v.factors, [k]: { ...v.factors[k], ...c } } });
  const save = () => api("/health/rules", { ...v, alerts: String(v.alerts).split(/[,\s]+/).filter(Boolean) }).then(() => { refresh(); toast("Saved"); close(); }).catch((z: any) => err(z.message));
  return <><div className="db pr"><p className="soft">Each measure is green, yellow or red against these lines. A measure with no data is left out. A long-overdue payment or a critical complaint marks a school at risk on its own.</p>
    {Object.entries<Any>(d.factor).map(([k, f]) => <div className="tp" key={k}><label className="row tp-name"><input type="checkbox" checked={v.factors[k].on} onChange={(z) => ed(k, { on: z.target.checked })} /><b>{f.label}</b><span className="small soft">{f.unit}</span></label>
      <label>Green {f.low ? "up to" : "from"}<input className="in" inputMode="decimal" value={v.factors[k].green} onChange={(z) => ed(k, { green: z.target.value })} /></label>
      <label>Yellow {f.low ? "up to" : "from"}<input className="in" inputMode="decimal" value={v.factors[k].yellow} onChange={(z) => ed(k, { yellow: z.target.value })} /></label>
      <label>Weight<input className="in" inputMode="numeric" value={v.factors[k].weight} onChange={(z) => ed(k, { weight: z.target.value })} /></label></div>)}
    <div className="tp"><label>Healthy from score<input className="in" inputMode="numeric" value={v.green} onChange={(z) => set({ ...v, green: z.target.value })} /></label><label>Attention from score<input className="in" inputMode="numeric" value={v.yellow} onChange={(z) => set({ ...v, yellow: z.target.value })} /></label><label>Data needed, %<input className="in" inputMode="numeric" value={v.enough} onChange={(z) => set({ ...v, enough: z.target.value })} /></label><label>Renewal reminders, days before<input className="in" value={v.alerts} onChange={(z) => set({ ...v, alerts: z.target.value })} /></label></div></div>
    <div className="df">{e && <span className="err grow" role="alert">{e}</span>}<button className="btn q x-cancel" onClick={close}>Cancel</button><button className="btn p" onClick={save}>Save</button></div></>;
}
