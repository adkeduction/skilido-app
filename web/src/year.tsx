// The school year on screen: the printed services calendar, filled in from each school's own plan.
import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import Delivery, { DeliveryList, HealthPill } from "./delivery.tsx";
import { Dept } from "./dept.tsx";
import { FileField, Files } from "./files.tsx";
import { api, day, iso, refresh, s, toast, useBoot, useGet } from "./lib.tsx";
import { Empty, Load, Modal, useGo, useParam } from "./ui.tsx";
import "./srm.css";
import "./year.css";

type Any = any;
const TERM: Any = { "Pre-year": "pre", "Set up": "set", "Term 1": "t1", "Term 2": "t2", "Term 3": "t3", Close: "end" };
const PHASES = ["Onboard", "Equip", "Deliver", "Showcase", "Review"], PHASE_WHEN: Any = { Onboard: "Dec to May", Equip: "June", Deliver: "July to January", Showcase: "February and March", Review: "April" };
/** What the printed calendar writes inside each mark. */
const SHORT: Any = {
  "Readiness check and grade-wise programme mapping": "Readiness", "Certify every teacher at Ayati Academy": "Ayati", "Share the annual plan and weekly lesson guides": "Lesson plan", "Teacher refresher and in-class coaching": "Monthly refreshers and coaching",
  "Deliver Student Kits and Skill Champion Kits": "Kits", "Set up app access for teachers and parents": "App", "Open Spotlight registrations": "Register", "Run the Spotlight school round": "School round",
  "Skill Passport baseline": "Baseline", "Skill Passport mid-year review": "Mid-year", "Issue every child's Skill Passport": "Issued", "Monthly progress review": "Monthly reviews", "Record leadership and teacher feedback": "Feedback",
  "Quarter 1 leadership review": "Q1", "Quarter 2 leadership review": "Q2", "Quarter 3 leadership review": "Q3", "Year-end leadership review": "Final", "Parent orientation and Family Club launch": "Launch", "Family mission": "Family missions every month",
  "Co-branded launch creatives": "Creatives", "Success stories and admission assets": "Stories and admissions", "Present the annual impact report": "Impact report", "Agree next year's grades, levels and calendar": "Next year", "Renewal sign-off with 10% advance": "Sign-off",
  "LEAP pitch": "Pitch", "LEAP Sales Day": "Sales Day", "LEAP Venture Mission": "Mission", "3L Talent Carnival": "Carnival", "3L Championship": "Champ.", "3L performance 1": "Perf. 1", "3L performance 2": "Perf. 2",
};
const short = (n: string) => SHORT[n] || n.replace(/^3L story episode/, "Episode").replace(/^LEAP theme/, "Theme");
const state = (b: Any) => (b.total && b.done === b.total ? "done" : b.late ? "late" : b.due ? "due" : "open");
const said = (b: Any) => `${b.done} of ${b.total} done${b.late ? `, ${b.late} late` : ""}${b.due ? `, ${b.due} due this month` : ""}`;

/** Lays marks that share months on their own lines, and joins a monthly run into one band. */
function arrange(blocks: Any[]) {
  const runs = new Map<string, Any>(), items: Any[] = [];
  for (const b of blocks) {
    if (!b.ongoing) { items.push({ name: b.name, from: b.from, to: b.to, parts: [b] }); continue; }
    const r = runs.get(b.name); if (r) { r.from = Math.min(r.from, b.from); r.to = Math.max(r.to, b.to); r.parts.push(b); } else { const n = { name: b.name, from: b.from, to: b.to, ongoing: true, parts: [b] }; runs.set(b.name, n); items.push(n); }
  }
  const lines: Any[][] = [];
  for (const x of items.sort((a, b) => +!!a.ongoing - +!!b.ongoing || a.from - b.from)) { const l = lines.find((row) => row.every((y) => x.from > y.to || x.to < y.from)); l ? l.push(x) : lines.push([x]); }
  return lines;
}

