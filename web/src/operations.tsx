// Operations: the overview, onboarding and reviews, issues that escalate when left open, the compliance register with its evidence, and follow-ups after school visits.
import { lazy, Suspense, useState } from "react"; import { ChevronRight, Paperclip } from "lucide-react";
import { api, day, refresh, s, toast, useBoot, useGet, type Any } from "./lib.tsx"; import { Do, Due, Empty, FormModal, Load, Sect, useGo, Wait } from "./ui.tsx"; import { Files } from "./files.tsx"; import { KindView } from "./kind.tsx"; import { Kpis } from "./viz.tsx";
import { HealthPill, Rules } from "./delivery.tsx"; import { WorkByMonth } from "./work.tsx"; import { SignoffList } from "./signoff.tsx";
import "./operations.css";

const Dept = lazy(() => import("./dept.tsx").then((m) => ({ default: m.Dept })));
/** What a school is waiting on, the most pressing first. */
const standing = (x: Any) => x.late ? `${x.late} late` : x.onboarding ? `Onboarding, ${x.onboarding.done} of ${x.onboarding.total} steps` : x.due ? `${x.due} due this month` : !x.planned ? "No plan yet" : "Up to date";
/** Three figures, one for each step, then the schools that need something. */
export function OpsOverview() {
  const q = useGet("/ops/overview"), b = useBoot(), go = useGo(), [all, setAll] = useState(false), [figures, setFigures] = useState(false), head = b.me.ceo || b.me.heads.includes("OPS");
  return <Load q={q} n={8}>{(d) => {
    const month = (label: string, x: Any, href: string) => ({ label, v: x.due, sub: x.late ? `due this month, ${x.late} late` : "due this month, nothing late", state: x.late ? "bad" : undefined, href });
    const plan = async () => { try { const r = await api("/delivery/plan", { all: true, year: d.year }); refresh(); toast(r.made ? `${s(r.made, "piece")} of work planned` : "Nothing new to plan"); } catch (z: any) { toast(z.message, true); throw z; } };
    return <>
      <Kpis rows={[{ label: "Onboarding", v: d.onboarding.schools, sub: d.onboarding.late ? `${d.onboarding.late} with late steps` : "Nothing late", state: d.onboarding.late ? "bad" : undefined, href: "/w/OPS/launch" }, month("Service delivery", d.delivery, "/w/OPS/delivery"), month("Reviews", d.reviews, "/w/OPS/reviews")]} />
      {d.unplanned > 0 && d.can.plan && <div className="list sect"><div className="item ops-ask"><span className="grow"><span className="ttl">{s(d.unplanned, "school")} {d.unplanned === 1 ? "has" : "have"} no plan yet</span><span className="sub">Planning gives each department its dated work from the calendar.</span></span><Do cls="btn p" run={plan}>Plan their year</Do></div></div>}
      <Sect title="Schools" n={d.schools.length || undefined}><div className="list">{d.schools.length ? d.schools.slice(0, all ? undefined : 8).map((x: Any) => <button type="button" key={x.id} className="item go ops-school" onClick={() => go(`?r=school:${x.id}`)}>
        <span className="grow ops-who"><span className="ttl">{x.name}</span><span className="sub">{[x.city, x.owner].filter(Boolean).join(", ")}</span></span>
        <span className={"small ops-standing" + (x.late ? " bad" : x.onboarding || x.due ? "" : " soft")}>{standing(x)}</span>
        <span className="ops-tone">{x.tone !== "grey" && <HealthPill tone={x.tone} />}</span><ChevronRight className="chev" aria-hidden /></button>) : <Empty>No schools yet. A school appears here when Sales wins it.</Empty>}
        {d.schools.length > 8 && <button type="button" className="item more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${d.schools.length}`}</button>}</div></Sect>
      {head && <><button type="button" className="btn q s" aria-expanded={figures} onClick={() => setFigures(!figures)}>{figures ? "Hide department figures" : "Show department figures"}</button>
        {figures && <Suspense fallback={<Wait />}><Dept code="OPS" /></Suspense>}</>}
    </>;
  }}</Load>;
}

/** Every school being set up, with the way to the steps they follow. */
export function OpsOnboarding() {
  const b = useBoot(), go = useGo();
  return <KindView kind="launch" extra={(b.me.ceo || b.me.heads.includes("OPS")) && <button className="btn" onClick={() => go("/w/OPS/steps")}>Change the steps</button>} />;
}

/** The month's reviews, then the year-end sign-off. */
export function OpsReviews() {
  const [rules, set] = useState(false);
  return <><WorkByMonth step="reviews" extra={(d) => d.can.rules && <button type="button" className="btn" onClick={() => set(true)}>Health rules</button>} /><SignoffList />{rules && <Rules close={() => set(false)} />}</>;
}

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
