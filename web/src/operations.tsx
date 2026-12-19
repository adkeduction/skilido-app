// Operations: issues that escalate when left open, the compliance register with its evidence, and follow-ups after school visits.
import { useState } from "react"; import { Paperclip } from "lucide-react";
import { api, day, refresh, s, toast, useGet, type Any } from "./lib.tsx"; import { Due, Empty, FormModal, Load, Sect, useGo } from "./ui.tsx"; import { Files } from "./files.tsx"; import { KindView } from "./kind.tsx"; import { Kpis } from "./viz.tsx";
// @ts-expect-error: Vite bundles the stylesheet; TypeScript has no type for a plain CSS import
import "./operations.css";

const SEV = ["Critical", "High", "Normal"];
/** Issues, with the head's setting for when an issue nobody updates reaches them and then the CEO. */
export function OpsIssues() {
  const q = useGet("/ops/escalation"), [open, set] = useState(false), d = q.data;
  return <><KindView kind="issue" extra={d?.can && <button className="btn" onClick={() => set(true)}>When issues escalate</button>} />
    {open && d && <FormModal title="When issues escalate" go="Save" intro="An open issue with no change or comment reminds its owner after a day. After these many quiet days it goes to you, then to the CEO."
      fields={Object.fromEntries(SEV.flatMap((x) => [[`${x}.0`, { t: "int", label: `${x}: to the head after (days)` }], [`${x}.1`, { t: "int", label: `${x}: to the CEO after (days)` }]]))}
      init={Object.fromEntries(SEV.flatMap((x) => [[`${x}.0`, d.days[x][0]], [`${x}.1`, d.days[x][1]]]))} close={() => set(false)}
      send={async (v) => { await api("/ops/escalation", { days: Object.fromEntries(SEV.map((x) => [x, [Number(v[`${x}.0`]), Number(v[`${x}.1`])]])) }); toast("Escalation days saved"); refresh(); }} />}</>;
}

/** The compliance register: what is due or overdue, with its evidence, then every item. */
export function OpsCompliance() {
  const q = useGet("/ops/compliance"), go = useGo(), [add, set] = useState<Any | null>(null);
  return <Load q={q} n={6}>{(d) => { const t = d.totals, open = d.rows.filter((r: Any) => r.stage !== "done" && r.due_on <= plus(d.today, 60));
    return <><Kpis rows={[{ label: "Overdue", v: t.overdue, state: t.overdue ? "bad" : "ok", sub: t.overdue ? "Past their due date" : "Nothing past its date" }, { label: "Due in 30 days", v: t.soon, state: t.soon ? "warn" : undefined, sub: "Reminders go 30, 7 and 1 day before" }, { label: "Still without evidence", v: t.bare, sub: "Open items with no file or link" }, { label: "Done in the last year", v: t.done }]} />
      <Sect title="Due in the next 60 days" n={open.length ? s(open.length, "item") : undefined}>{open.length ? <div className="list">{open.map((r: Any) => <div key={r.id} className="item ops-row">
        <button className="grow ops-open" onClick={() => go(`?r=compliance:${r.id}`)}><span className="trunc ops-name">{r.item}</span><span className="sub">{[r.school, r.owner || "Nobody", r.renew_months ? `renews every ${s(r.renew_months, "month")}` : "once"].filter(Boolean).join(" · ")}</span></button>
        {r.files.length ? <Files list={r.files} /> : r.evidence ? <a className="small" href={r.evidence} target="_blank" rel="noreferrer">Evidence link</a> : r.can ? <button className="btn s" onClick={() => set(r)}><Paperclip />Add evidence</button> : <span className="small faint">No evidence yet</span>}
        <span className="small ops-due">{r.stage === "overdue" ? <span className="pill t-bad"><i aria-hidden />Overdue</span> : <Due d={r.due_on} />}</span></div>)}</div> : <div className="list"><Empty>Nothing falls due in the next 60 days.</Empty></div>}</Sect>
      <Sect title="Every item"><KindView kind="compliance" /></Sect>
      {add && <FormModal title={`Evidence for ${add.item}`} go="Add evidence" intro={add.renew_months ? `When it is done, the next one is added for ${day(plusMonths(add.due_on, add.renew_months), true)}.` : undefined} fields={{ files: { t: "files", label: "Certificate, receipt or photo", req: true } }} close={() => set(null)} send={async (v) => { await api(`/ops/compliance/${add.id}/evidence`, { files: v.files }); toast("Evidence added"); refresh(); }} />}</>; }}</Load>;
}

/** School visits, with the follow-ups whose date has passed at the top. */
export function OpsVisits() {
  const q = useGet("/ops/followups"), go = useGo(), [done, set] = useState<Any | null>(null);
  return <><Load q={q} n={2}>{(d) => d.rows.length ? <Sect title="Follow-ups past due" n={s(d.rows.length, "visit")}><div className="list">{d.rows.map((r: Any) => <div key={r.id} className="item ops-row">
    <button className="grow ops-open" onClick={() => go(`?r=opsvisit:${r.id}`)}><span className="trunc ops-name">{r.purpose}</span><span className="sub">{[r.school, d.head && (r.owner || "Nobody"), r.outcome].filter(Boolean).join(" · ")}</span></button>
    <span className="small ops-due"><Due d={r.follow_up_on} /></span>{r.can && <button className="btn s" onClick={() => set(r)}>Followed up</button>}</div>)}</div></Sect> : null}</Load>
    <KindView kind="opsvisit" />
    {done && <FormModal title={`Followed up: ${done.purpose}`} go="Mark followed up" fields={{ note: { t: "long", label: "What happened" } }} close={() => set(null)} send={async (v) => { await api(`/ops/followups/${done.id}`, { note: v.note || "" }); toast("Follow-up recorded"); refresh(); }} />}</>;
}
const plus = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const plusMonths = (d: string, n: number) => { const [y, m, dd] = d.split("-").map(Number), t = new Date(Date.UTC(y, m - 1 + n, 1)), last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate(); t.setUTCDate(Math.min(dd, last)); return t.toISOString().slice(0, 10); };
