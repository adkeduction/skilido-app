// Selling to a school: proposals, the discount Operations approves, programme prices, and what a deal has been through.
import { Share } from "./acts.tsx";
import { useState, type FormEvent } from "react"; import { Download, FileText, Plus, Tags } from "lucide-react";
import { api, day, inr, iso, plus, refresh, toast, useBoot, useGet, when, type Any, ApiError } from "./lib.tsx"; import { Empty, Field, Head, Load, Modal, Pill, Sect, useGo, useParam } from "./ui.tsx"; import { FileField, Files } from "./files.tsx"; import "./srm.css";

const STATE: Record<string, [string, string]> = { draft: ["", "Draft"], pending: ["warn", "Waiting for approval"], info: ["warn", "More information asked"], rejected: ["bad", "Not approved"], approved: ["ok", "Approved"], sent: ["ok", "Sent to school"], accepted: ["ok", "Accepted"], withdrawn: ["", "Withdrawn"] };
export const ProposalState = ({ s }: { s: string }) => <State s={s} />;
const State = ({ s }: { s: string }) => <Pill t={STATE[s]?.[0] || ""}>{STATE[s]?.[1] || s}</Pill>;
const cls = (n: number) => (n === 0 ? "Pre-primary" : `Class ${n}`), range = (l: Any) => (l.class_from === l.class_to ? cls(l.class_from) : `${cls(l.class_from)} to ${l.class_to}`);
const num = (n: number) => Number(n || 0).toLocaleString("en-IN");
const years = () => { const y = +iso().slice(0, 4) - (+iso().slice(5, 7) < 4 ? 1 : 0); return [y, y + 1, y + 2].map((a) => `${a}-${String((a + 1) % 100).padStart(2, "0")}`); };

/** Calls the server, refreshes what's on screen, and keeps its message where the button was. */
function useSend() {
  const [busy, set] = useState(false), [e, err] = useState<ApiError | null>(null);
  const run = async (path: string, body: Any, done: string) => { if (busy) return null; set(true); err(null); try { const r = await api(path, body); refresh(); if (done) toast(done); set(false); return r ?? true; } catch (z) { err(z as ApiError); set(false); return null; } };
  return { run, busy, e, clear: () => err(null) };
}

/* ───────── the list: what needs a decision first */
export default function Proposals() {
  const [open, setOpen] = useParam("p"), [stage, setStage] = useParam("stage"), [owner, setOwner] = useParam("owner"), [prices, setPrices] = useState(false), b = useBoot();
  const q = useGet("/proposals", `?${stage ? `stage=${stage}&` : ""}${owner ? `owner=${owner}` : ""}`), pr = useGet("/pricing"), head = b.me.ceo || b.me.heads?.some((h: string) => ["OPS", "SALES"].includes(h));
  const missing = pr.data?.rows.filter((r: Any) => r.offered && r.price == null) || [];
  return <>
    <div className="row wrap tools">
      <select className="in pr-filter" aria-label="Show" value={stage} onChange={(e) => setStage(e.target.value)}><option value="">All proposals</option><option value="pending">Waiting for approval</option><option value="info,rejected,draft">With the salesperson</option><option value="approved">Approved, not sent</option><option value="sent">Sent to school</option><option value="accepted">Accepted</option></select>
      {head && owner && <button className="btn s" onClick={() => setOwner("")}>Show everyone</button>}<span className="grow" />
      {pr.data?.can && <button className="btn" onClick={() => setPrices(true)}><Tags />Programme prices</button>}
    </div>
    {!!missing.length && <p className="pr-note">{pr.data.can ? "Set a price per student for" : "Management still has to set a price for"} {missing.map((r: Any) => r.name).join(", ")} before it can be proposed.</p>}
    <Load q={q} n={6}>{(d) => d.rows.length ? <div className="list">{d.rows.map((r: Any) => <button className="item go pr-row" key={r.id} onClick={() => setOpen(r.id)}>
      <span className="grow"><span className="ttl">{r.school}</span><span className="sub">{r.city}, {r.owner}, {r.academic_year}{r.version > 1 ? `, version ${r.version}` : ""}</span></span>
      <span className="pr-money"><b className="num">{inr(r.total)}</b><span className="sub">{r.pct ? `${r.pct}% discount` : "No discount"}</span></span><State s={r.stage} /></button>)}</div>
      : <div className="list"><Empty>No proposals yet. Open a deal in the pipeline and choose “Make proposal”.</Empty></div>}</Load>
    {open && <ProposalView id={open} close={() => setOpen("")} />}{prices && <Prices close={() => setPrices(false)} />}{location.pathname.startsWith("/w/SALES") && <p><a className="btn q s" href="/w/SALES/quote">Quotations made earlier</a></p>}
  </>;
}
/** The page a notification opens. */
export const ProposalsPage = () => <><Head title="Proposals" /><Proposals /></>;

