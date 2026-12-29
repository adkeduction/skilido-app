// A sale from first contact to a won school: proposals, discount approval, and what has to be true before each step.
import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { LAKH, pdf, product, refused, world, type World } from "./help.ts"; import { setClock } from "../server/util.ts"; import { runJobs } from "../server/jobs.ts";
let w: World, W: World["who"], p3l = "", leap = "", spot = "", school = "", deal = "", pr = "";
const log = (who: string, b: any) => W[who].try("POST", "/sales/log", { type: "Visit", outcome: "Met the principal", person_name: "A Contact", person_role: "Principal", phone: "98480 00002", next_step: "Follow up", follow_up_on: "2026-09-20", follow_up_time: "11:00", ...b });
const line = (product_id: string, o: any = {}) => ({ product_id, class_from: 1, class_to: 5, students: 200, asked_pct: 25, why: "A large group joining at once", ...o });
const body = (lines: any[], o: any = {}) => ({ deal_id: deal, academic_year: "2027-28", terms: "40% on signing, the rest in 90 days", advance: LAKH, lines, ...o });
const stage = async () => (await w.db.one("select stage from deal where id=$1", [deal]))!.stage;
const move = (who: string, to: string) => W[who].try("POST", `/r/deal/${deal}/move`, { to });
before(async () => {
  w = await world(); W = w.who; p3l = await product(w, "3L Dramatics"); leap = await product(w, "LEAP"); spot = await product(w, "Spotlight");
  await w.db.q("delete from setting where key='won_rules'");   // the real rules, not the relaxed ones other tests use
});
after(async () => { setClock(null); await w.db.close(); });

