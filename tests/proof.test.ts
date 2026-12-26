// A sales visit counts only with proof: a new school is added with the visit, and proof added later makes it count.
import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { pdf, world, type World } from "./help.ts"; import { setClock } from "../server/util.ts";
let w: World, W: World["who"]; before(async () => { w = await world("2026-09-15"); W = w.who; }); after(async () => { setClock(null); await w.db.close(); });
const NEW = { new_school: true, school_name: "Proof School", city: "Kurnool", students: 420, person_name: "A Person", person_role: "Principal", type: "Visit", outcome: "Met and showed the kit", next_step: "Call the principal", follow_up_on: "2026-12-31", follow_up_time: "11:00" };
const week = async () => (await W.fellow1.get("/sales/desk")).week.reduce((a: number, x: any) => a + x.n, 0);

test("A new school is added with the person met and a deal, and is not counted without proof", async () => {
  const r = await W.fellow1.post("/sales/log", NEW); assert.equal(r.counted, false);
  const d = await W.fellow1.get("/sales/desk"); assert.equal(await week(), 0); assert.equal(d.unproven.length, 1); assert.equal(d.open.n, 1);
  assert.equal((await W.fellow1.try("POST", "/sales/log", { ...NEW, school_name: "proof school" })).status, 400);
  assert.equal((await W.fellow1.try("POST", "/sales/log", { ...NEW, school_name: "Other", students: 0 })).status, 400);
  assert.equal((await W.fellow2.try("POST", `/sales/visit/${r.id}/proof`, { files: [await pdf(w, W.fellow2)] })).status, 403);
  assert.equal((await W.fellow1.try("POST", `/sales/visit/${r.id}/proof`, { files: [] })).status, 400);
  assert.equal((await W.fellow1.post(`/sales/visit/${r.id}/proof`, { files: [await pdf(w, W.fellow1, "photo.pdf")] })).counted, true);
  assert.equal(await week(), 1);
  const shown = await W.dileep.get(`/r/visit/${r.id}`); assert.equal(shown.proof.length, 1);
  assert.equal((await w.app.request(`/api/files/${shown.proof[0].id}`, { headers: { cookie: W.dileep.cookie } })).status, 200);
});
test("Proof sent with the visit counts at once", async () => {
  const before = await week(), r = await W.fellow1.post("/sales/log", { ...NEW, school_name: "Second School", files: [await pdf(w, W.fellow1)] });
  assert.equal(r.counted, true); assert.equal(await week(), before + 1);
});
