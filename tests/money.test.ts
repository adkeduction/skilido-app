// Invoices, bills, payroll, bank and reports. Every figure is checked against the ledger.
import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { balance, balanced, day, deal, LAKH, pdf, product, refused, win, world, type World } from "./help.ts"; import { approveInvoice, taxes } from "../server/finance.ts"; import { setClock, today } from "../server/util.ts";
let w: World, vendor = "", fin: World["who"][string], ceo: World["who"][string];
before(async () => { w = await world("2026-09-15"); fin = w.who.shabana; ceo = w.who.dileep; vendor = (await w.who.stores.post("/r/vendor", { name: "Print House", terms_days: 20 })).id; await fin.post("/fin/ledger", { debit: "1000", credit: "3000", amount: 50 * LAKH, memo: "Opening balance", on_date: "2026-04-01" }); });
after(async () => { setClock(null); await w.db.close(); });
const line = (rate: number, o = {}) => ({ description: "Programme", qty: 1, rate, gst_pct: 18, ...o }), draft = (rate: number, o: any = {}) => fin.post("/fin/invoices", { bill_to: "Test School", lines: [line(rate)], ...o }), issue = async (rate: number, o: any = {}) => ceo.post(`/fin/invoices/${(await draft(rate, o)).id}/approve`);
const bill = async (amount: number, o: any = {}, by = fin) => by.post("/fin/bills", { vendor_id: vendor, title: "Supplies", account: "6900", dept: "FIN", amount, confirm_dupe: true, files: [await pdf(w, by)], ...o }), stageOf = (table: string, id: string) => w.db.one(`select stage, paid from ${table} where id=$1`, [id]);

// ───── GST
test("GST splits into two equal halves inside the state and is one amount outside it, and the parts always add up", () => {
  for (const amount of [1, 3, 33, 99, 101, 12_345, 99_999, 1_00_001, 98_76_543]) for (const pct of [0, 0.25, 5, 12, 18, 28]) { const l = [{ qty: 1, rate: amount, gst_pct: pct }, { qty: 2.5, rate: amount, gst_pct: pct }], a = taxes(l, true), b = taxes(l, false); assert.equal(a.cgst, a.sgst); assert.equal(a.igst, 0); assert.equal(b.cgst + b.sgst, 0); for (const t of [a, b]) { assert.equal(t.subtotal + t.cgst + t.sgst + t.igst, t.total); assert.ok(Object.values(t).flat().every(Number.isInteger)); assert.equal(t.subtotal, t.amounts.reduce((x, y) => x + y, 0)); } assert.ok(Math.abs(a.total - b.total) <= 2); }
});
test("The customer's state decides the kind of GST, whatever the capitals or spaces", async () => {
  const a = await draft(1000_00, { state: " telangana " }), b = await draft(1000_00, { state: "Karnataka" }); assert.deepEqual([a.cgst, a.sgst, a.igst, a.total], [90_00, 90_00, 0, 1180_00]); assert.deepEqual([b.cgst, b.sgst, b.igst, b.total], [0, 0, 180_00, 1180_00]);
});
test("An invoice needs sensible lines", async () => { for (const l of [[], [line(0)], [line(-5)], [line(1.5)], [line(100, { qty: 0 })], [line(100, { qty: -1 })], [line(100, { gst_pct: 101 })], [line(100, { gst_pct: -1 })], [line(100, { description: " " })], [line(100, { qty: "lots" })]]) refused(await fin.try("POST", "/fin/invoices", { bill_to: "X", lines: l }), JSON.stringify(l)); });

