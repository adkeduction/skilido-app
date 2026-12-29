// Logging a school visit, call or demo: which school, who was met, what happened, and the proof that makes it count.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react"; import { BellRing, Camera, CalendarDays, Check, ChevronRight, MapPin, MessageCircle, MessageSquare, Phone, ShieldCheck, TriangleAlert, UserPlus, Users } from "lucide-react";
import { api, day, iso, plus, refresh, toast, useBoot, useGet, type Any, ApiError } from "./lib.tsx"; import { Field, Modal, pause, useGo } from "./ui.tsx"; import { FileField, Files, upload } from "./files.tsx"; import "./visit.css";

const MODES = ["Call", "WhatsApp", "Visit", "Meeting", "Message", "Referral"];
const MODE_ICON: Any = { Call: Phone, WhatsApp: MessageCircle, Visit: MapPin, Meeting: Users, Message: MessageSquare, Referral: UserPlus, Demo: Users };
export const NEXT = ["Call back", "Meet the principal", "Meet the correspondent", "Visit the school", "Send a WhatsApp", "Give a demo", "Send the proposal", "Send the quotation", "Follow up on payment"];
/** Each part of the day, from its first half hour up to the hour it ends, in minutes. */
const PARTS: [string, number, number][] = [["Morning", 540, 720], ["Afternoon", 720, 1020], ["Evening", 1020, 1200]];
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const minutes = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
const partOf = (t?: string) => Math.max(0, PARTS.findIndex(([, a, z]) => !!t && minutes(t) >= a && minutes(t) < z));
const PROOF: Any = { Call: "A screenshot of the call log", Message: "A screenshot of the chat", WhatsApp: "A screenshot of the chat", Referral: "A screenshot of the referral message", Visit: "A photo at the school, or a signed card", Meeting: "A photo at the school, or a signed card", Demo: "A photo of the demo" };
const CLOSED = ["won", "lost", "on_hold"];
const hour = (t: string) => new Date(`2000-01-01T${t}:00`).toLocaleTimeString("en-IN", { hour: "numeric", ...(t.endsWith(":00") ? {} : { minute: "2-digit" }) });
const weekday = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });

