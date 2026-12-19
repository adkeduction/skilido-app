// Money in and money out, in four short steps, with the voucher worked out beside them as you type.
// GST is chosen as yes or no and a rate, never typed as a figure; TDS the same. The server checks that the figures agree with the rates.
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react"; import { api, ApiError, inr, iso, refresh, toast, useBoot, useGet, type Any } from "./lib.tsx";
import { Drawn, Field, Modal, pause, Seg, toPaise } from "./ui.tsx"; import { Files } from "./files.tsx";

export type Basis = "before" | "with" | "paid";
/** Whole paise in, whole paise out. `basis` says what the typed amount is: before GST, with GST, or what actually moved in the bank (after TDS). */
export function workOut(A: number, basis: Basis, g: number, t: number) {
  if (!(A > 0)) return null; let net: number, gst: number, tds: number;
  if (basis === "before") { net = A; gst = Math.round((net * g) / 100); tds = Math.round((net * t) / 100); }
  else if (basis === "with") { net = Math.round((A * 100) / (100 + g)); gst = A - net; tds = Math.round((net * t) / 100); }
  else { net = Math.round((A * 100) / (100 + g - t)); gst = Math.round((net * g) / 100); tds = net + gst - A; }
  const amount = net + gst; if (tds < 0 || tds >= amount || gst >= amount) return null; return { net, gst, tds, amount, bank: amount - tds };
}
const MODES = ["Bank transfer", "UPI", "Card", "Cheque"], KEY = "hq.entry", rateOk = (v: any) => v !== "" && v != null && Number(v) >= 0 && Number(v) < 100 && Math.round(Number(v) * 100) === Number(v) * 100;
const memo = (): Any => { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { return {}; } }, remember = (v: Any) => { try { localStorage.setItem(KEY, JSON.stringify({ ...memo(), ...v })); } catch { /* private window */ } };
const kinds = (b: Any, way: string): [string, string][] => b.accounts.filter((a: Any) => (way === "in" ? a.type === "income" || a.code === "3000" : (a.type === "expense" && !["5000", "6000"].includes(a.code)) || a.code === "1500" || a.code === "3000")).map((a: Any) => [a.code, a.code === "3000" ? (way === "in" ? "Owner put money in" : "Owner took money out") : a.code === "1500" ? "Equipment bought" : a.name]);

/** Yes or no, as two buttons that read as an answer. */
export const YesNo = ({ v, set, label }: { v: boolean; set: (v: boolean) => void; label: string }) => <div className="yn" role="radiogroup" aria-label={label}>{[[false, "No"], [true, "Yes"]].map(([k, l]) => <button key={String(k)} type="button" role="radio" aria-checked={v === k} onClick={() => set(k as boolean)}>{l as string}</button>)}</div>;
/** The rates this company has used, then a box for any other. */
export function Rate({ v, set, often, label, id, bad }: { v: string; set: (v: string) => void; often: number[]; label: string; id: string; bad?: boolean }) {
  const own = !often.includes(Number(v)); return <div className="rates" role="group" aria-label={label}>{often.map((r) => <button key={r} type="button" className="rchip" aria-pressed={Number(v) === r && v !== ""} onClick={() => set(String(r))}>{r}%</button>)}
    <label className={"rate-in" + (own && v !== "" ? " on" : "")}><span className="vh">{often.length ? "Another rate" : label}</span><input id={id} className="in num" inputMode="decimal" placeholder={often.length ? "Other" : "Rate"} aria-invalid={bad} value={own ? v : ""} onChange={(e) => set(e.target.value.replace(/[^\d.]/g, ""))} /><i aria-hidden>%</i></label></div>;
}

