// What a salesperson sees first: every call, visit and meeting they owe, in the order it falls due.
import { useState } from "react";
import { BadgeCheck, Banknote, CalendarPlus, Check, CircleHelp, MapPin, MessageCircle, MonitorPlay, Phone, Plus, Send, Users } from "lucide-react";
import { day, gap, inr, iso, s, useBoot, useGet, type Any } from "./lib.tsx";
import { Load, useGo } from "./ui.tsx";
import { NewRecord } from "./kind.tsx";
import { PushButton } from "./push.tsx";
import { LogForm, ProofButton } from "./visit.tsx";
import "./salesapp.css";

/** What the person has to do. Each says it in one word, and only the ones done by phone offer a phone. */
const KINDS: Record<string, { verb: string; group: string; I: typeof Phone }> = {
  call: { verb: "Call", group: "calls", I: Phone }, whatsapp: { verb: "WhatsApp", group: "messages", I: MessageCircle }, send: { verb: "Send", group: "messages", I: Send },
  meeting: { verb: "Meet", group: "meetings", I: Users }, visit: { verb: "Visit", group: "meetings", I: MapPin }, demo: { verb: "Demo", group: "meetings", I: MonitorPlay },
};
const GROUPS: [string, string][] = [["calls", "Calls"], ["meetings", "Meetings"], ["messages", "Messages"]];
/** A follow-up carries its next step in words; this says what those words ask for. */
const sort = (t: string) => /whats ?app|message/i.test(t) ? "whatsapp" : /^(send|share)/i.test(t) ? "send" : /demo/i.test(t) ? "demo" : /visit/i.test(t) ? "visit" : /meet/i.test(t) ? "meeting" : "call";
const BY_VISIT: Record<string, string> = { Demo: "demo", Meeting: "meeting", Visit: "visit", Call: "call", WhatsApp: "whatsapp", Message: "whatsapp", Referral: "call" };
const clock = (t?: string) => t ? new Date(`2000-01-01T${t.slice(0, 5)}:00`).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "";
const digits = (p: string) => String(p).replace(/[^+\d]/g, "");
/** wa.me wants the country code; a ten-digit number here is an Indian one. */
const whatsapp = (p: string) => { const n = digits(p).replace("+", ""); return `https://wa.me/${n.length === 10 ? "91" + n : n}`; };

function agenda(d: Any): Any[] {
  const visits = d.planned.map((v: Any) => ({ key: "v" + v.id, kind: BY_VISIT[v.type] || "visit", on: v.on_date, time: v.follow_up_time, school: v.school, what: v.purpose, who: v.contact_name, phone: v.phone, open: "?r=visit:" + v.id, visit: v, deal_id: v.deal_id }));
  const booked = new Set(visits.map((v: Any) => `${v.deal_id}:${v.on}`));
  const deals = [...d.late, ...d.soon].filter((x: Any) => !booked.has(`${x.id}:${x.next_on}`)).map((x: Any) => ({ key: "d" + x.id, kind: sort(x.next_step || ""), on: x.next_on, time: x.next_time, school: x.school, what: x.next_step || x.title, who: x.contact_name, phone: x.phone, open: "?r=deal:" + x.id, deal: x }));
  return [...visits, ...deals].sort((a, b) => a.on.localeCompare(b.on) || (a.time || "99").localeCompare(b.time || "99"));
}