test("Only the CEO or Operations sets programme prices", async () => {
  const rows = [{ id: p3l, price: 1200_00, offered: true }, { id: leap, price: 1500_00, offered: true }, { id: spot, price: 150_00, offered: true }];
  refused(await W.fellow1.try("POST", "/pricing", { rows })); await W.ops.post("/pricing", { rows });
  assert.equal(Number((await w.db.one("select price from product where id=$1", [leap]))!.price), 1500_00);
});
test("A first contact must say how, what next and when; then a follow-up lands on the salesperson's list", async () => {
  const NEW = { new_school: true, school_name: "Lotus School", city: "Guntur", students: 600, person_name: "R. Devi", person_role: "Principal", fee_range: "₹40,000–₹60,000", board: "CBSE" };
  for (const miss of [{ type: "" }, { next_step: "" }, { follow_up_on: null }, { follow_up_time: null }]) refused(await log("fellow1", { ...NEW, ...miss }));
  const r = await log("fellow1", { ...NEW, type: "WhatsApp" }); assert.equal(r.status, 200, JSON.stringify(r.body)); deal = r.body.deal_id; school = (await w.db.one("select school_id from deal where id=$1", [deal]))!.school_id;
  const t = await w.db.q("select owner_id, due_on from task where deal_id=$1 and stage<>'done'", [deal]); assert.equal(t.length, 1); assert.equal(t[0].owner_id, W.fellow1.id); assert.equal(t[0].due_on, "2026-09-20");
  assert.equal((await log("fellow1", { school_id: school, deal_id: deal, stage: "qualified" })).status, 200); assert.equal((await w.db.q("select 1 from task where deal_id=$1 and stage<>'done'", [deal])).length, 1, "one open follow-up, not two");
  const h = await w.db.q("select to_stage, by_id from deal_stage_log where deal_id=$1 order by id", [deal]); assert.deepEqual(h.map((x) => x.to_stage), ["lead", "qualified"]); assert.equal(h[1].by_id, W.fellow1.id);
});
test("On hold and lost need a reason instead of a follow-up", async () => {
  const none = { school_id: school, deal_id: deal, next_step: "", follow_up_on: null, follow_up_time: null };
  refused(await log("fellow1", { ...none, stage: "on_hold" })); refused(await log("fellow1", { ...none, stage: "lost" }));
  assert.equal((await log("fellow1", { ...none, stage: "on_hold", hold_reason: "Board meets in April" })).status, 200); assert.equal(await stage(), "on_hold");
  assert.equal((await w.db.q("select 1 from task where deal_id=$1 and stage<>'done'", [deal])).length, 0);
});
test("Nothing is proposed or signed without an approved proposal", async () => { for (const to of ["proposal", "negotiation", "signed", "won"]) refused(await move("fellow1", to)); });
test("Several programmes, each with its own classes and numbers, and a discount no higher than 30%", async () => {
  for (const bad of [line(leap, { asked_pct: 31 }), line(leap, { asked_pct: "" }), line(leap, { why: "" }), line(leap, { class_from: 6, class_to: 2 })]) refused(await W.fellow1.try("POST", "/proposals", body([bad])));
  refused(await W.fellow2.try("POST", "/proposals", body([line(leap)])));
  const r = await W.fellow1.post("/proposals", body([line(p3l), line(leap, { class_from: 6, class_to: 8, students: 100, asked_pct: 0, why: "" })])); pr = r.id;
  assert.equal(r.gross, 1200_00 * 200 + 1500_00 * 100); assert.equal(r.discount, 1200_00 * 200 * 0.25); assert.equal(r.total, r.gross - r.discount);
  assert.equal(await stage(), "proposal_draft"); assert.equal(Number((await w.db.one("select value from deal where id=$1", [deal]))!.value), r.total);
});
test("The salesperson can't approve, send or download it before Operations has decided", async () => {
  refused(await W.fellow1.try("POST", `/proposals/${pr}/send`)); await W.fellow1.post(`/proposals/${pr}/submit`);
  refused(await W.fellow1.try("POST", `/proposals/${pr}/decide`, { decision: "approve" })); refused(await W.fellow1.try("POST", `/proposals/${pr}/send`)); refused(await W.fellow1.try("GET", `/proposals/${pr}/pdf`));
  refused(await W.fellow2.try("GET", `/proposals/${pr}`)); assert.ok((await W.ops.get("/notes")).some((n: any) => /Discount to approve/.test(n.text)));
});
test("Operations can reject with a reason, ask, or approve less than was asked", async () => {
  refused(await W.ops.try("POST", `/proposals/${pr}/decide`, { decision: "reject" })); await W.ops.post(`/proposals/${pr}/decide`, { decision: "reject", note: "Too high for this size" });
  refused(await W.fellow1.try("POST", `/proposals/${pr}/send`));
  await W.fellow1.post("/proposals", body([line(p3l), line(leap, { students: 100, asked_pct: 0, why: "" })])); await W.fellow1.post(`/proposals/${pr}/submit`);
  await W.ops.post(`/proposals/${pr}/decide`, { decision: "info", note: "How many sections?" }); await W.fellow1.post(`/proposals/${pr}/submit`);
  const lines = (await W.ops.get(`/proposals/${pr}`)).lines; refused(await W.ops.try("POST", `/proposals/${pr}/decide`, { decision: "approve", pct: { [lines[0].id]: 28 } }));
  await W.ops.post(`/proposals/${pr}/decide`, { decision: "approve", pct: { [lines[0].id]: 15 } });
  const p = await W.fellow1.get(`/proposals/${pr}`); assert.equal(p.stage, "approved"); assert.equal(p.lines[0].ok_pct, 15); assert.equal(p.total, Math.round(1200_00 * 200 * 0.85) + 1500_00 * 100); assert.equal(p.version, 2);
  assert.equal(Number((await w.db.one("select value from deal where id=$1", [deal]))!.value), p.total);
  assert.ok((await W.fellow1.get("/notes")).some((n: any) => /lower discount/.test(n.text))); assert.ok((await W.dileep.get("/notes")).some((n: any) => /Discount approved/.test(n.text)));
  const pdf = await W.fellow1.try("GET", `/proposals/${pr}/pdf`); assert.equal(pdf.status, 200); assert.ok(String(pdf.body).startsWith("%PDF"));
});
test("Approved terms are locked: a change is a new version that needs approval again", async () => {
  refused(await W.fellow1.try("PATCH", `/r/deal/${deal}`, { value: 100 })); refused(await W.arrif.try("PATCH", `/r/deal/${deal}`, { students: 9 }));
  const r = await W.fellow1.post("/proposals", body([line(p3l, { asked_pct: 20 }), line(leap, { students: 100, asked_pct: 0, why: "" })])); assert.equal(r.stage, "draft"); assert.equal(r.version, 3);
  refused(await W.fellow1.try("POST", `/proposals/${pr}/send`)); await W.fellow1.post(`/proposals/${pr}/submit`); await W.ops.post(`/proposals/${pr}/decide`, { decision: "approve" });
  await W.fellow1.post(`/proposals/${pr}/send`); assert.equal(await stage(), "proposal");
  assert.ok((await W.fellow1.get(`/proposals/${pr}`)).history.length >= 8);
});
test("Signing needs the agreement and raises the advance; winning needs the money and Spotlight", async () => {
  await move("fellow1", "negotiation"); refused(await move("fellow1", "signed"));
  await W.fellow1.post(`/sales/deal/${deal}/agreement`, { files: [await pdf(w, W.fellow1)] }); assert.equal((await move("fellow1", "signed")).status, 200);
  const adv = await w.db.one("select * from invoice where deal_id=$1 and part='advance'", [deal]); assert.equal(Number(adv!.subtotal), LAKH);
  refused(await move("fellow1", "won"));
  await W.shabana.post(`/fin/invoices/${adv!.id}/approve`); await W.shabana.post(`/fin/invoices/${adv!.id}/receive`, { amount: Number(adv!.total) - 100, reference: "part" }); refused(await move("fellow1", "won"));
  await W.shabana.post(`/fin/invoices/${adv!.id}/receive`, { amount: 100, reference: "rest" }); refused(await move("fellow1", "won"));
  await W.fellow1.patch(`/r/deal/${deal}`, { spotlight: "Registered" }); const r = await move("fellow1", "won"); assert.equal(r.status, 200, JSON.stringify(r.body));
});
test("Winning hands the school over once: every programme, one advance invoice, 15 onboarding steps with Finance's already done", async () => {
  assert.deepEqual((await w.db.q("select title from service where school_id=$1 order by title", [school])).map((s) => s.title), ["3L Dramatics", "LEAP"]);
  const inv = await w.db.q("select part, subtotal from invoice where deal_id=$1 order by part", [deal]); assert.deepEqual(inv.map((i) => i.part), ["advance", "balance"]);
  assert.equal(inv.reduce((a, i) => a + Number(i.subtotal), 0), Number((await w.db.one("select value from deal where id=$1", [deal]))!.value));
  const steps = await w.db.q("select s.title, s.done_at from launch_step s join launch l on l.id=s.launch_id where l.deal_id=$1 order by pos", [deal]); assert.equal(steps.length, 15); assert.ok(steps[1].done_at && steps[2].done_at);
  assert.equal((await w.db.one("select stage from proposal where id=$1", [pr]))!.stage, "accepted"); assert.equal((await w.db.q("select 1 from school where name='Lotus School'")).length, 1, "one record for the school");
  refused(await W.fellow1.try("POST", "/proposals", body([line(leap)]))); refused(await W.fellow1.try("POST", `/proposals/${pr}/withdraw`));
});
test("The deal's record shows its stage history, proposal and agreement", async () => {
  const r = await W.fellow1.get(`/sales/deal/${deal}/record`); assert.equal(r.history[0].to_stage, "won"); assert.equal(r.proposal.stage, "accepted"); assert.equal(Object.values(r.agreements).flat().length, 1);
  refused(await W.fellow2.try("GET", `/sales/deal/${deal}/record`));
});
test("One school page holds the proposal, the agreement and the whole timeline, and others can't open it", async () => {
  const d = await W.fellow1.get(`/school/${school}`); assert.equal(d.proposals.length, 1); assert.equal(d.papers.length, 1);
  for (const type of ["stage", "touch", "change"]) assert.ok(d.timeline.some((x: any) => x.type === type), type);
  const at = d.timeline.map((x: any) => +new Date(x.at)); assert.deepEqual(at, [...at].sort((a, b) => b - a));
  refused(await W.fellow2.try("GET", `/school/${school}`));
});
test("Onboarding steps wait their turn, ask why they are late, and take proof", async () => {
  const steps = await w.db.q("select s.* from launch_step s join launch l on l.id=s.launch_id where l.deal_id=$1 order by pos", [deal]), at = (title: string) => steps.find((s) => s.title === title)!;
  const sched = at("Agree the implementation schedule"), cal = at("Confirm the academic calendar"), tick = (id: string, o: any = {}) => W.ops.try("POST", `/step/${id}`, { done: true, ...o });
  refused(await tick(sched.id)); assert.equal((await tick(cal.id)).status, 200); assert.equal((await tick(sched.id)).status, 200);
  const coord = at("Appoint the school coordinator"); await w.db.q("update launch_step set due_on='2026-09-01' where id=$1", [coord.id]);
  refused(await tick(coord.id)); assert.equal((await tick(coord.id, { delay_reason: "The school had not named one" })).status, 200);
  const data = at("Collect student and class data"); await W.ops.post(`/step/${data.id}`, { files: [await pdf(w, W.ops)], priority: "Urgent" });
  const launch = steps[0].launch_id, files = await W.ops.get(`/onboarding/${launch}/files`); assert.equal(files[data.id].length, 1);
  refused(await W.fellow2.try("GET", `/onboarding/${launch}/files`)); refused(await W.fellow1.try("POST", `/step/${data.id}`, { priority: "Normal" }));
});
test("A live school gets a delivery plan that needs proof and reasons, and its health is worked out from records", async () => {
  const s = (await w.db.one("select school_id id from deal where id=$1", [deal]))!.id;
  await w.db.q("update service set stage='active', starts_on='2026-09-01', ends_on='2027-08-31' where deal_id=$1", [deal]);
  refused(await W.fellow1.try("POST", "/delivery/plan", { school_id: s }));
  const made = (await W.ops.post("/delivery/plan", { school_id: s })).made; assert.ok(made > 10, String(made));
  assert.equal((await W.ops.post("/delivery/plan", { school_id: s })).made, 0);
  const rows = (await W.ops.get(`/school/${s}`)).delivery, cal = rows.find((r: any) => r.title === "Set up app access for teachers and parents"), report = rows.find((r: any) => r.title === "Present the annual impact report"), renew = rows.find((r: any) => r.title === "Renewal sign-off with 10% advance");
  assert.equal(renew.waits_for, report.title);
  refused(await W.ops.try("POST", `/delivery/${cal.id}`, { stage: "done" }));
  await W.ops.post(`/delivery/${cal.id}`, { stage: "done", files: [await pdf(w, W.ops)] });
  refused(await W.ops.try("POST", `/delivery/${renew.id}`, { stage: "done" }));
  refused(await W.ops.try("POST", `/delivery/${report.id}`, { stage: "skipped" })); refused(await W.fellow2.try("POST", `/delivery/${report.id}`, { note: "x" }));
  await w.db.q("update delivery set planned_on='2026-07-01' where school_id=$1 and stage='planned' and kind='Review'", [s]);
  await w.db.q("update school set stage='live', renewal_on='2026-10-01' where id=$1", [s]);
  const h = (await W.ops.get(`/school/${s}`)).health, tone = (k: string) => h.factors.find((x: any) => x.key === k).tone;
  assert.equal(tone("pending"), "red"); assert.equal(tone("feedback"), "grey"); assert.equal(tone("renewal"), "red"); assert.ok(["red", "yellow"].includes(h.tone), h.tone);
  const list = await W.ops.get("/health/schools"); assert.ok(list.rows.some((r: any) => r.id === s));
  const rules = list.rules; refused(await W.ops.try("POST", "/health/rules", { ...rules, green: 40, yellow: 60 })); await W.ops.post("/health/rules", { ...rules, alerts: [120, 45] });
  const yearly = await W.ops.get("/ops/calendar"), same = { year: yearly.year, rev: yearly.rev, rows: yearly.rows }; await W.ops.post("/ops/calendar", same); refused(await W.fellow1.try("POST", "/ops/calendar", same));
  await W.ops.post("/ops/calendar/auto", { on: true }); refused(await W.fellow1.try("POST", "/ops/calendar/auto", { on: false }));
});
test("The lifecycle view counts real records, narrows by filter and keeps money to Finance and the CEO", async () => {
  const get = (d: any, k: string) => d.tiles.find((t: any) => t.key === k), ceo = await W.dileep.get("/lifecycle"), ops = await W.ops.get("/lifecycle"), mine = await W.fellow1.get("/lifecycle");
  assert.equal(ceo.money, true); assert.ok(get(ceo, "got")); assert.equal(ops.money, false); assert.equal(get(ops, "got"), undefined); assert.equal(mine.filters.owner.length, 0);
  assert.equal(get(ceo, "new_won").value, get(ceo, "new_won").items.length); assert.ok(get(ceo, "new_won").value >= 1);
  assert.equal(get(await W.dileep.get("/lifecycle?city=Nowhere"), "schools").value, 0); assert.ok(get(mine, "schools").value <= get(ceo, "schools").value);
  assert.ok(ceo.tables.some((t: any) => t.key === "people"));
});
test("A late payment, overdue work and a coming renewal are each chased once", async () => {
  const s = (await w.db.one("select school_id id from deal where id=$1", [deal]))!.id;
  await w.db.q("update invoice set stage='sent', paid=0, due_on='2026-08-01', issued_on='2026-07-01' where deal_id=$1 and part='advance'", [deal]);
  const h = (await W.ops.get(`/school/${s}`)).health; assert.equal(h.factors.find((x: any) => x.key === "payments").tone, "red"); assert.equal(h.tone, "red");
  const failed: string[] = [], was = console.error; console.error = (...a: any[]) => failed.push(a.join(" "));
  const count = async () => (await w.db.one("select (select count(*) from task where school_id=$1 and title like 'Fix %')::int tasks, (select count(*) from deal where school_id=$1 and title like 'Renewal:%')::int renewals, (select count(*) from notification)::int notes", [s]))!;
  await runJobs(w.db); const a = await count(); await runJobs(w.db); const b = await count(); console.error = was;
  assert.deepEqual(failed.filter((x) => /renewals|delivery|reminders/.test(x)), []); assert.ok(a.tasks >= 2, String(a.tasks)); assert.equal(a.renewals, 1); assert.deepEqual(b, a);
  assert.ok(await w.db.one("select 1 from notification where dedupe like 'renew45:%'")); assert.ok(await w.db.one("select 1 from notification where dedupe like 'dlvlate:%'"));
});
