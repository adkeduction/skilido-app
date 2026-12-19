// Operations: issues that escalate when left open, the compliance register, and follow-ups after school visits.
import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { day, refused, world, type World } from "./help.ts"; import { runJobs } from "../server/jobs.ts"; import { setClock } from "../server/util.ts";
let w: World, W: World["who"], school = ""; process.env.HQ_STRICT = "1";
before(async () => { w = await world("2026-09-15"); W = w.who; school = (await W.fellow1.post("/r/school", { name: "Ops Test School", city: "Hyderabad" })).id; });
after(async () => { setClock(null); await w.db.close(); });
const told = async (id: string, who: string) => (await w.db.q("select 1 from notification where person_id=$1 and dedupe like $2", [W[who].id, `iesc:${id}:%`])).length;
const told2 = async (prefix: string, who: string) => (await w.db.q("select 1 from notification where person_id=$1 and dedupe like $2", [W[who].id, `${prefix}%`])).length;
const issue = (title: string, severity: string) => W.opsstaff.post("/r/issue", { title, severity, area: "Service", school_id: school, owner_id: W.opsstaff.id });
const esc = async (id: string) => (await w.db.one("select escalated_to, escalated_on from issue where id=$1", [id]))!;
const upload = async (who: string) => { const r = await w.app.request("/api/files?name=licence.pdf", { method: "POST", headers: { "x-hq": "1", cookie: W[who].cookie }, body: Buffer.from("%PDF-1.4\n% evidence\n1 0 obj <<>> endobj\ntrailer <<>>\n%%EOF\n") }); assert.equal(r.status, 200, await r.clone().text()); return (await r.json()).id as string; };
const count = async () => { const o: Record<string, number> = {}; for (const t of ["notification", "audit", "compliance", "issue", "job_run"]) o[t] = (await w.db.one(`select count(*)::int n from ${t}`))!.n; return o; };

