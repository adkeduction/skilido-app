// Sales incentives. A sale is won and onboarded, Finance confirms who sold it and for how much, and from then on
// every school payment Finance records earns the salesperson their share, due on the 10th of the month after.
// The share is worked on the money before GST: GST is the government's, so it earns nothing.
import { audit, headOf, notify, setting, type Ctx, type Me } from "./ctx.ts";
import type { Q, Row } from "./db.ts";
import { post, saveInvoice, usedRef } from "./finance.ts";
import { attach, fileReaders, filesOf } from "./files.ts";
import { seesMoney } from "./scope.ts";
import { addDays, addMonths, bad, denied, inr, isDate, isId, missing, nice, today } from "./util.ts";

export const RATE = 15;
fileReaders.incentive = async (q, me, f) => seesMoney(me) || !!(await q.one("select 1 from incentive_payout where id=$1 and person_id=$2", [f.ref_id, me.id]));

const manage = (c: Ctx) => { if (!c.sys && !seesMoney(c.me)) throw denied("This is for Finance and the CEO."); };
const rupees = (v: any, label: string, f: string) => { const n = Number(v); if (!Number.isSafeInteger(n) || n <= 0) throw bad(`${label} should be more than zero.`, f); return n; };
const share = (base: number, rate: number) => Math.round((base * rate) / 100);
/** The 10th of the month after the money came in; never a day that has already gone by. */
export function dueOn(on: string, now = today()) { let d = addDays(addMonths(`${on.slice(0, 7)}-01`, 1), 9); while (d < now) d = addMonths(d, 1); return d; }

/** Counts every payment not yet counted, then settles the total to what the confirmed value allows. Safe to run any number of times. */
export async function accrue(c: Ctx, incentiveId: string, why = ""): Promise<number> {
  const x = await c.one("select * from incentive where id=$1 for update", [incentiveId]); if (!x || x.stage !== "approved") return 0;
  const was = (await c.one("select coalesce(sum(base),0)::bigint base, coalesce(sum(amount),0)::bigint amount from incentive_line where incentive_id=$1", [x.id]))!;
  let base = Number(was.base), earned = Number(was.amount), added = 0;
  const value = Number(x.value), rate = Number(x.rate), due = () => share(Math.min(value, base), rate);
  const fresh = await c.q("select r.id, r.on_date, r.amount, r.tds, i.subtotal, i.total, i.number from receipt r join invoice i on i.id=r.invoice_id where i.deal_id=$1 and not exists(select 1 from incentive_line l where l.receipt_id=r.id) order by r.on_date, r.at", [x.deal_id]);
  for (const r of fresh) {
    const part = Math.round(((Number(r.amount) + Number(r.tds)) * Number(r.subtotal)) / Number(r.total)); base += part; const amount = due() - earned; earned += amount; added += amount;
    await c.q("insert into incentive_line(incentive_id,receipt_id,base,amount,earned_on,due_on,note) values($1,$2,$3,$4,$5,$6,$7)", [x.id, r.id, part, amount, r.on_date, dueOn(r.on_date), `${r.number}`]);
  }
  const fix = due() - earned;
  if (fix) { added += fix; await c.q("insert into incentive_line(incentive_id,base,amount,earned_on,due_on,note) values($1,0,$2,$3,$4,$5)", [x.id, fix, today(), dueOn(today()), why || "Correction to the confirmed value"]); }
  if (fresh.length || fix) c.touched.add("incentive");
  if (added > 0) await notify(c, x.person_id, `Commission earned: ${inr(added)}`, { detail: (await c.one("select name from school where id=$1", [x.school_id]))!.name, href: "/w/SALES/incentive", self: true });
  return added;
}

/** Called whenever Finance records money against a sale. */
export async function onReceipt(c: Ctx, dealId: string) {
  await c.q("select 1 from deal where id=$1 for update", [dealId]);   // an approval in progress finishes first, then this payment is counted
  const x = await c.one("select id, stage from incentive where deal_id=$1", [dealId]);
  if (x) { await accrue(c, x.id); return; }
  const d = await c.one("select s.name from deal d join school s on s.id=d.school_id where d.id=$1 and d.stage='won'", [dealId]);
  if (d) await notify(c, await headOf(c, "FIN"), `Confirm the commission for ${d.name}`, { detail: "A payment is in and nobody's share is approved yet.", href: "/w/FIN/incentive", level: "act", key: `incentive:${dealId}` });
  c.touched.add("incentive");
}

