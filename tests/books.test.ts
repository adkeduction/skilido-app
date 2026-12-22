// Books: the bank statement beside the accounting entries. Matching only links the two and never touches a posted entry; every balance is the ledger's own; GST splits into CGST, SGST and IGST with nothing left over.
import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { balance, balanced, billDoc, call, day, LAKH, pdf, refused, world, type World } from "./help.ts"; import { setClock } from "../server/util.ts";
let w: World, fin: World["who"][string], ceo: World["who"][string], inv: any, cashA: any, cashB: any;
const sum = (rows: any[], k: string) => rows.reduce((t, r) => t + (r[k] || 0), 0), books = (who = fin) => who.get("/fin/books/bank"), line = (d: any, name: string) => d.rows.find((r: any) => r.description === name);
/** Every posted line, exactly as it stands. Matching must leave this text unchanged. */
const ledger = async () => (await w.db.one("select (select count(*) from journal)::int journals, (select string_agg(l.id||':'||l.journal_id||':'||l.account||':'||l.debit||':'||l.credit, ',' order by l.id) from journal_line l) lines, (select string_agg(j.id||':'||j.on_date||':'||j.memo||':'||coalesce(j.reverses::text,''), ',' order by j.seq) from journal j) heads"))!;
const invoice = async (rate: number, o: any = {}) => ceo.post(`/fin/invoices/${(await fin.post("/fin/invoices", { bill_to: "Test School", state: "Telangana", lines: [{ description: "Programme", qty: 1, rate, gst_pct: 18 }], ...o })).id}/approve`);
const bill = async (vendor: string, amount: number, gst: number) => { const b = await fin.post("/fin/bills", { vendor_id: vendor, title: "Printing", account: "6900", dept: "FIN", amount, gst, confirm_dupe: true }); await billDoc(w, fin, b.id); await ceo.post(`/fin/bills/${b.id}/approve`); return b; };
before(async () => {
  w = await world("2026-09-15"); fin = w.who.shabana; ceo = w.who.dileep; const vendor = async (name: string, o: any = {}) => (await w.who.stores.post("/r/vendor", { name, terms_days: 20, ...o })).id as string;
  await fin.post("/fin/ledger", { debit: "1000", credit: "3000", amount: 50 * LAKH, memo: "Opening balance", on_date: "2026-04-01" });
  const local = await vendor("Print House", { state: "Telangana" }), far = await vendor("Bengaluru Paper", { gstin: "29ABCDE1234F1Z5", state: "Karnataka" }), unknown = await vendor("Roadside Stall", { state: "Somewhere" });
  inv = await invoice(10000_00); await invoice(2000_00, { state: "Karnataka", lines: [{ description: "Kits", qty: 1, rate: 2000_00, gst_pct: 12 }] });
  const paid = await bill(local, 5000_00, 900_00); await bill(local, 5005_00, 901_00); await bill(far, 3000_00, 541_00); await bill(unknown, 1000_00, 100_00);
  await fin.post(`/fin/invoices/${inv.id}/receive`, { amount: 5000_00, reference: "UTR-BK-1" }); await fin.post(`/fin/bills/${paid.id}/pay`, { amount: 5900_00, reference: "PAY-BK-1", proof: [await pdf(w, fin)] });
  const cash = (reference: string) => fin.post("/fin/entries", { way: "out", amount: 250_00, account: "6500", party: "Tea stall", reference }); cashA = await cash("UPI-A"); cashB = await cash("UPI-B");
  await fin.post("/fin/entries", { way: "out", amount: 1180_00, gst: 180_00, gst_rate: 18, account: "6500", party: "Audit and Co", reference: "UPI-BK-3" }); await fin.post("/fin/entries", { way: "in", amount: 590_00, gst: 90_00, gst_rate: 18, account: "4200", party: "Workshop fees", reference: "UPI-BK-4" });
  await balanced(w);
});
after(async () => { setClock(null); await w.db.close(); });

