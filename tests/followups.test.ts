// A follow-up with a time reaches its salesperson once, shortly before it, and no one else.
import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { world, deal, type World } from "./help.ts";
import { runJobs } from "../server/jobs.ts";
import { setClock } from "../server/util.ts";

process.env.HQ_STRICT = "1";
let w: World; before(async () => { w = await world(); }); after(() => setClock(null));
const at = (time: string) => setClock(() => +new Date(`2026-09-16T${time}:00+05:30`));

test("A timed follow-up is reminded from 15 minutes before, once", async () => {
  at("09:00"); const x = await deal(w, "fellow1", "Reminder School");
  await w.db.q("update deal set next_on='2026-09-16', next_time='15:00', next_step='Call back' where id=$1", [x.deal]);
  const told = async (who: string) => (await w.db.one("select count(*)::int n from notification where person_id=$1 and text='Call back: Reminder School'", [w.who[who].id]))!.n;
  at("14:30"); await runJobs(w.db); assert.equal(await told("fellow1"), 0);
  at("14:50"); await runJobs(w.db); await runJobs(w.db); assert.equal(await told("fellow1"), 1); assert.equal(await told("fellow2"), 0);
});
