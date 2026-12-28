// One school for Operations: where its 30 days stand, then onboarding, services, issues and reviews, and health.
import { Assign, WorkRow } from "./opsdesk.tsx";
import { useEffect, useState, type ReactNode } from "react"; import { Check, ChevronDown, ChevronUp, Phone, Plus, X } from "lucide-react";
import { api, day, gap, iso, month, refresh, s, toast, useBoot, useDo, useGet, type Any } from "./lib.tsx";
import { Do, Empty, FormModal, Load, Tick, useGo } from "./ui.tsx"; import { NewRecord } from "./kind.tsx";
import { DeliveryList, factorValue, Health, Rules, SignoffButton, TONE_SHORT } from "./delivery.tsx";
import { AUTO, StepDetail, useMove } from "./record.tsx"; import { dayWords, Track } from "./track.tsx";
import "./operations.css";

type Aspect = "on" | "services" | "issues" | "health";
const SEV: Any = { Critical: 0, High: 1, Normal: 2 };
const open = (x: Any) => x.stage === "planned" || x.stage === "doing";
const lateWork = (x: Any) => open(x) && x.planned_on < iso();
const lateStep = (x: Any) => !x.done_at && x.due_on < iso();

export function SchoolView({ id, details }: { id: string; details: ReactNode }) {
  const q = useGet("/school/", id);
  return <Load q={q} n={8}>{(d) => <Summary key={id} d={d} id={id} details={details} />}</Load>;
}

type Part = "teams" | "on" | "services" | "issues" | "health" | "about";
const quiet = () => matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" as const : "smooth" as const;