test("GST collected and GST paid each split into CGST, SGST, IGST and not split, and the parts add up to the figure", async () => {
  for (const [per, at] of [["month", "2026-09-01"], ["quarter", "2026-09-01"], ["year", "2026-09-01"], ["month", "2026-08-01"]]) { const v = await fin.get(`/fin/tax-view?period=${per}&at=${at}`), o = v.split.out, i = v.split.in;
    assert.equal(o.cgst + o.sgst + o.igst + o.none, v.figures.gst_out, `${per} collected`); assert.equal(i.cgst + i.sgst + i.igst + i.none, v.figures.gst_in, `${per} paid`);
    for (const r of v.rows) { if (r.gst_out) assert.equal(r.supply === "none" ? 0 : r.cgst + r.sgst + r.igst, r.supply === "none" ? 0 : r.gst_out, "a collected row splits whole"); if (r.gst_in) assert.equal(r.in_supply === "none" ? 0 : r.in_cgst + r.in_sgst + r.in_igst, r.in_supply === "none" ? 0 : r.gst_in, "a paid row splits whole"); }
    assert.equal(sum(v.rows, "cgst"), o.cgst); assert.equal(sum(v.rows, "in_igst"), i.igst); assert.equal(sum(v.rows.filter((r: any) => r.in_supply === "none"), "gst_in"), i.none); }
  const v = await fin.get("/fin/tax-view?period=month&at=2026-09-01");
  assert.deepEqual(v.split.out, { cgst: 900_00, sgst: 900_00, igst: 240_00, none: 90_00 }, "the same state is two halves, another state is IGST, and the cash book has no state to go by");
  assert.deepEqual(v.split.in, { cgst: 450_00 + 450_50, sgst: 450_00 + 450_50, igst: 541_00, none: 100_00 + 180_00 }, "a supplier in the state, one outside it, one whose state HQ can't read, and the cash book");
  assert.deepEqual([v.figures.gst_out, v.figures.gst_in], [2130_00, 2622_00]); assert.equal(v.balance.gst, v.balance_open.gst + v.figures.net - v.paid.gst, "what is still owed is what was brought forward, plus the period, less what was paid");
  const odd = await bill(await w.id("select id from vendor where name='Print House'"), 100_00, 5_01), r = (await fin.get("/fin/tax-view?period=month&at=2026-09-01")).rows.find((x: any) => x.t === `bill:${odd.id}`); assert.deepEqual([r.in_cgst, r.in_sgst, r.in_igst], [2_50, 2_51, 0], "an odd paisa goes to one half, never lost");
});

test("The bank view holds every statement line with its state, and the books and the statement are summed from their own records", async () => {
  const r = await fin.post("/fin/bank", { csv: "Date,Description,Reference,Amount\n2026-09-15,NEFT TEST SCHOOL,UTR-BK-1,5000.00\n2026-09-14,Tea,,-250.00\n2026-09-13,Tea again,UPI-B,-250.00\n2026-09-12,Unknown charge,,-77.00" }); assert.deepEqual([r.added, r.matched], [4, 1]);
  const d = await books(); assert.equal(d.book, await balance(w, "1000")); assert.equal(d.bank, 5000_00 - 250_00 - 250_00 - 77_00); assert.equal(d.diff, d.book - d.bank); assert.deepEqual([d.lines, d.open.bank, d.first, d.last], [4, 3, "2026-09-12", "2026-09-15"]);
  const got = line(d, "NEFT TEST SCHOOL"); assert.equal(got.matched.t, `invoice:${inv.id}`, "a matched line opens the invoice it paid"); assert.equal(got.matched.reference, "UTR-BK-1"); assert.deepEqual(got.suggest, []);
  assert.equal(d.open.book, d.free.length); assert.ok(d.free.some((x: any) => x.t === `entry:${cashA.id}`) && d.free.some((x: any) => x.memo === "Opening balance" && x.t === null)); assert.ok(!d.free.some((x: any) => x.line_id === got.matched.line_id), "an entry on the statement is not listed as missing from it");
  assert.equal(sum(d.free, "amount") + got.amount, d.book, "the entries not on the statement and the matched ones make up the whole bank account");
});

