// Where the Head of Operations changes the year's work and the onboarding steps, and downloads and uploads the calendar.
import { useRef, useState, type FormEvent } from "react"; import { ArrowDown, ArrowUp, ChevronRight, Download, FileUp, Plus, Upload } from "lucide-react";
import { api, refresh, s, toast, useGet, type Any } from "./lib.tsx";
import { Chips, Do, Empty, Field, FormModal, Load, Menu, Modal, Sect, Seg, useParam } from "./ui.tsx";
import { sendRaw } from "./files.tsx"; import { csv } from "./sheet.tsx"; import { AUTO } from "./record.tsx";
import "./operations.css";

type CalRow = { code: string | null; service: string; title: string; dept: string; programme: string; from: number | null; to: number | null; monthly: boolean; day: number | null; step: "delivery" | "reviews"; proof: boolean; after: string | null };
/** The school year runs May to April: May is -1, June 0, April 10. */
const MONTHS = ["May", "June", "July", "August", "September", "October", "November", "December", "January", "February", "March", "April"];
const monthOf = (m: number) => MONTHS[m + 1], ANY = "Every programme", NEW = "+new";
const whenText = (r: CalRow) => r.day != null ? `${s(r.day, "day")} after go-live` : r.from == null ? "" : r.monthly ? `Every month, ${monthOf(r.from)} to ${monthOf(r.to ?? r.from)}` : r.to == null || r.to === r.from ? monthOf(r.from) : `${monthOf(r.from)} to ${monthOf(r.to)}`;
const about = (r: CalRow) => [whenText(r), r.programme && r.programme !== ANY ? `${r.programme} only` : "", r.step === "reviews" ? "in Reviews" : ""].filter(Boolean).join(", ");
const deptName = (d: Any, code: string) => d.depts.find((x: Any) => x.code === code)?.name || code;
/** The list without some of its work. Nothing may be left waiting for what has gone. */
const without = (rows: CalRow[], out: (r: CalRow) => boolean) => { const gone = new Set(rows.filter(out).map((r) => r.title.toLowerCase())); return rows.filter((r) => !out(r)).map((r) => (r.after && gone.has(r.after.toLowerCase()) ? { ...r, after: null } : r)); };
/** Every change saves at once. When someone else got there first, say so and show things as they now are (null). */
async function put(path: string, body: Any): Promise<Any | null> {
  try { const r = await api(path, body); await refresh(); return r; } catch (e: any) { if (e.status !== 409) throw e; toast(e.message, true); await refresh(); return null; }
}
const saved = async (path: string, body: Any) => { if (await put(path, body)) toast("Saved"); };

function Confirm({ title, text, no, yes, bad, hideNo, run, close }: { title: string; text?: string; no: string; yes: string; bad?: boolean; /** A plain Cancel is the cross at the top on a phone. */ hideNo?: boolean; run: () => Promise<any>; close: () => void }) {
  return <Modal title={title} close={close}>{text && <div className="db"><p>{text}</p></div>}
    <div className="df"><button type="button" className={"btn q" + (hideNo ? " x-cancel" : "")} onClick={close}>{no}</button><Do cls={bad ? "btn d" : "btn p"} run={async () => { try { await run(); close(); } catch (e: any) { toast(e.message, true); throw e; } }}>{yes}</Do></div></Modal>;
}

