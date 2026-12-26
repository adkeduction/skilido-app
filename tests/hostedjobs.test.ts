// The hosted scheduler must not label real records as sample.
import { after, test } from "node:test"; import assert from "node:assert/strict";
import { world } from "./help.ts"; import { hosted } from "../server/hosted.ts"; import { setClock } from "../server/util.ts";
process.env.HQ_FILE_KEY ||= "0".repeat(64); after(() => setClock(null));

test("Records the scheduler creates on a real database are not marked sample", async () => {
  const w = await world("2026-09-15"); await w.db.q("delete from filing"); await w.db.q("delete from job_run");
  const serve = await hosted({ db: w.db, later: () => {} });
  const real = Date.now, at = Math.ceil(real() / 600_000) * 600_000; Date.now = () => at; after(() => { Date.now = real; });
  const r = await serve(new Request("https://x/api/tick", { method: "POST", headers: process.env.HQ_RELAY_KEY ? { "x-hq-key": process.env.HQ_RELAY_KEY } : {} })); assert.equal(r.status, 200);
  const n = (await w.db.one("select count(*)::int n, count(*) filter (where sample)::int s from filing"))!; assert.ok(n.n > 0, "the job ran"); assert.equal(n.s, 0);
  await w.db.close();
});
