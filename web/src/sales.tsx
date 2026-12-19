/// <reference types="vite/client" />
// What the Head of Sales decides, and where it shows: stage weights, each seller's target for the month, and why deals are lost.
import { useState } from "react"; import { api, big, month, refresh, s, toast, useBoot, useGet, type Any } from "./lib.tsx";
import { Empty, FormModal, Load, Sect } from "./ui.tsx"; import { Meter, Rank } from "./viz.tsx";
import "./sales.css";

const STAGES: [string, string][] = [["lead", "Lead"], ["qualified", "Qualified"], ["demo", "Demo"], ["proposal", "Proposal"], ["negotiation", "Negotiation"]];
const thisMonth = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 7);
export const runsSales = (b: Any) => !!b && (b.me.ceo || b.me.heads.includes("SALES"));
const meterTone = (st: string) => (st === "bad" ? "bad" : st === "warn" ? "warn" : "ok");

/* ───────── stage weights */
/** The Head of Sales sets how likely a deal at each stage is to be signed. */
export function WeightsForm({ close }: { close: () => void }) {
  const q = useGet("/sales/setup");
  return <Load q={q}>{(d) => <FormModal title="Stage weights" intro="The chance that a deal at each stage is signed. Likely sales on Results, Teams, Command and Ask are worked out from these. Each stage needs a higher chance than the one before." init={Object.fromEntries(STAGES.map(([k]) => [k, String(d.weights[k])]))} fields={Object.fromEntries(STAGES.map(([k, l]) => [k, { t: "pct", label: `${l} (%)`, req: true, hint: d.weights[k] !== d.defaults[k] ? `Started at ${d.defaults[k]}%` : undefined }]))} go="Save weights" close={close} send={async (v) => { await api("/sales/weights", v); refresh(["setting", "deal"]); toast("Stage weights saved. Likely sales are worked out again."); }} />}</Load>;
}
/** The button that opens the weights, for the Head of Sales and the CEO only. */
export function WeightsButton() { const b = useBoot(), [open, set] = useState(false); if (!runsSales(b)) return null; return <><button className="btn s" onClick={() => set(true)}>Stage weights</button>{open && <WeightsForm close={() => set(false)} />}</>; }