/* ── services for the year ── */
export function ServiceCalendar() {
  const [y, setY] = useParam("year"), q = useGet<Any>(`/ops/calendar${/^20\d\d$/.test(y) ? `?year=${y}` : ""}`);
  return <Load q={q} n={10}>{(d) => <Year d={d} setY={setY} />}</Load>;
}
function Year({ d, setY }: { d: Any; setY: (y: string) => void }) {
  // what is being changed keeps the reply it was opened from, so a newer change by someone else is refused and not written over
  const [edit, setEdit] = useState<{ d: Any; row?: CalRow } | null>(null), [rename, setRename] = useState<{ d: Any; name: string } | null>(null), [drop, setDrop] = useState<{ d: Any; name: string } | null>(null), [upload, setUpload] = useState<Any | null>(null), [update, setUpdate] = useState(false);
  const manage = d.can.manage, now = d.years.reduce((a: Any, x: Any) => (x.year < a.year ? x : a)), next = d.year !== now.year;
  const download = () => csv(`skilido-calendar-${d.year}-${String(d.year + 1).slice(2)}`, d.sheet.head, d.sheet.rows), add = () => setEdit({ d });
  const services = new Map<string, CalRow[]>(); for (const r of d.rows as CalRow[]) services.set(r.service, [...(services.get(r.service) || []), r]);
  const auto = async (on: boolean) => { if (on === d.auto) return; try { await api("/ops/calendar/auto", { on }); await refresh(); toast("Saved"); } catch (e: any) { toast(e.message, true); } };
  return <>
    <div className="row wrap tools ops-bar"><Seg label="School year" v={String(d.year)} set={setY} o={d.years.map((x: Any) => [String(x.year), x.label])} /><span className="grow" />
      <button type="button" className={"btn" + (manage ? " ops-wide" : "")} onClick={download}><Download />Download</button>
      {manage && <><button type="button" className="btn" onClick={() => setUpload(d)}><Upload />Upload calendar</button><button type="button" className="btn p ops-wide" onClick={add}><Plus />Add work</button><Menu cls="btn ops-narrow" label="More" items={[{ label: "Download", go: download }, { label: "Add work", go: add }]} /></>}</div>
    {manage && <p className="soft small ops-lead">{!next ? "Changes apply to schools planned from now on." : !d.own ? `Same as ${now.label} until you change it. ${d.label} starts in May ${d.year}.` : `${d.label} starts in May ${d.year}. Changing it does not change ${now.label}.`}</p>}
    {manage && d.behind && <div className="list sect"><div className="item ops-ask"><span className="grow">{s(d.planned, "school")} already {d.planned === 1 ? "has" : "have"} a {d.label} plan from before your changes.</span><button type="button" className="btn" onClick={() => setUpdate(true)}>Update their plans</button></div></div>}
    {[...services].map(([name, rows]) => <Sect key={name} title={name} act={manage && <span className="ops-more"><Menu icon cls="btn q i s" name={`Change ${name}`} label="⋯" items={[{ label: "Rename", go: () => setRename({ d, name }) }, { label: "Remove service", bad: true, go: () => setDrop({ d, name }) }]} /></span>}>
      <div className="list">{rows.map((r) => { const body = <span className="grow"><span className="ttl">{r.title}</span><span className="sub">{deptName(d, r.dept)}, {about(r)}</span></span>;
        return manage ? <button type="button" className="item go" key={r.code || r.title} onClick={() => setEdit({ d, row: r })}>{body}<ChevronRight className="chev" aria-hidden /></button> : <div className="item" key={r.code || r.title}>{body}</div>; })}</div></Sect>)}
    {!d.rows.length && <div className="list sect"><Empty>There is no work in this calendar.</Empty></div>}
    {manage && <div className="list sect"><div className="item ops-ask"><span className="grow"><span className="ttl">Plan new schools automatically</span><span className="sub">When a school is won, its year is planned from this calendar.</span></span><Seg label="Plan new schools automatically" v={d.auto ? "yes" : "no"} set={(v) => auto(v === "yes")} o={[["no", "No"], ["yes", "Yes"]]} /></div></div>}
    {edit && <WorkForm d={edit.d} row={edit.row} close={() => setEdit(null)} />}
    {rename && <FormModal title="Rename service" fields={{ name: { t: "text", label: "Name of the service", req: true, big: true } }} init={{ name: rename.name }} close={() => setRename(null)}
      send={(v) => saved("/ops/calendar", { year: rename.d.year, rev: rename.d.rev, rows: rename.d.rows.map((r: CalRow) => (r.service === rename.name ? { ...r, service: String(v.name).trim() } : r)) })} />}
    {drop && <Confirm title={`Remove ${drop.name} and its ${s(drop.d.rows.filter((r: CalRow) => r.service === drop.name).length, "piece")} of work from ${drop.d.label}?`} no="Keep it" yes="Remove" bad close={() => setDrop(null)}
      run={() => saved("/ops/calendar", { year: drop.d.year, rev: drop.d.rev, rows: without(drop.d.rows, (r) => r.service === drop.name) })} />}
    {update && <Confirm title={`Update ${s(d.planned, "school")}?`} text="Work that hasn't started will follow the new calendar. Work that is finished, in progress or moved by hand stays as it is." no="Cancel" hideNo yes="Update plans" close={() => setUpdate(false)}
      run={async () => { const r = await put("/ops/calendar/apply", { year: d.year }); if (r) toast(`${s(r.schools, "school")} updated`); }} />}
    {upload && <UploadBox d={upload} download={download} close={() => setUpload(null)} />}
  </>;
}

