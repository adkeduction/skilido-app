// Commissions, one record seen from two sides. Sales: what each school has paid, what that has earned and when it arrives.
// Finance: who to approve, what to pay on the 10th, and the history. Every figure comes from the server.
import { useState } from "react";
import { Banknote, BellRing, MessageCircle, Phone } from "lucide-react";
import { big, day, inr, iso, month, useDo, useGet, type Any } from "./lib.tsx";
import { Do, Empty, FormModal, Head, Load, Modal, Field, Pill, Sect, Seg, toPaise, useGo, useParam } from "./ui.tsx";
import { FileField, Files } from "./files.tsx";
import "./incentives.css"; import "./salesapp.css";

const sum = (l: Any[], k: string) => l.reduce((a, r) => a + Number(r[k] || 0), 0);
const STATE: Any = { onboarding: ["", "Onboarding"], verify: ["warn", "With Finance"], approved: ["ok", "Approved"], refused: ["", "No commission"] };
const PART: Any = { advance: "Advance", balance: "Balance" };
/** The next payout day, with everyone paid on it added up. */
const next10 = (due: Any[]): Any | undefined => { const on = due.filter((d) => d.total > 0).map((d) => d.due_on).sort()[0]; return on && { due_on: on, total: sum(due.filter((d) => d.total > 0 && d.due_on === on), "total") }; };
const dial = (p: string) => p.replace(/[^\d+]/g, ""), wa = (p: string) => { const d = p.replace(/\D/g, ""); return `https://wa.me/${d.length === 10 ? "91" + d : d}`; };

export default function Incentives({ side }: { side: "sales" | "finance" }) {
  const q = useGet<any>("/incentives");
  return <Load q={q} n={5}>{(d) => (side === "finance" && d.can.manage ? <Finance d={d} /> : <Sales d={d} />)}</Load>;
}

const Fig = ({ label, v, note, lead }: { label: string; v: string; note?: string; lead?: boolean }) => <div className={"fig" + (lead ? " in-lead" : "")}><span className="small soft">{label}</span><b className="num">{v}</b>{note && <span className="tiny soft">{note}</span>}</div>;

/** One amount, split by where it has got to: paid to you, earned and coming, still to be earned. */
const Split = ({ r }: { r: { paid: number; earned: number; eligible: number } }) => { const paid = Math.max(0, r.paid), soon = Math.max(0, r.earned - r.paid), later = Math.max(0, r.eligible - r.earned); return <div className="iv-bar" role="img" aria-label={`Paid ${inr(paid)}, upcoming ${inr(soon)}, still to earn ${inr(later)}`}>{([["paid", paid], ["soon", soon], ["later", later]] as const).filter(([, v]) => v > 0).map(([c, v]) => <i key={c} className={c} style={{ flex: v }} />)}</div>; };
const PAID = "#2f9d68", SOON = "var(--sun)", EARN = "var(--accent)", ELIG = "#b9c2dd";
/** What the school has paid, and what that has earned so far. */
function Climb({ r }: { r: Any }) {
  const done = r.value ? Math.min(100, (r.base / r.value) * 100) : 0, ok = r.state === "approved";
  return <div className="in-climb">
    {ok ? <><Split r={r as any} /><dl className="iv-key">{([["Eligible", r.eligible, ELIG], ["Earned", r.earned, EARN], ["Paid", r.paid, PAID], ["Upcoming", r.earned - r.paid, SOON]] as const).map(([l, v, k]) => <div key={l} style={{ "--k": k } as Any}><dt>{l}</dt><dd>{inr(v)}</dd></div>)}</dl></>
      : r.state !== "refused" && <p className="small soft">Could earn <b className="num">{inr(r.possible)}</b> once {r.state === "verify" ? "Finance approves it" : "the school is onboarded and Finance approves it"}.</p>}
    <div className="in-paidby"><div className="in-bar" role="img" aria-label={`${inr(r.base)} of ${inr(r.value)} paid, before GST`}><i style={{ width: `${done}%` }} /></div><p className="small"><span>School has paid {inr(r.received)}</span>{r.overdue > 0 ? <b className="bad">{inr(r.overdue)} overdue</b> : r.outstanding > 0 ? <span>{inr(r.outstanding)} to come</span> : <b className="ok">Paid in full</b>}</p></div>
  </div>;
}