/** Opens the browser's own date picker from a tile at the end of the strip, for a day further off. */
function Later({ value, min, set, on, children }: { value: string; min: string; set: (v: string) => void; on: boolean; children: ReactNode }) {
  const r = useRef<HTMLInputElement>(null);
  return <span className="vs-other"><button type="button" className={"vs-day" + (on ? " on" : "")} aria-label="Choose a later date" onClick={() => { const el = r.current!; try { el.showPicker(); } catch { el.focus(); el.click(); } }}>{children}</button><input ref={r} type="date" tabIndex={-1} aria-hidden min={min} value={value} onChange={(e) => set(e.target.value)} /></span>;
}
/** The day and time of the next step: two weeks to swipe through, then a half hour in the morning, afternoon or evening. */
export function When({ on, at, setOn, setAt, badOn, badAt, booked }: { on?: string; at?: string; setOn: (v: string) => void; setAt: (v: string) => void; badOn?: string; badAt?: string; booked: Any[] }) {
  const today = iso(), days = Array.from({ length: 14 }, (_, i) => plus(today, i)), far = !!on && !days.includes(on), clockNow = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const [part, setPart] = useState(() => partOf(at || clockNow)), [, from, to] = PARTS[part];
  const taken = booked.filter((x) => x.on === on).sort((a, b) => (a.time || "99").localeCompare(b.time || "99")), busy = new Set(taken.map((x) => String(x.time || "").slice(0, 5)));
  const times = Array.from({ length: (to - from) / 30 }, (_, i) => hhmm(from + i * 30));
  if (at && partOf(at) === part && !times.includes(at)) times.push(at), times.sort();   // a time saved earlier that isn't on a half hour
  // another day can make the chosen time unusable: it is then chosen again
  const gone = (t: string) => (on === today && t <= clockNow) || busy.has(t);
  useEffect(() => { if (at && on && gone(at)) setAt(""); }, [on]);
  return <>
    <div className="vs-field"><span className="vs-label" id="vs-on">Which day?</span>
      <div className="vs-days" role="radiogroup" aria-labelledby="vs-on" aria-invalid={!!badOn}>{days.map((d, i) => <button type="button" role="radio" aria-checked={on === d} key={d} onClick={() => setOn(d)}><small>{i === 0 ? "Today" : weekday(d, { weekday: "short" })}</small><b>{weekday(d, { day: "numeric" })}</b><small>{weekday(d, { month: "short" })}</small></button>)}
        <Later min={today} value={on || ""} set={setOn} on={far}>{far ? <><small>{weekday(on!, { weekday: "short" })}</small><b>{weekday(on!, { day: "numeric" })}</b><small>{weekday(on!, { month: "short" })}</small></> : <><CalendarDays aria-hidden /><small>Later</small></>}</Later></div>
      {badOn && <span className="err" role="alert">{badOn}</span>}</div>
    <div className="vs-field"><span className="vs-label" id="vs-at">What time?</span>
      <div className="vs-pick" role="group" aria-label="Part of the day">{PARTS.map(([l], i) => <button type="button" aria-pressed={part === i} key={l} onClick={() => setPart(i)}>{l}</button>)}</div>
      <div className="vs-slots" role="radiogroup" aria-labelledby="vs-at" aria-invalid={!!badAt}>{times.map((t) => <button type="button" role="radio" aria-checked={at === t} disabled={gone(t)} key={t} onClick={() => setAt(t)}>{hour(t)}{busy.has(t) && <small>Booked</small>}</button>)}</div>
      {badAt && <span className="err" role="alert">{badAt}</span>}</div>
    {!!taken.length && <div className="vs-taken"><b>Already on this day</b><ul>{taken.map((x, i) => <li key={i}><span className="num">{x.time ? hour(String(x.time).slice(0, 5)) : "Any time"}</span>{x.what}, {x.school}</li>)}</ul></div>}
  </>;
}
const Part = ({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) => <fieldset className="vs-part"><legend>{title}{note && <small>{note}</small>}</legend>{children}</fieldset>;
const Pills = ({ label, v, set, o, bad, opt }: { label: string; v: any; set: (v: any) => void; o: [string, ReactNode][]; bad?: string; opt?: boolean }) => <div className="vs-field"><span className="vs-label">{label}{opt && <span className="faint"> (optional)</span>}</span><div className={"vs-chips" + (bad ? " bad" : "")} role="radiogroup" aria-label={label} aria-invalid={!!bad}>{o.map(([k, l]) => <button type="button" role="radio" aria-checked={v === k} key={k} onClick={() => set(opt && v === k ? null : k)}>{l}</button>)}</div>{bad && <span className="err" role="alert">{bad}</span>}</div>;

/** Moving a sale on the pipeline asks the same three things a logged visit does, and saves them with the move. */
export function MoveSheet({ deal, to, label, close, send }: { deal: Any; to: string; label: string; close: () => void; send: (v: Any) => Promise<any> }) {
  const b = useBoot(), ahead = deal.next_on && deal.next_on >= iso(), [v, set] = useState<Any>({ next_step: deal.next_step || "", next_on: ahead ? deal.next_on : "", next_time: ahead ? String(deal.next_time || "").slice(0, 5) : "" }), [bad, setBad] = useState<ApiError | null>(null), [busy, wait] = useState(false), [own, setOwn] = useState(!!deal.next_step && !NEXT.includes(deal.next_step));
  const desk = useGet("/sales/desk").data as Any | undefined, booked: Any[] = desk ? [...desk.late, ...desk.soon].filter((x: Any) => x.id !== deal.id).map((x: Any) => ({ on: x.next_on, time: x.next_time, school: x.school, what: x.next_step || "Follow up" })).concat(desk.planned.map((x: Any) => ({ on: x.on_date, time: x.follow_up_time, school: x.school, what: x.purpose }))) : [];
  const put = (k: string) => (x: string) => { set((o) => ({ ...o, [k]: x })); setBad(null); }, err = (k: string) => (bad?.field === k ? bad.message : undefined);
  const save = async (e: FormEvent) => { e.preventDefault(); if (busy) return; wait(true); try { await send(v); toast(`Moved to ${label}`); refresh(); close(); } catch (x: any) { setBad(x); if (!x.field || !(x.field in v)) toast(x.message, true); } finally { wait(false); } };
  return <Modal title={`${deal.title}: ${label}`} close={close} cls="vs-dlg"><form onSubmit={save} noValidate>
    <div className="db vs">
      <div className="vs-field"><label className="vs-label" htmlFor="mv-next">What will you do next?</label>
        <select id="mv-next" className="in" aria-invalid={!!err("next_step")} value={own ? "other" : v.next_step} onChange={(x) => { const o = x.target.value === "other"; setOwn(o); put("next_step")(o ? "" : x.target.value); }}><option value="" disabled>Choose the next step</option>{NEXT.map((x) => <option key={x}>{x}</option>)}<option value="other">Something else</option></select>
        {own && <input className="in" aria-label="Write the next step" placeholder="Write the next step" maxLength={160} value={v.next_step} onChange={(x) => put("next_step")(x.target.value)} />}
        {err("next_step") && <span className="err" role="alert">{err("next_step")}</span>}</div>
      <When on={v.next_on} at={v.next_time} setOn={put("next_on")} setAt={put("next_time")} badOn={err("next_on")} badAt={err("next_time")} booked={booked} />
      {bad && !(bad.field && bad.field in v) && <p className="vs-count no" role="alert"><TriangleAlert aria-hidden />{bad.message}</p>}
    </div>
    <div className="df"><span className="grow" /><button type="button" className="btn q" onClick={close}>Cancel</button><button type="submit" className="btn p" disabled={busy}>Move to {label}</button></div>
  </form></Modal>;
}

/** Where the school stands: a bar for how far, a list to choose, and one tap to move it on a step. */
function Track({ k, v, was, set }: { k: Any; v?: string; was?: string; set: (v: string) => void }) {
  const all: Any[] = k.stages, path = all.filter((x) => !["on_hold", "lost"].includes(x.id)), off = all.filter((x) => ["on_hold", "lost"].includes(x.id)), at = path.findIndex((x) => x.id === v), next = at >= 0 ? path[at + 1] : undefined;
  return <div className="vs-field"><label className="vs-label" htmlFor="vs-stage">Where does the school stand?</label>
    <div className={"vs-bar" + (v === "lost" ? " lost" : v === "on_hold" ? " hold" : "")} aria-hidden>{path.map((x, n) => <i key={x.id} className={n <= at ? "done" : ""} />)}</div>
    <div className="vs-stage"><select id="vs-stage" className="in" value={v || ""} onChange={(e) => set(e.target.value)}><option value="" disabled>Choose the stage</option>
      <optgroup label="In order">{path.map((x, n) => <option key={x.id} value={x.id}>{n + 1}. {x.label}{was === x.id ? " (now)" : ""}</option>)}</optgroup><optgroup label="Set aside">{off.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</optgroup></select>
      {next && <button type="button" className="btn" onClick={() => set(next.id)}>Move to {next.label}<ChevronRight aria-hidden /></button>}</div>
  </div>;
}

const PRICED: Any = { proposal: "Needs an approved proposal.", won: "Needs the signed agreement, the advance received by Finance and Spotlight registration." };
/** Not offered when logging a visit; a sale already at one of these still shows where it is. */
const HIDDEN = ["negotiation", "signed"];
const STEPS = ["School", "Visit", "Next visit"];
/** Which step each field sits on, so a refusal from the server opens the right one. */
const AT: Any = { school_id: 0, school_name: 0, city: 0, students: 0, board: 0, fee_range: 0, owner_id: 0, contact_id: 0, person_name: 0, person_role: 0, phone: 0, type: 1, stage: 1, spotlight: 1, hold_reason: 1, lost_reason: 1, outcome: 1, files: 1, next_step: 2, follow_up_on: 2, follow_up_time: 2 };
const phoneOk = (x: string) => /^\+?[\d\s-]+$/.test(x) && x.replace(/\D/g, "").length >= 10;
const idOf = (o: any) => (Array.isArray(o) ? o[0] : o);

/** A school already in HQ, as its profile has it. Read here, changed only there. */
function Profile({ sc, owner, missing, open }: { sc: Any; owner?: string; missing: string[]; open: () => void }) {
  const rows: [string, any][] = [["City", sc.city], ["Board", sc.board], ["Students", sc.students], ["Annual fee per student", sc.fee_range === "Not yet known" ? "" : sc.fee_range], ["Main contact", [sc.contact_name, sc.contact_role].filter(Boolean).join(", ")], ["Phone", sc.phone], ["Email", sc.email], ["Address", sc.address], ["Salesperson", owner]];
  return <section className="vs-school" aria-label="School details">
    <header><b>{sc.name}</b><button type="button" className="btn q s" onClick={open}>{missing.length ? "Complete profile" : "Edit in profile"}<ChevronRight aria-hidden /></button></header>
    <dl>{rows.filter(([l, x]) => x || missing.includes(l)).map(([l, x]) => <div key={l} className={missing.includes(l) ? "gap" : ""}><dt>{l}</dt><dd>{x || "Missing"}</dd></div>)}</dl>
    {!!missing.length && <p className="vs-count no" role="alert"><TriangleAlert aria-hidden />Add {missing.join(" and ").toLowerCase()} under Details in the school's profile, then log the visit.</p>}
  </section>;
}

export function LogForm({ close, deal, school, visit }: { close: () => void; deal?: Any; school?: { id: string; name: string }; visit?: Any }) {
  const b = useBoot(), go = useGo(), k = b.kinds.deal, fixed = !!(deal || visit || school), top = useRef<HTMLDivElement>(null);
  const [v, set] = useState<Any>({ type: visit?.type || null, school_id: deal?.school_id || visit?.school_id || school?.id || null, new_school: false, board: "", files: [] });
  const [e, err] = useState<{ field?: string; message: string } | null>(null), [busy, wait] = useState(""), [step, setStep] = useState(0), sid = v.new_school ? null : v.school_id;
  const people = useGet(...(sid ? ["/r/", "contact", `?limit=12&school_id=${sid}`] : [null])), known: Any[] = sid ? people.data?.rows || [] : [], [other, setOther] = useState(false);
  const saved = useGet(...(sid ? ["/r/", "school", "/" + sid] : [null])), sc: Any | null = sid && saved.data?.row?.id === sid ? saved.data.row : null;
  const sales = useGet(...(sid && k && !deal ? ["/r/", "deal", `?limit=20&school_id=${sid}`] : [null])), open: Any[] = (sales.data?.rows || []).filter((x: Any) => !["won", "lost"].includes(x.stage) && (!visit?.deal_id || x.id === visit.deal_id));
  const cur: Any | null = v.new_school ? null : deal || open.find((x) => x.id === v.deal_id) || (open.length === 1 ? open[0] : null);
  const stage: string | undefined = v.stage || cur?.stage || (v.new_school ? "lead" : undefined), closed = !!stage && CLOSED.includes(stage), mine = b.me.ceo || b.me.heads?.includes("SALES");
  const [ownStep, setOwnStep] = useState(false), desk = useGet(...(b.me.depts.includes("SALES") || b.me.ceo ? ["/sales/desk"] : [null])).data as Any | undefined;
  const booked: Any[] = desk ? [...desk.late, ...desk.soon].filter((x: Any) => x.id !== cur?.id).map((x: Any) => ({ on: x.next_on, time: x.next_time, school: x.school, what: x.next_step || "Follow up" })).concat(desk.planned.map((x: Any) => ({ on: x.on_date, time: x.follow_up_time, school: x.school, what: x.purpose }))) : [];
  const late = cur?.next_on && cur.next_on < iso(), soon = cur?.next_on && !late && cur.next_on <= plus(iso(), 2);
  // who was met: a saved contact (chosen for them when there is only one), or a new one started from what the school's profile says
  const typing = v.new_school || other || (!!sid && !!people.data && !known.length);
  const picked: Any | null = typing ? null : known.find((p) => p.id === v.contact_id) || (known.length === 1 ? known[0] : null);
  const from: Any = typing && !other && !v.new_school && sc ? { person_name: sc.contact_name, person_role: sc.contact_role, phone: sc.phone } : {};
  const person = (f: "person_name" | "person_role" | "phone"): string => v[f] ?? from[f] ?? "";
  const missing = sc ? [!sc.board && "Board", (!sc.fee_range || sc.fee_range === "Not yet known") && "Annual fee per student"].filter(Boolean) as string[] : [];
  const put = (f: string) => (x: any) => { set((o: Any) => ({ ...o, [f]: x, ...(f === "school_id" || f === "new_school" ? { contact_id: null, deal_id: null, stage: undefined, person_name: undefined, person_role: undefined, phone: undefined } : f === "contact_id" ? { person_role: undefined, phone: undefined } : {}) })); err(null); };
  const bad = (f: string) => (e?.field === f ? e.message : undefined);
  const F = (f: string, d: Any, auto = false) => <Field f={d} v={v[f]} set={put(f)} bad={bad(f)} auto={auto} />;
  const P = (f: "person_name" | "person_role" | "phone", label: string) => <Field f={{ t: "text", label, req: true }} v={person(f)} set={put(f)} bad={bad(f)} />;
  const openProfile = () => { close(); go("?r=school:" + sid); };

  /** What is still needed on one step, the first thing first. */
  const lacking = (n: number): [string, string] | null => {
    if (n === 0) {
      if (v.new_school) {
        if (!String(v.school_name || "").trim()) return ["school_name", "Write the school's name."];
        if (!String(v.city || "").trim()) return ["city", "Write the area or city."];
        if (!(Number(v.students) > 0)) return ["students", "Write how many students it has."];
        if (!v.board) return ["board", "Choose the board."];
        if (!v.fee_range || v.fee_range === "Not yet known") return ["fee_range", "Choose the annual fee per student."];
      } else {
        if (!v.school_id) return ["school_id", "Choose the school."];
        if (!sc || !people.data) return ["school_id", "Still loading the school. Try again in a moment."];
        if (missing.length) return ["school_id", "Add the board and annual fee in the school's profile first."];
      }
      if (!picked && !String(person("person_name")).trim()) return [typing ? "person_name" : "contact_id", "Choose or write who you were in touch with."];
      if (!(picked?.role || String(person("person_role")).trim())) return ["person_role", "Write their designation."];
      if (!picked?.phone) { const m = String(person("phone")).trim(); if (!m) return ["phone", "Write their mobile number."]; if (!phoneOk(m)) return ["phone", "Write a mobile number of at least 10 digits."]; }
    }
    if (n === 1) {
      if (!v.type) return ["type", "Choose how you were in touch."];
      if (stage === "on_hold" && !String(v.hold_reason || cur?.hold_reason || "").trim()) return ["hold_reason", "Say why it is on hold."];
      if (stage === "lost" && !v.lost_reason && cur?.stage !== "lost") return ["lost_reason", "Say why it was lost."];
      if (!String(v.outcome || "").trim()) return ["outcome", "Write what happened."];
    }
    if (n === 2 && (!closed || v.next_step || v.follow_up_on || v.follow_up_time)) {
      if (!String(v.next_step || "").trim()) return ["next_step", "Choose the purpose of the next visit."];
      if (!v.follow_up_on) return ["follow_up_on", "Choose the date."];
      if (!v.follow_up_time) return ["follow_up_time", "Choose the time."];
    }
    return null;
  };
  const stop = (field: string | undefined, message: string) => {
    err({ field, message }); if (field && field in AT) setStep(AT[field]);
    setTimeout(() => document.querySelector('.vs [aria-invalid="true"]')?.scrollIntoView({ block: "center" }), 80);
  };
  const jump = (n: number) => {
    for (let i = 0; i < n; i++) { const m = lacking(i); if (m) return stop(m[0], m[1]); }
    err(null); setStep(n); top.current?.scrollTo({ top: 0 });
  };
  const send = async (x: FormEvent) => {
    x.preventDefault(); if (busy) return;
    if (step < 2) return jump(step + 1);
    for (let i = 0; i < 3; i++) { const m = lacking(i); if (m) return stop(m[0], m[1]); }
    wait("busy"); err(null);
    try {
      const { students, board, fee_range, ...rest } = v;
      const r = await api("/sales/log", { ...rest, ...(v.new_school ? { students, board, fee_range } : {}), contact_id: picked?.id || null, person_name: picked ? null : person("person_name"), person_role: picked?.role ? null : person("person_role"), phone: picked?.phone ? null : person("phone"), school_id: v.new_school ? null : v.school_id,
        deal_id: v.new_school ? null : cur?.id || visit?.deal_id || null, start_sale: !v.new_school && !cur && !!v.stage, visit_id: visit?.id, stage: cur && stage === cur.stage ? undefined : stage });
      wait("good"); await pause(260); close(); refresh(); toast(r.counted ? "Saved and counted" : "Saved. Add proof so it counts.");
    } catch (z: any) { wait(""); stop((z as ApiError).field, z.message); }
  };
  const fees: string[] = (b.kinds.school?.f.fee_range?.o.map(idOf) || []).filter((x: string) => x !== "Not yet known"), boards: string[] = b.kinds.school?.f.board.o.map(idOf) || [];
  const kStages = k && { ...k, stages: k.stages.filter((x: Any) => !HIDDEN.includes(x.id) || x.id === cur?.stage).map((x: Any) => (x.id === "won" ? { ...x, label: "Won / School onboarded" } : x)) };
  const nextOwn = ownStep || (!!v.next_step && !NEXT.includes(v.next_step));
  return <Modal title={deal?.school || visit?.school || school?.name || "Log a school visit"} cls="vs-dlg" close={close}><form onSubmit={send} noValidate>
    <ol className="vs-steps">{STEPS.map((l, n) => <li key={l}><button type="button" aria-current={step === n ? "step" : undefined} className={n < step ? "done" : ""} onClick={() => jump(n)}><i>{n < step ? <Check aria-hidden /> : n + 1}</i>{l}</button></li>)}</ol>
    <div className="db vs" ref={top}>
      {step === 0 && <>
        <Part title="School">
          {!fixed && <div className="vs-pick" role="radiogroup" aria-label="Is the school already in HQ?">{[[false, "Already in HQ"], [true, "New school"]].map(([is, l]) => <button type="button" role="radio" aria-checked={v.new_school === is} key={String(l)} onClick={() => { put("new_school")(is); setOther(false); }}>{l}</button>)}</div>}
          {v.new_school ? <>
            <div className="vs-grid"><div className="wide">{F("school_name", { t: "text", label: "School name", req: true }, true)}</div>{F("city", { t: "text", label: "Area or city", req: true })}{F("students", { t: "int", label: "Estimated students", req: true })}
              {F("fee_range", { t: "select", label: "Annual fee per student", req: true, o: fees.map((x) => [x, x]) })}{mine && F("owner_id", { t: "ref", ref: "person", label: "Assigned salesperson" })}</div>
            <Pills label="Board" v={v.board || null} set={put("board")} o={boards.map((x) => [x, x])} bad={bad("board")} />
          </> : <>
            {!fixed && F("school_id", { t: "ref", ref: "school", label: "Which school?", req: true })}
            {fixed && bad("school_id") && <span className="err" role="alert">{bad("school_id")}</span>}
            {sc && <Profile sc={sc} owner={saved.data.names?.[sc.owner_id]} missing={missing} open={openProfile} />}
          </>}
        </Part>
        {(v.new_school || (sc && people.data && !missing.length)) && <Part title="Who you were in touch with">
          {!!known.length && <div className={"vs-chips" + (bad("contact_id") ? " bad" : "")} role="radiogroup" aria-label="Who you were in touch with" aria-invalid={!!bad("contact_id")}>{known.map((p) => <button type="button" role="radio" aria-checked={picked?.id === p.id} key={p.id} onClick={() => { setOther(false); put("contact_id")(p.id); }}>{p.name}{p.role && <small>{p.role}</small>}</button>)}<button type="button" role="radio" aria-checked={other} onClick={() => { setOther(true); put("contact_id")(null); }}>Someone new</button></div>}
          {bad("contact_id") && <span className="err" role="alert">{bad("contact_id")}</span>}
          {typing && <div className="vs-grid"><div className="wide">{P("person_name", "Name")}</div>{P("person_role", "Designation, such as Principal")}{P("phone", "Mobile number")}</div>}
          {picked && (!picked.role || !picked.phone) && <div className="vs-grid">{!picked.role && P("person_role", "Designation, such as Principal")}{!picked.phone && P("phone", "Mobile number")}</div>}
        </Part>}
      </>}
      {step === 1 && <>
        <Part title="How were you in touch?">
          <div className="vs-modes" role="radiogroup" aria-label="How were you in touch?" aria-invalid={!!bad("type")}>{(visit?.type && !MODES.includes(visit.type) ? [...MODES, visit.type] : MODES).map((t) => { const I = MODE_ICON[t] || MessageSquare; return <button type="button" role="radio" aria-checked={v.type === t} key={t} onClick={() => put("type")(t)}><I aria-hidden />{t}</button>; })}</div>
          {bad("type") && <span className="err" role="alert">{bad("type")}</span>}
        </Part>
        {k && !v.new_school && v.school_id && <Part title="Where the school stands">
          {open.length > 1 && !deal && <Pills label="Which sale?" v={cur?.id} set={(x) => set((o) => ({ ...o, deal_id: x, stage: undefined }))} o={open.map((x) => [x.id, x.title])} />}
          <Track k={kStages} v={stage} was={cur?.stage} set={put("stage")} />
          {bad("stage") && <span className="err" role="alert">{bad("stage")}</span>}
          {stage && stage !== cur?.stage && PRICED[stage] && <p className="vs-count no"><TriangleAlert aria-hidden />{PRICED[stage]}</p>}
          {stage === "on_hold" && F("hold_reason", { t: "text", label: "Why is it on hold?", req: true })}
          {stage === "lost" && F("lost_reason", { ...k.f.lost_reason, label: "Why was it lost?", req: true })}
          {k.f.spotlight && <div className="vs-field"><span className="vs-label" id="vs-spot">Spotlight registration <span className="faint">(optional)</span></span><div className="vs-pick" role="radiogroup" aria-labelledby="vs-spot">{k.f.spotlight.o.map((o: Any) => { const x = idOf(o), on = (v.spotlight || cur?.spotlight) === x; return <button type="button" role="radio" aria-checked={on} key={x} onClick={() => put("spotlight")(on ? null : x)}>{x}</button>; })}</div></div>}
        </Part>}
        <Part title="What happened">
          {F("outcome", { t: "long", label: "What was discussed", req: true })}
          <details className="vs-more"><summary>Add what they need or any concerns</summary><div className="vs-grid">{F("wants", { t: "text", label: "What the school needs" })}{F("concerns", { t: "text", label: "Concerns or objections" })}</div></details>
          <div className="vs-field"><span className="vs-label">Proof <span className="faint">(optional, {(PROOF[v.type] || "a photo or screenshot").replace(/^A/, "a")})</span></span>
            <FileField set={put("files")} label="Take a photo or choose a file" />
            <p className={"vs-count " + (v.files.length ? "yes" : "no")} role="status">{v.files.length ? <><ShieldCheck aria-hidden />This will count towards your targets.</> : <><TriangleAlert aria-hidden />Without proof it is saved, but not counted.</>}</p></div>
        </Part>
      </>}
      {step === 2 && <Part title="Schedule the next visit" note={closed ? "Optional" : late ? <span className="vs-due late">Overdue since {day(cur.next_on)}</span> : soon ? <span className="vs-due soon">Follow-up due {day(cur.next_on)}</span> : undefined}>
        <div className="vs-field"><Pills label="Purpose" v={nextOwn ? "other" : v.next_step || null} set={(x) => { setOwnStep(x === "other"); put("next_step")(x === "other" ? "" : x); }} o={[...NEXT.map((x) => [x, x] as [string, ReactNode]), ["other", "Something else"]]} bad={bad("next_step")} />
          {nextOwn && <input className="in" autoFocus aria-label="Write the purpose" placeholder="Write the purpose" maxLength={160} value={v.next_step || ""} onChange={(x) => put("next_step")(x.target.value)} />}</div>
        <When on={v.follow_up_on} at={v.follow_up_time} setOn={put("follow_up_on")} setAt={put("follow_up_time")} badOn={bad("follow_up_on")} badAt={bad("follow_up_time")} booked={booked} />
        {v.follow_up_on && v.follow_up_time && <p className="vs-sum" role="status"><BellRing aria-hidden /><span><b>{v.next_step || "Next visit"}</b>{weekday(v.follow_up_on, { weekday: "long", day: "numeric", month: "long" })} at {hour(v.follow_up_time)}. It goes on your tasks, and HQ reminds you 15 minutes before.</span></p>}
      </Part>}
    </div>
    <div className="df">{e ? <span className="err grow" role="alert">{e.message}</span> : <span className="grow" />}
      <button type="button" className={"btn q" + (step ? "" : " x-cancel")} onClick={step ? () => jump(step - 1) : close}>{step ? "Back" : "Cancel"}</button>
      <button className="btn p" disabled={!!busy}>{busy === "good" ? <Check aria-hidden /> : busy ? "Saving" : step < 2 ? "Continue" : "Save visit"}</button></div>
  </form></Modal>;
}

/** Adds the missing proof to a visit already saved: one tap opens the camera or files. */
export function ProofButton({ id, label = "Add proof" }: { id: string; label?: string }) {
  const [busy, wait] = useState(false);
  const add = async (list: FileList | null) => {
    if (!list?.length) return; wait(true);
    try { const files: string[] = []; for (const f of [...list].slice(0, 5)) files.push((await upload(f)).id); await api(`/sales/visit/${id}/proof`, { files }); refresh(); toast("Proof added. It counts now."); }
    catch (z: any) { toast(z.message, true); }
    wait(false);
  };
  return <label className={"btn s vs-proof" + (busy ? " busy" : "")}><Camera aria-hidden />{busy ? "Adding" : label}<input type="file" className="sr" multiple accept="image/*,application/pdf" disabled={busy} onChange={(e) => { void add(e.target.files); e.target.value = ""; }} /></label>;
}
/** The proof on a visit's own panel. */
export function VisitProof({ d }: { d: Any }) {
  const r = d.record; if (r.stage !== "done") return null; const files: Any[] = d.proof || [];
  return <section className="sect"><header><h2>Proof</h2><ProofButton id={r.id} label={files.length ? "Add more" : "Add proof"} /></header>{files.length ? <Files list={files} pics /> : <p className="vs-count no">{r.needs_proof ? <><TriangleAlert aria-hidden />Not counted until proof is added.</> : "Logged before proof was asked for."}</p>}</section>;
}
