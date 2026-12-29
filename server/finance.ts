import { halfDays, lateCount } from "./punch.ts";
// Finance. Everything here ends in `post()`: one balanced ledger entry. Reports only ever read the ledger.
import { audit, ceoId, headOf, nextKey, notify, setting, type Ctx } from "./ctx.ts";
import type { Q, Row } from "./db.ts";
import { seesMoney } from "./scope.ts";
import { cleanGstin, gstinProblem, stateCode } from "./gst.ts"; import { addDays, addMonths, bad, days, denied, Fail, fyLabel, fyStart, inr, isDate, isId, missing, monthEnd, monthName, monthStart, nice, now, span, today } from "./util.ts";
import { freeAuto, startIfPaid, tickAuto } from "./flow.ts";
import { createHash } from "node:crypto"; import { attach } from "./files.ts";

export type Line = { account: string; debit?: number; credit?: number; school?: string | null; product?: string | null; vertical?: string | null; dept?: string | null; recurring?: boolean };
const money = (c: Ctx) => { if (!c.sys && !seesMoney(c.me)) throw denied("This is for Finance and the CEO."); };
const amt = (v: any, label = "Amount") => { const n = Number(v); if (!Number.isSafeInteger(n) || n <= 0) throw bad(`${label} should be more than zero.`, "amount"); return n; };
const day = (v: any, label = "Date") => { if (!isDate(v)) throw bad(`${label} isn't a valid date.`, "on_date"); return v as string; };
const text = (v: any, label: string, f: string) => { const s = String(v ?? "").trim(); if (!s) throw bad(`${label} is needed.`, f); return s.slice(0, 300); };

export async function post(c: Ctx, on: string, memo: string, source: string, sourceId: string | null, lines: Line[], reverses: string | null = null): Promise<string> {
  const use = lines.filter((l) => (l.debit || 0) !== 0 || (l.credit || 0) !== 0), d = use.reduce((s, l) => s + (l.debit || 0) - (l.credit || 0), 0); if (d !== 0 || !use.length) throw new Fail(500, "This entry doesn't balance, so nothing was recorded.");
  const closed = await setting<string>(c, "books_closed_to"); if (closed && on <= closed) throw bad(`The books are closed up to ${nice(closed)}. Use a later date.`, "on_date");
  if (on > today()) throw bad("The date can't be in the future.", "on_date");
  const j = (await c.one("insert into journal(on_date,memo,source,source_id,reverses,created_by,sample) values($1,$2,$3,$4,$5,$6,$7) returning id", [on, memo, source, sourceId, reverses, c.sys ? null : c.me.id, c.sample]))!.id;
  for (const l of use) await c.q("insert into journal_line(journal_id,account,debit,credit,school_id,product_id,vertical_id,dept,recurring) values($1,$2,$3,$4,$5,$6,$7,$8,$9)", [j, l.account, l.debit || 0, l.credit || 0, l.school || null, l.product || null, l.vertical || null, l.dept || null, !!l.recurring]);
  c.touched.add("ledger"); return j;
}
/** The day to record something that belongs to an earlier date: that date while its books are open, otherwise today. */
export const openDay = async (c: Ctx, on: string) => { const closed = await setting<string>(c, "books_closed_to"); return on > today() || (closed && on <= closed) ? today() : on; };
export async function reverse(c: Ctx, journalId: string, memo: string, on = today()) { const l = await c.q("select * from journal_line where journal_id=$1", [journalId]), j = (await c.one("select * from journal where id=$1", [journalId]))!;
  return post(c, on, memo, j.source, j.source_id, l.map((x) => ({ account: x.account, debit: x.credit, credit: x.debit, school: x.school_id, product: x.product_id, vertical: x.vertical_id, dept: x.dept, recurring: x.recurring })), journalId); }