// ───── invoices
test("Invoice numbers run without gaps or repeats, even when approvals fail or arrive together, and restart each April", async () => {
  day("2026-03-31"); try { assert.equal((await issue(700_00)).number, "SKL/25-26/0001"); } finally { day("2026-09-15"); }
  const before = (await fin.get("/fin/invoices")).filter((i: any) => i.number?.includes("/26-27/")).length, ids: string[] = []; for (let i = 0; i < 6; i++) ids.push((await draft(1000_00 + i)).id);
  await assert.rejects(w.hq(async (c) => { await approveInvoice(c, ids[0]); throw new Error("power cut"); }), /power cut/); const done = await Promise.all([...ids, ids[0], ids[1]].map((id) => ceo.try("POST", `/fin/invoices/${id}/approve`))); assert.equal(done.filter((r) => r.status === 200).length, 6);
  await fin.post(`/fin/invoices/${(await draft(500_00)).id}/void`, { why: "Not needed" }); await issue(700_00); const n = (await w.db.q("select number from invoice where number like '%/26-27/%' order by number")).map((r) => r.number); assert.deepEqual(n, Array.from({ length: before + 7 }, (_, i) => `SKL/26-27/${String(i + 1).padStart(4, "0")}`));
});
test("Approving an invoice posts the sale once, and approving it again is refused", async () => {
  const d = await draft(2000_00), [owed, tax] = [await balance(w, "1100"), await balance(w, "2100")]; refused(await fin.try("POST", `/fin/invoices/${d.id}/approve`), "the person who made it does not approve it"); await ceo.post(`/fin/invoices/${d.id}/approve`); refused(await ceo.try("POST", `/fin/invoices/${d.id}/approve`)); assert.equal((await balance(w, "1100")) - owed, 2360_00); assert.equal((await balance(w, "2100")) - tax, -360_00);
});
test("An approved invoice cannot be edited", async () => { const i = await issue(1000_00); refused(await fin.try("PATCH", `/fin/invoices/${i.id}`, { bill_to: "Other", lines: [line(1)] })); });
test("When payment is due at once, the invoice is due on the day it is issued", async () => {
  const co = (await ceo.get("/settings")).company; await ceo.post("/settings", { key: "company", value: { ...co, terms_days: 0 } }); try { assert.equal((await issue(100_00)).due_on, today()); } finally { await ceo.post("/settings", { key: "company", value: co }); }
});
test("Money received can't be more than is due, zero, negative, part of a paisa, or dated before the invoice or after today", async () => {
  const i = await issue(1000_00), go = (b: any) => fin.try("POST", `/fin/invoices/${i.id}/receive`, { amount: 100_00, reference: "R1", ...b }); for (const b of [{ amount: 1180_01 }, { amount: 0 }, { amount: -5 }, { amount: 10.5 }, { amount: "abc" }, { on_date: "2026-09-14" }, { on_date: "2026-09-16" }, { on_date: "2026-02-31" }, { reference: " " }]) refused(await go(b), JSON.stringify(b)); assert.equal((await stageOf("invoice", i.id))!.paid, 0);
  await go({ amount: 1000_00 }); assert.deepEqual(await stageOf("invoice", i.id), { stage: "part_paid", paid: 1000_00 }); refused(await go({ amount: 180_01, reference: "R2" })); await go({ amount: 180_00, reference: "R2" }); assert.deepEqual(await stageOf("invoice", i.id), { stage: "paid", paid: 1180_00 }); refused(await go({ amount: 1, reference: "R3" }));
});
test("Sending the same receipt twice records it once", async () => {
  const i = await issue(1000_00), bank = await balance(w, "1000"), r = await Promise.all([1, 2].map(() => fin.try("POST", `/fin/invoices/${i.id}/receive`, { amount: 400_00, reference: "UTR-9" }))); assert.deepEqual(r.map((x) => x.status).sort(), [200, 409]); assert.equal((await balance(w, "1000")) - bank, 400_00);
});
test("Voiding keeps the number, reverses the entry and needs a reason, and is refused once money has come in", async () => {
  const owed = await balance(w, "1100"), i = await issue(1000_00); refused(await fin.try("POST", `/fin/invoices/${i.id}/void`, {})); await fin.post(`/fin/invoices/${i.id}/void`, { why: "Wrong school" }); assert.equal(await balance(w, "1100"), owed); assert.equal((await fin.get(`/fin/invoices/${i.id}`)).number, i.number); refused(await fin.try("POST", `/fin/invoices/${i.id}/void`, { why: "Again" })); refused(await fin.try("POST", `/fin/invoices/${i.id}/receive`, { amount: 1, reference: "x" }));
  const p = await issue(1000_00); await fin.post(`/fin/invoices/${p.id}/receive`, { amount: 1_00, reference: "x" }); refused(await fin.try("POST", `/fin/invoices/${p.id}/void`, { why: "Too late" }));
});

