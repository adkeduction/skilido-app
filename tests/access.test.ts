// Who can see and change what, checked over HTTP against section 2 of docs/PLAN.md. The expected lists are written by hand, not read from scope.ts.
import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { call, deal, LAKH, refused, STAFF, world, type World } from "./help.ts"; import { KINDS } from "../server/kinds.ts"; import { create } from "../server/records.ts"; import { setClock } from "../server/util.ts";
let w: World; const planted: Record<string, string> = {}, EVERYONE = ["dileep", "rakesh", "sreenivas", "fatima", "aameah", "shabana", "vignesh", "arrif", ...STAFF.map((s) => s[0])], NOBODY = "00000000-0000-4000-8000-000000000000";
// Who may read a record that belongs to somebody else. The CEO reads everything and is left out.
const READ: Record<string, string[]> = {
  school: ["ops", "opsstaff", "arrif", "shabana", "stores", "fatima", "rakesh", "vignesh"], task: [], deal: ["ops", "opsstaff", "arrif", "vignesh", "shabana"], visit: ["ops", "opsstaff", "arrif"], quote: ["ops", "opsstaff", "arrif", "shabana"],
  campaign: ["vignesh", "mkt", "arrif", "fellow1", "fellow2", "shabana", "clerk"], post: ["vignesh", "mkt"], creative: ["vignesh", "mkt"], resource: ["vignesh", "mkt", "arrif", "fellow1", "fellow2"], webstat: ["vignesh", "mkt"], lead: ["vignesh", "mkt", "arrif"], adstat: ["vignesh", "mkt", "arrif", "fellow1", "fellow2", "shabana", "clerk"],
  contact: ["ops", "opsstaff", "arrif", "shabana", "stores", "fatima"],
  launch: ["ops", "arrif", "shabana", "stores", "fatima", "rakesh"], service: ["ops", "rakesh", "fatima", "arrif"], issue: ["ops", "rakesh"], opsvisit: ["ops"], commitment: ["ops", "arrif"], feedback: ["ops", "fatima", "aameah", "arrif"], risk: ["ops"],
  compliance: ["ops"],
  content: ["fatima"], session: ["fatima", "ops"], feature: ["rakesh", "sreenivas"], sprint: ["rakesh", "sreenivas"], release: ["rakesh", "sreenivas"], system: ["rakesh", "sreenivas"], incident: ["rakesh", "sreenivas"],
  vendor: ["stores", "loader", "shabana", "clerk", "rakesh", "sreenivas", "vignesh", "mkt"], item: ["stores", "loader", "shabana", "clerk", "fatima", "aameah", "ops", "opsstaff", "arrif", "fellow1", "fellow2"], need: ["stores", "loader", "ops"], asset: ["stores", "loader", "shabana", "clerk", "hrstaff"],
  subscription: ["shabana", "rakesh"], filing: ["shabana"], candidate: ["shabana"], paper: ["shabana"], review: ["shabana"], course: ["shabana"],
  holiday: EVERYONE, vertical: EVERYONE, product: EVERYONE };
// Who may change it: the head of the department that owns it, and the few heads who share the work.
const EDIT: Record<string, string[]> = { school: ["ops", "arrif"], contact: ["ops", "arrif"], issue: ["ops", "rakesh"], session: ["fatima", "ops"], vendor: ["stores", "shabana"], task: [], vertical: [] };
const HEAD: Record<string, string> = { SALES: "arrif", MKT: "vignesh", OPS: "ops", LOGI: "stores", LND: "fatima", TECH: "rakesh", FIN: "shabana", HR: "shabana" };
const others = (not: string[]) => EVERYONE.filter((p) => p !== "dileep" && !not.includes(p));