/* ───────── invoices */
export type Company = { name: string; address: string; gstin: string; state: string; email: string; phone: string; prefix: string; bank: string; terms_days: number };
export function taxes(lines: { qty: number; rate: number; gst_pct: number }[], sameState: boolean) {
  let subtotal = 0, cgst = 0, sgst = 0, igst = 0; const amounts = lines.map((l) => Math.round(l.qty * l.rate));
  lines.forEach((l, i) => { subtotal += amounts[i]; if (sameState) { const h = Math.round((amounts[i] * l.gst_pct) / 200); cgst += h; sgst += h; } else igst += Math.round((amounts[i] * l.gst_pct) / 100); });
  return { amounts, subtotal, cgst, sgst, igst, total: subtotal + cgst + sgst + igst };
}
const norm = (s: string) => (s || "").trim().toLowerCase();
/** CGST + SGST when the place of supply is our own state, IGST otherwise. The state code comes from a GSTIN first, then from the state's name. A buyer whose state isn't known is taken as local, as before. */
export function supply(co: Company, gstin: string, state: string) { const ours = stateCode(co.gstin, co.state), theirs = stateCode(gstin, state); return { place: theirs, same: !theirs || !ours ? !state || norm(state) === norm(co.state) : theirs === ours }; }
export async function saveInvoice(c: Ctx, b: Row, id?: string, extra: Row = {}): Promise<Row> {
  money(c); const was = id ? await c.one("select * from invoice where id=$1 for update", [id]) : null; if (id && !was) throw missing();
  if (was && was.stage !== "draft") throw bad("An approved invoice can't be edited. Void it and raise a new one."); if (was && b.rev != null && b.rev !== was.rev) throw new Fail(409, "Someone else changed this invoice a moment ago.");
  const school = b.school_id ? await c.one("select * from school where id=$1", [isId(b.school_id) ? b.school_id : null]) : null; if (b.school_id && !school) throw bad("Choose a school.", "school_id");
  const co = await setting<Company>(c, "company"), raw = Array.isArray(b.lines) && b.lines.every((l: any) => l && typeof l === "object") ? b.lines : [], lines = raw.map((l: Row) => ({ description: text(l.description, "A description on every line", "lines"), hsn: String(l.hsn || "").slice(0, 12), qty: Number(l.qty), rate: Number(l.rate), gst_pct: Number(l.gst_pct ?? 18), product_id: l.product_id || null }));
  if (!lines.length) throw bad("Add at least one line.", "lines"); for (const l of lines) if (!(l.qty > 0) || !Number.isSafeInteger(l.rate) || l.rate < 0 || !(l.gst_pct >= 0 && l.gst_pct <= 100)) throw bad("Check the quantity, rate and GST on each line.", "lines");
  const f: Row = { school_id: school?.id || null, deal_id: b.deal_id || was?.deal_id || null, bill_to: text(b.bill_to || school?.name, "Who to bill", "bill_to"), address: b.address ?? school?.address ?? "", gstin: b.gstin ?? school?.gstin ?? "", state: b.state ?? school?.state ?? "", email: b.email ?? school?.email ?? "", due_on: b.due_on ? day(b.due_on, "Due date") : null, note: String(b.note || "").slice(0, 1000) };
  for (const x of ["address", "gstin", "state", "email"]) f[x] ||= ""; f.gstin = cleanGstin(f.gstin); const wrong = gstinProblem(f.gstin, f.state); if (wrong) throw bad(wrong, "gstin");
  const where = supply(co, f.gstin, f.state); f.place_of_supply = where.place; if (extra.of_invoice) Object.assign(f, { kind: "debit_note", of_invoice: extra.of_invoice });
  const t = taxes(lines, where.same); if (!t.total) throw bad("The invoice total can't be zero.", "lines"); Object.assign(f, { subtotal: t.subtotal, cgst: t.cgst, sgst: t.sgst, igst: t.igst, total: t.total });
  if (c.sys && b.part) f.part = b.part; const cols = Object.keys(f), v = cols.map((x) => f[x]); let r: Row;
  if (was) { r = (await c.one(`update invoice set ${cols.map((x, i) => `${x}=$${i + 2}`).join(",")}, created_by=$${cols.length + 2}, auto=false, rev=rev+1, updated_at=hq_now() where id=$1 returning *`, [was.id, ...v, c.sys ? null : c.me.id]))!; await c.q("delete from invoice_line where invoice_id=$1", [was.id]); }
  else r = (await c.one(`insert into invoice(${cols.join(",")},auto,created_by,sample) values(${cols.map((_, i) => `$${i + 1}`).join(",")},$${cols.length + 1},$${cols.length + 2},$${cols.length + 3}) returning *`, [...v, c.sys, c.sys ? null : c.me.id, c.sample]))!;
  for (const [i, l] of lines.entries()) await c.q("insert into invoice_line(invoice_id,pos,description,hsn,qty,rate,gst_pct,product_id,amount) values($1,$2,$3,$4,$5,$6,$7,$8,$9)", [r.id, i, l.description, l.hsn, l.qty, l.rate, l.gst_pct, l.product_id, t.amounts[i]]);
  await audit(c, was ? "changed" : "added", "invoice", r.id, `Invoice for ${r.bill_to}`, { total: r.total }); c.touched.add("invoice"); return r;
}
/** A bank or UPI reference names one movement of the bank, so it is recorded once on each side: money in (receipts, entries in) or money out (bill payments, entries out). */
export async function usedRef(c: Ctx, ref: string, side: "in" | "out", not: string | null = null, doc: string | null = null): Promise<string | null> {
  const k = String(ref || "").trim().toLowerCase(); if (!k) return null;
  const hit = side === "in" ? await c.one("select 'invoice '||coalesce(i.number,'') what from receipt r join invoice i on i.id=r.invoice_id where lower(btrim(r.reference))=$1 and ($3::uuid is null or r.invoice_id<>$3) union all select 'entry '||key from entry where way='in' and voided_at is null and lower(btrim(reference))=$1 and ($2::uuid is null or id<>$2) limit 1", [k, not, doc])
    : await c.one("select 'bill '||b.key what from bill_payment p join bill b on b.id=p.bill_id where lower(btrim(p.reference))=$1 and ($3::uuid is null or p.bill_id<>$3) union all select 'entry '||key from entry where way='out' and voided_at is null and lower(btrim(reference))=$1 and ($2::uuid is null or id<>$2) limit 1", [k, not, doc]);
  return hit ? `Reference ${String(ref).trim()} is already recorded, on ${hit.what}. A bank reference is used once.` : null;
}
const tdsOf = (v: any, most: number) => { const t = Number(v || 0); if (!Number.isSafeInteger(t) || t < 0 || t >= most) throw bad("TDS should be less than the amount.", "tds"); return t; };
export async function approveInvoice(c: Ctx, id: string, on = today()) {
  money(c); const r = await c.one("select * from invoice where id=$1 for update", [id]); if (!r) throw missing(); if (r.stage !== "draft") throw bad("This invoice is already approved."); if (!c.sys && r.created_by && r.created_by === c.me.id) throw denied("Someone other than the person who made this invoice approves it.");
  const co = await setting<Company>(c, "company"), fy = fyLabel(on), dn = r.kind === "debit_note", n = (await c.one("insert into counter(name,n) values($1,1) on conflict(name) do update set n=counter.n+1 returning n", [`${dn ? "debit" : "invoice"}:${fy}`]))!.n, number = `${co.prefix}/${dn ? "DN/" : ""}${fy}/${String(n).padStart(4, "0")}`;
  const due = r.due_on && r.due_on >= on ? r.due_on : addDays(on, co.terms_days ?? 15), lines = await c.q("select l.*, p.vertical_id, p.type from invoice_line l left join product p on p.id=l.product_id where invoice_id=$1", [id]);
  const u = (await c.one("update invoice set stage='approved', number=$2, issued_on=$3, due_on=$4, approved_by=$5, rev=rev+1, updated_at=hq_now() where id=$1 returning *", [id, number, on, due, c.sys ? null : c.me.id]))!;
  await post(c, on, `Invoice ${number}, ${r.bill_to}`, "invoice", id, [{ account: "1100", debit: r.total, school: r.school_id }, ...lines.map((l) => ({ account: l.type === "Platform" ? "4100" : l.type === "Event" ? "4200" : "4000", credit: l.amount, school: r.school_id, product: l.product_id, vertical: l.vertical_id })), { account: "2100", credit: r.cgst + r.sgst + r.igst }]);
  await audit(c, "approved", "invoice", id, number, { total: r.total }); c.touched.add("invoice"); c.touched.add("school"); if (r.deal_id && r.part === "advance") await tickAuto(c, r.deal_id, "invoice"); return u;
}
export async function voidInvoice(c: Ctx, id: string, why: string) {
  money(c); const r = await c.one("select * from invoice where id=$1 for update", [id]); if (!r) throw missing(); if (r.stage === "void") throw bad("Already void."); if (r.paid > 0) throw bad("Money has been received on this invoice, so it can't be voided."); const reason = text(why, "A reason", "why");
  if (r.stage === "draft") await c.q("delete from invoice where id=$1", [id]);
  else { const j = await c.one("select id from journal where source='invoice' and source_id=$1 and reverses is null", [id]); await reverse(c, j!.id, `Void ${r.number}: ${reason}`); await c.q("update invoice set stage='void', note=$2, rev=rev+1 where id=$1", [id, `${r.note}\nVoid: ${reason}`.trim()]); }
  await audit(c, "voided", "invoice", id, r.number || r.bill_to, { reason }); c.touched.add("invoice"); c.touched.add("school"); if (r.deal_id && r.part === "advance") await freeAuto(c, r.deal_id, ["invoice", "money"]);
}
export async function receive(c: Ctx, id: string, b: Row) {
  money(c); const r = await c.one("select * from invoice where id=$1 for update", [id]); if (!r) throw missing(); if (["draft", "void", "paid"].includes(r.stage)) throw bad(r.stage === "draft" ? "Approve the invoice before recording money against it." : "Nothing is due on this invoice.");
  const a = amt(b.amount), on = day(b.on_date || today()), ref = text(b.reference, "The bank or UPI reference", "reference"), tds = tdsOf(b.tds, r.total); if (a + tds > r.total - r.paid) throw bad(`Only ${inr(r.total - r.paid)} is due on this invoice${tds ? ", counting the TDS" : ""}.`, "amount");
  const twice = await usedRef(c, ref, "in", null, id); if (twice) throw bad(twice, "reference"); if (on < r.issued_on) throw bad("This date is before the invoice was issued.", "on_date");
  const j = await post(c, on, `Received for ${r.number}, ${r.bill_to}`, "receipt", id, [{ account: "1000", debit: a, school: r.school_id }, { account: "1310", debit: tds, school: r.school_id }, { account: "1100", credit: a + tds, school: r.school_id }]);
  await c.q("insert into receipt(invoice_id,on_date,amount,tds,mode,reference,journal_id,by_id,sample) values($1,$2,$3,$4,$5,$6,$7,$8,$9)", [id, on, a, tds, String(b.mode || "Bank transfer"), ref, j, c.sys ? null : c.me.id, c.sample]);
  const paid = r.paid + a + tds; await c.q("update invoice set paid=$2, stage=$3, rev=rev+1, updated_at=hq_now() where id=$1", [id, paid, paid === r.total ? "paid" : "part_paid"]);
  await audit(c, "received", "invoice", id, r.number, { amount: a, tds, reference: ref }); c.touched.add("invoice");
  c.touched.add("school"); if (r.deal_id) { if (r.part === "advance" && paid === r.total) { await tickAuto(c, r.deal_id, "money"); await startIfPaid(c, r.deal_id); } const d = await c.one("select owner_id from deal where id=$1", [r.deal_id]); await notify(c, d?.owner_id, `Payment received from ${r.bill_to}`, { href: `?r=school:${r.school_id}` }); }
}
export const goodMail = (s?: string | null) => (/^[^\s,;@]+@[^\s,;@]+\.[^\s,;@]+$/.test((s || "").trim()) ? s!.trim() : null);
/** The email as it will go: who it is to, what it says and the file with it. The screen shows exactly this before anything is sent. Skilido's registered address for the school comes first; the one typed on the invoice is for bills with no school record. */
export async function invoiceMail(c: Q, id: string, kind: "invoice" | "reminder" = "invoice") {
  const r = isId(id) ? await c.one("select * from invoice where id=$1", [id]) : null; if (!r) throw missing(); if (["draft", "void"].includes(r.stage)) throw bad("Approve the invoice first."); if (kind === "reminder" && r.total <= r.paid) throw bad("Nothing is due on this invoice.");
  const registered = goodMail((await c.one("select email from school where id=$1", [r.school_id]))?.email), to = registered || goodMail(r.email); if (!to) throw bad("Add one email address to the school record first.", "email");
  const co = await setting<Company>(c, "company"), due = r.total - r.paid;
  return { r, to, from: registered ? "school" : "invoice", kind, file: `Invoice ${String(r.number).replace(/\W+/g, "-")}.pdf`, subject: kind === "invoice" ? `Invoice ${r.number} from ${co.name}` : `Reminder: ${inr(due)} due on invoice ${r.number}`,
    body: kind === "invoice" ? `Dear ${r.bill_to},\n\nPlease find invoice ${r.number} for ${inr(r.total)}, due on ${nice(r.due_on)}. It is attached as a PDF.\n\n${co.bank ? `Pay to: ${co.bank}\n\n` : ""}Thank you,\n${co.name}` : `Dear ${r.bill_to},\n\n${inr(due)} on invoice ${r.number} ${r.due_on < today() ? "was" : "is"} due on ${nice(r.due_on)}. The invoice is attached. If you have already paid, please share the reference.\n\n${co.bank ? `Pay to: ${co.bank}\n\n` : ""}Thank you,\n${co.name}` };
}
export async function emailInvoice(c: Ctx, id: string, kind: "invoice" | "reminder" = "invoice") {
  money(c); await c.one("select 1 from invoice where id=$1 for update", [isId(id) ? id : null]); const d = await invoiceMail(c, id, kind), r = d.r;
  const m = (await c.one("insert into mail(to_addr,subject,body,invoice_id,by_id,kind,school_id,attachment_name) values($1,$2,$3,$4,$5,$6,$7,$8) returning *", [d.to, d.subject, d.body, id, c.sys ? null : c.me.id, kind, r.school_id, d.file]))!;
  if (r.stage === "approved") await c.q("update invoice set stage='sent', rev=rev+1 where id=$1", [id]); await audit(c, kind === "invoice" ? "emailed" : "reminded", "invoice", id, r.number, { to: d.to }); c.touched.add("invoice"); return m;
}