/* ───────── one proposal: the facts, the figures, the decision */
export function ProposalView({ id, close }: { id: string; close: () => void }) {
  const q = useGet("/proposals/", id), p: Any | undefined = q.data?.id === id ? q.data : undefined, send = useSend(), [edit, setEdit] = useState(false), [pct, setPct] = useState<Any>({}), [note, setNote] = useState("");
  if (p && edit) return <ProposalForm deal={{ id: p.deal_id, students: p.school.students }} from={p} close={() => setEdit(false)} />;
  const decide = async (decision: string) => { if (await send.run(`/proposals/${id}/decide`, { decision, note, pct }, decision === "approve" ? "Approved" : decision === "reject" ? "Rejected" : "Question sent")) setNote(""); };
  const price = (l: Any) => { const x = p!.can.decide && pct[l.id] !== undefined && pct[l.id] !== "" ? Number(pct[l.id]) : null; return x == null ? l.net : l.gross - Math.round((l.gross * x) / 100); };
  return <Modal title={p ? `${p.school.name}` : "Proposal"} big close={close}>
    <div className="db pr">{!p ? (q.error ? <Empty>{(q.error as Error).message}</Empty> : <p className="soft">Loading</p>) : <>
      <div className="row wrap pr-top"><State s={p.stage} /><span className="sub">{p.key}, version {p.version}, {p.academic_year}, by {p.owner}</span></div>
      {p.decision_note && <p className="pr-note">{p.decision_note}</p>}
      <dl className="pr-facts"><div><dt>Students in the school</dt><dd>{p.school.students ? num(p.school.students) : "Not known"}</dd></div><div><dt>Annual fee per student</dt><dd>{p.school.fee_range || "Not yet known"}</dd></div><div><dt>Board</dt><dd>{p.school.board || "Not known"}</dd></div><div><dt>Contact</dt><dd>{[p.school.contact_name, p.school.contact_role, p.school.phone].filter(Boolean).join(", ") || "Not known"}</dd></div></dl>
      <div className="scroll"><table className="pr-lines"><thead><tr><th>Programme</th><th>Students</th><th>Rate</th><th>Standard</th><th>Asked</th><th>{p.can.decide ? "Approve" : "Approved"}</th><th>Price</th></tr></thead><tbody>
        {p.lines.map((l: Any) => <tr key={l.id}><td><b>{l.product}</b><span className="sub">{range(l)}</span></td><td className="num">{num(l.students)}</td><td className="num">{inr(l.unit_price)}</td><td className="num">{inr(l.gross)}</td><td className="num">{l.asked_pct}%</td>
          <td className="num">{p.can.decide ? <input className="in pr-pct" aria-label={`Discount to approve for ${l.product}`} inputMode="decimal" placeholder={String(l.asked_pct)} value={pct[l.id] ?? ""} onChange={(e) => { setPct({ ...pct, [l.id]: e.target.value }); send.clear(); }} /> : l.ok_pct == null ? "–" : `${l.ok_pct}%`}</td><td className="num"><b>{inr(price(l))}</b></td></tr>)}
      </tbody></table></div>
      {p.lines.some((l: Any) => l.why) && <div className="pr-why"><h3>Why the discount</h3>{p.lines.filter((l: Any) => l.why).map((l: Any) => <p key={l.id}><b>{l.product}:</b> {l.why}</p>)}</div>}
      <dl className="pr-sum"><div><dt>Standard price</dt><dd>{inr(p.gross)}</dd></div><div><dt>Discount</dt><dd>{inr(p.gross - p.lines.reduce((a: number, l: Any) => a + price(l), 0))}</dd></div><div className="total"><dt>Proposal value, before GST</dt><dd>{inr(p.lines.reduce((a: number, l: Any) => a + price(l), 0))}</dd></div><div><dt>Advance on signing</dt><dd>{inr(p.advance)}</dd></div></dl>
      <p className="sub">Payment terms: {p.terms}. Valid until {day(p.valid_till, true)}.</p>
      {p.deal.requirements && <p className="sub">What the school needs: {p.deal.requirements}</p>}
      {p.can.decide && <Field f={{ t: "text", label: "Note to the salesperson", hint: "Needed to reject or to ask for information" }} v={note} set={(x) => { setNote(x || ""); send.clear(); }} bad={send.e?.field === "note" ? send.e.message : undefined} />}
      <details className="pr-log"><summary>History ({p.history.length})</summary>{p.history.map((h: Any) => <p key={h.id}><b>{h.by_name || "HQ"}</b> {h.action}, version {h.version}, {inr(h.snapshot?.total)} <span className="sub">{when(h.at)}{h.note && `: ${h.note}`}</span></p>)}</details>
    </>}</div>
    {p && <div className="df">{send.e && <span className="err grow" role="alert">{send.e.message}</span>}<span className="grow" />
      {p.can.pdf && <><a className="btn" href={`/api/proposals/${id}/pdf?save=1`} download><Download />Download</a><Share pdf={`/api/proposals/${id}/pdf`} name={`Proposal ${p.key}.pdf`} text={`Hello, this is our proposal ${p.key} for ${p.school.name}. Please tell me if you have any questions.`} /></>}
      {p.can.edit && !p.can.decide && <button className="btn" onClick={() => setEdit(true)}>Change</button>}
      {p.can.decide && <><button className="btn q" disabled={send.busy} onClick={() => decide("info")}>Ask for information</button><button className="btn" disabled={send.busy} onClick={() => decide("reject")}>Reject</button><button className="btn p" disabled={send.busy} onClick={() => decide("approve")}>{Object.values(pct).some((x) => x !== "") ? "Approve revised" : "Approve"}</button></>}
      {p.can.submit && <button className="btn p" disabled={send.busy} onClick={() => send.run(`/proposals/${id}/submit`, {}, p.lines.some((l: Any) => l.asked_pct > 0) ? "Sent to Operations" : "Approved, no discount asked")}>{p.lines.some((l: Any) => l.asked_pct > 0) ? "Send for approval" : "Confirm"}</button>}
      {p.can.send && <button className="btn p" disabled={send.busy} onClick={() => send.run(`/proposals/${id}/send`, {}, "Marked as sent")}>Mark as sent to school</button>}
    </div>}
  </Modal>;
}

