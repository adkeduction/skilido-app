// One school for Operations: where its 30 days stand, then onboarding, services, issues and reviews, and health.
import { useEffect, useState, type KeyboardEvent } from "react"; import { Check, ChevronDown, ChevronUp, Plus, X } from "lucide-react";
import { api, day, gap, iso, month, refresh, s, toast, useBoot, useDo, useGet, type Any } from "./lib.tsx";
import { Do, Empty, FormModal, Load, Tick, useGo } from "./ui.tsx"; import { Glide } from "./flow.tsx"; import { NewRecord } from "./kind.tsx";
import { DeliveryList, factorValue, Health, Rules, SignoffButton, TONE_SHORT } from "./delivery.tsx";
import { AUTO, StepDetail } from "./record.tsx"; import { dayWords, Track } from "./track.tsx";
import "./operations.css";

type Aspect = "on" | "services" | "issues" | "health";
const ASPECTS: [Aspect, string, string?][] = [["on", "Onboarding"], ["services", "Services"], ["issues", "Issues and reviews", "Issues"], ["health", "Health"]];
const SEV: Any = { Critical: 0, High: 1, Normal: 2 };
const open = (x: Any) => x.stage === "planned" || x.stage === "doing";
const lateWork = (x: Any) => open(x) && x.planned_on < iso();
const lateStep = (x: Any) => !x.done_at && x.due_on < iso();

/** What is looked at first: onboarding while it runs, else whatever is late. */
function firstAspect(d: Any): Aspect {
  if (d.ops.state === "waiting" || d.ops.state === "onboarding") return "on";
  if (d.delivery.some((x: Any) => x.step !== "reviews" && lateWork(x))) return "services";
  if (d.delivery.some(lateWork) || d.issue.some((x: Any) => x.stage !== "resolved" && (x.severity === "Critical" || (x.due_on && x.due_on < iso())))) return "issues";
  return d.health.tone === "red" ? "health" : "services";
}

export function SchoolView({ id, aspect, setAspect, full }: { id: string; aspect: string; setAspect: (a: string) => void; full: () => void }) {
  const q = useGet("/school/", id);
  return <Load q={q} n={8}>{(d) => <Summary key={id} d={d} id={id} aspect={aspect as Aspect | ""} setAspect={setAspect} full={full} />}</Load>;
}

function Summary({ d, id, aspect, setAspect, full }: { d: Any; id: string; aspect: Aspect | ""; setAspect: (a: string) => void; full: () => void }) {
  const [auto] = useState(() => firstAspect(d)), on = aspect || auto, school = d.school, o = d.ops, t = o.track;
  const launch = d.launch.find((l: Any) => l.stage === "running") || d.launch[0], steps: Any[] = launch ? d.steps.filter((x: Any) => x.launch_id === launch.id) : [];
  const [step, setStep] = useState(""), [done, setDone] = useState(false), [jump, setJump] = useState("");
  useEffect(() => { if (!jump) return; const el = document.getElementById("sv-step-" + jump); el?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); el?.querySelector<HTMLElement>(".step-open")?.focus({ preventScroll: true }); setJump(""); }, [jump]);
  const dayOf = (x: Any) => Math.max(0, Math.min(t.of, Math.round((Date.parse(x.due_on) - Date.parse(t.start)) / 864e5)));
  const onDay = (n: number) => steps.filter((x) => dayOf(x) === n);
  const pick = t && { label: (n: number) => `Day ${n}: ${onDay(n).map((x) => x.title).join(", ")}`, go: (n: number) => { const x = onDay(n).find(lateStep) || onDay(n).find((y) => !y.done_at) || onDay(n)[0]; if (!x) return; setAspect("on"); setStep(x.id); if (x.done_at) setDone(true); setJump(x.id); } };

  const late = steps.filter(lateStep).length, lateServices = d.delivery.filter((x: Any) => x.step !== "reviews" && lateWork(x)).length, lateReviews = d.delivery.filter((x: Any) => x.step === "reviews" && lateWork(x)).length, issues = d.issue.filter((x: Any) => x.stage !== "resolved"), tone = d.health.tone;
  const says: Record<Aspect, [string, boolean?]> = {
    on: late ? [`${late} late`, true] : [o.state === "onboarding" ? "On time" : o.state === "waiting" ? "Waiting" : steps.length ? "Done" : "Not started"],
    services: lateServices ? [`${lateServices} late`, true] : [!d.delivery.length ? "No plan" : d.delivery.some(open) ? "On time" : "Up to date"],
    issues: issues.length ? [`${issues.length} open`, issues.some((x: Any) => x.severity === "Critical")] : lateReviews ? [`${lateReviews} late`, true] : [d.own.includes("issue") ? "None for you" : "None open"],
    health: [TONE_SHORT[tone] || "Not known", tone === "red"],
  };
  const keys = (e: KeyboardEvent) => { const i = ASPECTS.findIndex(([k]) => k === on), n = e.key === "ArrowRight" ? (i + 1) % 4 : e.key === "ArrowLeft" ? (i + 3) % 4 : e.key === "Home" ? 0 : e.key === "End" ? 3 : -1; if (n < 0) return; e.preventDefault(); setAspect(ASPECTS[n][0]); document.getElementById("sv-tab-" + ASPECTS[n][0])?.focus(); };

  return <>
    <div className="sv-top"><p className="soft">{school.city ? `${school.city}, looked` : "Looked"} after by {school.cs || "nobody in Operations yet"}</p><button type="button" className="btn q s" onClick={full}>Full record</button></div>
    <div className="sv-head">
      {t ? <><div className="sv-dayline"><h2 className={"sv-day num" + (t.over ? " bad" : "")}>{dayWords(t)}</h2>{t.target_on && <span className="small soft">Go-live target {day(t.target_on)}</span>}</div><div className="tk-grow"><Track t={t} size="full" pick={pick} /></div></>
        : o.state === "waiting" ? <Waiting w={o.waiting} />
        : o.state === "sales" ? <><h2 className="sv-day">With Sales</h2><p className="soft">{o.sale || "No deal yet"}</p></>
        : <h2 className="sv-day">{o.state === "ended" ? "No longer active" : o.live_on ? `Live since ${day(o.live_on)}` : o.state === "onboarding" ? "Onboarding" : "Live"}</h2>}
    </div>
    <div className="sv-tabs" role="tablist" aria-label="About this school" onKeyDown={keys}><Glide on="[aria-selected=true]" />{ASPECTS.map(([k, label, short]) => <button type="button" key={k} id={"sv-tab-" + k} className="sv-tab" role="tab" aria-selected={on === k} aria-controls="sv-panel" tabIndex={on === k ? 0 : -1} onClick={() => setAspect(k)}>
      <b>{short ? <><span className="sv-long">{label}</span><span className="sv-short">{short}</span></> : label}</b><span className={says[k][1] ? "bad" : ""}>{says[k][0]}</span></button>)}</div>
    <div id="sv-panel" role="tabpanel" aria-labelledby={"sv-tab-" + on} className="arrive" key={on}>
      {on === "on" ? <Onboarding id={id} state={o.state} can={o.can.steps} launch={launch} steps={steps} shown={step} setShown={setStep} done={done} setDone={setDone} />
        : on === "services" ? <Services id={id} rows={d.delivery.filter((x: Any) => x.step !== "reviews")} planned={d.delivery.length > 0} can={o.can.services} plan={d.can_plan} />
        : on === "issues" ? <Issues id={id} d={d} issues={issues} can={o.can.services} />
        : <HealthAspect h={d.health} />}
    </div>
  </>;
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
  return <><DeliveryList rows={rows} drop={can ? set : undefined} />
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

