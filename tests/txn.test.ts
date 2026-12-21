// The transaction side panel and the Finance home: one shape for every money document, the right buttons for each person, and counts that match their lists.
import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { deal, LAKH, world, type World } from "./help.ts"; import { runJobs } from "../server/jobs.ts"; import { setClock } from "../server/util.ts";
let w: World, fin: World["who"][string], ceo: World["who"][string], emp: World["who"][string], other: World["who"][string], vendor = "", school = "", inv: any, bil: any, ent: any, clm: any;
const KEYS = ["kind", "id", "title", "party", "number", "stage", "tone", "dates", "amounts", "payments", "documents", "links", "journal", "trail", "can"], CAN = ["approve", "pay", "receive", "email", "edit", "void"];
const yes = (d: any) => CAN.filter((k) => d.can[k]).join(","), byId = (id: string) => Object.values(w.who).find((p) => p.id === id)!;
/** Every approver says yes in turn, whoever they are. */
const approveClaim = async (id: string) => { for (;;) { const s = await w.db.one("select approver_id from request_step where request_id=$1 and decision is null order by seq limit 1", [id]); if (!s) break; await byId(s.approver_id).post(`/requests/${id}/decide`, { yes: true }); } };
before(async () => {
  w = await world("2026-09-15"); fin = w.who.shabana; ceo = w.who.dileep; emp = w.who.fellow1; other = w.who.fellow2;
  await fin.post("/fin/ledger", { debit: "1000", credit: "3000", amount: 50 * LAKH, memo: "Opening balance", on_date: "2026-04-01" });
  vendor = (await w.who.stores.post("/r/vendor", { name: "Print House", terms_days: 20 })).id; school = (await deal(w, "fellow1", "Panel School")).school;
  inv = await fin.post("/fin/invoices", { bill_to: "Panel School", school_id: school, state: "Telangana", due_on: "2026-09-20", lines: [{ description: "Programme", qty: 1, rate: 1000_00, gst_pct: 18 }] });
  bil = await fin.post("/fin/bills", { vendor_id: vendor, title: "Workbooks", account: "6900", dept: "FIN", amount: 500_00, gst: 90_00, vendor_ref: "PH-1", school_id: school });
  ent = await fin.post("/fin/entries", { way: "out", amount: 236_00, gst: 36_00, account: "6900", party: "Print House", reference: "UTR-E1", school_id: school });
  clm = await emp.post("/requests", { type: "expense", title: "Cab to Panel School", amount: 450_00, account: "6400", no_receipt: "Auto" });
});
after(async () => { setClock(null); await w.db.close(); });