before(async () => {
  w = await world(); await w.hq(async (c) => {
    const link: Record<string, string> = {}, need = { school_id: "school", deal_id: "deal", item_id: "item", product_id: "product", system_id: "system", campaign_id: "campaign" } as Record<string, string>;
    for (const id of ["school", "item", "product", "vendor", "campaign", "deal", "system", ...Object.keys(KINDS)]) { if (planted[id]) continue; const k = KINDS[id], b: Record<string, any> = {};
      for (const [f, d] of Object.entries(k.f)) if (d.req) b[f] = need[f] ? link[need[f]] : d.t === "person" ? c.me.id : d.t === "date" ? "2026-09-20" : d.t === "month" ? "2026-08" : d.t === "url" ? "https://example.com/x" : ["int", "money", "num", "pct"].includes(d.t) ? 5 : `Zq${id}`;
      b[k.title] = `Zq${id}`; if (id === "issue") b.area = "Technology"; if (["adstat", "lead"].includes(id)) b.platform = "Google"; b.owner_id = c.me.id; planted[id] = link[id] = (await create(c, id, b)).id; }
  });
});
after(async () => { setClock(null); await w.db.close(); });

test("The planted records cover every kind", () => { assert.deepEqual(Object.keys(READ).sort(), Object.keys(KINDS).sort()); assert.deepEqual(Object.keys(planted).sort(), Object.keys(KINDS).sort()); });
for (const kind of Object.keys(READ)) test(`Only the right people can read somebody else's ${KINDS[kind].one.toLowerCase()}, by list, by id and by search`, async () => {
  for (const p of EVERYONE) { const may = p === "dileep" || READ[kind].includes(p), x = w.who[p], l = await x.get(`/r/${kind}?limit=200`), o = await x.try("GET", `/r/${kind}/${planted[kind]}`), s = await x.get(`/search?q=Zq${kind}`);
    assert.equal(l.rows.some((r: any) => r.id === planted[kind]), may, `${p} in the list`); assert.equal(o.status, may ? 200 : 404, `${p} by id`); assert.equal(s.some((r: any) => r.id === planted[kind]), may, `${p} by search`);
    if (!may) { assert.equal(Object.values(l.counts).reduce((a: number, b: any) => a + b, 0), l.rows.length, `${p} learns how many others exist`); for (const path of ["", "/move", "/note"]) assert.equal((await x.try(path ? "POST" : "PATCH", `/r/${kind}/${planted[kind]}${path}`, { to: KINDS[kind].stages.at(-1)!.id, body: "hello" })).status, 404, `${p} ${path || "edit"}`); } }
});
test("Only the head who owns a record, or a head who shares the work, can change somebody else's", async () => {
  for (const kind of Object.keys(READ)) for (const p of EVERYONE) { const may = p === "dileep" || (EDIT[kind] || [HEAD[KINDS[kind].dept]]).includes(p), r = await w.who[p].try("PATCH", `/r/${kind}/${planted[kind]}`, { [KINDS[kind].title]: `Zq${kind} ${p}` }); assert.equal(r.status === 200, may, `${p} changing ${kind}: ${r.status}`); }
});
test("Nobody signed out can reach any route", async () => {
  const gets = ["/boot", "/live", "/today", "/team", `/person/${w.who.rakesh.id}`, "/me", "/me/settings", `/schedule/${NOBODY}`, "/command", "/activity", "/search?q=Zq", ...Object.keys(KINDS).flatMap((k) => [`/r/${k}`, `/r/${k}/${planted[k]}`]), `/school/${planted.school}`, "/notes", "/requests", "/people", `/people/${w.who.rakesh.id}/pay`, "/attendance", "/payroll", "/po", `/recipe/${planted.product}`, "/sales", "/sales/desk", "/sales/team", "/marketing", "/marketing/results", "/logistics", "/stock/moves", "/fin/entries", "/fin/sheet", "/fin/overview", "/fin/invoices", `/fin/invoices/${NOBODY}/pdf`, "/settings", "/ops/overview", "/ops/work", "/ops/calendar", "/ops/steps", "/ops/signoff", `/ops/signoff/${planted.school}`, "/delivery", "/nothing"];
  for (const g of gets) assert.equal((await call(w.app, "GET", g)).status, 401, g);
  for (const g of ["/me/settings", "/me/routine", "/me/reminder", "/me/ask-change", "/ask", "/r/task", "/requests", "/people", "/heads/OPS", "/kpi", "/duty", "/attendance", "/payroll", "/po", "/stock", "/stock/many", "/sales/log", "/marketing/stats", "/fin/entries", "/fin/ledger", "/settings", "/notes/read", "/ops/calendar", "/ops/calendar/read", "/ops/calendar/apply", "/ops/calendar/auto", "/ops/steps", "/ops/signoff"]) assert.equal((await call(w.app, "POST", g, {})).status, 401, g);
  assert.equal((await call(w.app, "GET", "/me", undefined, { cookie: "hq=guess" })).status, 401);
});
const FIN = ["overview", "profit", "cash", "spend", "owed", "profitability", "budget", "gst", "trial", "ledger", "bank", "invoices", "bills", "claims", "entries", "sheet"].map((x) => `/fin/${x}`);
const ROUTES: [string[], string[]][] = [[["/command", "/activity"], []], [[...FIN, "/settings"], ["shabana"]], [["/payroll"], ["shabana"]], [["/po"], ["stores", "loader", "shabana"]], [["/sales"], ["arrif", "fellow1", "fellow2"]], [["/sales/desk"], ["arrif", "fellow1", "fellow2"]], [["/sales/team"], ["arrif"]], [["/logistics"], ["stores", "loader", "ops", "opsstaff"]], [["/stock/moves"], ["stores", "loader", "shabana"]], [["/marketing", "/marketing/results"], ["vignesh", "mkt"]], [["/boot", "/today", "/team", "/me", "/requests", "/notes", "/people", "/attendance", "/ops/work", "/delivery"], EVERYONE], [["/ops/overview", "/ops/signoff"], ["ops", "opsstaff"]], [["/ops/calendar", "/ops/steps"], ["ops", "opsstaff", "arrif", "vignesh", "fatima", "rakesh", "shabana", "stores"]]];
test("Each page opens only for the people the plan names", async () => { for (const [paths, allowed] of ROUTES) for (const path of paths) for (const p of EVERYONE) assert.equal((await w.who[p].try("GET", path)).status, p === "dileep" || allowed.includes(p) ? 200 : 403, `${p} ${path}`); });
test("Only Finance and the CEO can record money, and only they can open an invoice or its PDF", async () => {
  const inv = await w.who.shabana.post("/fin/invoices", { bill_to: "Walk-in customer", lines: [{ description: "Workshop", qty: 1, rate: 100_00 }] });
  for (const p of others(["shabana"])) { for (const path of ["/fin/invoices", `/fin/invoices/${inv.id}/approve`, `/fin/invoices/${inv.id}/void`, `/fin/invoices/${inv.id}/receive`, `/fin/invoices/${inv.id}/email`, "/fin/bills", "/fin/ledger", "/fin/bank", "/fin/budget"]) assert.equal((await w.who[p].try("POST", path, { why: "x" })).status, 403, `${p} ${path}`); for (const path of [`/fin/invoices/${inv.id}`, `/fin/invoices/${inv.id}/pdf`]) assert.equal((await w.who[p].try("GET", path)).status, 403); }
  const pdf = await w.app.request(`/api/fin/invoices/${inv.id}/pdf`, { headers: { cookie: w.who.shabana.cookie } }); assert.equal(pdf.headers.get("content-type"), "application/pdf"); assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), "%PDF-");
});
test("People, pay, heads, stock and settings can only be changed by those who run them", async () => {
  const shelf = await w.who.stores.post("/r/item", { name: "Zq shelf" }); await w.who.stores.post("/stock", { item_id: shelf.id, qty: 100, reason: "opening", unit_cost: 100 });
  const target = w.who.sreenivas.id, rows: [string, string, any, string[]][] = [["POST", "/people", { name: "Intruder", depts: ["FIN"] }, ["shabana"]], ["PATCH", `/people/${target}`, { title: "Technology" }, ["shabana"]], ["POST", `/people/${target}/pay`, { phone: "1" }, ["shabana"]], ["POST", `/people/${target}/invite`, {}, ["shabana"]], ["POST", "/attendance/set", { person_id: target, on_date: "2026-09-14", status: "present" }, ["shabana"]],
    ["POST", "/heads/TECH", { person_id: w.who.rakesh.id }, []], ["POST", "/settings", { key: "limit", value: LAKH }, []], ["POST", "/settings", { key: "auto_reminders", value: false }, ["shabana"]], ["POST", "/stock", { item_id: shelf.id, qty: 1, reason: "damaged" }, ["stores", "loader"]], ["POST", "/po", { vendor_id: planted.vendor, lines: [{ item_id: planted.item, qty: 1, rate: 1 }] }, ["stores", "loader"]], ["POST", `/recipe/${planted.product}`, { item_id: planted.item, per_student: 0 }, ["stores", "loader", "rakesh"]]];
  for (const [m, path, body, allowed] of rows) for (const p of EVERYONE) { if (path === "/people" && p !== "sreenivas" && p !== "rakesh") continue; const r = await w.who[p].try(m, path, body); assert.equal(r.status, p === "dileep" || allowed.includes(p) ? 200 : 403, `${p} ${m} ${path} ${JSON.stringify(r.body)}`); }
  for (const p of others(["shabana"])) { assert.equal((await w.who[p].try("POST", `/people/${target}/leave`)).status, 403); if (p !== "sreenivas") assert.equal((await w.who[p].try("GET", `/people/${target}/pay`)).status, 403, p); }
});
test("An employee sees their own pay page but never a password or invite code", async () => {
  await w.who.dileep.post(`/people/${w.who.sreenivas.id}/pay`, { salary_month: 50_000_00 }); const m = await w.who.sreenivas.get("/me"); assert.equal(m.private.salary_month, 50_000_00); assert.equal(m.person.pass_hash, null); assert.equal(m.person.invite_hash, null);
  for (const p of ["shabana", "dileep"]) assert.doesNotMatch(JSON.stringify(await w.who[p].get("/people")), /pass_hash|invite_hash/);
});
test("A head can open the people who report to them, and nobody else", async () => {
  for (const [p, t, s] of [["rakesh", "sreenivas", 200], ["rakesh", "aameah", 403], ["sreenivas", "rakesh", 403], ["sreenivas", "sreenivas", 200], ["shabana", "rakesh", 403], ["dileep", "rakesh", 200]] as const) assert.equal((await w.who[p].try("GET", `/person/${w.who[t].id}`)).status, s, `${p} opening ${t}`);
});

