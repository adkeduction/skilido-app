// A CEO who also heads Sales and Operations chooses, after signing in, which of those HQs to open.
import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { call, world, type World } from "./help.ts";
let w: World, W: World["who"]; before(async () => { w = await world(); W = w.who; for (const d of ["SALES", "OPS"]) await W.dileep.post(`/heads/${d}`, { person_id: W.dileep.id }); }); after(async () => { await w.db.close(); });
const choose = async (code: string) => { const r = await call(w.app, "POST", "/portal", { code }, { cookie: W.dileep.cookie }); return { status: r.status, cookie: `${W.dileep.cookie}; ${(r.res.headers.get("set-cookie") || "").split(";")[0]}` }; };
const as = (cookie: string, path: string) => call(w.app, "GET", path, undefined, { cookie });

test("The CEO is offered CEO, Operations and Sales, and nobody else is offered anything", async () => {
  const b = await W.dileep.get("/boot"); assert.deepEqual(b.portals.map((p: any) => p.code), ["LEAD", "OPS", "SALES"]); assert.equal(b.portal, null);
  for (const who of ["shabana", "fellow1"]) assert.equal((await W[who].get("/boot")).portals, null, who);
  assert.equal((await W.fellow1.try("POST", "/portal", { code: "SALES" })).status, 403);
});
test("In a department's portal the CEO works as its head, and in the CEO portal as before", async () => {
  const s = await choose("SALES"), b = (await as(s.cookie, "/boot")).body; assert.equal(b.me.ceo, false); assert.deepEqual(b.work.map((d: any) => d.code), ["SALES"]); assert.ok(b.work[0].tabs.some((t: any) => t.id === "desk")); assert.ok(b.me.reports.includes(W.fellow1.id)); assert.ok(!b.me.reports.includes(W.shabana.id));
  assert.equal((await as(s.cookie, "/command")).status, 403); assert.equal((await as(s.cookie, "/fin/overview")).status, 403);
  const c = await choose("LEAD"); assert.equal((await as(c.cookie, "/command")).status, 200); assert.equal((await as(c.cookie, "/boot")).body.portal, "LEAD");
  assert.equal((await choose("FIN")).status, 403);
});
