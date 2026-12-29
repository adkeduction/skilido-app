// Sales: stage weights set by the Head of Sales, monthly targets against what was won, and why deals are lost.
import { after, before, beforeEach, test } from "node:test"; import assert from "node:assert/strict"; import { day, deal, LAKH, refused, win, world, type World } from "./help.ts"; import { setClock } from "../server/util.ts";
let w: World, W: World["who"]; before(async () => { w = await world(); W = w.who; }); beforeEach(() => day("2026-09-15")); after(async () => { setClock(null); await w.db.close(); });
const likelyEverywhere = async (id: string) => { const team = await W.arrif.get("/sales/team"), ask = await W.dileep.post("/ask", { q: "pipeline forecast" }); return { results: (await W.arrif.get("/sales")).forecast.likely, command: (await W.dileep.get("/command")).pipeline.likely, team: team.people.find((p: any) => p.id === id).likely, ask: JSON.stringify(ask) }; };

test("The Head of Sales changes the stage weights and every pipeline figure follows", async () => {
  const { deal: d } = await deal(w, "fellow1", "Weights School"); await W.fellow1.post(`/r/deal/${d}/move`, { to: "demo" });
  const before = await likelyEverywhere(W.fellow1.id); assert.deepEqual([before.results, before.command, Number(before.team)], [0.4 * LAKH, 0.4 * LAKH, 0.4 * LAKH]); assert.match(before.ask, /demo 40%/);
  assert.deepEqual((await W.fellow1.get("/sales/setup")).weights, { lead: 10, qualified: 25, demo: 40, proposal: 60, negotiation: 80 });
  await W.arrif.post("/sales/weights", { lead: 5, qualified: 20, demo: 50, proposal: 70, negotiation: 90 });
  const after = await likelyEverywhere(W.fellow1.id); assert.deepEqual([after.results, after.command, Number(after.team)], [0.5 * LAKH, 0.5 * LAKH, 0.5 * LAKH]); assert.match(after.ask, /demo 50%/);
  assert.equal((await W.fellow1.get("/sales")).forecast.chance.demo, 50, "the footnote on Results shows the weights in use");
  const a = await w.db.one("select actor_id, detail from audit where action='changed stage weights' order by id desc limit 1"); assert.equal(a!.actor_id, W.arrif.id); assert.equal(a!.detail.from.demo, 40); assert.equal(a!.detail.to.demo, 50);
  await W.dileep.post("/sales/weights", { lead: 10, qualified: 25, demo: 40, proposal: 60, negotiation: 80 }); assert.equal((await W.arrif.get("/sales")).forecast.likely, 0.4 * LAKH, "the CEO can set them too");
});

test("Only the Head of Sales and the CEO change weights and targets, and the weights must make sense", async () => {
  const ok = { lead: 10, qualified: 25, demo: 40, proposal: 60, negotiation: 80 };
  for (const p of ["fellow1", "vignesh", "shabana", "mkt"]) { const r = await W[p].try("POST", "/sales/weights", ok); assert.equal(r.status, 403, p); }
  for (const [bad, field] of [[{ ...ok, demo: 20 }, "demo"], [{ ...ok, negotiation: 101 }, "negotiation"], [{ ...ok, lead: -1 }, "lead"], [{ ...ok, proposal: 61.5 }, "proposal"], [{ ...ok, qualified: "" }, "qualified"], [{ ...ok, demo: 25 }, "demo"]] as const) { const r = await W.arrif.try("POST", "/sales/weights", bad); assert.deepEqual([r.status, r.body.field], [400, field], JSON.stringify(bad)); }
  refused(await W.dileep.try("POST", "/settings", { key: "stage_weights", value: { lead: 99 } }), "the general settings don't take the weights");
  const t = { person_id: W.fellow2.id, month: "2026-09", amount: LAKH }; for (const p of ["fellow1", "fellow2", "vignesh", "clerk"]) assert.equal((await W[p].try("POST", "/sales/targets", t)).status, 403, p);
  assert.equal((await W.fellow1.try("GET", `/sales/targets?person=${W.fellow2.id}`)).status, 403, "a seller sees only their own"); assert.equal((await W.mkt.try("GET", "/sales/targets")).status, 403);
  assert.equal((await W.arrif.try("POST", "/sales/targets", { ...t, person_id: W.mkt.id })).status, 404, "only people in Sales get sales targets");
  assert.equal((await W.arrif.try("POST", "/sales/targets", { ...t, month: "2026-08" })).body.field, "month", "a month already over can't get a new target");
  assert.equal((await W.arrif.try("POST", "/sales/targets", { ...t, amount: -5 })).body.field, "amount");
});

