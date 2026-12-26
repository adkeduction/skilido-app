// Logistics with Finance alongside (owner's earlier decisions): Finance clears a delivery before it is packed, and stock that is lost waits for Finance before it leaves the books.
import { audit, ceoId, headOf, loadMe, nextKey, notify, type Ctx, type Me } from "./ctx.ts";
import type { Q, Row } from "./db.ts";
import { post } from "./finance.ts";
import { stock } from "./flow.ts";
import { seesMoney } from "./scope.ts";
import { bad, denied, inr, isId, missing, today } from "./util.ts";

const ORDER = ["asked", "needed", "allocated", "packed", "sent", "arrived", "delivered"], PACKED = ORDER.indexOf("packed");
const money = (c: Ctx) => { if (c.sys || !seesMoney(c.me)) throw denied("The Head of Finance or the CEO decides this."); };
const finHead = async (q: Q) => (await q.one("select head_id from department where code='FIN'"))?.head_id as string | null;
/** Who Finance's decisions go to: the Head of Finance, or the CEO when there is none or when the Head of Finance asked. */
const decider = async (q: Q, asker?: string | null) => { const f = await finHead(q); return f && f !== asker ? f : ceoId(q); };
/** What the school owes past its due dates, after payments and credit notes. Finance sees it beside each delivery. */
export const overdue = async (q: Q, school: string) => Number((await q.one("select coalesce(sum(greatest(total-paid-credited,0)),0)::bigint v from invoice where school_id=$1 and stage in ('approved','sent','part_paid') and due_on<$2", [school, today()]))!.v);

/* ───────── Finance clears a delivery before it is packed */
/** Called by the delivery rules in flow.ts. Nothing reaches packed (or skips packing to sent) until Finance has cleared it, HQ's own moves included. */
export function finGate(r: Row, was: Row) {
  const from = ORDER.indexOf(was.stage), to = ORDER.indexOf(r.stage); if (from < 0 || from >= PACKED || to < PACKED) return;
  if (was.fin_state === "held") throw bad(`Finance is holding this${was.fin_note ? `: ${was.fin_note}` : "."} Ask Finance again once it is sorted.`);
  if (was.fin_state !== "cleared") throw bad("Finance hasn't cleared this yet. It can be packed once they do.");
}
/** Once stock is set aside, Finance is asked to clear it. */
export async function afterNeed(c: Ctx, r: Row) {
  if (r.stage !== "allocated" || r.fin_state) return; const s = await c.one("select name from school where id=$1", [r.school_id]), owe = await overdue(c, r.school_id);
  await notify(c, await decider(c), `Clear for packing: ${r.title}`, { detail: `${s?.name}. ${owe ? `${inr(owe)} overdue` : "Nothing overdue"}.`, href: "/requests", level: "act", self: true });
}
const lockNeed = async (c: Ctx, id: string) => { const r = isId(id) && (await c.one("select * from need where id=$1 for update", [id])); if (!r) throw missing(); return r; };
/** Finance clears a delivery for packing, or holds it with a reason. Either can change until it is packed. */
export async function financeNeed(c: Ctx, id: string, yes: boolean, note = "") {
  money(c); const r = await lockNeed(c, id), why = String(note || "").trim().slice(0, 500);
  if (!["needed", "allocated"].includes(r.stage)) throw bad(r.stage === "asked" ? "Logistics hasn't approved this yet." : r.stage === "cancelled" ? "This delivery was cancelled." : "This has already been packed.");
  if (yes && r.fin_state === "cleared") throw bad("This is already cleared.");
  if (!yes && why.length < 3) throw bad("Say why, so Logistics knows what to sort out.", "note");
  await c.q("update need set fin_state=$2, fin_by=$3, fin_at=hq_now(), fin_note=$4, rev=rev+1, updated_at=hq_now() where id=$1", [id, yes ? "cleared" : "held", c.me.id, why]);
  await audit(c, yes ? "finance cleared" : "finance held", "need", id, r.title, why ? { note: why } : null); c.touched.add("need");
  const s = await c.one("select name from school where id=$1", [r.school_id]), tell = new Set([r.owner_id, await headOf(c, "LOGI")].filter(Boolean));
  for (const p of tell) await notify(c, p, yes ? `Cleared by Finance: ${r.title}` : `Finance is holding: ${r.title}`, { detail: yes ? `${s?.name}. It can be packed.` : `${s?.name}. ${why}`, href: `?r=need:${id}`, level: yes ? "info" : "act" });
  return { fin_state: yes ? "cleared" : "held" };
}
/** Logistics has sorted out what Finance raised and asks again. */
export async function askAgain(c: Ctx, id: string) {
  if (c.sys || (!c.me.ceo && !c.me.depts.includes("LOGI"))) throw denied("This is for Logistics."); const r = await lockNeed(c, id);
  if (r.fin_state !== "held" || !["needed", "allocated"].includes(r.stage)) throw bad("Finance isn't holding this.");
  await c.q("update need set fin_state=null, fin_by=null, fin_at=null, fin_note='', rev=rev+1, updated_at=hq_now() where id=$1", [id]); await audit(c, "asked finance again", "need", id, r.title, { was: r.fin_note }); c.touched.add("need");
  await notify(c, await decider(c), `Asked again: ${r.title}`, { detail: `You held it: ${r.fin_note}. ${c.me.name} says it is sorted.`, href: "/requests", level: "act" });
}