/** Everything about one school, top to bottom. The bar under the header says how each part stands and jumps to it. */
function Summary({ d, id, details }: { d: Any; id: string; details: ReactNode }) {
  const b = useBoot(), school = d.school, o = d.ops, t = o.track;
  const launch = d.launch.find((l: Any) => l.stage === "running") || d.launch[0], steps: Any[] = launch ? d.steps.filter((x: Any) => x.launch_id === launch.id) : [];
  const [step, setStep] = useState(""), [done, setDone] = useState(false), [jump, setJump] = useState(""), [add, setAdd] = useState("");
  useEffect(() => { if (!jump) return; const el = document.getElementById("sv-step-" + jump); el?.scrollIntoView({ block: "center", behavior: quiet() }); el?.querySelector<HTMLElement>(".step-open")?.focus({ preventScroll: true }); setJump(""); }, [jump]);
  const to = (part: Part) => document.getElementById("sv-" + part)?.scrollIntoView({ block: "start", behavior: quiet() });
  const dayOf = (x: Any) => Math.max(0, Math.min(t.of, Math.round((Date.parse(x.due_on) - Date.parse(t.start)) / 864e5)));
  const onDay = (n: number) => steps.filter((x) => dayOf(x) === n);
  const pick = t && { label: (n: number) => `Day ${n}: ${onDay(n).map((x) => x.title).join(", ")}`, go: (n: number) => { const x = onDay(n).find(lateStep) || onDay(n).find((y) => !y.done_at) || onDay(n)[0]; if (!x) return; setStep(x.id); if (x.done_at) setDone(true); setJump(x.id); } };

  const late = steps.filter(lateStep).length, lateServices = d.delivery.filter((x: Any) => x.step !== "reviews" && lateWork(x)).length, issues = d.issue.filter((x: Any) => x.stage !== "resolved"), tone = d.health.tone, running = o.state === "waiting" || o.state === "onboarding";
  const teams = useGet<Any>("/ops/school/", id).data, owing = teams ? teams.depts.filter((x: Any) => x.late).length : 0;
  const says: Record<Part, [string, boolean?]> = {
    teams: !teams ? ["…"] : owing ? [`${owing} behind`, true] : [teams.work.some((r: Any) => r.state === "check") ? "To check" : "On time"],
    on: late ? [`${late} late`, true] : [o.state === "onboarding" ? "On time" : o.state === "waiting" ? "Waiting" : steps.length ? "Done" : "Not started"],
    services: lateServices ? [`${lateServices} late`, true] : [!d.delivery.length ? "No plan" : d.delivery.some(open) ? "On time" : "Up to date"],
    issues: issues.length ? [`${issues.length} open`, issues.some((x: Any) => x.severity === "Critical")] : [d.own.includes("issue") ? "None for you" : "None open"],
    health: [TONE_SHORT[tone] || "Not known", tone === "red"],
    about: [`${d.contact.length} ${d.contact.length === 1 ? "contact" : "contacts"}`],
  };
  const part = (k: Part, title: string, body: ReactNode) => <section id={"sv-" + k} className="sv-part" aria-label={title} key={k}><h2>{title}</h2>{body}</section>;
  const sections: Record<Part, ReactNode> = {
    teams: part("teams", "Departments", <Departments id={id} d={teams} can={!!b.kinds.issue?.create} />),
    on: part("on", "Onboarding", <Onboarding id={id} state={o.state} can={o.can.steps} launch={launch} steps={steps} shown={step} setShown={setStep} done={done} setDone={setDone} />),
    services: part("services", "Services and visits", <><Services id={id} rows={d.delivery.filter((x: Any) => x.step !== "reviews")} planned={d.delivery.length > 0} can={o.can.services} plan={d.can_plan} /><Related d={d} /></>),
    issues: part("issues", "Issues, promises and reviews", <Issues d={d} issues={issues} can={o.can.services} />),
    health: part("health", "Health", <HealthAspect h={d.health} />),
    about: part("about", "School details", <><Contacts rows={d.contact} />{details}</>),
  };
  // while the 30 days run they come first; after that, the year's services do
  const order: Part[] = running ? ["on", "teams", "services", "issues", "health", "about"] : ["teams", "services", "issues", "on", "health", "about"];
  const can = (k: string) => b.kinds[k]?.create;
  return <>
    <p className="sv-top soft">{school.city ? `${school.city}, looked` : "Looked"} after by {school.cs || "nobody in Operations yet"}</p>
    <div className="sv-head">
      {t ? <><div className="sv-dayline"><h2 className={"sv-day num" + (t.over ? " bad" : "")}>{dayWords(t)}</h2>{t.target_on && <span className="small soft">Go-live target {day(t.target_on)}</span>}</div><div className="tk-grow"><Track t={t} size="full" pick={pick} /></div></>
        : o.state === "waiting" ? <Waiting w={o.waiting} />
        : o.state === "sales" ? <><h2 className="sv-day">With Sales</h2><p className="soft">{o.sale || "No deal yet"}</p></>
        : <h2 className="sv-day">{o.state === "ended" ? "No longer active" : o.live_on ? `Live since ${day(o.live_on)}` : o.state === "onboarding" ? "Onboarding" : "Live"}</h2>}
    </div>
    <Lifecycle d={d} />
    <div className="sv-acts top">
      {can("issue") && <button type="button" className="btn p" onClick={() => setAdd("issue")}><Plus aria-hidden />Issue</button>}
      {can("opsvisit") && <button type="button" className="btn" onClick={() => setAdd("opsvisit")}><Plus aria-hidden />Visit</button>}
      {can("commitment") && <button type="button" className="btn" onClick={() => setAdd("commitment")}><Plus aria-hidden />Promise</button>}
      {can("feedback") && <button type="button" className="btn" onClick={() => setAdd("feedback")}><Plus aria-hidden />Feedback</button>}
      <SignoffButton school={d.school} />
    </div>
    <nav className="sv-jump" aria-label="Parts of this school">{order.map((k) => <button type="button" key={k} onClick={() => to(k)}><b>{{ teams: "Teams", on: "Onboarding", services: "Services", issues: "Issues", health: "Health", about: "Details" }[k]}</b><span className={says[k][1] ? "bad" : ""}>{says[k][0]}</span></button>)}</nav>
    {order.map((k) => sections[k])}
    {add && <NewRecord kind={add} init={{ school_id: id }} close={() => setAdd("")} />}
  </>;
}

