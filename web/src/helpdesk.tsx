// Help between departments: what has come in, what was asked for, and where each one stands. Open, In progress, Resolved, Closed.
import { useState } from "react"; import { api, refresh, toast, useGet, when, type Any } from "./lib.tsx"; import { Do, Empty, FormModal, Load, Modal, Pill, Sect } from "./ui.tsx";
export const HELP: Record<string, [string, string]> = { waiting: ["warn", "Open"], working: ["accent", "In progress"], resolved: ["warn", "Resolved"], closed: ["ok", "Closed"], rejected: ["bad", "Declined"], withdrawn: ["", "Withdrawn"] };
const STEPS = ["waiting", "working", "resolved", "closed"];
const DID: Record<string, string> = { requested: "Asked", assigned: "Given to", acknowledged: "Acknowledged", approved: "Acknowledged", declined: "Declined", rejected: "Declined", resolved: "Marked resolved", closed: "Confirmed and closed", reopened: "Reopened", "added a note": "Note", withdrew: "Withdrawn", "moved into progress tracking": "Moved into progress tracking", "closed before tracking began": "Closed before tracking began" };
const Marks = ({ stage }: { stage: string }) => { const at = STEPS.indexOf(stage) + 1; return at ? <span className="track" role="img" aria-label={`Step ${at} of 4: ${HELP[stage][1]}`}>{STEPS.map((x, i) => <i key={x} className={i < at ? "on" : ""} />)}</span> : null; };

function Card({ r, side, open }: { r: Any; side: "in" | "out"; open: () => void }) {
  return <button type="button" className="item go" onClick={open}><span className="grow" style={{ minWidth: 0 }}><span className="ttl">{r.title}</span><span className="sub">{[side === "in" ? `From ${r.who}${r.from ? `, ${r.from}` : ""}` : `To ${r.to}`, r.assignee && `with ${r.assignee}`, when(r.created_at)].filter(Boolean).join(" · ")}</span></span><span className="stand"><Pill t={HELP[r.stage][0]}>{HELP[r.stage][1]}</Pill><Marks stage={r.stage} /></span></button>;
}

