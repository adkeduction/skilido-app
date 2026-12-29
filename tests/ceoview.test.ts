// The CEO's numbers agree with the records behind them, and follow each change.
import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { pdf, world, type World } from "./help.ts"; import { setClock } from "../server/util.ts";
let w: World, W: World["who"]; before(async () => { w = await world("2026-09-15"); W = w.who; await w.db.q("update setting set value=$1::jsonb where key='no_attendance'", [JSON.stringify(["LEAD", "SALES", "MKT"])]); }); after(async () => { setClock(null); await w.db.close(); });
const command = () => W.dileep.get("/command");

test("Teams that don't punch in are not counted as missing from work", async () => {
  const punching = (await w.db.one("select count(*)::int n from person p where status='active' and not (depts || array(select code from department where head_id=p.id) && '{LEAD,SALES,MKT}'::text[])"))!.n;
  assert.equal((await command()).staff.away, punching);
  await w.db.q("insert into attendance(person_id,on_date,status) values($1,'2026-09-15','present') on conflict do nothing", [W.loader.id]);
  const s = (await command()).staff; assert.equal(s.here, 1); assert.equal(s.away, punching - 1);
});
test("Every late item is counted, however many there are", async () => {
  for (let i = 0; i < 65; i++) await W.dileep.post("/r/task", { title: `Overdue ${i}`, due_on: "2026-09-01", owner_id: W.mkt.id });
  const c = await command(); assert.equal(c.late.length, 65); assert.equal(c.people.find((p: any) => p.id === W.mkt.id).late, 65);
});
test("A claim appears under claims to pay once approved, and leaves when it is rejected", async () => {
  const before = (await command()).staff.claims;
  const ask = async (title: string) => W.loader.post("/requests", { type: "expense", title, amount: 500_00, account: "6500", files: [await pdf(w, W.loader)] });
  await ask("Cab"); await ask("Lunch");
  const decide = async (id: string, yes: boolean) => { for (const who of Object.values(W)) await who.try("POST", `/requests/${id}/decide`, { yes, note: "ok" }); };
  const [a, b] = (await w.db.q("select id from request where type='expense' order by created_at, key")).map((r) => r.id as string);
  await decide(a, true); await decide(b, false);
  const s = (await command()).staff; assert.equal(s.claims, before + 1); assert.equal(s.claims_sum, 500_00);
});
test("Every announcement must be confirmed, and confirming it again adds nothing to the record", async () => {
  const n = async () => (await w.db.one("select count(*)::int n from audit where action='confirmed an announcement'"))!.n;
  const a = await W.dileep.post("/announcements", { title: "Read and confirm", body: "x", needs_ack: true }), b = await W.dileep.post("/announcements", { title: "Just news", body: "x" });
  await W.loader.post(`/announcements/${a.id}/confirm`); await W.loader.post(`/announcements/${a.id}/confirm`); await W.loader.post(`/announcements/${b.id}/confirm`);
  assert.equal((await w.db.one("select needs_ack from announcement where id=$1", [b.id]))!.needs_ack, true, "asked for even when the form leaves it out"); assert.equal(await n(), 2);
});
test("Withdrawing a bank change that isn't there records nothing", async () => {
  await W.loader.post("/me/bank/withdraw");
  assert.equal((await w.db.one("select count(*)::int n from audit where action='withdrew a bank detail change'"))!.n, 0);
});
test("Approved leave shows on the CEO's page and in attendance", async () => {
  await W.opsstaff.post("/requests", { type: "leave", leave_type: "Casual", from_on: "2026-09-15", to_on: "2026-09-15" });
  const id = await w.id("select id from request where type='leave'"), had = (await command()).staff.on_leave;
  for (const p of Object.values(W)) await p.try("POST", `/requests/${id}/decide`, { yes: true });
  assert.equal((await command()).staff.on_leave, had + 1);
  assert.equal((await w.db.one("select status from attendance where person_id=$1 and on_date='2026-09-15'", [W.opsstaff.id]))!.status, "leave");
  assert.equal((await W.opsstaff.try("POST", `/requests/${id}/cancel`)).status, 400, "a leave that has started is HR's to change");
});
