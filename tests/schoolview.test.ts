// Operations' view of a school: the payment that starts onboarding, the 30 days, the list, and the changes made for one school.
import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { LAKH, client, deal, pdf, product, world, type World } from "./help.ts";
import { setClock, today } from "../server/util.ts"; import { track } from "../server/schoolops.ts"; import { startIfPaid } from "../server/flow.ts";
import { seedSample } from "../server/sample.ts"; import { showcase } from "../server/showcase.ts"; import { startSession } from "../server/people.ts";
let w: World, W: World["who"], leap = "";
before(async () => {
  w = await world(); W = w.who; leap = await product(w, "LEAP");
  await w.db.q("delete from setting where key in ('won_rules','delivery_on')");   // the real closing rules, and automatic planning as it comes
  await w.db.q("update product set price=$2 where id=$1", [leap, 1500_00]);
});
after(async () => { setClock(null); await w.db.close(); });

const one = (sql: string, ...p: any[]) => w.db.one(sql, p);
const stage = async (id: string) => (await one("select stage from deal where id=$1", id))!.stage;
const launches = async (school: string) => (await one("select count(*)::int n from launch where school_id=$1", school))!.n;
const told = async (who: string, like: string) => (await one("select count(*)::int n from notification where person_id=$1 and text like $2", W[who].id, like))!.n;
const proposal = (d: string, asked = 0) => ({ deal_id: d, academic_year: "2027-28", terms: "Advance on signing", advance: LAKH, lines: [{ product_id: leap, class_from: 1, class_to: 5, students: 200, asked_pct: asked, why: asked ? "A large group" : "" }] });
/** A school taken to "signed" the way Sales does it, with its advance bill approved and nothing paid. */
async function signed(name: string, spotlight = true) {
  const x = await deal(w, "fellow1", name), p = await W.fellow1.post("/proposals", proposal(x.deal));
  await W.fellow1.post(`/proposals/${p.id}/submit`); await W.fellow1.post(`/proposals/${p.id}/send`);
  await W.fellow1.post(`/sales/deal/${x.deal}/agreement`, { files: [await pdf(w, W.fellow1)] });
  if (spotlight) await W.fellow1.patch(`/r/deal/${x.deal}`, { spotlight: "Registered" });
  await W.fellow1.post(`/r/deal/${x.deal}/move`, { to: "signed" });
  const adv = (await one("select id, total from invoice where deal_id=$1 and part='advance'", x.deal))!; await W.shabana.post(`/fin/invoices/${adv.id}/approve`);
  return { ...x, proposal: p.id as string, pay: (amount = Number(adv.total), reference = `R-${name}`) => W.shabana.post(`/fin/invoices/${adv.id}/receive`, { amount, reference }), total: Number(adv.total) };
}
const overview = async () => W.ops.get("/ops/overview"), row = async (school: string) => (await overview()).schools.find((s: any) => s.id === school);