// ───── bills and money going out
test("A bill at or above the limit waits for the CEO, and one below it does not", async () => {
  const small = await bill(LAKH - 1), big = await bill(LAKH); assert.equal((await fin.post(`/fin/bills/${small.id}/approve`)).stage, "approved"); assert.equal((await fin.post(`/fin/bills/${big.id}/approve`)).stage, "waiting"); refused(await fin.try("POST", `/fin/bills/${big.id}/approve`)); refused(await fin.try("POST", `/fin/bills/${big.id}/pay`, { amount: 1, reference: "x" })); assert.ok((await ceo.get("/requests")).waiting.some((x: any) => x.id === big.id)); assert.equal((await ceo.post(`/fin/bills/${big.id}/approve`)).stage, "approved");
});
test("GST counts towards the approval limit", async () => { const b = await bill(LAKH - 10_000_00, { gst: 10_000_00 }); assert.equal((await fin.post(`/fin/bills/${b.id}/approve`)).stage, "waiting"); });
test("A large bill the CEO added needs a second person, and that person can approve it", async () => {
  const b = await bill(2 * LAKH, {}, ceo); refused(await ceo.try("POST", `/fin/bills/${b.id}/approve`)); await fin.try("POST", `/fin/bills/${b.id}/approve`); await ceo.try("POST", `/fin/bills/${b.id}/approve`); assert.equal((await stageOf("bill", b.id))!.stage, "approved");
});
test("A bill can't be paid before approval, beyond what is left, or twice", async () => {
  const b = await bill(1000_00, { gst: 180_00 }), pay = async (amount: number, reference: string) => fin.try("POST", `/fin/bills/${b.id}/pay`, { amount, reference, proof: [await pdf(w, fin)] }); refused(await pay(1, "a")); await fin.post(`/fin/bills/${b.id}/approve`); refused(await pay(1180_01, "a")); assert.equal((await pay(1180_00, "a")).status, 200); refused(await pay(1180_00, "a")); refused(await fin.try("POST", `/fin/bills/${b.id}/void`, { why: "x" }));
});
test("Sending the same part payment of a bill twice records it once", async () => {
  const b = await bill(1000_00); await fin.post(`/fin/bills/${b.id}/approve`); for (let i = 0; i < 2; i++) await fin.try("POST", `/fin/bills/${b.id}/pay`, { amount: 400_00, reference: "NEFT-77", proof: [await pdf(w, fin)] }); assert.equal((await stageOf("bill", b.id))!.paid, 400_00);
});
test("The same supplier bill number can't be entered twice unless the first was voided", async () => { const b = await bill(100_00, { vendor_ref: "INV-1" }); refused(await fin.try("POST", "/fin/bills", { vendor_id: vendor, title: "Again", account: "6900", amount: 100_00, vendor_ref: "INV-1" })); await fin.post(`/fin/bills/${b.id}/void`, { why: "Wrong amount" }); await bill(100_00, { vendor_ref: "INV-1" }); });
test("Money can't leave the bank above the limit through a direct ledger entry without the CEO", async () => { const before = await balance(w, "1000"); await fin.try("POST", "/fin/ledger", { debit: "6900", credit: "1000", amount: 5 * LAKH, memo: "Misc" }); assert.equal(await balance(w, "1000"), before); });
test("A direct entry can't touch what invoices, bills and stock control", async () => { for (const x of ["1100", "1200", "2000", "2050"]) for (const b of [{ debit: x, credit: "1000" }, { debit: "1000", credit: x }]) refused(await fin.try("POST", "/fin/ledger", { ...b, amount: 100, memo: "x" })); refused(await fin.try("POST", "/fin/ledger", { debit: "1000", credit: "1000", amount: 100, memo: "x" })); });
test("Every claim is approved by the CEO alone, and nobody approves or pays their own", async () => {
  const f = w.who.fellow1, a = w.who.arrif, small = await f.post("/requests", { type: "expense", title: "Cab", amount: 500_00, account: "6400", no_receipt: "Auto" }), big = await f.post("/requests", { type: "expense", title: "Event", amount: LAKH, account: "6300", no_receipt: "Cash" });
  refused(await f.try("POST", `/requests/${small.id}/decide`, { yes: true })); refused(await a.try("POST", `/requests/${small.id}/decide`, { yes: true })); refused(await fin.try("POST", `/requests/${big.id}/pay`, { reference: "x", proof: [await pdf(w, fin)] })); await ceo.post(`/requests/${small.id}/decide`, { yes: true }); await ceo.post(`/requests/${big.id}/decide`, { yes: true });
  const bank = await balance(w, "1000"); refused(await f.try("POST", `/requests/${big.id}/pay`, { reference: "x", proof: [await pdf(w, f)] })); await fin.post(`/requests/${big.id}/pay`, { reference: "x", proof: [await pdf(w, fin)] }); refused(await fin.try("POST", `/requests/${big.id}/pay`, { reference: "x", proof: [await pdf(w, fin)] })); assert.equal(bank - (await balance(w, "1000")), LAKH);
  const own = await fin.post("/requests", { type: "expense", title: "Stationery", amount: 100_00, account: "6200", no_receipt: "Lost" }); refused(await fin.try("POST", `/requests/${own.id}/decide`, { yes: true })); await ceo.post(`/requests/${own.id}/decide`, { yes: true }); refused(await fin.try("POST", `/requests/${own.id}/pay`, { reference: "x", proof: [await pdf(w, fin)] })); await ceo.post(`/requests/${own.id}/pay`, { reference: "x", proof: [await pdf(w, ceo)] });
  const boss = await ceo.post("/requests", { type: "expense", title: "Flight", amount: 2 * LAKH, account: "6400", no_receipt: "Pending" }); refused(await ceo.try("POST", `/requests/${boss.id}/decide`, { yes: true })); await fin.post(`/requests/${boss.id}/decide`, { yes: true });
});

