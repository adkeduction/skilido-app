// The CEO and Super Admins may look at another person's HQ. Looking must never change anything or open what is private.
import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { call, world, type World } from "./help.ts";
let w: World, W: World["who"]; before(async () => { w = await world(); W = w.who; await w.db.q("update person set super_admin=true where id=$1", [W.opsstaff.id]); }); after(async () => { await w.db.close(); });
/** The same browser, after choosing whose screens to look at. */
const look = async (who: string, at: string) => { const r = await call(w.app, "POST", "/view", { id: at }, { cookie: W[who].cookie }), set = r.res.headers.get("set-cookie") || ""; return { status: r.status, cookie: `${W[who].cookie}; ${set.split(";")[0]}` }; };
const as = (cookie: string, method: string, path: string, body?: any) => call(w.app, method, path, body, { cookie });

test("A Super Admin sees a member's HQ as they do, and can change nothing there", async () => {
  const v = await look("opsstaff", W.fellow1.id); assert.equal(v.status, 200);
  const boot = (await as(v.cookie, "GET", "/boot")).body; assert.equal(boot.me.id, W.fellow1.id); assert.equal(boot.canView, false); assert.ok(boot.viewing);
  assert.equal((await as(v.cookie, "GET", "/me")).status, 200);
  const before = (await w.db.one("select (select count(*) from task)::int t, (select count(*) from audit)::int a"))!;
  for (const [m, p, b] of [["POST", "/r/task", { title: "Written in someone's name" }], ["POST", "/me/details", { phone: "1" }], ["POST", "/notes/read", {}]] as const) assert.equal((await as(v.cookie, m, p, b)).status, 403, p);
  assert.deepEqual((await w.db.one("select (select count(*) from task)::int t, (select count(*) from audit)::int a")), before);
  for (const p of ["/chat", "/growth/concerns"]) assert.equal((await as(v.cookie, "GET", p)).status, 403, p);
  assert.equal((await as(v.cookie, "GET", "/live-who")).body.id, W.opsstaff.id, "live messages stay the signed-in person's own");
  assert.equal((await as(v.cookie, "POST", "/view/stop", {})).status, 200);
});
test("Opening someone's screens is written down under the person who looked", async () => {
  await look("opsstaff", W.shabana.id);
  assert.ok(await w.db.one("select 1 from audit where actor_id=$1 and record_id=$2 and action='looked at their screens'", [W.opsstaff.id, W.shabana.id]));
});
test("Only the CEO and Super Admins can look, and the CEO's screens stay the CEO's", async () => {
  assert.equal((await look("fellow1", W.fellow2.id)).status, 403);
  assert.equal((await look("opsstaff", W.dileep.id)).status, 403);
  assert.equal((await as(`${W.fellow1.cookie}; hqv=${W.shabana.id}`, "GET", "/boot")).body.me.id, W.fellow1.id, "a copied cookie does nothing");
  assert.equal((await as(`${W.opsstaff.cookie}; hqv=${W.dileep.id}`, "GET", "/boot")).body.me.id, W.opsstaff.id);
});
