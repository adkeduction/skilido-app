// Teaching material: files are added as numbered versions, and only people who may open the piece may open them.
import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { world, type Person, type World } from "./help.ts"; import { setClock } from "../server/util.ts";
let w: World, W: World["who"]; before(async () => { w = await world("2026-09-15"); W = w.who; }); after(async () => { setClock(null); await w.db.close(); });
const put = async (by: Person, name: string, bytes: Buffer, q = "&for=content") => { const r = await w.app.request(`/api/files?name=${name}${q}`, { method: "POST", headers: { "x-hq": "1", cookie: by.cookie }, body: new Uint8Array(bytes) }); return { status: r.status, body: await r.json() as any }; };
const status = async (by: Person, id: string) => (await w.app.request(`/api/files/${id}`, { headers: { cookie: by.cookie } })).status;
const PDF = Buffer.from("%PDF-1.4 lesson"), ZIP = Buffer.concat([Buffer.from("504b0304", "hex"), Buffer.from("module")]), MP4 = Buffer.concat([Buffer.alloc(4), Buffer.from("ftypisom")]);

test("Modules, video and large files are taken for content, and nowhere else", async () => {
  for (const [name, b] of [["a.pdf", PDF], ["m.zip", ZIP], ["v.mp4", MP4]] as const) assert.equal((await put(W.aameah, name, b)).status, 200, name);
  assert.equal((await put(W.aameah, "m.zip", ZIP, "")).status, 400); assert.equal((await put(W.aameah, "x.html", Buffer.from("<script>1</script>"))).status, 400);
  const big = Buffer.concat([PDF, Buffer.alloc(11_000_000)]); assert.equal((await put(W.aameah, "big.pdf", big)).status, 200); assert.equal((await put(W.aameah, "big.pdf", big, "")).status, 413);
});
test("Each upload is a new version, the CEO and head see them, and new files after approval go round again", async () => {
  const id = (await W.aameah.post("/r/content", { title: "Robotics module", type: "Module", reviewer_id: W.fatima.id })).id;
  const add = async (by: Person, name: string, note = "") => { const f = (await put(by, name, PDF)).body.id; await by.post(`/content/${id}/version`, { files: [f], note }); return f as string; };
  const one = await add(W.aameah, "v1.pdf", "First draft");
  for (const to of ["drafting", "review"]) await W.aameah.post(`/r/content/${id}/move`, { to }); await W.fatima.post(`/r/content/${id}/move`, { to: "approved" });
  const two = await add(W.aameah, "v2.pdf", "Fixed page 3"), d = await W.dileep.get(`/r/content/${id}`);
  assert.deepEqual(d.versions.map((v: any) => [v.ver, v.note, v.files[0].name]), [[2, "Fixed page 3", "v2.pdf"], [1, "First draft", "v1.pdf"]]); assert.equal(d.row.stage, "drafting");
  for (const by of [W.aameah, W.fatima, W.dileep]) { assert.equal(await status(by, one), 200); assert.equal(await status(by, two), 200); }
  assert.equal(await status(W.fellow1, one), 404); assert.equal((await W.fellow1.try("POST", `/content/${id}/version`, { files: [one] })).status >= 400, true);
});
test("A Learning & Development member has the head's tabs, with their own figures", async () => {
  const tabs = async (by: Person) => (await by.get("/boot")).work.find((x: any) => x.code === "LND").tabs.map((t: any) => t.id);
  assert.deepEqual(await tabs(W.aameah), await tabs(W.fatima));
  const mine = await W.aameah.get("/dept/LND"); assert.equal(mine.own, W.aameah.id); assert.deepEqual(mine.people.map((p: any) => p.id), [W.aameah.id]); assert.equal((await W.fatima.get("/dept/LND")).own, undefined);
  assert.equal((await W.fellow1.try("GET", "/dept/LND")).status, 403); await W.aameah.get(`/measure/content_done?person=${W.aameah.id}`);
});
