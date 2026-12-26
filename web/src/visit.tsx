// Logging a school visit, call or demo: which school, who was met, what happened, and the proof that makes it count.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react"; import { Camera, Check, ShieldCheck, TriangleAlert } from "lucide-react";
import { api, day, iso, plus, refresh, toast, useBoot, useGet, type Any, ApiError } from "./lib.tsx"; import { Field, Modal, pause } from "./ui.tsx"; import { FileField, Files, upload } from "./files.tsx"; import "./visit.css";

const DAYS: [string, number][] = [["Tomorrow", 1], ["In 3 days", 3], ["Next week", 7], ["In 2 weeks", 14]];
const TIMES: [string, string][] = [["10:00", "10 am"], ["12:00", "12 noon"], ["15:00", "3 pm"], ["17:00", "5 pm"]];
const MODES = ["WhatsApp", "Referral", "Call", "Visit", "Message"];
const NEXT = ["Call back", "Meet the principal", "Give a demo", "Send the proposal"];
const PROOF: Any = { Call: "A screenshot of the call log", Message: "A screenshot of the chat", WhatsApp: "A screenshot of the chat", Referral: "A screenshot of the referral message", Visit: "A photo at the school, or a signed card", Meeting: "A photo at the school, or a signed card", Demo: "A photo of the demo" };
const CLOSED = ["won", "lost", "on_hold"];
const PRICED: Any = { proposal: "Needs an approved proposal.", negotiation: "Needs an approved proposal.", signed: "Needs an approved proposal and the signed agreement.", won: "Needs the signed agreement, the advance received by Finance and Spotlight registration." };