// ───── pay, KPIs and people
test("HR cannot set their own pay, however the id is written", async () => {
  const me = w.who.shabana.id; await w.who.dileep.post(`/people/${me}/pay`, { salary_month: 60_000_00 });
  for (const id of [me, me.toUpperCase()]) { refused(await w.who.shabana.try("POST", `/people/${id}/pay`, { salary_month: 9 * LAKH }), "HR setting their own salary"); assert.equal((await w.who.dileep.get(`/people/${me}/pay`)).salary_month, 60_000_00); }
});
test("HR cannot take over a department head or the CEO by changing their record or sending a sign-in link", async () => {
  for (const t of ["dileep", "rakesh"]) { const id = w.who[t].id; for (const b of [{ depts: ["SALES"] }, { manager_id: w.who.shabana.id }, { email: "mine@example.com" }, { username: "mine" }]) assert.equal((await w.who.shabana.try("PATCH", `/people/${id}`, b)).status, 403); assert.equal((await w.who.shabana.try("POST", `/people/${id}/invite`)).status, 403); refused(await w.who.shabana.try("POST", `/people/${id}/leave`)); }
});
test("HR cannot put anyone in Leadership, choose heads, or add departments to their own account", async () => {
  refused(await w.who.shabana.try("PATCH", `/people/${w.who.sreenivas.id}`, { depts: ["LEAD"] })); refused(await w.who.shabana.try("POST", "/people", { name: "New Boss", depts: ["LEAD"] })); refused(await w.who.shabana.try("POST", "/heads/SALES", { person_id: w.who.shabana.id }));
  await w.who.shabana.try("PATCH", `/people/${w.who.shabana.id}`, { depts: ["FIN", "HR", "SALES", "LEAD"], manager_id: null }); const r = (await w.who.dileep.get("/people")).rows.find((p: any) => p.id === w.who.shabana.id); assert.deepEqual([...r.depts].sort(), ["FIN", "HR"]); assert.equal(r.manager_id, w.who.dileep.id);
});
test("Two people cannot share an email address, because it is also a way to sign in", async () => {
  await w.who.dileep.patch(`/people/${w.who.dileep.id}`, { email: "boss@example.com" }); refused(await w.who.shabana.try("PATCH", `/people/${w.who.hrstaff.id}`, { email: "Boss@example.com" }));
});
test("Nobody sets or ends their own KPI, or a KPI outside their team", async () => {
  const kpi = (id: string) => ({ person_id: id, metric: "tasks_done", period: "month", target: 1 }); for (const p of ["sreenivas"]) refused(await w.who[p].try("POST", "/kpi", kpi(w.who[p].id)));
  refused(await w.who.rakesh.try("POST", "/kpi", kpi(w.who.aameah.id))); assert.deepEqual(await w.who.rakesh.post("/kpi", kpi(w.who.sreenivas.id)), { proposed: true }); assert.equal((await w.who.sreenivas.get("/me")).kpis.length, 0, "a head's target counts only once the CEO approves it"); const ask = (await w.db.one("select id from plan_kpi_proposal where person_id=$1", [w.who.sreenivas.id]))!; refused(await w.who.rakesh.try("POST", `/plan/proposal/${ask.id}`, { ok: true })); await w.who.dileep.post(`/plan/proposal/${ask.id}`, { ok: true }); const k = (await w.who.sreenivas.get("/me")).kpis[0]; assert.equal(k.metric, "tasks_done"); for (const p of ["sreenivas", "fatima", "rakesh"]) refused(await w.who[p].try("POST", `/kpi/${k.id}/end`));
});
test("Nobody can tick, change or remove another person's responsibilities, or rewrite their own", async () => {
  const d = (await w.who.sreenivas.get("/me")).duties[0]; refused(await w.who.aameah.try("POST", `/duty/${d.id}/tick`, { done: true })); for (const p of ["sreenivas", "aameah", "fatima"]) refused(await w.who[p].try("PATCH", `/duty/${d.id}`, { remove: true })); await w.who.sreenivas.post(`/duty/${d.id}/tick`, { done: true });
});
test("HR cannot write the head's view in their own performance review", async () => {
  const r = await w.who.dileep.post("/r/review", { title: "Half-year", person_id: w.who.shabana.id, period: "H1" }); await w.who.shabana.try("PATCH", `/r/review/${r.id}`, { manager_note: "Outstanding", agreed: "Double the bonus" }); assert.equal((await w.who.dileep.get(`/r/review/${r.id}`)).row.manager_note, null);
});
test("A head who pays salaries but does not run HR cannot see what each person earns", async () => {
  await w.who.dileep.post("/heads/FIN", { person_id: w.who.clerk.id }); try { await w.who.shabana.post("/payroll", { month: "2026-08-01" }); assert.equal((await w.who.clerk.try("GET", `/people/${w.who.sreenivas.id}/pay`)).status, 403); const r = await w.who.clerk.try("GET", "/payroll"); if (r.status === 200) assert.doesNotMatch(JSON.stringify(r.body), /Sreenivas/); } finally { await w.who.dileep.post("/heads/FIN", { person_id: w.who.shabana.id }); }
});