/** One piece of work. The fields depend on each other, so the form is put together here. */
function WorkForm({ d, row, close }: { d: Any; row?: CalRow; close: () => void }) {
  const rows = d.rows as CalRow[], same = (r: CalRow) => !!row && (row.code ? r.code === row.code : r.title === row.title), others = rows.filter((r) => !same(r));
  const [v, set] = useState<Any>(() => ({ title: row?.title || "", service: row?.service || null, name: "", dept: row?.dept || null, when: row?.day != null ? "day" : "month", from: row?.from != null ? String(row.from) : null, to: row?.to != null && row.to !== row.from ? String(row.to) : null, monthly: !!row?.monthly, day: row?.day != null ? String(row.day) : "",
    step: row?.step || "delivery", programme: row?.programme || ANY, proof: row ? row.proof : true, after: others.find((r) => r.title.toLowerCase() === row?.after?.toLowerCase())?.title || "" }));
  const [e, err] = useState(""), [busy, wait] = useState(false), [ask, setAsk] = useState(false), put1 = (k: string) => (n: any) => { set((o: Any) => ({ ...o, [k]: n, ...(k === "proof" ? { chose: true } : {}), ...(k === "monthly" && !row && !o.chose ? { proof: !n } : {}) })); err(""); };
  const services = [...new Set(rows.map((r) => r.service))], programmes: string[] = [...new Set([ANY, ...d.programmes, v.programme])];
  const submit = async (x: FormEvent) => {
    x.preventDefault(); if (busy) return;
    const title = v.title.trim(), service = String((v.service === NEW ? v.name : v.service) || "").trim(), day = String(v.day).trim(), month = v.when === "month";
    const miss = !title ? "Add a name for this work." : !service ? "Add the service this belongs to." : !v.dept ? "Choose a department." : month ? (v.from == null || v.from === "" ? "Choose a month, or days after go-live." : "") : /^\d+$/.test(day) && Number(day) <= 365 ? "" : "Days after go-live must be a whole number from 0 to 365.";
    if (miss) return err(miss);
    const item: CalRow = { code: row?.code ?? null, service, title, dept: v.dept, programme: v.programme, from: month ? Number(v.from) : null, to: month ? Number(v.to || v.from) : null, monthly: month && v.monthly, day: month ? null : Number(day), step: v.step, proof: v.proof, after: v.after || null };
    // a new name follows through to whatever waits for this work
    const list = row ? rows.map((r) => (same(r) ? item : r.after && r.after.toLowerCase() === row.title.toLowerCase() ? { ...r, after: title } : r)) : [...rows, item];
    wait(true); err(""); try { await saved("/ops/calendar", { year: d.year, rev: d.rev, rows: list }); close(); } catch (z: any) { err(z.message); wait(false); }
  };
  const F = (k: string, f: Any, value = v[k]) => <Field f={{ opt: false, ...f }} v={value} set={put1(k)} />;
  const months = MONTHS.map((n, i) => [String(i - 1), n]);
  return <><Modal title={row ? "Change work" : "Add work"} close={close}><form onSubmit={submit} noValidate>
    <div className="db"><div className="form">
      {F("title", { t: "text", label: "Name of the work", req: true, big: true })}
      {F("service", { t: "select", label: "Service", list: true, o: [...services.map((x) => [x, x]), [NEW, "New service"]] })}
      {v.service === NEW && F("name", { t: "text", label: "Name of the new service" })}
      {F("dept", { t: "select", label: "Department", req: true, list: true, o: d.depts.map((x: Any) => [x.code, x.name]) })}
      {F("when", { t: "select", label: "When", req: true, o: [["month", "In a month"], ["day", "Days after go-live"]] })}
      {v.when === "month" ? <>
        {F("from", { t: "select", label: "From", list: true, o: months })}
        {F("to", { t: "select", label: "Until", list: true, o: months }, v.to ?? v.from)}
        {F("monthly", { t: "bool", label: "Every month", hint: "Makes one piece of work for each month" })}
      </> : F("day", { t: "int", label: "Days after go-live" })}
      {F("step", { t: "select", label: "Where it shows", req: true, o: [["delivery", "Service delivery"], ["reviews", "Reviews"]] })}
      {F("programme", { t: "select", label: "Programme", list: true, o: programmes.map((x) => [x, x]) })}
      {F("proof", { t: "bool", label: "Needs proof to finish" })}
      {F("after", { t: "select", label: "Waits for", list: true, o: [["", "Nothing"], ...others.map((r) => [r.title, r.title])] })}
    </div></div>
    <div className="df">{row && <button type="button" className="btn q d ops-left" onClick={() => setAsk(true)}>Remove</button>}{e && <span className="err grow" role="alert">{e}</span>}<button type="button" className="btn q x-cancel" onClick={close}>Cancel</button><button className="btn p" disabled={busy}>Save</button></div>
  </form></Modal>
    {ask && row && <Confirm title={`Remove “${row.title}” from ${d.label}?`} no="Keep it" yes="Remove" bad close={() => setAsk(false)}
      run={async () => { await saved("/ops/calendar", { year: d.year, rev: d.rev, rows: without(rows, same) }); close(); }} />}</>;
}

