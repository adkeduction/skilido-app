// Logistics with Finance alongside: Finance clears a delivery before it is packed, and stock that is lost waits for Finance before it moves.
import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { balance, balanced, refused, world, type World } from "./help.ts"; import { setClock } from "../server/util.ts";
let w: World, W: World["who"], school = "";
const item = async (name: string, qty: number, cost: number) => { const { id } = await W.stores.post("/r/item", { name }); if (qty) await W.stores.post("/stock", { item_id: id, qty, reason: "opening", unit_cost: cost }); return id as string; };
const onHand = async (id: string) => (await w.db.one("select coalesce(sum(qty),0)::int n, coalesce(sum(qty*unit_cost),0)::int v from move where item_id=$1", [id]))!;
const need = (item_id: string, qty: number) => W.stores.post("/r/need", { school_id: school, item_id, qty, needed_on: "2026-10-01" }), go = (who: string, id: string, to: string, o = {}) => W[who].try("POST", `/r/need/${id}/move`, { to, ...o });
const fin = (who: string, id: string, yes: boolean, note = "") => W[who].try("POST", `/need/${id}/finance`, { yes, note }), told = async (who: string, like: RegExp) => (await W[who].get("/notes")).some((n: any) => like.test(n.text));
const lose = (who: string, b: any) => W[who].try("POST", "/stock", b), decide = (who: string, id: string, yes: boolean, note = "") => W[who].try("POST", `/stock/ask/${id}/decide`, { yes, note });
before(async () => { w = await world(); W = w.who; school = (await W.arrif.post("/r/school", { name: "Ledger School", city: "Hyderabad", students: 100 })).id; });
after(async () => { setClock(null); await w.db.close(); });

test("A delivery is cleared by Finance before it is packed, and who cleared it is kept", async () => {
  const i = await item("Clear book", 20, 50_00), n = await need(i, 5); assert.equal(n.stage, "needed");
  assert.equal((await go("loader", n.id, "allocated")).status, 200);
  refused(await go("loader", n.id, "packed"), "packing before Finance clears"); refused(await go("loader", n.id, "sent", { carrier: "Courier" }), "skipping packing before Finance clears");
  refused(await go("dileep", n.id, "packed"), "even the CEO packs only after clearing");
  assert.ok(await told("shabana", /Clear for packing/), "Finance is asked");
  const ask = (await W.shabana.get("/requests")).waiting.find((r: any) => r.id === n.id); assert.ok(ask, "it is in Finance's To decide list"); assert.equal(ask.act, `/need/${n.id}/finance`); assert.match(ask.detail, /Nothing overdue/);
  refused(await fin("stores", n.id, true), "the Logistics head isn't Finance"); refused(await fin("loader", n.id, true)); refused(await fin("clerk", n.id, true), "Finance staff who aren't the head don't clear");
  assert.equal((await W.stores.get("/logistics/finance")).waiting >= 1, true);
  assert.equal((await fin("shabana", n.id, true)).status, 200); refused(await fin("shabana", n.id, true), "cleared once");
  const r = (await w.db.one("select fin_state, fin_by, fin_at from need where id=$1", [n.id]))!; assert.equal(r.fin_state, "cleared"); assert.equal(r.fin_by, W.shabana.id); assert.ok(r.fin_at);
  assert.ok(await w.db.one("select 1 from audit where action='finance cleared' and record_id=$1 and actor_id=$2", [n.id, W.shabana.id]));
  assert.ok(await told("stores", /Cleared by Finance/)); assert.equal((await W.shabana.get("/requests")).waiting.some((x: any) => x.id === n.id), false);
  assert.equal((await go("loader", n.id, "packed")).status, 200); refused(await fin("shabana", n.id, false, "Too late"), "nothing to hold once packed");
  assert.equal((await go("loader", n.id, "sent", { carrier: "Courier" })).status, 200); await balanced(w);
});

test("Finance can hold a delivery with a reason; Logistics asks again once it is sorted", async () => {
  const i = await item("Hold book", 10, 20_00), n = await need(i, 2); await go("stores", n.id, "allocated");
  const inv = await w.db.one("insert into invoice(number,school_id,bill_to,issued_on,due_on,subtotal,total,stage) values('OLD-1',$1,'Ledger School','2026-06-01','2026-07-01',100000,100000,'sent') returning id", [school]);
  assert.match((await W.shabana.get("/requests")).waiting.find((r: any) => r.id === n.id).detail, /₹1,000 overdue/);
  refused(await fin("shabana", n.id, false, ""), "a hold needs a reason"); assert.equal((await fin("shabana", n.id, false, "Overdue since July")).status, 200);
  const r = (await w.db.one("select fin_state, fin_note from need where id=$1", [n.id]))!; assert.deepEqual([r.fin_state, r.fin_note], ["held", "Overdue since July"]);
  const no = await go("loader", n.id, "packed"); refused(no); assert.match(no.body.error, /Overdue since July/); assert.ok(await told("stores", /Finance is holding/));
  assert.deepEqual((await W.loader.get("/logistics/finance")).held.map((h: any) => h.id), [n.id]);
  refused(await W.clerk.try("POST", `/need/${n.id}/finance-again`), "only Logistics asks again"); assert.equal((await W.loader.try("POST", `/need/${n.id}/finance-again`)).status, 200);
  assert.ok((await W.shabana.get("/requests")).waiting.some((x: any) => x.id === n.id), "back with Finance"); refused(await go("loader", n.id, "packed"), "still waiting");
  assert.equal((await fin("dileep", n.id, true)).status, 200, "the CEO can clear too"); assert.equal((await go("loader", n.id, "packed")).status, 200);
  await w.db.q("update invoice set stage='void' where id=$1", [inv!.id]);
});

