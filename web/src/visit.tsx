// Logging a school visit, call or demo: which school, who was met, what happened, and the proof that makes it count.
import { useState, type FormEvent, type ReactNode } from "react"; import { Camera, Check, ShieldCheck, TriangleAlert } from "lucide-react";
import { api, iso, plus, refresh, toast, useBoot, useGet, type Any, ApiError } from "./lib.tsx"; import { Field, Modal, pause } from "./ui.tsx"; import { FileField, Files, upload } from "./files.tsx"; import "./visit.css";

const DAYS: [string, number][] = [["Tomorrow", 1], ["In 3 days", 3], ["Next week", 7], ["In 2 weeks", 14]];
const TYPES = ["Visit", "Meeting", "Demo", "Call", "Message"];
const PROOF: Any = { Call: "A screenshot of the call log", Message: "A screenshot of the chat", Visit: "A photo at the school, or a signed card", Meeting: "A photo at the school, or a signed card", Demo: "A photo of the demo" };

const Part = ({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) => <fieldset className="vs-part"><legend>{title}{note && <small>{note}</small>}</legend>{children}</fieldset>;

export function LogForm({ close, deal, school, visit }: { close: () => void; deal?: Any; school?: { id: string; name: string }; visit?: Any }) {
  const b = useBoot(), k = b.kinds.deal, stages = deal && k ? k.stages.filter((x: Any) => !x.done) : [];
  const fixed = !!(deal || visit || school), [v, set] = useState<Any>({ type: visit?.type || "Visit", school_id: deal?.school_id || visit?.school_id || school?.id || null, stage: deal?.stage, new_school: false, board: "", files: [] });
  const [e, err] = useState<ApiError | null>(null), [busy, wait] = useState(""), sid = v.new_school ? null : v.school_id, people = useGet(...(sid ? ["/r/", "contact", `?limit=12&school_id=${sid}`] : [null])), known: Any[] = people.data?.rows || [], [other, setOther] = useState(false), typing = v.new_school || other || (!!sid && people.data && !known.length), face = !["Call", "Message"].includes(v.type);
  const put = (f: string) => (x: any) => { set((o: Any) => ({ ...o, [f]: x, ...(f === "school_id" ? { contact_id: null } : {}) })); err(null); };
  const F = (f: string, d: Any, auto = false) => <Field f={d} v={v[f]} set={put(f)} bad={e?.field === f ? e.message : undefined} auto={auto} />;
  const send = async (x: FormEvent) => {
    x.preventDefault(); if (busy) return; wait("busy"); err(null);
    try {
      const r = await api("/sales/log", { ...v, contact_id: typing ? null : v.contact_id, person_name: typing ? v.person_name : null, school_id: v.new_school ? null : v.school_id, deal_id: v.new_school ? null : deal?.id || visit?.deal_id || null, visit_id: visit?.id, stage: v.stage === deal?.stage ? undefined : v.stage });
      wait("good"); await pause(260); close(); refresh(); toast(r.counted ? "Saved and counted" : "Saved. Add proof so it counts.");
    } catch (z) { err(z as ApiError); wait(""); }
  };
  const shown = ["school_name", "city", "students", "person_name", "school_id", "outcome", "follow_up_on"];
  return <Modal title={deal?.school || visit?.school || school?.name || "Log a school visit"} cls="vs-dlg" close={close}><form onSubmit={send} noValidate>
    <div className="db vs">
      <div className="vs-types" role="radiogroup" aria-label="What it was">{TYPES.map((t) => <button type="button" role="radio" aria-checked={v.type === t} key={t} onClick={() => put("type")(t)}>{t}</button>)}</div>
      <Part title="School">
        {!fixed && <div className="vs-pick" role="radiogroup" aria-label="Is the school already in HQ?">{[[false, "Already in HQ"], [true, "New school"]].map(([is, l]) => <button type="button" role="radio" aria-checked={v.new_school === is} key={String(l)} onClick={() => { put("new_school")(is); setOther(false); }}>{l}</button>)}</div>}
        {v.new_school ? <div className="vs-grid"><div className="wide">{F("school_name", { t: "text", label: "School name", req: true }, true)}</div>{F("city", { t: "text", label: "Area or city", req: true })}{F("students", { t: "int", label: "Students", req: true })}<div className="wide"><span className="vs-label">Board</span><div className="vs-chips" role="radiogroup" aria-label="Board">{b.kinds.school?.f.board.o.map((o: Any) => { const id = Array.isArray(o) ? o[0] : o; return <button type="button" role="radio" aria-checked={v.board === id} key={id} onClick={() => put("board")(v.board === id ? "" : id)}>{id}</button>; })}</div></div></div>
          : fixed ? <p className="vs-fixed">{deal?.school || visit?.school || school?.name}</p> : F("school_id", { t: "ref", ref: "school", label: "Search the school", req: true }, true)}
      </Part>
      {(v.new_school || v.school_id) && <Part title={face ? "Who you met" : "Who you spoke to"}>
        {!!known.length && !v.new_school && <div className="vs-chips" role="radiogroup" aria-label="People at this school">{known.map((p) => <button type="button" role="radio" aria-checked={!other && v.contact_id === p.id} key={p.id} onClick={() => { setOther(false); put("contact_id")(p.id); }}>{p.name}{p.role && <small>{p.role}</small>}</button>)}<button type="button" role="radio" aria-checked={other} onClick={() => setOther(true)}>Someone new</button></div>}
        {typing && <div className="vs-grid">{F("person_name", { t: "text", label: "Name", req: v.new_school })}{F("person_role", { t: "text", label: "Their role, such as Principal" })}{F("phone", { t: "text", label: "Phone" })}</div>}
      </Part>}
      <Part title="What happened">
        {F("outcome", { t: "long", label: "Notes", req: true })}
        <div className="vs-grid"><div className="wide">{F("wants", { t: "text", label: "What they need" })}</div>{F("next_step", { t: "text", label: "Next step" })}<div>{F("follow_up_on", { t: "date", label: "Follow up on" })}<div className="quick">{DAYS.map(([l, n]) => <button type="button" key={n} aria-pressed={v.follow_up_on === plus(iso(), n)} onClick={() => put("follow_up_on")(plus(iso(), n))}>{l}</button>)}</div></div>
          {stages.length > 1 && <div className="wide">{F("stage", { t: "select", req: true, label: "Deal stage", o: stages.map((x: Any) => [x.id, x.label]) })}</div>}</div>
      </Part>
      <Part title="Proof" note={PROOF[v.type]}>
        <FileField set={put("files")} label="Take a photo or choose a file" />
        <p className={"vs-count " + (v.files.length ? "yes" : "no")} role="status">{v.files.length ? <><ShieldCheck aria-hidden />This will count towards your targets.</> : <><TriangleAlert aria-hidden />Without proof it is saved, but not counted.</>}</p>
      </Part>
    </div>
    <div className="df">{e && !(shown.includes(e.field || "")) ? <span className="err grow" role="alert">{e.message}</span> : e ? <span className="err grow" role="alert">Check the field marked above.</span> : <span className="grow" />}<button type="button" className="btn q x-cancel" onClick={close}>Cancel</button><button className="btn p" disabled={!!busy}>{busy === "good" ? <Check aria-hidden /> : busy ? "Saving" : "Save"}</button></div>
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
