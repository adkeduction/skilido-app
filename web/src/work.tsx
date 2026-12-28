// One month of school work at a time: what is due, how many schools are done, and which schools they are.
import { Fragment, useState, type ReactNode } from "react"; import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from "lucide-react";
import { DeliveryList } from "./delivery.tsx";
import { s, useGet, type Any } from "./lib.tsx"; import { Due, Empty, Load, Sect, useParam } from "./ui.tsx";
import "./operations.css";

type Step = "delivery" | "reviews";
const at = (m: string) => new Date(m + "-01T00:00:00Z");
const monthName = (m: string, year = false) => at(m).toLocaleDateString("en-GB", { month: "long", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });
const shift = (m: string, by: number) => { const d = at(m); d.setUTCMonth(d.getUTCMonth() + by); return d.toISOString().slice(0, 7); };
const query = (o: Record<string, string | undefined>) => new URLSearchParams(Object.entries(o).filter((x): x is [string, string] => !!x[1])).toString();

/** The month's work, one row for each piece across schools. With `dept`, only that department's share. */
export function WorkByMonth({ step, dept: only, extra }: { step?: Step; dept?: string; extra?: (d: Any) => ReactNode }) {
  const [raw, setMonth] = useParam("month"), [school, setSchool] = useParam("school"), [pick, setDept] = useParam("dept");
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(raw) ? raw : "", dept = only || pick, q = useGet<Any>(`/ops/work?${query({ month, step, dept, school })}`);
  return <Load q={q} n={6}>{(d) => { const shown = month || d.month; return <>
    <div className="row wrap tools ops-bar">
      <div className="row ops-months"><button type="button" className="btn i" aria-label="Previous month" onClick={() => setMonth(shift(shown, -1))}><ChevronLeft /></button><h2 className="ops-month" aria-live="polite">{monthName(shown, true)}</h2><button type="button" className="btn i" aria-label="Next month" onClick={() => setMonth(shift(shown, 1))}><ChevronRight /></button>
        {shown !== d.now && <button type="button" className="btn" onClick={() => setMonth("")}>This month</button>}</div>
      <span className="grow" />
      <div className="row ops-picks"><select className="in" aria-label="School" value={school} onChange={(z) => setSchool(z.target.value)}><option value="">All schools</option>{d.schools.map((x: Any) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        {!only && <select className="in" aria-label="Department" value={pick} onChange={(z) => setDept(z.target.value)}><option value="">All departments</option>{d.depts.map((x: Any) => <option key={x.code} value={x.code}>{x.name}</option>)}</select>}</div>
      {extra?.(d)}
    </div>
    <Months key={`${d.month} ${school} ${dept}`} d={d} step={step} school={school} dept={dept} filtered={!!(school || pick)} />
  </>; }}</Load>;
}

function Months({ d, step, school, dept, filtered }: { d: Any; step?: Step; school: string; dept: string; filtered: boolean }) {
  const [open, set] = useState("");
  const rows = (list: Any[], late: boolean) => list.map((g) => {
    const key = (late ? "late " : "due ") + g.work, on = open === key, done = g.done >= g.total, I = on ? ChevronUp : ChevronDown;
    const state = school ? (done ? <span className="soft">Done</span> : <Due d={g.due} />) : late ? <span className="bad">{s(g.late, "school")} late</span> : <span className={done ? "soft" : ""}>{g.done} of {g.total} done</span>;
    return <Fragment key={g.work}>
      <button type="button" className="item go ops-work" aria-expanded={on} onClick={() => set(on ? "" : key)}>
        <span className="grow"><span className={"ttl" + (done && !late ? " soft" : "")}>{g.title}</span><span className="sub"><span className="ops-state-in">{state}</span><span className="ops-of">{g.service}, {g.dept_name}</span></span></span>
        <span className="small ops-state">{state}</span><I className="chev" aria-hidden /></button>
      {on && <div className="ops-under"><Schools q={query({ work: g.work, ...(late ? { late: "1" } : { month: d.month }), school, dept, step })} /></div>}
    </Fragment>;
  });
  return <>
    {!!d.late.length && <Sect title="Late" n={d.late.length}><div className="list">{rows(d.late, true)}</div></Sect>}
    <Sect title={monthName(d.month)} n={d.rows.length || undefined}><div className="list">{d.rows.length ? rows(d.rows, false) : <Empty>Nothing is due in {monthName(d.month)}{filtered ? " for this choice" : ""}.</Empty>}</div></Sect>
  </>;
}

/** The schools behind one row, each opening in place. */
function Schools({ q }: { q: string }) {
  const r = useGet<Any>(`/delivery?${q}`);
  return <Load q={r} n={3}>{(d) => <><DeliveryList rows={d.rows} grouped tick />{d.more && <p className="small soft">Showing the first 200. Choose a school to narrow it down.</p>}</>}</Load>;
}

/** The share of the year that belongs to one department, on that department's own page. */
export const SchoolWork = ({ dept }: { dept: string }) => <><p className="soft small ops-lead">Your department's part of each school's year.</p><WorkByMonth dept={dept} /></>;