test("An open issue reaches its owner, then the head of Operations, then the CEO, sooner the more severe it is", async () => {
  day("2026-09-15"); const crit = await issue("Projector broken in lab", "Critical"), high = await issue("Timetable clash", "High"), norm = await issue("Spare chairs", "Normal");
  await runJobs(w.db); for (const x of [crit, high, norm]) assert.equal(await told(x.id, "opsstaff"), 0, "nothing on the day it was raised");
  day("2026-09-16"); await runJobs(w.db);
  assert.equal(await told(crit.id, "opsstaff"), 1); assert.equal(await told(crit.id, "ops"), 1, "critical: the head after one day"); assert.equal(await told(crit.id, "dileep"), 0);
  assert.equal(await told(high.id, "opsstaff"), 1); assert.equal(await told(high.id, "ops"), 0); assert.equal(await told(norm.id, "ops"), 0);
  assert.match((await esc(crit.id)).escalated_to, /Omar Ops \(head of Operations\)/); assert.match((await esc(high.id)).escalated_to, /Ojas Operations \(owner\)/);
  day("2026-09-17"); await runJobs(w.db);
  assert.equal(await told(crit.id, "dileep"), 1, "critical: the CEO after two days"); assert.match((await esc(crit.id)).escalated_to, /\(CEO\)$/); assert.equal((await esc(crit.id)).escalated_on, "2026-09-17");
  assert.equal(await told(high.id, "ops"), 1, "high: the head after two days"); assert.equal(await told(high.id, "dileep"), 0);
  day("2026-09-20"); await runJobs(w.db); assert.equal(await told(high.id, "dileep"), 1, "high: the CEO after five days"); assert.equal(await told(norm.id, "ops"), 1, "normal: the head after five days"); assert.equal(await told(norm.id, "dileep"), 0);
  day("2026-09-25"); await runJobs(w.db); assert.equal(await told(norm.id, "dileep"), 1, "normal: the CEO after ten days");
  const open = await W.ops.get(`/r/issue/${crit.id}`); assert.match(open.row.escalated_to, /CEO/, "the issue shows who it reached");
});
test("Running the escalation again changes nothing, and an update or a comment starts the count again", async () => {
  day("2026-09-25"); const a = await count(); await runJobs(w.db); assert.deepEqual(await count(), a);
  const x = await issue("Lab keys missing", "Critical"); day("2026-09-27"); await runJobs(w.db); assert.match((await esc(x.id)).escalated_to, /CEO/);
  await W.opsstaff.patch(`/r/issue/${x.id}`, { detail: "Spoke to the principal; keys being cut." }); await runJobs(w.db); assert.equal((await esc(x.id)).escalated_to, null, "an update clears it");
  day("2026-09-28"); await runJobs(w.db); assert.equal(await told(x.id, "ops"), 2, "a new quiet stretch reaches the head again"); await W.opsstaff.post(`/r/issue/${x.id}/note`, { body: "Still waiting for the locksmith." });
  day("2026-09-28"); await runJobs(w.db); assert.equal((await esc(x.id)).escalated_to, null, "a comment counts as an update");
  const done = await issue("Fixed already", "Critical"); await W.opsstaff.post(`/r/issue/${done.id}/move`, { to: "resolved", resolution: "Replaced the fuse." }); day("2026-10-05"); await runJobs(w.db); assert.equal(await told(done.id, "opsstaff"), 0, "a resolved issue never escalates");
});
test("The head of Operations sets the escalation days; nobody else can", async () => {
  day("2026-10-05"); const d = await W.opsstaff.get("/ops/escalation"); assert.deepEqual(d.days, { Critical: [1, 2], High: [2, 5], Normal: [5, 10] }); assert.equal(d.can, false);
  refused(await W.opsstaff.try("POST", "/ops/escalation", { days: { Critical: [1, 2], High: [2, 5], Normal: [3, 6] } }), "staff change the days"); refused(await W.mkt.try("POST", "/ops/escalation", { days: { Critical: [1, 2], High: [2, 5], Normal: [3, 6] } }), "marketing changes the days"); refused(await W.mkt.try("GET", "/ops/escalation"));
  refused(await W.ops.try("POST", "/ops/escalation", { days: { Critical: [2, 2], High: [2, 5], Normal: [3, 6] } }), "the CEO must come after the head"); refused(await W.ops.try("POST", "/ops/escalation", { days: { Critical: [0, 2], High: [2, 5], Normal: [3, 6] } }), "zero days");
  await W.ops.post("/ops/escalation", { days: { Critical: [1, 2], High: [2, 5], Normal: [2, 3] } }); assert.deepEqual((await W.ops.get("/ops/escalation")).days.Normal, [2, 3]);
  const x = await issue("Water cooler", "Normal"); day("2026-10-07"); await runJobs(w.db); assert.equal(await told(x.id, "ops"), 1, "the new days apply"); assert.ok(await w.db.one("select 1 from audit where action='changed setting' and label='issue_escalation'"));
});

