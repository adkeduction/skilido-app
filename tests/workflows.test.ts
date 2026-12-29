// Regressions found while walking through each department's work before release.
import assert from "node:assert/strict";
import { test } from "node:test";
import { refused, world } from "./help.ts";

test("Uploaded rows that are not records are turned down, not crashed on", async () => {
  const w = await world();
  for (const path of ["/leads/add", "/kpis/save", "/plan/dept/OPS/import/check", "/plan/dept/OPS/import/confirm"]) refused(await w.who.dileep.try("POST", path, { rows: [null] }), path);
});

test("Cancelling approved leave keeps the times of a day already punched", async () => {
  const w = await world(), me = w.who.loader, on = "2026-09-15";
  await w.db.q("insert into attendance(person_id,on_date,status,source,in_at) values($1,$2,'present','hq','2026-09-15T04:00:00Z')", [me.id, on]);
  const r = await me.post("/requests", { type: "leave", leave_type: "Casual", from_on: on, to_on: "2026-09-16" });
  await w.who.shabana.post(`/requests/${r.id}/decide`, { yes: true });
  await w.who.shabana.post(`/requests/${r.id}/cancel`);
  const rows = await w.db.q("select on_date, status, in_at from attendance where person_id=$1 order by on_date", [me.id]);
  assert.deepEqual(rows.map((x) => [x.on_date, x.status, !!x.in_at]), [[on, "present", true]]);
});