/** The school's whole journey in one line, from the sale to the renewal, each step coloured by how it stands. */
function Lifecycle({ d }: { d: Any }) {
  const o = d.ops, won = d.deal.find((x: Any) => x.stage === "won"), today = iso();
  const lateSvc = d.delivery.filter(lateWork).length, done = d.delivery.filter((x: Any) => x.stage === "done").length, unpaid = (d.invoices || []).filter((i: Any) => i.stage !== "paid" && i.due_on && i.due_on < today).length;
  const left = d.school.renewal_on ? Math.round((Date.parse(d.school.renewal_on) - Date.parse(today)) / 864e5) : null, lateSteps = d.steps.filter(lateStep).length, running = o.track?.late;
  const steps: [string, string, string][] = [
    ["Sales handover", won || o.state !== "sales" ? "green" : "grey", won || o.state !== "sales" ? "Handed over" : o.sale || "With Sales"],
    ["Onboarding", running || (o.state !== "live" && lateSteps) ? "red" : o.state === "live" ? "green" : o.state === "onboarding" ? "yellow" : "grey", running ? `${running} late` : o.state === "live" ? "Complete" : o.state === "onboarding" ? "In progress" : "Not started"],
    ["Programmes", d.service.length ? "green" : "grey", d.service.length ? s(d.service.length, "programme") : "None yet"],
    ...(d.invoices ? [["Payments", unpaid ? "red" : d.invoices.length ? "green" : "grey", unpaid ? `${unpaid} overdue` : d.invoices.length ? "On time" : "No bills"] as [string, string, string]] : []),
    ["Service delivery", lateSvc ? "red" : d.delivery.length ? "green" : "grey", lateSvc ? `${lateSvc} late` : d.delivery.length ? `${done} of ${d.delivery.length} done` : "No plan"],
    ["Feedback", d.health.factors.find((x: Any) => x.key === "feedback")?.tone || "grey", d.feedback.length ? `${d.feedback.length} received` : "None yet"],
    ["Renewal", left == null ? "grey" : left < 0 ? "red" : left <= 90 ? "yellow" : "green", left == null ? "No date" : left < 0 ? "Past due" : `In ${left} days`],
  ];
  return <ol className="od-life" aria-label="Where this school stands">{steps.map(([l, t, w]) => <li key={l} data-t={t}><b>{l}</b><span>{w}</span></li>)}</ol>;
}