// ───── reviews: the head's view stays private until it is shared
test("An employee never receives the head's view of a review before it is shared", async () => {
  const me = w.who.sreenivas, r = await w.who.shabana.post("/r/review", { title: "Quarterly", person_id: me.id, period: "Q2" }), path = `/r/review/${r.id}`, SECRET = /Too slow/; await w.who.rakesh.patch(path, { manager_note: "Too slow" });
  const leaks: string[] = [], look = (where: string, x: any) => { if (SECRET.test(JSON.stringify(x))) leaks.push(where); }; look("opening it", await me.get(path)); look("the list", await me.get("/r/review")); look("the answer to an empty edit", await me.patch(path, {})); look("the answer to saving their own view", await me.patch(path, { self_note: "Good quarter" })); look("the answer to sending it on", await me.post(`${path}/move`, { to: "head_view" })); assert.deepEqual(leaks, []);
  refused(await me.try("PATCH", path, { self_note: "Changed my mind" })); refused(await me.try("POST", `${path}/move`, { to: "shared" }));
});
test("A draft of the head's view that was later removed does not show in the history", async () => {
  const me = w.who.aameah, r = await w.who.shabana.post("/r/review", { title: "Yearly", person_id: me.id, period: "FY" }), path = `/r/review/${r.id}`; await w.who.fatima.patch(path, { manager_note: "Harsh first draft" }); await w.who.fatima.patch(path, { manager_note: null }); assert.doesNotMatch(JSON.stringify(await me.get(path)), /Harsh/);
});

