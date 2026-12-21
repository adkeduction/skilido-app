// The tax view. Every figure is the ledger's, each row is one ledger entry, the periods add up, and a figure opens exactly the rows that make it.
import { after, before, test } from "node:test"; import { billDoc, pdf } from "./help.ts"; import assert from "node:assert/strict";
import { balanced, call, day, LAKH, refused, world, type World } from "./help.ts"; import { setClock } from "../server/util.ts";
let w: World, fin: World["who"][string], ceo: World["who"][string];
const FIG = ["gst_out", "gst_in", "tds_sup", "tds_sal", "tds", "tds_recv", "cost"], view = (per: string, at: string, who = fin) => who.get(`/fin/tax-view?period=${per}&at=${at}`), sum = (rows: any[], k: string) => rows.reduce((t, r) => t + (r[k] || 0), 0);
const invoice = async (rate: number, o: any = {}) => ceo.post(`/fin/invoices/${(await fin.post("/fin/invoices", { bill_to: "Test School", state: "Telangana", lines: [{ description: "Programme", qty: 1, rate, gst_pct: 18 }], ...o })).id}/approve`);
/** The ledger's own total for an account in a month, leaving out the payment of tax to the government. */
const ledger = async (m: string) => (await w.db.one("select coalesce(sum(case when l.account='2100' then l.credit-l.debit end),0)::bigint gst_out, coalesce(sum(case when l.account='1300' then l.debit-l.credit end),0)::bigint gst_in, coalesce(sum(case when l.account='2310' then l.credit-l.debit end),0)::bigint tds_sup, coalesce(sum(case when l.account='2300' then l.credit-l.debit end),0)::bigint tds_sal, coalesce(sum(case when l.account='1310' then l.debit-l.credit end),0)::bigint tds_recv from journal_line l join journal j on j.id=l.journal_id where to_char(j.on_date,'YYYY-MM')=$1 and j.memo not like 'GST paid%'", [m]))!;
before(async () => {
  w = await world("2026-12-15"); fin = w.who.shabana; ceo = w.who.dileep; const vendor = (await w.who.stores.post("/r/vendor", { name: "Print House", terms_days: 20 })).id;
  await fin.post("/fin/ledger", { debit: "1000", credit: "3000", amount: 50 * LAKH, memo: "Opening balance", on_date: "2026-04-01" });
  const { id: staff } = await ceo.post("/people", { username: "taxed", name: "Tara Taxed", depts: ["OPS"], joined_on: "2026-01-01" }); await fin.post(`/people/${staff}/pay`, { salary_month: 40_000_00, tax_month: 1_000_00 });
  day("2026-07-08"); await invoice(4000_00);
  day("2026-10-10"); const a = await invoice(10000_00), late = await invoice(3000_00); await invoice(2000_00, { state: "Karnataka", lines: [{ description: "Kits", qty: 1, rate: 2000_00, gst_pct: 12 }] });
  const n = await fin.post(`/fin/invoices/${a.id}/credit-notes`, { amount: 1000_00, reason: "Fewer students joined" }); await ceo.post(`/fin/credit-notes/${n.id}/approve`); await fin.post(`/fin/invoices/${a.id}/receive`, { amount: 5000_00, tds: 200_00, reference: "UTR-TAX-1" });
  const b = await fin.post("/fin/bills", { vendor_id: vendor, title: "Printing", account: "6900", dept: "FIN", amount: 5000_00, gst: 900_00 }); await billDoc(w, fin, b.id); await ceo.post(`/fin/bills/${b.id}/approve`); await fin.post(`/fin/bills/${b.id}/pay`, { amount: 5400_00, tds: 500_00, reference: "PAY-TAX-1", proof: [await pdf(w, fin)] });
  await fin.post("/fin/entries", { way: "out", amount: 1180_00, gst: 180_00, gst_rate: 18, tds: 100_00, tds_rate: 10, account: "6500", party: "Audit and Co", reference: "UPI-TAX-1" }); await fin.post("/fin/entries", { way: "in", amount: 590_00, gst: 90_00, gst_rate: 18, account: "4200", party: "Workshop fees", reference: "UPI-TAX-2" });
  day("2026-11-12"); await fin.post(`/fin/invoices/${late.id}/void`, { why: "Raised twice" }); const twice = await invoice(700_00); await fin.post(`/fin/invoices/${twice.id}/void`, { why: "Wrong school" }); await invoice(6000_00, { state: "Karnataka" });
  await fin.post("/fin/ledger", { debit: "2100", credit: "1000", amount: 1500_00, memo: "GST paid for October, challan 123", on_date: "2026-11-12" });
  const run = await fin.post("/payroll", { month: "2026-10-01" }); await fin.post(`/payroll/${run.id}/waiting`); await ceo.post(`/payroll/${run.id}/approved`);
  day("2026-12-15"); await balanced(w);
});
after(async () => { setClock(null); await w.db.close(); });