/* ───────── making or changing one */
const blank = (students?: number) => ({ class_from: 1, class_to: 5, students: students || "", asked_pct: "", why: "" });
export function ProposalForm({ deal, from, close }: { deal: Any; from?: Any; close: () => void }) {
  const pr = useGet("/pricing"), send = useSend(), [, setOpen] = useParam("p"), go = useGo();
  const [v, set] = useState<Any>(() => ({ academic_year: from?.academic_year || years()[1], terms: from?.terms || "", advance: from?.advance ?? null, valid_till: from?.valid_till || plus(iso(), 30) }));
  const [lines, setLines] = useState<Record<string, Any>>(() => Object.fromEntries((from?.lines || []).map((l: Any) => [l.product_id, { class_from: l.class_from, class_to: l.class_to, students: l.students, asked_pct: l.asked_pct, why: l.why }])));
  const programmes: Any[] = (pr.data?.rows || []).filter((r: Any) => r.offered), chosen = programmes.filter((r) => lines[r.id]);
  const line = (id: string, k: string, x: any) => { setLines((o) => ({ ...o, [id]: { ...o[id], [k]: x } })); send.clear(); };
  const put = (k: string) => (x: any) => { set((o: Any) => ({ ...o, [k]: x })); send.clear(); };
  const sum = chosen.reduce((a, r) => { const l = lines[r.id], gross = (r.price || 0) * (Number(l.students) || 0), off = Math.round((gross * Math.min(30, Number(l.asked_pct) || 0)) / 100); return { gross: a.gross + gross, off: a.off + off }; }, { gross: 0, off: 0 }), total = sum.gross - sum.off;
  const save = async (x: FormEvent) => {
    x.preventDefault();
    const r = await send.run("/proposals", { ...v, advance: v.advance ?? 0, deal_id: deal.id, lines: chosen.map((p) => ({ product_id: p.id, ...lines[p.id], asked_pct: lines[p.id].asked_pct === "" ? 0 : lines[p.id].asked_pct })) }, "Proposal saved");
    if (r) { close(); if (!from) { if (location.pathname.endsWith("/proposal") || location.pathname === "/proposals") setOpen(r.id); else go("/proposals?p=" + r.id); } }
  };
  const opts = Array.from({ length: 13 }, (_, n) => <option key={n} value={n}>{cls(n)}</option>);
  return <Modal title={from ? "Change the proposal" : "New proposal"} big close={close}><form onSubmit={save} noValidate>
    <div className="db pr">
      {from && from.stage !== "draft" && <p className="pr-note">Saving makes a new version, which has to be approved again before it can be sent.</p>}
      <div className="pr-pick" role="group" aria-label="Programmes">{programmes.map((r) => <button type="button" key={r.id} aria-pressed={!!lines[r.id]} disabled={r.price == null} onClick={() => { setLines((o) => { const n = { ...o }; if (n[r.id]) delete n[r.id]; else n[r.id] = blank(deal.students); return n; }); send.clear(); }}><b>{r.name}</b><span>{r.price == null ? "No price yet" : `${inr(r.price)} a student`}</span></button>)}</div>
      {!chosen.length && <p className="soft">Choose one or more programmes.</p>}
      {chosen.map((r) => { const l = lines[r.id]; return <fieldset className="pr-part" key={r.id}><legend>{r.name}</legend>
        <div className="pr-grid">
          <label className="field"><span className="small soft">From class</span><select className="in" value={l.class_from} onChange={(e) => line(r.id, "class_from", +e.target.value)}>{opts}</select></label>
          <label className="field"><span className="small soft">To class</span><select className="in" value={l.class_to} onChange={(e) => line(r.id, "class_to", +e.target.value)}>{opts}</select></label>
          <label className="field"><span className="small soft">Students</span><input className="in num" inputMode="numeric" value={l.students} onChange={(e) => line(r.id, "students", e.target.value)} /></label>
          <label className="field"><span className="small soft">Discount %, 0 to 30</span><input className="in num" inputMode="decimal" value={l.asked_pct} placeholder="0" onChange={(e) => line(r.id, "asked_pct", e.target.value)} /></label>
        </div>
        {Number(l.asked_pct) > 0 && <label className="field"><span className="small soft">Why this discount</span><input className="in" value={l.why} maxLength={500} onChange={(e) => line(r.id, "why", e.target.value)} /></label>}
      </fieldset>; })}
      {!!chosen.length && <>
        <dl className="pr-sum" aria-live="polite"><div><dt>Standard price</dt><dd>{inr(sum.gross)}</dd></div><div><dt>Discount</dt><dd>{inr(sum.off)}</dd></div><div className="total"><dt>Proposal value, before GST</dt><dd>{inr(total)}</dd></div></dl>
        <div className="pr-grid">
          <label className="field"><span className="small soft">Academic year</span><select className="in" value={v.academic_year} onChange={(e) => put("academic_year")(e.target.value)}>{years().map((y) => <option key={y}>{y}</option>)}</select></label>
          <div><Field f={{ t: "money", label: "Expected advance", req: true }} v={v.advance} set={put("advance")} bad={send.e?.field === "advance" ? send.e.message : undefined} /><div className="quick">{[25, 40, 50].map((n) => <button type="button" key={n} onClick={() => put("advance")(Math.round((total * n) / 100))}>{n}%</button>)}</div></div>
          <Field f={{ t: "date", label: "Valid until", req: true }} v={v.valid_till} set={put("valid_till")} />
        </div>
        <Field f={{ t: "long", label: "Payment terms", req: true }} v={v.terms} set={put("terms")} bad={send.e?.field === "terms" ? send.e.message : undefined} />
      </>}
    </div>
    <div className="df">{send.e ? <span className="err grow" role="alert">{send.e.message}</span> : <span className="grow" />}<button type="button" className="btn q x-cancel" onClick={close}>Cancel</button><button className="btn p" disabled={send.busy || !chosen.length}>Save proposal</button></div>
  </form></Modal>;
}