/** Reads the file and shows what would change. Nothing is saved until Save is pressed. */
function UploadBox({ d, download, close }: { d: Any; download: () => void; close: () => void }) {
  const file = useRef<HTMLInputElement>(null), [r, setR] = useState<Any | null>(null), [e, err] = useState(""), [busy, wait] = useState(false), [missing, setMissing] = useState<string | null>(null);
  const read = async (x: File) => { wait(true); err(""); setR(null); setMissing(null); try { setR(await sendRaw(`/ops/calendar/read?year=${d.year}`, x)); } catch (z: any) { err(z.message); } wait(false); };
  const rows: Any[] = r?.rows || [], gone: Any[] = r?.missing || [], wrong = rows.filter((x) => x.problem), added = rows.filter((x) => !x.problem && x.status === "new"), changed = rows.filter((x) => !x.problem && x.status === "changed");
  const nothing = !!r && !wrong.length && !r.counts.changed && !r.counts.new && !r.counts.missing;
  // after a refusal the sheet stays, so the file can be read again against the calendar as it now is
  const save = async () => { err(""); try { await api("/ops/calendar", { year: d.year, rev: r!.rev, rows, keep_missing: missing === "keep" }); await refresh(); toast(`${d.label} calendar saved`); close(); } catch (z: any) { err(z.message); if (z.status === 409) { setR(null); void refresh(); } throw z; } };
  const group = (title: string, list: Any[], line: (x: Any) => [string, string?]) => !!list.length && <section className="ops-group"><h3>{title} ({list.length})</h3><div className="list">{list.map((x, i) => { const [a, b] = line(x); return <div className="item" key={i}><span className="grow"><span className="ttl">{a}</span>{b && <span className="sub">{b}</span>}</span></div>; })}</div></section>;
  return <Modal big title={`Upload the ${d.label} calendar`} close={close}><div className="db stack"><p className="soft">Download the calendar, change it in Excel, then upload it here. Nothing is saved until you press Save.</p>
    <div className="row wrap"><button type="button" className="btn" onClick={() => file.current?.click()}><FileUp />Choose the file</button><input ref={file} type="file" className="vh" accept=".xlsx,.csv,.docx" tabIndex={-1} aria-label="Calendar file" onChange={(x) => { const n = x.target.files?.[0]; if (n) void read(n); x.target.value = ""; }} /><button type="button" className="btn q" onClick={download}><Download />Download the calendar</button></div>
    {e && <p className="note" role="alert">{e}</p>}{busy && <p className="soft" role="status">Reading the file…</p>}
    {r && (nothing ? <p role="status">This file matches the calendar. There is nothing to save.</p> : <>
      <p className="b" role="status">{changed.length} changed, {added.length} new, {gone.length} not in your file, {rows.filter((x) => !x.problem && x.status === "same").length} the same{!!wrong.length && `, ${wrong.length} to fix`}</p>
      {group("Fix these first", wrong, (x) => [`Row ${x.line}${x.title ? `, ${x.title}` : ""}: ${x.problem}`])}
      {group("New", added, (x) => [x.title, `${deptName(d, x.dept)}, ${about(x as CalRow)}`])}
      {group("Changed", changed, (x) => [x.title, x.changes.join("; ")])}
      {group("Not in your file", gone, (x) => [x.title, x.service])}
      {!!gone.length && <div className="stack"><p>Remove these from {d.label}?</p><Chips label={`Remove these from ${d.label}?`} v={missing} set={setMissing} o={[["keep", "No, keep them"], ["remove", "Yes, remove them"]]} /></div>}</>)}</div>
    <div className="df"><span className="grow small soft" role="status">{!!wrong.length && `Fix ${s(wrong.length, "row")} in your file, then upload it again.`}</span><button type="button" className="btn q x-cancel" onClick={close}>Cancel</button><Do cls="btn p" off={!r || busy || nothing || !!wrong.length || (!!gone.length && !missing)} run={save}>{`Save the ${d.label} calendar`}</Do></div></Modal>;
}

