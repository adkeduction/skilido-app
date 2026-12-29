import { test } from "node:test";
import assert from "node:assert/strict";
import { balance, balanced, day, deal, LAKH, pdf, refused, win, world, type World } from "./help.ts";
import { dueOn } from "../server/incentives.ts";

const L = (n: number) => Math.round(n * LAKH);
let ref = 0;
/** A school won by a salesperson for ₹10 lakh, with its advance and balance invoices approved. */
async function sold(w: World, by = "fellow1", name = "Green Valley", value = L(10)) {
  const d = await deal(w, by, name, { deal: { value } }); await win(w, by, d.deal);
  const ceo = w.who.dileep, inv = await w.db.q("select id, part from invoice where deal_id=$1 order by part", [d.deal]);
  for (const i of inv) await ceo.post(`/fin/invoices/${i.id}/approve`);
  return { ...d, advance: inv.find((i) => i.part === "advance")!.id as string, balance: inv.find((i) => i.part === "balance")!.id as string };
}
const onboard = (w: World, school: string) => w.db.q("update school set stage='live' where id=$1", [school]);
const receive = (w: World, invoice: string, amount: number, o: Record<string, any> = {}) => w.who.dileep.post(`/fin/invoices/${invoice}/receive`, { amount, reference: `UTR${++ref}`, ...o });
const view = async (w: World, by = "dileep") => w.who[by].get("/incentives");
const row = async (w: World, dealId: string, by = "dileep") => (await view(w, by)).rows.find((r: any) => r.deal_id === dealId);
const approve = (w: World, dealId: string, o: Record<string, any> = {}) => w.who.dileep.post("/incentives/decide", { deal_id: dealId, ...o });
const payout = async (w: World, person: string, due_on: string, o: Record<string, any> = {}) => w.who.dileep.try("POST", "/incentives/pay", { person_id: person, due_on, reference: `PAY${++ref}`, proof: [await pdf(w, w.who.dileep, "advice.pdf")], ...o });

test("the 10th of the following month, and never a day gone by", () => {
  assert.equal(dueOn("2026-09-01", "2026-09-01"), "2026-10-10"); assert.equal(dueOn("2026-09-30", "2026-09-30"), "2026-10-10");
  assert.equal(dueOn("2026-12-31", "2027-01-02"), "2027-01-10"); assert.equal(dueOn("2026-09-15", "2026-10-10"), "2026-10-10"); assert.equal(dueOn("2026-09-15", "2026-10-11"), "2026-11-10");
});

test("eligibility waits for onboarding and Finance; only money received earns, before GST", async () => {
  const w = await world(), s = await sold(w);
  let r = await row(w, s.deal); assert.equal(r.state, "onboarding"); assert.equal(r.possible, L(1.5)); assert.equal(r.eligible, 0); assert.equal(r.earned, 0);
  refused(await w.who.dileep.try("POST", "/incentives/decide", { deal_id: s.deal }), "before onboarding");
  await receive(w, s.advance, L(4.72));   // ₹4 lakh and its 18% GST, paid before anyone approved anything
  await onboard(w, s.school); assert.equal((await row(w, s.deal)).state, "verify");
  await approve(w, s.deal);
  r = await row(w, s.deal); assert.equal(r.state, "approved"); assert.equal(r.eligible, L(1.5)); assert.equal(r.earned, L(0.6)); assert.equal(r.received, L(4.72)); assert.equal(r.base, L(4));
  assert.equal(r.outstanding, L(11.8) - L(4.72)); assert.equal(r.lines[0].due_on, "2026-10-10");
  // approving again, or counting again, adds nothing
  await approve(w, s.deal); r = await row(w, s.deal); assert.equal(r.lines.length, 1); assert.equal(r.earned, L(0.6));
  // the rest, in two parts, earns exactly the rest
  day("2026-10-20"); await receive(w, s.balance, L(3)); await receive(w, s.balance, L(11.8) - L(4.72) - L(3));
  r = await row(w, s.deal); assert.equal(r.earned, L(1.5)); assert.equal(r.outstanding, 0); assert.equal(r.lines.length, 3); assert.equal(r.lines.filter((l: any) => l.due_on === "2026-11-10").length, 2);
});

test("a payment can't be recorded twice, TDS counts as paid, and odd amounts add up to the paisa", async () => {
  const w = await world(), s = await sold(w, "fellow1", "Odd", 333_333_33); await onboard(w, s.school); await approve(w, s.deal);
  await receive(w, s.advance, 1_000_01, { reference: "SAME" });
  refused(await w.who.dileep.try("POST", `/fin/invoices/${s.advance}/receive`, { amount: 1_000_01, reference: "SAME" }));
  assert.equal((await row(w, s.deal)).lines.length, 1);
  const inv = await w.db.q("select id, total from invoice where deal_id=$1 order by part", [s.deal]);
  await receive(w, inv[0].id, inv[0].total - 1_000_01 - 500_00, { tds: 500_00 }); await receive(w, inv[1].id, 77_777_77); await receive(w, inv[1].id, inv[1].total - 77_777_77);
  const r = await row(w, s.deal); assert.equal(r.earned, Math.round(333_333_33 * 0.15)); assert.equal(r.earned, r.eligible);
});

