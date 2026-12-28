// Moving a sale on the pipeline: what happens next is required, saved with the move, and replaces the older follow-up.
import { before, test } from "node:test"; import assert from "node:assert/strict";
import { world, deal, refused, type World } from "./help.ts";

process.env.HQ_STRICT = "1";
let w: World; before(async () => { w = await world(); });

test("A sale moves only with a next step, a day and a time, and the history keeps the move", async () => {
  const x = await deal(w, "fellow1", "Pipeline School"), me = w.who.fellow1;
  refused(await me.try("POST", `/r/deal/${x.deal}/move`, { to: "qualified", next_on: "" }));
  refused(await me.try("POST", `/r/deal/${x.deal}/move`, { to: "qualified", next_step: "Call back", next_on: "2099-01-05", next_time: "" }));
  const now = async () => (await w.db.one("select stage, next_step, next_time from deal where id=$1", [x.deal]))!;
  assert.equal((await now()).stage, "lead", "a refused move changes nothing");
  await me.post(`/r/deal/${x.deal}/move`, { to: "qualified", next_step: "Give a demo", next_on: "2099-01-05", next_time: "15:00" });
  assert.deepEqual(await now(), { stage: "qualified", next_step: "Give a demo", next_time: "15:00" });
  assert.equal((await w.db.one("select count(*)::int n from deal_stage_log where deal_id=$1 and to_stage='qualified'", [x.deal]))!.n, 1);
});
