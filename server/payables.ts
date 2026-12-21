// Money out as work queues: bills, claims and subscriptions. Posting to the ledger stays in finance.ts and flow.ts; this file adds the checks around it (the bill document, the payment proof, the same bill entered twice) and the lists the screens read.
import PDF from "pdfkit";
import { audit, setting, type Ctx } from "./ctx.ts"; import type { Q, Row } from "./db.ts"; import * as F from "./finance.ts"; import * as W from "./flow.ts"; import * as I from "./insight.ts";
import { addFile, fileReaders, filesOf } from "./files.ts"; import { seesMoney } from "./scope.ts"; import { Fail, addMonths, bad, denied, inr, isDate, isId, missing, monthName, monthStart, nice, onDay, today } from "./util.ts";

const money = (c: Ctx) => { if (!c.sys && !seesMoney(c.me)) throw denied("This is for Finance and the CEO."); };
/** A refusal that names the record already there, so the screen can show it and ask. */
export class Dupe extends Fail { more: Row; constructor(message: string, dupe: Row | null | undefined, field = "dupe") { super(409, message, field); this.more = { dupe: dupe ? { id: dupe.id, key: dupe.key, title: dupe.title } : null }; } }
// a payment proof is opened by the same people as the bill it settles
fileReaders.payment = async (_q, me) => seesMoney(me);
/** Ties files this person has just added to a bill or to one payment. The same rule as attach() in files.ts: only your own, and only ones not yet in use. */
async function tie(c: Ctx, ids: any, kind: "bill" | "payment", ref: string, field: string, need: string) {
  if (!Array.isArray(ids) || !ids.length) throw bad(need, field); if (ids.length > 5 || ids.some((x) => !isId(x))) throw bad("Add up to 5 files.", field);
  const r = await c.q("update file set kind=$3, ref_id=$4 where id=any($1::uuid[]) and uploaded_by=$2 and kind is null returning id, name", [ids, c.me.id, kind, ref]); if (r.length !== new Set(ids).size) throw bad("One of the files is no longer there. Add it again.", field); return r;
}

/* ───────── bills */
/** Open bills first, the soonest due on top; then paid and void, the newest first. */
export const bills = (q: Q) => q.q(`select b.*, v.name vendor, p.name by_name, a.name account_name, (select count(*) from file f where f.kind='bill' and f.ref_id=b.id)::int docs,
  (select count(*) from bill_payment x where x.bill_id=b.id and not exists(select 1 from file f where f.kind='payment' and f.ref_id=x.id))::int no_proof, (select max(x.on_date) from bill_payment x where x.bill_id=b.id) paid_on, (select coalesce(sum(x.amount+x.tds),0) from bill_payment x where x.bill_id=b.id and x.on_date>=$1)::bigint paid_month,
  (select json_build_object('id',f.id,'name',f.name,'mime',f.mime) from file f where f.kind='bill' and f.ref_id=b.id order by f.at, f.name limit 1) doc
  from bill b join vendor v on v.id=b.vendor_id join account a on a.code=b.account left join person p on p.id=b.created_by
  order by array_position(array['draft','waiting','approved','part_paid','paid','void'],b.stage), case when b.stage in ('paid','void') then null else b.due_on end, b.on_date desc, b.created_at desc limit 500`, [monthStart()]);