/* ───────── targets */
/** Sets one seller's target. Both empty removes it. */
export function TargetForm({ p, m = thisMonth(), close }: { p: Any; m?: string; close: () => void }) {
  return <FormModal title={`Target for ${p.name}`} init={{ month: m, amount: p.amount ?? null, schools: p.schools ?? null }} fields={{ month: { t: "month", label: "Month", req: true }, amount: { t: "money", label: "Sales won, before GST" }, schools: { t: "int", label: "Schools signed", hint: "Leave both empty to remove the target." } }} go="Save target" close={close} send={async (v) => { const r = await api("/sales/targets", { ...v, person_id: p.id }); refresh(["sales_target"]); toast(r?.removed ? `Target removed for ${p.name}` : `Target saved for ${p.name}`); }} />;
}
/** One target as a line and a meter: what was won against what was set. */
function Line({ label, got, of, pct, st, money }: { label: string; got: number; of: number; pct: number | null; st: string; money?: boolean }) {
  return <div className="sl-line"><span className="row"><span className="grow small">{label}</span><span className="small num soft">{money ? `${big(got)} of ${big(of)}` : `${got} of ${of}`}</span></span><Meter v={(pct || 0) / 100} t={meterTone(st)} label={`${label}: ${pct ?? 0}% of the target`} /></div>;
}
/** This month's target on My day, for the seller whose day it is. */
export function MyTarget({ person }: { person: string }) {
  const q = useGet("/sales/targets", `?person=${person}`), [edit, set] = useState(false);
  return <Load q={q} n={2}>{(d) => { const p = d.people[0]; if (!p) return null; const has = p.amount || p.schools;
    return <Sect title={`Target for ${month(d.month, true)}`} act={d.can ? <button className="btn s" onClick={() => set(true)}>{has ? "Change" : "Set target"}</button> : undefined}>{has ? <div className="list pad stack sl-target">{!!p.amount && <Line label="Sales won" got={p.won} of={p.amount} pct={p.pct} st={p.state} money />}{!!p.schools && <Line label="Schools signed" got={p.signed} of={p.schools} pct={p.schools_pct} st={p.amount ? "ok" : p.state} />}<span className="tiny faint">Set by {p.set_by}. Counts deals won this month.</span></div> : <div className="list"><Empty>No target for this month yet.</Empty></div>}{edit && <TargetForm p={p} m={d.month} close={() => set(false)} />}</Sect>; }}</Load>;
}
/** The whole team's targets for the month, keyed by person, for the Teams table. */
export const useTargets = () => { const q = useGet("/sales/targets"); return q.data as Any | undefined; };
/** A seller's target in the Teams table: the meter, and the head's button to set it. */
export function TargetCell({ t, can, set }: { t?: Any; can: boolean; set: () => void }) {
  const has = t && (t.amount || t.schools), pct = t?.amount ? t.pct : t?.schools_pct;
  return <span className="row sl-cell">{has ? <><span className="sl-meter"><Meter v={(pct || 0) / 100} t={meterTone(t.state)} label={`${pct ?? 0}% of the target`} /></span><span className="num small soft" title={t.amount ? `${big(t.won)} of ${big(t.amount)}` : `${t.signed} of ${t.schools} schools`}>{pct ?? 0}%</span></> : <span className="faint">None</span>}{can && <button className="btn q s" onClick={(e) => { e.stopPropagation(); set(); }}>{has ? "Change" : "Set"}</button>}</span>;
}
/** The team's target for the month in one line, above the Teams table. */
export function TeamTarget({ d }: { d?: Any }) {
  const t = d?.team; if (!t || (!t.amount && !t.schools)) return null; const pct = t.amount ? Math.round((100 * t.won) / t.amount) : Math.round((100 * t.signed) / t.schools);
  return <div className="sl-team"><span className="small">Team target for {month(d.month, true)}</span><span className="sl-meter wide"><Meter v={pct / 100} label={`${pct}% of the team target`} /></span><span className="small num soft">{t.amount ? `${big(t.won)} of ${big(t.amount)}` : ""}{t.amount && t.schools ? ", " : ""}{t.schools ? `${t.signed} of ${s(t.schools, "school")}` : ""}</span></div>;
}

/* ───────── lost deals */
/** Marking a deal lost: why, from a short list, and a note if it helps. */
export function LostForm({ deal, close }: { deal: Any; close: () => void }) {
  const q = useGet("/sales/setup");
  return <Load q={q} n={2}>{(d) => <FormModal title="Deal lost" intro={deal.title} fields={{ lost_reason: { t: "select", o: d.lost, label: "Why it was lost", req: true }, lost_note: { t: "long", label: "Note" } }} go="Mark as lost" bad close={close} send={async (v) => { await api(`/sales/deal/${deal.id}/lost`, { ...v, rev: deal.rev }); refresh(["deal"]); toast(`Marked as lost: ${v.lost_reason}`); }} />}</Load>;
}
/** Why deals were lost this year, for Results. */
export function WhyLost() {
  const q = useGet("/sales/lost");
  return <Load q={q} n={4}>{(d) => <Sect title="Why we lose" n={d.total ? `${s(d.total, "deal")} lost this year` : undefined}>{d.total ? <div className="list pad"><Rank unit="count" rows={d.rows.map((r: Any) => ({ id: r.reason, label: r.reason, v: r.n, sub: [`${Math.round((100 * r.n) / d.total)}%`, r.v ? big(r.v) : ""].filter(Boolean).join(", ") }))} />{!!d.notes.length && <div className="sl-notes">{d.notes.map((n: Any) => <p key={n.id} className="small"><b>{n.title}</b> <span className="soft">{n.reason}{n.owner ? `, ${n.owner}` : ""}.</span> {n.note}</p>)}</div>}</div> : <div className="list"><Empty>No deals lost this year.</Empty></div>}</Sect>}</Load>;
}
