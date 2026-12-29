// Incentives, one record seen from two sides. Sales: what each school has paid, what that has earned and when it arrives.
// Finance: who to approve, what to pay on the 10th, and the history. Every figure comes from the server.
import { useState } from "react";
import { Banknote, BellRing, MessageCircle, Phone } from "lucide-react";
import { Link } from "wouter";
import { day, inr, iso, useDo, useGet, type Any } from "./lib.tsx";
import { Do, Empty, FormModal, Head, Load, Modal, Field, Pill, Sect, Seg, toPaise, useGo, useParam } from "./ui.tsx";
import { FileField, Files } from "./files.tsx";
import { Ask } from "./requests.tsx";
import "./incentives.css"; import "./salesapp.css";

const sum = (l: Any[], k: string) => l.reduce((a, r) => a + Number(r[k] || 0), 0);
const STATE: Any = { onboarding: ["", "Onboarding"], verify: ["warn", "With Finance"], approved: ["ok", "Approved"], refused: ["", "No incentive"] };
const PART: Any = { advance: "Advance", balance: "Balance" };
const next10 = (due: Any[]) => [...due].filter((d) => d.total > 0).sort((a, b) => (a.due_on < b.due_on ? -1 : 1))[0];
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

/** The same card on the school's own page. */
export const IncentiveCard = ({ r }: { r: Any }) => <section className="sect"><header><h2>{r.rate}% incentive</h2><span className="acts"><Pill t={STATE[r.state][0]}>{STATE[r.state][1]}</Pill></span></header><div className="in-school"><Climb r={r} />{r.state === "refused" && <p className="small soft">{r.note || "No incentive is due on this sale."}</p>}<History r={r} /></div></section>;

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
function Sales({ d }: { d: Any }) {
  const [claim, setClaim] = useState(false), go = useGo(), open_ = (id: string) => go("?r=school:" + id), rows: Any[] = d.rows, pay = next10(d.due), mine = useGet<any>("/requests"), remind = useDo("/r/task", { done: "Added to your tasks for today" }), [view, show] = useParam("view", "schools");
  const owed = rows.filter((r) => r.outstanding > 0).sort((a, b) => b.overdue - a.overdue || ((a.next?.on || "9") < (b.next?.on || "9") ? -1 : 1)), claims = (mine.data?.mine || []).filter((r: Any) => r.type === "expense"), team = new Set(rows.map((r) => r.person_id)).size > 1;
  const eligible = sum(rows, "eligible"), earned = sum(rows, "earned"), paid = sum(rows, "paid"), soon = earned - paid, wait = sum(rows.filter((r) => r.state === "onboarding" || r.state === "verify"), "possible");
  const four: [string, number, string, string][] = [["Eligible", eligible, ELIG, `${d.rate}% of every approved contract`], ["Earned", earned, EARN, "Your share of what schools have paid"], ["Paid", paid, PAID, "Already sent to you"], ["Upcoming", soon, SOON, pay ? `Next on ${day(pay.due_on)}` : "Nothing waiting"]];
  return <>
    <div className="ivh"><Head title="Incentives"><button className="btn p" onClick={() => setClaim(true)}>Claim an expense</button></Head></div>
    <section className="iv" aria-label="Your incentive"><div className="iv-top"><div><span>Next payout</span><strong className="num">{inr(pay?.total || 0)}</strong></div><p>{pay ? <>Arrives<b>{day(pay.due_on)}</b></> : "Nothing scheduled yet"}</p></div><Split r={{ eligible, earned, paid }} /></section>
    <div className="iv-four">{four.map(([l, v, k, note]) => <div key={l} style={{ "--k": k } as Any}><h3>{l}</h3><b className="num">{inr(v)}</b><p>{note}</p></div>)}</div>
    {wait > 0 && <p className="ks-note" style={{ marginTop: 0 }}><b>{inr(wait)} more becomes eligible once Finance approves</b></p>}
    <div className="subtabs"><Seg label="Show" v={view} set={show} o={[["schools", "Schools"], ["collect", `To collect${owed.length ? ` ${owed.length}` : ""}`], ["paid", "Payouts"]]} /></div>
    {view === "collect" ? (owed.length ? <ul className="td-list">{owed.map((r) => <li className={"td-row" + (r.overdue ? " late" : " pay")} key={r.deal_id}><i><Banknote aria-hidden /></i>
        <button type="button" className="w" onClick={() => open_(r.school_id)}><b>{r.school}</b><span><em>{r.overdue ? `${inr(r.overdue)} overdue` : r.next ? `${inr(r.next.amount)} due ${day(r.next.on)}` : `${inr(r.outstanding)} owed`}</em>{r.contact ? `, ${r.contact}` : ""}</span></button>
        <span className="do2">{r.phone && <><a className="btn i" href={`tel:${dial(r.phone)}`} aria-label={`Call ${r.school}`} title="Call"><Phone /></a><a className="btn i" href={wa(r.phone)} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${r.school}`} title="WhatsApp"><MessageCircle /></a></>}<button type="button" className="btn i" aria-label={`Remind me about ${r.school}`} title="Remind me" disabled={remind.isPending} onClick={() => remind.mutate({ title: `Follow up payment: ${r.school}`, due_on: iso(), school_id: r.school_id })}><BellRing /></button></span>
      </li>)}</ul> : <p className="td-none">No school owes anything.</p>)
    : view === "paid" ? <><Sect title={team ? "Paid out" : "Paid to you"} n={d.paid.length || undefined}><div className="list">{d.paid.length ? d.paid.map((y: Any) => <Paid key={y.id} y={y} who={team} />) : <Empty>Nothing paid yet. Payouts go out on the 10th.</Empty>}</div></Sect>
      <Sect title="Your expense claims" act={<Link className="link" href="/requests">All requests</Link>}><div className="list">{claims.length ? claims.slice(0, 12).map((r: Any) => <div className="item" key={r.id}><span className="grow"><b>{r.title}</b><span className="small soft">{day(String(r.created_at).slice(0, 10))}{r.returned_why ? `, ${r.returned_why}` : ""}</span></span><span className="num">{inr(r.amount)}</span><Pill t={CLAIM[r.stage]?.[0]}>{CLAIM[r.stage]?.[1] || r.stage}</Pill></div>) : <Empty>Claim school visits, events and travel, with a photo of the receipt.</Empty>}</div></Sect></>
    : <Cards rows={rows} none={`A school appears here once its sale is won. Your ${d.rate}% then grows with every payment the school makes.`} card={(r) => <School key={r.deal_id} r={r} who={team} />} />}
    {claim && <Ask type="expense" fixed close={() => setClaim(false)} />}
  </>;
}
const CLAIM: Any = { waiting: ["warn", "Waiting"], approved: ["accent", "With Finance"], awaiting: ["accent", "To be paid"], paid: ["ok", "Paid"], rejected: ["bad", "Not approved"], withdrawn: ["", "Withdrawn"] };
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
  const refuse = (r: Any) => open({ title: `No incentive: ${r.school}`, go: "Confirm", bad: true, fields: { note: { t: "long", label: "Why no incentive is due", req: true } }, send: (v: Any) => decide.mutateAsync({ deal_id: r.deal_id, yes: false, ...v }) });
  const halve = (i: Any) => open({ title: "Split the balance into two terms", go: "Split", intro: <>{inr(i.subtotal)} before GST. The second term is the rest.</>,
    fields: { amount: { t: "money", label: "First term, before GST", req: true }, first_on: { t: "date", label: "First term due", req: true }, second_on: { t: "date", label: "Second term due", req: true } }, init: { amount: Math.round(i.subtotal / 2) }, send: (v: Any) => split.mutateAsync({ invoice_id: i.id, ...v }) });
  const actions = (r: Any) => <>
    {r.unlinked.map((i: Any) => <p className="in-stray small" key={i.id}><span className="grow">{inr(i.paid)} was paid on {i.number}, which names no sale.</span><Do cls="btn s" run={() => link.mutateAsync({ invoice_id: i.id, deal_id: r.deal_id })}>Count it here</Do></p>)}
    {r.state !== "onboarding" && <div className="row wrap">{r.state === "verify" ? <><button className="btn s p" onClick={() => review(r)}>Review and approve</button><button className="btn s q" onClick={() => refuse(r)}>No incentive</button></> : <button className="btn s q" onClick={() => review(r)}>{r.state === "refused" ? "Approve after all" : "Correct"}</button>}</div>}
  </>;
  const list = (l: Any[], none: string) => <Cards rows={[...l].sort((a, b) => b.received - a.received)} none={none} card={(r) => <School key={r.deal_id} r={r} who split={halve}>{actions(r)}</School>} />;
  return <>
    <Head title="Incentives" />
    <div className="figs in-figs">
      <Fig lead label="Ready to pay" v={inr(sum(ready, "total"))} note={ready.length ? `${ready.length} ${ready.length === 1 ? "person" : "people"}` : next10(d.due) ? `Next on ${day(next10(d.due).due_on)}` : "Nothing scheduled"} />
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
    </article>)}</div> : <div className="list"><Empty>No payout is waiting. One appears as soon as a school with an approved incentive pays.</Empty></div>)}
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
