// Where the Head of Operations changes the year's work and the onboarding steps, and downloads and uploads the calendar.
import { useRef, useState, type FormEvent } from "react"; import { Download, FileUp, Upload } from "lucide-react";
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
const LATEST = "Someone else changed this. Showing the latest.";
/** A change made in a row: shown at once, saved at once, and put back if it is refused. Answers with the refusal, if there is one. */
function useRowSave() {
  const busy = useRef(false), [pending, set] = useState<{ key: string; patch: Any } | null>(null);
  const run = async (key: string, patch: Any, path: string, body: Any): Promise<string> => {
    if (busy.current) { toast("Still saving the last change. Try again in a moment.", true); return ""; }
    busy.current = true; set({ key, patch });
    try { await api(path, body); await refresh(); toast("Saved"); return ""; }
    catch (e: any) { if (e.status === 409) { toast(LATEST, true); await refresh(); return ""; } toast(e.message, true); return e.message; }
    finally { set(null); busy.current = false; }
  };
  return [pending, run] as const;
}
/** Every change saves at once. When someone else got there first, say so and show things as they now are (null). */
async function put(path: string, body: Any): Promise<Any | null> {
  try { const r = await api(path, body); await refresh(); return r; } catch (e: any) { if (e.status !== 409) throw e; toast(LATEST, true); await refresh(); return null; }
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
  const [edit, setEdit] = useState<{ d: Any; row: CalRow } | null>(null), [gone, setGone] = useState<{ d: Any; row: CalRow } | null>(null), [rename, setRename] = useState<{ d: Any; name: string } | null>(null), [drop, setDrop] = useState<{ d: Any; name: string } | null>(null), [upload, setUpload] = useState<Any | null>(null), [update, setUpdate] = useState(false), [pending, run] = useRowSave();
  const manage = d.can.manage, now = d.years.reduce((a: Any, x: Any) => (x.year < a.year ? x : a)), next = d.year !== now.year;
  const download = () => csv(`skilido-calendar-${d.year}-${String(d.year + 1).slice(2)}`, d.sheet.head, d.sheet.rows);
  const services = new Map<string, CalRow[]>(); for (const r of d.rows as CalRow[]) services.set(r.service, [...(services.get(r.service) || []), r]);
  const auto = async (on: boolean) => { if (on === d.auto) return; try { await api("/ops/calendar/auto", { on }); await refresh(); toast("Saved"); } catch (e: any) { toast(e.message, true); } };
  const change = (r: CalRow, patch: Partial<CalRow>) => run(r.code || r.title, patch, "/ops/calendar", { year: d.year, rev: d.rev, rows: (d.rows as CalRow[]).map((x) => (x === r ? { ...r, ...patch } : x)) });
  const row = (r: CalRow) => {
    const key = r.code || r.title, note = [r.programme && r.programme !== ANY ? `${r.programme} only` : "", r.step === "reviews" ? "in Reviews" : ""].filter(Boolean).join(", ");
    if (!manage) return <div className="item" key={key}><span className="grow"><span className="ttl">{r.title}</span><span className="sub">{deptName(d, r.dept)}, {about(r)}</span></span></div>;
    const x: CalRow = pending?.key === key ? { ...r, ...pending.patch } : r, when = x.day != null ? "day" : x.monthly && x.from === 0 && x.to === 9 ? "every" : !x.monthly && x.from != null && (x.to == null || x.to === x.from) ? String(x.from) : "other";
    return <div className="item su-row" key={key}>
      <button type="button" className="su-name" onClick={() => setEdit({ d, row: r })}><span className="ttl">{r.title}</span>{note && <span className="sub">{note}</span>}</button>
      <select className="in su-dept" aria-label={`Department for ${r.title}`} value={x.dept} onChange={(e) => change(r, { dept: e.target.value })}>{d.depts.map((p: Any) => <option key={p.code} value={p.code}>{p.name}</option>)}</select>
      <select className="in su-when" aria-label={`Month for ${r.title}`} value={when} onChange={(e) => { const m = e.target.value; change(r, m === "every" ? { from: 0, to: 9, monthly: true, day: null } : { from: Number(m), to: Number(m), monthly: false, day: null }); }}>{(when === "day" || when === "other") && <option value={when}>{whenText(x)}</option>}<Months /></select>
      <span className="su-more"><Menu icon cls="btn q i s" name={`More for ${r.title}`} label="⋯" items={[{ label: "All details", go: () => setEdit({ d, row: r }) }, { label: "Remove", bad: true, go: () => setGone({ d, row: r }) }]} /></span></div>;
  };
  return <>
    <div className="row wrap tools ops-bar"><h2 className="su-title">Services for the year</h2><Seg label="School year" v={String(d.year)} set={setY} o={d.years.map((x: Any) => [String(x.year), x.label])} />
      <button type="button" className="btn" onClick={download}><Download />Download</button>
      {manage && <button type="button" className="btn" onClick={() => setUpload(d)}><Upload />Upload</button>}</div>
    {manage && <p className="soft small ops-lead">{!next ? "Changes apply to schools planned from now on." : !d.own ? `Same as ${now.label} until you change it. ${d.label} starts in May ${d.year}.` : `${d.label} starts in May ${d.year}. Changing it does not change ${now.label}.`}</p>}
    {manage && <AddService key={d.year} d={d} />}
    {manage && d.behind && <div className="list sect"><div className="item ops-ask"><span className="grow">{s(d.planned, "school")} already {d.planned === 1 ? "has" : "have"} a {d.label} plan from before your changes.</span><button type="button" className="btn" onClick={() => setUpdate(true)}>Update their plans</button></div></div>}
    {[...services].map(([name, rows]) => <Sect key={name} title={name} act={manage && <span className="ops-more"><Menu icon cls="btn q i s" name={`Change ${name}`} label="⋯" items={[{ label: "Rename", go: () => setRename({ d, name }) }, { label: "Remove service", bad: true, go: () => setDrop({ d, name }) }]} /></span>}>
      <div className="list">{rows.map(row)}</div></Sect>)}
    {!d.rows.length && <div className="list sect"><Empty>There is no work in this calendar.</Empty></div>}
    {manage && <div className="list sect"><div className="item ops-ask"><span className="grow"><span className="ttl">Plan new schools automatically</span><span className="sub">When the advance is received, the school's year is planned from this calendar.</span></span><Seg label="Plan new schools automatically" v={d.auto ? "yes" : "no"} set={(v) => auto(v === "yes")} o={[["no", "No"], ["yes", "Yes"]]} /></div></div>}
    {gone && <Confirm title={`Remove “${gone.row.title}” from ${gone.d.label}?`} no="Keep it" yes="Remove" bad close={() => setGone(null)}
      run={() => saved("/ops/calendar", { year: gone.d.year, rev: gone.d.rev, rows: without(gone.d.rows, (x) => (gone.row.code ? x.code === gone.row.code : x.title === gone.row.title)) })} />}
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

const Months = () => <><option value="every">Every month</option>{MONTHS.map((n, i) => <option key={n} value={i - 1}>{n}</option>)}</>;
/** One line to put a service in the year: what happens, which service, who does it and in which month. */
function AddService({ d }: { d: Any }) {
  const rows = d.rows as CalRow[], names = [...new Set(rows.map((r) => r.service))], [v, set] = useState({ title: "", service: "", name: "", dept: "", month: "" }), [e, err] = useState(""), [busy, wait] = useState(false);
  const service = v.service === NEW || names.includes(v.service) ? v.service : names[0] || NEW, put1 = (k: keyof typeof v) => (x: { target: { value: string } }) => { const value = x.target.value; set((o) => ({ ...o, [k]: value })); err(""); };
  const submit = async (x: FormEvent) => {
    x.preventDefault(); if (busy) return;
    const title = v.title.trim(), name = (service === NEW ? v.name : service).trim();
    const miss = !title ? "Say what happens." : !name ? "Name the new service." : !v.dept ? "Choose a department." : !v.month ? "Choose a month." : "";
    if (miss) return err(miss);
    const every = v.month === "every", from = every ? 0 : Number(v.month), of = rows.filter((r) => r.service === name);
    const item: CalRow = { code: null, service: name, title, dept: v.dept, programme: ANY, from, to: every ? 9 : from, monthly: every, day: null, step: of.length && of.every((r) => r.step === "reviews") ? "reviews" : "delivery", proof: false, after: null };
    wait(true); err("");
    try { await api("/ops/calendar", { year: d.year, rev: d.rev, rows: [...rows, item] }); await refresh(); toast("Added"); set((o) => ({ ...o, title: "", name: "", service: name })); }
    catch (z: any) { if (z.status === 409) { toast(LATEST, true); await refresh(); } else err(z.message); }
    wait(false);
  };
  return <form className={"su-add su-four sect" + (service === NEW ? " su-five" : "")} onSubmit={submit} noValidate aria-label="Add a service">
    <input className="in su-what" aria-label="What happens" placeholder="What happens" value={v.title} onChange={put1("title")} />
    <select className="in" aria-label="Service" value={service} onChange={put1("service")}>{names.map((n) => <option key={n} value={n}>{n}</option>)}<option value={NEW}>New service</option></select>
    {service === NEW && <input className="in su-new" aria-label="Name of the new service" placeholder="Name of the new service" value={v.name} onChange={put1("name")} />}
    <select className="in" aria-label="Department" value={v.dept} onChange={put1("dept")}><option value="">Department</option>{d.depts.map((p: Any) => <option key={p.code} value={p.code}>{p.name}</option>)}</select>
    <select className="in" aria-label="Month" value={v.month} onChange={put1("month")}><option value="">Month</option><Months /></select>
    <button className="btn p su-go" disabled={busy}>Add</button>
    {e && <p className="err su-err" role="alert">{e}</p>}
  </form>;
}

/** One piece of work. The fields depend on each other, so the form is put together here. */
function WorkForm({ d, row, close }: { d: Any; row: CalRow; close: () => void }) {
  const rows = d.rows as CalRow[], same = (r: CalRow) => (row.code ? r.code === row.code : r.title === row.title), others = rows.filter((r) => !same(r));
  const [v, set] = useState<Any>(() => ({ title: row.title, service: row.service, name: "", dept: row.dept, when: row.day != null ? "day" : "month", from: row.from != null ? String(row.from) : null, to: row.to != null && row.to !== row.from ? String(row.to) : null, monthly: row.monthly, day: row.day != null ? String(row.day) : "",
    step: row.step, programme: row.programme || ANY, proof: row.proof, after: others.find((r) => r.title.toLowerCase() === row.after?.toLowerCase())?.title || "" }));
  const [e, err] = useState(""), [busy, wait] = useState(false), [ask, setAsk] = useState(false), [more, setMore] = useState(false), put1 = (k: string) => (n: any) => { set((o: Any) => ({ ...o, [k]: n })); err(""); };
  const services = [...new Set(rows.map((r) => r.service))], programmes: string[] = [...new Set([ANY, ...d.programmes, v.programme])];
  const submit = async (x: FormEvent) => {
    x.preventDefault(); if (busy) return;
    const title = v.title.trim(), service = String((v.service === NEW ? v.name : v.service) || "").trim(), day = String(v.day).trim(), month = v.when === "month";
    const miss = !title ? "Add a name for this work." : !service ? "Add the service this belongs to." : !v.dept ? "Choose a department." : month ? (v.from == null || v.from === "" ? "Choose a month, or days after go-live." : "") : /^\d+$/.test(day) && Number(day) <= 365 ? "" : "Days after go-live must be a whole number from 0 to 365.";
    if (miss) return err(miss);
    const item: CalRow = { code: row.code, service, title, dept: v.dept, programme: v.programme, from: month ? Number(v.from) : null, to: month ? Number(v.to || v.from) : null, monthly: month && v.monthly, day: month ? null : Number(day), step: v.step, proof: v.proof, after: v.after || null };
    // a new name follows through to whatever waits for this work
    const list = rows.map((r) => (same(r) ? item : r.after && r.after.toLowerCase() === row.title.toLowerCase() ? { ...r, after: title } : r));
    wait(true); err(""); try { await saved("/ops/calendar", { year: d.year, rev: d.rev, rows: list }); close(); } catch (z: any) { err(z.message); wait(false); }
  };
  const F = (k: string, f: Any, value = v[k]) => <Field f={{ opt: false, ...f }} v={value} set={put1(k)} />;
  const months = MONTHS.map((n, i) => [String(i - 1), n]);
  return <><Modal title="Change work" close={close}><form onSubmit={submit} noValidate>
    <div className="db"><div className="form">
      {F("title", { t: "text", label: "Name of the work", req: true, big: true })}
      {F("service", { t: "select", label: "Service", list: true, o: [...services.map((x) => [x, x]), [NEW, "New service"]] })}
      {v.service === NEW && F("name", { t: "text", label: "Name of the new service" })}
      {F("dept", { t: "select", label: "Department", req: true, list: true, o: d.depts.map((x: Any) => [x.code, x.name]) })}
      {F("when", { t: "select", label: "When", req: true, o: [["month", "In a month"], ["day", "Days after go-live"]] })}
      {v.when === "month" ? F("from", { t: "select", label: "Month", list: true, o: months }) : F("day", { t: "int", label: "Days after go-live" })}
      {more && <>
        {v.when === "month" && <>
          {F("to", { t: "select", label: "Until", list: true, o: months }, v.to ?? v.from)}
          {F("monthly", { t: "bool", label: "Every month", hint: "Makes one piece of work for each month" })}
        </>}
        {F("step", { t: "select", label: "Where it shows", req: true, o: [["delivery", "Service delivery"], ["reviews", "Reviews"]] })}
        {F("programme", { t: "select", label: "Programme", list: true, o: programmes.map((x) => [x, x]) })}
        {F("proof", { t: "bool", label: "Needs proof to finish" })}
        {F("after", { t: "select", label: "Waits for", list: true, o: [["", "Nothing"], ...others.map((r) => [r.title, r.title])] })}
      </>}
    </div>{!more && <button type="button" className="btn q s su-moreb" onClick={() => setMore(true)}>Add more details</button>}</div>
    <div className="df"><button type="button" className="btn q d ops-left" onClick={() => setAsk(true)}>Remove</button>{e && <span className="err grow" role="alert">{e}</span>}<button type="button" className="btn q x-cancel" onClick={close}>Cancel</button><button className="btn p" disabled={busy}>Save</button></div>
  </form></Modal>
    {ask && <Confirm title={`Remove “${row.title}” from ${d.label}?`} no="Keep it" yes="Remove" bad close={() => setAsk(false)}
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
/** Steps run in order of their day. The final one stays last. */
const byDay = (list: Any[]) => [...list.slice(0, -1).sort((a, b) => a.day - b.day), ...list.slice(-1)];
const withoutStep = (all: Any[], id: string) => byDay(all.filter((x) => x.id !== id).map((x) => ({ ...x, after: x.after.filter((a: string) => a !== id) })));
const newStep = (title: string, dept: string, day: number) => ({ id: "new" + Date.now(), title, dept, day, auto: null, last: false, priority: "Normal", proof: false, after: [] });
const dayOk = (t: string) => /^\d+$/.test(t.trim()) && Number(t) <= 365;
function Steps({ d }: { d: Any }) {
  const [edit, setEdit] = useState<{ d: Any; step: Any } | null>(null), [gone, setGone] = useState<{ d: Any; step: Any } | null>(null), [pending, run] = useRowSave(), [bad, setBad] = useState({ key: "", text: "" }), manage = d.can.manage, list: Any[] = byDay(d.steps);
  // kept by name, so a step that moves keeps the keyboard with it
  const seen = new Map<string, number>(), keys = list.map((x) => { const n = seen.get(x.title) || 0; seen.set(x.title, n + 1); return `${x.title} ${n}`; });
  const change = async (x: Any, key: string, patch: Any) => { setBad({ key: "", text: "" }); const text = await run(key, patch, "/ops/steps", { rev: d.rev, steps: byDay(list.map((y) => (y.id === x.id ? { ...x, ...patch } : y))) }); if (text) setBad({ key, text }); };
  return <>
    <h2 className="su-title">Onboarding steps</h2>
    <p className="soft small ops-lead">Counted in days after the advance is received. Changes apply to schools that start from now on.</p>
    {manage && <AddStep d={d} />}
    <ol className="list ops-steps">{list.map((x, i) => {
      const key = keys[i], y = pending?.key === key ? { ...x, ...pending.patch } : x, note = [x.priority !== "Normal" ? `${x.priority} priority` : "", x.auto ? "HQ ticks this by itself" : ""].filter(Boolean).join(". ");
      if (!manage) return <li className="item" key={key}><span className="soft num su-daytext">Day {x.day}</span><span className="grow ops-open"><span className="ttl">{x.title}</span><span className="sub">{[deptName(d, x.dept), note].filter(Boolean).join(". ")}</span></span></li>;
      return <li className="item su-row su-step" key={key}>
        <label className="su-day num">Day<input className="in num" key={y.day} defaultValue={y.day} inputMode="numeric" aria-label={`Day for ${x.title}`} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { e.currentTarget.value = String(y.day); e.currentTarget.blur(); } }} onBlur={(e) => { const t = e.target.value; if (dayOk(t) && Number(t) !== x.day) void change(x, key, { day: Number(t) }); else e.target.value = String(y.day); }} /></label>
        <button type="button" className="su-name" onClick={() => setEdit({ d, step: x })}><span className="ttl">{x.title}</span>{note && <span className="sub">{note}</span>}</button>
        <select className="in su-dept" aria-label={`Department for ${x.title}`} value={y.dept} onChange={(e) => void change(x, key, { dept: e.target.value })}>{d.depts.map((p: Any) => <option key={p.code} value={p.code}>{p.name}</option>)}</select>
        <span className="su-more">{x.last ? <span className="small soft">Last step</span> : <Menu icon cls="btn q i s" name={`More for ${x.title}`} label="⋯" items={[{ label: "All details", go: () => setEdit({ d, step: x }) }, { label: "Remove", bad: true, go: () => setGone({ d, step: x }) }]} />}</span>
        {bad.key === key && <p className="err su-err" role="alert">{bad.text}</p>}</li>; })}</ol>
    {edit && <StepForm d={edit.d} step={edit.step} close={() => setEdit(null)} />}
    {gone && <Confirm title={`Remove “${gone.step.title}”?`} text="Schools already onboarding keep it." no="Keep it" yes="Remove" bad close={() => setGone(null)} run={() => saved("/ops/steps", { rev: gone.d.rev, steps: withoutStep(gone.d.steps, gone.step.id) })} />}
  </>;
}
/** One line to add a step: what has to be done, who does it and by which day. */
function AddStep({ d }: { d: Any }) {
  const [v, set] = useState({ title: "", dept: "", day: "" }), [e, err] = useState(""), [busy, wait] = useState(false), put1 = (k: keyof typeof v) => (x: { target: { value: string } }) => { const value = x.target.value; set((o) => ({ ...o, [k]: value })); err(""); };
  const submit = async (x: FormEvent) => {
    x.preventDefault(); if (busy) return;
    const miss = !v.title.trim() ? "Say what has to be done." : !v.dept ? "Choose a department." : !dayOk(v.day) ? "Give a day from 0 to 365." : "";
    if (miss) return err(miss);
    wait(true); err("");
    try { const all: Any[] = d.steps; await api("/ops/steps", { rev: d.rev, steps: byDay([...all.slice(0, -1), newStep(v.title.trim(), v.dept, Number(v.day)), ...all.slice(-1)]) }); await refresh(); toast("Added"); set((o) => ({ ...o, title: "", day: "" })); }
    catch (z: any) { if (z.status === 409) { toast(LATEST, true); await refresh(); } else err(z.message); }
    wait(false);
  };
  return <form className="su-add su-three sect" onSubmit={submit} noValidate aria-label="Add a step">
    <input className="in su-what" aria-label="What has to be done" placeholder="What has to be done" value={v.title} onChange={put1("title")} />
    <select className="in" aria-label="Department" value={v.dept} onChange={put1("dept")}><option value="">Department</option>{d.depts.map((p: Any) => <option key={p.code} value={p.code}>{p.name}</option>)}</select>
    <input className="in num" aria-label="Day" placeholder="Day, such as 5" inputMode="numeric" value={v.day} onChange={put1("day")} />
    <button className="btn p su-go" disabled={busy}>Add</button>
    {e && <p className="err su-err" role="alert">{e}</p>}
  </form>;
}
function StepForm({ d, step, close }: { d: Any; step: Any; close: () => void }) {
  const [ask, setAsk] = useState(false), all: Any[] = d.steps, above = all.slice(0, all.findIndex((x) => x.id === step.id));
  const save = (steps: Any[]) => saved("/ops/steps", { rev: d.rev, steps });
  const send = (v: Any) => {
    const item = { ...step, title: String(v.title).trim(), dept: v.dept, day: Number(v.day), priority: v.priority, proof: !!v.proof, after: (v.after || []).filter((id: string) => above.some((x) => x.id === id)) };
    return save(byDay(all.map((x) => (x.id === step.id ? item : x))));
  };
  const fields: Record<string, Any> = { title: { t: "text", label: "Step", req: true, big: true }, dept: { t: "select", label: "Department", req: true, list: true, o: d.depts.map((x: Any) => [x.code, x.name]) }, day: { t: "int", label: "Days after the advance is received", req: true, hint: "0 to 365" },
    ...(!step.last && above.length ? { after: { t: "many", label: "Waits for", o: above.map((x) => [x.id, x.title]), opt: false, big: true } } : {}), priority: { t: "select", label: "Priority", req: true, o: ["Normal", "High", "Urgent"] }, proof: { t: "bool", label: "Needs proof to finish", opt: false } };
  return <><FormModal title="Change step" fields={fields} init={{ title: step.title, dept: step.dept, day: step.day, after: step.after, priority: step.priority, proof: step.proof }} intro={step.auto ? AUTO[step.auto] : undefined}
    foot={!step.last ? <button type="button" className="btn q d ops-left" onClick={() => setAsk(true)}>Remove</button> : undefined} send={send} close={close} />
    {ask && <Confirm title={`Remove “${step.title}”?`} text="Schools already onboarding keep it." no="Keep it" yes="Remove" bad close={() => setAsk(false)}
      run={async () => { await save(withoutStep(all, step.id)); close(); }} />}</>;
}
