// The hosted sample workspace was filled before HR and Finance operations existed. Its new pages get sample records once, without touching what is there.
import { after, before, test } from "node:test"; import assert from "node:assert/strict"; import { world, type World } from "./help.ts"; import { addOpsSamples } from "../server/sample.ts"; import { listen } from "../server/ctx.ts";
let w: World; before(async () => { w = await world(); }); after(async () => { await w.db.close(); });
const T = ["opening", "candidate", "onboarding", "review_cycle", "concern", "plan_entry", "letter"], count = async () => Object.fromEntries(await Promise.all(T.map(async (t) => [t, (await w.db.one(`select count(*)::int n from ${t}`))!.n])));
test("Each module's samples are added once, nothing is sent, and older records stay as they were", async () => {
  const people = (await w.db.q("select id, name, status from person order by id")), sends: any[] = []; listen((_t, _p, s) => { sends.push(...s); });
  await addOpsSamples(w.db); const one = await count(); for (const t of T) assert.ok(one[t] > 0, `${t} has samples`); assert.equal((await w.db.q("select 1 from job_run where name='sample'")).length, 5);
  await addOpsSamples(w.db); assert.deepEqual(await count(), one, "a second run adds nothing"); assert.deepEqual(await w.db.q("select id, name, status from person order by id"), people); assert.equal(sends.length, 0, "no device is told");
  assert.equal((await w.who.shabana.get("/hr/home")).hiring.stages.reduce((a: number, x: any) => a + x.v, 0) > 5, true);
});