// ───── payroll
test("Payroll takes off unpaid leave and days before joining, and posts exactly once", async () => {
  const p = async (username: string, joined_on: string, salary: number, tax = 0) => { const { id } = await ceo.post("/people", { username, name: username, depts: ["OPS"], joined_on }); await fin.post(`/people/${id}/pay`, { salary_month: salary, tax_month: tax }); return id; }, full = await p("fulltime", "2026-01-01", 31_000_00, 1_000_00), mid = await p("midmonth", "2026-08-17", 31_000_00), away = await p("away", "2026-01-01", 31_000_00); await p("future", "2026-09-01", 31_000_00);
  await w.db.q("insert into request(key,type,title,from_on,to_on,leave_type,requester_id,stage) values('R-x','leave','Unpaid','2026-07-30','2026-08-05','Unpaid',$1,'done')", [away]);
  const { id } = await fin.post("/payroll", { month: "2026-08-10" }), again = await fin.post("/payroll", { month: "2026-08-01" }); assert.notEqual(id, again.id); assert.equal((await w.db.q("select 1 from payroll")).length, 1); const slips = Object.fromEntries((await w.db.q("select person_id, unpaid_days, cut, tax, net from payslip where payroll_id=$1", [again.id])).map((r) => [r.person_id, r]));
  assert.equal(Object.keys(slips).length, 3); assert.deepEqual([slips[full].cut, slips[full].tax, slips[full].net], [0, 1_000_00, 30_000_00]); assert.deepEqual([slips[mid].unpaid_days, slips[mid].net], [16, 15_000_00]); assert.deepEqual([slips[away].unpaid_days, slips[away].net], [5, 26_000_00]);
  const step = (who: typeof fin, to: string) => who.try("POST", `/payroll/${again.id}/${to}`), before = [await balance(w, "6000"), await balance(w, "1000"), await balance(w, "2300")]; refused(await step(fin, "approved")); refused(await step(ceo, "approved")); await step(fin, "waiting"); refused(await step(fin, "approved")); refused(await step(fin, "paid")); refused(await fin.try("POST", "/payroll", { month: "2026-08-01" })); assert.equal((await step(ceo, "approved")).status, 200); refused(await step(ceo, "approved")); assert.equal((await step(fin, "paid")).status, 200); refused(await step(fin, "paid"));
  assert.equal((await balance(w, "6000")) - before[0], 72_000_00); assert.equal(before[1] - (await balance(w, "1000")), 71_000_00); assert.equal((await balance(w, "2300")) - before[2], -1_000_00); assert.equal(await balance(w, "2200"), 0);
});