/* ───────── bills and payments */
const limitOf = (q: Q) => setting<number>(q, "limit");
/** An amount in equal parts, to the paisa: the odd paise go to the first ones, so the parts always add up. */
export const equal = (total: number, n: number) => { const each = Math.trunc(total / n), odd = Math.abs(total - each * n), one = Math.sign(total); return Array.from({ length: n }, (_, i) => each + (i < odd ? one : 0)); };
/** The departments sharing a bill, or none. */
async function sharing(c: Ctx, v: any): Promise<string[]> {
  if (v == null || (Array.isArray(v) && !v.length)) return []; if (!Array.isArray(v) || v.some((x) => typeof x !== "string")) throw bad("Choose the departments again.", "share_depts"); const list = [...new Set(v as string[])]; if (list.length < 2) throw bad("Choose at least two departments to share it.", "share_depts");
  if ((await c.q("select 1 from department where code=any($1::text[])", [list])).length !== list.length) throw bad("One of these departments is no longer there.", "share_depts"); return list;
}
export async function addBill(c: Ctx, b: Row): Promise<Row> {
  money(c); const v = isId(b.vendor_id) && (await c.one("select * from vendor where id=$1", [b.vendor_id])); if (!v) throw bad("Choose a supplier.", "vendor_id");
  const a = amt(b.amount), gst = Number(b.gst || 0), on = day(b.on_date || today()), due = b.due_on ? day(b.due_on) : addDays(on, v.terms_days ?? 30), acc = await c.one("select * from account where code=$1 and (type='expense' or code in ('1500','2050'))", [b.account || ""]); if (!acc) throw bad("Choose what this cost is for.", "account"); if (!Number.isSafeInteger(gst) || gst < 0) throw bad("Check the GST amount.", "gst");
  const share = b.po_id ? [] : await sharing(c, b.share_depts);
  const r = (await c.one("insert into bill(key,vendor_id,vendor_ref,on_date,due_on,title,account,dept,vertical_id,school_id,amount,gst,total,recurring,po_id,subscription_id,campaign_id,created_by,sample,goods,share_depts) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21) returning *", [await nextKey(c, "B"), v.id, String(b.vendor_ref || "").trim(), on, due, text(b.title, "What the bill is for", "title"), acc.code, share[0] || b.dept || null, b.vertical_id || null, b.school_id || null, a, gst, a + gst, !!b.recurring, b.po_id || null, b.subscription_id || null, b.campaign_id || null, c.sys ? null : c.me.id, c.sample, b.po_id ? a : null, share]))!;
  if (!c.sys) await attach(c, b.files, "bill", r.id); await audit(c, "added", "bill", r.id, `${r.key} ${v.name}`, { total: r.total }); c.touched.add("bill"); if (c.sys) await notify(c, await headOf(c, "FIN"), `Bill to check: ${r.title}`, { detail: `${v.name}, ${inr(r.total)}`, href: "/w/FIN/bills", level: "act" }); return r;
}
export async function approveBill(c: Ctx, id: string) {
  money(c); const r = await c.one("select * from bill where id=$1 for update", [id]); if (!r) throw missing(); if (!["draft", "waiting"].includes(r.stage)) throw bad("This bill is already decided.");
  const big = r.total >= (await limitOf(c)), fromCeo = !!r.created_by && r.created_by === (await ceoId(c)); if (big && !c.me.ceo && !c.sys && !fromCeo) { if (r.stage === "waiting") throw bad("This is waiting for the CEO."); await c.q("update bill set stage='waiting' where id=$1", [id]); await audit(c, "sent for approval", "bill", id, r.key); await notify(c, await ceoId(c), `Approve bill: ${r.title}`, { detail: inr(r.total), href: "/requests", level: "act" }); c.touched.add("bill"); return "waiting"; }
  if (big && r.created_by === c.me.id) throw bad("You added this bill, so someone else has to approve it.");
  const on = await openDay(c, r.on_date), goods = r.goods ?? r.amount, gap = r.amount - goods;   // a bill dated in closed books is recorded today
  await post(c, on, `${r.title} (${r.key})`, "bill", id, [...(gap ? [{ account: "5000", debit: gap > 0 ? gap : 0, credit: gap < 0 ? -gap : 0, dept: r.dept, vertical: r.vertical_id }] : []), ...(r.share_depts?.length > 1 ? equal(goods, r.share_depts.length).map((v, i) => ({ account: r.account, debit: v, dept: r.share_depts[i], vertical: r.vertical_id, school: r.school_id, recurring: r.recurring })) : [{ account: r.account, debit: goods, dept: r.dept, vertical: r.vertical_id, school: r.school_id, recurring: r.recurring }]), { account: "1300", debit: r.gst }, { account: "2000", credit: r.total }]);
  await c.q("update bill set stage='approved', approved_by=$2 where id=$1", [id, c.sys ? null : c.me.id]); await audit(c, "approved", "bill", id, r.key, { total: r.total }); c.touched.add("bill"); return "approved";
}
/** Whoever corrects a bill becomes the one who entered it, so a bill the CEO added still needs the CEO once Finance changes it. A draft can be corrected before it is approved: the supplier's date, number and amounts. For goods, a price difference goes to the cost of books and kits. */
export async function editBill(c: Ctx, id: string, b: Row) { money(c); const r = isId(id) && (await c.one("select * from bill where id=$1 for update", [id])); if (!r) throw missing(); if (r.stage !== "draft") throw bad("Only a bill that isn't approved yet can be changed."); const a = amt(b.amount ?? r.amount), gst = Number(b.gst ?? r.gst), on = day(b.on_date ?? r.on_date), due = day(b.due_on ?? r.due_on, "Due date"); if (!Number.isSafeInteger(gst) || gst < 0) throw bad("Check the GST amount.", "gst"); await c.q("update bill set amount=$2, gst=$3, total=$4, on_date=$5, due_on=$6, vendor_ref=$7, created_by=$8 where id=$1", [id, a, gst, a + gst, on, due, String(b.vendor_ref ?? r.vendor_ref).trim(), c.me.id]); await audit(c, "changed", "bill", id, r.key, { amount: [r.amount, a], gst: [r.gst, gst] }); c.touched.add("bill"); }
/** The CEO sends a bill back to Finance with a reason. Finance corrects it or voids it. */
export async function returnBill(c: Ctx, id: string, why: string) { if (!c.me.ceo) throw denied(); const r = isId(id) && (await c.one("select * from bill where id=$1 for update", [id])); if (!r) throw missing(); if (r.stage !== "waiting") throw bad("This bill isn't waiting for you."); const reason = text(why, "A reason", "note"); await c.q("update bill set stage='draft' where id=$1", [id]); await notify(c, await headOf(c, "FIN"), `Bill sent back: ${r.title}`, { detail: reason, href: "/w/FIN/bills", level: "act" }); await audit(c, "sent back", "bill", id, r.key, { reason }); c.touched.add("bill"); }
export async function voidBill(c: Ctx, id: string, why: string) { money(c); const r = await c.one("select * from bill where id=$1 for update", [id]); if (!r) throw missing(); if (r.paid > 0 || r.stage === "void") throw bad("This bill can't be voided."); if (r.po_id) throw bad("This bill matches goods that arrived on an order, so it stays. Edit it if the price or date is wrong."); const reason = text(why, "A reason", "why");
  if (r.stage === "approved") { const j = await c.one("select id from journal where source='bill' and source_id=$1 and reverses is null", [id]); await reverse(c, j!.id, `Void ${r.key}: ${reason}`); } await c.q("update bill set stage='void' where id=$1", [id]); await audit(c, "voided", "bill", id, r.key, { reason }); c.touched.add("bill"); }