test("A target for the month is shown against what was actually won, to the seller and to the head", async () => {
  await W.arrif.post("/sales/targets", { person_id: W.fellow1.id, month: "2026-09", amount: 4 * LAKH, schools: 2 }); await W.arrif.post("/sales/targets", { person_id: W.fellow2.id, month: "2026-09", schools: 3 });
  const { deal: d } = await deal(w, "fellow1", "Target School"); await win(w, "fellow1", d);
  const mine = await W.fellow1.get("/sales/targets"); assert.equal(mine.can, false); assert.deepEqual(mine.people.map((p: any) => [p.name, p.amount, p.schools, p.won, p.signed, p.pct, p.schools_pct]), [["Farah Fellow", 4 * LAKH, 2, LAKH, 1, 25, 50]]);
  assert.equal(mine.people[0].state, "bad", "half the month gone and a quarter of the target won is behind pace");
  assert.equal((await W.fellow1.get("/sales/desk")).won.v, mine.people[0].won, "Today and the target agree on what was won this month");
  const all = await W.arrif.get("/sales/targets?month=2026-09"), f2 = all.people.find((p: any) => p.id === W.fellow2.id); assert.equal(all.can, true); assert.ok(all.people.length >= 3); assert.deepEqual([f2.amount, f2.schools, f2.pct], [null, 3, null]); assert.deepEqual([all.team.amount, all.team.schools, all.team.won], [4 * LAKH, 5, LAKH]);
  assert.equal((await W.arrif.get(`/sales/targets?person=${W.fellow1.id}`)).people[0].won, LAKH, "the head opens one seller's day");
  assert.equal((await W.fellow1.get("/sales/targets?month=2026-10")).people[0].amount, null, "each month has its own target");
  const a = await w.db.one("select actor_id, record_id, detail from audit where action='set sales target' order by id desc limit 1"); assert.deepEqual([a!.actor_id, a!.record_id, a!.detail.schools], [W.arrif.id, W.fellow2.id, 3]);
  assert.ok((await w.db.one("select 1 x from notification where person_id=$1 and text like 'Your sales target%'", [W.fellow1.id])), "the seller is told");
  await W.arrif.post("/sales/targets", { person_id: W.fellow2.id, month: "2026-09" }); assert.equal((await w.db.q("select 1 from sales_target where person_id=$1", [W.fellow2.id])).length, 0, "emptying both removes it"); assert.ok(await w.db.one("select 1 x from audit where action='removed sales target'"));
});

test("A lost deal needs a reason from the list, and Results shows why deals are lost", async () => {
  const [a, b, c] = [await deal(w, "fellow1", "Lost One"), await deal(w, "fellow1", "Lost Two"), await deal(w, "fellow2", "Lost Three")];
  refused(await W.fellow1.try("POST", `/r/deal/${a.deal}/move`, { to: "lost" }), "no reason"); const free = await W.fellow1.try("POST", `/r/deal/${a.deal}/move`, { to: "lost", lost_reason: "They went cold" }); assert.deepEqual([free.status, free.body.field], [400, "lost_reason"]);
  const none = await W.fellow1.try("POST", `/sales/deal/${a.deal}/lost`, { lost_note: "No idea" }); assert.deepEqual([none.status, none.body.field], [400, "lost_reason"]); assert.equal((await w.db.one("select stage, lost_note from deal where id=$1", [a.deal]))!.stage, "lead", "nothing changed");
  await W.fellow1.post(`/sales/deal/${a.deal}/lost`, { lost_reason: "Price", lost_note: "Another programme was ₹200 a student cheaper" }); assert.deepEqual(await w.db.one("select stage, lost_reason, lost_note from deal where id=$1", [a.deal]), { stage: "lost", lost_reason: "Price", lost_note: "Another programme was ₹200 a student cheaper" });
  assert.ok(await w.db.one("select 1 x from audit where action='noted why lost' and record_id=$1", [a.deal])); assert.ok(await w.db.one("select 1 x from audit where action='moved' and record_id=$1 and detail->>'to'='Lost'", [a.deal]));
  await W.fellow1.post(`/r/deal/${b.deal}/move`, { to: "lost", lost_reason: "Price" }); await W.fellow2.post(`/sales/deal/${c.deal}/lost`, { lost_reason: "Went quiet" });
  refused(await W.fellow2.try("POST", `/sales/deal/${a.deal}/lost`, { lost_reason: "Price" }), "not their deal");
  await w.db.q("update deal set lost_reason='Budget went elsewhere' where id=$1", [c.deal]);   // a reason typed before the list existed
  const head = await W.arrif.get("/sales/lost"); assert.deepEqual(head.rows.map((r: any) => [r.reason, r.n]), [["Price", 2], ["Other", 1]]); assert.equal(head.total, 3); assert.equal(head.notes[0].note, "Another programme was ₹200 a student cheaper");
  assert.deepEqual((await W.fellow2.get("/sales/lost")).rows.map((r: any) => [r.reason, r.n]), [["Other", 1]], "a seller sees their own"); assert.equal((await W.clerk.try("GET", "/sales/lost")).status, 403);
  assert.ok((await W.fellow1.get("/sales/setup")).lost.includes("Went quiet"));
});
test("The overview compares each span of months with the one before it, and a seller sees only their own", async () => {
  let no = 0; const at = async (who: string, on: string, v: number) => { const x = await deal(w, who, `Span School ${++no}`, { deal: { value: v } }); await w.db.q("update deal set stage='won', value=$3, closed_at=$2::timestamptz where id=$1", [x.deal, on + "T12:00:00+05:30", v]); };
  const span = async (who: string, n: number) => (await W[who].get("/sales")).spans.find((x: any) => x.n === n), a = await span("fellow1", 3), all = await span("arrif", 3), other = await span("fellow2", 3);
  await at("fellow1", "2026-09-02", 700_00); await at("fellow1", "2026-06-05", 300_00); await at("fellow1", "2026-06-28", 900_00);   // the last is past the same day of the earlier span
  const z = await span("fellow1", 3); assert.equal(z.v - a.v, 700_00); assert.equal(z.was - a.was, 300_00); assert.equal(z.won - a.won, 1);
  assert.equal((await span("arrif", 3)).v - all.v, 700_00); assert.deepEqual(await span("fellow2", 3), other);
  assert.ok((await W.fellow1.get("/sales")).months.find((x: any) => x.m === "2026-09").v >= 700_00);
});
