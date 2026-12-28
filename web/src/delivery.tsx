// The delivery plan and school health: what is promised to each live school, what is late, and who needs attention.
import { useState, type ReactNode } from "react";
import { FileField, Files } from "./files.tsx";
import { REASONS, api, day, iso, refresh, toast, useBoot, useGet } from "./lib.tsx";
import { Due, Empty, Field, Head, Load, Modal, Pill, Tick, useParam } from "./ui.tsx";
import { Signoff } from "./signoff.tsx";
import { WorkByMonth } from "./work.tsx";
import "./srm.css";

type Any = any;
const TONE: Any = { green: ["ok", "Healthy"], yellow: ["warn", "Needs attention"], red: ["bad", "At risk"], grey: ["", "Not enough information"] };
export const HealthPill = ({ tone }: { tone: string }) => <Pill t={TONE[tone][0]}>{TONE[tone][1]}</Pill>;
/** The same verdict in a word, where a list or a tab has little room. Nothing for a school with too little to judge. */
export const TONE_SHORT: Any = { green: "Healthy", yellow: "Watch", red: "At risk" };
const STATE: Any = { planned: "Not started", doing: "In progress", done: "Done", skipped: "Dropped" };

export const factorValue = (f: Any) => f.value == null ? "No data yet" : f.key === "renewal" ? (f.value < 0 ? `${-f.value} days overdue` : `${f.value} days left`) : `${f.value} ${f.unit}`;

/** The health block on a school's page: one verdict, then each measure it came from. */
export function Health({ h, children }: { h: Any; /** Said between the verdict and the measures. */ children?: ReactNode }) {
  return <section className="sect"><header><h2>Relationship health</h2><span className="acts"><HealthPill tone={h.tone} /></span></header>{children}
    <dl className="hl">{h.factors.map((f: Any) => <div key={f.key} className={"hl-" + f.tone}><dt>{f.label}</dt><dd>{factorValue(f)}<span className="sr">, {TONE[f.tone][1]}</span></dd></div>)}</dl></section>;
}

/** Delivery tasks in date order, each opening in place. Used under a month's row and on a school's page. */
export function DeliveryList({ rows, school, grouped, open: first, drop, tick }: { /** A circle beside each row that finishes it in one press. */ tick?: boolean; drop?: (x: Any) => void; rows: Any[]; school?: boolean; /** Under one piece of work, so the school is what tells the rows apart. */ grouped?: boolean; open?: string }) {
  const [open, set] = useState(first || ""), [why, setWhy] = useState("");
  const finish = async (x: Any) => { try { await api(`/delivery/${x.id}`, { stage: "done" }); refresh(); toast("Done"); } catch (z: any) { if (z.field === "delay_reason") setWhy(x.id); else toast(z.message, true); set(x.id); } };
  return <div className="steps work-steps">{rows.map((x) => {
    const done = x.stage === "done" || x.stage === "skipped", late = !done && x.planned_on < iso();
    return <div key={x.id}><div className="step">
      {tick && <Tick on={done} off={done || !x.can || !!x.waiting} label={x.title} set={() => void finish(x)} />}
      <button type="button" className="grow step-open" aria-expanded={open === x.id} onClick={() => set(open === x.id ? "" : x.id)}><span className={done ? "soft" : ""}>{grouped ? x.school : x.title}</span>
        <span className="small faint">{[school && x.school, x.programme, x.owner || "Nobody", x.waiting && !done ? `after “${x.waits_for}”` : "", x.stage === "doing" ? "in progress" : "", x.stage === "skipped" ? "dropped" : "", late && x.delay_reason ? `late: ${x.delay_reason}` : ""].filter(Boolean).join(", ")}</span></button>
      <span className="small"><Due d={done ? x.done_on : x.planned_on} done={done} /></span></div>
      {open === x.id && <Detail x={x} close={() => { set(""); setWhy(""); }} drop={drop} why={why === x.id} />}</div>;
  })}</div>;
}
function Detail({ x, close, drop, why }: { x: Any; close: () => void; drop?: (x: Any) => void; why?: boolean }) {
  const [v, set] = useState<Any>({ stage: x.stage, owner_id: x.owner_id, planned_on: x.planned_on, delay_reason: x.delay_reason, note: x.note }), [add, setAdd] = useState<string[]>([]), [e, err] = useState(""), [busy, setBusy] = useState(false), put = (k: string) => (n: any) => set((o: Any) => ({ ...o, [k]: n ?? "" }));
  if (!x.can) return <div className="step-more">{x.note && <p className="small">{x.note}</p>}{!!x.files.length && <Files list={x.files} />}<p className="small soft">{STATE[x.stage]}.</p></div>;
  const save = async () => { err(""); setBusy(true); try { const change = Object.fromEntries(Object.entries(v).filter(([k, val]) => String(val ?? "") !== String(x[k] ?? ""))); await api(`/delivery/${x.id}`, { ...change, ...(add.length ? { files: add } : {}) }); refresh(); toast("Saved"); close(); } catch (z: any) { err(z.message); } finally { setBusy(false); } };
  const states = ["planned", "doing", "done", ...(x.manage ? ["skipped"] : [])].map((k) => [k, STATE[k]]);
  return <div className="step-more">
    <div className="pr-grid"><Field f={{ t: "select", label: "Status", req: true, o: states }} v={v.stage} set={put("stage")} />{x.manage && <><Field f={{ t: "person", label: "Who does it", req: true }} v={v.owner_id} set={put("owner_id")} /><Field f={{ t: "date", label: "Planned for", req: true }} v={v.planned_on} set={put("planned_on")} /></>}</div>
    {why && <div className="why" role="group" aria-label="Finish it, late because"><b className="small">Finish it. Why was it late?</b>{REASONS.map((r) => <button type="button" className="btn s" key={r} disabled={busy} onClick={async () => { err(""); setBusy(true); try { await api(`/delivery/${x.id}`, { stage: "done", delay_reason: r }); refresh(); toast("Done"); close(); } catch (z: any) { err(z.message); } finally { setBusy(false); } }}>{r}</button>)}</div>}
    {(x.planned_on < iso() || v.delay_reason) && x.stage !== "done" && <Field f={{ t: "text", label: "Why is it late?", req: v.stage === "done" && v.planned_on < iso() }} v={v.delay_reason} set={put("delay_reason")} />}
    <Field f={{ t: "text", label: v.stage === "skipped" ? "Why is it being dropped?" : "Note" }} v={v.note} set={put("note")} />
    {!!x.files.length && <Files list={x.files} />}<FileField set={setAdd} label={x.needs_proof ? "Add proof (needed to finish)" : "Add a document or photo"} />
    {e && <p className="err" role="alert">{e}</p>}<div className="row wrap">{drop && (x.stage === "planned" || x.stage === "doing") && <button type="button" className="btn no s" onClick={() => drop(x)}>Drop for this school</button>}<span className="grow" /><button type="button" className="btn q s" onClick={close}>Cancel</button><button type="button" className="btn p s" disabled={busy} onClick={save}>Save</button></div>
  </div>;
}