test("A month's figures are the ledger's own, and equal the sum of the rows listed under them", async () => {
  for (const m of ["2026-07", "2026-09", "2026-10", "2026-11", "2026-12"]) { const v = await view("month", `${m}-01`), l = await ledger(m);
    for (const k of FIG) assert.equal(v.figures[k], sum(v.rows, k), `${m} ${k}`); for (const k of Object.keys(l)) assert.equal(v.figures[k], l[k], `${m} ${k} against the ledger`);
    assert.equal(v.figures.net, v.figures.gst_out - v.figures.gst_in); assert.equal(v.figures.tds, v.figures.tds_sup + v.figures.tds_sal); assert.equal(v.figures.to_government, Math.max(0, v.figures.net) + v.figures.tds); assert.equal(v.period.label, v.trend.find((t: any) => t.on).long); }
  const o = (await view("month", "2026-10-20")).figures; assert.deepEqual([o.gst_out, o.gst_in, o.net, o.tds_sup, o.tds_sal, o.tds_recv, o.cost], [2490_00, 1080_00, 1410_00, 600_00, 1000_00, 200_00, 0]);
});
test("Paying GST to the government is listed apart: it is not tax charged, and nothing is a tax cost unless the books say so", async () => {
  const v = await view("month", "2026-11-01"); assert.equal(v.figures.gst_out, 540_00, "the new invoice less the one voided from October"); assert.deepEqual([v.paid.gst, v.paid.tds, v.paid.rows.length], [1500_00, 0, 1]); assert.ok(!v.rows.some((r: any) => r.memo.includes("challan")));
  assert.equal(v.figures.cost, 0); assert.deepEqual(v.cats.cost_account, []); assert.equal(v.rows.length, 2, "an invoice raised and voided in the same month cancels out and is left off"); assert.ok(v.rows.some((r: any) => r.undo && r.gst_out === -540_00));
  const y = await view("year", "2026-11-01"); assert.equal(y.balance.gst_out, y.figures.gst_out - 1500_00, "the balance still owed is what was charged less what was paid");
});
test("A tax cost shows only once the books have an account for it and something posted there", async () => {
  await w.db.q("insert into account(code,name,type,behaves,direct) values('6950','Income tax and late fees','expense','variable',false)"); await fin.post("/fin/ledger", { debit: "6950", credit: "1000", amount: 250_00, memo: "Late fee on GSTR-3B", on_date: "2026-12-05" });
  const v = await view("month", "2026-12-01"); assert.equal(v.figures.cost, 250_00); assert.deepEqual(v.cats.cost_account.map((g: any) => [g.k, g.label, g.v]), [["6950", "Income tax and late fees", 250_00]]); assert.equal(sum(v.rows.filter((r: any) => r.cost && r.cost_account === "6950"), "cost"), 250_00); assert.equal(v.figures.to_government, Math.max(0, v.figures.net) + v.figures.tds, "a cost is not added to the tax passed on");
  assert.equal((await view("month", "2026-10-01")).figures.cost, 0);
});
test("A quarter is its three months, and a financial year is its four quarters", async () => {
  const months = ["2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12", "2027-01", "2027-02", "2027-03"], m = await Promise.all(months.map((x) => view("month", `${x}-01`))), q = await Promise.all([0, 3, 6, 9].map((i) => view("quarter", `${months[i + 1]}-15`))), y = await view("year", "2026-12-15");
  assert.deepEqual([y.period.from, y.period.to, y.period.label, q[2].period.from, q[2].period.to, q[2].period.label], ["2026-04-01", "2027-03-31", "FY 2026-27", "2026-10-01", "2026-12-31", "Q3 FY 2026-27"]);
  for (const k of [...FIG, "net"]) { q.forEach((x, i) => assert.equal(x.figures[k], m[i * 3].figures[k] + m[i * 3 + 1].figures[k] + m[i * 3 + 2].figures[k], `quarter ${i + 1} ${k}`)); assert.equal(y.figures[k], q.reduce((t, x) => t + x.figures[k], 0), `year ${k}`); assert.equal(k === "net" ? sum(y.rows, "gst_out") - sum(y.rows, "gst_in") : sum(y.rows, k), y.figures[k]); }
  assert.ok(y.figures.gst_out > 0 && y.figures.tds_sal === 1000_00);
});
test("Every figure and every category opens exactly the rows that make it up", async () => {
  for (const [per, at] of [["month", "2026-10-01"], ["month", "2026-11-01"], ["quarter", "2026-10-01"], ["year", "2026-10-01"]]) { const v = await view(per, at);
    for (const [fig, cat, dim] of [["gst_out", "out_rate", "rate"], ["gst_out", "out_supply", "supply"], ["gst_in", "in_account", "account"], ["gst_in", "in_party", "party"], ["tds", "tds_party", "party"], ["tds_recv", "recv_party", "party"]]) {
      assert.equal(sum(v.rows.filter((r: any) => r[fig]), fig), v.figures[fig], `${per} ${fig}`); assert.equal(sum(v.cats[cat], "v"), v.figures[fig], `${per} ${cat}`);
      for (const g of v.cats[cat]) { const hit = v.rows.filter((r: any) => r[fig] && (r[dim] || "none") === g.k); assert.equal(sum(hit, fig), g.v, `${per} ${cat} ${g.k}`); assert.equal(hit.length, g.n); } }
    assert.equal(sum(v.cats.out_supply, "cgst") + sum(v.cats.out_supply, "sgst") + sum(v.cats.out_supply, "igst") + (v.cats.out_supply.find((g: any) => g.k === "none")?.v || 0), v.figures.gst_out); }
  const o = await view("month", "2026-10-01"), by = (c: string) => Object.fromEntries(o.cats[c].map((g: any) => [g.k, g.v]));
  assert.deepEqual(by("out_rate"), { 18: 1800_00 + 540_00 - 180_00 + 90_00, 12: 240_00 }); assert.deepEqual(by("out_supply"), { intra: 1800_00 + 540_00 - 180_00, inter: 240_00, none: 90_00 }); assert.deepEqual(by("in_account"), { 6900: 900_00, 6500: 180_00 }); assert.deepEqual(by("tds_party"), { "Staff salaries": 1000_00, "Print House": 500_00, "Audit and Co": 100_00 }); assert.deepEqual(by("recv_party"), { "Test School": 200_00 });
  const inv = o.rows.find((r: any) => r.kind === "invoice" && r.gst_out === 1800_00), bill = o.rows.find((r: any) => r.kind === "bill"), cash = o.rows.find((r: any) => r.kind === "entry" && r.gst_in); assert.match(inv.t, /^invoice:[0-9a-f-]{36}$/); assert.equal(inv.href, `/w/FIN/invoices/${inv.t.slice(8)}`); assert.equal(inv.taxable, 10000_00); assert.deepEqual([inv.cgst, inv.sgst, inv.igst], [900_00, 900_00, 0]); assert.equal((await fin.try("GET", inv.pdf.src.replace("/api", ""))).status, 200);
  assert.match(bill.t, /^bill:/); assert.deepEqual([bill.taxable, bill.gst_in, bill.party], [5000_00, 900_00, "Print House"]); assert.match(cash.t, /^entry:/); assert.deepEqual([cash.taxable, cash.tds, cash.tds_rate, cash.rate], [1000_00, 100_00, 10, "18"]);
});
test("The books are set against the documents: green when they agree, and the reason when they don't", async () => {
  const jul = await view("month", "2026-07-01"); assert.equal(jul.state, "ok"); assert.ok(jul.checks.every((c: any) => c.diff === 0 && c.state === "ok"));
  const oct = await view("month", "2026-10-01"), c = oct.checks.find((x: any) => x.account === "2100"); assert.deepEqual([c.ledger, c.docs, c.diff, c.moved, c.state, oct.state], [2490_00, 1950_00, 540_00, 540_00, "bad", "bad"], "an invoice voided in November is still in October's books");
  assert.ok(oct.checks.filter((x: any) => x.account !== "2100").every((x: any) => x.state === "ok"), JSON.stringify(oct.checks)); assert.equal((await view("year", "2026-10-01")).state, "ok", "over the year the two meet again");
  const old = await fin.get("/fin/tax?month=2026-10-01"); assert.equal(old.books, oct.figures.gst_out, "the older tax page still answers, with the same books"); assert.equal(oct.invoices.length, old.invoices.length); assert.equal(oct.credit_notes.length, 1);
});
test("The trend is 12 months, the four quarters of the year, or three years, and its bars are the same figures", async () => {
  const m = await view("month", "2026-10-01"), q = await view("quarter", "2026-10-01"), y = await view("year", "2026-10-01"), on = (v: any) => v.trend.find((t: any) => t.on);
  assert.deepEqual([m.trend.length, m.trend[0].from, m.trend.at(-1).from, q.trend.length, q.trend[0].from, y.trend.length, y.trend.at(-1).from], [12, "2026-01-01", "2026-12-01", 4, "2026-04-01", 3, "2026-04-01"]);
  for (const v of [m, q, y]) for (const k of ["gst_out", "gst_in", "net", "tds"]) assert.equal(on(v)[k], v.figures[k]); assert.equal(sum(q.trend, "gst_out"), y.figures.gst_out); assert.equal(q.trend[3].gst_out, null, "a quarter that hasn't begun has no bar");
  assert.equal((await view("month", "2024-05-01")).trend.at(-1).from, "2024-05-01", "an older month is shown with the months before it"); assert.deepEqual([m.period.prev, m.period.next, (await view("month", "2026-12-01")).period.next], ["2026-09-01", "2026-11-01", null]);
});
test("Only Finance and the CEO see tax", async () => {
  for (const u of ["clerk", "mkt", "arrif", "stores"]) { const r = await w.who[u].try("GET", "/fin/tax-view?period=month&at=2026-10-01"); assert.equal(r.status, 403, u); }
  assert.equal((await view("month", "2026-10-01", ceo)).figures.gst_out, 2490_00); refused(await call(w.app, "GET", "/fin/tax-view"), "signed out");
});
test("Deadlines come first, red when late and amber within a week, and a filing keeps its challan", async () => {
  const add = (name: string, due_on: string) => fin.post("/r/filing", { name, period: "2026-11", due_on }), a = await add("GSTR-3B", "2026-12-20"), b = await add("TDS payment", "2026-12-07"), c = await add("GSTR-1", "2026-12-11"); await fin.post(`/r/filing/${c.id}/move`, { to: "filed", reference: "ARN-1", filed_on: "2026-12-10" });
  const upload = async (who: string) => { const r = await w.app.request("/api/files?name=challan.pdf", { method: "POST", headers: { "x-hq": "1", cookie: w.who[who].cookie }, body: Buffer.from("%PDF-1.4\n% challan\n1 0 obj <<>> endobj\ntrailer <<>>\n%%EOF\n") }); assert.equal(r.status, 200, await r.clone().text()); return (await r.json()).id as string; };
  refused(await w.who.clerk.try("POST", `/fin/filings/${a.id}/files`, { files: [await upload("clerk")] }), "someone without money access"); refused(await fin.try("POST", `/fin/filings/${a.id}/files`, { files: [await upload("dileep")] }), "a file someone else added"); refused(await fin.try("POST", `/fin/filings/${a.id}/files`, { files: [] }));
  const f = await upload("shabana"), got = await fin.post(`/fin/filings/${a.id}/files`, { files: [f] }); assert.equal(got.files.length, 1); assert.equal((await ceo.try("GET", `/files/${f}`)).status, 200); assert.equal((await w.who.fellow1.try("GET", `/files/${f}`)).status, 404, "sales can't open a challan");
  const d = Object.fromEntries((await view("month", "2026-12-01")).deadlines.map((x: any) => [x.id, x])); assert.deepEqual(Object.keys(d), ["gstr1", "gstr3b", "tds_pay", "tds_ret"]);
  assert.deepEqual([d.gstr3b.state, d.gstr3b.next.id, d.gstr3b.next.files.length, d.tds_pay.state, d.tds_pay.next.id, d.gstr1.state, d.gstr1.next, d.gstr1.last.reference, d.gstr1.usual], ["warn", a.id, 1, "bad", b.id, "ok", null, "ARN-1", "2027-01-11"]); assert.deepEqual([d.tds_ret.state, d.tds_ret.next, d.tds_ret.usual], ["", null, "2027-01-31"]);
});