export function EntryForm({ way: first, r, close, bank }: { way: string; r?: Any; close: () => void; /** A bank statement line to record and match. */ bank?: Any }) {
  const b = useBoot(), help = useGet("/fin/entry-help").data as Any | undefined, m0 = useMemo(memo, []), ids = useRef(Math.random().toString(36).slice(2)).current, amountRef = useRef<HTMLInputElement>(null);
  const start = (w: string): Any => { const k = m0[w] || {}, acc = r ? r.account : k.account || null, per = (m0.per || {})[acc] || {};
    return r ? { way: w, account: r.account, party: r.party || "", on_date: r.on_date, amount: Math.abs(r.amount), basis: "with", gstOn: r.gst > 0, gst_rate: r.gst_rate != null ? String(Number(r.gst_rate)) : r.gst > 0 ? "" : "", tdsOn: r.tds > 0, tds_rate: r.tds_rate != null ? String(Number(r.tds_rate)) : "", mode: r.mode, reference: r.reference || "", note: r.note || "", dept: r.dept, school_id: r.school_id, vertical_id: r.vertical_id, campaign_id: r.campaign_id || null, files: [] }
      : bank ? { way: w, account: acc, party: "", on_date: bank.on_date, amount: Math.abs(bank.amount), basis: "with", gstOn: false, gst_rate: "", tdsOn: false, tds_rate: "", mode: k.mode || MODES[0], reference: bank.reference || "", note: bank.description || "", dept: k.dept || null, school_id: null, vertical_id: null, files: [] }
      : { way: w, account: acc, party: "", on_date: m0.on_date === iso() ? m0.on_date : iso(), amount: null, basis: per.basis || "with", gstOn: !!per.gstOn, gst_rate: per.gst_rate || "", tdsOn: !!per.tdsOn, tds_rate: per.tds_rate || "", mode: k.mode || MODES[0], reference: "", note: "", dept: k.dept || null, school_id: null, vertical_id: null, files: [] }; };
  const [v, setV] = useState<Any>(() => start(first)), [e, err] = useState<ApiError | null>(null), [busy, wait] = useState<false | "wait" | "good">(false), [more, showMore] = useState(!!r && !!(r.dept || r.school_id || r.vertical_id || r.campaign_id || r.note)), [n, count] = useState(0);
  // an entry saved before rates were kept has GST but no rate: keep its figures as they are until the person changes the money
  const [legacy, setLegacy] = useState(!!r && ((r.gst > 0 && r.gst_rate == null) || (r.tds > 0 && r.tds_rate == null)));
  const set = (k: string, x: any) => { setV((o: Any) => { let nv = { ...o, [k]: x }; if (k === "account" && !r) { const per = (memo().per || {})[x]; if (per) nv = { ...nv, basis: per.basis || nv.basis, gstOn: !!per.gstOn, gst_rate: per.gst_rate || "", tdsOn: !!per.tdsOn, tds_rate: per.tds_rate || "" }; } if (k === "way" && !r) nv = { ...start(x), amount: o.amount, party: o.party, on_date: o.on_date }; if (k === "gstOn" && x && !o.gst_rate) nv.gst_rate = String((help?.gst_rates?.length ? help.gst_rates : [18])[0]); if (k === "tdsOn" && x && !o.tds_rate && help?.tds_rates?.length) nv.tds_rate = String(help.tds_rates[0]); if (bank && k === "tdsOn") nv.basis = x ? "paid" : "with"; return nv; }); if (["amount", "basis", "gstOn", "gst_rate", "tdsOn", "tds_rate"].includes(k)) setLegacy(false); if (e?.field === k || (e?.field === "gst" && k.startsWith("gst")) || (e?.field === "tds" && k.startsWith("tds"))) err(null); };
  const out = v.way === "out", owner = v.account === "3000", g = v.gstOn && !owner ? Number(v.gst_rate) : 0, t = v.tdsOn && !owner ? Number(v.tds_rate) : 0, rated = (!v.gstOn || owner || rateOk(v.gst_rate)) && (!v.tdsOn || owner || rateOk(v.tds_rate));
  const x = legacy && r ? { net: r.amount - r.gst, gst: r.gst, tds: r.tds, amount: Math.abs(r.amount), bank: Math.abs(r.amount) - r.tds } : rated ? workOut(Number(v.amount) || 0, v.tdsOn || v.basis !== "paid" ? v.basis : "with", g, t) : null;
  const gstRates: number[] = help?.gst_rates?.length ? help.gst_rates : [18], tdsRates: number[] = help?.tds_rates || [], opts = kinds(b, v.way);
  useEffect(() => { if (!v.tdsOn && v.basis === "paid") set("basis", "with"); }, [v.tdsOn]);
  const fieldErr = (k: string) => (e?.field === k ? e.message : undefined), bankWord = out ? "Paid out" : "Received";
  const submit = async (ev: FormEvent, again = false) => { ev.preventDefault(); if (busy) return;
    const miss = !v.account ? ["account", out ? "Choose what it was spent on." : "Choose what the money was for."] : !(Number(v.amount) > 0) ? ["amount", "Enter the amount."] : v.gstOn && !owner && !rateOk(v.gst_rate) ? ["gst_rate", "Choose the GST rate."] : v.tdsOn && !owner && !rateOk(v.tds_rate) ? ["tds_rate", "Choose the TDS rate."] : !x ? ["amount", "These figures don't work out. Check the amount and rates."] : null;
    if (miss) return err(new ApiError(400, miss[1], miss[0]));
    const body: Any = { way: v.way, account: v.account, party: v.party, on_date: v.on_date, mode: v.mode, reference: v.reference, note: v.note, dept: v.dept || null, school_id: v.school_id || null, vertical_id: v.vertical_id || null, campaign_id: out ? v.campaign_id || null : null, files: v.files, amount: x!.amount, gst: x!.gst, tds: x!.tds, ...(bank ? { bank_txn_id: bank.id } : {}), gst_rate: legacy || !g ? null : g, tds_rate: legacy || !t ? null : t };
    wait("wait"); err(null);
    try { const saved = await api(r ? "/fin/entries/" + r.id : "/fin/entries", r ? { ...body, rev: r.rev } : body, r ? "PATCH" : undefined);
      if (!r) remember({ on_date: v.on_date, [v.way]: { account: v.account, mode: v.mode, dept: v.dept }, per: { ...(memo().per || {}), [v.account]: { basis: v.basis, gstOn: v.gstOn, gst_rate: v.gst_rate, tdsOn: v.tdsOn, tds_rate: v.tds_rate } } });
      refresh(); toast(r ? "Saved" : `${saved?.key || "Entry"} recorded: ${out ? "paid out" : "received"} ${inr(x!.bank, x!.bank % 100 !== 0)}`); wait("good"); await pause(240);
      if (again) { wait(false); count(n + 1); setV((o: Any) => ({ ...o, amount: null, party: "", reference: "", note: "", files: [] })); amountRef.current?.focus(); } else close();
    } catch (z) { err(z as ApiError); wait(false); } };
  const step = (no: number, title: string, body: React.ReactNode, done?: boolean) => <section className={"vx-step" + (done ? " done" : "")} aria-labelledby={`${ids}s${no}`}><h3 id={`${ids}s${no}`}><span className="vx-no" aria-hidden>{no}</span>{title}</h3>{body}</section>;
  const money = (p: number) => inr(p, p % 100 !== 0), F = (k: string, f: Any) => <Field f={f} v={v[k]} set={(n2) => set(k, n2)} bad={fieldErr(k)} />;
  return <Modal title={r ? `${r.key}, ${out ? "money out" : "money in"}` : bank ? `Record this ${out ? "payment" : "receipt"}` : out ? "Money out" : "Money in"} close={close} cls="vx-dlg">
    <form className="vx" onSubmit={(ev) => submit(ev)} noValidate>
      <div className="vx-steps db">
        {(r?.files?.length ?? 0) > 0 && <div className="soft vx-files"><Files list={r!.files} /></div>}
        {step(1, out ? "What was paid" : "What came in", <div className="form">
          {bank && <p className="small soft field w">From the bank statement: {bank.description}, {inr(Math.abs(bank.amount), Math.abs(bank.amount) % 100 !== 0)} {bank.amount > 0 ? "in" : "out"}. It is matched to this line when recorded.</p>}{!r && !bank && <div className="field w"><Seg label="Money in or out" v={v.way} o={[["in", "Money in"], ["out", "Money out"]]} set={(w) => set("way", w)} /></div>}
          {F("account", { t: "select", label: out ? "Spent on" : "For", req: true, o: opts })}
          <div className="field"><label htmlFor={`${ids}party`}><span className="small soft">{out ? "Paid to" : "Received from"}<span className="faint"> (optional)</span></span></label><input id={`${ids}party`} className="in" list={`${ids}parties`} autoComplete="off" value={v.party} onChange={(ev) => set("party", ev.target.value)} /><datalist id={`${ids}parties`}>{(help?.parties || []).map((p: string) => <option key={p} value={p} />)}</datalist></div>
          {F("on_date", { t: "date", label: "Date", req: true })}
        </div>, !!v.account)}
        {step(2, "Amount and GST", <div className="form">
          <div className="field w"><span className="small soft" id={`${ids}gq`}>Is there GST?</span><YesNo label="Is there GST?" v={v.gstOn && !owner} set={(y) => set("gstOn", y)} />{owner && <span className="tiny faint">Money the owner puts in or takes out has no GST.</span>}</div>
          {v.gstOn && !owner && <div className="field w"><span className="small soft">GST rate</span><Rate id={`${ids}gr`} label="GST rate" v={v.gst_rate} set={(s) => set("gst_rate", s)} often={gstRates} bad={!!fieldErr("gst_rate")} />{fieldErr("gst_rate") && <span className="err" role="alert">{fieldErr("gst_rate")}</span>}</div>}
          {(v.gstOn || v.tdsOn) && !owner && <div className="field w"><span className="small soft">The amount you have is</span><Seg label="The amount you have is" v={v.basis} o={[...(v.gstOn ? [["before", "Before GST"], ["with", "With GST"]] : [["with", "The bill"]]), ...(v.tdsOn ? [["paid", out ? "What we paid" : "What we got"]] : [])] as [string, string][]} set={(s) => set("basis", s)} /></div>}
          <div className="field w"><label htmlFor={`${ids}amt`}><span className="small soft">Amount</span></label><div className="money-in"><i aria-hidden>₹</i><MoneyBox id={`${ids}amt`} inputRef={amountRef} v={v.amount} set={(p) => set("amount", p)} bad={!!fieldErr("amount") || fieldErr("gst") != null} auto={!r} /></div>{(fieldErr("amount") || fieldErr("gst")) && <span className="err" role="alert">{fieldErr("amount") || fieldErr("gst")}</span>}</div>
        </div>, Number(v.amount) > 0)}
        {step(3, "TDS", <div className="form">
          <div className="field w"><span className="small soft">{out ? "Did we keep back TDS?" : "Did they keep back TDS?"}</span><YesNo label={out ? "Did we keep back TDS?" : "Did they keep back TDS?"} v={v.tdsOn && !owner} set={(y) => set("tdsOn", y)} /><span className="tiny faint">{out ? "TDS kept back is owed to the government." : "TDS they kept back is claimed against our tax."}</span></div>
          {v.tdsOn && !owner && <div className="field w"><span className="small soft">TDS rate, on the amount before GST</span><Rate id={`${ids}tr`} label="TDS rate" v={v.tds_rate} set={(s) => set("tds_rate", s)} often={tdsRates} bad={!!fieldErr("tds_rate") || !!fieldErr("tds")} />{(fieldErr("tds_rate") || fieldErr("tds")) && <span className="err" role="alert">{fieldErr("tds_rate") || fieldErr("tds")}</span>}</div>}
        </div>)}
        {step(4, "How it moved", <div className="form">
          {F("mode", { t: "select", label: "How", req: true, o: MODES })}
          {F("reference", { t: "text", label: "Bank or UPI reference" })}
          {F("files", { t: "files", label: r?.files?.length ? "Add another file" : "Receipt or bill", big: true })}
          {more ? <>{F("dept", { t: "select", label: "Department", o: b.depts.map((d: Any) => [d.code, d.name]) })}{F("school_id", { t: "ref", ref: "school", label: "School" })}{F("vertical_id", { t: "ref", ref: "vertical", label: "Vertical" })}{out && F("campaign_id", { t: "ref", ref: "campaign", label: "Campaign" })}{F("note", { t: "text", label: "Note", big: true })}</>
            : <div className="field w"><button type="button" className="btn q s vx-more" onClick={() => showMore(true)}>Add department, school or note</button></div>}
        </div>)}
      </div>
      <aside className={"vx-voucher" + (out ? "" : " in")} aria-live="polite" aria-label="Voucher">
        <div className="vx-head"><span>{out ? "Money out" : "Money in"}</span>{n > 0 && <span className="pill t-good">{n} added</span>}</div>
        <dl className="vx-lines">
          {v.gstOn && !owner && <><dt>Before GST</dt><dd className="num">{x ? money(x.net) : "–"}</dd><dt>GST{g ? ` ${g}%` : ""}</dt><dd className="num">{x ? money(x.gst) : "–"}</dd></>}
          <dt>{v.gstOn && !owner ? "Bill total" : "Amount"}</dt><dd className="num">{x ? money(x.amount) : "–"}</dd>
          {v.tdsOn && !owner && <><dt>TDS{t ? ` ${t}%` : ""} {out ? "kept back" : "kept by them"}</dt><dd className="num">{x ? "−" + money(x.tds) : "–"}</dd></>}
        </dl>
        <div className="vx-total"><span>{bankWord}</span><b className="num">{x ? money(x.bank) : "₹0"}</b></div>
        <p className="tiny vx-note">{x ? (out ? "The bank goes down by this." : "The bank goes up by this.") + (x.tds ? ` ${money(x.tds)} ${out ? "is owed to the government" : "is ours to claim"}.` : "") : "Type the amount to see the voucher."}</p>
      </aside>
      <div className="df vx-foot">{e && !["account", "amount", "gst", "gst_rate", "tds", "tds_rate", "on_date", "mode", "reference", "dept", "school_id", "vertical_id", "campaign_id", "note", "files"].includes(e.field || "") && <span className="err grow" role="alert">{e.message}</span>}
        <button type="button" className="btn vx-cancel" onClick={close}>Cancel</button>
        {!r && !bank && <button type="button" className="btn" disabled={!!busy} onClick={(ev) => submit(ev as any, true)}>Record and add another</button>}
        <button className={`btn p do ${busy === "good" ? "good" : busy ? "busy" : ""}`} aria-busy={busy === "wait" || undefined}><span className="dl">{r ? "Save" : "Record"}</span><span className="di" aria-hidden>{busy === "good" ? <Drawn /> : busy ? <i className="spin" /> : null}</span></button></div>
    </form>
  </Modal>;
}
/** The amount box keeps what was typed, commas and all, and hands paise upwards. */
function MoneyBox({ id, v, set, bad, auto, inputRef }: { id: string; v: number | null; set: (p: number | null) => void; bad?: boolean; auto?: boolean; inputRef: React.RefObject<HTMLInputElement | null> }) {
  const [t, type] = useState(v ? String(v / 100) : ""); useEffect(() => { if (v == null) type(""); }, [v]);
  return <input ref={inputRef} id={id} className="in num" inputMode="decimal" autoComplete="off" aria-invalid={bad} autoFocus={auto} value={t} onChange={(e) => { type(e.target.value); const p = toPaise(e.target.value); set(typeof p === "number" ? p : null); }} onBlur={() => { const p = toPaise(t); if (typeof p === "number") type((p / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })); }} />;
}

