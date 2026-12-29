// The month lists and the overview: every line opens exactly the work it counts, and each person sees what concerns them.
import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { day, deal, refused, win, world, type Person, type World } from "./help.ts"; import { setClock } from "../server/util.ts";

let w: World, W: World["who"], tulip = "", iris = "";
async function addSchool(name: string, products: string[]) {
  const id = await w.id("insert into school(key,name,city,stage,cs_id) values($1,$2,'Guntur','live',(select head_id from department where code='OPS')) returning id", [`T-${name}`, name]);
  for (const p of products) await w.db.q("insert into service(key,title,school_id,product_id,students,starts_on,ends_on,stage,owner_id) select $1,$2,$3,id,100,'2026-06-01','2027-05-31','active',(select head_id from department where code='OPS') from product where name=$2", [`S-${name}-${p}`, p, id]);
  return id;
}
before(async () => {
  w = await world("2026-06-01"); W = w.who;
  tulip = await addSchool("Tulip", ["3L Dramatics", "LEAP"]); iris = await addSchool("Iris", ["LEAP"]); await addSchool("Unplanned", ["AI Studio"]);
  for (const s of [tulip, iris]) await W.ops.post("/delivery/plan", { school_id: s });
  day("2026-11-10");   // five months on, with nothing ticked but a few, so there is late work
  await w.db.q("update delivery set stage='done', done_on=planned_on where school_id=$1 and planned_on<'2026-09-01'", [tulip]);
});
after(async () => { setClock(null); await w.db.close(); });

const list = async (who: Person, q: string) => { const r = await who.get(`/delivery?${q}`); assert.equal(r.more, false); return r.rows; };
/** Every line's count is the rows /delivery gives for the same choice, and the lines together are the whole month. */
async function adds(who: Person, month: string, filter: string) {
  const g = await who.get(`/ops/work?month=${month}${filter}`);
  for (const [groups, extra] of [[g.late, "late=1"], [g.rows, `month=${month}`]] as [any[], string][]) {
    for (const x of groups) {
      const rows = await list(who, `work=${x.work}&${extra}${filter}`);
      assert.equal(rows.length, x.total, `${month}${filter} ${extra} ${x.title}`); assert.equal(rows.filter((r: any) => r.stage === "done").length, x.done, x.title);
      assert.equal(rows.filter((r: any) => r.stage !== "done" && r.planned_on < "2026-11-10").length, x.late, x.title);
    }
  }
  const total = (a: any[]) => a.reduce((n, x) => n + x.total, 0);
  assert.equal(total(g.rows), (await list(who, `month=${month}${filter}`)).length, `${month}${filter}`);
  if (g.late.length) assert.equal(total(g.late), (await list(who, `late=1${filter}`)).length, `late${filter}`);
  return g;
}

test("The month's lines add up to the rows behind them, for past, present and next month", async () => {
  for (const filter of ["", "&step=delivery", "&step=reviews", "&dept=LOGI", "&dept=LND", `&school=${iris}`]) {
    const past = await adds(W.ops, "2026-09", filter), now = await adds(W.ops, "2026-11", filter), next = await adds(W.ops, "2026-12", filter);
    assert.deepEqual([past.late, next.late], [[], []]); assert.equal(now.now, "2026-11");
    if (!filter) { assert.ok(now.late.length, "there is late work"); assert.ok(past.rows.length && next.rows.length); }
    if (filter === "&step=reviews") assert.ok(now.rows.every((x: any) => x.step === "reviews"));
  }
  const g = await W.ops.get("/ops/work"); assert.equal(g.month, "2026-11"); assert.equal(g.can.rules, true);
  assert.deepEqual(g.schools.map((s: any) => s.name), ["Iris", "Tulip"]); assert.ok(g.depts.some((d: any) => d.code === "TECH"));
  assert.deepEqual((await W.ops.get(`/ops/work?school=${iris}&dept=LOGI`)).schools.length, 2, "the choices don't narrow with the choice");
  const monthly = g.rows.find((x: any) => x.title === "Monthly progress review"); assert.deepEqual([monthly.total, monthly.due, monthly.dept_name, monthly.service], [2, "2026-11-30", "Operations", "Reviews and quality"]);
  assert.ok(g.late.some((x: any) => x.title === "Family mission"), "monthly titles lose their month");
  assert.deepEqual(g.rows.map((x: any) => x.due), g.rows.map((x: any) => x.due).sort());
});

test("Work spanning two months shows in both", async () => {
  for (const month of ["2026-11", "2026-12"]) {
    const g = await W.ops.get(`/ops/work?month=${month}`);
    assert.equal(g.rows.find((x: any) => x.title === "LEAP theme 3")?.total, 2, month);
  }
  assert.equal((await W.ops.get("/ops/work?month=2027-01")).rows.find((x: any) => x.title === "LEAP theme 3"), undefined);
});