/* ───────── stock that is lost waits for Finance */
const WHY: Record<string, string> = { damaged: "Damaged or lost", count: "Count came up short", written_off: "Write-off" };
/** Losses still waiting for Finance on one item, as a negative number. A count is measured against stock less these. */
export const pendingLoss = async (q: Q, item: string) => Number((await q.one("select coalesce(sum(qty),0)::int n from stock_ask where item_id=$1 and stage='waiting'", [item]))!.n);
/** Called by adjust() in flow.ts for damage, a short count or a write-off. Nothing moves yet. */
export async function askLoss(c: Ctx, x: { item: Row; reason: string; qty: number; counted: number | null; note: string }) {
  if (x.reason === "count" && (await c.one("select 1 from stock_ask where item_id=$1 and reason='count' and stage='waiting'", [x.item.id]))) throw bad("A count for this item is already waiting for Finance.", "qty");
  if (await c.one("select 1 from stock_ask where item_id=$1 and reason=$2 and qty=$3 and asked_by=$4 and note=$5 and stage='waiting'", [x.item.id, x.reason, x.qty, c.me.id, String(x.note || "").slice(0, 500)])) throw bad("You already asked about this and it is waiting for Finance.", "qty");
  const a = (await c.one("insert into stock_ask(key,item_id,reason,qty,counted,note,asked_by,sample) values($1,$2,$3,$4,$5,$6,$7,$8) returning *", [await nextKey(c, "SA"), x.item.id, x.reason, x.qty, x.counted, String(x.note || "").slice(0, 500), c.sys ? null : c.me.id, c.sample]))!;
  await audit(c, "asked to remove stock", "item", x.item.id, x.item.name, { qty: x.qty, reason: x.reason, ask: a.key }); c.touched.add("item");
  await notify(c, await decider(c, a.asked_by), `Approve: ${-x.qty} × ${x.item.name} ${x.reason === "written_off" ? "written off" : x.reason === "count" ? "short in the count" : "damaged or lost"}`, { detail: `Asked by ${c.sys ? "HQ" : c.me.name}${a.note ? `. ${a.note}` : ""}`, href: "/requests", level: "act" });
  return { pending: true, id: a.id, key: a.key };
}
/** Finance approves the loss, and only then does stock move and its value leave the books; or refuses it with a reason. */
export async function decideLoss(c: Ctx, id: string, yes: boolean, note = "") {
  money(c); const a = isId(id) && (await c.one("select * from stock_ask where id=$1 for update", [id])); if (!a) throw missing(); if (a.stage !== "waiting") throw bad("This was already decided.");
  if (a.asked_by === c.me.id) throw denied("You asked for this, so someone else in Finance approves it."); const why = String(note || "").trim().slice(0, 500); if (!yes && why.length < 3) throw bad("Say why, so they know what to check.", "note");
  const i = (await c.one("select * from item where id=$1 for update", [a.item_id]))!, label = `${-a.qty} × ${i.name}`;
  if (!yes) { await c.q("update stock_ask set stage='refused', decided_by=$2, decided_at=hq_now(), why=$3 where id=$1", [id, c.me.id, why]); await audit(c, "refused stock removal", "item", i.id, i.name, { qty: a.qty, reason: a.reason, why }); c.touched.add("item"); await notify(c, a.asked_by, `Not approved: ${label} ${WHY[a.reason].toLowerCase()}`, { detail: why, href: "/w/LOGI/item", level: "act" }); return { stage: "refused" }; }
  const s = await stock(c, i.id); if (s.on_hand + a.qty < s.held) throw bad(`Only ${Math.max(0, s.on_hand - s.held)} are free now, because the rest is set aside for schools. Ask Logistics to check again.`);
  const unit = s.on_hand > 0 ? Math.round(s.value / s.on_hand) : 0, v = unit * -a.qty;   // whole paise, at the average cost on the day it is approved
  const m = (await c.one("insert into move(item_id,qty,unit_cost,reason,note,by_id,sample) values($1,$2,$3,$4,$5,$6,$7) returning id", [i.id, a.qty, unit, a.reason, [a.note, `Approved by ${c.me.name}`].filter(Boolean).join(". ").slice(0, 600), a.asked_by, c.sample]))!;
  if (v) await post(c, today(), `Stock ${a.reason === "written_off" ? "written off" : a.reason}: ${i.name}`, "stock", i.id, [{ account: "5000", debit: v, vertical: i.vertical_id, dept: "LOGI" }, { account: "1200", credit: v }]);
  await c.q("update stock_ask set stage='approved', decided_by=$2, decided_at=hq_now(), why=$3, unit_cost=$4, value=$5, move_id=$6 where id=$1", [id, c.me.id, why, unit, v, m.id]);
  await audit(c, `stock ${a.reason}`, "item", i.id, i.name, { qty: a.qty, approved: true, ask: a.key, value: v }); c.touched.add("item");
  for (const p of new Set([a.asked_by, await headOf(c, "LOGI")].filter(Boolean))) await notify(c, p, `Approved: ${label} ${WHY[a.reason].toLowerCase()}`, { detail: v ? `${inr(v)} taken off the stock value.` : "", href: "/w/LOGI/moves" });
  const left = await stock(c, i.id), free = left.on_hand - left.held; if (i.reorder_at > 0 && free <= i.reorder_at && i.stage === "active") await notify(c, await headOf(c, "LOGI"), `Reorder ${i.name}: ${free} left`, { detail: `Reorder level is ${i.reorder_at}.`, href: "/w/LOGI/item", level: "warn", self: true, key: `low:${i.id}:${today().slice(0, 7)}` });
  return { stage: "approved", value: v };
}

