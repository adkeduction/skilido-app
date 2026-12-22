// The figures behind the overview and detail pages: they agree with the records, and each person sees only their own side of them.
import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { balance, client, refused, world, type World } from "./help.ts"; import { seedSample } from "../server/sample.ts"; import { setClock } from "../server/util.ts"; import { startSession } from "../server/people.ts";
let w: World, ceo: World["who"][string], as: (name: string) => Promise<World["who"][string]>;
before(async () => { w = await world("2026-09-15", []); setClock(null); await seedSample(w.db); as = async (n) => { const id = await w.id("select id from person where name=$1", [n]); assert.ok(id, n); return client(w.app, id, await startSession(w.db, id)); }; ceo = await as("Dileep Kumar"); }); after(() => w.db.close());
const DEPTS = ["SALES", "MKT", "OPS", "LND", "TECH", "LOGI", "HR"];
test("A department's overview opens for its head and the CEO only", async () => {
  for (const d of [...DEPTS, "FIN"]) assert.ok((await ceo.get("/dept/" + d)).name); const heads = await w.db.q("select d.code, p.name from department d join person p on p.id=d.head_id where d.code<>'LEAD'");
  for (const h of heads) { const me = await as(h.name), mine = heads.filter((x) => x.name === h.name).map((x) => x.code); for (const d of [...DEPTS, "FIN"]) mine.includes(d) ? assert.ok((await me.get("/dept/" + d)).name) : refused(await me.try("GET", "/dept/" + d), `${h.name} at ${d}`); }
  for (const n of ["RISE Fellow 1", "Designer", "Warehouse Associate", "Accounts Associate"]) { const me = await as(n); for (const d of DEPTS) refused(await me.try("GET", "/dept/" + d), `${n} at ${d}`); }
  refused(await ceo.try("GET", "/dept/NOPE")); refused(await ceo.try("GET", "/dept/constructor"));
});
test("Late items listed for a department are as many as it counts", async () => { for (const d of DEPTS) { const x = await ceo.get("/dept/" + d); assert.equal(x.late.length, Math.min(8, x.late_n), d); } });
test("Warnings reach only the people who run that department", async () => {
  const all = (await ceo.get("/insights")).rows; assert.ok(all.length); assert.ok(all.every((r: any) => r.title && r.why && r.href && ["bad", "warn", "ok"].includes(r.tone)));
  const arrif = (await (await as("Arrif")).get("/insights")).rows; assert.ok(arrif.every((r: any) => r.dept === "SALES"), JSON.stringify(arrif.map((r: any) => r.dept))); assert.deepEqual((await (await as("RISE Fellow 1")).get("/insights")).rows, []);
});
test("A measure's months add up to the records, and its page is not for everyone", async () => {
  const m = await ceo.get("/measure/won_value"), real = await w.db.one("select coalesce(sum(value),0)::bigint v from deal where stage='won' and closed_at>=now()-interval '11 months'"); assert.equal(m.series.reduce((a: number, x: any) => a + x.v, 0), real!.v);
  const f = await as("RISE Fellow 1"), other = await w.id("select id from person where name='RISE Fellow 2'"); refused(await f.try("GET", "/measure/won_value")); refused(await f.try("GET", `/measure/won_value?person=${other}`)); assert.ok(await f.get(`/measure/won_value?person=${f.id}`)); refused(await ceo.try("GET", "/measure/nope")); refused(await ceo.try("GET", "/measure/won_value?person=x'or'1"));
});
test("Money detail is for Finance and the CEO, and agrees with the ledger", async () => {
  const bill = await w.id("select id from bill limit 1"), inv = await w.id("select id from invoice where stage='paid' limit 1"), shabana = await as("Shabana"), paths = ["/fin/account/6100", "/fin/bills/" + bill, "/fin/invoices/" + inv, "/fin/overview"];
  for (const p of paths) { await ceo.get(p); await shabana.get(p); for (const n of ["Arrif", "Vignesh", "RISE Fellow 1", "HR Associate"]) refused(await (await as(n)).try("GET", p), `${n} at ${p}`); }
  refused(await ceo.try("GET", "/fin/bills/nope")); refused(await ceo.try("GET", "/fin/account/zz")); const h = (await ceo.get("/command")).history; assert.equal(h.at(-1).cash, await balance(w, "1000"));
});
test("A school's money shows to the CEO and Finance, not to others who can open the school", async () => {
  const id = await w.id("select school_id id from invoice where stage='paid' limit 1"), full = await ceo.get("/school/" + id); assert.ok(full.money && full.pays); const ops = await (await as("Operations Lead")).try("GET", "/school/" + id); assert.equal(ops.status, 200); assert.equal(ops.body.money, undefined); assert.equal(ops.body.pays, undefined);
});
test("A list sorts by any of its columns, over the whole list, and not by hidden ones", async () => {
  const up = (await ceo.get("/r/deal?limit=20&sort=value&dir=asc")).rows.map((r: any) => r.value).filter((v: any) => v != null), down = (await ceo.get("/r/deal?limit=20&sort=value&dir=desc")).rows.map((r: any) => r.value).filter((v: any) => v != null);
  assert.deepEqual(up, [...up].sort((a: number, b: number) => a - b)); assert.deepEqual(down, [...down].sort((a: number, b: number) => b - a)); assert.equal(down[0], (await w.db.one("select max(value)::bigint v from deal"))!.v);
  for (const bad of ["nope", "value;drop table deal", "__proto__"]) assert.ok((await ceo.try("GET", `/r/deal?sort=${encodeURIComponent(bad)}&dir=asc`)).status < 500, bad);
});
test("Each department's charts agree with its records, and stay with the people who run it", async () => {
  const n = async (q: string) => (await w.db.one(q))!.n, sum = (l: any[], k = "n") => l.reduce((a, x) => a + Number(x[k] || 0), 0), of = async (d: string) => (await ceo.get("/dept/" + d)).board;
  const sales = await of("SALES"), ops = await of("OPS"), logi = await of("LOGI"), lnd = await of("LND"), tech = await of("TECH"), mkt = await of("MKT");
  assert.equal(sum(sales.stages.filter((x: any) => x.id !== "won")), await n("select count(*)::int n from deal where stage not in ('won','lost')"));
  assert.equal(sum(ops.issues), await n("select count(*)::int n from issue where stage not in ('resolved','closed')"));
  assert.equal(logi.items.length, Math.min(logi.items.length, await n("select count(*)::int n from item"))); for (const i of logi.items) assert.equal(i.free, i.on_hand - i.held, i.name);
  assert.equal(sum(lnd.content), await n("select count(*)::int n from content")); assert.equal(tech.systems.length, await n("select count(*)::int n from system"));
  assert.ok(mkt.campaigns.every((x: any) => x.leads >= x.won)); for (const b of [sales, ops, logi, lnd, tech]) { assert.equal(b.months.length, 12); assert.ok(b.months.every((x: any) => /^\d{4}-\d\d$/.test(x.m))); }
  assert.equal((await ceo.get("/dept/FIN")).board, null); assert.equal((await ceo.get("/dept/HR")).board, null);
});
test("Attendance by day covers whole weeks and never passes a hundred", async () => { const d = (await ceo.get("/hr/home")).daily; assert.equal(new Date(d.from).getUTCDay(), 1); assert.equal((Date.parse(d.to) - Date.parse(d.from)) / 864e5, 34); assert.ok(d.days.length); assert.ok(d.days.every((x: any) => x.n >= 0 && x.n <= 100 && x.d >= d.from && x.d <= d.today)); });
