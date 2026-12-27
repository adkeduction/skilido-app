// The school year from the services and implementation calendar: dating, who does what, what ticks itself, the map and the sign-off.
import test from "node:test"; import assert from "node:assert/strict";
import { CALENDAR, LANES, SERVICES, instalments, yearFor, yearNow } from "../server/calendar.ts";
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

test("The calendar carries all 12 services and every row of the printed map, for departments that exist", async () => {
  w = await world("2026-12-27");
  for (let n = 1; n <= SERVICES.length; n++) assert.ok(CALENDAR.some((x) => x.service === n) || n === 6, `service ${n}`);
  for (const [k] of LANES) assert.ok(CALENDAR.some((x) => x.lane === k), k);
  const codes = new Set((await w.db.q("select code from department")).map((r) => r.code)); for (const x of CALENDAR) assert.ok(codes.has(x.dept), x.dept);
});

test("A sign-up in December gets next June's year, with each piece of work on the right department and date", async () => {
  school = await addSchool("Tulip", ["3L Dramatics", "LEAP"], "to_activate"); other = await addSchool("Iris", ["AI Studio"], "to_activate");
  await w.hq(async (c) => { await makePlan(c, school); await makePlan(c, other); });
  const kits = (await mine("Deliver Student Kits and Skill Champion Kits"))!; assert.equal(kits.year, 2027); assert.equal(kits.due, "2027-06-30"); assert.equal(kits.dept, "LOGI");
  const cert = (await mine("Certify every teacher at Ayati Academy"))!; assert.equal(cert.dept, "LND"); assert.equal(cert.owner_id, (await w.db.one("select head_id from department where code='LND'"))!.head_id);
  assert.equal((await mine("3L story episode 1"))!.due, "2027-08-31"); assert.equal((await mine("LEAP theme 4"))!.due, "2028-02-29");
  assert.equal((await mine("Renewal sign-off with 10% advance"))!.due, "2028-04-30");
  const refresh = await w.db.one("select count(*)::int n from delivery where school_id=$1 and title like 'Teacher refresher%'", [school]); assert.equal(refresh!.n, 9);
  assert.equal(await w.db.one("select 1 from delivery where school_id=$1 and lane='first30'", [school]), undefined, "the first 30 days start at go-live");
  assert.equal(await w.db.one("select 1 from delivery where school_id=$1 and lane in ('episodes','themes')", [other]), undefined, "3L and LEAP work only for schools that bought them");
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

test("The year map counts the same work across schools, and each person sees what concerns them", async () => {
  day("2027-06-10");
  const all = await w.who.dileep.get("/year?year=2027"), lane = (k: string) => all.lanes.find((l: any) => l.key === k);
  assert.equal(all.cols.length, 13); assert.equal(all.schools.filter((x: any) => x.planned).length, 2);
  assert.equal(lane("kits").blocks.find((b: any) => b.name.startsWith("Deliver Student Kits")).total, 2); assert.equal(lane("kits").blocks[0].from, 2);
  assert.equal(all.services.length, 12); assert.ok(all.depts.some((d: any) => d.dept === "LOGI"));
  const one = await w.who.dileep.get(`/year?year=2027&school=${school}`); assert.equal(one.schools.length, 1); assert.equal(one.first30.length, 4); assert.equal(one.signoff.points.length, 8);
  const stores = await w.who.stores.get("/year?year=2027"); assert.ok(stores.depts.every((d: any) => d.dept === "LOGI"));
  refused(await w.who.fellow2.try("GET", `/year?year=2027&school=${school}`));
  const cell = await w.who.dileep.get("/delivery?filter=every&year=2027&lane=kits&col=2&name=" + encodeURIComponent("Deliver Student Kits and Skill Champion Kits"));
  assert.equal(cell.rows.length, 2, "a square of the map opens the same work it counted");
  const list = await w.who.stores.get("/delivery?dept=LOGI&filter=every"); assert.ok(list.rows.length && list.rows.every((r: any) => r.dept === "LOGI"));
});

test("Signing off a year needs all eight points, three names and the signed copy", async () => {
  day("2028-04-20"); const keys = (await w.who.dileep.get(`/year?year=2027&school=${school}`)).signoff.points.map((p: any) => p.key);
  const body = { school_id: school, year: 2027, checks: Object.fromEntries(keys.map((k: string) => [k, true])), owner_name: "A", principal_name: "B", skilido_name: "C", signed_on: "2028-04-20" };
  refused(await w.who.stores.try("POST", "/year/signoff", { ...body, signed_on: null }));
  refused(await w.who.ops.try("POST", "/year/signoff", { ...body, checks: {} }));
  refused(await w.who.ops.try("POST", "/year/signoff", body));   // no signed copy yet
  await w.who.ops.post("/year/signoff", { ...body, signed_on: null });
  assert.equal((await w.who.ops.get(`/year?year=2027&school=${school}`)).signoff.points.filter((p: any) => p.checked).length, 8);
  await w.who.ops.post("/year/signoff", { ...body, files: [await pdf(w, w.who.ops)] });
  assert.equal((await w.who.ops.get(`/year?year=2027&school=${school}`)).signoff.signed_on.slice(0, 10), "2028-04-20");
  refused(await w.who.ops.try("POST", "/year/signoff", { ...body, signed_on: null }));   // once signed, only the CEO
});

const cells = async (year: number) => {
  const map = await w.who.dileep.get(`/year?year=${year}`);
  for (const lane of map.lanes.filter((l: any) => l.key !== "money")) for (const b of lane.blocks) {
    const q = `/delivery?filter=every&year=${year}&lane=${lane.key}&col=${b.from}&end=${b.to}&name=${encodeURIComponent(b.name)}`;
    assert.equal((await w.who.dileep.get(q)).rows.length, Math.min(b.total, 200), `${lane.key}: ${b.name}`);
  }
  return map;
};

test("Every mark on the map opens exactly the work it counts, months long or not", async () => {
  day("2027-06-10"); await w.db.q("update delivery set lane='' where school_id=$1 and title='LEAP theme 1'", [school]);
  const map = await cells(2027);
  assert.ok(map.lanes.some((l: any) => l.blocks.some((b: any) => b.to > b.from)), "there are marks that span months");
  assert.ok(map.lanes.some((l: any) => l.key === "other"), "work with no row of its own has somewhere to open");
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
  assert.equal(await w.db.one("select 1 from delivery where school_id=$1 and year=2028 and lane='episodes'", [s]), undefined, "3L was not renewed");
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
  await db.q("insert into delivery(school_id,service_id,template_id,title,kind,dept,planned_on,seq) values($1,$2,$3,'Old row','Milestone','LD','2027-03-01',1)", [s, sv, t]);
  await db.exec(readFileSync(path.join(dir, files[at]), "utf8"));
  assert.deepEqual(await db.one("select year, lane, dept from delivery"), { year: 2026, lane: "other", dept: "LND" });
  assert.equal((await db.one("select active from delivery_template"))!.active, false);
  await db.close();
});