test("Compliance items are reminded 30, 7 and 1 days before, then marked overdue, without repeating", async () => {
  day("2026-09-15"); const c = await W.ops.post("/r/compliance", { item: "Fire safety certificate", school_id: school, requirement: "Renewed by the fire department", due_on: "2026-10-15", renew_months: 12, owner_id: W.opsstaff.id });
  const n = () => told2(`cmp:${c.id}:`, "opsstaff"); await runJobs(w.db); await runJobs(w.db); assert.equal(await n(), 1, "30 days before, once");
  day("2026-10-01"); await runJobs(w.db); assert.equal(await n(), 1, "nothing new between reminders"); day("2026-10-08"); await runJobs(w.db); assert.equal(await n(), 2, "7 days before"); day("2026-10-14"); await runJobs(w.db); await runJobs(w.db); assert.equal(await n(), 3, "the day before");
  day("2026-10-16"); await runJobs(w.db); const r = (await w.db.one("select stage from compliance where id=$1", [c.id]))!; assert.equal(r.stage, "overdue"); assert.equal(await told2(`cmph:${c.id}:`, "ops"), 1, "the head of Operations hears it is overdue");
  const a = await count(); await runJobs(w.db); assert.deepEqual(await count(), a, "a second run changes nothing");
});
test("Done needs evidence, and a renewing item adds the next one once", async () => {
  day("2026-10-16"); const c = (await w.db.one("select id from compliance where item='Fire safety certificate' and prev_id is null"))!;
  refused(await W.opsstaff.try("POST", `/r/compliance/${c.id}/move`, { to: "done" }), "done without evidence");
  refused(await W.fellow1.try("POST", `/ops/compliance/${c.id}/evidence`, { files: [await upload("fellow1")] }), "someone outside Operations adds evidence");
  const f = await upload("opsstaff"), got = await W.opsstaff.post(`/ops/compliance/${c.id}/evidence`, { files: [f] }); assert.equal(got.files.length, 1);
  assert.equal((await W.ops.try("GET", `/files/${f}`)).status, 200, "the head opens the evidence"); assert.equal((await W.fellow1.try("GET", `/files/${f}`)).status, 404, "sales can't");
  await W.opsstaff.post(`/r/compliance/${c.id}/move`, { to: "done" }); const next = await w.db.q("select * from compliance where prev_id=$1", [c.id]);
  assert.equal(next.length, 1); assert.equal(next[0].due_on, "2027-10-15"); assert.equal(next[0].owner_id, W.opsstaff.id); assert.equal(next[0].stage, "to_do"); assert.equal(next[0].renew_months, 12);
  await W.ops.post(`/r/compliance/${c.id}/move`, { to: "in_progress" }); await W.ops.post(`/r/compliance/${c.id}/move`, { to: "done" }); assert.equal((await w.db.q("select 1 from compliance where prev_id=$1", [c.id])).length, 1, "done twice still renews once");
  const once = await W.ops.post("/r/compliance", { item: "Building plan approval", due_on: "2026-12-01", evidence: "https://example.com/plan.pdf" }); await W.ops.post(`/r/compliance/${once.id}/move`, { to: "done" }); assert.equal((await w.db.q("select 1 from compliance where prev_id=$1", [once.id])).length, 0, "no renewal period, no next one");
  const reg = await W.ops.get("/ops/compliance"); assert.ok(reg.rows.some((r: any) => r.id === next[0].id)); assert.ok(reg.rows.find((r: any) => r.id === c.id).files.length); assert.equal(typeof reg.totals.soon, "number");
  const mine = await W.opsstaff.get("/ops/compliance"); assert.ok(mine.rows.every((r: any) => r.owner_id === W.opsstaff.id || r.created_by === W.opsstaff.id), "staff see their own"); refused(await W.fellow1.try("GET", "/ops/compliance"));
  refused(await W.mkt.try("POST", "/r/compliance", { item: "x", due_on: "2026-12-01" }), "marketing adds compliance");
});

test("A visit records its outcome; a follow-up past due shows on the head's list until someone follows up", async () => {
  day("2026-10-10"); const v = await W.opsstaff.post("/r/opsvisit", { purpose: "Term check-in", school_id: school, on_date: "2026-10-10" });
  refused(await W.opsstaff.try("POST", `/r/opsvisit/${v.id}/move`, { to: "done", findings: "Labs in use" }), "done without an outcome");
  refused(await W.opsstaff.try("POST", `/r/opsvisit/${v.id}/move`, { to: "done", findings: "Labs in use", outcome: "Follow-up needed" }), "a follow-up with no date");
  await W.opsstaff.post(`/r/opsvisit/${v.id}/move`, { to: "done", findings: "Two kits short", outcome: "Follow-up needed", follow_up_on: "2026-10-20" });
  assert.equal((await W.ops.get("/ops/followups")).rows.length, 0, "not due yet");
  day("2026-10-21"); const head = await W.ops.get("/ops/followups"); assert.equal(head.rows.length, 1); assert.equal(head.rows[0].late, 1); assert.equal(head.head, true); assert.equal(head.rows[0].school, "Ops Test School");
  assert.equal((await W.opsstaff.get("/ops/followups")).rows.length, 1, "the owner sees their own"); refused(await W.fellow1.try("GET", "/ops/followups")); refused(await W.fellow1.try("POST", `/ops/followups/${v.id}`, {}));
  await runJobs(w.db); await runJobs(w.db); assert.equal(await told2(`ovfu:${v.id}:`, "ops"), 1, "the head is told once"); assert.equal(await told2(`ovfu:${v.id}:`, "opsstaff"), 1);
  await W.opsstaff.post(`/ops/followups/${v.id}`, { note: "Kits delivered." }); assert.equal((await W.ops.get("/ops/followups")).rows.length, 0);
  assert.equal((await w.db.one("select followed_up_on from opsvisit where id=$1", [v.id]))!.followed_up_on, "2026-10-21"); assert.ok(await w.db.one("select 1 from audit where action='followed up' and record_id=$1", [v.id])); assert.ok(await w.db.one("select 1 from note where record_id=$1", [v.id]));
});
