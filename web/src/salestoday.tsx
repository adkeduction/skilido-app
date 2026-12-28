// What a salesperson sees first: every call, visit and meeting they owe, in the order it falls due.
import { useState, type ReactNode } from "react";
import { BellRing, CalendarPlus, MapPin, MessageCircle, MonitorPlay, Phone, Plus, Send, Users } from "lucide-react";
import { day, gap, iso, s, useBoot, useGet, type Any } from "./lib.tsx";
import { Load, Seg, useGo } from "./ui.tsx";
import { NewRecord } from "./kind.tsx";
import { PushButton } from "./push.tsx";
import { LogForm, ProofButton } from "./visit.tsx";
import "./salestoday.css";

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

export default function SalesToday() {
  const b = useBoot(), go = useGo(), desk = useGet<Any>("/sales/desk"), [only, setOnly] = useState(""), [log, setLog] = useState<Any | null>(null), [planning, setPlanning] = useState(false);
  return <Load q={desk} n={4}>{(d) => {
    const all = agenda(d), today = iso();
    const late = all.filter((x) => x.on < today), now = all.filter((x) => x.on === today);
    const due = all.filter((x) => x.on <= today), later = all.length - due.length, shown = due.filter((x) => !only || KINDS[x.kind].group === only), count = (g: string) => due.filter((x) => KINDS[x.kind].group === g).length;
    const groups: [string, Any[], boolean?][] = [["Today", shown.filter((x) => x.on === today)], ["Pending, overdue", shown.filter((x) => x.on < today), true]];
    const nums: [ReactNode, string, boolean][] = [[now.length, "Due today", false], [late.length, "Pending, overdue", late.length > 0], [d.unproven.length, "Waiting for proof", d.unproven.length > 0]];
    const Item = (x: Any) => {
      const K = KINDS[x.kind], behind = x.on < today;
      return <li className={"st-item" + (behind ? " behind" : "")} key={x.key}>
        <span className="st-when"><b className="num">{clock(x.time) || (behind ? s(-gap(x.on), "day") + " late" : x.on === today ? "Any time" : day(x.on))}</b>{x.time && x.on !== today && <span>{behind ? s(-gap(x.on), "day") + " late" : day(x.on)}</span>}</span>
        <span className={"st-verb " + x.kind}><K.I aria-hidden />{K.verb}</span>
        <button type="button" className="st-who" onClick={() => go(x.open)}><b className="trunc">{x.school}</b><span className="trunc">{[x.what, x.who].filter(Boolean).join(", ")}</span></button>
        <span className="st-do">
          {x.kind === "call" && x.phone && <a className="btn s st-reach" href={`tel:${digits(x.phone)}`} aria-label={`Call ${x.who || x.school}`}><Phone aria-hidden />{x.phone}</a>}
          {(x.kind === "whatsapp" || x.kind === "send") && x.phone && <a className="btn s st-reach wa" href={whatsapp(x.phone)} target="_blank" rel="noreferrer" aria-label={`Open WhatsApp for ${x.who || x.school}`}><MessageCircle aria-hidden />WhatsApp</a>}
          <button type="button" className="btn s" onClick={() => setLog(x.visit ? { visit: x.visit } : { deal: x.deal })}>Done, log it</button>
        </span>
      </li>;
    };
    return <div className="st">
      <section className="st-board" aria-label="Your day">
        <div className="st-lead"><h2>Hello, {b.me.name.split(" ")[0]}</h2>
          <span className="st-acts"><button type="button" className="st-plan" onClick={() => setPlanning(true)}><CalendarPlus aria-hidden />Plan a visit</button><button type="button" className="st-go" onClick={() => setLog({})}><Plus aria-hidden />Log a school visit</button></span></div>
        <dl className="st-nums">{nums.map(([v, l, hot]) => <div key={l} className={hot ? "hot" : ""}><dt>{l}</dt><dd className="num">{v}</dd></div>)}</dl>
      </section>
      <div className="st-remind"><BellRing aria-hidden /><p><b>Reminders for your follow-ups</b><span>HQ reminds you 15 minutes before the time you set.</span></p><PushButton /></div>
      <section aria-labelledby="st-agenda">
        <header className="st-head"><h2 id="st-agenda">What you have to do</h2>
          <Seg label="Show" v={only} set={setOnly} o={[["", `All ${due.length}`], ...GROUPS.filter(([g]) => count(g)).map(([g, l]) => [g, `${l} ${count(g)}`] as [string, string])]} /></header>
        {groups.map(([title, rows, bad]) => !!rows.length && <div className="st-group" key={title}><h3 className={bad ? "bad" : ""}>{title}<span>{rows.length}</span></h3><ul>{rows.map(Item)}</ul></div>)}
        {!shown.length && <p className="st-none">{only ? "Nothing of this sort is due." : "Nothing is due today. Log a visit or plan the next step on a deal."}</p>}
        {later > 0 && <button type="button" className="st-idle" onClick={() => go("/w/SALES/plan")}>{s(later, "follow-up is", "follow-ups are")} booked for later days. Open the work plan</button>}
        {!!d.none.length && <button type="button" className="st-idle" onClick={() => go("/w/SALES/deal")}>{s(d.none.length, "open deal has", "open deals have")} no next step yet. Set one</button>}
      </section>
      {!!d.unproven.length && <section className="st-proof" aria-labelledby="st-proof"><header className="st-head"><h2 id="st-proof">Add proof so these count</h2>{d.unproven.length > 3 && <button type="button" className="btn q s" onClick={() => go("/w/SALES")}>See all {d.unproven.length}</button>}</header>
        <ul>{d.unproven.slice(0, 3).map((v: Any) => <li key={v.id}><button type="button" onClick={() => go("?r=visit:" + v.id)}><b className="trunc">{v.school}</b><span className="trunc">{[v.type, v.met, day(v.on_date)].filter(Boolean).join(", ")}</span></button><ProofButton id={v.id} /></li>)}</ul></section>}
      {!!d.recent.length && <section aria-labelledby="st-recent"><header className="st-head"><h2 id="st-recent">Lately</h2></header><ul className="st-recent">{d.recent.slice(0, 4).map((v: Any) => <li key={v.id}><button type="button" onClick={() => go("?r=visit:" + v.id)}><b className="trunc">{v.school}</b><span className="trunc">{[v.type, day(v.on_date), v.outcome].filter(Boolean).join(", ")}</span></button><em className={v.counted ? "" : "no"}>{v.counted ? "Counted" : "No proof"}</em></li>)}</ul></section>}
      {log && <LogForm deal={log.deal} visit={log.visit} close={() => setLog(null)} />}
      {planning && <NewRecord kind="visit" init={{ owner_id: b.me.id }} close={() => setPlanning(false)} />}
    </div>;
  }}</Load>;
}