/** Invoices with their dates, then each payment and what it earned. */
function History({ r, split }: { r: Any; split?: (i: Any) => void }) {
  return <details className="in-more"><summary>Contract, payments and dates</summary><p className="small soft">Contract {inr(r.value)} before GST.</p>
    {r.invoices.length ? <ul>{r.invoices.map((i: Any) => <li key={i.id}><span className="grow">{PART[i.part] || "Invoice"} {i.number || "not issued yet"}<small>{i.due_on ? `Due ${day(i.due_on)}` : "No due date"}</small></span><span className="num">{i.left ? `${inr(i.left)} owed of ${inr(i.total)}` : `${inr(i.total)} paid`}</span>{split && i.part === "balance" && i.stage === "draft" && <button className="btn s" onClick={() => split(i)}>Split in two</button>}</li>)}</ul> : <p className="small soft">No invoice has been raised for this sale.</p>}
    {!!r.receipts.length && <ul>{r.receipts.map((x: Any) => { const l = r.lines.find((l: Any) => l.receipt_id === x.id); return <li key={x.id}><span className="grow">{day(x.on_date)}, {inr(x.got)} received<small>{x.number}, ref {x.reference}{x.tds ? `, includes ${inr(x.tds)} TDS` : ""}</small></span><span className="num">{l ? <>{inr(l.amount)}<small>{l.paid_on ? `Paid ${day(l.paid_on)}` : `Due ${day(l.due_on)}`}</small></> : <small>Waiting for approval</small>}</span></li>; })}</ul>}
    {r.lines.filter((l: Any) => !l.receipt_id).map((l: Any) => <p className="small soft" key={l.id}>Correction of {inr(l.amount)} on {day(l.earned_on)}: {l.note}</p>)}
  </details>;
}

function School({ r, who, children, split }: { r: Any; who?: boolean; children?: React.ReactNode; split?: (i: Any) => void }) {
  return <article className="in-school">
    <header><div className="grow"><h3>{r.school}</h3><p className="small soft">{[who ? r.person : r.city, r.won_on && `won ${day(r.won_on)}`].filter(Boolean).join(", ")}</p></div><Pill t={STATE[r.state][0]}>{STATE[r.state][1]}</Pill></header>
    <Climb r={r} />
    {r.state === "refused" && r.note && <p className="small soft">{r.note}</p>}
    {children}
    <History r={r} split={split} />
  </article>;
}