/** Money against an invoice (in) or a bill (out), with the same TDS question as the cash book. `base` is the part of what is due before GST, which TDS is worked on. */
export function SettleForm({ side, title, intro, due, base, modes, close, send }: { side: "in" | "out"; title: string; intro?: string; due: number; base: number; modes?: string[]; close: () => void; send: (v: Any) => Promise<any> }) {
  const help = useGet("/fin/entry-help").data as Any | undefined, ids = useRef(Math.random().toString(36).slice(2)).current, amountRef = useRef<HTMLInputElement>(null);
  const [v, setV] = useState<Any>({ tdsOn: false, tds_rate: "", amount: due, on_date: iso(), reference: "", mode: modes?.[0] }), [e, err] = useState<ApiError | null>(null), [busy, wait] = useState<false | "wait" | "good">(false);
  const set = (k: string, x: any) => setV((o: Any) => { const n: Any = { ...o, [k]: x }; if (k === "tdsOn" && x && !o.tds_rate && help?.tds_rates?.length) n.tds_rate = String(help.tds_rates[0]); const r = Number(n.tds_rate), t = n.tdsOn && rateOk(n.tds_rate) ? Math.round((base * r) / 100) : 0; if (k === "tdsOn" || k === "tds_rate") n.amount = due - t; if (e?.field === k || (e?.field === "amount" && k === "amount")) err(null); return n; });
  const tds = v.tdsOn && rateOk(v.tds_rate) ? Math.round((base * Number(v.tds_rate)) / 100) : 0, money = (p: number) => inr(p, p % 100 !== 0), fe = (k: string) => (e?.field === k ? e.message : undefined);
  const submit = async (ev: FormEvent) => { ev.preventDefault(); if (busy) return; if (v.tdsOn && !rateOk(v.tds_rate)) return err(new ApiError(400, "Choose the TDS rate.", "tds_rate")); if (!(Number(v.amount) > 0)) return err(new ApiError(400, "Enter the amount.", "amount")); if (!String(v.reference).trim()) return err(new ApiError(400, "The bank or UPI reference is needed.", "reference"));
    wait("wait"); err(null); try { await send({ amount: v.amount, tds, on_date: v.on_date, reference: v.reference, ...(modes ? { mode: v.mode } : {}) }); wait("good"); await pause(240); close(); } catch (z) { err(z as ApiError); wait(false); } };
  return <Modal title={title} close={close}><form onSubmit={submit} noValidate><div className="db">{intro && <p className="soft" style={{ marginBottom: 14 }}>{intro}</p>}<div className="form">
    <div className="field w"><span className="small soft">{side === "in" ? "Did they keep back TDS?" : "Did we keep back TDS?"}</span><YesNo label="TDS" v={v.tdsOn} set={(y) => set("tdsOn", y)} /></div>
    {v.tdsOn && <div className="field w"><span className="small soft">TDS rate, on {money(base)} before GST</span><Rate id={`${ids}r`} label="TDS rate" v={v.tds_rate} set={(s) => set("tds_rate", s)} often={help?.tds_rates || []} bad={!!fe("tds_rate")} />{fe("tds_rate") && <span className="err" role="alert">{fe("tds_rate")}</span>}</div>}
    <div className="field w"><label htmlFor={`${ids}a`}><span className="small soft">{side === "in" ? "Received in the bank" : "Paid from the bank"}</span></label><div className="money-in"><i aria-hidden>₹</i><MoneyBox key={v.tdsOn + v.tds_rate} id={`${ids}a`} inputRef={amountRef} v={v.amount} set={(p) => set("amount", p)} bad={!!fe("amount")} auto /></div>{fe("amount") ? <span className="err" role="alert">{fe("amount")}</span> : <span className="tiny faint num">{tds ? `${money(Number(v.amount) || 0)} in the bank and ${money(tds)} TDS settle ${money((Number(v.amount) || 0) + tds)} of ${money(due)}.` : `${money(due)} is due.`}</span>}</div>
    <Field f={{ t: "date", label: "Date", req: true }} v={v.on_date} set={(x) => set("on_date", x)} bad={fe("on_date")} />
    <Field f={{ t: "text", label: "Bank or UPI reference", req: true }} v={v.reference} set={(x) => set("reference", x)} bad={fe("reference")} />
    {modes && <Field f={{ t: "select", label: "How", req: true, o: modes }} v={v.mode} set={(x) => set("mode", x)} bad={fe("mode")} />}
  </div></div><div className="df">{e && !["amount", "tds", "tds_rate", "on_date", "reference", "mode"].includes(e.field || "") && <span className="err grow" role="alert">{e.message}</span>}<button type="button" className="btn" onClick={close}>Cancel</button><button className={`btn p do ${busy === "good" ? "good" : busy ? "busy" : ""}`} aria-busy={busy === "wait" || undefined}><span className="dl">Record payment</span><span className="di" aria-hidden>{busy === "good" ? <Drawn /> : busy ? <i className="spin" /> : null}</span></button></div></form></Modal>;
}