export async function payBill(c: Ctx, id: string, b: Row) {
  money(c); const r = await c.one("select b.*, v.name vendor from bill b join vendor v on v.id=b.vendor_id where b.id=$1 for update of b", [id]); if (!r) throw missing(); if (!["approved", "part_paid"].includes(r.stage)) throw bad("Only approved bills can be paid.");
  const a = amt(b.amount), on = day(b.on_date || today()), ref = text(b.reference, "The payment reference", "reference"), tds = tdsOf(b.tds, r.total); if (a + tds > r.total - r.paid) throw bad(`Only ${inr(r.total - r.paid)} is left to pay${tds ? ", counting the TDS" : ""}.`, "amount");
  const twice = await usedRef(c, ref, "out", null, id); if (twice) throw bad(twice, "reference");
  const j = await post(c, on, `Paid ${r.vendor}, ${r.key}`, "payment", id, [{ account: "2000", debit: a + tds }, { account: "1000", credit: a }, { account: "2310", credit: tds }]);
  await c.q("insert into bill_payment(bill_id,on_date,amount,tds,reference,journal_id,by_id,sample) values($1,$2,$3,$4,$5,$6,$7,$8)", [id, on, a, tds, ref, j, c.sys ? null : c.me.id, c.sample]); await c.q("update bill set paid=paid+$2, stage=$3 where id=$1", [id, a + tds, r.paid + a + tds === r.total ? "paid" : "part_paid"]);
  await audit(c, "paid", "bill", id, r.key, { amount: a, reference: ref }); c.touched.add("bill");
}
/** Anything that isn't an invoice, bill or payroll: opening balance, funding, bank charges, tax payments. */
export async function manualEntry(c: Ctx, b: Row) {
  money(c); const a = amt(b.amount), from = await c.one("select * from account where code=$1", [b.credit || ""]), to = await c.one("select * from account where code=$1", [b.debit || ""]); if (!from || !to || from.code === to.code) throw bad("Choose two different accounts.", "debit");
  if ([from.code, to.code].some((x) => ["1100", "1200", "2000", "2050"].includes(x))) throw bad("Use an invoice, bill or stock movement for this account, so the records stay matched.", "debit");
  const top = await limitOf(c); if (from.code === "1000" && a >= top && !c.me.ceo && !c.sys) throw denied(`Payments of ${inr(top)} or more that aren't a bill are recorded by the CEO.`);
  const j = await post(c, day(b.on_date || today()), text(b.memo, "A note", "memo"), "manual", null, [{ account: to.code, debit: a, dept: b.dept || null, vertical: b.vertical_id || null }, { account: from.code, credit: a }]); await audit(c, "entered", "journal", j, b.memo, { amount: a, debit: to.name, credit: from.name }); return j;
}