/* ───────── what each side sees */
/** Rows for Finance's "To decide" list. Each says where to send the answer and what its two buttons do. */
export async function financeList(q: Q, me: Me): Promise<Row[]> {
  if (!seesMoney(me)) return []; const f = await finHead(q), mine = (asker?: string | null) => (f && f !== asker ? f === me.id : me.ceo); const out: Row[] = [];
  if (mine()) for (const r of await q.q("select n.*, s.name school, p.name who, coalesce((select sum(greatest(total-paid-credited,0)) from invoice v where v.school_id=n.school_id and v.stage in ('approved','sent','part_paid') and v.due_on<$1),0)::bigint owe from need n join school s on s.id=n.school_id left join person p on p.id=n.owner_id where n.stage in ('needed','allocated') and n.fin_state is null order by (n.stage='allocated') desc, n.needed_on", [today()]))
    out.push({ from: "needfin", id: r.id, title: `Clear for packing: ${r.title}`, who: r.who || "Logistics", detail: `${r.school}. ${Number(r.owe) ? `${inr(Number(r.owe))} overdue` : "Nothing overdue"}. ${r.stage === "allocated" ? "Set aside and ready to pack" : "Not set aside yet"}`, type: "need", act: `/need/${r.id}/finance`, yes: "Clear for packing", no: "Hold", ask: "Why it is on hold", said: ["Cleared", "On hold"], at: r.created_at });
  for (const a of await q.q("select a.*, i.name item, p.name who, coalesce((select round(sum(qty*unit_cost)/nullif(sum(qty),0)) from move where item_id=a.item_id),0)::bigint unit from stock_ask a join item i on i.id=a.item_id left join person p on p.id=a.asked_by where a.stage='waiting' order by a.asked_at"))
    if (a.asked_by !== me.id && mine(a.asked_by)) out.push({ from: "stockask", id: a.id, title: `${WHY[a.reason]}: ${-a.qty} × ${a.item}`, who: a.who || "HQ", detail: [a.reason === "count" ? `Counted ${a.counted}` : "", a.note, "Stock moves only once you approve"].filter(Boolean).join(". "), amount: Number(a.unit) * -a.qty || null, type: "stock", act: `/stock/ask/${a.id}/decide`, yes: "Approve", no: "Refuse", ask: "Why it is refused", said: ["Approved", "Refused"], at: a.asked_at });
  return out;
}
/** For the Deliveries and Stock pages: what is waiting for Finance and what Finance said lately. */
export async function financeDesk(q: Q, me: Me) {
  if (!me.ceo && !me.depts.includes("LOGI") && !me.depts.includes("OPS") && !seesMoney(me)) throw denied("This is for Logistics and Finance.");
  const needs = await q.q("select n.id, n.title, n.stage, n.fin_state, n.fin_note, n.fin_at, p.name fin_name from need n left join person p on p.id=n.fin_by where n.stage in ('needed','allocated') and (n.fin_state is null or n.fin_state='held') order by n.needed_on");
  const asks = await q.q("select a.id, a.key, a.asked_by, a.reason, a.qty, a.counted, a.note, a.stage, a.why, a.asked_at, a.decided_at, a.value, i.name item, p.name asked_name, d.name decided_name from stock_ask a join item i on i.id=a.item_id left join person p on p.id=a.asked_by left join person d on d.id=a.decided_by where a.stage='waiting' or a.decided_at>now()-interval '30 days' order by a.stage<>'waiting', coalesce(a.decided_at,a.asked_at) desc limit 60");
  const cost = me.ceo || me.heads.includes("LOGI") || seesMoney(me); if (!cost) for (const a of asks) a.value = null;
  return { me: me.id, waiting: needs.filter((n) => !n.fin_state).length, held: needs.filter((n) => n.fin_state === "held"), asks, can: { decide: seesMoney(me), again: me.ceo || me.depts.includes("LOGI") } };
}
/** Sample workspace only: lets one invented day include Finance's answer, through Finance's own rules. */
export async function asPerson<T>(c: Ctx, person: string, f: () => Promise<T>): Promise<T> { const was = c.me, sys = c.sys; c.me = (await loadMe(c, person))!; c.sys = false; try { return await f(); } finally { c.me = was; c.sys = sys; } }