/* ───────── prices and closing rules, for management */
const RULES: [string, string][] = [["proposal", "An approved proposal before “Proposal sent” and later"], ["agreement", "The signed agreement before “Signed”"], ["advance", "The advance received by Finance before “Won”"], ["spotlight", "Spotlight registration before “Won”"]];
function Prices({ close }: { close: () => void }) {
  const q = useGet("/pricing"), send = useSend(), [rows, setRows] = useState<Any>({}), [rules, setRules] = useState<Any | null>(null), [parts, setParts] = useState<boolean | null>(null);
  const now = (r: Any) => ({ price: r.price, offered: r.offered, ...rows[r.id] }), r2 = rules || q.data?.rules || {};
  const save = async (x: FormEvent) => { x.preventDefault(); if (await send.run("/pricing", { rows: q.data.rows.map((r: Any) => ({ id: r.id, ...now(r) })), rules: r2, ...(parts == null ? {} : { schedule: parts }) }, "Saved")) close(); };
  return <Modal title="Programme prices" close={close}><form onSubmit={save} noValidate>
    <div className="db pr"><p className="soft">Price per student for a year, before GST. New proposals use these; approved ones keep their own figures.</p>
      {q.data?.rows.map((r: Any) => <div className="pr-price" key={r.id}><label className="pr-on"><input type="checkbox" checked={now(r).offered} onChange={(e) => setRows({ ...rows, [r.id]: { ...rows[r.id], offered: e.target.checked } })} /><span>{r.name}</span></label><Field f={{ t: "money", label: "Price", opt: false }} v={now(r).price} set={(x) => setRows((o: Any) => ({ ...o, [r.id]: { ...o[r.id], price: x } }))} /></div>)}
      <fieldset className="pr-part"><legend>A school can't move on without</legend>{RULES.map(([k, l]) => <label className="pr-on" key={k}><input type="checkbox" checked={r2[k] !== false} onChange={(e) => setRules({ ...r2, [k]: e.target.checked })} /><span>{l}</span></label>)}</fieldset>
      <fieldset className="pr-part"><legend>Billing after a school is won</legend><label className="pr-on"><input type="checkbox" checked={parts ?? !!q.data?.schedule} onChange={(e) => setParts(e.target.checked)} /><span>Bill the rest after the advance in the calendar's instalments, 40 : 30 : 20 in June, September and December. Each is a draft for Finance to check. A sale made after one of those months has passed gets one balance invoice instead.</span></label></fieldset>
    </div>
    <div className="df">{send.e ? <span className="err grow" role="alert">{send.e.message}</span> : <span className="grow" />}<button type="button" className="btn q x-cancel" onClick={close}>Cancel</button><button className="btn p" disabled={send.busy || !q.data}>Save</button></div>
  </form></Modal>;
}