function Issues({ id, d, issues, can }: { id: string; d: Any; issues: Any[]; can: boolean }) {
  const b = useBoot(), go = useGo(), [add, setAdd] = useState(""), [done, setDone] = useState(false);
  const reviews = d.delivery.filter((x: Any) => x.step === "reviews"), doing = reviews.filter(open), finished = reviews.filter((x: Any) => !open(x)), risks = d.risk.filter((x: Any) => x.stage !== "closed"), promises = d.commitment.filter((x: Any) => x.stage === "open");
  const age = (x: Any) => { const n = -gap(iso(new Date(x.created_at))); return n <= 0 ? "raised today" : `open ${s(n, "day")}`; };
  const item = (kind: string, x: Any, title: string, sub: React.ReactNode) => <button type="button" className="item go" key={x.id} onClick={() => go(`?r=${kind}:${x.id}`)}><span className="grow sv-item"><span>{title}</span><small>{sub}</small></span></button>;
  return <>
    <div className="list sv-rows">
      <h3 className="sv-group">Open issues</h3>
      {[...issues].sort((x, y) => SEV[x.severity] - SEV[y.severity] || String(x.created_at).localeCompare(String(y.created_at))).map((x) => item("issue", x, x.title, <><span className={x.severity === "Critical" ? "bad" : ""}>{x.severity}</span>, {age(x)}, {x.owner || "Nobody"}</>))}
      {!issues.length && <p className="sv-none">{d.own.includes("issue") ? "No open issues among yours." : "No open issues."}</p>}
      {!!reviews.length && <><h3 className="sv-group">Reviews</h3>{!!doing.length && <Work rows={doing} can={can} />}{!!finished.length && <More label="Done or dropped" n={finished.length} open={done} set={setDone}><Work rows={finished} can={can} /></More>}</>}
      {!!d.feedback.length && <><h3 className="sv-group">Feedback</h3>{d.feedback.slice(0, 6).map((x: Any) => item("feedback", x, x.summary, [x.score ? `${x.score} of 5` : "", day(x.created_at)].filter(Boolean).join(", ")))}</>}
      {!!(risks.length + promises.length) && <><h3 className="sv-group">Risks and promises</h3>{risks.map((x: Any) => item("risk", x, x.title, ["Risk", x.impact && `${String(x.impact).toLowerCase()} impact`, x.owner].filter(Boolean).join(", ")))}{promises.map((x: Any) => item("commitment", x, x.promise, <>Promise{x.due_on && <span className={x.due_on < iso() ? "bad" : ""}>, due {day(x.due_on)}</span>}, {x.owner || "Nobody"}</>))}</>}
    </div>
    <div className="sv-acts">{b.kinds.issue?.create && <button type="button" className="btn" onClick={() => setAdd("issue")}>Report an issue</button>}{b.kinds.feedback?.create && <button type="button" className="btn" onClick={() => setAdd("feedback")}>Add feedback</button>}<SignoffButton school={d.school} /></div>
    {add && <NewRecord kind={add} init={{ school_id: id }} close={() => setAdd("")} />}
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