/** A school's own plan: its service delivery, then its reviews with the year-end sign-off. */
export function SchoolPlan({ id, rows, can, school }: { id: string; rows: Any[]; can: boolean; school: Any }) {
  const [busy, setBusy] = useState(false);
  const make = async () => { setBusy(true); try { const r = await api("/delivery/plan", { school_id: id }); refresh(); toast(r.made ? `${r.made} tasks added to the plan` : "The plan is already complete"); } catch (z: any) { toast(z.message); } finally { setBusy(false); } };
  if (!rows.length && !can) return null;
  return <><Part title="Service delivery" rows={rows.filter((x) => x.step !== "reviews")} act={can && <button className="btn s" disabled={busy} onClick={make}>{rows.length ? "Add missing tasks" : "Make the plan"}</button>} empty={!rows.length && "No plan yet. It is written from the calendar for each active programme."} />
    {!!rows.length && <Part title="Reviews" rows={rows.filter((x) => x.step === "reviews")}><SignoffButton school={school} /></Part>}</>;
}
function Part({ title, rows, act, empty, children }: { title: string; rows: Any[]; act?: ReactNode; empty?: ReactNode; children?: ReactNode }) {
  const [all, set] = useState(false), show = all ? rows : rows.filter((x) => x.stage === "planned" || x.stage === "doing").slice(0, 8);
  return <section className="sect"><header><h2>{title}</h2><span className="n small">{rows.length ? `${rows.filter((x) => x.stage === "done").length} of ${rows.length} done` : ""}</span>{act && <span className="acts">{act}</span>}</header>
    {empty && <p className="small soft">{empty}</p>}
    {!!show.length && <DeliveryList rows={show} />}
    {rows.length > show.length || all ? <button className="btn q s" aria-expanded={all} onClick={() => set(!all)}>{all ? "Show what's open" : `Show all ${rows.length}`}</button> : null}{children}</section>;
}
/** Only the CEO, Operations and the school's own people ask for the sign-off. */
export function SignoffButton({ school }: { school: Any }) {
  const me = useBoot().me, [open, set] = useState(false), may = me.ceo || me.depts.includes("OPS") || me.heads.includes("OPS") || school.cs_id === me.id || school.owner_id === me.id;
  const d = useGet<Any>(...(may ? [`/ops/signoff/${school.id}`] : [null])).data;
  if (!d?.planned) return null;
  return <div className="ops-sign"><button type="button" className="btn s" onClick={() => set(true)}>{d.signed_on ? `Signed off ${day(d.signed_on, true)}` : `Year-end sign-off, ${d.points.filter((p: Any) => p.checked).length} of 8`}</button>
    {open && <Signoff school={school.id} year={d.year} close={() => set(false)} />}</div>;
}

/** All school work, month by month. A link to one piece of work opens just that piece. */
export default function Delivery({ step }: { step?: "delivery" | "reviews" }) {
  const [pick, setPick] = useParam("d");
  return <>{!step && <Head title="Delivery" />}{pick ? <One id={pick} back={() => setPick("")} /> : <WorkByMonth step={step} />}</>;
}
function One({ id, back }: { id: string; back: () => void }) {
  const q = useGet<Any>(`/delivery?id=${id}`);
  return <><div className="row wrap tools"><button className="btn s" onClick={back}>Show all work</button></div>
    <Load q={q}>{(d) => d.rows.length ? <DeliveryList key={id} rows={d.rows} school open={id} /> : <div className="list"><Empty>Nothing matches this view.</Empty></div>}</Load></>;
}

export function Rules({ close }: { close: () => void }) {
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