// ───── bank
test("Importing the same bank statement twice adds nothing the second time, even with two identical lines", async () => {
  const csv = "Date,Narration,Ref No,Debit,Credit\n10/09/2026,Tea stall,,50.00,\n10/09/2026,Tea stall,,50.00,\n2026-09-11,\"Refund, \"\"Acme\"\"\",Z1,,\"1,200.50\""; const a = await fin.post("/fin/bank", { csv }), b = await fin.post("/fin/bank", { csv }); assert.deepEqual([a.added, a.skipped, b.added, b.skipped], [3, 0, 0, 3]); assert.deepEqual((await w.db.q("select amount from bank_txn order by amount")).map((r) => r.amount), [-50_00, -50_00, 1200_50]);
});
test("A bank line matches a ledger entry only when exactly one fits and the references agree, and an entry is used once", async () => {
  const take = async (n: number, ref: string) => { const i = await issue(n); await fin.post(`/fin/invoices/${i.id}/receive`, { amount: i.total, reference: ref }); return i.total / 100; }, one = await take(7_777_00, "UTR-A"), x = await take(8_888_00, "UTR-B"); await take(8_888_00, "UTR-C"); const odd = await take(9_999_00, "UTR-D");
  const r = await fin.post("/fin/bank", { csv: `Date,Description,Reference,Amount\n2026-09-15,One,,${one}\n2026-09-15,Unclear,,${x}\n2026-09-15,Clear,utr-c,${x}\n2026-09-15,Different,UTR-ZZZ,${odd}` }); assert.equal(r.matched, 2); const b = await fin.get("/fin/bank"), row = (d: string) => b.rows.find((t: any) => t.description === d); assert.ok(row("One").line_id); assert.ok(row("Clear").line_id); assert.equal(row("Unclear").line_id, null); assert.equal(row("Different").line_id, null);
  refused(await fin.try("POST", `/fin/bank/${row("Unclear").id}`, { line_id: row("One").line_id })); refused(await fin.try("POST", `/fin/bank/${row("Unclear").id}`, { line_id: row("Clear").line_id })); await fin.post(`/fin/bank/${row("Unclear").id}`, { line_id: row("Unclear").options[0].id });
});
test("A statement HQ can't read is refused whole, with nothing half-imported", async () => { const n = (await w.db.q("select 1 from bank_txn")).length; for (const csv of ["", "Date,Description,Amount", "a,b,c\n1,2,3", "Date,Description,Amount\n2026-09-10,Fine,10\n31/02/2026,Bad,10", "Date,Description,Amount\n2026-09-10,Fine,10\n2026-09-10,Zero,0", "Date,Amount,Description\n2026-09-10,10"]) refused(await fin.try("POST", "/fin/bank", { csv }), csv); assert.equal((await w.db.q("select 1 from bank_txn")).length, n); });
test("A statement with one amount column and a Dr/Cr column does not turn payments into receipts", async () => { const r = await fin.try("POST", "/fin/bank", { csv: "Date,Description,Amount,Dr/Cr\n2026-09-12,Electricity bill,4321.00,Dr" }); if (r.status === 200) assert.equal((await w.db.one("select amount from bank_txn where description='Electricity bill'"))!.amount, -4321_00); else refused(r); });