/* ───────── bank */
export async function importBank(c: Ctx, csv: string) {
  money(c); const rows = parseCsv(csv); if (rows.length < 2) throw bad("Paste the statement with its heading row.", "csv"); const head = rows[0].map((h) => h.toLowerCase()), at = (...n: string[]) => head.findIndex((h) => n.some((x) => h.includes(x)));
  const iD = at("date"), iT = at("description", "narration", "particular", "details"), iR = at("ref", "utr", "cheque"), iA = head.findIndex((h) => /^amount/.test(h)), iC = at("credit", "deposit"), iB = at("debit", "withdraw"), iS = head.findIndex((h) => /^((dr|debit)\.? ?\/ ?(cr|credit)\.?|(cr|credit)\.? ?\/ ?(dr|debit)\.?|(transaction |txn )?type)$/.test(h)); if (iD < 0 || iT < 0 || (iA < 0 && (iC < 0 || iB < 0))) throw bad("The heading row needs a date, a description, and either an amount or debit and credit columns.", "csv");
  const n = (s: string) => { const x = Number((s || "").replace(/[₹,\s]/g, "")); return Number.isFinite(x) ? Math.round(x * 100) : NaN; }; let added = 0, skipped = 0; const seen: Record<string, number> = {};
  for (const [i, r] of rows.slice(1).entries()) { if (r.every((x) => !x)) continue; const m = r[iD]?.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/), d = m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : r[iD], side = iS >= 0 ? (/^d/i.test(r[iS] || "") ? -1 : /^c/i.test(r[iS] || "") ? 1 : 0) : 1, a = iA >= 0 ? (iS >= 0 ? Math.abs(n(r[iA])) * side : n(r[iA])) : n(r[iC] || "0") - n(r[iB] || "0"); if (!isDate(d) || !a || r[iT] == null) throw bad(`Row ${i + 2} has a date or amount HQ can't read.`, "csv");
    const base = [d, r[iT], a, r[iR] || ""].join("|"); seen[base] = (seen[base] || 0) + 1; const finger = createHash("sha256").update(`${base}|${seen[base]}`).digest("hex");
    const x = await c.one("insert into bank_txn(on_date,description,amount,reference,finger,sample) values($1,$2,$3,$4,$5,$6) on conflict(finger) do nothing returning id", [d, r[iT].slice(0, 300), a, (r[iR] || "").slice(0, 100), finger, c.sample]); x ? added++ : skipped++; }
  const matched = await autoMatch(c); await audit(c, "imported", "bank", null, `${added} bank lines`); c.touched.add("bank"); return { added, skipped, matched };
}
export function parseCsv(s: string): string[][] { const out: string[][] = [[""]]; let q = false; const t = s.replace(/\r/g, "").trim(), tab = !t.split("\n")[0].includes(",") && t.includes("\t"); for (let i = 0; i < t.length; i++) { const ch = t[i], r = out[out.length - 1]; if (q) { if (ch === '"') { if (t[i + 1] === '"') { r[r.length - 1] += '"'; i++; } else q = false; } else r[r.length - 1] += ch; } else if (ch === '"') q = true; else if (ch === (tab ? "\t" : ",")) r.push(""); else if (ch === "\n") out.push([""]); else r[r.length - 1] += ch; } return out.map((r) => r.map((x) => x.trim())); }
const FREE = "l.account='1000' and not exists(select 1 from bank_txn t where t.line_id=l.id) and not exists(select 1 from journal x where x.reverses=j.id) and j.reverses is null";
/** Matches a bank line only when exactly one ledger entry fits: same amount, within 5 days, and the reference agrees when both sides have one. */
async function autoMatch(c: Ctx) { let n = 0; for (const t of await c.q("select * from bank_txn where line_id is null order by on_date")) { const f = await candidates(c, t), ref = norm(t.reference), exact = ref ? f.filter((x) => norm(x.reference) === ref) : [], pick = exact.length === 1 ? exact[0] : !exact.length && f.length === 1 && (!ref || !f[0].reference) ? f[0] : null; if (pick) { await c.q("update bank_txn set line_id=$2 where id=$1", [t.id, pick.id]); n++; } } return n; }
const candidates = (q: Q, t: Row) => q.q(`select l.id, j.on_date, j.memo, (l.debit-l.credit)::bigint amount, coalesce((select reference from receipt where journal_id=j.id),(select reference from bill_payment where journal_id=j.id),'') reference from journal_line l join journal j on j.id=l.journal_id where ${FREE} and l.debit-l.credit=$1 and j.on_date between $2::date-5 and $2::date+5 order by abs(j.on_date-$2::date)`, [t.amount, t.on_date]);
export async function matchBank(c: Ctx, id: string, lineId: number | null) { money(c); const t = await c.one("select * from bank_txn where id=$1", [id]); if (!t) throw missing(); if (lineId && !(await candidates(c, t)).some((x) => Number(x.id) === Number(lineId))) throw bad("That ledger entry doesn't match this bank line."); await c.q("update bank_txn set line_id=$2 where id=$1", [id, lineId]); await audit(c, lineId ? "matched" : "unmatched", "bank", id, t.description); c.touched.add("bank"); }
export async function bank(q: Q) {
  const rows = await q.q("select t.*, j.memo matched from bank_txn t left join journal_line l on l.id=t.line_id left join journal j on j.id=l.journal_id order by t.line_id is not null, t.on_date desc limit 200");
  for (const t of rows) if (!t.line_id) t.options = await candidates(q, t);
  const s = (await q.one("select coalesce((select sum(debit-credit) from journal_line where account='1000'),0)::bigint ledger, coalesce((select sum(amount) from bank_txn),0)::bigint statement, (select count(*) from bank_txn where line_id is null)::int open"))!;
  return { rows, ...s, unmatched: await q.q(`select l.id, j.on_date, j.memo, (l.debit-l.credit)::bigint amount from journal_line l join journal j on j.id=l.journal_id where ${FREE} order by j.on_date desc limit 100`) };
}

