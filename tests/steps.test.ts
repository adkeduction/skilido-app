// The onboarding steps: the Head of Operations changes them, and only schools won from then on get the new list.
import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { deal, refused, win, world, type World } from "./help.ts"; import { setClock } from "../server/util.ts";

let w: World, W: World["who"], earlier = "";
before(async () => { w = await world(); W = w.who; const d = await deal(w, "fellow1", "Early School"); await win(w, "fellow1", d.deal); earlier = d.deal; });
after(async () => { setClock(null); await w.db.close(); });

const read = () => W.ops.get("/ops/steps");
const copied = (dealId: string) => w.db.q("select s.pos, s.title, s.dept, s.due_on::text due, s.after, s.auto, s.priority, s.needs_proof, s.last from launch_step s join launch l on l.id=s.launch_id where l.deal_id=$1 order by s.pos", [dealId]);
const save = (rev: string, steps: any[]) => W.ops.try("POST", "/ops/steps", { rev, steps });
const move = (steps: any[], title: string, to: number) => { const out = steps.filter((s) => s.title !== title); out.splice(to, 0, steps.find((s) => s.title === title)); return out; };

test("Anyone leading or in Operations reads the steps; only the CEO and the Head of Operations change them", async () => {
  const r = await read(); assert.equal(r.steps.length, 15); assert.equal(r.can.manage, true); assert.deepEqual(r.steps.map((s: any) => s.last), [...Array(14).fill(false), true]);
  assert.equal(r.steps[0].id, "s0"); assert.deepEqual(r.steps[8].after, ["s7"]); assert.equal(r.steps[1].auto, "invoice"); assert.equal(r.steps[0].auto, null); assert.ok(r.depts.some((d: any) => d.code === "FIN"));
  assert.equal((await W.opsstaff.get("/ops/steps")).can.manage, false); assert.equal((await W.stores.get("/ops/steps")).can.manage, false); refused(await W.fellow1.try("GET", "/ops/steps"));
  for (const who of [W.opsstaff, W.stores, W.fellow1]) assert.equal((await who.try("POST", "/ops/steps", { rev: r.rev, steps: r.steps })).status, 403);
  assert.equal((await W.ops.try("POST", "/settings", { key: "launch_steps", value: [{ title: "x", dept: "OPS", day: 1 }] })).status, 403, "the older settings route stays the CEO's");
});

test("Titles, days, departments and order change, and waits-for follows its step", async () => {
  const before = await copied(earlier), r = await read();
  let steps = r.steps.map((s: any) => (s.title === "Confirm the academic calendar" ? { ...s, title: "Fix the school calendar", day: 4, dept: "LND", priority: "Urgent", proof: true } : s));
  steps = move(steps, "Fix the school calendar", 1);
  steps = [...steps.slice(0, -1), { id: "new", title: "Send the welcome note", dept: "MKT", day: 6, priority: "Normal", proof: false, after: ["s0"], auto: "money", last: true }, steps.at(-1)];
  const saved = await save(r.rev, steps); assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const now = await read(); assert.equal(now.rev, saved.body.rev); assert.notEqual(now.rev, r.rev); assert.equal(now.steps.length, 16);
  assert.deepEqual([now.steps[1].title, now.steps[1].day, now.steps[1].dept, now.steps[1].priority, now.steps[1].proof], ["Fix the school calendar", 4, "LND", "Urgent", true]);
  const at = (title: string) => now.steps.find((s: any) => s.title === title);
  assert.deepEqual(at("Agree the implementation schedule").after, [at("Fix the school calendar").id]);
  assert.equal(at("Send the welcome note").auto, null, "what HQ ticks by itself can't be sent in"); assert.equal(at("Send the welcome note").last, false);
  assert.equal(at("Send the advance invoice").auto, "invoice", "and it stays with its step"); assert.equal(at("Send the advance invoice").id, "s2");
  assert.equal(now.steps.at(-1).title, "Confirm onboarding is complete"); assert.equal(now.steps.at(-1).last, true);
  assert.deepEqual(await copied(earlier), before, "a school already onboarding is unchanged");
});

test("The next school won gets the new list", async () => {
  const d = await deal(w, "fellow1", "Later School"); await win(w, "fellow1", d.deal);
  const steps = await copied(d.deal); assert.equal(steps.length, 16);
  assert.deepEqual([steps[1].title, steps[1].dept, steps[1].due, steps[1].priority, steps[1].needs_proof], ["Fix the school calendar", "LND", "2026-09-19", "Urgent", true]);
  assert.deepEqual(steps.find((s) => s.title === "Agree the implementation schedule")!.after, [1]); assert.equal(steps.at(-1)!.last, true);
  assert.equal(steps.find((s) => s.title === "Send the welcome note")!.auto, null);
});

test("A move that would put a step before what it waits for is refused, as are a moved final step, missing parts and an old copy", async () => {
  const r = await read(), says = async (steps: any[], words: string, rev = r.rev) => { const x = await save(rev, steps); assert.equal(x.body.error, words, JSON.stringify(x.body)); return x.status; };
  assert.equal(await says(move(r.steps, "Agree the implementation schedule", 0), "“Agree the implementation schedule” waits for “Fix the school calendar”, so it has to come after it."), 400);
  await says(move(r.steps, "Confirm onboarding is complete", 0), "The final step always stays last."); await says(r.steps.slice(0, -1), "The final step always stays last.");
  for (const o of [{ title: " " }, { dept: "LEAD" }, { day: "" }, { day: 366 }, { day: 1.5 }]) await says([{ ...r.steps[0], ...o }, ...r.steps.slice(1)], "Every step needs a name, a department and a day.");
  await says([], "Keep between 1 and 30 steps."); await says(Array.from({ length: 31 }, (_, i) => ({ ...r.steps[0], id: `n${i}` })), "Keep between 1 and 30 steps.");
  assert.equal(await says(r.steps, "Someone else changed the steps. Look at them again, then make your change.", "0000"), 409);
  assert.deepEqual((await read()).steps, r.steps);
});

test("Removing a step drops what waited for it", async () => {
  const r = await read(), gone = r.steps.find((s: any) => s.title === "Fix the school calendar");
  const x = await save(r.rev, r.steps.filter((s: any) => s !== gone)); assert.equal(x.status, 200, JSON.stringify(x.body));
  const now = await read(); assert.equal(now.steps.length, 15); assert.deepEqual(now.steps.find((s: any) => s.title === "Agree the implementation schedule").after, []);
});
