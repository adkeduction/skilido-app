// Email from HQ: what is about to be sent, what was sent and whether it arrived.
import { useState } from "react"; import { FileText, Send } from "lucide-react";
import { api, ApiError, refresh, toast, useBoot, useGet, when, type Any } from "./lib.tsx"; import { Empty, Load, Modal, Pill, Sect } from "./ui.tsx"; import { preview } from "./preview.tsx";

const ARRIVED: Record<string, [string, string]> = { delivered: ["ok", "Delivered"], opened: ["ok", "Opened"], clicked: ["ok", "Opened"], deferred: ["warn", "Delayed"], soft_bounce: ["bad", "Refused for now"], hard_bounce: ["bad", "Bounced"], blocked: ["bad", "Blocked"], invalid: ["bad", "Wrong address"], spam: ["bad", "Marked as spam"], error: ["bad", "Not delivered"] };
const stateOf = (m: Any): [string, string] => (m.status === "waiting" ? ["warn", "Waiting"] : m.status === "failed" ? ["bad", "Not sent"] : ARRIVED[m.delivery] || ["", "Sent"]);

/** Recipient, subject, message and attachment, then one press to send. Nothing leaves without it. */
export function MailCheck({ title, url, send, close, go = "Send email" }: { title: string; url: string; send: (to: string) => Promise<any>; close: () => void; go?: string }) {
  const q = useGet(url), [busy, wait] = useState(false), [err, set] = useState(""), d = q.data, file = d?.attachment, pdf = file && /\.pdf$/i.test(file.name);
  const press = async () => { wait(true); set(""); try { await send(d.to); refresh(); close(); } catch (e) { set((e as ApiError).message); wait(false); q.refetch(); } };
  return <Modal title={title} close={close}><div className="db">{!d ? <p className={q.error ? "err" : "soft"} role={q.error ? "alert" : undefined}>{q.error ? q.error.message : "Preparing the email…"}</p> : <div className="mailcheck">
    <dl><div><dt>To</dt><dd><b>{d.to}</b>{d.from && <span className="soft small">{d.from === "school" ? "The school's registered email" : "The address on the invoice"}</span>}</dd></div><div><dt>Subject</dt><dd>{d.subject}</dd></div></dl>
    <div className="mail-body pre" tabIndex={0} role="region" aria-label="Message">{d.body}</div>
    {file && (pdf ? <button type="button" className="btn mail-file" onClick={() => preview({ name: file.name, src: file.url })}><FileText aria-hidden /><span className="trunc">{file.name}</span></button> : <a className="btn mail-file" href={file.url} download={file.name}><FileText aria-hidden /><span className="trunc">{file.name}</span></a>)}
    {!d.ready && <p className="note">Email isn't connected here, so this will not leave HQ.</p>}</div>}</div>
    <div className="df">{err && <span className="err grow" role="alert">{err}</span>}<button type="button" className="btn q x-cancel" onClick={close}>Cancel</button><button type="button" className="btn p" disabled={!d || busy || q.isFetching} onClick={press}><Send />{busy ? "Sending…" : go}</button></div></Modal>;
}
export function InvoiceMail({ id, reminder, close, notSent }: { id: string; reminder: boolean; close: () => void; notSent: (note: string) => void }) {
  return <MailCheck title={reminder ? "Send this reminder?" : "Send this invoice?"} url={`/fin/invoices/${id}/email${reminder ? "?reminder=1" : ""}`} close={close} go={reminder ? "Send reminder" : "Send email"}
    send={async (to) => { const r = await api(`/fin/invoices/${id}/email`, { reminder, to }); if (r.status === "sent") toast("Email sent"); else setTimeout(() => notSent(r.note || "HQ could not send it."), 0); }} />;
}
function Rows({ rows, about }: { rows: Any[]; about?: boolean }) {
  const [at, set] = useState<Any | null>(null);
  return <><div className="list">{rows.map((m) => { const [t, l] = stateOf(m); return <div key={m.id} className="item mail-row"><span className="grow"><span className="ttl">{m.subject}</span><span className="sub">{[about && m.about, m.to_addr, when(m.at), m.by_name || "HQ"].filter(Boolean).join(" · ")}</span>
    {(m.problem || m.delivery === "deferred") && (m.error || m.delivery_note) && <span className="sub bad">{m.error || m.delivery_note}</span>}{m.retried_at && <span className="sub">Sent again {when(m.retried_at)}</span>}</span>
    <Pill t={t}>{l}</Pill>{m.problem && <button type="button" className="btn s" onClick={() => set(m)}>Send again</button>}</div>; })}</div>
    {at && <MailCheck title="Send it again?" url={`/mail/${at.id}`} close={() => set(null)} go="Send again" send={async (to) => { const r = await api(`/mail/${at.id}/retry`, { to }); r.status === "sent" ? toast("Email sent") : toast(r.note || "The email didn't go out.", true); }} />}</>;
}
/** The emails about one invoice, candidate or school. Shows nothing until there is one. */
export function MailList({ of, id, title = "Emails", className = "sect" }: { of: "invoice" | "candidate" | "school"; id: string; title?: string; className?: string }) {
  const q = useGet<Any>(`/mail?${of}=${id}`), rows: Any[] = q.data?.rows || [];
  return rows.length ? <div className={className === "sect" ? undefined : className}><Sect title={title} n={rows.length}><Rows rows={rows} /></Sect></div> : null;
}
/** Finance's and HR's own page: what didn't arrive first, then everything that was sent. */
export function Emails({ area }: { area: "fin" | "hr" }) {
  const b = useBoot(), bad = useGet<Any>(`/mail?area=${area}&problems=1`), all = useGet<Any>(`/mail?area=${area}`);
  return <>{!b.mail && <p className="note" style={{ marginBottom: 16 }}>Email isn't connected, so nothing is being sent.</p>}
    <Load q={bad}>{(d) => <Sect title="Did not reach them" n={d.rows.length}>{d.rows.length ? <Rows rows={d.rows} about /> : <div className="list"><Empty>Every email has gone through.</Empty></div>}</Sect>}</Load>
    <Load q={all}>{(d) => <Sect title="Sent from HQ">{d.rows.length ? <Rows rows={d.rows} about /> : <div className="list"><Empty>{area === "fin" ? "Invoices and reminders you email will show here." : "Emails to candidates and letters will show here."}</Empty></div>}</Sect>}</Load></>;
}
export const FinEmails = () => <Emails area="fin" />, HrEmails = () => <Emails area="hr" />;