/** One bill with everything its page shows: payments with their proofs, where it came from, and one trail of who did what. */
export async function bill(q: Q, id: string) {
  const r: Row = await I.bill(q, id), pays = await q.q("select x.id, x.on_date, x.amount, x.tds, x.reference, p.name by_name, j.at from bill_payment x join journal j on j.id=x.journal_id left join person p on p.id=x.by_id where x.bill_id=$1 order by x.on_date, j.seq", [id]), proofs = await filesOf(q, "payment", pays.map((x) => x.id));
  const trail: Row[] = await q.q("select a.id, a.at, a.action, a.detail, p.name actor from audit a left join person p on p.id=a.actor_id where a.record_id=$1 and a.kind='bill' order by a.id", [id]);
  for (const x of pays) if (!trail.some((t) => t.action === "paid" && t.detail?.reference === x.reference)) trail.push({ id: "p" + x.id, at: x.at, action: "paid", detail: { amount: x.amount, reference: x.reference }, actor: x.by_name });   // a payment with no line in the audit trail still shows
  trail.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const other = (await q.one("select count(*)::int n, coalesce(sum(total-paid) filter (where stage in ('approved','part_paid')),0)::bigint owed from bill where vendor_id=$1 and id<>$2 and stage<>'void'", [r.vendor_id, id]))!;
  return { ...r, payments: pays.map((x) => ({ ...x, files: proofs[x.id] || [] })), trail, other, limit: await setting<number>(q, "limit"),
    approved_by_name: r.approved_by ? (await q.one("select name from person where id=$1", [r.approved_by]))?.name : null,
    source: r.po_id ? { kind: "po", ...(await q.one("select id, key from po where id=$1", [r.po_id])) } : r.subscription_id ? { kind: "subscription", ...(await q.one("select id, key, name from subscription where id=$1", [r.subscription_id])) } : null };
}
/** The same supplier and bill number is never entered twice. The same supplier, total and date is asked about once. */
async function twice(c: Ctx, b: Row) {
  if (!isId(b.vendor_id)) return; const ref = String(b.vendor_ref || "").trim(), total = Number(b.amount) + Number(b.gst || 0), on = isDate(b.on_date) ? b.on_date : today(), pick = "select id, key, title, total, on_date, vendor_ref from bill where vendor_id=$1 and stage<>'void'";
  const same = ref ? await c.one(`${pick} and vendor_ref=$2 limit 1`, [b.vendor_id, ref]) : null; if (same) throw new Dupe(`This looks like ${same.key}, ${same.title}: it has the same supplier and bill number ${ref}. A supplier's bill is entered once. Void ${same.key} first if it was wrong.`, same, "vendor_ref");
  if (b.confirm_dupe === true) return;
  const near = (ref && (await c.one(`${pick} and lower(btrim(vendor_ref))=lower($2) limit 1`, [b.vendor_id, ref]))) || (Number.isSafeInteger(total) ? await c.one(`${pick} and total=$2 and on_date=$3 order by created_at desc limit 1`, [b.vendor_id, total, on]) : null);
  if (near) throw new Dupe(`This looks like ${near.key}, ${near.title}: the same supplier, ${inr(near.total)}, dated ${nice(near.on_date)}. Add it only if it is a different bill.`, near);
}
export async function addBill(c: Ctx, b: Row) { money(c); await twice(c, b); return F.addBill(c, { ...b, account: b.account === "2050" ? "" : b.account, po_id: null, subscription_id: null }); }
const hasDoc = async (q: Q, id: string) => !!(await q.one("select 1 from file where kind='bill' and ref_id=$1 limit 1", [id]));
/** Nobody approves a bill they cannot read: the supplier's document has to be attached first. Who approves, and the CEO's limit, are decided in finance.ts as before. */
export async function approveBill(c: Ctx, id: string) { money(c); if (!isId(id) || !(await c.one("select 1 from bill where id=$1", [id]))) throw missing(); if (!c.sys && !(await hasDoc(c, id))) throw bad("Attach the supplier's bill first. A bill is approved against its document.", "files"); return F.approveBill(c, id); }
/** A payment is recorded with its bank reference and its proof together, or not at all. */
export async function payBill(c: Ctx, id: string, b: Row) {
  money(c); if (!isId(id)) throw missing(); if (!c.sys && (!Array.isArray(b.proof) || !b.proof.length)) throw bad("Attach the payment proof: the bank advice, UPI screenshot or receipt.", "proof");
  await F.payBill(c, id, b); const p = (await c.one("select id from bill_payment where bill_id=$1 and reference=$2", [id, String(b.reference).trim().slice(0, 300)]))!; if (Array.isArray(b.proof) && b.proof.length) await tie(c, b.proof, "payment", p.id, "proof", ""); return { id: p.id };
}
const open = async (c: Ctx, id: string) => { money(c); const r = isId(id) && (await c.one("select id, key, stage from bill where id=$1 for update", [id])); if (!r) throw missing(); return r; };
/** The bill document can be added at any time; it changes no amount. */
export async function addBillFiles(c: Ctx, id: string, ids: any) { const r = await open(c, id); if (r.stage === "void") throw bad("This bill is void."); const f = await tie(c, ids, "bill", id, "files", "Choose the bill document."); await audit(c, "added a document", "bill", id, r.key, { files: f.map((x) => x.name) }); c.touched.add("bill"); }
/** For payments recorded before proofs were asked for. */
export async function addProof(c: Ctx, payId: string, ids: any) { money(c); const p = isId(payId) && (await c.one("select x.id, x.reference, b.id bill_id, b.key from bill_payment x join bill b on b.id=x.bill_id where x.id=$1 for update of x", [payId])); if (!p) throw missing(); const f = await tie(c, ids, "payment", p.id, "proof", "Choose the payment proof."); await audit(c, "added payment proof", "bill", p.bill_id, p.key, { reference: p.reference, files: f.map((x) => x.name) }); c.touched.add("bill"); }
/** A remark sits in the trail. It never changes a posted amount. */
export async function remark(c: Ctx, id: string, body: any) { const r = await open(c, id), t = String(body ?? "").trim().slice(0, 500); if (t.length < 3) throw bad("Write the remark.", "body"); await audit(c, "remarked", "bill", id, r.key, { remark: t }); c.touched.add("bill"); }

