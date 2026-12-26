// The CEO's signature: only the CEO reaches it, it is drawn only by the CEO approving the version they read, and it can be removed.
import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { call, world, type World } from "./help.ts"; import { setClock } from "../server/util.ts";
let w: World, W: World["who"]; before(async () => { w = await world("2026-09-15"); W = w.who; await w.db.q("update person set super_admin=true where username='clerk'"); }); after(async () => { setClock(null); await w.db.close(); });
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const send = async (by: any, b: Buffer) => (await w.app.request("/api/signature", { method: "POST", headers: { "x-hq": "1", cookie: by.cookie }, body: new Uint8Array(b) })).status;
const letter = async () => {
  const t = (await W.shabana.get("/letters/templates")).rows.find((x: any) => x.type === "appointment"); if (t.state === "draft") await W.dileep.post(`/letters/templates/${t.id}/approve`);
  const { id } = await W.shabana.post("/letters", { type: "appointment", person_id: W.fellow1.id, fields: { designation: "Sales fellow", joining_date: "2026-06-01", salary_month: "Rs. 30,000" } }); return id as string;
};
const stamp = async (id: string) => (await W.dileep.get(`/letters/${id}`)).stamp as string;

test("Only the CEO can add, see or remove the signature; a Super Admin, HR and staff cannot, even by looking through the CEO's screens", async () => {
  await W.dileep.post("/letters/signatory", { name: "Dileep Kumar", title: "CEO" });
  for (const who of ["clerk", "shabana", "fellow1"]) { assert.equal(await send(W[who], PNG), 403, who); assert.deepEqual(await W[who].get("/signature"), { allowed: false }, who); assert.equal((await W[who].try("POST", "/signature/remove")).status, 403, who); }
  assert.equal(await send(W.dileep, Buffer.from("<svg onload=alert(1)>")), 400); assert.equal(await send(W.dileep, Buffer.concat([PNG, Buffer.alloc(600_000)])), 400);
  assert.equal(await send(W.dileep, PNG), 200); assert.match((await W.dileep.get("/signature")).image, /^data:image\/png;base64,/);
  const view = await call(w.app, "POST", "/view", { id: W.dileep.id }, { cookie: W.clerk.cookie }); const v = String(view.res.headers.get("set-cookie") || "").match(/hqv=[^;]+/)?.[0];
  assert.ok(v, "the view cookie was set"); assert.deepEqual((await call(w.app, "GET", "/signature", undefined, { cookie: `${W.clerk.cookie}; ${v}` })).body, { allowed: false });
  assert.ok(!JSON.stringify(await w.db.q("select detail, label from audit where kind='signature'")).includes("iVBOR"), "the picture never reaches the audit trail");
  const stored = (await w.db.one("select image from signature where removed_at is null"))!.image; assert.ok(!Buffer.from(stored).includes(PNG.subarray(0, 8)), "stored sealed");
});

test("Approval needs the CEO and the version they read; it signs, issues and files the letter once", async () => {
  const id = await letter(); await W.shabana.post(`/letters/${id}/send`); const seen = await stamp(id);
  for (const who of ["clerk", "shabana", "fellow1"]) assert.equal((await W[who].try("POST", `/letters/${id}/approve`, { stamp: seen })).status, 403, who);
  await W.shabana.post(`/letters/${id}/back`); const d = await W.shabana.get(`/letters/${id}`); await W.shabana.patch(`/letters/${id}`, { fields: { ...d.fields, salary_month: "Rs. 90,000" } }); await W.shabana.post(`/letters/${id}/send`);
  const old = await W.dileep.try("POST", `/letters/${id}/approve`, { stamp: seen }); assert.equal(old.status, 400); assert.match(old.body.error, /changed since you opened it/);
  assert.equal((await W.dileep.try("POST", `/letters/${id}/approve`, {})).status, 400, "no version, no approval");
  const fresh = await stamp(id), both = await Promise.all([1, 2].map(() => W.dileep.try("POST", `/letters/${id}/approve`, { stamp: fresh })));
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 400], "a double click approves once");
  const l = (await w.db.one("select state, ref, signature_id, approved_stamp, paper_id from letter where id=$1", [id]))!; assert.equal(l.state, "issued"); assert.ok(l.ref && l.signature_id && l.paper_id); assert.equal(l.approved_stamp, fresh);
  assert.equal(Number((await w.db.one("select count(*) n from paper where person_id=$1", [W.fellow1.id]))!.n), 1);
  assert.equal((await w.app.request(`/api/letters/${id}/pdf`, { headers: { cookie: W.fellow1.cookie } })).status, 200);
});

test("Reject needs a reason and ends the letter; with no signature kept, approval waits for HR to issue as before", async () => {
  const id = await letter(); await W.shabana.post(`/letters/${id}/send`);
  assert.equal((await W.clerk.try("POST", `/letters/${id}/reject`, { why: "No" })).status, 403);
  assert.equal((await W.dileep.try("POST", `/letters/${id}/reject`, {})).status, 400);
  assert.equal((await W.dileep.post(`/letters/${id}/reject`, { why: "Salary is wrong" })).state, "rejected");
  assert.equal((await W.dileep.try("POST", `/letters/${id}/approve`, { stamp: await stamp(id) })).status, 400);
  await W.dileep.post("/signature/remove"); assert.equal((await W.dileep.get("/signature")).image, null);
  assert.equal((await w.db.one("select count(*)::int n from signature where image is not null"))!.n, 0, "the picture is wiped");
  const two = await letter(); await W.shabana.post(`/letters/${two}/send`); assert.equal((await W.dileep.post(`/letters/${two}/approve`, { stamp: await stamp(two) })).state, "approved");
});

test("A letter waiting for the CEO shows in the CEO's decisions, and in nobody else's", async () => {
  const id = await letter(); await W.shabana.post(`/letters/${id}/send`); const mine = async (p: string) => (await W[p].get("/requests")).waiting.filter((x: any) => x.from === "letter").map((x: any) => x.id);
  assert.ok((await mine("dileep")).includes(id)); for (const p of ["clerk", "shabana", "fellow1"]) assert.deepEqual(await mine(p), [], p);
});