// ───── closed books and the ledger itself
test("Nothing can be posted into closed books, and only the CEO can reopen them", async () => {
  refused(await w.who.arrif.try("POST", "/settings", { key: "books_closed_to", value: "2026-08-31" })); await fin.post("/settings", { key: "books_closed_to", value: "2026-08-31" }); const e = { debit: "6900", credit: "1000", amount: 100, memo: "Late" };
  refused(await fin.try("POST", "/fin/ledger", { ...e, on_date: "2026-08-31" })); refused(await ceo.try("POST", "/fin/ledger", { ...e, on_date: "2026-05-01" })); await fin.post("/fin/ledger", { ...e, on_date: "2026-09-01" }); for (const value of [null, "2026-07-31"]) refused(await fin.try("POST", "/settings", { key: "books_closed_to", value })); refused(await ceo.try("POST", "/settings", { key: "books_closed_to", value: "2026-09-15" })); await ceo.post("/settings", { key: "books_closed_to", value: null });
});
test("The database itself refuses to change, delete, empty or unbalance the ledger, the audit trail or stock movements", async () => {
  for (const t of ["journal", "journal_line", "audit"]) for (const sql of [`update ${t} set id=id`, `delete from ${t}`, `truncate ${t} cascade`]) await assert.rejects(w.db.q(sql), /can't be changed/, sql); await assert.rejects(w.db.q("truncate move cascade"), /can't be changed/);
  const j = "insert into journal(on_date,memo,source) values('2026-09-15','x','manual') returning id"; await assert.rejects(w.db.q(j), /balance/); await assert.rejects(w.db.tx(async (t) => { const id = (await t.one(j))!.id; await t.q("insert into journal_line(journal_id,account,debit) values($1,'1000',5)", [id]); }), /balance/); await assert.rejects(w.db.q("insert into journal_line(journal_id,account,debit) select id,'1000',5 from journal limit 1"), /balance/);
});

// ───── deals to money
test("A won deal's advance and balance add up to its exact value", async () => { for (const [i, [value, pct]] of [[LAKH + 1, 33], [99_999, 40], [LAKH, 0], [LAKH, 100]].entries()) { const d = await deal(w, "fellow1", `Odd Amount ${i}`, { deal: { value, advance_pct: pct } }); await win(w, "fellow1", d.deal); const v = await w.db.q("select subtotal from invoice where deal_id=$1", [d.deal]); assert.equal(v.reduce((s, r) => s + r.subtotal, 0), value); assert.equal(v.length, pct % 100 ? 2 : 1); } });
test("Income goes to the account and product of what was sold", async () => { const p = await product(w, "Skilido One"), before = await balance(w, "4100"), i = await issue(1000_00, { lines: [line(1000_00, { product_id: p })] }); assert.equal(before - (await balance(w, "4100")), 1000_00); await fin.post(`/fin/invoices/${i.id}/void`, { why: "test" }); });

