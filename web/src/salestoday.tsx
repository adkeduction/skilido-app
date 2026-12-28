// What a salesperson sees first: the four numbers of the day, who to call, and how each of their schools stands.
import { ChevronRight, Phone, Plus } from "lucide-react";
import { big, day, gap, s, useBoot, useGet, type Any } from "./lib.tsx";
import { Load, useGo } from "./ui.tsx";
import "./salestoday.css";

/** The four things followed at a school once it has signed. `tone` colours the cell; the words carry the meaning. */
function checks(r: Any) {
  const soon = r.renewal_on ? gap(r.renewal_on) : null, live = r.stage === "live" || r.stage === "at_risk";
  return [
    { l: "Onboarding", ...(r.step ? { t: "warn", v: `${s(r.step.days, "day")} late` } : r.stage === "onboarding" ? { t: "ok", v: "On time" } : live ? { t: "ok", v: "Done" } : { t: "", v: "Not started" }) },
    { l: "Issues", ...(r.critical ? { t: "bad", v: "Critical" } : r.issues ? { t: "warn", v: `${r.issues} open` } : { t: "ok", v: "None" }) },
    { l: "Fees", ...(r.unpaid != null ? { t: r.unpaid > 30 ? "bad" : "warn", v: `${s(r.unpaid, "day")} late` } : live || r.stage === "onboarding" ? { t: "ok", v: "Up to date" } : { t: "", v: "Not billed" }) },
    { l: "Renewal", ...(soon == null ? { t: "", v: "Not set" } : soon < 0 ? { t: "bad", v: "Overdue" } : { t: soon <= 30 ? "warn" : "ok", v: day(r.renewal_on) }) },
  ];
}

export default function SalesToday() {
  const b = useBoot(), go = useGo(), desk = useGet<Any>("/sales/desk"), list = useGet<Any>(`/schools?owner=${b.me.id}&sort=attention`);
  return <Load q={desk} n={4}>{(d) => {
    const call = [...d.late, ...d.soon].slice(0, 6), schools: Any[] = list.data?.rows || [], signed = schools.filter((r) => r.stage !== "prospect" && r.stage !== "ended"), need = schools.filter((r) => r.level > 0).length;
    const nums = [
      { l: "To follow up now", v: d.late.length, sub: d.late.length ? "Start at the top of the list" : "Nothing overdue", to: "/w/SALES", hot: d.late.length > 0 },
      { l: "Visits waiting for proof", v: d.unproven.length, sub: d.unproven.length ? "They count once proof is added" : "All counted", to: "/w/SALES", hot: d.unproven.length > 0 },
      { l: "Schools needing you", v: need, sub: `of ${s(list.data?.total || 0, "school")}`, to: "/schools?sort=attention", hot: need > 0 },
      { l: "Signed this month", v: big(d.won.v), sub: s(d.won.n, "school"), to: "/w/SALES/deal", hot: false },
    ];
    return <div className="st">
      <section className="st-board" aria-label="Your day">
        <div className="st-lead"><h2>Hello, {b.me.name.split(" ")[0]}</h2><button type="button" className="st-go" onClick={() => go("/w/SALES")}><Plus aria-hidden />Log a school visit</button></div>
        <div className="st-nums">{nums.map((n) => <button type="button" key={n.l} className={n.hot ? "hot" : ""} onClick={() => go(n.to)}><b className="num">{n.v}</b><span>{n.l}</span><em>{n.sub}</em></button>)}</div>
      </section>
      <div className="st-cols">
        <section className="st-calls" aria-labelledby="st-call"><header><h2 id="st-call">Call these first</h2><button type="button" className="btn q s" onClick={() => go("/w/SALES/deal")}>All deals<ChevronRight /></button></header>
          <div className="list">{call.map((x: Any) => <div className="st-call" key={x.id}>
            <button type="button" className="grow" onClick={() => go("?r=deal:" + x.id)}><b className="trunc">{x.school}</b><span className="trunc">{x.next_step || x.title}</span><em className={gap(x.next_on) < 0 ? "bad" : ""}>{gap(x.next_on) < 0 ? `${s(-gap(x.next_on), "day")} late` : gap(x.next_on) === 0 ? "Today" : day(x.next_on)}</em></button>
            {x.phone && <a className="st-phone" href={`tel:${String(x.phone).replace(/[^+\d]/g, "")}`} aria-label={`Call ${x.contact_name || x.school}`}><Phone aria-hidden /></a>}</div>)}
            {!call.length && <p className="st-none">Nobody is waiting for a call. Plan the next step on your open deals.</p>}</div></section>
        <section className="st-schools" aria-labelledby="st-schools"><header><h2 id="st-schools">Your schools</h2><button type="button" className="btn q s" onClick={() => go("/schools")}>All schools<ChevronRight /></button></header>
          <div className="list">{signed.slice(0, 6).map((r: Any) => <button type="button" className="st-school" key={r.id} onClick={() => go("?r=school:" + r.id)}>
            <span className="st-name"><b className="trunc">{r.name}</b><span>{r.city}</span></span>
            <span className="st-checks">{checks(r).map((c) => <span key={c.l} className={c.t}><i>{c.l}</i>{c.v}</span>)}</span></button>)}
            {!signed.length && <p className="st-none">{list.isLoading ? "Loading your schools…" : "Your signed schools will appear here."}</p>}</div></section>
      </div>
    </div>;
  }}</Load>;
}