/* ── onboarding steps ── */
export function OnboardingSteps() {
  const q = useGet<Any>("/ops/steps");
  return <Load q={q} n={10}>{(d) => <Steps d={d} />}</Load>;
}
function Steps({ d }: { d: Any }) {
  const [moving, setMoving] = useState<Any[] | null>(null), [edit, setEdit] = useState<{ d: Any; step?: Any } | null>(null), busy = useRef(false), manage = d.can.manage, list: Any[] = moving || d.steps;
  // shown in the new order straight away; a refused move puts the list back
  const move = async (i: number, by: 1 | -1) => {
    if (busy.current) return; busy.current = true; const steps = [...d.steps]; [steps[i], steps[i + by]] = [steps[i + by], steps[i]]; setMoving(steps);
    try { await api("/ops/steps", { rev: d.rev, steps }); await refresh(); toast("Saved"); } catch (e: any) { toast(e.message, true); if (e.status === 409) await refresh(); } finally { setMoving(null); busy.current = false; }
  };
  // kept by name, so a step that moves keeps the keyboard with it
  const seen = new Map<string, number>(), keys = list.map((x) => { const n = seen.get(x.title) || 0; seen.set(x.title, n + 1); return `${x.title} ${n}`; });
  return <>
    <div className="row wrap tools"><p className="soft grow">These steps start when a school is won. Changes apply to schools won from now on.</p>{manage && <button type="button" className="btn p" onClick={() => setEdit({ d })}><Plus />Add step</button>}</div>
    <ol className="list ops-steps">{list.map((x, i) => {
      const body = <><span className="ops-name">{x.title}</span><span className="sub">{[deptName(d, x.dept), `day ${x.day}`, x.priority !== "Normal" ? `${x.priority.toLowerCase()} priority` : ""].filter(Boolean).join(", ")}{x.auto ? ". HQ ticks this by itself" : ""}</span></>;
      return <li className="item ops-step" key={keys[i]}><span className="num soft ops-no" aria-hidden>{i + 1}</span>
        {manage ? <button type="button" className="grow ops-open" onClick={() => setEdit({ d, step: x })}>{body}</button> : <span className="grow ops-open">{body}</span>}
        {x.last ? <span className="small soft ops-last">Always last</span> : manage && <span className="row ops-arrows"><button type="button" className="btn q i" aria-label={`Move ${x.title} up`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp /></button><button type="button" className="btn q i" aria-label={`Move ${x.title} down`} disabled={i >= list.length - 2} onClick={() => move(i, 1)}><ArrowDown /></button></span>}
        {manage && <ChevronRight className="chev" aria-hidden />}</li>; })}</ol>
    {edit && <StepForm d={edit.d} step={edit.step} close={() => setEdit(null)} />}
  </>;
}
function StepForm({ d, step, close }: { d: Any; step?: Any; close: () => void }) {
  const [ask, setAsk] = useState(false), all: Any[] = d.steps, above = all.slice(0, step ? all.findIndex((x) => x.id === step.id) : all.length - 1);
  const save = (steps: Any[]) => saved("/ops/steps", { rev: d.rev, steps });
  const send = (v: Any) => {
    const item = { ...(step || { id: "new" + Date.now(), auto: null, last: false }), title: String(v.title).trim(), dept: v.dept, day: Number(v.day), priority: v.priority, proof: !!v.proof, after: (v.after || []).filter((id: string) => above.some((x) => x.id === id)) };
    return save(step ? all.map((x) => (x.id === step.id ? item : x)) : [...all.slice(0, -1), item, ...all.slice(-1)]);
  };
  const fields: Record<string, Any> = { title: { t: "text", label: "Step", req: true, big: true }, dept: { t: "select", label: "Department", req: true, list: true, o: d.depts.map((x: Any) => [x.code, x.name]) }, day: { t: "int", label: "Days after the school is won", req: true, hint: "0 to 365" },
    ...(!step?.last && above.length ? { after: { t: "many", label: "Waits for", o: above.map((x) => [x.id, x.title]), opt: false, big: true } } : {}), priority: { t: "select", label: "Priority", req: true, o: ["Normal", "High", "Urgent"] }, proof: { t: "bool", label: "Needs proof to finish", opt: false } };
  return <><FormModal title={step ? "Change step" : "Add step"} fields={fields} init={step ? { title: step.title, dept: step.dept, day: step.day, after: step.after, priority: step.priority, proof: step.proof } : { priority: "Normal", proof: false, after: [] }} intro={step?.auto ? AUTO[step.auto] : undefined}
    foot={step && !step.last ? <button type="button" className="btn q d ops-left" onClick={() => setAsk(true)}>Remove</button> : undefined} send={send} close={close} />
    {ask && step && <Confirm title={`Remove “${step.title}”?`} text="Schools already onboarding keep it." no="Keep it" yes="Remove" bad close={() => setAsk(false)}
      run={async () => { await save(all.filter((x) => x.id !== step.id).map((x) => ({ ...x, after: x.after.filter((a: string) => a !== step.id) }))); close(); }} />}</>;
}