test("payout: on or after the 10th, with proof, once; the books stay balanced", async () => {
  const w = await world(), s = await sold(w), fellow = w.who.fellow1.id; await onboard(w, s.school); await approve(w, s.deal); await receive(w, s.advance, L(4.72));
  assert.deepEqual((await view(w)).due.map((d: any) => [d.due_on, d.total]), [["2026-10-10", L(0.6)]]);
  refused(await payout(w, fellow, "2026-10-10"), "paid before the 10th");
  day("2026-10-10");
  refused(await payout(w, fellow, "2026-10-10", { proof: [] })); refused(await payout(w, fellow, "2026-10-10", { total: L(0.7) })); refused(await payout(w, fellow, "2026-10-10", { tds: L(1) }));
  const paid = await payout(w, fellow, "2026-10-10", { total: L(0.6), tds: L(0.03), reference: "INC-1" }); assert.equal(paid.status, 200, JSON.stringify(paid.body));
  refused(await payout(w, fellow, "2026-10-10"), "paid twice");
  assert.equal(await balance(w, "6050"), L(0.6)); assert.equal(await balance(w, "2300"), -L(0.03)); await balanced(w);
  let v = await view(w, "fellow1"); assert.equal(v.rows[0].paid, L(0.6)); assert.equal(v.rows[0].waiting, 0); assert.equal(v.paid[0].files.length, 1); assert.equal(v.due.length, 0);
  assert.equal((await w.app.request(`/api/files/${v.paid[0].files[0].id}`, { headers: { cookie: w.who.fellow1.cookie } })).status, 200);
  assert.equal((await w.app.request(`/api/files/${v.paid[0].files[0].id}`, { headers: { cookie: w.who.fellow2.cookie } })).status, 404);
  // the reference is spent, and a later payment starts a new payout
  await receive(w, s.balance, L(1.18)); day("2026-11-10"); refused(await payout(w, fellow, "2026-11-10", { reference: "inc-1" })); assert.equal((await payout(w, fellow, "2026-11-10")).status, 200);
  v = await view(w, "fellow1"); assert.equal(v.rows[0].paid, L(0.75)); await balanced(w);
});

test("a corrected value adjusts what was earned; money already paid is netted off later", async () => {
  const w = await world(), s = await sold(w), fellow = w.who.fellow1.id; await onboard(w, s.school); await approve(w, s.deal); await receive(w, s.advance, L(4.72));
  day("2026-10-10"); assert.equal((await payout(w, fellow, "2026-10-10")).status, 200);
  refused(await w.who.dileep.try("POST", "/incentives/decide", { deal_id: s.deal, value: L(3) }), "no reason given");
  refused(await w.who.dileep.try("POST", "/incentives/decide", { deal_id: s.deal, yes: false, note: "Not theirs at all" }), "already paid");
  await approve(w, s.deal, { value: L(3), note: "School reduced the programme" });
  let r = await row(w, s.deal); assert.equal(r.eligible, L(0.45)); assert.equal(r.earned, L(0.45)); assert.equal(r.waiting, -L(0.15));
  day("2026-11-10"); refused(await payout(w, fellow, "2026-11-10"), "nothing to pay on a negative balance");
  await approve(w, s.deal, { value: L(10), note: "The reduction was withdrawn" });
  r = await row(w, s.deal); assert.equal(r.earned, L(0.6)); assert.equal(r.waiting, 0);
});

test("who sold it can be changed or the incentive refused, with a reason, before anything is paid", async () => {
  const w = await world(), s = await sold(w); await onboard(w, s.school); await receive(w, s.advance, L(1.18));
  refused(await w.who.dileep.try("POST", "/incentives/decide", { deal_id: s.deal, person_id: w.who.fellow2.id }));
  await approve(w, s.deal, { person_id: w.who.fellow2.id, note: "Gopal closed this school" });
  assert.equal((await view(w, "fellow1")).rows.length, 0); assert.equal((await row(w, s.deal, "fellow2")).earned, L(0.15));
  await approve(w, s.deal, { yes: false, note: "Renewal of an old school" });
  const r = await row(w, s.deal); assert.equal(r.state, "refused"); assert.equal(r.earned, 0); assert.equal(r.possible, 0);
  await receive(w, s.advance, L(1.18)); assert.equal((await row(w, s.deal)).earned, 0);
  await approve(w, s.deal, { note: "Checked again, incentive is due" }); assert.equal((await row(w, s.deal)).earned, L(0.3));
  const log = (await view(w)).log; assert.ok(log.length >= 3 && log.every((x: any) => x.who));
});

