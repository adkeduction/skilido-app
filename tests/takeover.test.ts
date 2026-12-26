// Nobody can take over an account by changing its sign-in email.
import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { refused, world, type World } from "./help.ts"; import { setClock } from "../server/util.ts";
let w: World, W: World["who"]; before(async () => { w = await world("2026-09-15"); W = w.who; await w.db.q("update person set super_admin=true where username='clerk'"); await w.db.q("update person set email=username||'@skilido.com'"); }); after(async () => { setClock(null); await w.db.close(); });

test("A Super Admin and HR cannot change the CEO's sign-in details", async () => {
  for (const p of ["clerk", "shabana"]) for (const b of [{ email: "attacker@skilido.com" }, { username: "attacker" }]) refused(await W[p].try("PATCH", `/people/${W.dileep.id}`, b));
  assert.equal((await w.db.one("select email from person where id=$1", [W.dileep.id]))!.email, "dileep@skilido.com");
});
test("HR cannot move someone's sign-in email; the CEO and a Super Admin can, and it is recorded", async () => {
  refused(await W.shabana.try("PATCH", `/people/${W.fellow1.id}`, { email: "mine@skilido.com" }));
  await W.shabana.patch(`/people/${W.fellow1.id}`, { title: "Sales fellow" });
  await W.clerk.patch(`/people/${W.fellow1.id}`, { email: "farah2@skilido.com" });
  const a = (await w.db.one("select detail from audit where action='changed a sign-in email' and record_id=$1", [W.fellow1.id]))!; assert.deepEqual(a.detail, { was: "fellow1@skilido.com", now: "farah2@skilido.com" });
  assert.ok(await w.db.one("select 1 from notification where person_id=$1 and text like 'Sign-in email changed%'", [W.dileep.id]), "the CEO is told");
});