/* ───────── on the deal's own panel */
export function DealSale({ deal }: { deal: Any }) {
  const q = useGet("/sales/deal/", deal.id, "/record"), k = useBoot().kinds.deal, send = useSend(), [form, setForm] = useState(false), [view, setView] = useState(""), [files, setFiles] = useState<string[]>([]), [all, setAll] = useState(false);
  const d: Any = q.data; if (!d) return null;
  const label = (id: string) => k.stages.find((s: Any) => s.id === id)?.label || id, papers: Any[] = d.agreements[deal.id] || [], p = d.proposal, history: Any[] = all ? d.history : d.history.slice(0, 4);
  return <>
    {d.sees.proposal && <Sect title="Proposal" act={p ? <button className="btn s" onClick={() => setView(p.id)}><FileText />Open</button> : d.can.propose && <button className="btn s" onClick={() => setForm(true)}><Plus />Make proposal</button>}>
      {p ? <p className="row wrap"><State s={p.stage} />{p.total != null && <b className="num">{inr(p.total)}</b>}<span className="sub">{p.key}, version {p.version}</span></p> : <p className="soft small">No proposal yet.</p>}
    </Sect>}
    {d.sees.agreement && <Sect title="Signed agreement">
      {papers.length ? <Files list={papers} /> : <p className="soft small">{d.rules.agreement ? "Needed before the school can be marked as signed." : "Not added."}</p>}
      {d.can.agreement && deal.stage !== "lost" && <><FileField key={papers.length} set={setFiles} label="Add the signed agreement" />{!!files.length && <button className="btn p s" disabled={send.busy} onClick={async () => { if (await send.run(`/sales/deal/${deal.id}/agreement`, { files }, "Agreement added")) setFiles([]); }}>Save agreement</button>}{send.e && <p className="err" role="alert">{send.e.message}</p>}</>}
    </Sect>}
    <Sect title="Stage history" n={d.history.length}>
      <ol className="pr-trail">{history.map((h: Any) => <li key={h.id}><b>{label(h.to_stage)}</b><span>{h.by_name || "HQ"}, {day(h.at)}, {new Date(h.at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })}</span>{h.note && <p>{h.note}</p>}</li>)}</ol>
      {d.history.length > 4 && <button className="btn q s" onClick={() => setAll(!all)}>{all ? "Show less" : "Show all"}</button>}
    </Sect>
    {form && <ProposalForm deal={deal} close={() => setForm(false)} />}{view && <ProposalView id={view} close={() => setView("")} />}
  </>;
}