/* ───────── claims */
/** What Finance works through, plus the claims still with a manager. Those show who, what and how much; the receipt opens once the manager has approved. */
export async function claims(q: Q, waiting = false) {
  const rows = (await W.claims(q)).map((r: Row) => ({ ...r, since: r.decided_at || r.created_at })); if (!waiting) return rows;
  const w = await q.q("select r.id, r.key, r.title, r.amount, r.stage, r.created_at, r.created_at since, r.account, r.requester_id, p.name who, a.name account_name, (select x.name from request_step s join person x on x.id=s.approver_id where s.request_id=r.id and s.decision is null order by s.seq limit 1) waiting_for, (select count(*) from file f where f.kind='request' and f.ref_id=r.id)::int receipts from request r join person p on p.id=r.requester_id left join account a on a.code=r.account where r.type='expense' and r.stage='waiting' order by r.created_at limit 200");
  return [...rows, ...w.map((r) => ({ ...r, files: [], detail: "" }))];
}

/* ───────── subscriptions */
const STEP: Record<string, number> = { Monthly: 1, Quarterly: 3 };
export const subscriptions = (q: Q) => q.q(`select s.*, v.name vendor, o.name owner, (select json_build_object('id',b.id,'key',b.key,'stage',b.stage,'on_date',b.on_date,'total',b.total) from bill b where b.subscription_id=s.id and b.stage<>'void' order by b.on_date desc, b.created_at desc limit 1) last_bill,
  (select count(*) from bill b where b.subscription_id=s.id and b.stage in ('draft','waiting'))::int to_check from subscription s left join vendor v on v.id=s.vendor_id left join person o on o.id=s.owner_id order by s.stage='ended', s.next_on, s.name limit 300`);