export function YearMap({ d, one, pick }: { d: Any; one?: boolean; pick: (lane: Any, name: string, col: number, end: number) => void }) {
  const box = useRef<HTMLDivElement>(null), now = d.now_col;
  useEffect(() => { const x = box.current; if (x && now != null) x.scrollLeft = Math.max(0, (now - 1) * (x.scrollWidth / 15)); }, [d.year, now]);
  const bands = d.cols.reduce((a: Any[], c: Any, i: number) => { const last = a.at(-1); last?.term === c.term ? last.n++ : a.push({ term: c.term, from: i, n: 1 }); return a; }, []);
  const mark = (x: Any, lane: Any, b: Any, seg?: boolean) => <button key={b.name + b.from} type="button" className={`ym-mark ym-${state(b)}${seg ? " ym-seg" : ""}${!seg && b.from === b.to ? " ym-point" : ""}`} onClick={() => pick(lane, b.name, b.from, b.to)}
    title={`${b.name}, ${d.cols[b.from].label}: ${said(b)}`} aria-label={`${b.name}, ${d.cols[b.from].label}: ${said(b)}`}>
    {!seg && <span className="ym-name">{short(x.name)}</span>}{state(b) === "done" ? <Check aria-hidden /> : !one ? <small>{b.done}/{b.total}</small> : state(b) === "late" ? <small>late</small> : null}</button>;
  return <div className="ym" ref={box} tabIndex={0} role="region" aria-label={`School year ${d.label}, month by month`}>
    <div className="ym-grid">
      <div className="ym-row ym-head"><span className="ym-lane">{d.label}</span>{d.cols.map((c: Any, i: number) => <span key={i} className={"ym-month" + (i === now ? " now" : "")} style={{ gridColumn: i + 2 }}>{c.label}{i === now && <span className="sr">, this month</span>}</span>)}</div>
      <div className="ym-row ym-terms"><span className="ym-lane" />{bands.map((b: Any) => <span key={b.from} className={"ym-term " + TERM[b.term]} style={{ gridColumn: `${b.from + 2} / span ${b.n}` }}>{b.term}</span>)}</div>
      {d.lanes.map((lane: Any) => { const lines = arrange(lane.blocks), tall = `1 / span ${Math.max(1, lines.length)}`; return <div className="ym-row ym-body" key={lane.key}><span className="ym-lane" style={{ gridRow: tall }}>{lane.label}</span>
        {now != null && <i className="ym-today" style={{ gridColumn: now + 2, gridRow: tall }} aria-hidden />}
        {lines.map((line, i) => line.map((x: Any) => <div key={x.name + x.from} className={"ym-cell c-" + lane.key + (x.ongoing ? " ym-run" : "")} style={{ gridColumn: `${x.from + 2} / ${x.to + 3}`, gridRow: i + 1 }}>
          {x.ongoing ? <><span className="ym-name" aria-hidden>{short(x.name)}</span><span className="ym-segs" style={{ gridTemplateColumns: `repeat(${x.to - x.from + 1}, 1fr)` }}>{x.parts.map((b: Any) => <span key={b.from} style={{ gridColumn: b.from - x.from + 1 }}>{mark(x, lane, b, true)}</span>)}</span></> : mark(x, lane, x.parts[0])}</div>))}
      </div>; })}
    </div>
  </div>;
}
const Key = () => <ul className="ym-key" aria-label="What the marks mean"><li><i className="ym-done" />Done</li><li><i className="ym-due" />Due this month</li><li><i className="ym-late" />Late</li><li><i className="ym-open" />Still to come</li><li><i className="ym-runk" />Every month</li></ul>;

/** The tasks behind one mark. */
function Behind({ year, school, lane, name, col, end, close }: { year: number; school?: string; lane: Any; name: string; col: number; end: number; close: () => void }) {
  const q = useGet<Any>(`/delivery?filter=every&year=${year}&lane=${lane.key}&col=${col}&end=${end}&name=${encodeURIComponent(name)}${school ? `&school=${school}` : ""}`);
  return <Modal big title={name} close={close}><div className="db">{q.data ? q.data.rows.length ? <DeliveryList rows={q.data.rows} school={!school} /> : <Empty>There is nothing of yours behind this mark.</Empty> : <p className="soft">Loading</p>}</div></Modal>;
}
function useBehind(d: Any, school?: string) {
  const [at, set] = useState<Any>(null), go = useGo();
  return { pick: (lane: Any, name: string, col: number, end: number) => (lane.key === "money" ? go("/w/FIN/invoices") : set({ lane, name, col, end })), sheet: at && <Behind year={d.year} school={school} {...at} close={() => set(null)} /> };
}
const Years = ({ year, set }: { year: number; set: (y: string) => void }) => {
  const today = iso(), now = Number(today.slice(0, 4)) - (Number(today.slice(5, 7)) < 5 ? 1 : 0), list = [...new Set([now - 1, now, now + 1, year])].sort();
  return <select className="in yr-pick" aria-label="School year" value={year} onChange={(z) => set(z.target.value)}>{list.map((y) => <option key={y} value={y}>{y}–{String(y + 1).slice(2)}</option>)}</select>;
};