// ───── other ways to reach what you may not see
test("The cost of stock is hidden from staff everywhere it appears", async () => {
  await w.who.stores.post("/stock", { item_id: planted.item, qty: 10, reason: "opening", unit_cost: 77_700 }); const r = await w.who.aameah.get(`/r/item/${planted.item}`); assert.equal(r.row.value, null); assert.doesNotMatch(JSON.stringify(r), /77700/);
});
test("Sales and marketing staff cannot see what a campaign cost or earned", async () => {
  for (const p of ["mkt", "fellow1"]) { const r = (await w.who[p].get("/r/campaign")).rows[0]; assert.ok(r.spent == null && r.won_value == null, `${p} sees spent ${r.spent} and won value ${r.won_value}`); }
});
test("An employee cannot link a record to a school they cannot see in order to open that school", async () => {
  for (const [kind, b] of [["issue", { title: "x", area: "Technology" }], ["risk", { title: "x" }], ["task", { title: "x" }]] as [string, any][]) { assert.equal((await w.who.sreenivas.try("POST", `/r/${kind}`, { ...b, school_id: planted.school, owner_id: w.who.sreenivas.id })).status, 400); const r = await w.who.sreenivas.post(`/r/${kind}`, { ...b, owner_id: w.who.sreenivas.id }); assert.equal((await w.who.sreenivas.try("PATCH", `/r/${kind}/${r.id}`, { school_id: planted.school })).status, 400); }
  assert.equal((await w.who.sreenivas.try("GET", `/school/${planted.school}`)).status, 404);
});
test("A request cannot be filed against a school that does not exist or that the person cannot see", async () => {
  for (const school_id of [NOBODY, planted.school]) refused(await w.who.sreenivas.try("POST", "/requests", { type: "expense", title: "Cab", amount: 100_00, account: "6400", school_id }));
});
test("Work can only be given to yourself or your own team", async () => {
  const took: string[] = []; for (const t of ["rakesh", "aameah", "dileep", "fellow1"]) if ((await w.who.sreenivas.try("POST", "/r/task", { title: "Do this", owner_id: w.who[t].id })).status === 200) took.push(t); assert.deepEqual(took, [], "an employee gave a task to these people"); refused(await w.who.rakesh.try("POST", "/r/task", { title: "Do this", owner_id: w.who.aameah.id })); const t = await w.who.rakesh.post("/r/task", { title: "Do this", owner_id: w.who.sreenivas.id }); refused(await w.who.sreenivas.try("PATCH", `/r/task/${t.id}`, { owner_id: w.who.aameah.id }));
});
test("Protected fields sent with a new record or an edit are ignored", async () => {
  const b = { title: "Sneaky", sample: true, created_by: w.who.dileep.id, id: NOBODY, key: "T-1", closed_at: "2020-01-01", created_at: "2020-01-01", rev: 99, stage: "done" }, t = await w.who.sreenivas.post("/r/task", b);
  const check = (r: any) => { assert.equal(r.sample, false); assert.equal(r.created_by, w.who.sreenivas.id); assert.notEqual(r.id, NOBODY); assert.notEqual(r.key, "T-1"); assert.equal(r.stage, "to_do"); assert.equal(r.closed_at, null); assert.ok(r.created_at > "2026"); };
  check(t); const { rev: _, ...edit } = b; await w.who.sreenivas.patch(`/r/task/${t.id}`, { ...edit, title: "Sneaky 2" }); check((await w.who.sreenivas.get(`/r/task/${t.id}`)).row);
  const n = await w.who.stores.post("/r/need", { school_id: planted.school, item_id: planted.item, qty: 1, needed_on: "2026-10-01", delivered_on: "2026-09-01" }); assert.equal(n.delivered_on, null);
});
test("Marketing can add a deal for Sales but cannot close it", async () => {
  const p = await w.id("select id from product where name='LEAP'"), d = await w.who.vignesh.post("/r/deal", { title: "From the fair", school_id: planted.school, product_id: p, students: 10, value: LAKH }); assert.equal(d.owner_id, w.who.arrif.id); refused(await w.who.vignesh.try("POST", `/r/deal/${d.id}/move`, { to: "won" }), "Marketing marking a deal won");
});
test("Names like constructor or __proto__ are not kinds, stages, fields or settings", async () => {
  const wrong: string[] = [], no = async (m: string, p: string, b?: any) => { const r = await w.who.dileep.try(m, p, b); if (r.status < 400 || r.status >= 500) wrong.push(`${m} ${p} ${b ? JSON.stringify(b) : ""} → ${r.status}`); };
  for (const k of ["constructor", "__proto__", "toString", "hasOwnProperty", "person", "person_private", "signin"]) { await no("GET", `/r/${k}`); await no("POST", `/r/${k}`, { title: "x" }); await no("POST", "/settings", { key: k, value: 1 }); await no("POST", `/r/task/${planted.task}/move`, { to: k }); }
  for (const by of ["constructor", "__proto__", "x; drop table person"]) await no("GET", `/fin/profitability?by=${encodeURIComponent(by)}`); const steps = (await w.who.dileep.get("/settings")).launch_steps; await no("POST", "/settings", { key: "launch_steps", value: [{ title: "x", dept: "constructor", day: 1 }] }); await w.who.dileep.post("/settings", { key: "launch_steps", value: steps }); assert.deepEqual(wrong, []);
});
test("Odd values in the address never reach the database as SQL or bring the server down", async () => {
  const bad = ["'", "1;drop table task", "') or true --", "-5", "1e30", "Infinity", "NaN", "%", "\\"], broke: string[] = [];
  for (const v of bad) for (const f of ["stage", "owner", "school_id", "priority", "sort", "limit", "offset", "q", "late", "open"]) { const r = await w.who.sreenivas.try("GET", `/r/task?${f}=${encodeURIComponent(v)}`); if (r.status >= 500) broke.push(`/r/task?${f}=${v}`); if (r.status === 200) assert.ok(r.body.rows.every((x: any) => [x.owner_id, x.created_by].includes(w.who.sreenivas.id)), `${f}=${v} shows other people's tasks`); }
  for (const v of bad) for (const path of ["/fin/ledger?account=", "/fin/ledger?school=", "/fin/profit?from=", "/fin/budget?month=", "/fin/invoices?stage=", "/activity?before=", "/search?q="]) { const r = await w.who.dileep.try("GET", path + encodeURIComponent(v)); if (r.status >= 500) broke.push(path + v); } assert.deepEqual(broke, []);
});
test("An id or number that is not valid is turned down politely instead of failing inside the server", async () => {
  const c = w.who.dileep, bad: [string, string, any?][] = [["GET", "/r/task/nope"], ["GET", "/school/nope"], ["GET", "/person/nope"], ["GET", "/fin/invoices/nope"], ["POST", "/fin/invoices/nope/approve"], ["POST", "/fin/bills/nope/approve"], ["POST", "/fin/bank/nope", { line_id: 1 }], ["POST", "/requests/nope/withdraw"], ["POST", "/requests/nope/pay", { reference: "x" }], ["POST", "/payroll/nope/approved"], ["POST", "/heads/OPS", { person_id: "nope" }], ["POST", "/r/school", { name: "Huge", city: "x", students: 3_000_000_000 }], ["POST", "/fin/invoices", { bill_to: "x", lines: "abc" }], ["POST", "/fin/invoices", { bill_to: "x", lines: [null] }], ["POST", "/fin/invoices", { bill_to: "x", deal_id: "nope", lines: [{ description: "x", qty: 1, rate: 1 }] }], ["POST", "/po", { vendor_id: planted.vendor, lines: [null] }], ["POST", "/people", { name: "Bad Boss", depts: ["OPS"], manager_id: "nope" }]], broke: string[] = [];
  for (const [m, path, b] of bad) { const r = await c.try(m, path, b); if (r.status >= 500 || r.status < 400) broke.push(`${m} ${path} ${b ? JSON.stringify(b) : ""} → ${r.status}`); } assert.deepEqual(broke, []);
});