type Act = "" | "assign" | "decline" | "resolve" | "reopen" | "note";
function Detail({ r, close, act }: { r: Any; close: () => void; act: (a: Act) => void }) {
  const at = STEPS.indexOf(r.stage), go = async (path: string, body: Any, done: string) => { try { await api(`/help/${r.id}/${path}`, body); } catch (e: any) { toast(e.message, true); throw e; } toast(done); refresh(); };
  return <Modal title={r.title} close={close}><div className="db">
    <p className="small soft" style={{ margin: "0 0 10px" }}>{r.key} · {r.who}{r.from ? `, ${r.from}` : ""} asked {r.to}{r.assignee ? ` · with ${r.assignee}` : ""}</p>
    {at >= 0 ? <ol className="row wrap" aria-label="Progress" style={{ listStyle: "none", padding: 0, margin: "0 0 14px", gap: 6 }}>{STEPS.map((x, i) => <li key={x} aria-current={i === at ? "step" : undefined}><Pill t={i < at ? "ok" : i === at ? HELP[x][0] : ""}>{HELP[x][1]}</Pill></li>)}</ol> : <p><Pill t={HELP[r.stage][0]}>{HELP[r.stage][1]}</Pill></p>}
    {r.detail && <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", margin: "0 0 12px" }}>{r.detail}</p>}
    {r.resolution && ["resolved", "closed"].includes(r.stage) && <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", margin: "0 0 12px" }}><b>What was done:</b> {r.resolution}</p>}
    <Sect title="History">{r.history.length ? <div className="list">{r.history.map((h: Any, i: number) => <div className="item" key={i}><span className="grow" style={{ minWidth: 0, overflowWrap: "anywhere" }}><span>{DID[h.action] || h.action}{h.to ? ` ${h.to}` : ""}</span>{h.note && <span className="sub" style={{ whiteSpace: "pre-wrap" }}>{h.note}</span>}<span className="sub">{[h.by, when(h.at)].filter(Boolean).join(" · ")}</span></span></div>)}</div> : <p className="soft small">Nothing yet.</p>}</Sect>
  </div><div className="df" style={{ flexWrap: "wrap" }}>
    {r.can.note && <button type="button" className="btn q" onClick={() => act("note")}>Add a note</button>}
    {r.can.assign && <button type="button" className="btn" onClick={() => act("assign")}>Give to someone</button>}
    {r.can.answer && <><button type="button" className="btn" onClick={() => act("decline")}>Decline</button><Do cls="btn p" run={() => go("answer", { yes: true }, "Acknowledged. It is now in progress.").then(close)}>Acknowledge</Do></>}
    {r.can.resolve && <button type="button" className="btn p" onClick={() => act("resolve")}>Mark resolved</button>}
    {r.can.confirm && <><button type="button" className="btn" onClick={() => act("reopen")}>Reopen</button><Do cls="btn yes" run={() => go("confirm", { yes: true }, "Closed").then(close)}>Confirm and close</Do></>}
  </div></Modal>;
}

/** One request for help, with everything this person may do to it. */
export function HelpOne({ r, close }: { r: Any; close: () => void }) {
  const [act, set] = useState<Act>(""), send = (path: string, done: string, body: (v: Any) => Any) => async (v: Any) => { await api(`/help/${r.id}/${path}`, body(v)); toast(done); refresh(); };
  const FORMS: Record<string, Any> = {
    assign: { title: "Give to someone", go: "Give", fields: { person_id: { t: "select", list: true, label: "Who will handle it", req: true, o: [["", "Choose"], ...(r.people || [])] } }, send: send("assign", "Given to them", (v) => v) },
    decline: { title: "Decline", go: "Decline", bad: true, fields: { note: { t: "long", label: "Why, so they know what to change", req: true } }, send: send("answer", "Declined", (v) => ({ yes: false, note: v.note })) },
    resolve: { title: "Mark resolved", go: "Mark resolved", fields: { note: { t: "long", label: "What was done", req: true } }, send: send("resolve", "Sent back to be confirmed", (v) => v) },
    reopen: { title: "Reopen", go: "Reopen", fields: { note: { t: "long", label: "What still needs doing", req: true } }, send: send("confirm", "Reopened", (v) => ({ yes: false, note: v.note })) },
    note: { title: "Add a note", go: "Add note", fields: { note: { t: "long", label: "Note", req: true } }, send: send("note", "Note added", (v) => v) },
  };
  return act ? <FormModal key={act} {...(FORMS[act] as any)} intro={r.title} close={() => set("")} /> : <Detail r={r} close={close} act={set} />;
}
/** Requests for help as rows. Pressing one opens it. */
export const HelpRows = ({ rows, side, open }: { rows: Any[]; side: "in" | "out"; open: (id: string) => void }) => <div className="list">{rows.map((x) => <Card key={x.id} r={x} side={side} open={() => open(x.id)} />)}</div>;
export const HelpMine = ({ r, open }: { r: Any; open: () => void }) => <Card r={r} side="out" open={open} />;
/** A department's own page of help asked and given. */
export function HelpDesk({ dept }: { dept?: string }) {
  const q = useGet("/help", dept ? `?dept=${dept}` : ""), [open, set] = useState("");
  return <Load q={q}>{(d) => {
    const r: Any = open && [...d.incoming, ...d.outgoing].find((x: Any) => x.id === open), live = (x: Any) => ["waiting", "working", "resolved"].includes(x.stage);
    const list = (title: string, rows: Any[], side: "in" | "out", empty: string) => <Sect title={title} n={rows.filter(live).length || undefined}>{rows.length ? <HelpRows rows={rows} side={side} open={set} /> : <div className="list"><Empty>{empty}</Empty></div>}</Sect>;
    return <>{list("Coming in", d.incoming, "in", "No requests from other teams.")}{list("Asked of other teams", d.outgoing, "out", "Nothing asked yet.")}{r && <HelpOne r={r} close={() => set("")} />}</>;
  }}</Load>;
}
