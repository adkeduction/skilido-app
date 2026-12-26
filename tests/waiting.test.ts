// What waits for a decision: nothing doubled, nothing hidden from the CEO, nothing stuck with a former head.
import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { refused, world, type World } from "./help.ts"; import { setClock } from "../server/util.ts";
let w: World, W: World["who"]; before(async () => { w = await world("2026-09-15"); W = w.who; }); after(async () => { setClock(null); await w.db.close(); });

test("The same claim sent twice is kept once", async () => {
  const claim = { type: "expense", title: "Cab to Warangal", amount: 120000, account: "6400", receipt_link: "https://example.com/r" };
  await W.fellow1.post("/requests", claim); refused(await W.fellow1.try("POST", "/requests", claim));
  assert.equal((await w.db.one("select count(*)::int n from request where title='Cab to Warangal'"))!.n, 1);
});
test("A draft invoice someone else made is on the CEO's list", async () => {
  await W.shabana.post("/fin/invoices", { bill_to: "Test School", lines: [{ description: "Programme fee", qty: 1, rate: 100000, gst_pct: 18 }] });
  const mine = (await W.dileep.get("/today")).approvals; assert.ok(mine.some((a: any) => a.from === "invoice" && a.title.includes("Test School")));
  assert.ok(!(await W.shabana.get("/today")).approvals.some((a: any) => a.from === "invoice"));
});
test("A waiting request moves to the new department head", async () => {
  await W.dileep.post("/heads/HR", { person_id: W.shabana.id });
  const { id } = await W.fellow2.post("/requests", { type: "leave", title: "Casual leave", leave_type: "Casual", from_on: "2026-10-05", to_on: "2026-10-05" });
  await w.db.q("update request_step set approver_id=$2 where request_id=$1 and decision is null", [id, W.shabana.id]);
  await W.dileep.post("/heads/HR", { person_id: W.hrstaff.id });
  assert.equal((await w.db.one("select approver_id from request_step where request_id=$1 and decision is null order by seq limit 1", [id]))!.approver_id, W.hrstaff.id);
});