/* ───────── reports: all from the ledger */
const PL = `select a.code, a.name, a.type, a.behaves, a.direct, to_char(j.on_date,'YYYY-MM') m, sum(case when a.type='income' then l.credit-l.debit else l.debit-l.credit end)::bigint v from journal_line l join journal j on j.id=l.journal_id join account a on a.code=l.account where a.type in ('income','expense') and j.on_date between $1 and $2 group by 1,2,3,4,5,6 order by 1`;
export async function profitLoss(q: Q, from: string, to: string) {
  const raw = await q.q(PL, [from, to]), months: string[] = []; for (let m = monthStart(from); m <= to; m = addMonths(m, 1)) months.push(m.slice(0, 7));
  const acc = new Map<string, Row>(); for (const r of raw) { const a = acc.get(r.code) || { code: r.code, name: r.name, type: r.type, behaves: r.behaves, direct: r.direct, by: {}, total: 0 }; a.by[r.m] = r.v; a.total += r.v; acc.set(r.code, a); }
  const rows = [...acc.values()], sum = (f: (r: Row) => boolean) => ({ total: rows.filter(f).reduce((s, r) => s + r.total, 0), by: Object.fromEntries(months.map((m) => [m, rows.filter(f).reduce((s, r) => s + (r.by[m] || 0), 0)])) });
  const income = sum((r) => r.type === "income"), direct = sum((r) => r.direct), expense = sum((r) => r.type === "expense"), less = (a: any, b: any) => ({ total: a.total - b.total, by: Object.fromEntries(months.map((m) => [m, a.by[m] - b.by[m]])) });
  return { from, to, months, rows, income, direct, expense, gross: less(income, direct), profit: less(income, expense) };
}
export const bankBalance = async (q: Q, at = today()) => Number((await q.one("select coalesce(sum(l.debit-l.credit),0)::bigint v from journal_line l join journal j on j.id=l.journal_id where l.account='1000' and j.on_date<=$1", [at]))!.v);
export async function cashFlow(q: Q, from: string, to: string) {
  const raw = await q.q(`select to_char(j.on_date,'YYYY-MM') m, case when a.code='1100' or a.type='income' then 'From schools and customers' when a.code in ('2000','2050','1200') then 'To suppliers' when a.code in ('2200','6000','2300') then 'Salaries' when a.code in ('2100','1300') then 'GST' when a.code='1500' then 'Equipment' when a.code='3000' then 'Owner funds' else 'Other costs paid' end grp, sum(l.credit-l.debit)::bigint v
    from journal_line l join journal j on j.id=l.journal_id join account a on a.code=l.account where l.account<>'1000' and j.on_date between $1 and $2 and exists(select 1 from journal_line b where b.journal_id=j.id and b.account='1000') group by 1,2`, [from, to]);
  const months: string[] = []; for (let m = monthStart(from); m <= to; m = addMonths(m, 1)) months.push(m.slice(0, 7)); let open = await bankBalance(q, addDays(from, -1)); const opening = open;
  const groups = [...new Set(raw.map((r) => r.grp))].map((g) => ({ name: g, by: Object.fromEntries(months.map((m) => [m, Number(raw.find((r) => r.grp === g && r.m === m)?.v || 0)])) })), flow = months.map((m) => { const net = groups.reduce((s, g) => s + g.by[m], 0), r = { m, open, net, close: open + net }; open += net; return r; });
  return { from, to, months, groups, flow, opening, closing: open };
}
/** What cash should do next, only from things already recorded: unpaid invoices and bills, subscriptions, and the last approved payroll. */
export async function forecast(q: Q, n = 6) {
  const start = await bankBalance(q), d0 = today(), months = Array.from({ length: n }, (_, i) => addMonths(monthStart(d0), i)), slot = (d: string) => (d < d0 ? months[0] : monthStart(d));
  const inv = await q.q("select due_on, (total-paid)::bigint v from invoice where stage in ('approved','sent','part_paid')"), bills = await q.q("select due_on, (total-paid)::bigint v from bill where stage in ('draft','waiting','approved','part_paid')"), subs = await q.q("select * from subscription where stage='active'"), pay = await q.one("select coalesce(sum(s.net),0)::bigint v from payslip s join payroll p on p.id=s.payroll_id where p.id=(select id from payroll where stage in ('approved','paid') order by month desc limit 1)"), salary = Number((await q.one("select coalesce(sum(salary_month-tax_month),0)::bigint v from person_private x join person p on p.id=x.person_id where p.status='active'"))!.v), paidNow = await q.one("select 1 from payroll where month=$1 and stage='paid'", [months[0]]);
  let bal = start; const rows = months.map((m) => { const inn = inv.filter((x) => slot(x.due_on) === m).reduce((s, x) => s + x.v, 0), due = bills.filter((x) => slot(x.due_on) === m).reduce((s, x) => s + x.v, 0); let sub = 0;
    for (const s of subs) { const step = s.cycle === "Monthly" ? 1 : s.cycle === "Quarterly" ? 3 : 12; for (let x = s.next_on, i = 0; x <= addMonths(months[n - 1], 1) && i < 40; x = addMonths(s.next_on, step * ++i)) if (slot(x) === m && x >= m) sub += s.amount; }
    const sal = m === months[0] && paidNow ? 0 : salary || Number(pay?.v || 0), net = inn - due - sub - sal; bal += net; return { m: m.slice(0, 7), money_in: inn, bills: due, subscriptions: sub, salaries: sal, net, close: bal }; });
  const missing: string[] = []; if (!salary && !Number(pay?.v)) missing.push("Salaries aren't entered, so they are not in this forecast."); missing.push("Deals not yet won and GST payments are left out."); return { start, rows, missing, short: rows.find((r) => r.close < 0)?.m || null };
}
export async function budgetView(q: Q, month: string, year = false) {
  const from = year ? fyStart(month) : monthStart(month), to = year ? addDays(addMonths(from, 12), -1) : monthEnd(month), upto = to > today() ? today() : to;
  const rows = await q.q(`select coalesce(b.account,x.account) account, a.name, coalesce(b.dept,x.dept,'—') dept, coalesce(b.v,0)::bigint budget, coalesce(x.v,0)::bigint actual from (select account,dept,sum(amount) v from budget where month between $1 and $2 group by 1,2) b full join (select l.account, coalesce(l.dept,'—') dept, sum(l.debit-l.credit) v from journal_line l join journal j on j.id=l.journal_id join account a on a.code=l.account where a.type='expense' and j.on_date between $1 and $2 group by 1,2) x on x.account=b.account and x.dept=b.dept join account a on a.code=coalesce(b.account,x.account) order by 1,3`, [from, to]);
  return { from, to, rows, part: Math.min(1, Math.max(0, (days(from, upto) + 1) / (days(from, to) + 1))), budget: rows.reduce((s, r) => s + r.budget, 0), actual: rows.reduce((s, r) => s + r.actual, 0) };
}
/** Every entry behind one budget line, oldest first, with the running total and the entry that took it past the budget. */
export async function budgetLines(q: Q, month: string, year: boolean, account: string, dept: string) {
  const from = year ? fyStart(month) : monthStart(month), to = year ? addDays(addMonths(from, 12), -1) : monthEnd(month), d = dept || "—";
  const a = await q.one("select name from account where code=$1 and type='expense'", [account || ""]); if (!a) throw bad("Choose a cost.", "account");
  const budget = Number((await q.one("select coalesce(sum(amount),0)::bigint v from budget where account=$1 and dept=$2 and month between $3 and $4", [account, d, from, to]))!.v);
  const rows = await q.q("select j.id, j.on_date, j.memo, sum(l.debit-l.credit)::bigint v from journal_line l join journal j on j.id=l.journal_id where l.account=$1 and coalesce(l.dept,'—')=$2 and j.on_date between $3 and $4 group by j.id, j.on_date, j.memo, j.seq order by j.on_date, j.seq", [account, d, from, to]);
  let sum = 0, crossed: string | null = null; const lines = rows.map((r) => { sum += Number(r.v); if (budget && !crossed && sum > budget) crossed = r.id as string; return { id: r.id as string, on: r.on_date as string, memo: r.memo as string, v: Number(r.v), total: sum, over: budget ? Math.max(0, sum - budget) : 0 }; });
  return { name: a.name as string, from, to, budget, actual: sum, crossed, lines };
}
export async function setBudget(c: Ctx, b: Row) { money(c); const m = monthStart(day(b.month, "Month")), a = Number(b.amount); if (!Number.isSafeInteger(a) || a < 0) throw bad("Check the amount.", "amount"); if (!(await c.one("select 1 from account where code=$1 and type='expense'", [b.account || ""]))) throw bad("Choose a cost.", "account"); if (!(await c.one("select 1 from department where code=$1", [b.dept || ""]))) throw bad("Choose a department.", "dept");
  const n = b.repeat ? Math.max(1, 12 - ((+m.slice(5, 7) + 8) % 12)) : 1; for (let i = 0; i < n; i++) await c.q("insert into budget(month,account,dept,amount,sample) values($1,$2,$3,$4,$5) on conflict(month,account,dept) do update set amount=excluded.amount", [addMonths(m, i), b.account, b.dept, a, c.sample]); await audit(c, "budgeted", "budget", null, `${b.dept} ${b.account} ${m.slice(0, 7)}`, { amount: a, months: n }); c.touched.add("ledger"); return { months: n }; }
export async function profitability(q: Q, by: "school" | "product" | "vertical", from: string, to: string) {
  const t = ({ school: ["school_id", "school"], product: ["product_id", "product"], vertical: ["vertical_id", "vertical"] } as Record<string, string[]>)[["school", "product", "vertical"].includes(by) ? by : ""]; if (!t) throw bad("Choose school, product or vertical.");
  const rows = await q.q(`select l.${t[0]} id, x.name, sum(case when a.type='income' then l.credit-l.debit else 0 end)::bigint income, sum(case when a.type='expense' then l.debit-l.credit else 0 end)::bigint cost from journal_line l join journal j on j.id=l.journal_id join account a on a.code=l.account left join ${t[1]} x on x.id=l.${t[0]} where a.type in ('income','expense') and j.on_date between $1 and $2 group by 1,2`, [from, to]);
  return { rows: (rows.filter((r) => r.id).map((r) => ({ ...r, profit: r.income - r.cost })) as Row[]).sort((a, b) => b.profit - a.profit), shared: rows.find((r) => !r.id) || { income: 0, cost: 0 } };
}
export async function spend(q: Q, from: string, to: string) {
  const base = "from journal_line l join journal j on j.id=l.journal_id join account a on a.code=l.account where a.type='expense' and j.on_date between $1 and $2", V = "sum(l.debit-l.credit)::bigint v";
  return { from, to, daily: await q.q(`select j.on_date d, ${V} ${base} group by 1 order by 1`, [from, to]), monthly: await q.q(`select to_char(j.on_date,'YYYY-MM') d, ${V} ${base} group by 1 order by 1`, [from, to]), behaves: await q.q(`select a.behaves k, ${V} ${base} group by 1`, [from, to]), recurring: await q.q(`select case when l.recurring or a.code='6000' then 'recurring' else 'one-time' end k, ${V} ${base} group by 1`, [from, to]), accounts: await q.q(`select a.code, a.name, ${V} ${base} group by 1,2 order by 3 desc`, [from, to]), depts: await q.q(`select coalesce(l.dept,'—') dept, ${V} ${base} group by 1 order by 2 desc`, [from, to]) };
}
export async function owed(q: Q) { const d = today(), bucket = (n: number) => (n <= 0 ? "Not due" : n <= 30 ? "1–30 days" : n <= 60 ? "31–60 days" : n <= 90 ? "61–90 days" : "Over 90 days");
  const inn = await q.q("select id, number, school_id, bill_to who, due_on, (total-paid)::bigint v from invoice where stage in ('approved','sent','part_paid') order by due_on"), out = await q.q("select b.id, b.key number, v.name who, b.due_on, (b.total-b.paid)::bigint v from bill b join vendor v on v.id=b.vendor_id where b.stage in ('approved','part_paid') order by b.due_on");
  const shape = (r: Row[]) => ({ rows: r.map((x) => ({ ...x, late: Math.max(0, days(x.due_on, d)), bucket: bucket(days(x.due_on, d)) })) as Row[], total: r.reduce((s, x) => s + x.v, 0), late: r.filter((x) => x.due_on < d).reduce((s, x) => s + x.v, 0) }); return { receivable: shape(inn), payable: shape(out) }; }