const Part = ({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) => <fieldset className="vs-part"><legend>{title}{note && <small>{note}</small>}</legend>{children}</fieldset>;
const Pills = ({ label, v, set, o, bad, opt }: { label: string; v: any; set: (v: any) => void; o: [string, ReactNode][]; bad?: string; opt?: boolean }) => <div className="vs-field"><span className="vs-label">{label}{opt && <span className="faint"> (optional)</span>}</span><div className={"vs-chips" + (bad ? " bad" : "")} role="radiogroup" aria-label={label} aria-invalid={!!bad}>{o.map(([k, l]) => <button type="button" role="radio" aria-checked={v === k} key={k} onClick={() => set(opt && v === k ? null : k)}>{l}</button>)}</div>{bad && <span className="err" role="alert">{bad}</span>}</div>;

/** Where the school stands. The nine steps are in order; on hold and lost sit apart. */
function Track({ k, v, was, set }: { k: Any; v?: string; was?: string; set: (v: string) => void }) {
  const all: Any[] = k.stages, path = all.filter((x) => !["on_hold", "lost"].includes(x.id)), off = all.filter((x) => ["on_hold", "lost"].includes(x.id)), at = path.findIndex((x) => x.id === v);
  const pick = (x: Any, mark: ReactNode, cls = "") => <button type="button" role="radio" aria-checked={v === x.id} key={x.id} className={cls} onClick={() => set(x.id)}><i aria-hidden>{mark}</i><span>{x.label}{was === x.id && <small>now</small>}</span></button>;
  return <div role="radiogroup" aria-label="Pipeline stage"><div className="vs-track">{path.map((x, n) => pick(x, n + 1, at >= 0 && n < at ? "past" : ""))}</div><div className="vs-track off">{off.map((x) => pick(x, x.id === "lost" ? "×" : "II", x.id))}</div></div>;
}

export function LogForm({ close, deal, school, visit }: { close: () => void; deal?: Any; school?: { id: string; name: string }; visit?: Any }) {
  const b = useBoot(), k = b.kinds.deal, fixed = !!(deal || visit || school), top = useRef<HTMLDivElement>(null);
  // the school is already known, so start at the top rather than in the notes box further down
  useEffect(() => { const el = top.current; if (fixed && el) { el.querySelector<HTMLElement>("[role=radio]")?.focus({ preventScroll: true }); el.scrollTop = 0; } }, []);
  const [v, set] = useState<Any>({ type: visit?.type || null, school_id: deal?.school_id || visit?.school_id || school?.id || null, new_school: false, board: "", files: [] });
  const [e, err] = useState<ApiError | null>(null), [busy, wait] = useState(""), sid = v.new_school ? null : v.school_id;
  const people = useGet(...(sid ? ["/r/", "contact", `?limit=12&school_id=${sid}`] : [null])), known: Any[] = people.data?.rows || [], [other, setOther] = useState(false), typing = v.new_school || other || (!!sid && people.data && !known.length);
  const saved = useGet(...(sid ? ["/r/", "school", "/" + sid] : [null])), sc: Any | null = sid && saved.data?.row?.id === sid ? saved.data.row : null;
  const sales = useGet(...(sid && k && !deal ? ["/r/", "deal", `?limit=20&school_id=${sid}`] : [null])), open: Any[] = (sales.data?.rows || []).filter((x: Any) => !["won", "lost"].includes(x.stage) && (!visit?.deal_id || x.id === visit.deal_id));
  const cur: Any | null = v.new_school ? null : deal || open.find((x) => x.id === v.deal_id) || (open.length === 1 ? open[0] : null);
  const stage: string | undefined = v.stage || cur?.stage || (v.new_school ? "lead" : undefined), waiting = !!stage && CLOSED.includes(stage), mine = b.me.ceo || b.me.heads?.includes("SALES");
  const students = v.students ?? sc?.students ?? "", fee = v.fee_range ?? sc?.fee_range ?? "Not yet known", late = cur?.next_on && cur.next_on < iso(), soon = cur?.next_on && !late && cur.next_on <= plus(iso(), 2);
  const put = (f: string) => (x: any) => { set((o: Any) => ({ ...o, [f]: x, ...(f === "school_id" || f === "new_school" ? { contact_id: null, deal_id: null, stage: undefined, students: undefined, fee_range: undefined } : {}) })); err(null); };
  const bad = (f: string) => (e?.field === f ? e.message : undefined);
  const F = (f: string, d: Any, auto = false) => <Field f={d} v={v[f]} set={put(f)} bad={bad(f)} auto={auto} />;
  const send = async (x: FormEvent) => {
    x.preventDefault(); if (busy) return; wait("busy"); err(null);
    try {
      const r = await api("/sales/log", { ...v, contact_id: typing ? null : v.contact_id, person_name: typing ? v.person_name : null, school_id: v.new_school ? null : v.school_id,
        students: v.new_school ? v.students : v.students || undefined, deal_id: v.new_school ? null : cur?.id || visit?.deal_id || null, start_sale: !v.new_school && !cur && !!v.stage, visit_id: visit?.id, stage: cur && stage === cur.stage ? undefined : stage });
      wait("good"); await pause(260); close(); refresh(); toast(r.counted ? "Saved and counted" : "Saved. Add proof so it counts.");
    } catch (z) { err(z as ApiError); wait(""); setTimeout(() => document.querySelector('.vs [aria-invalid="true"]')?.scrollIntoView({ block: "center" }), 60); }
  };
  const fees: string[] = b.kinds.school?.f.fee_range?.o.map((o: Any) => (Array.isArray(o) ? o[0] : o)) || [];
  return <Modal title={deal?.school || visit?.school || school?.name || "Log a school visit or interaction"} cls="vs-dlg" close={close}><form onSubmit={send} noValidate>
    <div className="db vs" ref={top}>
      <Part title="School">
        {!fixed && <div className="vs-pick" role="radiogroup" aria-label="Is the school already in HQ?">{[[false, "Already in HQ"], [true, "New school"]].map(([is, l]) => <button type="button" role="radio" aria-checked={v.new_school === is} key={String(l)} onClick={() => { put("new_school")(is); setOther(false); }}>{l}</button>)}</div>}
        {v.new_school ? <>
          <div className="vs-grid"><div className="wide">{F("school_name", { t: "text", label: "School name", req: true }, true)}</div>{F("city", { t: "text", label: "Area or city", req: true })}{F("students", { t: "int", label: "Estimated students", req: true })}
            {F("fee_range", { t: "select", label: "Annual fee per student", o: fees.map((x) => [x, x]) })}{mine && F("owner_id", { t: "ref", ref: "person", label: "Assigned salesperson" })}</div>
          <Pills label="Board" opt v={v.board || null} set={(x) => put("board")(x || "")} o={(b.kinds.school?.f.board.o || []).map((o: Any) => { const id = Array.isArray(o) ? o[0] : o; return [id, id]; })} />
        </> : <>
          {!fixed && F("school_id", { t: "ref", ref: "school", label: "Search the school", req: true }, true)}
          {sc && <><p className="vs-known"><b>{sc.name}</b><span>{[sc.city, sc.contact_name && `${sc.contact_name}${sc.contact_role ? `, ${sc.contact_role}` : ""}`, sc.phone, saved.data.names?.[sc.owner_id] && `with ${saved.data.names[sc.owner_id]}`].filter(Boolean).join(" · ")}</span></p>
            <div className="vs-grid"><Field f={{ t: "int", label: "Estimated students", req: true }} v={students} set={put("students")} bad={bad("students")} /><Field f={{ t: "select", label: "Annual fee per student", req: true, o: fees.map((x) => [x, x]) }} v={fee} set={put("fee_range")} bad={bad("fee_range")} /></div></>}
        </>}
        {(v.new_school || v.school_id) && <>
          {!!known.length && !v.new_school && <div className="vs-chips" role="radiogroup" aria-label="Who you were in touch with">{known.map((p) => <button type="button" role="radio" aria-checked={!other && v.contact_id === p.id} key={p.id} onClick={() => { setOther(false); put("contact_id")(p.id); }}>{p.name}{p.role && <small>{p.role}</small>}</button>)}<button type="button" role="radio" aria-checked={other} onClick={() => setOther(true)}>Someone new</button></div>}
          {typing && <div className="vs-grid">{F("person_name", { t: "text", label: "Contact person", req: v.new_school })}{F("person_role", { t: "text", label: "Designation, such as Principal" })}{F("phone", { t: "text", label: "Mobile number" })}</div>}
        </>}
      </Part>
      <Part title="Contact and stage">
        <Pills label="How were you in touch?" v={v.type} set={put("type")} bad={bad("type")} o={(visit?.type && !MODES.includes(visit.type) ? [...MODES, visit.type] : MODES).map((t) => [t, t])} />
        {k && (v.new_school || v.school_id) && <>
          {open.length > 1 && !deal && <Pills label="Which sale?" v={cur?.id} set={(x) => set((o) => ({ ...o, deal_id: x, stage: undefined }))} o={open.map((x) => [x.id, x.title])} />}
          <Track k={k} v={stage} was={cur?.stage} set={put("stage")} />
          {bad("stage") && <span className="err" role="alert">{bad("stage")}</span>}
          {stage && stage !== cur?.stage && PRICED[stage] && <p className="vs-count no"><TriangleAlert aria-hidden />{PRICED[stage]}</p>}
          {stage === "on_hold" && F("hold_reason", { t: "text", label: "Why is it on hold?", req: true })}
          {stage === "lost" && F("lost_reason", { ...k.f.lost_reason, label: "Why was it lost?", req: true })}
          {k.f.spotlight && <Pills label="Spotlight registration" opt v={v.spotlight || cur?.spotlight || null} set={put("spotlight")} o={k.f.spotlight.o.map((o: Any) => { const x = Array.isArray(o) ? o[0] : o; return [x, x]; })} />}
        </>}
      </Part>
      <Part title="Notes and follow-up" note={late ? <span className="vs-due late">Overdue since {day(cur.next_on)}</span> : soon ? <span className="vs-due soon">Follow-up due {day(cur.next_on)}</span> : undefined}>
        {F("outcome", { t: "long", label: "What was discussed", req: true })}
        <div className="vs-grid">{F("wants", { t: "text", label: "What the school needs" })}{F("concerns", { t: "text", label: "Concerns or objections" })}</div>
        {!waiting && <><div className="vs-field">{F("next_step", { t: "text", label: "Next step", req: true })}<div className="quick">{NEXT.map((x) => <button type="button" key={x} aria-pressed={v.next_step === x} onClick={() => put("next_step")(x)}>{x}</button>)}</div></div>
          <div className="vs-grid"><div>{F("follow_up_on", { t: "date", label: "Follow up on", req: true })}<div className="quick">{DAYS.map(([l, n]) => <button type="button" key={n} aria-pressed={v.follow_up_on === plus(iso(), n)} onClick={() => put("follow_up_on")(plus(iso(), n))}>{l}</button>)}</div></div>
            <div>{F("follow_up_time", { t: "time", label: "At", req: true })}<div className="quick">{TIMES.map(([t, l]) => <button type="button" key={t} aria-pressed={v.follow_up_time === t} onClick={() => put("follow_up_time")(t)}>{l}</button>)}</div></div></div></>}
        <div className="vs-field"><span className="vs-label">Proof or attachment <span className="faint">(optional, {(PROOF[v.type] || "a photo or screenshot").replace(/^A/, "a")})</span></span>
          <FileField set={put("files")} label="Take a photo or choose a file" />
          <p className={"vs-count " + (v.files.length ? "yes" : "no")} role="status">{v.files.length ? <><ShieldCheck aria-hidden />This will count towards your targets.</> : <><TriangleAlert aria-hidden />Without proof it is saved, but not counted.</>}</p></div>
      </Part>
    </div>
    <div className="df">{e ? <span className="err grow" role="alert">{e.message}</span> : <span className="grow" />}<button type="button" className="btn q x-cancel" onClick={close}>Cancel</button><button className="btn p" disabled={!!busy}>{busy === "good" ? <Check aria-hidden /> : busy ? "Saving" : "Save"}</button></div>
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