test("each person sees their own; only Finance and the CEO decide and pay, never their own", async () => {
  const w = await world(), a = await sold(w), b = await sold(w, "fellow2", "Blue Hills"); await onboard(w, a.school); await onboard(w, b.school);
  const v = await view(w, "fellow1"); assert.deepEqual(v.rows.map((r: any) => r.school), ["Green Valley"]); assert.equal(v.can.manage, false); assert.equal(v.log.length, 0); assert.equal(v.people.length, 0);
  refused(await w.who.mkt.try("GET", "/incentives"));
  for (const [path, body] of [["decide", { deal_id: a.deal }], ["pay", { person_id: w.who.fellow1.id, due_on: "2026-10-10" }], ["split", { invoice_id: a.balance }], ["link", { invoice_id: a.balance, deal_id: a.deal }]] as const) refused(await w.who.fellow1.try("POST", `/incentives/${path}`, body), `a salesperson used ${path}`);
  await w.who.dileep.post("/heads/FIN", { person_id: w.who.fellow2.id });
  refused(await w.who.fellow2.try("POST", "/incentives/decide", { deal_id: b.deal }), "approved their own");
});

test("a balance invoice not yet issued splits into two terms; a stray invoice can be counted", async () => {
  const w = await world(), d = await deal(w, "fellow1", "Terms", { deal: { value: L(10) } }); await win(w, "fellow1", d.deal); await onboard(w, d.school); await approve(w, d.deal);
  const bal = (await w.db.q("select id, subtotal, total from invoice where deal_id=$1 and part='balance'", [d.deal]))[0];
  refused(await w.who.dileep.try("POST", "/incentives/split", { invoice_id: bal.id, amount: bal.subtotal, first_on: "2026-10-01", second_on: "2027-01-01" }));
  await w.who.dileep.post("/incentives/split", { invoice_id: bal.id, amount: L(2), first_on: "2026-10-01", second_on: "2027-01-01" });
  const two = await w.db.q("select subtotal, total, due_on from invoice where deal_id=$1 and part='balance' order by due_on", [d.deal]);
  assert.equal(two.length, 2); assert.equal(two[0].subtotal, L(2)); assert.equal(two[0].subtotal + two[1].subtotal, bal.subtotal); assert.equal((await row(w, d.deal)).outstanding, two[0].total + two[1].total + (await w.db.one("select total from invoice where deal_id=$1 and part='advance'", [d.deal]))!.total);
  const extra = await w.who.dileep.post("/fin/invoices", { school_id: d.school, bill_to: "Terms", lines: [{ description: "Extra kits", qty: 1, rate: L(1), gst_pct: 0 }] });
  // whoever made an invoice can't approve it, so the head of Finance does
  await w.who.dileep.post("/heads/FIN", { person_id: w.who.ops.id }); await w.who.ops.post(`/fin/invoices/${extra.id}/approve`); await receive(w, extra.id, L(1));
  let r = await row(w, d.deal); assert.equal(r.earned, 0); assert.equal(r.unlinked.length, 1);
  await w.who.dileep.post("/incentives/link", { invoice_id: extra.id, deal_id: d.deal }); r = await row(w, d.deal); assert.equal(r.earned, L(0.15));
  refused(await w.who.dileep.try("POST", "/incentives/link", { invoice_id: extra.id, deal_id: d.deal }));
});

test("a reduction comes off the next payout even when it falls due later", async () => {
  const w = await world(), s = await sold(w), fellow = w.who.fellow1.id; await onboard(w, s.school); await approve(w, s.deal); await receive(w, s.advance, L(4.72));
  day("2026-10-12");   // the October payout is still unpaid when the value is corrected, and the correction is dated November
  await approve(w, s.deal, { value: L(2), note: "School cut the programme" });
  assert.deepEqual((await view(w)).due.map((d: any) => [d.due_on, d.total]), [["2026-10-10", L(0.3)]]);
  refused(await payout(w, fellow, "2026-10-10", { total: L(0.6) }), "paid the old figure");
  assert.equal((await payout(w, fellow, "2026-10-10", { total: L(0.3) })).status, 200); assert.equal((await row(w, s.deal)).waiting, 0); await balanced(w);
});

test("whoever splits an invoice can't approve either half", async () => {
  const w = await world(), d = await deal(w, "fellow1", "Halves", { deal: { value: L(10) } }); await win(w, "fellow1", d.deal);
  await w.who.dileep.post("/heads/FIN", { person_id: w.who.ops.id });
  const bal = (await w.db.q("select id from invoice where deal_id=$1 and part='balance'", [d.deal]))[0];
  await w.who.ops.post("/incentives/split", { invoice_id: bal.id, amount: L(2), first_on: "2026-10-01", second_on: "2027-01-01" });
  const two = await w.db.q("select id from invoice where deal_id=$1 and part='balance'", [d.deal]); assert.equal(two.length, 2);
  for (const i of two) { refused(await w.who.ops.try("POST", `/fin/invoices/${i.id}/approve`), "approved their own split"); await w.who.dileep.post(`/fin/invoices/${i.id}/approve`); }
});