export async function gst(q: Q, month: string) { const r = (await q.one("select coalesce(sum(case when account='2100' then credit-debit end),0)::bigint collected, coalesce(sum(case when account='1300' then debit-credit end),0)::bigint paid from journal_line l join journal j on j.id=l.journal_id where j.on_date between $1 and $2 and j.source<>'manual'", [monthStart(month), monthEnd(month)]))!; return { month: month.slice(0, 7), ...r, net: r.collected - r.paid }; }
export async function ledger(q: Q, o: Row) { const p: any[] = [o.from || fyStart(), o.to || today()], w = ["j.on_date between $1 and $2"]; if (o.account) { p.push(o.account); w.push(`exists(select 1 from journal_line x where x.journal_id=j.id and x.account=$${p.length})`); } if (o.dept) { p.push(o.dept); w.push(`exists(select 1 from journal_line x where x.journal_id=j.id and coalesce(x.dept,'—')=$${p.length})`); } if (o.school) { p.push(o.school); w.push(`exists(select 1 from journal_line x where x.journal_id=j.id and x.school_id=$${p.length})`); }
  return q.q(`select j.id, j.seq, j.on_date, j.memo, j.source, j.source_id, (select sum(debit) from journal_line where journal_id=j.id)::bigint amount, (select json_agg(json_build_object('account',a.name,'debit',l.debit,'credit',l.credit) order by l.id) from journal_line l join account a on a.code=l.account where l.journal_id=j.id) lines from journal j where ${w.join(" and ")} order by j.on_date desc, j.seq desc limit 200`, p); }
export async function trial(q: Q) { return q.q("select a.code, a.name, a.type, coalesce(sum(l.debit),0)::bigint debit, coalesce(sum(l.credit),0)::bigint credit from account a left join journal_line l on l.account=a.code group by 1,2,3 order by 1"); }

/* ───────── payroll: HR prepares, the CEO approves, Finance pays */
export async function draftPayroll(c: Ctx, month: string) {
  if (!c.me.ceo && !c.me.heads.includes("HR")) throw denied(); const m = monthStart(day(month, "Month")), end = monthEnd(m), n = days(m, end) + 1; if (m > today()) throw bad("That month hasn't started.", "month"); const old = await c.one("select * from payroll where month=$1 for update", [m]); if (old && old.stage !== "draft") throw bad("This month's payroll has already been sent for approval."); if (old) await c.q("delete from payroll where id=$1", [old.id]);
  const people = await c.q("select p.id, p.name, p.joined_on, p.left_on, x.salary_month, x.tax_month from person p left join person_private x on x.person_id=p.id where (p.status='active' or p.left_on>=$2) and (p.joined_on is null or p.joined_on<=$1)", [end, m]), ready = people.filter((p) => p.salary_month > 0); if (!ready.length) throw bad("No salaries are entered yet. Add them in People, under Pay and private details.");
  const r = (await c.one("insert into payroll(month,created_by) values($1,$2) returning *", [m, c.me.id]))!; for (const p of ready) { const lv = await c.one("select coalesce(sum(working_days(greatest(from_on,$2::date), least(to_on,$3::date))),0)::int n from request where requester_id=$1 and type='leave' and leave_type='Unpaid' and stage in ('approved','done') and from_on<=$3 and to_on>=$2", [p.id, m, end]); let off = Number(lv!.n); if (p.joined_on && p.joined_on > m) off += days(m, p.joined_on); if (p.left_on && p.left_on < end) off += days(p.left_on, end); off = Math.min(off, n);
    const lates = await lateCount(c, p.id, end), halves = halfDays(lates);
    const late_cut = Math.min(Math.round((p.salary_month * halves) / n), p.salary_month - Math.round((p.salary_month * off) / n)), cut = Math.round((p.salary_month * off) / n) + late_cut, tax = Math.min(p.tax_month || 0, p.salary_month - cut); await c.q("insert into payslip(payroll_id,person_id,salary,unpaid_days,cut,tax,net,late_marks,late_days,late_cut) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)", [r.id, p.id, p.salary_month, off, cut, tax, p.salary_month - cut - tax, lates, halves, late_cut]); }
  await audit(c, "prepared", "payroll", r.id, `Payroll ${m.slice(0, 7)}`); c.touched.add("payroll"); return { id: r.id, left_out: people.filter((p) => !(p.salary_month > 0)).map((p) => p.name) };
}
export async function payrollStep(c: Ctx, id: string, to: string, why = "") {   // salaries are posted as one total: split by department, a team of one would show that person's pay
  const r = await c.one("select * from payroll where id=$1 for update", [id]); if (!r) throw missing(); const s = (await c.one("select sum(salary-cut)::bigint gross, sum(tax)::bigint tax, sum(net)::bigint net from payslip where payroll_id=$1", [id]))!, name = `Salaries, ${monthName(r.month)}`;
  if (to === "waiting" && r.stage === "draft" && (c.me.ceo || c.me.heads.includes("HR"))) { await c.q("update payroll set stage='waiting' where id=$1", [id]); await notify(c, await ceoId(c), `Approve ${name}`, { detail: inr(s.net), href: "/requests", level: "act" }); }
  else if (to === "approved" && r.stage === "waiting" && c.me.ceo) { const on = await openDay(c, monthEnd(r.month)); await post(c, on, name, "payroll", id, [{ account: "6000", debit: s.gross, dept: "HR", recurring: true }, { account: "2300", credit: s.tax }, { account: "2200", credit: s.net }]); await c.q("update payroll set stage='approved', approved_by=$2 where id=$1", [id, c.me.id]); await notify(c, await headOf(c, "FIN"), `${name} approved and ready to pay`, { detail: inr(s.net), href: (await headOf(c, "FIN")) === (await headOf(c, "HR")) ? "/w/HR/payroll" : "/w/FIN/payroll", level: "act" }); }
  else if (to === "draft" && r.stage === "waiting" && c.me.ceo) { await c.q("update payroll set stage='draft' where id=$1", [id]); await notify(c, r.created_by, `${name} sent back`, { detail: why.trim(), href: "/w/HR/payroll", level: "act" }); }
  else if (to === "paid" && r.stage === "approved" && seesMoney(c.me)) { await post(c, today(), `${name} paid`, "payroll_pay", id, [{ account: "2200", debit: s.net }, { account: "1000", credit: s.net }]); await c.q("update payroll set stage='paid', paid_on=$2 where id=$1", [id, today()]); for (const p of await c.q("select person_id from payslip where payroll_id=$1", [id])) await notify(c, p.person_id, `Your payslip for ${monthName(r.month)} is ready`, { href: "/me" }); }
  else throw denied("That payroll step isn't available to you now."); await audit(c, to, "payroll", id, name, why ? { why } : null); c.touched.add("payroll");
}
export { span, now };

