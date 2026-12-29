// Logging a school visit, call or demo: which school, who was met, what happened, and the proof that makes it count.
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react"; import { BellRing, Camera, Check, ChevronDown, Plus, Search, ShieldCheck, TriangleAlert } from "lucide-react";
import { api, day, iso, plus, refresh, toast, useBoot, useGet, type Any, ApiError } from "./lib.tsx"; import { Field, Modal, pause } from "./ui.tsx"; import { FileField, Files, upload } from "./files.tsx"; import "./visit.css";

const MODES = ["Call", "WhatsApp", "Visit", "Meeting", "Message", "Referral"];
export const NEXT = ["Call back", "Meet the principal", "Meet the correspondent", "Visit the school", "Send a WhatsApp", "Give a demo", "Send the proposal", "Send the quotation", "Follow up on payment"];
const TIMES = Array.from({ length: 23 }, (_, i) => `${String(8 + (i >> 1)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);
const PROOF: Any = { Call: "A screenshot of the call log", Message: "A screenshot of the chat", WhatsApp: "A screenshot of the chat", Referral: "A screenshot of the referral message", Visit: "A photo at the school, or a signed card", Meeting: "A photo at the school, or a signed card", Demo: "A photo of the demo" };
const CLOSED = ["won", "lost", "on_hold"];
const hour = (t: string) => new Date(`2000-01-01T${t}:00`).toLocaleTimeString("en-IN", { hour: "numeric", ...(t.endsWith(":00") ? {} : { minute: "2-digit" }) });
const weekday = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });

/** One question answered from a list. Long lists stay folded away until they are opened. */
function Choose({ label, v, set, bad, opt, none = "Choose", children }: { label: string; v: string; set: (v: string) => void; bad?: string; opt?: boolean; none?: string; children: ReactNode }) {
  const id = useId();
  return <div className="vs-field"><label className="vs-label" htmlFor={id}>{label}{opt && <span className="faint"> (optional)</span>}</label><select id={id} className="in" aria-invalid={!!bad} value={v} onChange={(e) => set(e.target.value)}><option value="" disabled={!opt}>{none}</option>{children}</select>{bad && <span className="err" role="alert">{bad}</span>}</div>;
}
/** The day and time of the next step from two lists, with what is already booked marked in the times. */
export function When({ on, at, setOn, setAt, badOn, badAt, booked, optTime }: { on?: string; at?: string; setOn: (v: string) => void; setAt: (v: string) => void; badOn?: string; badAt?: string; booked: Any[]; optTime?: boolean }) {
  const today = iso(), days = Array.from({ length: 7 }, (_, i) => plus(today, i)), [far, setFar] = useState(!!on && !days.includes(on)), [odd, setOdd] = useState(!!at && !TIMES.includes(at)), clockNow = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const busy = new Map(booked.filter((x) => x.on === on && x.time).map((x) => [String(x.time).slice(0, 5), x.school]));
  return <div className="vs-two">
    <div><Choose label="Which day?" v={far ? "far" : on || ""} bad={far ? undefined : badOn} set={(x) => { setFar(x === "far"); setOn(x === "far" ? "" : x); }}>{days.map((d, i) => <option key={d} value={d}>{i === 0 ? "Today" : i === 1 ? "Tomorrow" : `${weekday(d, { weekday: "short" })}, ${weekday(d, { day: "numeric", month: "short" })}`}</option>)}<option value="far">Another date</option></Choose>
      {far && <><input className="in vs-extra" type="date" aria-label="Choose the date" aria-invalid={!!badOn} min={today} value={on || ""} onChange={(e) => setOn(e.target.value)} />{badOn && <span className="err" role="alert">{badOn}</span>}</>}</div>
    <div><Choose label="What time?" opt={optTime} none={optTime ? "Any time" : "Choose"} v={odd ? "odd" : at || ""} bad={odd ? undefined : badAt} set={(x) => { setOdd(x === "odd"); setAt(x === "odd" ? "" : x); }}>{TIMES.filter((x) => on !== today || x > clockNow || x === at).map((x) => <option key={x} value={x}>{hour(x)}{busy.has(x) ? `, ${busy.get(x)}` : ""}</option>)}<option value="odd">Another time</option></Choose>
      {odd && <><input className="in vs-extra" type="time" aria-label="Choose the time" aria-invalid={!!badAt} value={at || ""} onChange={(e) => setAt(e.target.value)} />{badAt && <span className="err" role="alert">{badAt}</span>}</>}</div>
  </div>;
}
/** The next step from the usual ones, or in your own words. */
function NextStep({ v, set, bad }: { v?: string; set: (v: string) => void; bad?: string }) {
  const [own, setOwn] = useState(!!v && !NEXT.includes(v));
  return <div><Choose label="What will you do next?" v={own ? "other" : v || ""} bad={own ? undefined : bad} set={(x) => { setOwn(x === "other"); set(x === "other" ? "" : x); }}>{NEXT.map((x) => <option key={x}>{x}</option>)}<option value="other">Something else</option></Choose>
    {own && <><input className="in vs-extra" aria-label="Write the next step" placeholder="Write the next step" maxLength={160} aria-invalid={!!bad} value={v || ""} onChange={(x) => set(x.target.value)} />{bad && <span className="err" role="alert">{bad}</span>}</>}</div>;
}
/** What this person already has booked, so two schools don't get the same hour. */
const useBooked = (skip?: string): Any[] => { const b = useBoot(), desk = useGet(...(b.me.depts.includes("SALES") || b.me.ceo ? ["/sales/desk"] : [null])).data as Any | undefined; return desk ? [...desk.late, ...desk.soon].filter((x: Any) => x.id !== skip).map((x: Any) => ({ on: x.next_on, time: x.next_time, school: x.school })).concat(desk.planned.map((x: Any) => ({ on: x.on_date, time: x.follow_up_time, school: x.school }))) : []; };

/** Moving a sale on the pipeline asks the same three things a logged visit does, and saves them with the move. */
export function MoveSheet({ deal, to, label, close, send }: { deal: Any; to: string; label: string; close: () => void; send: (v: Any) => Promise<any> }) {
  const b = useBoot(), ahead = deal.next_on && deal.next_on >= iso(), [v, set] = useState<Any>({ next_step: deal.next_step || "", next_on: ahead ? deal.next_on : "", next_time: ahead ? String(deal.next_time || "").slice(0, 5) : "" }), [bad, setBad] = useState<ApiError | null>(null), [busy, wait] = useState(false), booked = useBooked(deal.id);
  const put = (k: string) => (x: string) => { set((o) => ({ ...o, [k]: x })); setBad(null); }, err = (k: string) => (bad?.field === k ? bad.message : undefined);
  const save = async (e: FormEvent) => { e.preventDefault(); if (busy) return; wait(true); try { await send(v); toast(`Moved to ${label}`); refresh(); close(); } catch (x: any) { setBad(x); if (!x.field || !(x.field in v)) toast(x.message, true); } finally { wait(false); } };
  return <Modal title={`${deal.title}: ${label}`} close={close} cls="vs-dlg"><form onSubmit={save} noValidate>
    <div className="db vs">
      <NextStep v={v.next_step} set={put("next_step")} bad={err("next_step")} />
      <When on={v.next_on} at={v.next_time} setOn={put("next_on")} setAt={put("next_time")} badOn={err("next_on")} badAt={err("next_time")} booked={booked} />
      {bad && !(bad.field && bad.field in v) && <p className="vs-count no" role="alert"><TriangleAlert aria-hidden />{bad.message}</p>}
    </div>
    <div className="df"><span className="grow" /><button type="button" className="btn q" onClick={close}>Cancel</button><button type="submit" className="btn p" disabled={busy}>Move to {label}</button></div>
  </form></Modal>;
}

const PRICED: Any = { proposal: "Needs an approved proposal.", negotiation: "Needs an approved proposal.", signed: "Needs an approved proposal and the signed agreement.", won: "Needs the signed agreement, the advance received by Finance and Spotlight registration." };

/** The kind of contact the next step asked for, so logging it starts on the right one. */
const asked = (step?: string) => (!step ? "Visit" : /whats ?app/i.test(step) ? "WhatsApp" : /^(send|share)/i.test(step) ? "Message" : /meet/i.test(step) ? "Meeting" : /visit|demo/i.test(step) ? "Visit" : "Call");
/** What the server may refuse that sits under More details: those are opened when it does. */
const HIDDEN = ["fee_range", "wants", "concerns", "spotlight", "board", "person_role", "owner_id"];

export function LogForm({ close, deal, school, visit }: { close: () => void; deal?: Any; school?: { id: string; name: string }; visit?: Any }) {
  const b = useBoot(), k = b.kinds.deal, fixed = !!(deal || visit || school), top = useRef<HTMLDivElement>(null);
  const [v, set] = useState<Any>({ type: visit?.type || asked(deal?.next_step), school_id: deal?.school_id || visit?.school_id || school?.id || null, new_school: false, board: "", files: [] });
  const [e, err] = useState<ApiError | null>(null), [busy, wait] = useState(""), [more, setMore] = useState(false), sid = v.new_school ? null : v.school_id;
  const people = useGet(...(sid ? ["/r/", "contact", `?limit=12&school_id=${sid}`] : [null])), known: Any[] = people.data?.rows || [], [other, setOther] = useState(false), typing = v.new_school || other;
  const saved = useGet(...(sid ? ["/r/", "school", "/" + sid] : [null])), sc: Any | null = sid && saved.data?.row?.id === sid ? saved.data.row : null;
  const sales = useGet(...(sid && k && !deal ? ["/r/", "deal", `?limit=20&school_id=${sid}`] : [null])), open: Any[] = (sales.data?.rows || []).filter((x: Any) => !["won", "lost"].includes(x.stage) && (!visit?.deal_id || x.id === visit.deal_id));
  const cur: Any | null = v.new_school ? null : deal || open.find((x) => x.id === v.deal_id) || (open.length === 1 ? open[0] : null);
  const stage: string | undefined = v.stage || cur?.stage || (v.new_school ? "lead" : undefined), waiting = !!stage && CLOSED.includes(stage), mine = b.me.ceo || b.me.heads?.includes("SALES"), booked = useBooked(cur?.id);
  const students = v.students ?? sc?.students ?? "", fee = v.fee_range ?? sc?.fee_range ?? "Not yet known", late = cur?.next_on && cur.next_on < iso();
  const put = (f: string) => (x: any) => { set((o: Any) => ({ ...o, [f]: x, ...(f === "school_id" || f === "new_school" ? { contact_id: null, deal_id: null, stage: undefined, students: undefined, fee_range: undefined } : {}) })); err(null); if (f === "school_id" || f === "new_school") setOther(false); };
  const bad = (f: string) => (e?.field === f ? e.message : undefined), choice = (o: any[]) => o.map((x) => { const id = Array.isArray(x) ? x[0] : x; return <option key={id}>{id}</option>; });
  const F = (f: string, d: Any, auto = false) => <Field f={d} v={v[f]} set={put(f)} bad={bad(f)} auto={auto} />;
  const send = async (x: FormEvent) => {
    x.preventDefault(); if (busy) return; wait("busy"); err(null);
    try {
      const r = await api("/sales/log", { ...v, contact_id: typing ? null : v.contact_id, person_name: typing ? v.person_name : null, school_id: v.new_school ? null : v.school_id,
        students: v.new_school ? v.students : v.students || undefined, deal_id: v.new_school ? null : cur?.id || visit?.deal_id || null, start_sale: !v.new_school && !cur && !!v.stage, visit_id: visit?.id, stage: cur && stage === cur.stage ? undefined : stage });
      wait("good"); await pause(260); close(); refresh(); toast(r.counted ? "Saved and counted" : "Saved. Add proof so it counts.");
    } catch (z: any) { err(z as ApiError); wait(""); if (HIDDEN.includes(z.field)) setMore(true); setTimeout(() => top.current?.querySelector('[aria-invalid="true"]')?.scrollIntoView({ block: "center" }), 60); }
  };
  const fees: any[] = b.kinds.school?.f.fee_range?.o || [], path = (k?.stages || []) as Any[], ready = v.new_school || v.school_id;
  return <Modal title={deal?.school || visit?.school || school?.name || "Log a visit"} cls="vs-dlg" close={close}><form onSubmit={send} noValidate>
    <div className="db vs" ref={top}>
      {!fixed && !v.new_school && <div className="vs-school">{F("school_id", { t: "ref", ref: "school", label: "School", req: true })}<button type="button" className="btn" onClick={() => put("new_school")(true)}><Plus aria-hidden />New school</button></div>}
      {v.new_school && <div className="vs-new"><header><b>New school</b><button type="button" className="btn q s" onClick={() => put("new_school")(false)}><Search aria-hidden />Find an existing one</button></header>
        {F("school_name", { t: "text", label: "School name", req: true }, true)}
        <div className="vs-two">{F("city", { t: "text", label: "Area or city", req: true })}{F("students", { t: "int", label: "Students, about", req: true })}</div>
        <div className="vs-two">{F("person_name", { t: "text", label: "Who you met", req: true })}{F("phone", { t: "tel", label: "Mobile number" })}</div></div>}
      {ready && <>
        <div className="vs-two"><Choose label="How were you in touch?" v={v.type || ""} bad={bad("type")} set={put("type")}>{(visit?.type && !MODES.includes(visit.type) ? [...MODES, visit.type] : MODES).map((x: string) => <option key={x}>{x}</option>)}</Choose>
          {!v.new_school && <Choose label="Spoke to" opt none="Not noted" v={other ? "new" : v.contact_id || ""} bad={bad("contact_id")} set={(x) => { setOther(x === "new"); put("contact_id")(x === "new" ? null : x || null); }}>{known.map((p) => <option key={p.id} value={p.id}>{p.name}{p.role ? `, ${p.role}` : ""}</option>)}<option value="new">Someone new</option></Choose>}</div>
        {other && !v.new_school && <div className="vs-two">{F("person_name", { t: "text", label: "Their name", req: true }, true)}{F("phone", { t: "tel", label: "Mobile number" })}</div>}
        {F("outcome", { t: "long", label: "What was discussed?", req: true })}
        {k && !v.new_school && <>
          {open.length > 1 && !deal && <Choose label="Which sale?" v={cur?.id || ""} set={(x) => set((o: Any) => ({ ...o, deal_id: x, stage: undefined }))}>{open.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</Choose>}
          <Choose label="Where does the school stand?" v={stage || ""} bad={bad("stage")} set={put("stage")}>{path.map((x) => <option key={x.id} value={x.id}>{x.label}{cur?.stage === x.id ? " (now)" : ""}</option>)}</Choose>
          {stage && stage !== cur?.stage && PRICED[stage] && <p className="vs-count no"><TriangleAlert aria-hidden />{PRICED[stage]}</p>}
          {stage === "on_hold" && F("hold_reason", { t: "text", label: "Why is it on hold?", req: true })}
          {stage === "lost" && F("lost_reason", { ...k.f.lost_reason, label: "Why was it lost?", req: true })}
        </>}
        {!waiting && <div className="vs-next">{late && <p className="vs-due late">This follow-up was due {day(cur!.next_on)}</p>}
          <NextStep v={v.next_step} set={put("next_step")} bad={bad("next_step")} />
          <When on={v.follow_up_on} at={v.follow_up_time} setOn={put("follow_up_on")} setAt={put("follow_up_time")} badOn={bad("follow_up_on")} badAt={bad("follow_up_time")} booked={booked} />
          {v.follow_up_on && v.follow_up_time && <p className="vs-sum" role="status"><BellRing aria-hidden />HQ reminds you 15 minutes before.</p>}</div>}
        <div className="vs-field"><span className="vs-label">Proof <span className="faint">({(PROOF[v.type] || "a photo or screenshot").replace(/^A/, "a")})</span></span>
          <FileField set={put("files")} label="Take a photo or choose a file" />
          <p className={"vs-count " + (v.files?.length ? "yes" : "no")} role="status">{v.files?.length ? <><ShieldCheck aria-hidden />This will count towards your targets.</> : <><TriangleAlert aria-hidden />Without proof it is saved, but not counted.</>}</p></div>
        <div className="vs-more"><button type="button" aria-expanded={more} onClick={() => setMore(!more)}>More details<ChevronDown aria-hidden /></button>
          {more && <div className="vs">
            <div className="vs-two">{!v.new_school && <Field f={{ t: "int", label: "Students, about" }} v={students} set={put("students")} bad={bad("students")} />}<Choose label="Annual fee per student" v={fee} bad={bad("fee_range")} set={put("fee_range")}>{choice(fees)}</Choose>
              {v.new_school && <Choose label="Board" opt none="Not known" v={v.board || ""} bad={bad("board")} set={put("board")}>{choice(b.kinds.school?.f.board.o || [])}</Choose>}</div>
            {typing && F("person_role", { t: "text", label: "Their role, such as Principal" })}
            {F("wants", { t: "text", label: "What the school needs" })}{F("concerns", { t: "text", label: "Concerns or objections" })}
            {k?.f.spotlight && !v.new_school && <Choose label="Spotlight registration" opt none="Not set" v={v.spotlight || cur?.spotlight || ""} bad={bad("spotlight")} set={(x) => put("spotlight")(x || null)}>{choice(k.f.spotlight.o)}</Choose>}
            {v.new_school && mine && F("owner_id", { t: "person", label: "Assigned salesperson" })}
          </div>}</div>
      </>}
    </div>
    <div className="df">{e ? <span className="err grow" role="alert">{e.message}</span> : null}<button type="button" className="btn q x-cancel" onClick={close}>Cancel</button><button className="btn p" disabled={!!busy || !ready}>{busy === "good" ? <Check aria-hidden /> : busy ? "Saving" : "Save"}</button></div>
  </form></Modal>;
}

const WHY = ["First meeting", "Give a demo", "Discuss the proposal", "Follow up", "Collect a payment", "Get the agreement signed"];
/** Books a visit, meeting, demo or call for later. Five answers, four of them from lists. */
export function PlanForm({ close, init = {} }: { close: () => void; init?: Any }) {
  const b = useBoot(), [v, set] = useState<Any>({ type: "Visit", owner_id: b.me.id, ...init }), [own, setOwn] = useState(!!init.purpose && !WHY.includes(init.purpose)), [e, err] = useState<ApiError | null>(null), [busy, wait] = useState(false), booked = useBooked();
  const sales = useGet(...(v.school_id && b.kinds.deal ? ["/r/", "deal", `?limit=20&school_id=${v.school_id}`] : [null])), open: Any[] = (sales.data?.rows || []).filter((x: Any) => !["won", "lost"].includes(x.stage)), lead = b.assign.length > 1 && (b.me.ceo || b.me.heads.includes("SALES"));
  const put = (k: string) => (x: any) => { set((o: Any) => ({ ...o, [k]: x })); if (e?.field === k) err(null); }, bad = (k: string) => (e?.field === k ? e.message : undefined);
  const send = async (x: FormEvent) => { x.preventDefault(); if (busy) return;
    const miss = ([["school_id", "Choose the school."], ["purpose", "Say what it is for."], ["on_date", "Choose the day."]] as const).find(([k]) => !String(v[k] || "").trim()); if (miss) return err(new ApiError(400, miss[1], miss[0]));
    wait(true); try { await api("/r/visit", { ...v, follow_up_time: v.follow_up_time || null, deal_id: v.deal_id || (open.length === 1 ? open[0].id : null) }); toast(`${v.type} planned`); refresh(); close(); } catch (z) { err(z as ApiError); wait(false); } };
  return <Modal title="Plan a visit" cls="vs-dlg" close={close}><form onSubmit={send} noValidate><div className="db vs">
    <Field f={{ t: "ref", ref: "school", label: "School", req: true }} v={v.school_id} set={put("school_id")} bad={bad("school_id")} />
    <div className="vs-two"><Choose label="What kind?" v={v.type} bad={bad("type")} set={put("type")}>{["Visit", "Meeting", "Demo", "Call"].map((x) => <option key={x}>{x}</option>)}</Choose>
      <div><Choose label="What is it for?" v={own ? "other" : v.purpose || ""} bad={own ? undefined : bad("purpose")} set={(x) => { setOwn(x === "other"); put("purpose")(x === "other" ? "" : x); }}>{WHY.map((x) => <option key={x}>{x}</option>)}<option value="other">Something else</option></Choose>{own && <><input className="in vs-extra" aria-label="Write what it is for" placeholder="Write what it is for" aria-invalid={!!bad("purpose")} value={v.purpose || ""} onChange={(x) => put("purpose")(x.target.value)} />{bad("purpose") && <span className="err" role="alert">{bad("purpose")}</span>}</>}</div></div>
    <When optTime on={v.on_date} at={v.follow_up_time} setOn={put("on_date")} setAt={put("follow_up_time")} badOn={bad("on_date")} badAt={bad("follow_up_time")} booked={booked} />
    {open.length > 1 && <Choose label="Which sale?" opt none="Not linked" v={v.deal_id || ""} set={(x) => put("deal_id")(x || null)}>{open.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</Choose>}
    {lead && <Choose label="Who will go?" v={v.owner_id || ""} bad={bad("owner_id")} set={put("owner_id")}>{b.assign.map((p: Any) => <option key={p.id} value={p.id}>{p.name}</option>)}</Choose>}
  </div><div className="df">{e && !["school_id", "purpose", "on_date"].includes(e.field || "") ? <span className="err grow" role="alert">{e.message}</span> : null}<button type="button" className="btn q x-cancel" onClick={close}>Cancel</button><button className="btn p" disabled={busy}>{busy ? "Saving" : "Plan it"}</button></div></form></Modal>;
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
  const r = d.row; if (r.stage !== "done") return null; const files: Any[] = d.proof || [];
  return <section className="sect"><header><h2>Proof</h2><ProofButton id={r.id} label={files.length ? "Add more" : "Add proof"} /></header>{files.length ? <Files list={files} pics /> : <p className="vs-count no">{r.needs_proof ? <><TriangleAlert aria-hidden />Not counted until proof is added.</> : "Logged before proof was asked for."}</p>}</section>;
}