/** The number to reach someone on, as the one round button that suits the job. */
const Reach = ({ kind, phone, name }: { kind?: string; phone?: string; name: string }) => !phone ? null : kind === "whatsapp" || kind === "send" ? <a className="btn i" href={whatsapp(phone)} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${name}`} title="WhatsApp"><MessageCircle aria-hidden /></a> : <a className="btn i" href={`tel:${digits(phone)}`} aria-label={`Call ${name}`} title="Call"><Phone aria-hidden /></a>;
const lateBy = (on: string) => s(-gap(on), "day") + " late";

/** The day in one look: how much is late, due and coming; the next thing to do; then the list. */
export default function SalesToday() {
  const b = useBoot(), go = useGo(), desk = useGet<Any>("/sales/desk"), money = useGet<Any>("/incentives"), [pick, setPick] = useState(""), [only, setOnly] = useState(""), [log, setLog] = useState<Any | null>(null), [planning, setPlanning] = useState(false);
  return <Load q={desk} n={4}>{(d) => {
    const all = agenda(d), today = iso(), sets: Any = { late: all.filter((x) => x.on < today), now: all.filter((x) => x.on === today), soon: all.filter((x) => x.on > today) };
    const show = pick || (sets.late.length ? "late" : sets.now.length ? "now" : "soon"), rows: Any[] = sets[show].filter((x: Any) => !only || KINDS[x.kind].group === only), next = show === "soon" ? null : rows[0], rest = next ? rows.slice(1) : rows, groups = GROUPS.filter(([g]) => sets[show].some((x: Any) => KINDS[x.kind].group === g));
    const when = (x: Any) => [x.on < today ? lateBy(x.on) : x.on === today ? "" : day(x.on), clock(x.time)].filter(Boolean).join(", ") || "Any time today", done = (x: Any) => setLog(x.visit ? { visit: x.visit } : { deal: x.deal });
    const owed = ((money.data?.rows || []) as Any[]).filter((r) => r.overdue > 0 && r.person_id === b.me.id).sort((x, y) => y.overdue - x.overdue), more = owed.length + d.unproven.length + d.none.length;
    const N = next && KINDS[next.kind];
    return <div className="td">
      <div className="td-tiles" role="group" aria-label="What to show">{([["late", "Overdue"], ["now", "Today"], ["soon", "Next 7 days"]] as const).map(([k, l]) => <button type="button" key={k} className={k === "late" && sets.late.length ? "late" : ""} aria-pressed={show === k} onClick={() => { setPick(k); setOnly(""); }}><b className="num">{sets[k].length}</b><span>{l}</span></button>)}</div>
      {next && N && <section className={"td-next" + (next.on < today ? " late" : "")} aria-label="Do this first"><header><N.I aria-hidden />{N.verb} first<b>{when(next)}</b></header>
        <button type="button" className="td-open" onClick={() => go(next.open)}><strong>{next.school}</strong><span>{[next.what, next.who].filter(Boolean).join(", ")}</span></button>
        <div>{next.phone && <a href={next.kind === "whatsapp" || next.kind === "send" ? whatsapp(next.phone) : `tel:${digits(next.phone)}`} {...(next.kind === "whatsapp" || next.kind === "send" ? { target: "_blank", rel: "noreferrer" } : {})}>{next.kind === "whatsapp" || next.kind === "send" ? <><MessageCircle aria-hidden />WhatsApp</> : <><Phone aria-hidden />Call</>}</a>}<button type="button" className="go1" onClick={() => done(next)}><Check aria-hidden />Log it</button></div></section>}
      <div className="td-acts"><button type="button" className="btn p" onClick={() => setLog({})}><Plus aria-hidden />Log a visit</button><button type="button" className="btn" onClick={() => setPlanning(true)}><CalendarPlus aria-hidden />Plan a visit</button></div>
      {(!!rest.length || !rows.length || groups.length > 1) && <section aria-labelledby="td-list"><header className="td-head"><h2 id="td-list">{{ late: "Overdue follow-ups", now: "For today", soon: "Coming up" }[show as string]}</h2>{groups.length > 1 && <select className="in" aria-label="Kind of follow-up" value={only} onChange={(e) => setOnly(e.target.value)}><option value="">All kinds</option>{groups.map(([g, l]) => <option key={g} value={g}>{l}</option>)}</select>}</header>
        {rest.length ? <ul className="td-list">{rest.map((x: Any) => { const K = KINDS[x.kind]; return <li className={"td-row" + (x.on < today ? " late" : "")} key={x.key}><i title={K.verb}><K.I aria-label={K.verb} /></i><button type="button" className="w" onClick={() => go(x.open)}><b>{x.school}</b><span><em>{when(x)}</em>{x.what ? `, ${x.what}` : ""}</span></button><span className="do2"><Reach kind={x.kind} phone={x.phone} name={x.who || x.school} /><button type="button" className="btn i" aria-label={`Log it for ${x.school}`} title="Log it" onClick={() => done(x)}><Check aria-hidden /></button></span></li>; })}</ul>
          : <p className="td-none">{next ? "Nothing else here." : show === "late" ? "Nothing is overdue." : show === "now" ? "Nothing is due today." : "Nothing is booked for the next 7 days. Plan a visit."}</p>}</section>}
      {!!more && <section aria-labelledby="td-more"><header className="td-head"><h2 id="td-more">Needs action</h2></header><ul className="td-list">
        {owed.slice(0, 3).map((r) => <li className="td-row late" key={r.deal_id}><i><Banknote aria-hidden /></i><button type="button" className="w" onClick={() => go("?r=school:" + r.school_id)}><b>{r.school}</b><span><em>{inr(r.overdue)} payment overdue</em></span></button><span className="do2"><Reach phone={r.phone} name={r.contact || r.school} /></span></li>)}
        {owed.length > 3 && <li><button type="button" className="btn q s" onClick={() => go("/w/SALES/incentive?view=collect")}>All {owed.length} overdue payments</button></li>}
        {d.unproven.slice(0, 3).map((v: Any) => <li className="td-row pay" key={v.id}><i><BadgeCheck aria-hidden /></i><button type="button" className="w" onClick={() => go("?r=visit:" + v.id)}><b>{v.school}</b><span>Add proof so this {String(v.type || "visit").toLowerCase()} counts, {day(v.on_date)}</span></button><ProofButton id={v.id} /></li>)}
        {d.unproven.length > 3 && <li><button type="button" className="btn q s" onClick={() => go("/w/SALES/visit?show=done")}>All {d.unproven.length} without proof</button></li>}
        {d.none.slice(0, 3).map((x: Any) => <li className="td-row" key={x.id}><i><CircleHelp aria-hidden /></i><button type="button" className="w" onClick={() => go("?r=deal:" + x.id)}><b>{x.school}</b><span>No next step yet</span></button><button type="button" className="btn s" onClick={() => setLog({ deal: x })}>Set one</button></li>)}
        {d.none.length > 3 && <li><button type="button" className="btn q s" onClick={() => go("/w/SALES/deal")}>All {d.none.length} with no next step</button></li>}
      </ul></section>}
      {!!d.recent.length && <details className="ks-more"><summary>What you logged lately</summary><ul className="td-past">{d.recent.slice(0, 6).map((v: Any) => <li key={v.id}><button type="button" onClick={() => go("?r=visit:" + v.id)}><b>{v.school}</b><span>{[v.type, day(v.on_date), v.outcome].filter(Boolean).join(", ")}</span></button><em className={v.counted ? "" : "no"}>{v.counted ? "Counted" : "No proof"}</em></li>)}</ul></details>}
      <div className="td-push"><p>Reminders, 15 minutes before</p><PushButton /></div>
      {log && <LogForm deal={log.deal} visit={log.visit} close={() => setLog(null)} />}
      {planning && <NewRecord kind="visit" init={{ owner_id: b.me.id }} close={() => setPlanning(false)} />}
    </div>;
  }}</Load>;
}
