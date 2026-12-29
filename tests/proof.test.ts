// A sales visit counts only with proof: a new school is added with the visit, and proof added later makes it count.
import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { pdf, world, type World } from "./help.ts"; import { setClock } from "../server/util.ts"; import { runJobs } from "../server/jobs.ts";
let w: World, W: World["who"]; before(async () => { w = await world("2026-09-15"); W = w.who; }); after(async () => { setClock(null); await w.db.close(); });
const NEW = { new_school: true, school_name: "Proof School", city: "Kurnool", students: 420, person_name: "A Person", person_role: "Principal", phone: "98480 00001", board: "CBSE", fee_range: "₹40,000–₹60,000", type: "Visit", outcome: "Met and showed the kit", next_step: "Call the principal", follow_up_on: "2026-12-31", follow_up_time: "11:00" };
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
test("Board, fee, designation and mobile are required, and a school's own details are not changed from a visit", async () => {
  const no = async (b: object, field: string) => { const r = await W.fellow1.try("POST", "/sales/log", b); assert.equal(r.status, 400, JSON.stringify(r.body)); assert.equal(r.body.field, field); };
  const fresh = { ...NEW, school_name: "Third School" };
  await no({ ...fresh, board: "" }, "board"); await no({ ...fresh, fee_range: "Not yet known" }, "fee_range"); await no({ ...fresh, person_role: "" }, "person_role"); await no({ ...fresh, phone: "" }, "phone"); await no({ ...fresh, phone: "12345" }, "phone");
  const s = (await w.db.one("select id, students from school where name='Proof School'"))!, again = { ...NEW, new_school: false, school_id: s.id, person_name: "Second Person" };
  await no({ ...again, person_name: "" }, "person_name"); await no({ ...again, phone: "" }, "phone");
  await W.fellow1.post("/sales/log", { ...again, students: 9999 });
  assert.equal((await w.db.one("select students from school where id=$1", [s.id]))!.students, s.students);
  // a saved contact with no mobile gets it filled in, and never overwritten after that
  const c = (await w.db.one("select id from contact where school_id=$1 and name='Second Person'", [s.id]))!; await w.db.q("update contact set phone=null where id=$1", [c.id]);
  await no({ ...again, person_name: null, contact_id: c.id, person_role: null, phone: null }, "phone");
  await W.fellow1.post("/sales/log", { ...again, person_name: null, contact_id: c.id, phone: "98480 11111" });
  await W.fellow1.post("/sales/log", { ...again, person_name: null, contact_id: c.id, phone: "98480 22222" });
  assert.equal((await w.db.one("select phone from contact where id=$1", [c.id]))!.phone, "98480 11111");
  await w.db.q("update school set board=null where id=$1", [s.id]); await no(again, "school_id");
});
test("A next visit for a school with no open sale is still reminded at its time", async () => {
  const s = (await W.fellow1.post("/r/school", { name: "Lone School", city: "Kurnool", board: "CBSE", students: 100, fee_range: "Below ₹40,000" })).id;
  await W.fellow1.post("/sales/log", { school_id: s, type: "Visit", outcome: "Said hello", person_name: "B Person", person_role: "Principal", phone: "98480 33333", next_step: "Visit the school", follow_up_on: "2026-09-16", follow_up_time: "11:00" });
  assert.equal((await w.db.q("select 1 from deal where school_id=$1", [s])).length, 0);
  setClock(() => Date.parse("2026-09-16T10:50:00+05:30")); await runJobs(w.db);
  assert.equal((await w.db.q("select 1 from notification where person_id=$1 and text='Visit the school: Lone School'", [W.fellow1.id])).length, 1);
});