/** Records the coming renewal as a bill, linked to the subscription, and moves the renewal date on. It shares its once-only mark with the nightly job, so the same renewal is never billed twice. */
export async function renewalBill(c: Ctx, id: string, b: Row) {
  money(c); const s = isId(id) && (await c.one("select * from subscription where id=$1 for update", [id])); if (!s) throw missing(); if (s.stage !== "active") throw bad("This subscription has ended."); const vendor = s.vendor_id || b.vendor_id, on = s.next_on as string; if (b.for_on !== on) throw new Dupe(isDate(b.for_on) && b.for_on < on ? `The ${nice(b.for_on)} renewal of ${s.name} is already recorded as a bill.` : "This subscription changed a moment ago. Check its renewal date and try again.", isDate(b.for_on) && b.for_on < on ? await c.one("select id, key, title from bill where subscription_id=$1 and stage<>'void' order by on_date desc, created_at desc limit 1", [s.id]) : null); if (!isId(vendor)) throw bad("Choose the supplier this is paid to.", "vendor_id");
  const x = { vendor_id: vendor, title: String(b.title || "").trim() || `${s.name}, ${monthName(on)}`, account: b.account || "6100", dept: s.for_dept, vertical_id: s.vertical_id, amount: b.amount ?? s.amount, gst: b.gst || 0, on_date: isDate(b.on_date) ? b.on_date : on, due_on: isDate(b.due_on) ? b.due_on : on, vendor_ref: b.vendor_ref, files: b.files, recurring: true, confirm_dupe: b.confirm_dupe };
  await twice(c, x); if (!(await c.one("insert into job_run(name,key) values('subscription-bill',$1) on conflict do nothing returning 1", [`${s.id}:${on}`]))) throw new Dupe(`The ${nice(on)} renewal of ${s.name} is already recorded as a bill.`, await c.one("select id, key, title from bill where subscription_id=$1 and stage<>'void' order by on_date desc, created_at desc limit 1", [s.id]));
  const r = await F.addBill(c, { ...x, po_id: null, subscription_id: s.id }), next = onDay(addMonths(on, STEP[s.cycle] || 12), s.bill_day || +on.slice(8));
  await c.q("update subscription set next_on=$2, bill_day=coalesce(bill_day,$3), vendor_id=coalesce(vendor_id,$4), rev=rev+1, updated_at=hq_now() where id=$1", [s.id, next, +on.slice(8), vendor]); await audit(c, "recorded a renewal", "subscription", s.id, s.name, { bill: r.key, next_on: next }); c.touched.add("subscription"); return r;
}

/* ───────── sample workspace only */
const page = (lines: string[]) => new Promise<Buffer>((done) => { const d = new PDF({ size: "A5", margin: 36 }), parts: Buffer[] = []; d.on("data", (x) => parts.push(x)); d.on("end", () => done(Buffer.concat(parts))); d.font("Helvetica-Bold").fontSize(15).text(lines[0]); d.moveDown(0.6).font("Helvetica").fontSize(10); for (const l of lines.slice(1)) d.text(l.replace(/[^\x20-\x7e]/g, "-")); d.end(); });
/** Gives every sample bill a document and every sample payment a proof, so the sample workspace shows the pages as they are meant to look. Invented pages, marked as samples. */
export async function sampleDocs(c: Ctx) {
  const rs = (p: number) => "Rs. " + (p / 100).toLocaleString("en-IN"), put = async (name: string, kind: string, ref: string, lines: string[]) => { const f = await addFile(c, name, await page(lines)); await c.q("update file set kind=$2, ref_id=$3 where id=$1", [f.id, kind, ref]); };
  for (const b of await c.q("select b.*, v.name vendor from bill b join vendor v on v.id=b.vendor_id where b.sample and b.stage<>'draft' and not exists(select 1 from file f where f.kind='bill' and f.ref_id=b.id)")) await put(`${b.key} ${b.vendor}.pdf`, "bill", b.id, [b.vendor, "Sample bill, invented for the sample workspace", "", `Bill number: ${b.vendor_ref || b.key}`, `Date: ${nice(b.on_date)}    Due: ${nice(b.due_on)}`, "", b.title, `Amount: ${rs(b.amount)}`, `GST: ${rs(b.gst)}`, `Total: ${rs(b.total)}`]);
  for (const p of await c.q("select x.*, b.key, v.name vendor from bill_payment x join bill b on b.id=x.bill_id join vendor v on v.id=b.vendor_id where x.sample and not exists(select 1 from file f where f.kind='payment' and f.ref_id=x.id)")) await put(`Payment ${p.reference}.pdf`, "payment", p.id, ["Payment advice", "Sample proof, invented for the sample workspace", "", `Paid to: ${p.vendor}`, `For: ${p.key}`, `Date: ${nice(p.on_date)}`, `Reference: ${p.reference}`, `Amount: ${rs(p.amount)}`, ...(p.tds ? [`TDS kept back: ${rs(p.tds)}`] : [])]);
}
