// The school year from the services and implementation calendar: dating, who does what, what ticks itself and the sign-off.
import test from "node:test"; import assert from "node:assert/strict";
import { CALENDAR, instalments, yearFor, yearNow } from "../server/calendar.ts";
import { SIGNOFF } from "../server/year.ts";
import { calendarTick, makePlan } from "../server/delivery.ts";
import { world, day, pdf, deal, win, type World } from "./help.ts";
import { readFileSync, readdirSync } from "node:fs"; import path from "node:path";
import { openDb } from "../server/db.ts";

let w: World, school = "", other = "";
const refused = (r: { status: number; body: any }) => assert.ok(r.status >= 400 && r.status < 500, `expected a refusal, got ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
const mine = (title: string) => w.db.one("select *, planned_on::text due, starts_on::text begins from delivery where school_id=$1 and title=$2", [school, title]);

async function addSchool(name: string, products: string[], stage: "to_activate" | "active", starts = "2026-12-27") {
  const id = await w.id("insert into school(key,name,city,stage,cs_id) values($1,$2,'Guntur','onboarding',(select head_id from department where code='OPS')) returning id", [`T-${name}`, name]);
  for (const p of products) await w.db.q("insert into service(key,title,school_id,product_id,students,starts_on,ends_on,stage,owner_id) select $1,$2,$3,id,100,$4::date,$4::date+365,$5,(select head_id from department where code='OPS') from product where name=$2", [`S-${name}-${p}`, p, id, starts, stage]);
  return id;
}

test("December to May belongs to the coming June; June to November joins the year running", () => {
  assert.equal(yearFor("2026-12-27"), 2027); assert.equal(yearFor("2027-04-02"), 2027); assert.equal(yearFor("2027-08-10"), 2027);
  assert.equal(yearNow("2026-12-27"), 2026); assert.equal(yearNow("2027-05-03"), 2027);
  const parts = instalments(90_000_00, 2027); assert.deepEqual(parts.map((x) => x.amount), [40_000_00, 30_000_00, 20_000_00]); assert.deepEqual(parts.map((x) => x.due), ["2027-06-01", "2027-09-01", "2027-12-01"]);
});

test("Every row of the built-in calendar has a real department, a service and a code and name of its own, and all eight sign-off points are covered", async () => {
  w = await world("2026-12-27");
  const codes = new Set((await w.db.q("select code from department")).map((r) => r.code)); for (const x of CALENDAR) { assert.ok(codes.has(x.dept), x.dept); assert.ok(x.service, x.title); }
  for (const k of ["code", "title"] as const) assert.equal(new Set(CALENDAR.map((x) => x[k].toLowerCase())).size, CALENDAR.length, k);
  assert.ok(CALENDAR.every((x) => !x.after_code || CALENDAR.some((y) => y.code === x.after_code)));
  assert.deepEqual([...new Set(CALENDAR.map((x) => x.point).filter(Boolean))].sort(), SIGNOFF.map(([k]) => k).sort());
});

test("A sign-up in December gets next June's year, with each piece of work on the right department and date", async () => {
  school = await addSchool("Tulip", ["3L Dramatics", "LEAP"], "to_activate"); other = await addSchool("Iris", ["AI Studio"], "to_activate");
  await w.hq(async (c) => { await makePlan(c, school); await makePlan(c, other); });
  const kits = (await mine("Deliver Student Kits and Skill Champion Kits"))!; assert.equal(kits.year, 2027); assert.equal(kits.due, "2027-06-30"); assert.equal(kits.dept, "LOGI");
  const cert = (await mine("Certify every teacher at Ayati Academy"))!; assert.equal(cert.dept, "LND"); assert.equal(cert.owner_id, (await w.db.one("select head_id from department where code='LND'"))!.head_id);
  assert.equal((await mine("3L story episode 1"))!.due, "2027-08-31"); assert.equal((await mine("LEAP theme 4"))!.due, "2028-02-29");
  assert.equal((await mine("Renewal sign-off with 10% advance"))!.due, "2028-04-30");
  const refresh = await w.db.one("select count(*)::int n from delivery where school_id=$1 and title like 'Teacher refresher%'", [school]); assert.equal(refresh!.n, 9);
  assert.equal(await mine("First parent update"), undefined, "the first 30 days start at go-live");
  assert.equal(await w.db.one("select 1 from delivery where school_id=$1 and (title like '3L %' or title like 'LEAP %')", [other]), undefined, "3L and LEAP work only for schools that bought them");
  assert.equal(await w.hq((c) => makePlan(c, school)), 0, "running it again adds nothing");
});

test("Going live adds the first 30 days without writing the year twice", async () => {
  day("2027-06-10"); await w.db.q("update service set stage='active', starts_on='2027-06-10', ends_on='2028-06-09' where school_id=$1", [school]);
  assert.equal(await w.hq((c) => makePlan(c, school)), 4);
  assert.equal((await mine("First parent update"))!.due, "2027-07-08"); assert.equal((await w.db.one("select count(distinct year)::int n from delivery where school_id=$1", [school]))!.n, 1);
});

test("A plan made late keeps the set-up work and drops events that have passed", async () => {
  day("2026-12-27"); const s = await addSchool("Marigold", ["3L Dramatics"], "active", "2026-08-01");
  await w.who.dileep.post("/delivery/plan", { school_id: s });
  const rows = await w.db.q("select title, planned_on::text due, year from delivery where school_id=$1", [s]), at = (t: string) => rows.find((r) => r.title === t);
  assert.ok(rows.every((r) => r.year === 2026)); assert.equal(at("Deliver Student Kits and Skill Champion Kits")!.due, "2027-01-10"); assert.equal(at("3L story episode 1"), undefined); assert.ok(at("3L story episode 3"), "the block still running stays");
  assert.ok(rows.every((r) => r.due >= "2026-12-27"), "nothing arrives already overdue");
});

test("A confirmed delivery ticks the kits on the calendar", async () => {
  await w.hq((c) => calendarTick(c, school, "material"));
  const kits = (await mine("Deliver Student Kits and Skill Champion Kits"))!; assert.equal(kits.stage, "done"); assert.match(kits.note, /delivery record/);
});

test("Signing off a year needs all eight points, three names and the signed copy", async () => {
  day("2028-04-20"); const sheet = () => w.who.ops.get(`/ops/signoff/${school}?year=2027`), first = await sheet(), keys = first.points.map((p: any) => p.key);
  assert.equal(first.planned, true); assert.equal(keys.length, 8); assert.ok(first.points.every((p: any) => p.total > 0), "every point has work behind it"); assert.equal(first.points.find((p: any) => p.key === "sessions").total, 8);
  assert.equal((await w.who.ops.get(`/ops/signoff/${school}`)).year, 2027, "left out, it is the year still waiting to be signed");
  refused(await w.who.stores.try("GET", `/ops/signoff/${school}`)); refused(await w.who.fellow2.try("GET", "/ops/signoff"));
  const body = { school_id: school, year: 2027, checks: Object.fromEntries(keys.map((k: string) => [k, true])), owner_name: "A", principal_name: "B", skilido_name: "C", signed_on: "2028-04-20" };
  refused(await w.who.stores.try("POST", "/ops/signoff", { ...body, signed_on: null }));
  refused(await w.who.ops.try("POST", "/ops/signoff", { ...body, checks: {} }));
  refused(await w.who.ops.try("POST", "/ops/signoff", body));   // no signed copy yet
  await w.who.ops.post("/ops/signoff", { ...body, signed_on: null });
  assert.equal((await sheet()).points.filter((p: any) => p.checked).length, 8);
  const list = await w.who.ops.get("/ops/signoff?year=2027"); assert.deepEqual(list.years.map((y: any) => y.year), [2026, 2027]);
  assert.deepEqual(list.rows.find((r: any) => r.school_id === school), { school_id: school, name: "Tulip", points: 8, signed_on: null });
  await w.who.ops.post("/ops/signoff", { ...body, files: [await pdf(w, w.who.ops)] });
  assert.equal((await sheet()).signed_on.slice(0, 10), "2028-04-20"); assert.equal((await sheet()).files.length, 1);
  refused(await w.who.ops.try("POST", "/ops/signoff", { ...body, signed_on: null }));   // once signed, only the CEO
});

test("A renewal gets a whole year of its own, and an ended programme never doubles the common work", async () => {
  day("2027-06-10"); const s = await addSchool("Jasmine", ["3L Dramatics", "LEAP"], "active", "2027-06-10");
  await w.hq((c) => makePlan(c, s));
  const count = async (y: number) => (await w.db.one("select count(*)::int n, (count(*) filter (where title='Deliver Student Kits and Skill Champion Kits'))::int kits from delivery where school_id=$1 and year=$2", [s, y]))!;
  assert.equal((await count(2027)).kits, 1);
  await w.db.q("update service set stage='ended' where school_id=$1 and title='3L Dramatics'", [s]);
  assert.equal(await w.hq((c) => makePlan(c, s)), 0, "the other programme doesn't write the common work again");
  day("2028-05-02");
  await w.db.q("insert into service(key,title,school_id,product_id,students,starts_on,ends_on,stage,owner_id) select 'S-renewal','LEAP',$1,id,100,'2028-05-02','2029-05-02','active',(select head_id from department where code='OPS') from product where name='LEAP'", [s]);
  await w.hq((c) => makePlan(c, s));
  const next = await count(2028); assert.equal(next.kits, 1); assert.ok(next.n > 35, `the whole year, not ${next.n} rows`);
  assert.equal(await w.db.one("select 1 from delivery where school_id=$1 and year=2028 and title like '3L %'", [s]), undefined, "3L was not renewed");
  await w.who.dileep.post("/delivery/plan", { all: true, year: 2028 }); assert.equal((await count(2028)).n, next.n, "planning again adds nothing");
  refused(await w.who.dileep.try("POST", "/delivery/plan", { all: true, year: 2026 }));
  await w.hq((c) => calendarTick(c, s, "material"));
  assert.deepEqual((await w.db.q("select year, stage from delivery where school_id=$1 and auto='material' order by year", [s])).map((r) => `${r.year} ${r.stage}`), ["2027 planned", "2028 done"], "one delivery closes one year");
});

test("A December sale planned from this year's screen still lands in next June's year", async () => {
  day("2026-12-27"); const s = await addSchool("Lily", ["LEAP"], "to_activate");
  await w.who.dileep.post("/delivery/plan", { school_id: s, year: 2026 });
  assert.deepEqual((await w.db.q("select distinct year from delivery where school_id=$1", [s])).map((r) => r.year), [2027]);
});

test("Instalments are used only when none of their months has passed", async () => {
  await w.db.q("insert into setting(key,value) values('pay_schedule','true') on conflict(key) do update set value=excluded.value");
  const balanceDue = async (on: string, name: string) => { day(on); const d = await deal(w, "fellow1", name); await win(w, "fellow1", d.deal); return (await w.db.q("select distinct due_on::text due from invoice where deal_id=$1 and part='balance' order by 1", [d.deal])).map((r) => r.due); };
  assert.deepEqual(await balanceDue("2027-01-12", "Early sale"), ["2027-06-01", "2027-09-01", "2027-12-01"]);
  assert.deepEqual(await balanceDue("2027-11-05", "Late sale"), ["2028-02-03"]);
});

test("A plan written before the calendar is kept, gets its school year, and is not written twice", async () => {
  const db = await openDb(), dir = path.join(import.meta.dirname, "../db"), files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort(), at = files.findIndex((f) => f.startsWith("033"));
  for (const f of files.slice(0, at)) await db.exec(readFileSync(path.join(dir, f), "utf8"));
  const id = async (sql: string, p: unknown[] = []) => (await db.one(sql, p))!.id;
  const s = await id("insert into school(key,name,city,stage) values('old','Old School','Guntur','live') returning id");
  const p = await id("insert into product(key,name) values('old','LEAP') returning id");
  const sv = await id("insert into service(key,title,school_id,product_id,students,starts_on,stage) values('old','Old',$1,$2,10,'2026-07-01','active') returning id", [s, p]);
  const t = await id("insert into delivery_template(programme,title,kind,dept,pos) values('Every programme','Old row','Milestone','LD',0) returning id");
  await db.q("insert into delivery(school_id,service_id,template_id,title,kind,dept,planned_on,seq) values($1,$2,$3,'Old row','Milestone','LD','2027-03-01',1),($1,$2,$3,'Old review','Review','LD','2027-03-02',2)", [s, sv, t]);
  await db.exec(readFileSync(path.join(dir, files[at]), "utf8"));
  assert.deepEqual(await db.q("select year, step, dept from delivery order by seq"), [{ year: 2026, step: "delivery", dept: "LND" }, { year: 2026, step: "reviews", dept: "LND" }]);
  assert.equal((await db.one("select active from delivery_template"))!.active, false);
  await db.close();
});

test("A school whose year was planned the old way is not planned a second time", async () => {
  day("2026-12-27"); const s = await addSchool("Orchid", ["LEAP"], "active", "2026-08-01");
  const t = await w.id("insert into delivery_template(programme,title,kind,dept,pos,active) values('Every programme','Old row','Milestone','OPS',0,false) returning id");
  await w.db.q("insert into delivery(school_id,service_id,template_id,title,kind,dept,planned_on,seq,year) select $1,id,$2,'Old row','Milestone','OPS','2027-03-01',1,2026 from service where school_id=$1", [s, t]);
  assert.equal(await w.hq((c) => makePlan(c, s, { manual: true })), 0);
});