/** What each department has finished, still owes and is late on for this school, and the work handed to them. */
function Departments({ id, d, can }: { id: string; d?: Any; can: boolean }) {
  const b = useBoot(), [add, setAdd] = useState(false), [all, setAll] = useState(false);
  if (!d) return <p className="soft small">Loading…</p>;
  const work = d.work.filter((r: Any) => r.state !== "closed");
  return <>
    {d.depts.length ? <div className="od-card od-scroll"><table className="od-table"><thead><tr><th scope="col">Department</th><th scope="col">Done</th><th scope="col">Pending</th><th scope="col">Late</th><th scope="col">Next due</th></tr></thead>
      <tbody>{d.depts.map((x: Any) => <tr key={x.code}><th scope="row"><b>{x.name}</b><br /><small>{x.head || "No head yet"}</small></th><td className="num">{x.done}</td><td className="num">{x.total - x.done + x.open}</td><td className={"num" + (x.late ? " bad" : "")}>{x.late}</td><td>{x.next ? day(x.next) : x.check ? "To check" : "–"}</td></tr>)}</tbody></table></div>
      : <p className="soft small">No department has work for this school yet.</p>}
    {work.length > 0 && <ul className="od-list">{work.slice(0, all ? undefined : 4).map((r: Any) => <WorkRow key={r.id} r={r} depts={b.depts} school={false} />)}</ul>}
    {work.length > 4 && <button type="button" className="btn q s" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${work.length}`}</button>}
    {can && <button type="button" className="btn" onClick={() => setAdd(true)}><Plus aria-hidden />Assign work</button>}
    {add && <Assign school={id} close={() => setAdd(false)} />}
  </>;
}

/** Visits, kits and training that belong to this school but sit outside the year's plan. */
function Related({ d }: { d: Any }) {
  const go = useGo(), rows: [string, Any, string, string][] = [...d.opsvisit.map((x: Any) => ["opsvisit", x, x.purpose, "Visit"]), ...d.need.map((x: Any) => ["need", x, x.title, "Kits"]), ...d.session.map((x: Any) => ["session", x, x.title, "Training"]), ...d.service.map((x: Any) => ["service", x, x.title, "Programme"])] as [string, Any, string, string][];
  const [all, set] = useState(false);
  if (!rows.length) return null;
  return <div className="list sv-rows sv-rel">{rows.slice(0, all ? undefined : 4).map(([kind, x, title, what]) => <button type="button" className="item go" key={x.id} onClick={() => go(`?r=${kind}:${x.id}`)}><span className="grow sv-item"><span>{title}</span><small>{[what, x.on_date ? day(x.on_date) : x.needed_on ? `needed ${day(x.needed_on)}` : "", String(x.stage || "").replace(/_/g, " ")].filter(Boolean).join(", ")}</small></span></button>)}
    {rows.length > 4 && <button type="button" className="item more" aria-expanded={all} onClick={() => set(!all)}>{all ? "Show fewer" : `Show all ${rows.length}`}</button>}</div>;
}

/** Who to ring at the school, one press from the number. */
function Contacts({ rows }: { rows: Any[] }) {
  const go = useGo();
  if (!rows.length) return <p className="sv-none">No contacts yet.</p>;
  return <ul className="sv-people">{rows.map((x) => <li key={x.id}><button type="button" onClick={() => go(`?r=contact:${x.id}`)}><b>{x.name}</b><small>{x.role || "Contact"}</small></button>{x.phone && <a className="btn s" href={`tel:${x.phone}`} aria-label={`Call ${x.name}`}><Phone aria-hidden />{x.phone}</a>}</li>)}</ul>;
}

/** The four things that start the 30 days. */
function Waiting({ w }: { w: Any }) {
  const miss: string[] = w?.missing || [];
  return <><h2 className="sv-day">Waiting for payment</h2>
    <ul className="sv-wait">{[["agreement", "Signed agreement"], ["proposal", "Proposal approval"], ["spotlight", "Spotlight registration"], ["advance", "Advance"]].map(([k, label]) => { const no = miss.includes(k), past = no && k === "advance" && w.due_on && w.due_on < iso(); return <li key={k} className={no ? "" : "got"}>{no ? <X aria-hidden /> : <Check aria-hidden />}<span>{label}</span><span className={"small " + (past ? "bad" : "soft")}>{no ? (k === "advance" && w.due_on ? (past ? `overdue since ${day(w.due_on)}` : `due ${day(w.due_on)}`) : "missing") : "done"}</span></li>; })}</ul>
    <p className="small soft">The 30 days start when Finance records the advance.</p></>;
}

/** A named run of rows that opens and closes. */
function More({ label, n, open: on, set, children }: { label: string; n: number; open: boolean; set: (v: boolean) => void; children: React.ReactNode }) {
  return <><button type="button" className="sv-group sv-fold" aria-expanded={on} onClick={() => set(!on)}>{label}, {n}{on ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}</button>{on && children}</>;
}

function Onboarding({ id, state, can, launch, steps, shown, setShown, done, setDone }: { id: string; state: string; can: boolean; launch: Any; steps: Any[]; shown: string; setShown: (v: string) => void; done: boolean; setDone: (v: boolean) => void }) {
  const b = useBoot(), me = b.me, set = useDo((x: Any) => "/step/" + x.id, {}), [why, setWhy] = useState(""), [add, setAdd] = useState(false), [gone, setGone] = useState<Any | null>(null);
  const files: Any = useGet(...(launch ? ["/onboarding/", launch.id, "/files"] : [null])).data || {};
  const list = [...steps].sort((x, y) => +x.last - +y.last || x.due_on.localeCompare(y.due_on) || x.pos - y.pos), running = launch?.stage === "running";
  const row = (x: Any) => {
    const boss = me.ceo || me.heads.includes("OPS") || me.heads.includes(x.dept), may = running && (boss || x.owner_id === me.id), ticked = !!x.done_at || (set.isPending && set.variables?.id === x.id && set.variables?.done), wait = !x.done_at && steps.find((y) => x.after?.includes(y.pos) && !y.done_at), late = lateStep(x), proof: Any[] = files[x.id] || [];
    return <div key={x.id} id={"sv-step-" + x.id}><div className="step"><Tick on={ticked} off={!may || !!x.auto} label={x.title} set={() => set.mutate({ id: x.id, done: !x.done_at }, { onError: (e: Any) => { setWhy(e.field === "delay_reason" ? x.id : ""); setShown(x.id); } })} />
      <button type="button" className="grow step-open" aria-expanded={shown === x.id} onClick={() => { setWhy(""); setShown(shown === x.id ? "" : x.id); }}><span className={x.done_at ? "soft" : ""}>{x.title}</span>
        <small>{[x.owner || "Nobody", wait ? `after “${wait.title}”` : !x.done_at && x.auto ? AUTO[x.auto] : "", x.priority !== "Normal" && !x.done_at ? `${x.priority.toLowerCase()} priority` : "", x.needs_proof && !proof.length && !x.done_at ? "needs proof" : "", proof.length ? s(proof.length, "file") : "", late && x.delay_reason ? `late: ${x.delay_reason}` : ""].filter(Boolean).join(", ")}</small></button>
      <span className={"sv-due num " + (late ? "bad" : "soft")}>{x.done_at ? `done ${day(x.done_at)}` : `due ${day(x.due_on)}${late ? `, ${s(-gap(x.due_on), "day")} late` : ""}`}</span></div>
      {shown === x.id && <StepDetail key={why === x.id ? "why" : "all"} why={why === x.id} x={x} boss={boss} can={may} files={proof} close={() => setShown("")} send={(v: Any) => set.mutateAsync({ id: x.id, ...v })} remove={can && !x.auto && !x.last ? () => setGone(x) : undefined} />}</div>;
  };
  const lateList = list.filter(lateStep), next = list.filter((x) => !x.done_at && !lateStep(x)), finished = list.filter((x) => x.done_at);
  return <>
    {list.length ? <div className="list sv-rows">
      {!!lateList.length && <><h3 className="sv-group bad">Late</h3>{lateList.map(row)}</>}
      {!!next.length && <><h3 className="sv-group">Next</h3>{next.map(row)}</>}
      {!!finished.length && <More label="Done" n={finished.length} open={done} set={setDone}>{finished.map(row)}</More>}</div>
      : <div className="list"><Empty>{state === "waiting" || state === "sales" ? "The steps are made when Finance records the advance." : "There are no onboarding steps for this school."}</Empty></div>}
    {can && running && <button type="button" className="btn sv-add" onClick={() => setAdd(true)}><Plus aria-hidden />Add a step for this school</button>}
    {add && <FormModal title="Add a step for this school" go="Add" intro="It goes to the head of the department unless you choose someone."
      fields={{ title: { t: "text", label: "What has to be done", req: true, big: true }, dept: { t: "select", label: "Department", req: true, list: true, o: b.depts.filter((x: Any) => x.code !== "LEAD").map((x: Any) => [x.code, x.name]) }, due_on: { t: "date", label: "By when", req: true }, owner_id: { t: "person", label: "Who does it" }, needs_proof: { t: "bool", label: "Needs proof to finish", opt: false } }} more={["owner_id", "needs_proof"]} init={{ needs_proof: false }} close={() => setAdd(false)}
      send={async (v) => { await api(`/school/${id}/step`, { title: v.title, dept: v.dept, due_on: v.due_on, ...(v.owner_id ? { owner_id: v.owner_id } : {}), needs_proof: !!v.needs_proof }); refresh(); toast("Step added"); }} />}
    {gone && <FormModal title={`Remove “${gone.title}”?`} intro="Only this school loses the step." fields={{}} go="Remove" bad close={() => setGone(null)} send={async () => { await api(`/step/${gone.id}/remove`, {}); refresh(); setShown(""); toast("Step removed"); }} />}
  </>;
}

/** Delivery rows with "Drop for this school", which asks why. */
function Work({ rows, can }: { rows: Any[]; can: boolean }) {
  const [drop, set] = useState<Any | null>(null);
  return <><DeliveryList rows={rows} drop={can ? set : undefined} tick />
    {drop && <FormModal title={`Drop “${drop.title}” for this school?`} fields={{ note: { t: "text", label: "Why is it being dropped?", req: true, big: true } }} go="Drop" bad close={() => set(null)} send={async (v) => { await api(`/delivery/${drop.id}`, { stage: "skipped", note: v.note }); refresh(); toast("Dropped for this school"); }} />}</>;
}

/** Late work first, then month by month from this one. What is behind stays closed. */
function Services({ id, rows, planned, can, plan }: { id: string; rows: Any[]; planned: boolean; can: boolean; plan: boolean }) {
  const b = useBoot(), [add, setAdd] = useState(false), [past, setPast] = useState(false);
  const sorted = [...rows].sort((x, y) => x.planned_on.localeCompare(y.planned_on)), late = sorted.filter(lateWork), rest = sorted.filter((x) => !lateWork(x)), now = iso().slice(0, 7), before = rest.filter((x) => x.planned_on.slice(0, 7) < now);
  const months = [...new Set(rest.map((x) => x.planned_on.slice(0, 7)).filter((m) => m >= now))];
  const make = async () => { try { const r = await api("/delivery/plan", { school_id: id }); refresh(); toast(r.made ? `${s(r.made, "piece")} of work planned` : "Nothing new to plan"); } catch (z: any) { toast(z.message, true); throw z; } };
  return <>
    {can && <button type="button" className="btn sv-add" onClick={() => setAdd(true)}><Plus aria-hidden />Add a service for this school</button>}
    {rows.length ? <div className="list sv-rows">
      {!!late.length && <><h3 className="sv-group bad">Late</h3><Work rows={late} can={can} /></>}
      {months.map((m) => <div key={m}><h3 className="sv-group">{month(m, true)}</h3><Work rows={rest.filter((x) => x.planned_on.startsWith(m))} can={can} /></div>)}
      {!!before.length && <More label="Earlier months" n={before.length} open={past} set={setPast}><Work rows={before} can={can} /></More>}</div>
      : <div className="list"><Empty act={!planned && plan ? <Do cls="btn p" run={make}>Make the plan</Do> : undefined}>{planned ? "No services in the plan." : "No plan yet."}</Empty></div>}
    {add && <FormModal title="Add a service for this school" go="Add"
      fields={{ title: { t: "text", label: "What happens", req: true, big: true }, dept: { t: "select", label: "Department", req: true, list: true, o: b.depts.filter((x: Any) => x.code !== "LEAD").map((x: Any) => [x.code, x.name]) }, planned_on: { t: "date", label: "When", req: true }, owner_id: { t: "person", label: "Who does it" }, service: { t: "text", label: "Name of the service" }, review: { t: "bool", label: "Counts as a review", opt: false } }} more={["owner_id", "service", "review"]} init={{ review: false }} close={() => setAdd(false)}
      send={async (v) => { await api(`/school/${id}/service`, { title: v.title, dept: v.dept, planned_on: v.planned_on, ...(v.service ? { service: v.service } : {}), ...(v.owner_id ? { owner_id: v.owner_id } : {}), step: v.review ? "reviews" : "delivery" }); refresh(); toast("Service added"); }} />}
  </>;
}

function Issues({ d, issues, can }: { d: Any; issues: Any[]; can: boolean }) {
  const go = useGo(), [done, setDone] = useState(false), [move, ask] = useMove(useBoot().kinds.issue || { stages: [] });
  const reviews = d.delivery.filter((x: Any) => x.step === "reviews"), doing = reviews.filter(open), finished = reviews.filter((x: Any) => !open(x)), risks = d.risk.filter((x: Any) => x.stage !== "closed"), promises = d.commitment.filter((x: Any) => x.stage === "open");
  const age = (x: Any) => { const n = -gap(iso(new Date(x.created_at))); return n <= 0 ? "raised today" : `open ${s(n, "day")}`; };
  const item = (kind: string, x: Any, title: string, sub: React.ReactNode) => <button type="button" className="item go" key={x.id} onClick={() => go(`?r=${kind}:${x.id}`)}><span className="grow sv-item"><span>{title}</span><small>{sub}</small></span></button>;
  return <>
    <div className="list sv-rows">
      <h3 className="sv-group">Open issues</h3>
      {[...issues].sort((x, y) => SEV[x.severity] - SEV[y.severity] || String(x.created_at).localeCompare(String(y.created_at))).map((x) => <div className="sv-issue" key={x.id}>{item("issue", x, x.title, <><span className={x.severity === "Critical" ? "bad" : ""}>{x.severity}</span>, {age(x)}, {x.owner || "Nobody"}</>)}<button type="button" className="btn s" onClick={() => move(x, "resolved")}>Resolve</button></div>)}{ask}
      {!issues.length && <p className="sv-none">{d.own.includes("issue") ? "No open issues among yours." : "No open issues."}</p>}
      {!!reviews.length && <><h3 className="sv-group">Reviews</h3>{!!doing.length && <Work rows={doing} can={can} />}{!!finished.length && <More label="Done or dropped" n={finished.length} open={done} set={setDone}><Work rows={finished} can={can} /></More>}</>}
      {!!d.feedback.length && <><h3 className="sv-group">Feedback</h3>{d.feedback.slice(0, 6).map((x: Any) => item("feedback", x, x.summary, [x.score ? `${x.score} of 5` : "", day(x.created_at)].filter(Boolean).join(", ")))}</>}
      {!!(risks.length + promises.length) && <><h3 className="sv-group">Risks and promises</h3>{risks.map((x: Any) => item("risk", x, x.title, ["Risk", x.impact && `${String(x.impact).toLowerCase()} impact`, x.owner].filter(Boolean).join(", ")))}{promises.map((x: Any) => item("commitment", x, x.promise, <>Promise{x.due_on && <span className={x.due_on < iso() ? "bad" : ""}>, due {day(x.due_on)}</span>}, {x.owner || "Nobody"}</>))}</>}
    </div>
  </>;
}

function HealthAspect({ h }: { h: Any }) {
  const me = useBoot().me, [rules, set] = useState(false), bad = h.factors.filter((f: Any) => f.tone === "red" || f.tone === "yellow");
  return <>
    <Health h={h}><div className="sv-why">{bad.length ? bad.map((f: Any) => <p key={f.key}>{f.label}: {factorValue(f)}.</p>) : <p className="soft">{h.tone === "grey" ? "There is not enough information yet to judge this school." : "Nothing needs attention."}</p>}</div></Health>
    {(me.ceo || me.heads.includes("OPS")) && <button type="button" className="btn q s" onClick={() => set(true)}>Health rules</button>}
    {rules && <Rules close={() => set(false)} />}
  </>;
}
