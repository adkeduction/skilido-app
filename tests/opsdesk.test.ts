// The Operations command centre: work handed to a department, finished with proof, checked, sent back, and chased when late.
import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { STAFF, day, refused, world, type World } from "./help.ts"; import { setClock } from "../server/util.ts";

let w: World, W: World["who"], school = "", id = "";
before(async () => {
  w = await world("2026-06-01", [...STAFF, ["tech", "Tara Tech", "TECH", "head"], ["mkthead", "Meena Head", "MKT", "head"]]); W = w.who;
  school = await w.id("insert into school(key,name,city,stage,cs_id) values('T-Lotus','Lotus','Guntur','live',(select head_id from department where code='OPS')) returning id", []);
});
after(async () => { setClock(null); await w.db.close(); });
const mine = async () => (await W.ops.get("/ops/tasks")).rows.find((r: any) => r.id === id);

test("Operations raises work for a department, and only Operations sees the command centre", async () => {
  id = (await W.ops.post("/ops/tasks", { school_id: school, title: "Fix the lab logins", dept: "TECH", due_on: "2026-06-05", severity: "High" })).id;
  const r = await mine(); assert.equal(r.dept, "TECH"); assert.equal(r.state, "new"); assert.equal(r.school, "Lotus"); assert.ok(r.owner);
  const c = await W.ops.get("/ops/command"); assert.equal(c.work.open, 1); assert.equal(c.depts.find((d: any) => d.code === "TECH").open, 1);
  refused(await W.tech.try("GET", "/ops/command")); refused(await W.tech.try("POST", "/ops/tasks", { school_id: school, title: "x", dept: "FIN", due_on: "2026-06-05" }));
  refused(await W.ops.try("POST", "/ops/tasks", { school_id: school, title: "Old date", dept: "TECH", due_on: "2026-05-01" }));
});
test("late work is chased", async () => {
  day("2026-06-08");
  assert.equal((await mine()).state, "late"); assert.equal((await mine()).late, 3);
});
test("the department finishes it, Operations sends it back, then accepts it", async () => {
  refused(await W.ops.try("POST", `/ops/tasks/issue/${id}/verify`, {}));
  await W.tech.post(`/r/issue/${id}/move`, { to: "resolved", resolution: "Passwords reset" });
  let r = await mine(); assert.equal(r.state, "check"); assert.equal(r.resolution, "Passwords reset");
  refused(await W.tech.try("POST", `/ops/tasks/issue/${id}/verify`, {}));
  refused(await W.ops.try("POST", `/ops/tasks/issue/${id}/reopen`, {}));
  await W.ops.post(`/ops/tasks/issue/${id}/reopen`, { reason: "Two teachers still can't sign in" });
  assert.equal((await mine()).state, "late");
  await W.tech.post(`/r/issue/${id}/move`, { to: "resolved", resolution: "Done for all" });
  assert.equal((await mine()).state, "check");
  await W.ops.post(`/ops/tasks/issue/${id}/verify`, {});
  assert.equal((await mine()).state, "closed");
  assert.equal((await W.ops.get(`/proof/issue/${id}`)).done, true);
  assert.equal((await W.ops.get(`/ops/school/${school}`)).work.length, 1);
});
test("Marketing, Sales and HR get a task for their head, which Operations can send back and accept", async () => {
  day("2026-06-09");
  const t = await W.ops.post("/ops/tasks", { school_id: school, title: "Send the launch poster", dept: "MKT", due_on: "2026-06-12" }); assert.equal(t.kind, "task");
  const row = async () => (await W.ops.get("/ops/tasks")).rows.find((r: any) => r.id === t.id);
  assert.equal((await row()).dept, "MKT"); assert.equal((await row()).owner, "Meena Head");
  await W.mkthead.post(`/r/task/${t.id}/move`, { to: "done" }); assert.equal((await row()).state, "check");
  await W.ops.post(`/ops/tasks/task/${t.id}/reopen`, { reason: "Wrong school name on it" }); assert.equal((await row()).state, "new");
  await W.mkthead.post(`/r/task/${t.id}/move`, { to: "done" }); await W.ops.post(`/ops/tasks/task/${t.id}/verify`, {}); assert.equal((await row()).state, "closed");
});
