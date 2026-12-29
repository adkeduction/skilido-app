// Logging a school visit, call or demo: which school, who was met, what happened, and the proof that makes it count.
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react"; import { BellRing, Camera, TriangleAlert } from "lucide-react";
import { api, iso, plus, refresh, toast, useBoot, useGet, type Any, ApiError } from "./lib.tsx"; import { Field, Modal } from "./ui.tsx"; import { FileField, Files, upload } from "./files.tsx"; import "./visit.css";

export const NEXT = ["Call back", "Meet the principal", "Meet the correspondent", "Visit the school", "Send a WhatsApp", "Give a demo", "Send the proposal", "Send the quotation", "Follow up on payment"];
const TIMES = Array.from({ length: 23 }, (_, i) => `${String(8 + (i >> 1)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);
export const hour = (t: string) => new Date(`2000-01-01T${t}:00`).toLocaleTimeString("en-IN", { hour: "numeric", ...(t.endsWith(":00") ? {} : { minute: "2-digit" }) });
export const weekday = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });

/** One question answered from a list. Long lists stay folded away until they are opened. */
export function Choose({ label, v, set, bad, opt, none = "Choose", children }: { label: string; v: string; set: (v: string) => void; bad?: string; opt?: boolean; none?: string; children: ReactNode }) {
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
export const useBooked = (skip?: string): Any[] => { const b = useBoot(), desk = useGet(...(b.me.depts.includes("SALES") || b.me.ceo ? ["/sales/desk"] : [null])).data as Any | undefined; return desk ? [...desk.late, ...desk.soon].filter((x: Any) => x.id !== skip).map((x: Any) => ({ on: x.next_on, time: x.next_time, school: x.school })).concat(desk.planned.map((x: Any) => ({ on: x.on_date, time: x.follow_up_time, school: x.school }))) : []; };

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