/** The 10th of the month after: when a payment made on this day reaches the salesperson. */
const tenth = (on: string) => new Date(Date.UTC(+on.slice(0, 4), +on.slice(5, 7), 10)).toISOString().slice(0, 10);
/** Every instalment of the contract in order: what the school pays and when, and the commission each one brings. */
function Schedule({ r }: { r: Any }) {
  const t = iso(), ok = r.state === "approved", inv: Any[] = r.invoices;
  if (!inv.length) return <p className="soft small">No invoice has been raised for this sale yet.</p>;
  return <ol className="cm-plan">{inv.map((i) => {
    const got: Any[] = r.receipts.filter((x: Any) => x.invoice_id === i.id), lines: Any[] = r.lines.filter((l: Any) => got.some((x) => x.id === l.receipt_id)), made = sum(lines, "amount"), left = i.total ? Math.round(((i.left * i.subtotal) / i.total) * r.rate / 100) : 0, late = i.left > 0 && i.due_on && i.due_on < t && i.stage !== "draft", done = i.left <= 0, last = got.map((x) => x.on_date).sort().pop(), sent = lines.length > 0 && lines.every((l) => l.paid_on), pay = lines.map((l) => l.paid_on || l.due_on).sort().pop();
    return <li key={i.id} className={done ? "done" : late ? "late" : ""}><div><b>{PART[i.part] || "Payment"}</b><b className="num">{inr(i.total)}</b></div>
      <p>{done ? `Paid${last ? ` on ${day(last)}` : ""}` : `${late ? "Overdue since" : i.due_on ? "Due" : "No due date"}${i.due_on ? ` ${day(i.due_on)}` : ""}${i.left < i.total ? `, ${inr(i.left)} left` : ""}`}</p>
      {r.state !== "refused" && <p className="cm-get">{made > 0 && <span>{inr(made)} {sent ? `paid to ${r.first}` : "earned"}{pay ? `, ${sent ? "" : "arrives "}${day(pay)}` : ""}</span>}{left > 0 && <span>{inr(left)} {ok ? "commission when paid" : "possible"}{ok && i.due_on && !late ? `, arrives ${day(tenth(i.due_on))}` : ""}</span>}</p>}</li>; })}</ol>;
}
/** A school's own Commission tab: how much, where it has got to, and the payments it depends on. */
export function SchoolCommission({ rows, me }: { rows: Any[]; me: string }) {
  if (!rows.length) return <div className="list"><Empty>Commission starts when this school's sale is won. It then grows with every payment the school makes.</Empty></div>;
  return <>{rows.map((x) => { const r: Any = { ...x, first: x.person_id === me ? "you" : String(x.person || "them").split(" ")[0] }, ok = r.state === "approved"; return <div className="arrive" key={r.deal_id}>
    <section className="sp-hero" aria-label="Commission"><header><span>{ok ? `${r.rate}% commission` : "Could earn"}</span><Pill t={STATE[r.state][0]}>{STATE[r.state][1]}</Pill></header><strong className="num">{inr(ok ? r.eligible : r.possible)}</strong><p>{ok ? `on a contract of ${inr(r.value)} before GST` : r.state === "refused" ? r.note || "No commission is due on this sale." : r.state === "verify" ? "Finance is checking this sale." : "Starts once the school is onboarded and Finance approves it."}</p>{ok && <Split r={r as any} />}</section>
    {ok && <dl className="cm-four">{([["Earned", r.earned, EARN], ["Paid", r.paid, PAID], ["Upcoming", r.earned - r.paid, SOON], ["Still to earn", Math.max(0, r.eligible - r.earned), ELIG]] as const).map(([l, v, k]) => <div key={l} style={{ "--k": k } as Any}><dt>{l}</dt><dd className="num">{inr(v)}</dd></div>)}</dl>}
    <section className="sect"><header><h2>Payment intervals</h2></header><Schedule r={r} /></section>
    {r.lines.filter((l: Any) => !l.receipt_id).map((l: Any) => <p className="small soft" key={l.id}>Correction of {inr(l.amount)} on {day(l.earned_on)}: {l.note}</p>)}
  </div>; })}</>;
}