// ───── the school page, ASK and live updates
test("The school page shows payment status only to those who need it, and amounts only to Finance and the CEO", async () => {
  const x = await deal(w, "fellow1", "Quiet Valley School", { deal: { notes: "Principal is leaving" } }); await w.who.fellow1.post(`/r/deal/${x.deal}/move`, { to: "won" }); const draft = await w.id("select id from invoice where deal_id=$1 order by due_on limit 1", [x.deal]); await w.who.shabana.post(`/fin/invoices/${draft}/approve`);
  for (const [p, sees] of [["shabana", "money"], ["dileep", "money"], ["ops", "status"], ["opsstaff", "status"], ["arrif", "status"], ["fellow1", "status"], ["fatima", "none"], ["rakesh", "none"], ["stores", "none"], ["vignesh", "none"]] as const) { const r = await w.who[p].get(`/school/${x.school}`); assert.equal(!!r.profit, sees === "money", p); if (sees === "none") assert.equal(r.invoices, undefined, p); else { assert.ok(r.invoices.length, p); assert.equal("total" in r.invoices[0], sees === "money", p); if (sees === "status") assert.ok(r.invoices.every((i: any) => i.stage !== "draft")); } assert.equal(r.deal.length > 0, ["shabana", "dileep", "arrif", "fellow1", "vignesh", "ops", "opsstaff"].includes(p), `${p} sees the deal`); if (!r.deal.length) assert.ok(!r.history.some((h: any) => h.kind === "deal"), `${p} sees the deal's history`); }
  for (const p of ["fellow2", "sreenivas", "aameah", "clerk", "hrstaff"]) assert.equal((await w.who[p].try("GET", `/school/${x.school}`)).status, 404, p);
});
test("ASK answers only from what the person may see", async () => {
  const money = ["How much cash is in the bank?", "What is our profit?", "Who owes us money?", "Are we over budget?", "Which school is most profitable?", "How much GST this month?"]; for (const q of money) { for (const p of ["sreenivas", "rakesh", "arrif", "ops"]) { const r = await w.who[p].try("POST", "/ask", { q }); assert.ok(r.status === 403 || !/₹/.test(JSON.stringify(r.body)), `${p} asking “${q}” got ${JSON.stringify(r.body).slice(0, 200)}`); } assert.equal((await w.who.shabana.try("POST", "/ask", { q })).status, 200); }
  for (const p of ["fellow2", "sreenivas", "clerk"]) { const r = await w.who[p].try("POST", "/ask", { q: "Tell me about Quiet Valley School" }); assert.doesNotMatch(JSON.stringify(r.body), /Quiet Valley|Hyderabad/, p); } for (const p of ["rakesh", "arrif"]) refused(await w.who[p].try("POST", "/ask", { q: "How are the departments doing?" })); refused(await w.who.sreenivas.try("POST", "/ask", { q: "How is the team performing?" }));
});
test("Live updates only tell a person about kinds of record they could open", async () => {
  const timer = globalThis.setTimeout; globalThis.setTimeout = ((f: any, ms: any) => { const t = timer(f, ms); if (ms === 20_000) t.unref(); return t; }) as any;   // the stream's own heartbeat must not hold the test run open
  const res = await w.app.request("/api/live", { headers: { cookie: w.who.sreenivas.cookie } }), rd = res.body!.getReader(), dec = new TextDecoder(); let seen = dec.decode((await rd.read()).value);
  await w.who.shabana.post("/fin/ledger", { debit: "1000", credit: "3000", amount: 100_00, memo: "Funding" }); await w.who.shabana.post("/r/filing", { name: "PF", period: "2026-08", due_on: "2026-09-20" }); await w.who.sreenivas.post("/r/task", { title: "Mine" });
  while (!seen.includes("task")) seen += dec.decode((await rd.read()).value); await rd.cancel(); globalThis.setTimeout = timer; assert.doesNotMatch(seen, /ledger|filing/);
});