/* "Onboarded": the launch is complete, or the school is already live. */
const ONBOARDED = "(s.stage in ('live','at_risk') or exists(select 1 from launch l where l.deal_id=d.id and l.stage='live'))";

export async function decide(c: Ctx, b: Row) {
  manage(c); const dealId = isId(b.deal_id) ? b.deal_id : null;
  const d = await c.one(`select d.*, s.name school, ${ONBOARDED} onboarded from deal d join school s on s.id=d.school_id where d.id=$1 for update of d`, [dealId]);
  if (!d) throw missing(); if (d.stage !== "won") throw bad("Only a won sale can earn a commission.");
  const was = await c.one("select * from incentive where deal_id=$1 for update", [d.id]), yes = b.yes !== false, note = String(b.note || "").trim().slice(0, 300);
  if (yes && !d.onboarded) throw bad("This school is still onboarding. Approve once onboarding is complete.");
  const person = isId(b.person_id) ? b.person_id : was?.person_id || d.owner_id;
  const who = person && (await c.one("select name from person where id=$1 and status='active' and ('SALES'=any(depts) or id=$2)", [person, d.owner_id])); if (!who) throw bad("Choose the salesperson who won this school.", "person_id");
  if (!c.sys && person === c.me.id) throw denied("Someone else has to approve your own commission.");
  const value = rupees(b.value ?? was?.value ?? d.value, "The deal value", "value");
  const changed = was ? person !== was.person_id || value !== Number(was.value) : person !== d.owner_id || value !== Number(d.value);
  if ((changed || !yes) && note.length < 5) throw bad(yes ? "Say why the salesperson or the value is different from the sale." : "Say why no commission is due.", "note");
  if (was && (await c.one("select 1 from incentive_line where incentive_id=$1 and payout_id is not null", [was.id])) && (person !== was.person_id || !yes)) throw bad("Part of this commission is already paid, so only the value can be corrected.");
  const stage = yes ? "approved" : "refused", rate = was?.rate ?? (await setting<number>(c, "incentive_rate")) ?? RATE;
  let id: string;
  if (was) { id = was.id; if (!yes) await c.q("delete from incentive_line where incentive_id=$1", [id]); await c.q("update incentive set person_id=$2, value=$3, stage=$4, note=$5, decided_by=$6, decided_at=hq_now() where id=$1", [id, person, value, stage, note, c.me.id]); }
  else id = (await c.one("insert into incentive(deal_id,school_id,person_id,value,rate,stage,note,decided_by,sample) values($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id", [d.id, d.school_id, person, value, rate, stage, note, c.me.id, c.sample]))!.id;
  await audit(c, yes ? (was ? "changed commission" : "approved commission") : "refused commission", "incentive", id, d.school, { salesperson: who.name, value, rate: Number(rate), was: was ? { person: was.person_id, value: Number(was.value), stage: was.stage } : null, note });
  if (yes) { if (!was || was.stage !== "approved") await notify(c, person, `Commission approved for ${d.school}`, { detail: `${Number(rate)}% of what the school pays, up to ${inr(share(value, Number(rate)))}`, href: "/w/SALES/incentive" }); await accrue(c, id, note); }
  c.touched.add("incentive"); return { id };
}

/** Finance counts a payment on an invoice that was raised for the school without naming the sale. */
export async function linkInvoice(c: Ctx, b: Row) {
  manage(c); const i = await c.one("select * from invoice where id=$1 for update", [isId(b.invoice_id) ? b.invoice_id : null]), d = await c.one("select id, school_id from deal where id=$1 and stage='won'", [isId(b.deal_id) ? b.deal_id : null]);
  if (!i || !d) throw missing(); if (i.deal_id) throw bad("This invoice already belongs to a sale."); if (i.school_id !== d.school_id) throw bad("That invoice is for a different school."); if (i.stage === "void") throw bad("A void invoice can't be counted.");
  await c.q("update invoice set deal_id=$2, rev=rev+1 where id=$1", [i.id, d.id]); await audit(c, "linked to sale", "invoice", i.id, i.number || i.bill_to, { deal: d.id });
  await onReceipt(c, d.id); c.touched.add("invoice");
}