let started = "", startedDeal = "";
test("Part of the advance starts nothing; the rest starts onboarding, once", async () => {
  const x = await signed("Alder"); started = x.school; startedDeal = x.deal;
  assert.equal(await told("ops", "Alder signed, waiting for payment"), 1);
  await x.pay(x.total - 100, "part"); assert.equal(await stage(x.deal), "signed"); assert.equal(await launches(x.school), 0); assert.deepEqual((await row(x.school)).waiting.missing, ["advance"]);
  await x.pay(100, "rest"); assert.equal(await stage(x.deal), "won"); assert.equal(await launches(x.school), 1);
  const auto = await w.db.q("select s.auto, s.done_at from launch_step s join launch l on l.id=s.launch_id where l.school_id=$1 and s.auto in ('money','invoice')", [x.school]);
  assert.equal(auto.length, 2); assert.ok(auto.every((s) => s.done_at), "Finance's two steps are already done");
  assert.ok((await one("select count(*)::int n from service where school_id=$1", x.school))!.n > 0); assert.ok((await one("select count(*)::int n from delivery where school_id=$1", x.school))!.n > 0, "the year's work is planned");
  const r = await row(x.school); assert.equal(r.state, "onboarding"); assert.equal(r.onboarding.day, 0); assert.equal(r.onboarding.of, 30); assert.equal(r.waiting, null);
});
test("Running it again never makes a second launch", async () => {
  assert.equal(await w.hq((c) => startIfPaid(c, startedDeal)), false);
  assert.equal((await W.fellow1.try("POST", `/r/deal/${startedDeal}/move`, { to: "won" })).status, 200);
  await W.fellow1.patch(`/r/deal/${startedDeal}`, { spotlight: "Registered" }); assert.equal(await launches(started), 1);
});
test("Paid in full without Spotlight: it waits, says why once, and registering starts it", async () => {
  const x = await signed("Birch", false); await x.pay();
  assert.equal(await stage(x.deal), "signed"); assert.equal(await launches(x.school), 0);
  await w.hq((c) => startIfPaid(c, x.deal));   // asked again, nobody is told twice
  assert.equal(await told("fellow1", "Advance received from Birch%"), 1); assert.equal(await told("ops", "Advance received from Birch%"), 1);
  const r = await row(x.school); assert.equal(r.state, "waiting"); assert.deepEqual(r.waiting.missing, ["spotlight"]); assert.equal(r.waiting.since, today()); assert.equal(r.waiting.due_on, null);
  const answer = await W.fellow1.patch(`/r/deal/${x.deal}`, { spotlight: "Registered" }); assert.equal(answer.stage, "won"); assert.equal(await launches(x.school), 1);
});
test("A paid advance at any other stage starts nothing, and an unapproved proposal holds it", async () => {
  const x = await signed("Cedar"); await W.fellow1.post(`/r/deal/${x.deal}/move`, { to: "negotiation" }); await x.pay();
  assert.equal(await stage(x.deal), "negotiation"); assert.equal(await launches(x.school), 0);
  const y = await signed("Dahlia"); await w.db.q("update proposal set stage='pending' where id=$1", [y.proposal]); await y.pay();   // sent back for approval
  assert.equal(await stage(y.deal), "signed"); assert.equal(await launches(y.school), 0); assert.deepEqual((await row(y.school)).waiting.missing, ["proposal"]);
});
test("The 30 days are counted the same way for every launch", () => {
  const L = { id: "x", start: "2026-09-01", target_on: null as string | null };
  const steps = [{ pos: 0, title: "A", due_on: "2026-09-03", done_at: new Date(), owner: "O" }, { pos: 1, title: "B", due_on: "2026-09-10", done_at: null, owner: "P" }, { pos: 2, title: "C", due_on: "2026-10-20", done_at: null, owner: null }];
  const at = (d: string, l = L) => track(l, steps, d);
  assert.deepEqual([at("2026-09-01").day, at("2026-09-01").late], [0, 0]); assert.deepEqual([at("2026-09-15").day, at("2026-09-15").late, at("2026-09-15").over], [14, 1, 0]);
  assert.deepEqual([at("2026-10-01").day, at("2026-10-01").over], [30, 0]); assert.deepEqual([at("2026-10-07").day, at("2026-10-07").over], [36, 6]);
  const t = at("2026-09-15"); assert.deepEqual([t.of, t.done, t.total], [30, 1, 3]); assert.deepEqual(t.next, { title: "B", due_on: "2026-09-10", owner: "P" });
  assert.deepEqual(t.marks, [{ day: 2, state: "done" }, { day: 9, state: "late" }, { day: 30, state: "open" }]);
  const long = at("2026-10-07", { ...L, target_on: "2026-10-15" }); assert.deepEqual([long.of, long.over], [44, 0]);
});
test("A launch begun late at night in India counts from the Indian date", async () => {
  await w.db.q("update launch set created_at='2026-09-14T20:00:00Z' where school_id=$1", [started]);
  const r = await row(started); assert.deepEqual([r.onboarding.start, r.onboarding.day], ["2026-09-15", 0]);
});
test("The list shows where each school stands, those needing something first, and no money", async () => {
  const sales = await deal(w, "fellow1", "Elm"), bare = await W.fellow1.post("/r/school", { name: "Fir", city: "Hyderabad" }), lost = await deal(w, "fellow1", "Ginkgo");
  await W.fellow1.post(`/r/deal/${lost.deal}/move`, { to: "lost", lost_reason: "Price" });
  const live = await signed("Hazel"); await live.pay(); await w.db.q("update school set stage='live' where id=$1", [live.school]); await w.db.q("update launch set stage='live', closed_at=$2 where school_id=$1", [live.school, `${today()}T11:00:00+05:30`]);
  const gone = await signed("Ivy"); await gone.pay(); await w.db.q("update school set stage='ended' where id=$1", [gone.school]);
  await W.ops.post("/r/issue", { title: "Kit is missing", area: "Material", severity: "Critical", school_id: live.school });
  const o = await overview(), of = (id: string) => o.schools.find((s: any) => s.id === id);
  assert.equal(of(sales.school).state, "sales"); assert.ok(of(sales.school).sale); assert.equal(of(bare.id).state, "sales"); assert.equal(of(bare.id).sale, null);
  assert.equal(of(lost.school), undefined); assert.equal(of(gone.school), undefined);
  const h = of(live.school); assert.equal(h.state, "live"); assert.equal(h.live_on, today()); assert.equal(h.onboarding, null); assert.deepEqual(h.issues, { open: 1, critical: 1 }); assert.equal(h.problems, 1); assert.equal(h.tone, "red");
  const order: Record<string, number> = { onboarding: 0, waiting: 1, live: 2, sales: 3 }, rank = o.schools.map((s: any) => [-s.problems, order[s.state]]);
  assert.deepEqual(rank, [...rank].sort((a, b) => a[0] - b[0] || a[1] - b[1]));
  assert.deepEqual(o.can, { plan: true, manage: true, add: true }); assert.equal(o.today, today());
  const json = JSON.stringify(o); assert.doesNotMatch(json, /"(value|amount|paid|subtotal|price|advance_pct)":/); for (const money of [LAKH, 30 * LAKH / 10, live.total]) assert.ok(!json.includes(String(money)), `no amount ${money}`);
  assert.equal((await W.fellow1.try("GET", "/ops/overview")).status, 403);
});
test("The Head of Operations adds and removes steps and work for one school; others can't", async () => {
  const x = await signed("Juniper"); await x.pay();
  const L = (await one("select id from launch where school_id=$1", x.school))!.id, step = { title: "Visit the drama room", dept: "OPS", due_on: today() }, work = { title: "Extra rehearsal", dept: "LND", planned_on: today() };
  for (const who of ["opsstaff", "fellow1", "stores"]) { assert.equal((await W[who].try("POST", `/school/${x.school}/step`, step)).status, 403, who); assert.equal((await W[who].try("POST", `/school/${x.school}/service`, work)).status, 403, who); }
  for (const bad of [{ title: "no" }, { dept: "XYZ" }, { due_on: "2026-09-01" }, { due_on: "soon" }, { owner_id: W.fellow1.id }]) assert.equal((await W.ops.try("POST", `/school/${x.school}/step`, { ...step, ...bad })).status, 400, JSON.stringify(bad));
  const made = await W.ops.post(`/school/${x.school}/step`, step), r = (await one("select * from launch_step where id=$1", made.id))!;
  assert.equal(r.owner_id, W.ops.id); assert.equal(r.last, false); assert.deepEqual(r.after, []); assert.equal(r.pos, (await one("select max(pos) m from launch_step where launch_id=$1", L))!.m);
  const next = await W.ops.post(`/school/${x.school}/step`, { ...step, title: "Share the room photos", dept: "LOGI" }); await w.db.q("update launch_step set after=$2 where id=$1", [next.id, [r.pos]]);
  for (const who of ["opsstaff", "fellow1", "stores"]) assert.equal((await W[who].try("POST", `/step/${made.id}/remove`, {})).status, 403, who);
  const kept = await w.db.q("select id, auto, last, done_at from launch_step where launch_id=$1", [L]);
  for (const k of [kept.find((s) => s.auto && !s.done_at), kept.find((s) => s.last), kept.find((s) => s.done_at)]) assert.equal((await W.ops.try("POST", `/step/${k!.id}/remove`, {})).status, 400);
  await W.ops.post(`/step/${next.id}`, { files: [await pdf(w, W.ops)] }); assert.equal((await W.ops.try("POST", `/step/${next.id}/remove`, {})).status, 400, "a step with a file stays");
  await W.ops.post(`/step/${made.id}/remove`, {}); assert.equal(await one("select 1 from launch_step where id=$1", made.id), undefined); assert.deepEqual((await one("select after from launch_step where id=$1", next.id))!.after, []);
  const added = await W.ops.post(`/school/${x.school}/service`, { ...work, step: "reviews" }), d = (await one("select * from delivery where id=$1", added.id))!;
  assert.deepEqual([d.template_id, d.kind, d.step, d.year, d.needs_proof, d.sample, d.service], [null, "Review", "reviews", 2026, false, false, "LEAP"]);
  const page = await W.ops.get(`/school/${x.school}`); assert.equal(page.can_plan, true, "a programme not yet activated can still be planned"); assert.equal(page.ops.state, "onboarding"); assert.deepEqual(page.ops.can, { steps: true, services: true }); assert.deepEqual(page.ops.track, (await row(x.school)).onboarding);
  const none = await W.fellow1.post("/r/school", { name: "Kapok", city: "Hyderabad" });
  assert.equal((await W.ops.try("POST", `/school/${none.id}/service`, work)).body.error, "This school has no programme yet."); assert.equal((await W.ops.try("POST", `/school/${none.id}/step`, step)).status, 400);
});
test("The sample workspace shows every state, adds it once, and never to real records", async () => {
  const s = await world("2026-09-15", []); setClock(null); await s.db.q("delete from setting where key in ('won_rules','delivery_on')"); await seedSample(s.db);
  const boss = (await s.db.one("select id from person where username='dileep'"))!.id, o = await client(s.app, boss, await startSession(s.db, boss)).get("/ops/overview");
  const in_ = (state: string) => o.schools.filter((x: any) => x.state === state), on = in_("onboarding");
  assert.ok(in_("live").length >= 80); assert.ok(on.length >= 17); assert.equal(in_("waiting").length, 4); assert.ok(in_("sales").length >= 15);
  assert.ok(on.filter((x: any) => x.onboarding.late).length >= 4); assert.ok(on.filter((x: any) => x.onboarding.over).length >= 2); assert.ok(on.some((x: any) => x.onboarding.day === 0));
  assert.deepEqual(in_("waiting").map((x: any) => x.waiting.missing.join("+")).sort(), ["advance", "advance", "advance", "advance+spotlight"]);
  for (const tone of ["green", "yellow", "red"]) assert.ok(o.schools.some((x: any) => x.tone === tone), tone);
  assert.deepEqual(in_("live").filter((x: any) => !x.planned), []);
  const count = async () => (await s.db.one("select (select count(*) from launch)::int l, (select count(*) from invoice)::int i, (select count(*) from delivery)::int d, (select count(*) from issue)::int s, (select count(*) from feedback)::int f"))!;
  const had = await count(); await showcase(s.db); assert.deepEqual(await count(), had);
  await s.db.q("delete from job_run where name='sample' and key='ops-showcase'"); await s.db.q("update school set sample=false where id=$1", [on[0].id]);
  await assert.rejects(showcase(s.db), /real schools/); assert.deepEqual(await count(), had); assert.equal(await s.db.one("select 1 from job_run where key='ops-showcase'"), undefined);
  await s.db.close();
});