test("An unmatched bank line is offered the book entries of the same amount within a few days, the likeliest first", async () => {
  const d = await books(), again = line(d, "Tea again"), tea = line(d, "Tea"), none = line(d, "Unknown charge");
  assert.equal(again.suggest.length, 2); assert.deepEqual([again.suggest[0].t, again.suggest[0].same_ref, again.suggest[0].sure, again.suggest[0].gap, again.suggest[1].sure], [`entry:${cashB.id}`, true, true, 2, false], "the entry with the same reference comes first"); assert.match(again.suggest[0].why, /^Same amount, 2 days apart, same reference$/);
  assert.equal(tea.suggest.length, 2); assert.ok(tea.suggest.every((x: any) => !x.sure && x.amount === -250_00 && x.gap === 1), "two entries fit equally, so neither is put forward as the one"); assert.deepEqual(none.suggest, []);
  for (const x of d.free.filter((f: any) => f.t === `entry:${cashA.id}` || f.t === `entry:${cashB.id}`)) assert.equal(x.wanted, 2);
  // an entry dated more than five days from the bank line is not suggested
  day("2026-09-25"); try { await fin.post("/fin/entries", { way: "out", amount: 77_00, account: "6500", party: "Late charge", reference: "UPI-LATE" }); assert.deepEqual(line(await books(), "Unknown charge").suggest, []); } finally { day("2026-09-15"); }
});

test("Matching and unmatching only link a bank line to an entry: the ledger is unchanged and still balances", async () => {
  const was = await ledger(), cash = await balance(w, "1000"), d = await books(), again = line(d, "Tea again"), pick = again.suggest[0];
  await fin.post(`/fin/bank/${again.id}`, { line_id: pick.line_id }); let now = await books(), row = line(now, "Tea again");
  assert.deepEqual([row.matched.line_id, row.matched.t, now.open.bank], [pick.line_id, `entry:${cashB.id}`, d.open.bank - 1]); assert.ok(!now.free.some((x: any) => x.line_id === pick.line_id)); assert.deepEqual([now.book, now.bank, now.diff], [d.book, d.bank, d.diff], "linking moves no money");
  const tea = line(now, "Tea"); assert.deepEqual(tea.suggest.map((x: any) => [x.t, x.sure]), [[`entry:${cashA.id}`, true]], "the entry that was used is no longer offered, and the one left is now the clear match");
  assert.deepEqual(await ledger(), was); await balanced(w);
  refused(await fin.try("POST", `/fin/bank/${tea.id}`, { line_id: pick.line_id }), "an entry already on the statement"); refused(await fin.try("POST", `/fin/bank/${tea.id}`, { line_id: now.free.find((x: any) => x.memo === "Opening balance").line_id }), "an entry of a different amount");
  await fin.post(`/fin/bank/${again.id}`, { line_id: null }); now = await books(); assert.equal(line(now, "Tea again").matched, null); assert.equal(now.open.bank, d.open.bank); assert.equal(line(now, "Tea again").suggest.length, 2);
  assert.deepEqual(await ledger(), was); assert.equal(await balance(w, "1000"), cash); await balanced(w);
  const trail = await w.db.q("select action from audit where kind='bank' and action in ('matched','unmatched') order by at"); assert.deepEqual(trail.map((x) => x.action), ["matched", "unmatched"], "both are kept in the history");
});

test("The entries of an account carry debit, credit and the balance after each one, from the balance brought forward", async () => {
  const all = await fin.get("/fin/books/entries?account=1000&from=2026-04-01&to=2026-09-30"), cash = await balance(w, "1000"); assert.deepEqual([all.opening, all.closing, all.account.side], [0, cash, "debit"]); assert.equal(all.rows[0].balance, cash); assert.equal(all.debit - all.credit, cash); assert.equal(all.n, all.rows.length);
  let run = all.opening; for (const r of [...all.rows].reverse()) { run += r.debit - r.credit; assert.equal(r.balance, run, r.memo); assert.ok((r.debit === 0) !== (r.credit === 0)); }
  const sep = await fin.get("/fin/books/entries?account=1000&from=2026-09-01&to=2026-09-30"); assert.deepEqual([sep.opening, sep.closing], [50 * LAKH, cash], "April's opening entry is brought forward into September");
  const gst = await fin.get("/fin/books/entries?account=2100&from=2026-04-01&to=2026-09-30"); assert.equal(gst.account.side, "credit"); assert.equal(gst.closing, -(await balance(w, "2100")), "an account that is owed grows on the credit side"); assert.equal(gst.rows[0].balance, gst.closing);
  const fins = await fin.get("/fin/books/entries?account=6900&dept=FIN&from=2026-04-01&to=2026-09-30"), b = await fin.get("/fin/budget?month=2026-09-15"); assert.ok(fins.rows.length > 0 && fins.rows.every((r: any) => r.dept === "FIN" && r.account === "6900")); assert.equal(fins.closing, b.rows.find((r: any) => r.account === "6900" && r.dept === "FIN").actual, "the entries behind a budget line add up to it");
  assert.match(all.rows.find((r: any) => r.source === "receipt").t, /^invoice:/); assert.match(all.rows.find((r: any) => r.source === "payment").t, /^bill:/); assert.equal(all.rows.find((r: any) => r.source === "manual").t, null);
});