test("A month, school or department that doesn't exist is turned down", async () => {
  for (const month of ["June", "2026-13", "2026-1", "'"]) { const r = await W.ops.try("GET", `/ops/work?month=${encodeURIComponent(month)}`); assert.equal(r.status, 400); assert.equal(r.body.error, "Choose a month."); assert.equal((await W.ops.try("GET", `/delivery?month=${encodeURIComponent(month)}`)).status, 400); }
  for (const q of ["school=nope", "school=00000000-0000-4000-8000-000000000000", "dept=LEAD", "step=other"]) assert.equal((await W.ops.try("GET", `/ops/work?${q}`)).status, 404, q);
  for (const q of ["work=nope", "school=nope", "dept=nope", "id=nope"]) assert.equal((await W.ops.try("GET", `/delivery?${q}`)).status, 404, q);
});

test("With no choice made, the list is the open work due within 30 days", async () => {
  const rows = await list(W.ops, "");
  assert.ok(rows.length && rows.every((r: any) => r.planned_on <= "2026-12-10" && ["planned", "doing"].includes(r.stage) && r.step && "service" in r));
  const one = rows[0]; assert.deepEqual((await list(W.ops, `id=${one.id}`)).map((r: any) => r.id), [one.id]);
  assert.equal((await W.ops.get("/delivery")).can.manage, true); assert.equal((await W.opsstaff.get("/delivery")).can.manage, false);
});

test("Logistics sees only its own, and a salesperson only their own schools", async () => {
  const g = await adds(W.stores, "2026-11", "");
  const all = [...g.late, ...g.rows, ...(await W.stores.get("/ops/work?month=2026-06")).rows];
  assert.ok(all.length && all.every((x: any) => x.dept === "LOGI")); assert.deepEqual(g.depts.map((d: any) => d.code), ["LOGI"]); assert.equal(g.can.rules, false);
  const sales = await W.fellow2.get("/ops/work"); assert.deepEqual([sales.rows, sales.late, sales.schools], [[], [], []]);
  refused(await W.stores.try("GET", "/ops/overview")); refused(await W.fellow1.try("GET", "/ops/overview"));
});

test("The overview's figures match the lists, and schools needing something come first", async () => {
  const d = await deal(w, "fellow1", "New School"); await win(w, "fellow1", d.deal);
  await w.db.q("update launch_step set due_on='2026-11-01' where title='Confirm the programmes'");
  const o = await W.opsstaff.get("/ops/overview");
  assert.equal(o.label, "2026–27"); assert.equal(o.year, 2026); assert.equal(o.can.plan, false); assert.equal((await W.ops.get("/ops/overview")).can.plan, true);
  assert.deepEqual(o.onboarding, { schools: 1, late: 1 });
  for (const step of ["delivery", "reviews"]) {
    const g = await W.ops.get(`/ops/work?step=${step}`);
    assert.equal(o[step].late, g.late.reduce((n: number, x: any) => n + x.total, 0), `${step} late`);
    const due = (await list(W.ops, `month=2026-11&step=${step}`)).filter((r: any) => ["planned", "doing"].includes(r.stage) && r.planned_on <= "2026-11-30");
    assert.equal(o[step].due, due.length, `${step} due`); assert.ok(o[step].late && o[step].due);
  }
  const of = (name: string) => o.schools.find((s: any) => s.name === name);
  assert.equal(of("New School").onboarding.total, 15); assert.equal(of("Tulip").onboarding, null); assert.equal(of("Tulip").planned, true); assert.equal(of("Unplanned").planned, false);
  assert.equal(o.unplanned, 2, "the school with no plan and the one just won"); assert.equal(of("Iris").late, (await list(W.ops, `late=1&school=${iris}`)).length); assert.equal(of("Iris").owner, "Omar Ops");
  assert.deepEqual(o.schools.map((s: any) => s.problems), o.schools.map((s: any) => s.problems).sort((a: number, b: number) => b - a)); assert.equal(o.schools[0].name, "Iris");
});

test("Operations opens on the overview, with every tab in order", async () => {
  const tabs = (await W.opsstaff.get("/boot")).work.find((x: any) => x.code === "OPS").tabs;
  assert.deepEqual(tabs.map((t: any) => t.id), ["overview", "launch", "need", "delivery", "service", "opsvisit", "issue", "commitment", "reviews", "feedback", "risk", "calendar", "steps", "lifecycle", "proposal", "compliance", "school", "resource", "help", "plan"]);
  assert.equal(tabs.find((t: any) => t.id === "steps").label, "Onboarding steps");
});