/** Splits a balance invoice that hasn't been issued into two terms, each with its own date. */
export async function splitTerms(c: Ctx, b: Row) {
  manage(c); const i = await c.one("select * from invoice where id=$1 for update", [isId(b.invoice_id) ? b.invoice_id : null]); if (!i) throw missing();
  if (i.stage !== "draft" || i.part !== "balance") throw bad("Only a balance invoice that hasn't been approved can be split.");
  const first = rupees(b.amount, "The first term", "amount"); if (first >= Number(i.subtotal)) throw bad(`The first term should be less than ${inr(i.subtotal)}.`, "amount");
  if (!isDate(b.first_on) || !isDate(b.second_on) || b.first_on < today() || b.second_on <= b.first_on) throw bad("Give two dates from today, the second after the first.", "first_on");
  const lines = await c.q("select * from invoice_line where invoice_id=$1 order by pos", [i.id]); let left = first;
  const a: Row[] = lines.map((l, n): Row => { const all = Math.round(Number(l.qty) * Number(l.rate)), part = n === lines.length - 1 ? left : Math.round((first * all) / Number(i.subtotal)); left -= part; return { ...l, first: part, second: all - part }; });
  const term = (key: "first" | "second", name: string) => a.filter((l) => l[key] > 0).map((l) => ({ description: `${l.description.replace(/, term \d of 2$/, "")}, ${name}`, hsn: l.hsn, qty: 1, rate: l[key], gst_pct: Number(l.gst_pct), product_id: l.product_id }));
  const keep = { school_id: i.school_id, deal_id: i.deal_id, bill_to: i.bill_to, address: i.address, gstin: i.gstin, state: i.state, email: i.email, note: i.note };
  await saveInvoice(c, { ...keep, due_on: b.first_on, lines: term("first", "term 1 of 2") }, i.id);
  const other = await saveInvoice(c, { ...keep, due_on: b.second_on, lines: term("second", "term 2 of 2") });
  await c.q("update invoice set part='balance' where id=$1", [other.id]);   // whoever split them made both, so someone else approves them
  await audit(c, "split into two terms", "invoice", i.id, i.bill_to, { first, first_on: b.first_on, second_on: b.second_on }); c.touched.add("incentive");
}

/** Pays a person everything due on or before one 10th, corrections included. */
export async function pay(c: Ctx, b: Row) {
  manage(c); const person = isId(b.person_id) ? b.person_id : null, p = await c.one("select name from person where id=$1 for update", [person]); if (!p) throw missing();
  if (person === c.me.id) throw denied("Someone else has to pay your own commission.");
  if (!isDate(b.due_on)) throw bad("Choose which payout this is.", "due_on");
  const on = isDate(b.on_date) ? b.on_date : today(); if (on < b.due_on) throw bad(`This payout is due on ${nice(b.due_on)}. It can be paid from that day.`, "on_date");
  await c.q("select 1 from incentive where person_id=$1 for update", [person]);   // an approval or correction can't change while this is being paid
  const lines = await c.q("select l.id, l.amount from incentive_line l join incentive x on x.id=l.incentive_id where x.person_id=$1 and x.stage='approved' and l.payout_id is null and (l.due_on<=$2 or l.amount<0) for update of l", [person, b.due_on]);
  const gross = lines.reduce((a, l) => a + Number(l.amount), 0); if (gross <= 0) throw bad("There is nothing to pay on this payout. It may already be paid.");
  if (b.total != null && Number(b.total) !== gross) throw bad(`This payout is now ${inr(gross)}. Check the figure and pay again.`);
  const tds = Number(b.tds || 0); if (!Number.isSafeInteger(tds) || tds < 0 || tds >= gross) throw bad("Tax deducted should be less than the amount.", "tds");
  const ref = String(b.reference || "").trim().slice(0, 100); if (!ref) throw bad("The payment reference is needed.", "reference");
  const twice = await usedRef(c, ref, "out"); if (twice) throw bad(twice, "reference");
  if (!Array.isArray(b.proof) || !b.proof.length) throw bad("Attach the payment proof: the bank advice or UPI screenshot.", "proof");
  const id = (await c.one("select gen_random_uuid() id"))!.id;
  const j = await post(c, on, `Sales commission paid to ${p.name}`, "incentive", id, [{ account: "6050", debit: gross, dept: "SALES" }, { account: "1000", credit: gross - tds }, { account: "2300", credit: tds }]);
  await c.q("insert into incentive_payout(id,person_id,on_date,gross,tds,reference,journal_id,by_id,sample) values($1,$2,$3,$4,$5,$6,$7,$8,$9)", [id, person, on, gross, tds, ref, j, c.me.id, c.sample]);
  await c.q("update incentive_line set payout_id=$2 where id=any($1::bigint[])", [lines.map((l) => l.id), id]);
  await attach(c, b.proof, "incentive", id);
  await audit(c, "paid commission", "incentive", id, p.name, { gross, tds, reference: ref, due_on: b.due_on });
  await notify(c, person, `${inr(gross - tds)} commission paid`, { detail: `Reference ${ref}`, href: "/w/SALES/incentive" }); c.touched.add("incentive"); return { id };
}

