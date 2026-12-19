import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { call, refused, world, type World } from "./help.ts"; import { makeInvite, sha, startSession } from "../server/people.ts"; import { setClock } from "../server/util.ts";
let w: World; const PASS = "correct horse battery";
before(async () => { w = await world(); }); after(async () => { setClock(null); await w.db.close(); });
const cookieOf = (r: Response) => r.headers.get("set-cookie")!.split(";")[0], me = (cookie: string) => call(w.app, "GET", "/me", undefined, { cookie });

test("An invite sets a password and signs the person in, and cannot be used again", async () => {
  const token = await makeInvite(w.db, w.who.rakesh.id), a = await call(w.app, "POST", "/join", { token, password: PASS }); assert.equal(a.status, 200);
  const c = a.res.headers.get("set-cookie")!; assert.match(c, /HttpOnly/i); assert.match(c, /SameSite=Lax/i); assert.equal((await me(cookieOf(a.res))).body.person.username, "rakesh");
  assert.equal((await call(w.app, "POST", "/join", { token, password: "another password" })).status, 400);
  assert.equal((await call(w.app, "POST", "/login", { username: "Rakesh ", password: PASS })).status, 200);
});
test("Two people opening the same invite at the same moment cannot both use it", async () => {
  const token = await makeInvite(w.db, w.who.fatima.id), r = await Promise.all(["first password", "second password"].map((password) => call(w.app, "POST", "/join", { token, password })));
  assert.deepEqual(r.map((x) => x.status).sort(), [200, 400]);
});
test("An expired invite, an empty token and a missing token are refused", async () => {
  const token = await makeInvite(w.db, w.who.vignesh.id); await w.db.q("update person set invite_until=now()-interval '1 minute' where id=$1", [w.who.vignesh.id]);
  for (const t of [token, "", null, undefined, {}]) assert.equal((await call(w.app, "POST", "/join", { token: t, password: PASS })).status, 400);
});
test("A short password or one containing the sign-in name is refused and does not use up the invite", async () => {
  const token = await makeInvite(w.db, w.who.arrif.id); for (const password of ["short", "arrif-arrif-1", 1234567890123, null]) assert.equal((await call(w.app, "POST", "/join", { token, password })).status, 400);
  assert.equal((await call(w.app, "POST", "/join", { token, password: PASS })).status, 200);
});
test("A new password signs out every earlier session", async () => {
  const old = `hq=${await startSession(w.db, w.who.aameah.id)}`; assert.equal((await me(old)).status, 200);
  await call(w.app, "POST", "/join", { token: await makeInvite(w.db, w.who.aameah.id), password: PASS }); assert.equal((await me(old)).status, 401);
});
test("A session ends after 30 days, or after 14 days without use", async () => {
  for (const set of ["until=now()-interval '1 second'", "seen_at=now()-interval '15 days'"]) { const t = await startSession(w.db, w.who.sreenivas.id), c = `hq=${t}`; assert.equal((await me(c)).status, 200); await w.db.q(`update signin set ${set} where hash=$1`, [sha(t)]); assert.equal((await me(c)).status, 401); }
});
test("Signing out ends the session on the server, not only in the browser", async () => {
  const c = `hq=${await startSession(w.db, w.who.sreenivas.id)}`; assert.equal((await call(w.app, "POST", "/logout", {}, { cookie: c })).status, 200); assert.equal((await me(c)).status, 401);
});
test("A change without the x-hq header is refused, signed in or not", async () => {
  for (const path of ["/login", "/r/task", "/logout"]) { const r = await w.app.request(`/api${path}`, { method: "POST", headers: { cookie: w.who.dileep.cookie, "content-type": "application/json" }, body: "{}" }); assert.equal(r.status, 403, path); }
});
test("Someone who has left cannot sign in, and their open sessions stop working", async () => {
  const { id } = await w.who.dileep.post("/people", { username: "temp", name: "Temp Person", depts: ["SALES"] }), t = await makeInvite(w.db, id), j = await call(w.app, "POST", "/join", { token: t, password: PASS }), c = cookieOf(j.res);
  await w.who.dileep.post(`/people/${id}/leave`); assert.equal((await me(c)).status, 401); assert.equal((await call(w.app, "POST", "/login", { username: "temp", password: PASS })).status, 401); refused(await w.who.dileep.try("POST", `/people/${id}/invite`));
});
test("The sample workspace sign-in does not exist in the real workspace", async () => {
  refused(await call(w.app, "POST", "/as", { id: w.who.dileep.id })); assert.deepEqual((await call(w.app, "GET", "/start")).body.people, []);
});
test("The wrong name and the wrong password give the same answer", async () => {
  const a = await call(w.app, "POST", "/login", { username: "nobody", password: "x" }), b = await call(w.app, "POST", "/login", { username: "shabana", password: "x" }); assert.deepEqual([a.status, a.body], [b.status, b.body]);
});
test("Eight wrong passwords lock the name for a while, even for the right password", async () => {
  await call(w.app, "POST", "/join", { token: await makeInvite(w.db, w.who.ops.id), password: PASS });
  for (let i = 0; i < 8; i++) assert.equal((await call(w.app, "POST", "/login", { username: "ops", password: "wrong" })).status, 401); assert.equal((await call(w.app, "POST", "/login", { username: "ops", password: PASS })).status, 429);
});
test("Sending many guesses at once does not get around the limit", async () => {
  const r = await Promise.all(Array.from({ length: 24 }, (_, i) => call(w.app, "POST", "/login", { username: "stores", password: `guess ${i}` }))), tried = r.filter((x) => x.status === 401).length; assert.ok(tried <= 8, `${tried} guesses were checked; the limit is 8`);
});