/** A school's commercial papers in one place: make a proposal, follow its approval, and open what was sent before. */
export function Commercials({ d }: { d: Any }) {
  const b = useBoot(), go = useGo(), [view, setView] = useState(""), [form, setForm] = useState<Any | null>(null), proposals: Any[] = d.proposals || [], quotes: Any[] = d.quote || [];
  const mine = (x: Any) => b.me.ceo || x.owner_id === b.me.id || b.me.heads?.includes("SALES");
  const open: Any[] = (d.deal || []).filter((x: Any) => !["won", "lost"].includes(x.stage) && mine(x) && !proposals.some((p) => p.deal_id === x.id && p.stage !== "withdrawn"));
  if (!d.parts.includes("proposals")) return null;
  return <section className="sect"><header><h2>Proposals and quotes</h2><span className="n small">{proposals.length + quotes.length || ""}</span><span className="grow" />{open.map((x) => <button type="button" className="btn s" key={x.id} onClick={() => setForm(x)}><Plus />{open.length > 1 ? `Proposal for ${x.title}` : "Make proposal"}</button>)}</header>
    {proposals.length + quotes.length ? <div className="list">
      {proposals.map((x) => <button type="button" className="item go" key={x.id} onClick={() => setView(x.id)}><span className="grow trunc">Proposal {x.academic_year}, {x.pct ? `${x.pct}% discount` : "no discount"}</span>{x.total != null && <span className="num">{inr(x.total)}</span>}<State s={x.stage} /></button>)}
      {quotes.map((x) => <button type="button" className="item go" key={x.id} onClick={() => go(`?r=quote:${x.id}`)}><span className="grow trunc">Earlier quotation, {x.title}</span>{x.total != null && <span className="num">{inr(x.total)}</span>}<span className="sub">{x.stage}</span></button>)}
    </div> : <p className="soft small">{open.length ? "Nothing made for this school yet." : "Proposals appear here once a sale is open."}</p>}
    {form && <ProposalForm deal={{ id: form.id, students: form.students }} close={() => setForm(null)} />}{view && <ProposalView id={view} close={() => setView("")} />}
  </section>;
}