/* ───────── debit and credit notes */
const noteable = async (c: Ctx, id: string) => { money(c); const r = isId(id) && (await c.one("select * from invoice where id=$1 for update", [id])); if (!r) throw missing(); if (["draft", "void"].includes(r.stage)) throw bad(r.stage === "draft" ? "Approve the invoice first. A draft can simply be changed." : "This invoice is void."); return r; };
/** More to charge on an approved invoice: a debit note is an invoice of its own, numbered SKL/DN/26-27/0001, approved, sent and paid like any other. */
export async function debitNote(c: Ctx, id: string, b: Row) {
  const r = await noteable(c, id); if (r.kind === "debit_note") throw bad("Raise the debit note against the original invoice.");
  return saveInvoice(c, { school_id: r.school_id, deal_id: r.deal_id, bill_to: r.bill_to, address: r.address, gstin: r.gstin, state: r.state, email: r.email, due_on: b.due_on, note: String(b.note || `Debit note against invoice ${r.number}.`), lines: b.lines }, undefined, { of_invoice: r.id });
}
/** Less to charge: a credit note takes value and its GST off an approved invoice. It can't be more than is still owed; money already paid back is a refund, outside HQ. */
export async function creditNote(c: Ctx, id: string, b: Row) {
  const r = await noteable(c, id), reason = String(b.reason || "").trim().slice(0, 300), V = Number(b.amount); if (reason.length < 5) throw bad("Say why the invoice is being reduced.", "reason");
  if (!Number.isSafeInteger(V) || V <= 0) throw bad("Enter the amount before GST.", "amount"); const rates = (await c.q("select distinct gst_pct::numeric g from invoice_line where invoice_id=$1", [r.id])).map((x) => Number(x.g));
  const g = b.gst_pct != null && b.gst_pct !== "" ? Number(b.gst_pct) : rates.length === 1 ? rates[0] : NaN; if (!(g >= 0 && g <= 100) || !rates.includes(g)) throw bad(rates.length > 1 ? `Choose the GST rate: this invoice has ${rates.join("% and ")}%.` : "Use the invoice's own GST rate.", "gst_pct");
  const t = taxes([{ qty: 1, rate: V, gst_pct: g }], r.igst === 0), drafts = Number((await c.one("select coalesce(sum(total),0)::bigint v from credit_note where invoice_id=$1 and stage='draft'", [r.id]))!.v);
  if (t.total + drafts > r.total - r.paid) throw bad(`Only ${inr(r.total - r.paid - drafts)} is still owed${drafts ? ", counting credit notes waiting for approval" : ""}. Money already paid back is a refund.`, "amount");
  const n = (await c.one("insert into credit_note(key,invoice_id,on_date,reason,gst_pct,subtotal,cgst,sgst,igst,total,created_by,sample) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning *", [await nextKey(c, "CN"), r.id, day(b.on_date || today()), reason, g, t.subtotal, t.cgst, t.sgst, t.igst, t.total, c.sys ? null : c.me.id, c.sample]))!;
  await audit(c, "added", "credit_note", n.id, `Credit note for ${r.number}: ${reason}`, { total: n.total }); c.touched.add("invoice"); return n;
}
export async function approveCreditNote(c: Ctx, id: string) {
  money(c); const n = isId(id) && (await c.one("select * from credit_note where id=$1 for update", [id])); if (!n) throw missing(); if (n.stage !== "draft") throw bad("This credit note is already approved.");
  if (!c.sys && n.created_by === c.me.id) throw denied("Someone other than the person who made this credit note approves it.");
  const r = (await c.one("select * from invoice where id=$1 for update", [n.invoice_id]))!; if (r.stage === "void") throw bad("The invoice was voided, so this credit note isn't needed. Remove it."); if (n.total > r.total - r.paid) throw bad(`Only ${inr(r.total - r.paid)} is still owed on ${r.number}.`);
  const on = n.on_date < (r.issued_on || n.on_date) ? r.issued_on : n.on_date, co = await setting<Company>(c, "company"), fy = fyLabel(on), k = (await c.one("insert into counter(name,n) values($1,1) on conflict(name) do update set n=counter.n+1 returning n", [`credit:${fy}`]))!.n, number = `${co.prefix}/CN/${fy}/${String(k).padStart(4, "0")}`;
  const line = await c.one("select p.type, p.vertical_id, l.product_id from invoice_line l left join product p on p.id=l.product_id where l.invoice_id=$1 order by l.amount desc limit 1", [r.id]), income = line?.type === "Platform" ? "4100" : line?.type === "Event" ? "4200" : "4000";
  const j = await post(c, on, `Credit note ${number} on ${r.number}, ${r.bill_to}`, "credit_note", n.id, [{ account: income, debit: n.subtotal, school: r.school_id, product: line?.product_id, vertical: line?.vertical_id }, { account: "2100", debit: n.cgst + n.sgst + n.igst }, { account: "1100", credit: n.total, school: r.school_id }]);
  const paid = r.paid + n.total; await c.q("update invoice set paid=$2, credited=credited+$3, stage=$4, rev=rev+1, updated_at=hq_now() where id=$1", [r.id, paid, n.total, paid === r.total ? "paid" : "part_paid"]);
  const u = (await c.one("update credit_note set stage='approved', number=$2, on_date=$3, approved_by=$4, journal_id=$5 where id=$1 returning *", [n.id, number, on, c.sys ? null : c.me.id, j]))!;
  await audit(c, "approved", "credit_note", n.id, `${number} on ${r.number}`, { total: n.total }); c.touched.add("invoice"); c.touched.add("school"); return u;
}
export async function dropCreditNote(c: Ctx, id: string) { money(c); const n = isId(id) && (await c.one("select * from credit_note where id=$1 for update", [id])); if (!n) throw missing(); if (n.stage !== "draft") throw bad("An approved credit note stays. Raise a debit note to charge again."); await c.q("delete from credit_note where id=$1", [id]); await audit(c, "removed", "credit_note", id, n.key, { total: n.total }); c.touched.add("invoice"); }

/** One month for the accountant: GST charged split by type from the invoices and credit notes, GST on other money in, GST paid on purchases, and TDS both ways. Each figure comes from the books; the invoice list is what GSTR-1 is filed from. HQ files nothing itself. */
export async function taxMonth(q: Q, month: string) {
  const a = monthStart(month), z = monthEnd(month), sum = async (sql: string) => (await q.one(sql, [a, z]))!;
  const inv = await q.q("select id, number, kind, issued_on, bill_to, gstin, state, place_of_supply, subtotal, cgst, sgst, igst, total from invoice where stage<>'draft' and stage<>'void' and issued_on between $1 and $2 order by number", [a, z]);
  const cn = await q.q("select n.id, n.number, n.on_date, i.number invoice, i.bill_to, i.gstin, i.place_of_supply, n.subtotal, n.cgst, n.sgst, n.igst, n.total from credit_note n join invoice i on i.id=n.invoice_id where n.stage='approved' and n.on_date between $1 and $2 order by n.number", [a, z]);
  const add = (rows: Row[], k: string) => rows.reduce((t, r) => t + Number(r[k]), 0), split = { cgst: add(inv, "cgst") - add(cn, "cgst"), sgst: add(inv, "sgst") - add(cn, "sgst"), igst: add(inv, "igst") - add(cn, "igst") };
  const other = Number((await sum("select coalesce(sum(gst),0)::bigint v from entry where way='in' and voided_at is null and on_date between $1 and $2")).v);
  const l = await sum("select coalesce(sum(case when account='2100' then credit-debit end),0)::bigint gst_out, coalesce(sum(case when account='1300' then debit-credit end),0)::bigint gst_in, coalesce(sum(case when account='2310' then credit-debit end),0)::bigint tds_owed, coalesce(sum(case when account='1310' then debit-credit end),0)::bigint tds_claim, coalesce(sum(case when account='2300' then credit-debit end),0)::bigint tds_salaries from journal_line l join journal j on j.id=l.journal_id where j.on_date between $1 and $2");
  const out = split.cgst + split.sgst + split.igst + other;
  return { month: month.slice(0, 7), output: { ...split, other, total: out }, input: Number(l.gst_in), net: out - Number(l.gst_in), books: Number(l.gst_out), tds: { owed: Number(l.tds_owed), salaries: Number(l.tds_salaries), claim: Number(l.tds_claim) }, invoices: inv, credit_notes: cn };
}