test("Lost stock waits for Finance: nothing moves until they approve, and the asker can't approve it", async () => {
  const i = await item("Loss book", 10, 40_00), before = await onHand(i), ledger = await balance(w, "1200");
  const r = await lose("loader", { item_id: i, qty: 3, reason: "damaged", note: "Rain" }); assert.equal(r.status, 200); assert.equal(r.body.pending, true);
  assert.deepEqual(await onHand(i), before, "stock has not moved"); assert.equal(await balance(w, "1200"), ledger, "the books have not moved");
  const a = (await w.db.one("select * from stock_ask where item_id=$1", [i]))!; assert.deepEqual([a.stage, a.qty, a.asked_by], ["waiting", -3, W.loader.id]);
  const row = (await W.shabana.get("/requests")).waiting.find((x: any) => x.id === a.id); assert.ok(row, "Finance sees it"); assert.equal(row.amount, 120_00);
  assert.equal((await W.stores.get("/logistics/finance")).asks.find((x: any) => x.id === a.id).stage, "waiting", "Logistics sees it waiting");
  refused(await decide("loader", a.id, true), "Logistics can't approve"); refused(await decide("stores", a.id, true), "the Logistics head isn't Finance"); refused(await decide("clerk", a.id, true), "Finance staff who aren't the head don't approve");
  assert.equal((await decide("shabana", a.id, true)).status, 200); refused(await decide("shabana", a.id, true), "decided once");
  assert.equal((await onHand(i)).n, 7); assert.equal(await balance(w, "1200"), ledger - 120_00, "the stock value left the books"); await balanced(w);
  const m = (await w.db.one("select * from move where item_id=$1 and reason='damaged'", [i]))!; assert.equal(m.qty, -3); assert.equal(Number(m.unit_cost), 40_00);
  assert.ok(await w.db.one("select 1 from audit where action='stock damaged' and record_id=$1 and actor_id=$2", [i, W.shabana.id])); assert.ok(await told("loader", /Approved: 3 × Loss book/));
  // the CEO asks, so the Head of Finance decides; the CEO can't approve his own
  const c = await lose("dileep", { item_id: i, qty: 1, reason: "written_off" }); refused(await decide("dileep", c.body.id, true), "no approving your own"); assert.equal((await W.dileep.get("/requests")).waiting.some((x: any) => x.id === c.body.id), false);
  assert.equal((await decide("shabana", c.body.id, true)).status, 200); assert.equal((await onHand(i)).n, 6); assert.ok(await w.db.one("select 1 from move where item_id=$1 and reason='written_off'", [i])); await balanced(w);
});

test("A short count waits for Finance and can be refused with a reason; a count that finds more moves at once", async () => {
  const i = await item("Count book", 10, 10_00), ledger = await balance(w, "1200");
  const r = await lose("loader", { item_id: i, qty: 8, reason: "count" }); assert.equal(r.body.pending, true); refused(await lose("loader", { item_id: i, qty: 7, reason: "count" }), "one count at a time");
  refused(await decide("shabana", r.body.id, false, ""), "a refusal needs a reason"); assert.equal((await decide("shabana", r.body.id, false, "Count the back shelf too")).status, 200);
  const a = (await w.db.one("select stage, why, decided_by from stock_ask where id=$1", [r.body.id]))!; assert.deepEqual([a.stage, a.why, a.decided_by], ["refused", "Count the back shelf too", W.shabana.id]);
  assert.equal((await onHand(i)).n, 10, "a refusal moves nothing"); assert.equal(await balance(w, "1200"), ledger); assert.ok(await told("loader", /Not approved/));
  assert.ok(await w.db.one("select 1 from audit where action='refused stock removal' and record_id=$1", [i]));
  assert.equal((await lose("loader", { item_id: i, qty: 12, reason: "count" })).status, 200); assert.equal((await onHand(i)).n, 12, "a count that finds more moves at once");
  const many = await W.loader.post("/stock/many", { rows: [{ item_id: i, qty: 1, reason: "damaged" }, { item_id: i, qty: 13, reason: "count" }] }); assert.deepEqual(many, { n: 2, waiting: 1 }); assert.equal((await onHand(i)).n, 14, "the count already allows for the damage still with Finance");
  const d = (await w.db.one("select id from stock_ask where item_id=$1 and stage='waiting'", [i]))!.id; await decide("shabana", d, true); assert.equal((await onHand(i)).n, 13, "once approved, stock matches the count");
  await balanced(w);
});

test("Approving a loss checks stock again, so stock set aside for schools is never written away", async () => {
  const i = await item("Tight book", 5, 10_00), r = await lose("loader", { item_id: i, qty: 3, reason: "damaged" }), n = await need(i, 4); await go("stores", n.id, "allocated");
  refused(await decide("shabana", r.body.id, true), "only 1 is free now"); assert.equal((await onHand(i)).n, 5); assert.equal((await w.db.one("select stage from stock_ask where id=$1", [r.body.id]))!.stage, "waiting");
  assert.equal((await go("stores", n.id, "cancelled")).status, 200); assert.equal((await decide("shabana", r.body.id, true)).status, 200); assert.equal((await onHand(i)).n, 2); await balanced(w);
});