test("With no account chosen every entry shows all its lines, and debits equal credits", async () => {
  const d = await fin.get("/fin/books/entries?from=2026-04-01&to=2026-09-30"); assert.equal(d.account, null); assert.ok(d.debit > 0 && d.debit === d.credit); assert.equal(d.n, new Set(d.rows.map((r: any) => r.journal)).size);
  const by = new Map<string, number>(); for (const r of d.rows) by.set(r.journal, (by.get(r.journal) || 0) + r.debit - r.credit); assert.ok([...by.values()].every((v) => v === 0), "each entry balances on its own"); assert.ok(d.rows.every((r: any) => r.balance === null));
  const old = await fin.get("/fin/ledger?from=2026-04-01&to=2026-09-30"); assert.equal(d.n, old.length, "the same entries the ledger route lists"); assert.equal(sum(old, "amount"), d.debit);
  const one = await fin.get("/fin/books/entries?dept=FIN&from=2026-04-01&to=2026-09-30"); assert.ok(one.n > 0 && one.n < d.n); assert.deepEqual((await fin.get("/fin/books/entries?account=nope")).rows, []);
});

test("The Finance home's extra figures are the reports' own figures", async () => {
  const h = await fin.get("/fin/books/home"), book = await fin.get("/fin/entries?from=2026-09-01&to=2026-09-15"), tax = await fin.get("/fin/tax-view?period=month&at=2026-09-01"), owed = await fin.get("/fin/owed"), budget = await fin.get("/fin/budget?month=2026-09-15"), spend = await fin.get("/fin/spend?from=2026-04-01&to=2026-09-15");
  assert.equal(h.cashflow.length, 6); assert.equal(h.cashflow.at(-1).m, "2026-09"); assert.equal(h.cashflow.at(-1).in - h.cashflow.at(-1).out, book.closing - book.opening, "September's money in less money out is the change in the cash book");
  assert.equal(h.cashflow[0].in, 50 * LAKH, "April's opening money"); assert.deepEqual([h.tax.gst, h.tax.tds], [tax.balance.gst, tax.balance.tds]); assert.equal(sum(h.schools, "v"), owed.receivable.total); assert.equal(sum(h.budget.depts, "actual"), budget.actual); assert.equal(sum(h.spend.depts, "v"), sum(spend.depts, "v"));
  assert.ok(h.schools.every((s: any, i: number) => !i || h.schools[i - 1].v >= s.v));
});

test("Only Finance and the CEO open the books", async () => {
  const d = await books(), tea = line(d, "Tea");
  for (const u of ["clerk", "mkt", "arrif", "stores"]) { for (const p of ["/fin/books/bank", "/fin/books/entries", "/fin/books/entries?account=1000", "/fin/books/home"]) assert.equal((await w.who[u].try("GET", p)).status, 403, `${u} ${p}`); assert.equal((await w.who[u].try("POST", `/fin/bank/${tea.id}`, { line_id: tea.suggest[0].line_id })).status, 403, `${u} matching`); }
  for (const p of ["/fin/books/bank", "/fin/books/entries", "/fin/books/home"]) refused(await call(w.app, "GET", p), "signed out"); assert.equal((await books(ceo)).open.bank, d.open.bank); assert.equal(line(await books(), "Tea").matched, null, "nothing was matched by someone who may not");
});