test("Every kind of money document comes back in one shape, and paid plus due is always the total", async () => {
  await ceo.post(`/fin/invoices/${inv.id}/approve`); await fin.post(`/fin/invoices/${inv.id}/receive`, { amount: 400_00, tds: 20_00, reference: "UTR-I1", mode: "UPI" });
  await fin.post(`/fin/bills/${bil.id}/approve`); await fin.post(`/fin/bills/${bil.id}/pay`, { amount: 190_00, reference: "UTR-B1" });
  for (const [kind, id] of [["invoice", inv.id], ["bill", bil.id], ["entry", ent.id], ["claim", clm.id]]) { const d = await ceo.get(`/fin/txn/${kind}/${id}`); for (const k of KEYS) assert.ok(k in d, `${kind} has ${k}`); assert.equal(d.kind, kind); assert.equal(d.id, id); assert.deepEqual(Object.keys(d.can).sort(), [...CAN].sort()); assert.equal(d.amounts.paid + d.amounts.due, d.amounts.total, kind); assert.equal(d.amounts.before_tax + d.amounts.gst.total, d.amounts.total, kind); assert.ok(["school", "vendor", "person"].includes(d.party.kind)); assert.ok(d.trail.length > 0, `${kind} has a trail`); assert.ok(Array.isArray(d.documents) && Array.isArray(d.links)); }
});
test("An invoice in the panel agrees with the invoice itself: tax, TDS, payments, the PDF and the ledger", async () => {
  const d = await fin.get(`/fin/txn/invoice/${inv.id}`), r = await fin.get(`/fin/invoices/${inv.id}`);
  assert.deepEqual([d.amounts.total, d.amounts.paid, d.amounts.due, d.amounts.tds], [r.total, r.paid, r.total - r.paid, 20_00]); assert.deepEqual(d.amounts.gst, { cgst: 90_00, sgst: 90_00, igst: 0, total: 180_00 }); assert.equal(d.number, r.number); assert.equal(d.stage, "part_paid");
  assert.deepEqual(d.payments.map((p: any) => [p.amount, p.tds, p.mode, p.reference, p.balance]), [[400_00, 20_00, "UPI", "UTR-I1", 760_00]]); assert.equal(d.payments.at(-1).balance, d.amounts.due);
  assert.equal(d.documents[0].kind, "invoice pdf"); assert.equal(d.documents[0].src, `/api/fin/invoices/${inv.id}/pdf`); assert.match(d.documents[0].name, /^Invoice SKL-26-27-\d+\.pdf$/);
  assert.deepEqual(d.party, { kind: "school", id: school, name: "Panel School" }); assert.ok(d.links.some((l: any) => l.kind === "school" && l.id === school)); assert.ok(d.links.some((l: any) => l.kind === "journal"));
  assert.equal(d.journal.reduce((a: number, l: any) => a + l.debit - l.credit, 0), 0, "the ledger lines balance"); assert.deepEqual(d.trail.map((t: any) => t.what), ["Added", "Approved", "Payment recorded"]); assert.equal(d.trail[1].who, (await w.db.one("select name from person where id=$1", [ceo.id]))!.name); assert.match(d.trail[2].note, /reference UTR-I1/);
  assert.equal(d.tone, "warn", "due within a week");
});
test("A bill, a cash-book entry and a claim each carry their party, their links and their payments", async () => {
  const b = await fin.get(`/fin/txn/bill/${bil.id}`); assert.deepEqual(b.party, { kind: "vendor", id: vendor, name: "Print House" }); assert.deepEqual([b.amounts.before_tax, b.amounts.gst.total, b.amounts.total, b.amounts.paid, b.amounts.due], [500_00, 90_00, 590_00, 190_00, 400_00]); assert.equal(b.payments[0].balance, 400_00); assert.deepEqual(b.links.map((l: any) => l.kind).sort(), ["account", "journal", "school", "vendor"]); assert.deepEqual(b.trail.map((t: any) => t.what), ["Added", "Approved", "Payment recorded"]);
  const e = await fin.get(`/fin/txn/entry/${ent.id}`); assert.equal(e.number, ent.key); assert.deepEqual([e.amounts.before_tax, e.amounts.gst.total, e.amounts.total, e.amounts.due], [200_00, 36_00, 236_00, 0]); assert.equal(e.party.kind, "school"); assert.ok(e.links.some((l: any) => l.kind === "vendor" && l.id === vendor), "the supplier is found from the name typed"); assert.equal(e.payments[0].reference, "UTR-E1"); assert.equal(e.journal.reduce((a: number, l: any) => a + l.debit - l.credit, 0), 0);
  const c = await emp.get(`/fin/txn/claim/${clm.id}`); assert.deepEqual(c.party, { kind: "person", id: emp.id, name: "Farah Fellow" }); assert.equal(c.stage, "waiting"); assert.deepEqual([c.amounts.total, c.amounts.paid, c.amounts.due], [450_00, 0, 450_00]); assert.deepEqual(c.journal, [], "the books are for Finance");
});
test("What each person may do in the panel is what the action itself allows", async () => {
  const draft = await fin.post("/fin/invoices", { bill_to: "Maker School", lines: [{ description: "x", qty: 1, rate: 100_00, gst_pct: 18 }] });
  assert.equal(yes(await fin.get(`/fin/txn/invoice/${draft.id}`)), "edit,void", "the maker does not approve"); assert.equal(yes(await ceo.get(`/fin/txn/invoice/${draft.id}`)), "approve,edit,void"); assert.equal((await fin.try("POST", `/fin/invoices/${draft.id}/approve`)).status, 403); await ceo.post(`/fin/invoices/${draft.id}/approve`);
  assert.equal(yes(await fin.get(`/fin/txn/invoice/${draft.id}`)), "receive,email,void"); assert.equal(yes(await fin.get(`/fin/txn/invoice/${inv.id}`)), "receive,email", "money has come in, so it can't be voided"); assert.equal((await fin.try("POST", `/fin/invoices/${inv.id}/void`, { why: "test" })).status, 400);
  const big = await fin.post("/fin/bills", { vendor_id: vendor, title: "Printing press", account: "6900", dept: "FIN", amount: 2 * LAKH }); assert.equal(yes(await fin.get(`/fin/txn/bill/${big.id}`)), "approve,edit,void"); await fin.post(`/fin/bills/${big.id}/approve`);
  assert.equal(yes(await fin.get(`/fin/txn/bill/${big.id}`)), "void", "it waits for the CEO"); assert.equal(yes(await ceo.get(`/fin/txn/bill/${big.id}`)), "approve,void"); assert.equal(yes(await fin.get(`/fin/txn/bill/${bil.id}`)), "pay");
  assert.equal(yes(await fin.get(`/fin/txn/entry/${ent.id}`)), "", "a recorded entry is locked for Finance"); assert.equal((await fin.try("PATCH", `/fin/entries/${ent.id}`, { note: "x" })).status, 403); assert.equal(yes(await ceo.get(`/fin/txn/entry/${ent.id}`)), "edit,void");
  assert.equal(yes(await emp.get(`/fin/txn/claim/${clm.id}`)), "", "nobody approves or pays their own claim"); const next = (await w.db.one("select approver_id from request_step where request_id=$1 and decision is null order by seq limit 1", [clm.id]))!.approver_id; assert.equal(yes(await byId(next).get(`/fin/txn/claim/${clm.id}`)), "approve");
  await approveClaim(clm.id); assert.equal(yes(await fin.get(`/fin/txn/claim/${clm.id}`)), "pay"); assert.equal(yes(await emp.get(`/fin/txn/claim/${clm.id}`)), ""); await fin.post(`/requests/${clm.id}/pay`, { reference: "UTR-C1" });
  const paid = await emp.get(`/fin/txn/claim/${clm.id}`); assert.deepEqual([paid.stage, paid.amounts.paid, paid.amounts.due, paid.payments[0].reference, yes(paid)], ["paid", 450_00, 0, "UTR-C1", ""]); assert.ok(paid.trail.some((t: any) => t.what === "Approved") && paid.trail.some((t: any) => t.what === "Payment recorded"));
});
test("Someone without money access is refused invoices, bills and entries, but reads their own claim and nobody else's", async () => {
  for (const [kind, id] of [["invoice", inv.id], ["bill", bil.id], ["entry", ent.id]]) for (const p of [emp, w.who.clerk]) assert.equal((await p.try("GET", `/fin/txn/${kind}/${id}`)).status, 403, kind);
  assert.equal((await emp.try("GET", `/fin/txn/claim/${clm.id}`)).status, 200); assert.equal((await other.try("GET", `/fin/txn/claim/${clm.id}`)).status, 403); assert.equal((await emp.try("GET", "/fin/overview")).status, 403, "the gate still covers the rest of Finance");
  const fresh = await other.post("/requests", { type: "expense", title: "Lunch", amount: 90_00, account: "6400", no_receipt: "Lost" }), step = (await w.db.one("select approver_id from request_step where request_id=$1 order by seq limit 1", [fresh.id]))!.approver_id; assert.equal((await byId(step).try("GET", `/fin/txn/claim/${fresh.id}`)).status, 200, "its approver reads it"); if (step !== fin.id) assert.equal((await fin.try("GET", `/fin/txn/claim/${fresh.id}`)).status, 403, "Finance sees a claim once it is approved");
  for (const path of [`/fin/txn/claim/${inv.id}`, "/fin/txn/claim/nope", `/fin/txn/payroll/${inv.id}`, "/fin/txn/invoice/00000000-0000-4000-8000-000000000000"]) assert.equal((await ceo.try("GET", path)).status, 404, path);
});
test("The home page queue counts are the lengths of the lists they open", async () => {
  await fin.post("/fin/invoices", { bill_to: "Queue School", lines: [{ description: "x", qty: 1, rate: 300_00, gst_pct: 18 }] }); const late = await fin.post("/fin/bills", { vendor_id: vendor, title: "Old paper", account: "6900", dept: "FIN", amount: 100_00, on_date: "2026-08-01", due_on: "2026-09-01" }); await fin.post(`/fin/bills/${late.id}/approve`);
  const soon = await fin.post("/fin/bills", { vendor_id: vendor, title: "Ink", account: "6900", dept: "FIN", amount: 70_00, due_on: "2026-09-18" }); await fin.post(`/fin/bills/${soon.id}/approve`); await fin.post("/fin/bills", { vendor_id: vendor, title: "Unchecked", account: "6900", dept: "FIN", amount: 40_00 });
  await fin.post("/fin/bank", { csv: "Date,Description,Reference,Debit,Credit\n2026-09-10,Mystery credit,X1,,123.00" }); const fresh = await other.post("/requests", { type: "expense", title: "Parking", amount: 60_00, account: "6400", no_receipt: "Lost" }); await approveClaim(fresh.id);
  const o = await fin.get("/fin/overview"), q = Object.fromEntries(o.queue.map((r: any) => [r.id, r])), bills = await fin.get("/fin/bills"), t = "2026-09-15", open = (b: any) => ["approved", "part_paid"].includes(b.stage), sum = (l: any[], f: (x: any) => number) => l.reduce((a, x) => a + f(x), 0);
  const drafts = await fin.get("/fin/invoices?show=draft"); assert.ok(drafts.length > 0 && drafts.every((i: any) => i.stage === "draft")); assert.deepEqual([q.invoices_approve.n, q.invoices_approve.amount], [drafts.length, sum(drafts, (i) => i.total)]);
  const toApprove = bills.filter((b: any) => ["draft", "waiting"].includes(b.stage)), lateB = bills.filter((b: any) => open(b) && b.due_on < t), dueB = bills.filter((b: any) => open(b) && b.due_on >= t && b.due_on <= "2026-09-22");
  assert.deepEqual([q.bills_approve.n, q.bills_late.n, q.bills_due.n], [toApprove.length, lateB.length, dueB.length]); assert.ok(lateB.length && dueB.length && toApprove.length); assert.equal(q.bills_late.amount, sum(lateB, (b) => b.total - b.paid)); assert.equal(q.bills_due.amount, sum(dueB, (b) => b.total - b.paid)); assert.equal(q.bills_late.tone, "bad");
  const claims = (await fin.get("/fin/claims")).filter((c: any) => c.stage !== "paid"); assert.deepEqual([q.claims_pay.n, q.claims_pay.amount], [claims.length, sum(claims, (c) => Number(c.amount))]); assert.equal(q.bank_match.n, (await fin.get("/fin/bank")).open); assert.equal(q.bank_match.n, 1);
  assert.equal(q.filings_due.n, (await w.db.q("select 1 from filing where stage<>'filed' and due_on<='2026-09-22'")).length); assert.equal(q.subscriptions_renew.n, 0); assert.deepEqual([o.todo.drafts, o.todo.claims, o.todo.bank], [q.invoices_approve.n, q.claims_pay.n, q.bank_match.n], "the old counts and the new ones agree");
});
test("Alerts ask for a review, with the figure and the rows behind each", async () => {
  await fin.post("/fin/entries", { way: "out", amount: 75_00, account: "6900", party: "Corner Shop", reference: "D-1" }); await fin.post("/fin/entries", { way: "out", amount: 75_00, account: "6900", party: "corner shop ", reference: "D-2" });
  await fin.post("/fin/bills", { vendor_id: vendor, title: "Paper A", account: "6900", dept: "FIN", amount: 55_00 }); await fin.post("/fin/bills", { vendor_id: vendor, title: "Paper B", account: "6900", dept: "FIN", amount: 55_00 }); await fin.post("/fin/budget", { account: "6900", dept: "FIN", month: "2026-09-01", amount: 100_00 });
  const a = (await fin.get("/fin/overview")).alerts, by = (id: RegExp) => a.find((x: any) => id.test(x.id));
  assert.equal(by(/^twice:entry/).rows.length, 2); assert.equal(by(/^twice:bill/).rows.length, 2); assert.ok(by(/^twice:bill/).rows.every((r: any) => r.kind === "bill")); assert.ok(by(/^entries:bare/).rows.some((r: any) => r.id === ent.id)); assert.match(by(/^budget:6900/).href, /ledger\?account=6900&range=month/); assert.equal(by(/^bills:late/).href, "/w/FIN/bills?show=late");
  for (const x of a) { assert.ok(x.title && x.figure && x.why && (x.href || x.rows.length), x.id); assert.ok(["bad", "warn"].includes(x.tone)); assert.doesNotMatch(`${x.title} ${x.why}`, /fraud|wrong|mistake|duplicate|error/i, "a prompt, not a verdict"); for (const r of x.rows) assert.equal((await fin.try("GET", `/fin/txn/${r.kind}/${r.id}`)).status, 200); }
});
test("The ledger says which document each entry came from, and filters by department", async () => {
  const l = await fin.get("/fin/ledger?from=2026-09-01&to=2026-09-15"), rec = l.find((j: any) => j.source === "receipt"); assert.equal(rec.source_id, inv.id); assert.equal(l.find((j: any) => j.source === "entry" && j.source_id === ent.id).amount, 236_00);
  const d = await fin.get("/fin/ledger?from=2026-09-01&to=2026-09-15&dept=FIN"); assert.ok(d.length > 0 && d.length < l.length);
});
test("Finance is told in HQ about bills falling due, once a day, and nothing is paid or approved by the reminder", async () => {
  const stages = () => w.db.q("select id, stage, paid from bill order by id"), was = await stages(), told = async () => (await w.db.q("select text from notification where person_id=$1 and (text like 'Bill due%' or text like 'Bill past%')", [fin.id])).map((r) => r.text).sort();
  await runJobs(w.db); const first = await told(); assert.ok(first.some((x) => /^Bill past its due date: Print House/.test(x)) && first.some((x) => /^Bill due on 18 Sept? 2026: Print House/.test(x)), first.join(" | ")); await runJobs(w.db); assert.deepEqual(await told(), first, "once");
  assert.deepEqual(await stages(), was); assert.equal((await w.db.q("select 1 from mail")).length, 0, "nothing is emailed to anyone outside");
});
