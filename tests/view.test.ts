// The CEO and Super Admins may look at another person's HQ. Looking must never change anything or open what is private.
import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { call, pdf, world, type World } from "./help.ts";
let w: World, W: World["who"]; before(async () => { w = await world(); W = w.who; await w.db.q("update person set super_admin=true where id=$1", [W.opsstaff.id]); }); after(async () => { await w.db.close(); });
/** The same browser, after choosing whose screens to look at. */
const look = async (who: string, at: string) => { const r = await call(w.app, "POST", "/view", { id: at }, { cookie: W[who].cookie }), set = r.res.headers.get("set-cookie") || ""; return { status: r.status, cookie: `${W[who].cookie}; ${set.split(";")[0]}` }; };
const as = (cookie: string, method: string, path: string, body?: any) => call(w.app, method, path, body, { cookie });

test("The CEO sees a member's HQ as they do, and can change nothing there", async () => {
  const v = await look("dileep", W.fellow1.id); assert.equal(v.status, 200);
  const boot = (await as(v.cookie, "GET", "/boot")).body; assert.equal(boot.me.id, W.fellow1.id); assert.equal(boot.canView, false); assert.ok(boot.viewing);
  assert.equal((await as(v.cookie, "GET", "/me")).status, 200);
  const before = (await w.db.one("select (select count(*) from task)::int t, (select count(*) from audit)::int a"))!;
  for (const [m, p, b] of [["POST", "/r/task", { title: "Written in someone's name" }], ["POST", "/me/details", { phone: "1" }], ["POST", "/notes/read", {}]] as const) assert.equal((await as(v.cookie, m, p, b)).status, 403, p);
  assert.deepEqual((await w.db.one("select (select count(*) from task)::int t, (select count(*) from audit)::int a")), before);
  for (const p of ["/chat", "/growth/concerns"]) assert.equal((await as(v.cookie, "GET", p)).status, 403, p);
  assert.equal((await as(v.cookie, "GET", "/live-who")).body.id, W.dileep.id, "live messages stay the signed-in person's own");
  assert.equal((await as(v.cookie, "POST", "/view/stop", {})).status, 200);
});
test("A Super Admin can act on anyone's screens, the CEO's too, and the record names the Super Admin", async () => {
  for (const who of [W.fellow1, W.dileep]) {
    const v = await look("opsstaff", who.id); assert.equal((await as(v.cookie, "GET", "/boot")).body.viewing.act, true);
    const r = await as(v.cookie, "POST", "/r/task", { title: `Made for ${who.id}` }); assert.equal(r.status, 200, JSON.stringify(r.body));
    const a = (await w.db.one("select actor_id, detail from audit order by id desc limit 1"))!; assert.equal(a.actor_id, W.opsstaff.id); assert.ok(a.detail.as);
    for (const [p, b] of [["/me/bio/start", {}], ["/me/bank", {}], ["/push", {}], ["/signature/remove", {}], ["/chat", {}]] as const) assert.equal((await as(v.cookie, "POST", p, b)).status, 403, p);
    assert.equal((await as(v.cookie, "GET", "/growth/concerns")).status, 403);
    const list = await as(v.cookie, "GET", "/chat"); assert.equal(list.status, 200); assert.deepEqual(list.body.watch, [], "their own chats only, as they see them");
    assert.equal((await as(v.cookie, "GET", `/chat/${list.body.chats[0].id}`)).status, 200); assert.equal((await as(v.cookie, "GET", "/chat/safety")).status, 403); assert.equal((await as(v.cookie, "POST", `/chat/${list.body.chats[0].id}`, { body: "Hi", tag: crypto.randomUUID() })).status, 403);
  }
});
test("Opening someone's screens is written down under the person who looked", async () => {
  await look("opsstaff", W.shabana.id);
  assert.ok(await w.db.one("select 1 from audit where actor_id=$1 and record_id=$2 and action='looked at their screens'", [W.opsstaff.id, W.shabana.id]));
});
test("Only the CEO and Super Admins can look", async () => {
  assert.equal((await look("fellow1", W.fellow2.id)).status, 403);
  assert.equal((await look("opsstaff", W.dileep.id)).status, 200, "a Super Admin has the CEO's portal");
  assert.equal((await as(`${W.fellow1.cookie}; hqv=${W.shabana.id}`, "GET", "/boot")).body.me.id, W.fellow1.id, "a copied cookie does nothing");
  
});

test("A document opened while looking at someone's screens is written under the person who looked", async () => {
  const w = await world("2026-09-15"), { dileep, hrstaff, fellow1 } = w.who;
  const head = await dileep.post("/people", { username: "hrhead", name: "Hina HR", depts: ["HR"] }); await dileep.post("/heads/HR", { person_id: head.id });
  const paper = await w.id("insert into paper(key,title,person_id,owner_id,created_by,type,stage) values('P-9','Offer letter',$1,$1,$1,'Other','to_verify') returning id", [fellow1.id]);
  const file = await pdf(w, fellow1); await w.db.q("update file set kind='paper', ref_id=$2 where id=$1", [file, paper]);
  const on = await call(w.app, "POST", "/view", { id: head.id }, { cookie: dileep.cookie }), cookie = `${dileep.cookie}; ${on.res.headers.get("set-cookie")!.split(";")[0]}`;
  await call(w.app, "GET", `/files/${file}`, undefined, { cookie });
  assert.deepEqual(await w.db.q("select actor_id from audit where action='opened a document'"), [{ actor_id: dileep.id }]);
  await w.db.close();
});