/** Everything the two screens show. Finance and the CEO see all; a salesperson sees their own; the head of Sales sees the team. */
export async function view(q: Q, me: Me) {
  const all = seesMoney(me); if (!all && !me.depts.includes("SALES")) throw denied("Commissions are for Sales and Finance.");
  const team = [me.id, ...(me.heads.includes("SALES") ? me.reports : [])], only = all ? null : team;
  const deals = await q.q(`select d.id deal_id, d.value contract, d.owner_id, d.closed_at::date won_on, s.id school_id, s.name school, s.city, s.contact_name, s.phone, ${ONBOARDED} onboarded,
      x.id, x.stage decision, x.value confirmed, x.rate, x.note, x.decided_at, coalesce(x.person_id, d.owner_id) person_id, p.name person, o.name owner, b.name decided_by
    from deal d join school s on s.id=d.school_id left join incentive x on x.deal_id=d.id left join person p on p.id=coalesce(x.person_id, d.owner_id) left join person o on o.id=d.owner_id left join person b on b.id=x.decided_by
    where d.stage='won' and ($1::uuid[] is null or coalesce(x.person_id, d.owner_id)=any($1::uuid[])) order by d.closed_at desc nulls last limit 500`, [only]);
  const ids = deals.map((d) => d.deal_id), schools = deals.map((d) => d.school_id);
  const invoices = await q.q("select id, deal_id, school_id, number, part, stage, total, subtotal, paid, credited, due_on from invoice where stage<>'void' and (deal_id=any($1::uuid[]) or (deal_id is null and school_id=any($2::uuid[]))) order by due_on nulls last, created_at", [ids, schools]);
  const receipts = await q.q("select r.id, r.invoice_id, r.on_date, r.amount, r.tds, r.reference, r.mode from receipt r join invoice i on i.id=r.invoice_id where i.deal_id=any($1::uuid[]) order by r.on_date desc, r.at desc", [ids]);
  const lines = await q.q("select l.id, l.incentive_id, l.receipt_id, l.base, l.amount, l.earned_on, l.due_on, l.note, y.on_date paid_on, y.reference from incentive_line l left join incentive_payout y on y.id=l.payout_id where l.incentive_id=any($1::uuid[]) order by l.earned_on desc, l.id desc", [deals.map((d) => d.id).filter(Boolean)]);
  const def = (await setting<number>(q, "incentive_rate")) ?? RATE, now = today();
  const rows = deals.map((d) => {
    const inv = invoices.filter((i) => i.deal_id === d.deal_id), value = Number(d.confirmed ?? d.contract ?? 0), rate = Number(d.rate ?? def);
    const rec = receipts.filter((r) => inv.some((i) => i.id === r.invoice_id)).map((r) => { const i = inv.find((i) => i.id === r.invoice_id)!; return { ...r, number: i.number, got: Number(r.amount) + Number(r.tds), base: Math.round(((Number(r.amount) + Number(r.tds)) * Number(i.subtotal)) / Number(i.total)) }; });
    const mine = lines.filter((l) => l.incentive_id === d.id), sum = (l: Row[], k: string) => l.reduce((a, x) => a + Number(x[k]), 0);
    const open: Row[] = inv.filter((i) => Number(i.total) > Number(i.paid)).map((i): Row => ({ ...i, left: Number(i.total) - Number(i.paid) }));
    const next = open.filter((i) => i.due_on).sort((a, b) => (a.due_on < b.due_on ? -1 : 1))[0];
    const eligible = d.decision === "approved" ? share(value, rate) : 0, earned = sum(mine, "amount"), paid = sum(mine.filter((l) => l.paid_on), "amount");
    return { deal_id: d.deal_id, id: d.id, school_id: d.school_id, school: d.school, city: d.city, contact: d.contact_name, phone: d.phone, person_id: d.person_id, person: d.person, owner_id: d.owner_id, owner: d.owner, won_on: d.won_on,
      state: d.decision === "approved" ? "approved" : d.decision === "refused" ? "refused" : d.onboarded ? "verify" : "onboarding", contract: Number(d.contract || 0), value, rate, note: d.note || "", decided_by: d.decided_by, decided_at: d.decided_at,
      possible: d.decision === "refused" ? 0 : share(value, rate), eligible, earned, paid, waiting: earned - paid, received: sum(rec, "got"), base: sum(rec, "base"),
      outstanding: open.reduce((a, i) => a + i.left, 0), overdue: open.filter((i) => i.due_on && i.due_on < now && i.stage !== "draft").reduce((a, i) => a + i.left, 0), next: next ? { on: next.due_on, amount: next.left, issued: next.stage !== "draft" } : null,
      invoices: inv.map((i) => ({ id: i.id, number: i.number, part: i.part, stage: i.stage, total: Number(i.total), subtotal: Number(i.subtotal), left: Number(i.total) - Number(i.paid), due_on: i.due_on })),
      unlinked: all ? invoices.filter((i) => !i.deal_id && i.school_id === d.school_id && Number(i.paid) > Number(i.credited)).map((i) => ({ id: i.id, number: i.number, paid: Number(i.paid) - Number(i.credited) })) : [],
      receipts: rec, lines: mine };
  });
  // what is waiting to be paid, one payout for each person and each 10th
  const unpaid = await q.q("with l as (select l.*, case when l.amount<0 then coalesce((select min(a.due_on) from incentive_line a join incentive y on y.id=a.incentive_id where a.payout_id is null and a.amount>0 and y.stage='approved' and y.person_id=(select person_id from incentive where id=l.incentive_id)), l.due_on) else l.due_on end pay_on from incentive_line l where l.payout_id is null) select x.person_id, p.name person, l.pay_on due_on, sum(l.amount)::bigint amount, json_agg(json_build_object('school', s.name, 'amount', l.amount, 'note', l.note, 'earned_on', l.earned_on) order by l.earned_on, l.id) items from l join incentive x on x.id=l.incentive_id join person p on p.id=x.person_id join school s on s.id=x.school_id where x.stage='approved' and l.amount<>0 and ($1::uuid[] is null or x.person_id=any($1::uuid[])) group by 1,2,3 order by 3,2", [only]);
  // earlier unpaid amounts, corrections included, travel with the next payout
  const carried: Record<string, number> = {}, due = unpaid.map((u) => ({ ...u, amount: Number(u.amount), total: (carried[u.person_id] = (carried[u.person_id] || 0) + Number(u.amount)) }));
  const paidOut = await q.q("select y.id, y.person_id, p.name person, y.on_date, y.gross, y.tds, y.reference, b.name by_name from incentive_payout y join person p on p.id=y.person_id left join person b on b.id=y.by_id where $1::uuid[] is null or y.person_id=any($1::uuid[]) order by y.on_date desc, y.at desc limit 200", [only]);
  const files = await filesOf(q, "incentive", paidOut.map((y) => y.id));
  return { can: { manage: all }, me: me.id, rate: def, rows, due, paid: paidOut.map((y) => ({ ...y, gross: Number(y.gross), tds: Number(y.tds), files: files[y.id] || [] })),
    people: all ? await q.q("select id, name from person where status='active' and 'SALES'=any(depts) order by name") : [],
    log: all ? await q.q("select a.id, a.at, a.action, a.label, a.detail, p.name who from audit a left join person p on p.id=a.actor_id where a.kind='incentive' or a.action in ('linked to sale','split into two terms') order by a.id desc limit 100") : [] };
}

export function incentiveRoutes(db: Q, get: (path: string, f: (me: Me, c: any) => Promise<any>) => void, post_: (path: string, f: (x: Ctx, b: Row, c: any) => Promise<any>) => void) {
  get("/incentives", (me) => view(db, me));
  post_("/incentives/decide", (x, b) => decide(x, b));
  post_("/incentives/pay", (x, b) => pay(x, b));
  post_("/incentives/link", (x, b) => linkInvoice(x, b));
  post_("/incentives/split", (x, b) => splitTerms(x, b));
}