/** Cards, twelve at a time, with a search once there are more than that. */
function Cards({ rows, none, card }: { rows: Any[]; none: string; card: (r: Any) => React.ReactNode }) {
  const [find, setFind] = useState(""), [most, setMost] = useState(12), t = find.trim().toLowerCase();
  if (!rows.length) return <div className="list"><Empty>{none}</Empty></div>;
  const hit = t ? rows.filter((r) => `${r.school} ${r.person} ${r.city}`.toLowerCase().includes(t)) : rows;
  return <>
    {rows.length > 12 && <input className="in in-find" type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a school or salesperson" aria-label="Find a school or salesperson" />}
    {hit.length ? <div className="in-grid">{hit.slice(0, most).map(card)}</div> : <div className="list"><Empty>No school matches that.</Empty></div>}
    {hit.length > most && <button type="button" className="btn in-next" onClick={() => setMost(most + 24)}>Show more, {hit.length - most} left</button>}
  </>;
}

/* ───────── sales */
/** Commission by the month it arrives: what has come, and what is on its way. Press a month to read it. */
function Months({ rows, earned, paid, pay }: { rows: Any[]; earned: number; paid: number; pay?: Any }) {
  const now = iso(), list = Array.from({ length: 6 }, (_, i) => ({ m: new Date(Date.UTC(+now.slice(0, 4), +now.slice(5, 7) - 1 - 4 + i, 1)).toISOString().slice(0, 7), got: 0, due: 0 })), [at, point] = useState(-1);
  for (const r of rows) for (const l of r.lines as Any[]) { const on = String(l.paid_on || (l.due_on < now ? now : l.due_on)).slice(0, 7), x = list.find((y) => y.m === on); if (x) x[l.paid_on ? "got" : "due"] += Number(l.amount); }
  const top = Math.max(1, ...list.map((x) => x.got + x.due)), first = list.findIndex((x) => x.due > 0), on = at >= 0 ? at : first >= 0 ? first : 4, one = list[on], h = (v: number) => ({ height: `${Math.max(0, (v / top) * 100)}%` });
  return <section className="wn cm-hero" aria-label="Commission earned"><div className="wn-top"><span>Commission earned</span><strong className="num">{big(earned)}</strong><p>{pay ? `Next payout ${inr(pay.total)} on ${day(pay.due_on)}` : paid ? "Everything earned has been paid" : "It grows with every payment a school makes"}</p></div>
    <div className="wn-bars" style={{ "--n": 6 } as Any}>{list.map((x, i) => <button type="button" key={x.m} aria-pressed={i === on} aria-label={`${month(x.m, true)}: ${inr(x.got)} received, ${inr(x.due)} coming`} onClick={() => point(i)}><span className="cm-stack">{x.due > 0 && <i className="due" style={h(x.due)} />}{x.got > 0 && <i className="got" style={h(x.got)} />}{!(x.got + x.due) && <i className="nil" />}</span><small>{month(x.m).slice(0, 3)}</small></button>)}</div>
    <p className="wn-one" aria-live="polite"><span>{month(one.m, true)}</span>{one.got > 0 && <b className="num got">{inr(one.got)} received</b>}{one.due > 0 && <b className="num">{inr(one.due)} coming</b>}{!(one.got + one.due) && <span>Nothing</span>}</p></section>;
}
/** What schools have paid out of everything billed, as one ring. */
function Ring({ got, coming, late }: { got: number; coming: number; late: number }) {
  const all = got + coming + late, R = 40, C = 2 * Math.PI * R; let from = 0;
  const parts = ([["Received", got, "#2f9d68"], ["To collect", coming, "var(--sun)"], ["Overdue", late, "#d8432f"]] as const).map(([l, v, k]) => { const len = all ? (v / all) * C : 0, x = { l, v, k, len, from }; from += len; return x; });
  return <section className="cm-ring" aria-labelledby="cm-ring"><h2 id="cm-ring">Payments from schools</h2><div><svg viewBox="0 0 100 100" role="img" aria-label={`${all ? Math.round((100 * got) / all) : 0}% received`}><circle cx="50" cy="50" r={R} stroke="var(--fill2)" />{parts.filter((x) => x.len > 0).map((x) => <circle key={x.l} cx="50" cy="50" r={R} stroke={x.k} strokeDasharray={`${Math.max(1, x.len - (x.len < C - 1 ? 2.5 : 0))} ${C}`} strokeDashoffset={-x.from} transform="rotate(-90 50 50)" />)}<text x="50" y="50">{all ? Math.round((100 * got) / all) : 0}%</text><text x="50" y="63" className="s">received</text></svg>
    <dl>{parts.map((x) => <div key={x.l} style={{ "--k": x.k } as Any}><dt>{x.l}</dt><dd className={"num" + (x.l === "Overdue" && x.v ? " bad" : "")}>{big(x.v)}</dd></div>)}</dl></div></section>;
}
function Sales({ d }: { d: Any }) {
  const go = useGo(), rows: Any[] = d.rows, pay = next10(d.due), remind = useDo("/r/task", { done: "Added to your tasks for today" }), [view, show] = useParam("view", "collect"), open = (id: string) => go("?r=school:" + id);
  const owed = rows.filter((r) => r.outstanding > 0).sort((a, b) => b.overdue - a.overdue || ((a.next?.on || "9") < (b.next?.on || "9") ? -1 : 1)), team = new Set(rows.map((r) => r.person_id)).size > 1;
  const eligible = sum(rows, "eligible"), earned = sum(rows, "earned"), paid = sum(rows, "paid"), soon = earned - paid, wait = sum(rows.filter((r) => r.state === "onboarding" || r.state === "verify"), "possible"), late = sum(rows, "overdue"), at = ["collect", "paid", "schools"].includes(view) ? view : "collect";
  const best = [...rows].filter((r) => r.state !== "refused").sort((a, b) => (b.eligible || b.possible) - (a.eligible || a.possible)), top = Math.max(1, ...best.map((r) => r.eligible || r.possible)), [all, setAll] = useState(false);
  return <>
    <div className="ivh"><Head title="Commissions" /></div>
    <div className="cm-top"><Months rows={rows} earned={earned} paid={paid} pay={pay} />
      <div className="cm-side"><section className="cm-card" aria-label="Where your commission is"><header><h2>{team ? "" : "Your "}{d.rate}% on approved contracts</h2></header><Split r={{ eligible, earned, paid }} />
        <dl className="cm-four">{([["Eligible", eligible, ELIG], ["Earned", earned, EARN], ["Paid", paid, PAID], ["Upcoming", soon, SOON]] as const).map(([l, v, k]) => <div key={l} style={{ "--k": k } as Any}><dt>{l}</dt><dd className="num">{big(v)}</dd></div>)}</dl>
        {wait > 0 && <p className="cm-wait">{big(wait)} more once Finance approves</p>}</section>
      <Ring got={sum(rows, "received")} coming={Math.max(0, sum(rows, "outstanding") - late)} late={late} /></div></div>
    <div className="subtabs"><Seg label="Show" v={at} set={show} o={[["collect", `To collect${owed.length ? ` ${owed.length}` : ""}`], ["paid", "Received"], ["schools", "By school"]]} /></div>
    {at === "collect" ? (owed.length ? <ul className="td-list">{owed.map((r) => <li className={"td-row" + (r.overdue ? " late" : " pay")} key={r.deal_id}><i><Banknote aria-hidden /></i>
        <button type="button" className="w" onClick={() => open(r.school_id)}><b>{r.school}</b><span><em>{r.overdue ? `${inr(r.overdue)} overdue` : r.next ? `${inr(r.next.amount)} due ${day(r.next.on)}` : `${inr(r.outstanding)} owed`}</em></span></button>
        <span className="do2">{r.phone && <><a className="btn i" href={`tel:${dial(r.phone)}`} aria-label={`Call ${r.school}`} title="Call"><Phone /></a><a className="btn i" href={wa(r.phone)} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${r.school}`} title="WhatsApp"><MessageCircle /></a></>}<button type="button" className="btn i" aria-label={`Remind me about ${r.school}`} title="Remind me" disabled={remind.isPending} onClick={() => remind.mutate({ title: `Follow up payment: ${r.school}`, due_on: iso(), school_id: r.school_id })}><BellRing /></button></span>
      </li>)}</ul> : <p className="td-none"><b>No school owes anything.</b></p>)
    : at === "paid" ? <div className="list">{d.paid.length ? d.paid.map((y: Any) => <Paid key={y.id} y={y} who={team} />) : <Empty>Nothing paid yet. Payouts go out on the 10th.</Empty>}</div>
    : best.length ? <><ul className="cm-by">{(all ? best : best.slice(0, 8)).map((r) => <li key={r.deal_id}><button type="button" onClick={() => open(r.school_id)}><span><b>{r.school}</b><b className="num">{big(r.eligible || r.possible)}</b></span><i aria-hidden style={{ width: `${Math.max(4, ((r.eligible || r.possible) / top) * 100)}%` }}><i style={{ width: `${r.eligible ? (100 * r.paid) / r.eligible : 0}%`, background: PAID }} /><i style={{ width: `${r.eligible ? (100 * Math.max(0, r.earned - r.paid)) / r.eligible : 0}%`, background: SOON }} /></i><small>{[team && r.person, r.state === "approved" ? `${big(r.earned)} earned` : STATE[r.state][1]].filter(Boolean).join(", ")}</small></button></li>)}</ul>{best.length > 8 && <button type="button" className="btn in-next" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${best.length}`}</button>}</> : <div className="list"><Empty>A school appears here once its sale is won.</Empty></div>}
  </>;
}
const Paid = ({ y, who }: { y: Any; who?: boolean }) => <div className="item"><span className="grow"><b>{who ? y.person : day(y.on_date)}</b><span className="small soft">{who ? `${day(y.on_date)}, ` : ""}ref {y.reference}{y.tds ? `, ${inr(y.tds)} tax deducted` : ""}</span></span><Files list={y.files} /><span className="num">{inr(y.gross - y.tds)}</span></div>;

/* ───────── finance */
function Finance({ d }: { d: Any }) {
  const rows: Any[] = d.rows, verify = rows.filter((r) => r.state === "verify"), waiting = rows.filter((r) => r.state === "onboarding"), today = iso();
  const people = Object.values(d.due.reduce((a: Any, x: Any) => { (a[x.person_id] ||= []).push(x); return a; }, {})) as Any[][];   // one person, oldest payout first
  const ready = people.map((l) => [...l].reverse().find((x: Any) => x.due_on <= today && x.total > 0)).filter(Boolean) as Any[];
  const [tab, show] = useParam("show", verify.length ? "approve" : "pay"), [form, open] = useState<any>(null);
  const decide = useDo("/incentives/decide", { done: "Saved" }), split = useDo("/incentives/split", { done: "Split into two terms" }), link = useDo("/incentives/link", { done: "Payment counted" });
  const review = (r: Any) => open({ title: `${r.state === "approved" ? "Correct" : "Approve"}: ${r.school}`, go: r.state === "approved" ? "Save" : "Approve", intro: <>Sold by {r.owner}, contract {inr(r.contract)} before GST. {d.rate}% is paid only on money the school has paid.</>,
    fields: { person_id: { t: "select", label: "Salesperson", req: true, o: d.people.map((p: Any) => [p.id, p.name]) }, value: { t: "money", label: "Confirmed deal value, before GST", req: true }, note: { t: "long", label: "Reason, if you changed either" } },
    init: { person_id: r.person_id, value: r.value }, send: (v: Any) => decide.mutateAsync({ deal_id: r.deal_id, ...v }) });
  const refuse = (r: Any) => open({ title: `No commission: ${r.school}`, go: "Confirm", bad: true, fields: { note: { t: "long", label: "Why no commission is due", req: true } }, send: (v: Any) => decide.mutateAsync({ deal_id: r.deal_id, yes: false, ...v }) });
  const halve = (i: Any) => open({ title: "Split the balance into two terms", go: "Split", intro: <>{inr(i.subtotal)} before GST. The second term is the rest.</>,
    fields: { amount: { t: "money", label: "First term, before GST", req: true }, first_on: { t: "date", label: "First term due", req: true }, second_on: { t: "date", label: "Second term due", req: true } }, init: { amount: Math.round(i.subtotal / 2) }, send: (v: Any) => split.mutateAsync({ invoice_id: i.id, ...v }) });
  const actions = (r: Any) => <>
    {r.unlinked.map((i: Any) => <p className="in-stray small" key={i.id}><span className="grow">{inr(i.paid)} was paid on {i.number}, which names no sale.</span><Do cls="btn s" run={() => link.mutateAsync({ invoice_id: i.id, deal_id: r.deal_id })}>Count it here</Do></p>)}
    {r.state !== "onboarding" && <div className="row wrap">{r.state === "verify" ? <><button className="btn s p" onClick={() => review(r)}>Review and approve</button><button className="btn s q" onClick={() => refuse(r)}>No commission</button></> : <button className="btn s q" onClick={() => review(r)}>{r.state === "refused" ? "Approve after all" : "Correct"}</button>}</div>}
  </>;
  const list = (l: Any[], none: string) => <Cards rows={[...l].sort((a, b) => b.received - a.received)} none={none} card={(r) => <School key={r.deal_id} r={r} who split={halve}>{actions(r)}</School>} />;
  return <>
    <Head title="Commissions" />
    <div className="figs in-figs">
      <Fig lead label="Ready to pay" v={inr(sum(ready, "total"))} note={ready.length ? `${ready.length} ${ready.length === 1 ? "person" : "people"}` : next10(d.due) ? `Next on ${day(next10(d.due)!.due_on)}` : "Nothing scheduled"} />
      <Fig label="To approve" v={String(verify.length)} note={waiting.length ? `${waiting.length} still onboarding` : "No school waiting on you"} />
      <Fig label="Earned, not yet paid" v={inr(sum(rows, "waiting"))} />
      <Fig label="Paid out" v={inr(sum(rows, "paid"))} />
      <Fig label="Schools still owe" v={inr(sum(rows, "outstanding"))} note={sum(rows, "overdue") ? `${inr(sum(rows, "overdue"))} overdue` : "Nothing overdue"} />
    </div>
    <div className="row wrap tools"><Seg v={tab === "paid" ? "pay" : tab} set={show} label="Show" o={[["approve", `To approve${verify.length ? ` ${verify.length}` : ""}`], ["pay", "Payouts"], ["schools", "Schools"]]} /></div>
    {tab === "approve" && <>{list(verify, "Nothing to approve. A school comes here once it is won and onboarded.")}{!!waiting.length && <Sect title="Still onboarding" n={waiting.length}>{list(waiting, "")}</Sect>}</>}
    {tab === "schools" && list(rows, "No sale has been won yet.")}
    {(tab === "pay" || tab === "paid") && (people.length ? <div className="in-grid">{people.map((l) => <article className="in-school" key={l[0].person_id}><header><div className="grow"><h3>{l[0].person}</h3><p className="small soft">{d.me === l[0].person_id ? "Your own: someone else pays it" : "Paid on the 10th"}</p></div></header>
      {l.map((x: Any) => <div className="in-due" key={x.due_on}><div className="in-due-h"><span className="grow"><b>{day(x.due_on)}</b><small>{x.total <= 0 ? "Comes off the next payout" : x.total !== x.amount ? `${inr(x.total)} with earlier amounts` : x.due_on <= today ? "Due now" : "Scheduled"}</small></span><span className="num in-amt">{inr(x.amount)}</span>{x.due_on <= today && x.total > 0 && x === ready.find((y) => y.person_id === x.person_id) && d.me !== x.person_id && <button className="btn s p" onClick={() => open({ pay: x })}>Pay {inr(x.total)}</button>}</div>
        <ul>{x.items.map((i: Any, n: number) => <li key={n}><span className="grow">{i.school}<small>{day(i.earned_on)}, {i.note}</small></span><span className="num">{inr(i.amount)}</span></li>)}</ul></div>)}
    </article>)}</div> : <div className="list"><Empty>No payout is waiting. One appears as soon as a school with an approved commission pays.</Empty></div>)}
    {(tab === "pay" || tab === "paid") && <>
      <Sect title="Payouts made" n={d.paid.length}><div className="list">{d.paid.length ? d.paid.map((y: Any) => <Paid key={y.id} y={y} who />) : <Empty>Nothing paid yet.</Empty>}</div></Sect>
      <Sect title="Who did what"><div className="list">{d.log.length ? d.log.map((x: Any) => <div className="item" key={x.id}><span className="grow"><b>{x.who || "HQ"} {x.action}</b><span className="small soft">{x.label}{x.detail?.value ? `, value ${inr(x.detail.value)}` : ""}{x.detail?.gross ? `, ${inr(x.detail.gross)}` : ""}{x.detail?.note ? `. ${x.detail.note}` : ""}</span></span><span className="small soft">{day(String(x.at).slice(0, 10))}</span></div>) : <Empty>Approvals, corrections and payments are recorded here.</Empty>}</div></Sect>
    </>}
    {form && (form.pay ? <Pay x={form.pay} close={() => open(null)} /> : <FormModal {...form} close={() => open(null)} />)}
  </>;
}

function Pay({ x, close }: { x: Any; close: () => void }) {
  const [v, set] = useState<any>({ on_date: iso(), reference: "", tds: "", proof: [] }), [e, err] = useState<any>(null), send = useDo("/incentives/pay", { done: "Payout recorded", quiet: true });
  const put = (k: string) => (n: any) => { set((o: Any) => ({ ...o, [k]: n })); err(null); }, tds = Number(v.tds) || 0;
  return <Modal title={`Pay ${x.person}`} close={close}><form noValidate onSubmit={async (s) => { s.preventDefault(); try { await send.mutateAsync({ person_id: x.person_id, due_on: x.due_on, total: x.total, on_date: v.on_date, reference: v.reference, tds, proof: v.proof }); close(); } catch (z) { err(z); } }}>
    <div className="db"><p className="soft" style={{ marginBottom: 16 }}>Send <b className="num">{inr(x.total - tds)}</b> from the bank, then record it here.</p>
      <div className="form">
        <Field f={{ t: "text", label: "Bank or UPI reference", req: true }} v={v.reference} set={put("reference")} bad={e?.field === "reference" ? e.message : undefined} auto />
        <Field f={{ t: "date", label: "Paid on", req: true }} v={v.on_date} set={put("on_date")} bad={e?.field === "on_date" ? e.message : undefined} />
        <Field f={{ t: "money", label: "Tax deducted" }} v={v.tds} set={(n) => put("tds")(typeof n === "string" ? toPaise(n) ?? "" : n)} bad={e?.field === "tds" ? e.message : undefined} />
        <div className="field w"><span className="small soft">Payment proof</span><FileField set={put("proof")} bad={e?.field === "proof"} most={3} label="Add the bank advice or UPI screenshot" />{e?.field === "proof" && <span className="err" role="alert">{e.message}</span>}</div>
      </div></div>
    <div className="df">{e && !["reference", "on_date", "tds", "proof"].includes(e.field) && <span className="err grow" role="alert">{e.message}</span>}<button type="button" className="btn q x-cancel" onClick={close}>Cancel</button><button className="btn p" aria-busy={send.isPending || undefined} disabled={send.isPending}>Record payment</button></div>
  </form></Modal>;
}
