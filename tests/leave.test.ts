// Leave is the CEO's to approve, Sundays and holidays never count, and the office day is 9:30 to 6:30 with overtime kept apart.
import { after, before, test } from "node:test"; import assert from "node:assert/strict"; import { readFileSync } from "node:fs";
import { refused, world, type Person, type World } from "./help.ts"; import { setClock } from "../server/util.ts";
let w: World, W: World["who"]; before(async () => { w = await world(); W = w.who; }); after(async () => { setClock(null); await w.db.close(); });
const at = (d: string, t: string) => setClock(() => Date.parse(`${d}T${t}:00+05:30`));
const ask = (p: Person, from_on: string, to_on: string, leave_type = "Casual") => p.try("POST", "/requests", { type: "leave", leave_type, from_on, to_on });
const marked = async (who: string) => (await w.db.q("select on_date from attendance where person_id=$1 and status='leave' order by 1", [W[who].id])).map((r) => r.on_date);
const left = async (who: string) => (await W[who].get("/me")).leave.Casual;
const notes = async (who: string, re: RegExp) => (await w.db.q("select text, detail from notification where person_id=$1", [W[who].id])).filter((n: any) => re.test(`${n.text} ${n.detail}`)).length;
const photo = async (p: Person) => { const r = await w.app.request("/api/files?name=punch.jpg", { method: "POST", headers: { "x-hq": "1", cookie: p.cookie }, body: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]) }); return ((await r.json()) as any).id as string; };
const punch = async (p: Person, kind: "in" | "out") => p.try("POST", "/punch", { kind, file_id: await photo(p), lat: 17.4486, lng: 78.3908, accuracy: 12 });
const row = async (who: string, d: string) => (await w.db.q("select * from attendance where person_id=$1 and on_date=$2", [W[who].id, d]))[0] as any;

test("Only the CEO decides leave; HR and the department head are told", async () => {
  const r = await ask(W.fellow1, "2026-09-18", "2026-09-21"); assert.equal(r.status, 200, JSON.stringify(r.body));   // Friday to Monday
  assert.deepEqual((await w.db.q("select approver_id from request_step where request_id=$1", [r.body.id])).map((x) => x.approver_id), [W.dileep.id]);
  for (const who of ["shabana", "arrif"]) { assert.equal(await notes(who, /asked for leave/), 1, who); refused(await W[who].try("POST", `/requests/${r.body.id}/decide`, { yes: true }), who); }
  assert.equal(await left("fellow1"), 9, "Sunday is not counted");
  assert.equal((await W.dileep.get("/requests")).waiting.find((x: any) => x.id === r.body.id).work_days, 3);
  await W.dileep.post(`/requests/${r.body.id}/decide`, { yes: true });
  assert.deepEqual(await marked("fellow1"), ["2026-09-18", "2026-09-19", "2026-09-21"]);
  for (const who of ["shabana", "arrif"]) assert.equal(await notes(who, /Leave approved/), 1, who);
});
test("A request with no working day is refused", async () => { refused(await ask(W.fellow2, "2026-09-20", "2026-09-20")); });
test("A holiday declared later gives the leave day back and tells the person", async () => {
  await W.shabana.post("/holidays", { name: "Founders Day", on_date: "2026-09-21" });
  assert.deepEqual(await marked("fellow1"), ["2026-09-18", "2026-09-19"]); assert.equal(await left("fellow1"), 10); assert.equal(await notes("fellow1", /is now a holiday/), 1);
  refused(await ask(W.fellow2, "2026-09-20", "2026-09-21"), "Sunday and a holiday");
});
test("HR records leave for others, not for themselves; the CEO may for anyone", async () => {
  const b = (p: Person) => ({ person_id: p.id, leave_type: "Sick", from_on: "2026-09-26", to_on: "2026-09-28", reason: "Called in sick" });
  refused(await W.fellow1.try("POST", "/leave/record", b(W.fellow2))); refused(await W.shabana.try("POST", "/leave/record", b(W.shabana)));
  assert.equal((await W.shabana.post("/leave/record", b(W.fellow2))).days, 2);
  assert.deepEqual(await marked("fellow2"), ["2026-09-26", "2026-09-28"]);
  assert.equal(await notes("fellow2", /Leave recorded/), 1); assert.equal(await notes("arrif", /On leave: Gopal/), 1); assert.equal(await notes("dileep", /On leave: Gopal/), 1);
  assert.equal((await w.db.one("select count(*)::int n from audit where action='recorded leave'"))!.n, 1);
  assert.equal((await W.dileep.try("POST", "/leave/record", b(W.shabana))).status, 200);
});
test("Punching out late records the real hours and the overtime apart", async () => {
  at("2026-09-22", "09:30"); assert.equal((await punch(W.fellow1, "in")).status, 200);
  at("2026-09-22", "20:00"); assert.equal((await punch(W.fellow1, "out")).status, 200);
  const a = await row("fellow1", "2026-09-22"); assert.deepEqual([a.hours, a.over_min, a.early_min], [10.5, 90, 0]);
  const mine = await W.fellow1.get("/attendance/mine?month=2026-09-01"); assert.equal(mine.sum.over_min, 90); assert.equal((await W.shabana.get("/punch/report?month=2026-09-01")).rows.find((x: any) => x.id === W.fellow1.id).over_min, 90);
});
test("Someone still in can sign out after midnight, and only then punch in again", async () => {
  at("2026-09-23", "10:00"); await punch(W.fellow1, "in");
  at("2026-09-24", "00:30"); assert.equal((await W.fellow1.get("/punch")).yesterday, true);
  refused(await punch(W.fellow1, "in"), "yesterday first"); assert.equal((await punch(W.fellow1, "out")).status, 200);
  const a = await row("fellow1", "2026-09-23"); assert.deepEqual([a.hours, a.over_min], [14.5, 360]);
  at("2026-09-24", "09:30"); assert.equal((await punch(W.fellow1, "in")).status, 200);
  at("2026-09-25", "09:00"); refused(await punch(W.fellow1, "out"), "too late to close yesterday"); assert.equal((await punch(W.fellow1, "in")).status, 200); assert.equal((await row("fellow1", "2026-09-24")).out_at, null);
});
test("All work on a Sunday is overtime, with no late mark", async () => {
  at("2026-09-27", "11:00"); assert.equal((await punch(W.fellow1, "in")).body.late_min, 0);
  at("2026-09-27", "15:00"); await punch(W.fellow1, "out");
  const a = await row("fellow1", "2026-09-27"); assert.deepEqual([a.hours, a.over_min, a.early_min], [4, 240, 0]);
});
test("The database change moves waiting leave to the CEO and sets the office day", async () => {
  const r = await ask(W.fellow2, "2026-10-05", "2026-10-06"); await w.db.q("update request_step set approver_id=$2 where request_id=$1", [r.body.id, W.shabana.id]);
  await w.db.q("insert into request_step(request_id,seq,approver_id) values($1,2,$2)", [r.body.id, W.dileep.id]);
  const sql = readFileSync(new URL("../db/035_leave_attendance.sql", import.meta.url), "utf8");
  await w.db.exec(sql.slice(sql.indexOf("-- Leave already waiting")));   // the function is already there
  assert.deepEqual((await w.db.q("select seq, approver_id from request_step where request_id=$1", [r.body.id])), [{ seq: 1, approver_id: W.dileep.id }]);
  assert.equal(await notes("dileep", /To approve: Gopal/), 1);
  assert.equal((await w.db.one("select value from setting where key='work_day'"))!.value.end, "18:30");
});