/** Schools that are won or running but have no plan for this year yet. */
function Unplanned({ d }: { d: Any }) {
  const [busy, set] = useState(false), rows = d.schools.filter((x: Any) => !x.planned && x.can_plan);
  if (!d.can.plan || !rows.length) return null;
  const make = async () => { set(true); try { const r = await api("/delivery/plan", { all: true, year: d.year }); refresh(); toast(r.made ? `${r.made} pieces of work planned` : "Nothing new to plan"); } catch (z: any) { toast(z.message); } finally { set(false); } };
  return <div className="yr-ask"><div className="grow"><b>{s(rows.length, "school")} {rows.length === 1 ? "has" : "have"} no {d.label} plan</b><p>Planning writes each school's year from the calendar and puts every piece on the right department's list.</p></div><button className="btn p" disabled={busy} onClick={make}>{busy ? "Planning" : "Plan their year"}</button></div>;
}

export function Calendar() {
  const [y, setY] = useParam("year"), [school, setSchool] = useParam("school"), q = useGet<Any>(`/year?${y ? `year=${y}` : ""}${school ? `&school=${school}` : ""}`), all = useGet<Any>(`/year?${y ? `year=${y}` : ""}`), go = useGo();
  return <Load q={q} n={10}>{(d) => <Board d={d} schools={all.data?.schools || d.schools} school={school} setSchool={setSchool} setY={setY} go={go} />}</Load>;
}
function Board({ d, schools, school, setSchool, setY, go }: Any) {
  const b = useBehind(d, school || undefined);
  return <><div className="row wrap yr-tools"><Years year={d.year} set={setY} /><select className="in" aria-label="Which school" value={school} onChange={(z) => setSchool(z.target.value)}><option value="">All schools</option>{schools.map((x: Any) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
    {school && <button className="btn s" onClick={() => go(`?r=school:${school}`)}>Open the school</button>}<span className="grow" /><Key /></div>
    {!school && <Unplanned d={d} />}
    {d.lanes.length ? <YearMap d={d} one={!!school} pick={b.pick} /> : <Empty>No plan for {d.label} yet. A school's year appears here once it is planned.</Empty>}
    {b.sheet}</>;
}

/** Operations at a glance: where the year is, what is waiting, and whose turn it is. */
export function OpsMonth() {
  const [y, setY] = useParam("year"), q = useGet<Any>(`/year?${y ? `year=${y}` : ""}`), go = useGo(), boot = useBoot(), [more, setMore] = useState(false), [all, setAll] = useState(false);
  return <Load q={q} n={10}>{(d) => {
    const now = d.now_col, col = now == null ? null : d.cols[now], t = d.totals, planned = d.schools.filter((x: Any) => x.planned).length;
    const rank: Any = { red: 0, yellow: 1, grey: 2, green: 3 }, list = [...d.schools].sort((a: Any, b: Any) => b.late - a.late || rank[a.tone] - rank[b.tone] || b.due - a.due || a.name.localeCompare(b.name));
    const month = col ? new Date(Date.parse(d.now)).toLocaleDateString("en-GB", { month: "long" }) : "";
    return <>
      <section className="yr-now" aria-label="Where the school year is">
        <div className="row wrap"><h2>{col ? `${month}, ${col.term === "Pre-year" ? "before the year starts" : col.term}` : `School year ${d.label}`}</h2><span className="grow" /><Years year={d.year} set={setY} /></div>
        <p>{planned ? <>{t.due ? `${s(t.due, "piece", "pieces")} of work still due this month` : "Nothing more is due this month"}{t.late ? `, ${t.late} late` : ""}, across {s(planned, "school")}.</> : `No school has a plan for ${d.label} yet.`}</p>
        <ol className="yr-ribbon">{d.cols.map((c: Any, i: number) => <li key={i} className={TERM[c.term] + (i === now ? " now" : "")}><span>{c.label}</span>{i === now && <span className="sr">, this month</span>}</li>)}</ol>
        <div className="yr-do"><button className="btn" onClick={() => go("/w/OPS/calendar")}>Open the year calendar</button><button className="btn" onClick={() => go("/w/OPS/delivery")}>Work due</button></div>
      </section>
      <Unplanned d={d} />
      <div className="yr-two">
        <section className="sect"><header><h2>Schools</h2><span className="n small">{d.schools.length}</span></header>
          {list.length ? <div className="yr-list">{list.slice(0, all ? 600 : 8).map((x: Any) => <button key={x.id} className="yr-school" onClick={() => go(`?r=school:${x.id}`)}>
            <span className="yr-who"><span className="ttl">{x.name}</span><span className="sub">{[x.city, x.owner].filter(Boolean).join(", ")}</span></span>
            <span className={"yr-phase p-" + x.phase.toLowerCase()}>{x.phase}</span>
            <span className="yr-bar" role="img" aria-label={x.planned ? `${x.done} of ${x.total} done` : "No plan yet"}>{x.planned && <i style={{ width: `${x.total ? (100 * x.done) / x.total : 0}%` }} />}</span>
            <span className={"yr-late" + (x.late ? " bad" : "")}>{!x.planned ? "No plan" : x.late ? `${x.late} late` : `${x.done} of ${x.total}`}</span>
            <span className="yr-health"><HealthPill tone={x.tone} /></span></button>)}</div> : <Empty>No school is onboarding or running yet. A school appears here when Sales wins it.</Empty>}
          {list.length > 8 && <button className="btn q s" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${list.length}`}</button>}</section>
        <div>
          <section className="sect"><header><h2>Whose turn it is</h2></header>
            {d.depts.length ? <div className="yr-list">{d.depts.map((x: Any) => <button key={x.dept} className="yr-dept" disabled={!boot.work.some((w: Any) => w.code === x.dept && w.tabs.some((z: Any) => z.id === "delivery"))} onClick={() => go(`/w/${x.dept}/delivery`)}>
              <span className="grow ttl">{x.name}</span><span className={x.late ? "bad" : "soft"}>{x.late ? `${x.late} late` : "on time"}</span><span className="soft">{x.due} due</span></button>)}</div> : <Empty>Each department's share shows once a year is planned.</Empty>}</section>
          {!!d.support.length && <section className="sect"><header><h2>Open school issues</h2></header><div className="yr-list">{d.support.map((x: Any) => <button key={x.area} className="yr-dept" onClick={() => go("/w/OPS/issue")}><span className="grow ttl">{x.area}</span>{!!x.critical && <span className="bad">{x.critical} critical</span>}<span className="soft">{x.open} open</span></button>)}</div></section>}
        </div>
      </div>
      <section className="sect"><header><h2>The 12 services</h2><span className="n small">included for every partner school</span></header>
        <ol className="yr-svc">{d.services.map((x: Any) => <li key={x.n} className={x.late ? "late" : ""}><b>{x.n}</b><div><h3>{x.name}</h3><p>{x.about}</p>
          <span className="yr-bar" role="img" aria-label={`${x.done} of ${x.total} done`}><i style={{ width: `${x.total ? (100 * x.done) / x.total : 0}%` }} /></span>
          <small>{x.total ? `${x.done} of ${x.total} done${x.late ? `, ${x.late} late` : ""}` : x.n === 6 ? "Handled through issues and the app set-up" : "Nothing planned"}</small></div></li>)}</ol></section>
      <button className="btn q s" aria-expanded={more} onClick={() => setMore(!more)}>{more ? "Hide department figures" : "Department figures and targets"}</button>
      {more && <Dept code="OPS" />}
    </>;
  }}</Load>;
}

/** The share of the year that belongs to one department, on that department's own page. */
export function SchoolWork({ dept }: { dept: string }) { return <><p className="soft small yr-lead">Your department's part of each school's year. Finishing a piece here shows on the Operations calendar.</p><Delivery dept={dept} /></>; }

/** One school's year, on its own page: the phase, the map, the first 30 days and the April sign-off. */
export function SchoolYear({ id }: { id: string }) {
  const [y, setY] = useState(""), q = useGet<Any>(`/year?school=${id}${y ? `&year=${y}` : ""}`);
  if (!q.data) return null;
  return <Mine key={q.data.year} d={q.data} id={id} setY={setY} />;
}
function Mine({ d, id, setY }: Any) {
  const b = useBehind(d, id), [open, setOpen] = useState(false), school = d.schools[0], at = PHASES.indexOf(school.phase);
  return <section className="sect yr-school-year"><header><h2>School year</h2><span className="n small">{school.planned ? `${school.done} of ${school.total} done` : "Not planned"}</span><span className="acts"><Years year={d.year} set={setY} /></span></header>
    <ol className="yr-phases">{PHASES.map((p, i) => <li key={p} className={`p-${p.toLowerCase()}${i === at ? " now" : i < at ? " past" : ""}`} aria-current={i === at ? "step" : undefined}><b>{p}</b><span>{PHASE_WHEN[p]}</span></li>)}</ol>
    {d.lanes.length ? <><Key /><YearMap d={d} one pick={b.pick} /></> : <p className="soft small">No plan for {d.label} yet.</p>}
    {!!d.first30.length && <><h3>First 30 days after go-live</h3><ul className="yr-first">{d.first30.map((x: Any) => <li key={x.id} className={x.stage === "done" ? "done" : x.planned_on < d.now ? "late" : ""}><span className="grow">{x.title}</span><small>{x.stage === "done" ? "Done" : `by ${day(x.planned_on)}`}</small></li>)}</ul></>}
    {school.planned && <button className="btn s" onClick={() => setOpen(true)}>{d.signoff.signed_on ? `Signed off ${day(d.signoff.signed_on, true)}` : `Year-end sign-off, ${d.signoff.points.filter((p: Any) => p.checked).length} of 8`}</button>}
    {open && <Signoff d={d} id={id} close={() => setOpen(false)} />}{b.sheet}</section>;
}
function Signoff({ d, id, close }: { d: Any; id: string; close: () => void }) {
  const S = d.signoff, boot = useBoot(), locked = !d.can.sign || (!!S.signed_on && !boot.me.ceo);
  const [v, set] = useState<Any>({ checks: Object.fromEntries(S.points.map((p: Any) => [p.key, p.checked])), owner_name: S.owner_name, principal_name: S.principal_name, skilido_name: S.skilido_name, signed_on: S.signed_on ? String(S.signed_on).slice(0, 10) : "" }), [files, setFiles] = useState<string[]>([]), [e, err] = useState(""), [busy, setBusy] = useState(false);
  const save = async () => { err(""); setBusy(true); try { await api("/year/signoff", { school_id: id, year: d.year, ...v, ...(files.length ? { files } : {}) }); refresh(); toast("Saved"); close(); } catch (z: any) { err(z.message); } finally { setBusy(false); } };
  const name = (k: string, label: string) => <label className="field"><span className="small soft">{label}</span><input className="in" value={v[k]} disabled={locked} onChange={(z) => set({ ...v, [k]: z.target.value })} /></label>;
  return <Modal big title={`Year-end sign-off, ${d.label}`} close={close}><div className="db pr">
    <ul className="yr-checks">{S.points.map((p: Any) => <li key={p.key}><label><input type="checkbox" checked={!!v.checks[p.key]} disabled={locked} onChange={(z) => set({ ...v, checks: { ...v.checks, [p.key]: z.target.checked } })} /><span>{p.label}<small>{p.total ? `The plan shows ${p.done} of ${p.total} done` : "Nothing in this school's plan records this"}</small></span></label></li>)}</ul>
    <div className="pr-grid">{name("owner_name", "School owner or chairperson")}{name("principal_name", "Principal")}{name("skilido_name", "For Skilido")}<label className="field"><span className="small soft">Signed on</span><input className="in" type="date" max={iso()} value={v.signed_on} disabled={locked} onChange={(z) => set({ ...v, signed_on: z.target.value })} /></label></div>
    {!!S.files.length && <Files list={S.files} />}{!locked && <FileField set={setFiles} label="Add the signed copy" />}
    {!locked && <p className="small soft">Leave the date empty to save progress. The date records the year as signed.</p>}</div>
    <div className="df">{e && <span className="err grow" role="alert">{e}</span>}<button className="btn q x-cancel" onClick={close}>{locked ? "Close" : "Cancel"}</button>{!locked && <button className="btn p" disabled={busy} onClick={save}>{v.signed_on ? "Sign off the year" : "Save progress"}</button>}</div></Modal>;
}