// Runs last, over everything above.
test("Every report agrees with the ledger to the paisa", async () => {
  await fin.post("/fin/budget", { month: "2026-09-01", account: "6900", dept: "FIN", amount: LAKH, repeat: true }); assert.equal((await w.db.q("select 1 from budget")).length, 7); await balanced(w); const t = await fin.get("/fin/trial"), sum = (f: (r: any) => number, ok = (_: any) => true) => t.filter(ok).reduce((s: number, r: any) => s + f(r), 0), net = (code: string) => { const r = t.find((x: any) => x.code === code); return r.debit - r.credit; }; assert.equal(sum((r) => r.debit - r.credit), 0);
  const R = "from=2026-03-01&to=2026-09-15", pl = await fin.get(`/fin/profit?${R}`), cash = await fin.get(`/fin/cash?${R}`), owed = await fin.get("/fin/owed"), by = async (k: string) => { const r = await fin.get(`/fin/profitability?by=${k}&${R}`); return [...r.rows, r.shared].reduce((s: number, x: any) => s + x.income - x.cost, 0); }, spend = await fin.get(`/fin/spend?${R}`), bud = await fin.get("/fin/budget?year=1"), bank = await fin.get("/fin/bank"), total = (a: any[]) => a.reduce((s, x) => s + Number(x.v), 0);
  assert.equal(pl.income.total, sum((r) => r.credit - r.debit, (r) => r.type === "income")); assert.equal(pl.expense.total, sum((r) => r.debit - r.credit, (r) => r.type === "expense")); assert.equal(pl.profit.total, pl.income.total - pl.expense.total); assert.equal(Object.values(pl.profit.by).reduce((a: number, b: any) => a + b, 0), pl.profit.total);
  assert.equal(cash.closing, net("1000")); assert.equal(cash.flow.at(-1).close, net("1000")); assert.equal(bank.ledger, net("1000")); assert.equal(owed.receivable.total, net("1100")); assert.equal(owed.payable.total, -net("2000")); for (const k of ["school", "product", "vertical"]) assert.equal(await by(k), pl.profit.total, k);
  for (const k of ["daily", "monthly", "behaves", "recurring", "accounts", "depts"]) assert.equal(total(spend[k]), pl.expense.total, k); assert.equal(bud.actual, pl.expense.total); assert.equal((await ceo.get("/command")).cash.now, net("1000"));
});
test("A school that keeps back TDS settles the invoice in full: the bank gets the rest and the TDS is ours to claim", async () => {
  const i = await issue(10000_00), [bank, claim, owed] = [await balance(w, "1000"), await balance(w, "1310"), await balance(w, "1100")];
  // ₹11,800 invoice (₹10,000 + 18% GST); the school keeps back 2% TDS on ₹10,000 and pays ₹11,600
  refused(await fin.try("POST", `/fin/invoices/${i.id}/receive`, { amount: 11800_00, tds: 200_00, reference: "UTR-T1" }), "more than is due once TDS is counted");
  await fin.post(`/fin/invoices/${i.id}/receive`, { amount: 11600_00, tds: 200_00, reference: "UTR-T1" });
  assert.deepEqual([await balance(w, "1000") - bank, await balance(w, "1310") - claim, await balance(w, "1100") - owed], [11600_00, 200_00, -11800_00]);
  assert.equal((await stageOf("invoice", i.id))!.stage, "paid"); await balanced(w);
});
test("A bank reference is recorded once on each side of the bank, wherever it was first used", async () => {
  const a = await issue(1000_00), b = await issue(1000_00);
  await fin.post(`/fin/invoices/${a.id}/receive`, { amount: 500_00, reference: "UTR-ONCE" });
  const again = await fin.try("POST", `/fin/invoices/${b.id}/receive`, { amount: 500_00, reference: " utr-once " }); assert.equal(again.status, 400); assert.match(again.body.error, /already recorded, on invoice/);
  const entry = await fin.try("POST", "/fin/entries", { way: "in", amount: 500_00, account: "4000", reference: "UTR-ONCE" }); assert.equal(entry.status, 400, "the same reference as money in on the cash book");
  assert.equal((await fin.try("POST", "/fin/entries", { way: "out", amount: 500_00, account: "6900", reference: "UTR-ONCE" })).status, 200, "money out is the other side of the bank");
});
test("Paying a bill with TDS kept back: the supplier's balance is settled, the bank pays the rest, and the TDS is owed to the government", async () => {
  const b = await bill(10000_00, { gst: 1800_00 }); assert.equal((await fin.post(`/fin/bills/${b.id}/approve`)).stage, "approved");
  const [bank, gov, sup] = [await balance(w, "1000"), await balance(w, "2310"), await balance(w, "2000")];
  await fin.post(`/fin/bills/${b.id}/pay`, { amount: 10800_00, tds: 1000_00, reference: "PAY-T1", proof: [await pdf(w, fin)] });
  assert.deepEqual([await balance(w, "1000") - bank, await balance(w, "2310") - gov, await balance(w, "2000") - sup], [-10800_00, -1000_00, 11800_00]);
  assert.equal((await stageOf("bill", b.id))!.stage, "paid"); await balanced(w);
});
test("CGST and SGST or IGST follow the place of supply by GST state code, and a GSTIN that disagrees with its state is refused", async () => {
  await w.db.q("update setting set value=jsonb_set(value,'{gstin}','\"36AAAAA0000A1Z5\"') where key='company'");
  const local = await draft(1000_00, { gstin: "36BBBBB1111B1Z5", state: "" }), away = await draft(1000_00, { gstin: "29CCCCC2222C1Z5", state: "" }), named = await draft(1000_00, { state: "Karnataka" }), spelled = await draft(1000_00, { state: "telangana " });
  assert.deepEqual([local.cgst, local.igst, local.place_of_supply], [90_00, 0, "36"]); assert.deepEqual([away.cgst, away.igst, away.place_of_supply], [0, 180_00, "29"]); assert.equal(named.igst, 180_00); assert.equal(spelled.cgst, 90_00);
  refused(await fin.try("POST", "/fin/invoices", { bill_to: "X", lines: [line(100_00)], gstin: "29CCCCC2222C1Z5", state: "Telangana" }), "GSTIN of Karnataka with the state Telangana");
  refused(await fin.try("POST", "/fin/invoices", { bill_to: "X", lines: [line(100_00)], gstin: "not-a-gstin" }));
  await w.db.q("update setting set value=jsonb_set(value,'{gstin}','\"\"') where key='company'");
});
test("A credit note takes value and GST off an approved invoice once a second person approves it; a debit note is an invoice of its own", async () => {
  const i = await issue(10000_00), [owed, tax, sales] = [await balance(w, "1100"), await balance(w, "2100"), await balance(w, "4000")];
  refused(await fin.try("POST", `/fin/invoices/${i.id}/credit-notes`, { amount: 1000_00 }), "a reason is needed");
  refused(await fin.try("POST", `/fin/invoices/${i.id}/credit-notes`, { amount: 10001_00, reason: "Fewer students" }), "more than is owed");
  const n = await fin.post(`/fin/invoices/${i.id}/credit-notes`, { amount: 1000_00, reason: "Fewer students joined" }); assert.deepEqual([n.subtotal, n.cgst + n.sgst + n.igst, n.total, n.stage], [1000_00, 180_00, 1180_00, "draft"]);
  assert.equal(await balance(w, "1100"), owed, "a draft changes nothing"); refused(await fin.try("POST", `/fin/credit-notes/${n.id}/approve`), "the maker does not approve it");
  const ok = await ceo.post(`/fin/credit-notes/${n.id}/approve`); assert.match(ok.number, /\/CN\/26-27\/\d{4}$/);
  assert.deepEqual([await balance(w, "1100") - owed, await balance(w, "2100") - tax, await balance(w, "4000") - sales], [-1180_00, 180_00, 1000_00]);
  const after = await fin.get(`/fin/invoices/${i.id}`); assert.equal(after.total - after.paid, 11800_00 - 1180_00); assert.equal(after.credited, 1180_00); assert.equal(after.credit_notes.length, 1);
  const dn = await fin.post(`/fin/invoices/${i.id}/debit-note`, { lines: [line(500_00, { description: "Extra kits" })] }); assert.equal(dn.kind, "debit_note"); assert.equal(dn.total, 590_00);
  const dnOk = await ceo.post(`/fin/invoices/${dn.id}/approve`); assert.match(dnOk.number, /\/DN\/26-27\/\d{4}$/); assert.equal((await fin.get(`/fin/invoices/${i.id}`)).debit_notes.length, 1);
  assert.equal((await fin.try("GET", `/fin/credit-notes/${n.id}/pdf`)).status, 200); await balanced(w);
});
test("The month's tax summary splits GST charged by type, takes off credit notes, agrees with the books, and shows TDS both ways", async () => {
  await ceo.post(`/fin/invoices/${(await draft(1000_00, { gstin: "29CCCCC2222C1Z5", state: "" })).id}/approve`);
  const t = await fin.get("/fin/tax?month=2026-09-15"); assert.equal(t.output.total, t.books, "invoices, credit notes and cash book GST add up to what the books say");
  assert.equal(t.output.cgst + t.output.sgst + t.output.igst + t.output.other, t.output.total); assert.ok(t.output.igst >= 180_00, `igst ${t.output.igst}`); assert.ok(t.invoices.some((r: any) => r.place_of_supply === "29"), "a Karnataka invoice is listed");
  assert.ok(t.credit_notes.length >= 1 && t.tds.claim >= 200_00 && t.tds.owed >= 1000_00, JSON.stringify(t.tds)); assert.equal(t.net, t.output.total - t.input);
  refused(await w.who.arrif.try("GET", "/fin/tax"), "Sales does not see the tax summary");
});
