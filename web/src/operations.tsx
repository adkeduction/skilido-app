// Operations: the overview, onboarding and reviews, issues that escalate when left open, the compliance register with its evidence, and follow-ups after school visits.
import { lazy, Suspense, useState, type ReactNode } from "react"; import { Check, Paperclip, Plus } from "lucide-react";
import { REASONS, api, day, iso, neighbours, refresh, s, toast, useBoot, useGet, type Any } from "./lib.tsx"; import { Do, Due, Empty, FormModal, Load, Modal, Pill, Sect, Seg, useGo, useParam, Wait } from "./ui.tsx"; import { useMove } from "./record.tsx"; import { Files } from "./files.tsx"; import { KindView, NewRecord } from "./kind.tsx"; import { Kpis } from "./viz.tsx";
import { Rules, TONE_SHORT } from "./delivery.tsx"; import { dayWords, Track } from "./track.tsx"; import { WorkByMonth } from "./work.tsx"; import { SignoffList } from "./signoff.tsx";
import "./operations.css";

const Dept = lazy(() => import("./dept.tsx").then((m) => ({ default: m.Dept })));
const FILTERS: [string, string][] = [["", "All schools"], ["late", "Late"], ["onboarding", "Onboarding"], ["waiting", "Waiting for payment"], ["live", "Live"], ["sales", "With Sales"]];
const NONE: Any = { late: "Nothing is late.", waiting: "No school is waiting for payment.", onboarding: "No school is onboarding.", live: "No school is live yet.", sales: "No school is with Sales." };
const CONDITION: Any = { agreement: "Signed agreement", spotlight: "Spotlight registration", proposal: "Proposal approval" };
const fits = (x: Any, show: string) => !show || (show === "late" ? x.problems > 0 : x.state === show);
/** What still stands between a school and its 30 days, and whether the advance is past its date. */
function missing(w: Any, today: string) {
  const late = w.missing.includes("advance") && !!w.due_on && w.due_on < today;
  const words = w.missing.map((m: string) => m === "advance" ? (late ? `Advance overdue since ${day(w.due_on)}` : w.due_on ? `Advance due ${day(w.due_on)}` : "Advance") : CONDITION[m]).join(", ");
  return { late, words: words || "Waiting for Finance" };
}
/** The row read out as one sentence. */
function said(x: Any, today: string) {
  const t = x.onboarding, i = x.issues;
  const where = x.state === "waiting" ? `waiting for payment${x.waiting ? `, ${missing(x.waiting, today).words}` : ""}` : x.state === "sales" ? `with Sales, ${x.sale || "no deal yet"}` : t ? `${dayWords(t).toLowerCase()}${t.late ? `, ${s(t.late, "step")} late` : ""}` : x.live_on ? `live since ${day(x.live_on)}` : x.state;
  return [x.name, where, x.late ? `${s(x.late, "service")} late` : "", i.critical ? s(i.critical, "critical issue") : i.open ? s(i.open, "open issue") : "", TONE_SHORT[x.tone]?.toLowerCase()].filter(Boolean).join(", ");
}
const Dash = () => <span className="faint" role="img" aria-label="Not known yet">–</span>;
function SchoolRow({ x, today, open }: { x: Any; today: string; open: () => void }) {
  const t = x.onboarding, i = x.issues, w = x.waiting && missing(x.waiting, today), early = x.state === "waiting" || x.state === "sales";
  const issues = i.critical ? <><span className="bad">{i.critical} critical</span><small>{i.open} open</small></> : <span className={i.open ? "" : "soft"}>{i.open ? `${i.open} open` : "None"}</span>;
  const sum = [x.late ? `${s(x.late, "service")} late` : "", i.critical ? s(i.critical, "critical issue") : i.open ? s(i.open, "open issue") : ""].filter(Boolean).join(", ");
  return <button type="button" className="item go sv-row" aria-label={said(x, today)} onClick={open}>
    <span className="sv-who"><b>{x.name}</b><small>{[x.city, x.owner].filter(Boolean).join(", ")}</small></span>
    <span className="sv-on">{x.state === "waiting" ? <><span>Waiting for payment</span>{w && <small className={w.late ? "bad" : ""}>{w.words}</small>}</>
      : x.state === "sales" ? <><span>With Sales</span><small>{x.sale || "No deal yet"}</small></>
      : t ? <><Track t={t} /><small className={t.over ? "bad" : ""}>{dayWords(t)}{!!t.late && <span className="bad">, {t.late} late</span>}</small></>
      : <span>{x.live_on ? `Live since ${day(x.live_on)}` : x.state === "live" ? "Live" : "Onboarding"}</span>}</span>
    <span className="sv-svc">{x.late ? <span className="bad">{x.late} late</span> : x.next ? <span>Next: {day(x.next.on)}</span> : x.planned ? <span className="soft">Up to date</span> : early ? <Dash /> : <span className="soft">No plan yet</span>}
      {!!x.late && x.next && <small>Next: {day(x.next.on)}</small>}{!!i.open && <small className={"sv-mid" + (i.critical ? " bad" : "")}>{i.critical ? s(i.critical, "critical issue") : s(i.open, "open issue")}</small>}</span>
    <span className="sv-iss">{issues}</span>
    <span className="sv-health">{x.tone === "green" ? "Healthy" : x.tone === "grey" ? <Dash /> : <Pill t={x.tone === "red" ? "bad" : "warn"}>{TONE_SHORT[x.tone]}</Pill>}</span>
    {!!sum && <span className={"sv-sum" + (x.late || i.critical ? " bad" : "")}>{sum}</span>}
  </button>;
}
type Need = { key: string; tone: "bad" | "warn"; school: string; what: string; who: string; when?: string; open: string; act?: { label: string; run: () => unknown } };
/** What is waiting on Operations today, worst first, each with the one press that moves it on. */
function NeedsYou({ d, ask }: { d: Any; ask: (step: Any) => void }) {
  const b = useBoot(), go = useGo(), [all, setAll] = useState(false), k = b.kinds.issue, [move, form] = useMove(k || { stages: [] });
  const iss = useGet<Any>(k ? "/r/" : null, "issue", "?open=1&limit=200").data, visits = useGet<Any>("/ops/followups").data, comp = useGet<Any>("/ops/compliance").data, name = Object.fromEntries(d.schools.map((x: Any) => [x.id, x.name]));
  const rows: Need[] = [];
  for (const x of iss?.rows || []) { const late = x.due_on && x.due_on < d.today; if (x.severity !== "Critical" && !late) continue; rows.push({ key: "i" + x.id, tone: x.severity === "Critical" ? "bad" : "warn", school: name[x.school_id] || iss?.names?.[x.school_id] || "", what: x.title, who: iss?.names?.[x.owner_id] || "Nobody", when: x.severity === "Critical" ? "Critical issue" : `Issue due ${day(x.due_on)}`, open: `issue:${x.id}`, act: { label: "Resolve", run: () => move(x, "resolved") } }); }
  for (const s0 of d.schools) { const t = s0.onboarding; if (!t?.late || !t.next) continue; rows.push({ key: "s" + s0.id, tone: t.over ? "bad" : "warn", school: s0.name, what: t.next.title + (t.late > 1 ? ` (+${t.late - 1} more late)` : ""), who: t.next.owner || "Nobody", when: `Onboarding due ${day(t.next.due_on)}`, open: `school:${s0.id}`, act: t.step && !t.step.auto ? { label: "Done", run: () => ask({ ...t.step, title: t.next.title, school: s0.name }) } : undefined }); }
  for (const x of visits?.rows || []) rows.push({ key: "v" + x.id, tone: "warn", school: x.school, what: x.purpose, who: x.owner || "Nobody", when: `Follow up by ${day(x.follow_up_on)}`, open: `opsvisit:${x.id}` });
  for (const x of comp?.rows || []) if (x.stage === "overdue") rows.push({ key: "c" + x.id, tone: "bad", school: x.school || "", what: x.item, who: x.owner || "Nobody", when: `Compliance due ${day(x.due_on)}`, open: `compliance:${x.id}` });
  for (const s0 of d.schools) if (s0.late) rows.push({ key: "w" + s0.id, tone: "warn", school: s0.name, what: `${s(s0.late, "service")} past the date`, who: s0.owner || "Nobody", when: "Services late", open: `school:${s0.id}` });
  rows.sort((a, z) => (a.tone === z.tone ? 0 : a.tone === "bad" ? -1 : 1));
  if (!rows.length) return <p className="need-none"><Check aria-hidden />Nothing is waiting on you today.</p>;
  return <section className="need" aria-label="Needs you today"><header><h2>Needs you today</h2><span className="num">{rows.length}</span></header>
    <ul>{rows.slice(0, all ? 60 : 5).map((r) => <li key={r.key} data-tone={r.tone}>
      <button type="button" className="need-open" onClick={() => go("?r=" + r.open)}><b>{r.what}</b><small>{[r.school, r.who].filter(Boolean).join(", ")}</small></button>
      <span className="need-when">{r.when}</span>
      {r.act ? <button type="button" className="btn s" onClick={r.act.run}>{r.act.label}</button> : <button type="button" className="btn q s" onClick={() => go("?r=" + r.open)}>Open</button>}</li>)}</ul>
    {rows.length > 5 && <button type="button" className="need-more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show ${Math.min(rows.length, 60) - 5} more`}</button>}
    {form}</section>;
}

export function NeedsToday() {
  const q = useGet("/ops/overview"), go = useGo(), [late, setLate] = useState<Any | null>(null);
  const finish = async (x: Any) => { try { await api("/step/" + x.id, { done: true }); refresh(); toast("Step done"); } catch (z: any) { if (z.field === "delay_reason") setLate(x); else { toast(z.message, true); go("?r=school:" + q.data?.schools.find((y: Any) => y.name === x.school)?.id); } } };
  return <><Load q={q} n={4}>{(d) => <NeedsYou d={d} ask={finish} />}</Load>
    {late && <Modal title={`${late.title}, ${late.school}`} close={() => setLate(null)}><div className="db"><div className="why" role="group" aria-label="Why it was late"><b className="small">This step is late. Why?</b>{REASONS.map((r) => <button type="button" className="btn" key={r} onClick={async () => { try { await api("/step/" + late.id, { done: true, delay_reason: r }); refresh(); toast("Step done"); setLate(null); } catch (z: any) { toast(z.message, true); } }}>{r}</button>)}</div></div></Modal>}</>;
}

/** Every school on one list: where its 30 days stand, then its services, issues and health. */
export function OpsOverview() {
  const q = useGet("/ops/overview"), b = useBoot(), go = useGo(), [show, setShow] = useParam("show"), [find, setFind] = useState(""), [all, setAll] = useState(false), [add, setAdd] = useState(false), [figures, setFigures] = useState(false), head = b.me.ceo || b.me.heads.includes("OPS");
  return <Load q={q} n={8}>{(d) => {
    const plan = async () => { try { const r = await api("/delivery/plan", { all: true, year: d.year }); refresh(); toast(r.made ? `${s(r.made, "piece")} of work planned` : "Nothing new to plan"); } catch (z: any) { toast(z.message, true); throw z; } };
    const want = find.trim().toLowerCase(), found = d.schools.filter((x: Any) => !want || [x.name, x.city, x.owner].join(" ").toLowerCase().includes(want)), rows = found.filter((x: Any) => fits(x, show));
    const open = (id: string) => { neighbours.ids = rows.map((x: Any) => x.id); go(`?r=school:${id}`); };
    return <>
      <div className="sv-filters" role="group" aria-label="Show">{FILTERS.map(([k, label]) => { const n = found.filter((x: Any) => fits(x, k)).length; return <button type="button" key={k} aria-pressed={show === k} onClick={() => { setShow(k); setAll(false); }}><b className={"num" + (k === "late" && n ? " bad" : "")}>{n}</b><span>{label}</span></button>; })}</div>
      <div className="sv-find"><input type="search" className="in" aria-label="Find a school" placeholder="Find a school by name, city or manager" value={find} onChange={(e) => { setFind(e.target.value); setAll(false); }} />
        {d.can.add && b.kinds.school && <button type="button" className="btn p" aria-label="Add a school" onClick={() => setAdd(true)}><Plus aria-hidden /><span>Add a school</span></button>}</div>
      {d.unplanned > 0 && d.can.plan && <p className="sv-plan small soft">{s(d.unplanned, "school")} {d.unplanned === 1 ? "has" : "have"} no plan yet. <Do cls="btn q s" run={plan}>Plan their year</Do></p>}
      <div className="list sect">{rows.length ? <><div className="sv-cols" aria-hidden><span>School</span><span>Onboarding</span><span>Services</span><span className="sv-iss">Issues</span><span>Health</span></div>
        {rows.slice(0, all ? undefined : 30).map((x: Any) => <SchoolRow key={x.id} x={x} today={d.today} open={() => open(x.id)} />)}
        {rows.length > 30 && <button type="button" className="item more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${rows.length}`}</button>}</>
        : !d.schools.length ? <Empty>No schools yet. Add one, or pass a lead to Sales.</Empty>
        : <Empty act={<button type="button" className="btn" onClick={() => { setFind(""); setShow(""); }}>Show all schools</button>}>{want ? `No school matches “${find.trim()}”${show ? " here" : ""}.` : NONE[show] || "No school to show."}</Empty>}</div>
      {head && <><button type="button" className="btn q s" aria-expanded={figures} onClick={() => setFigures(!figures)}>{figures ? "Hide department figures" : "Show department figures"}</button>
        {figures && <Suspense fallback={<Wait />}><Dept code="OPS" /></Suspense>}</>}
      {add && <NewRecord kind="school" intro="Onboarding starts by itself when Finance records the advance." close={() => setAdd(false)} />}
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
const CLOSE: Any = { issue: "Resolve", commitment: "Kept", risk: "Close", feedback: "Acted on", opsvisit: "Visited" };
/** One Operations list as cards: what it is, which school, who has it, when, and the one press that finishes it. The table is a press away. */
function OpsList({ kind, extra }: { kind: string; extra?: ReactNode }) {
  const b = useBoot(), k = b.kinds[kind], go = useGo(), [show, setShow] = useParam("show", "open"), [view, setView] = useParam("view"), [find, setFind] = useState(""), [add, setAdd] = useState(false), [move, ask] = useMove(k);
  const q = useGet<Any>("/r/", kind, `?limit=200${show === "all" ? "&sort=new" : "&open=1"}${show === "mine" ? "&mine=1" : ""}${show === "late" ? "&late=1" : ""}${find ? `&q=${encodeURIComponent(find)}` : ""}`);
  if (view === "table") return <><button type="button" className="btn q s" onClick={() => setView("")}>Back to cards</button><KindView kind={kind} extra={extra} /></>;
  const end = k.stages.find((x: Any) => x.done && x.tone !== "bad"), today = iso();
  return <>
    <div className="ol-bar"><Seg label="Show" v={show} set={setShow} o={[["open", "Open"], ["mine", "Mine"], ...(k.due ? [["late", "Late"]] as [string, string][] : []), ["all", "All"]]} />
      <input type="search" className="in" aria-label={`Find in ${k.label}`} placeholder="Find by name, school or city" value={find} onChange={(e) => setFind(e.target.value)} />
      <span className="grow" />{extra}{k.create && <button type="button" className="btn p" onClick={() => setAdd(true)}><Plus aria-hidden />{k.one}</button>}</div>
    <Load q={q} n={6}>{(d) => { const rows = kind === "issue" ? [...d.rows].sort((x: Any, y: Any) => +!!x.closed_at - +!!y.closed_at || SEV.indexOf(x.severity) - SEV.indexOf(y.severity)) : d.rows;
      return rows.length ? <ul className="ol">{rows.map((r: Any) => { const late = k.due && r[k.due] && r[k.due] < today && !r.closed_at, tone = r.closed_at ? "done" : r.severity === "Critical" || r.impact === "High" || late ? "bad" : r.severity === "High" ? "warn" : "";
        return <li key={r.id} data-tone={tone}><button type="button" className="ol-open" onClick={() => go(`?r=${kind}:${r.id}`)}><b>{r[k.title]}</b><small>{[d.names[r.school_id], r.severity, r.impact && `${r.impact} impact`, r.score && `${r.score} of 5`, d.names[r.owner_id] || "Nobody"].filter(Boolean).join(", ")}</small></button>
          <span className="ol-when">{r.closed_at ? "Closed" : k.due && r[k.due] ? <Due d={r[k.due]} /> : day(r.created_at)}</span>
          {!r.closed_at && end ? <button type="button" className="btn s" onClick={() => move(r, end.id)}><Check aria-hidden />{CLOSE[kind] || end.label}</button> : <span />}</li>; })}</ul>
        : <div className="list"><Empty>{find ? `Nothing matches “${find}”.` : show === "open" ? `No open ${k.label.toLowerCase()}. ` : "Nothing here."}</Empty></div>; }}</Load>
    <button type="button" className="btn q s ol-table" onClick={() => setView("table")}>Open as a table, to change many at once</button>
    {ask}{add && <NewRecord kind={kind} close={() => setAdd(false)} />}
  </>;
}
export const OpsPromises = () => <OpsList kind="commitment" />, OpsRisks = () => <OpsList kind="risk" />, OpsFeedback = () => <OpsList kind="feedback" />;

/** Issues, with the head's setting for when an issue nobody updates reaches them and then the CEO. */
export function OpsIssues() {
  const q = useGet("/ops/escalation"), [open, set] = useState(false), d = q.data;
  return <><OpsList kind="issue" extra={d?.can && <button type="button" className="btn" onClick={() => set(true)}>Escalation days</button>} />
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
    <OpsList kind="opsvisit" />
    {done && <FormModal title={`Followed up: ${done.purpose}`} go="Mark followed up" fields={{ note: { t: "long", label: "What happened" } }} close={() => set(null)} send={async (v) => { await api(`/ops/followups/${done.id}`, { note: v.note || "" }); toast("Follow-up recorded"); refresh(); }} />}</>;
}
const plus = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const plusMonths = (d: string, n: number) => { const [y, m, dd] = d.split("-").map(Number), t = new Date(Date.UTC(y, m - 1 + n, 1)), last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate(); t.setUTCDate(Math.min(dd, last)); return t.toISOString().slice(0, 10); };
