// HQ's door into the Workspace (mounted in server/api.ts): what it signs, what it passes on, what it refuses. The sales function is stood in for
// here; set HQ_WS_TEST_URL (and HQ_WS_TEST_KEY if not the mock's) to also run the round trip against the local mock.
import { after, before, beforeEach, test } from "node:test"; import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { makeApi } from "../server/api.ts";
import { signHq } from "../server/workspace.ts";
import { call, world, type World } from "./help.ts";

const BASE = "https://sales.test/functions/v1/sales", SECRET = "test-service-role-key", realFetch = globalThis.fetch;
type Seen = { url: string; method: string; body?: string; headers: Record<string, string>; who: any };
let w: World, W: World["who"], app: World["app"], demo: World["app"], seen: Seen[] = [], answer: (s: Seen) => Response;
const json = (b: any, status = 200) => Response.json(b, { status });
const fake = async (url: any, init: any = {}) => {
  const headers = init.headers as Record<string, string>, [text, sig] = headers["x-sw-hq"].split("."), who = JSON.parse(Buffer.from(text, "base64url").toString());
  assert.equal(sig, createHmac("sha256", createHash("sha256").update("sk-hq-door-v1:" + SECRET).digest()).update(text).digest("hex"), "signed with the shared key");
  assert.equal(who.m, init.method); assert.equal(who.p, String(url).slice(BASE.length)); assert.equal(who.b, createHash("sha256").update(init.body ?? "").digest("hex")); assert.ok(who.exp > Date.now() - 5000 && who.exp <= Date.now() + 60_000);
  const s = { url: String(url), method: init.method, body: init.body, headers, who }; seen.push(s); return answer(s);
};
const env = (url?: string, key?: string) => { if (url) { process.env.HQ_WS_URL = url; process.env.HQ_WS_KEY = key; } else { delete process.env.HQ_WS_URL; delete process.env.HQ_WS_KEY; delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_ROLE_KEY; } };
const as = (who: string, method: string, path: string, body?: any, at = app, more: Record<string, string> = {}) => call(at, method, path, body, { cookie: W[who].cookie, host: "localhost", ...more });
before(async () => {
  w = await world(); W = w.who; await w.db.q("update person set email=username||'@skilido.com'"); await w.db.q("update person set email=null where id=$1", [W.loader.id]); await w.db.q("update person set email='lalit@example.com' where id=$1", [W.hrstaff.id]);
  app = makeApi(w.db, { demo: false }); demo = makeApi(w.db, { demo: true });
});
after(async () => { globalThis.fetch = realFetch; env(); await w.db.close(); });
beforeEach(() => { seen = []; answer = () => json({ ok: true }); globalThis.fetch = fake as typeof fetch; env(BASE, SECRET); });

test("the signed header is byte for byte what the sales function expects", () => {
  const example = "eyJ2IjoxLCJpZCI6ImVtcC0wMDQyIiwiZW1haWwiOiJmYXJhaEBza2lsaWRvLmNvbSIsIm5hbWUiOiJGYXJhaCBGaW5hbmNlIiwiZGVwdHMiOlsiRklOIl0sImFkbWluIjpmYWxzZSwibSI6IkdFVCIsInAiOiIvZm9sZGVyP2lkPTAwMDAwMDAwLTAwMDAtNDAwMC04MDAwLTAwMDAwMDAwMDAwMSIsImIiOiJlM2IwYzQ0Mjk4ZmMxYzE0OWFmYmY0Yzg5OTZmYjkyNDI3YWU0MWU0NjQ5YjkzNGNhNDk1OTkxYjc4NTJiODU1IiwiZXhwIjoxODAwMDAwMDMwMDAwfQ.05d5683e944008db42af2e2f7ec82e6ae893f3e0f059f427e336dd5bf15aa190";
  assert.equal(signHq(SECRET, { id: "emp-0042", email: "farah@skilido.com", name: "Farah Finance", depts: ["FIN"], admin: false }, "GET", "/folder?id=00000000-0000-4000-8000-000000000001", "", 1800000030000), example);
});

test("who is asking comes from HQ's own record, never from the browser", async () => {
  answer = (s) => json(s.url.endsWith("/hq/ping") ? { ok: true } : { items: [] });
  assert.equal((await as("clerk", "GET", "/ws/folder?id=abc", undefined, app, { "x-sw-hq": "forged" })).status, 200);
  assert.equal(seen[0].url, `${BASE}/folder?id=abc`); assert.deepEqual([seen[0].who.id, seen[0].who.email, seen[0].who.depts, seen[0].who.admin], [W.clerk.id, "clerk@skilido.com", ["FIN"], false]);
  await as("dileep", "POST", "/ws/admin/folder", { name: "Price lists", dept: "COMMON" }); assert.equal(seen[1].who.admin, true); assert.equal(seen[1].body, JSON.stringify({ name: "Price lists", dept: "COMMON" }));
  const state = (await as("fellow1", "GET", "/ws/state")).body; assert.equal(seen[2].url, `${BASE}/hq/ping`); assert.deepEqual(state, { on: true, reason: "", admin: false, depts: ["SALES"], email: "fellow1@skilido.com" });
});

test("only the listed paths pass, and admin paths only for HQ administrators", async () => {
  for (const [m, p] of [["GET", "/ws/admin/users"], ["POST", "/ws/auth/login"], ["GET", "/ws/colleagues"], ["POST", "/ws/folder"], ["GET", "/ws/admin/settings"], ["POST", "/ws/setup/first-admin"], ["GET", "/ws/files/key"], ["GET", "/ws/hq/ping"]]) assert.equal((await as("dileep", m, p, m === "POST" ? {} : undefined)).status, 404, p);
  for (const [m, p] of [["GET", "/ws/admin/tree"], ["POST", "/ws/admin/perm"], ["POST", "/ws/admin/purge"], ["GET", "/ws/admin/events"]]) for (const who of ["fellow1", "ops", "mkt"]) assert.equal((await as(who, m, p, m === "POST" ? {} : undefined)).status, 403, `${who} ${p}`);
  assert.equal(seen.length, 0);
  assert.equal((await call(app, "GET", "/ws/folder")).status, 401);
});

test("only head office adds files, and viewing someone's screens shows no file controls", async () => {
  for (const p of ["/ws/upload/start", "/ws/upload/finish", "/ws/describe"]) for (const who of ["fellow1", "ops", "mkt"]) assert.equal((await as(who, "POST", p, { id: "x" })).status, 403, `${who} ${p}`);
  assert.equal(seen.length, 0);
  assert.equal((await as("dileep", "POST", "/ws/upload/start", { name: "a.pdf" })).status, 200);
  const v = await call(app, "POST", "/view", { id: W.fellow1.id }, { cookie: W.dileep.cookie }), cookie = `${W.dileep.cookie}; ${(v.res.headers.get("set-cookie") || "").split(";")[0]}`;
  assert.equal((await call(app, "GET", "/ws/state", undefined, { cookie })).body.admin, false);
});

test("the sample workspace and a missing Skilido email never reach the workspace", async () => {
  assert.equal((await as("fellow1", "GET", "/ws/folder", undefined, demo)).status, 403); assert.equal((await as("fellow1", "GET", "/ws/state", undefined, demo)).body.on, false);
  await w.db.q("insert into setting(key,value) values('sample_only','true')");
  assert.equal((await as("fellow1", "GET", "/ws/pdf?id=x&part=0")).status, 403);
  await w.db.q("delete from setting where key='sample_only'");
  const v = await call(app, "POST", "/view", { id: W.fellow1.id }, { cookie: W.dileep.cookie }), cookie = `${W.dileep.cookie}; ${(v.res.headers.get("set-cookie") || "").split(";")[0]}`;
  // an admin viewing as someone reaches the files as themself, never with the other person's name or access
  const st = (await call(app, "GET", "/ws/state", undefined, { cookie })).body;
  assert.ok(st.email !== `${"fellow1"}@skilido.com`); assert.equal(st.viewing, (await w.db.one("select name from person where id=$1", [W.fellow1.id]))!.name); seen.length = 0;
  assert.equal((await call(app, "POST", "/ws/download", { id: "x" }, { cookie })).status, 403);
  for (const who of ["loader", "hrstaff"]) { assert.match((await as(who, "GET", "/ws/folder")).body.error, /Skilido email/); assert.match((await as(who, "GET", "/ws/state")).body.reason, /Skilido email/); }
  assert.equal(seen.length, 0);
});

test("not connected, unreachable and refused are told apart, and no one is signed out of HQ", async () => {
  env(); const off = (await as("fellow1", "GET", "/ws/state")).body; assert.equal(off.on, false); assert.match(off.reason, /once the workspace is connected/); assert.equal(seen.length, 0);
  env(BASE, SECRET);
  answer = () => json({ error: "signed_out" }, 401); assert.match((await as("fellow1", "GET", "/ws/state")).body.reason, /once the workspace is connected/);
  assert.equal((await as("fellow1", "GET", "/ws/folder")).status, 502, "not 401");
  answer = () => { throw new TypeError("offline"); }; assert.match((await as("fellow1", "GET", "/ws/state")).body.reason, /can't be reached/);
  assert.deepEqual([(await as("fellow1", "GET", "/ws/folder")).status, (await as("fellow1", "GET", "/ws/folder")).body.error], [502, "Files can't be reached right now."]);
  answer = () => json({ error: "forbidden", message: "Downloading isn't allowed for this file." }, 403);
  assert.deepEqual((await as("fellow1", "POST", "/ws/download", { id: "x" })).body, { error: "Downloading isn't allowed for this file.", code: "forbidden" });
});

test("file bytes pass straight through, uncached, with the page headers", async () => {
  answer = () => new Response("%PDF-bytes", { headers: { "content-type": "application/octet-stream", "x-sw-pages": "12", "x-sw-parts": "2", "x-sw-watermark": "1", "cache-control": "public, max-age=999", "set-cookie": "a=b" } });
  for (const p of ["/ws/pdf?id=a&part=1&dl=1", "/ws/media?id=a", "/ws/cover?id=a"]) {
    const r = await as("fellow1", "GET", p); assert.equal(r.status, 200); assert.equal(r.body, "%PDF-bytes"); const h = r.res.headers;
    assert.deepEqual([h.get("cache-control"), h.get("x-sw-pages"), h.get("x-sw-parts"), h.get("x-sw-watermark"), h.get("set-cookie")], ["no-store", "12", "2", "1", null], p);
  }
});

test("the old link records stay, for the same people", async () => {
  const link = await W.mkt.post("/r/resource", { title: "Brochure", type: "Brochure", link: "https://example.com/b" });
  for (const who of ["fellow1", "mkt", "dileep"]) { assert.ok((await W[who].get("/boot")).kinds.resource, who); assert.ok((await W[who].get("/r/resource")).rows.some((r: any) => r.id === link.id), who); }
  for (const who of ["clerk", "opsstaff"]) assert.equal((await W[who].get("/boot")).kinds.resource, undefined, who);
});

const LIVE = process.env.HQ_WS_TEST_URL;
test("round trip with the local mock: what is changed in one door shows in the other", { skip: LIVE ? false : "set HQ_WS_TEST_URL to run" }, async () => {
  globalThis.fetch = realFetch; env(LIVE, process.env.HQ_WS_TEST_KEY || "local-sales-hq-door-test-key");
  const sales = async (method: string, path: string, body?: any, token = "") => { const r = await realFetch(LIVE + path, { method, headers: { "content-type": "application/json", ...(token ? { "x-sw-token": token } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => null) as any }; };
  const admin = (await sales("POST", "/auth/login", { email: "admin@skilido.com", password: "Admin@Skilido2026" })).body.token as string;
  const hq = async (who: string, method: string, path: string, body?: any) => { const r = await as(who, method, "/ws" + path, body); return { status: r.status, body: r.body }; };
  assert.equal((await hq("dileep", "GET", "/state")).body.on, true);
  const tag = Date.now().toString(36), ROOT = "00000000-0000-4000-8000-000000000001";
  const names = async (who: string, id: string) => ((await hq(who, "GET", `/folder?id=${id}`)).body.items || []).map((x: any) => x.name);
  const there = async (id: string) => ((await sales("GET", `/folder?id=${id}`, undefined, admin)).body.items || []).map((x: any) => x.name);
  const made = await hq("dileep", "POST", "/admin/folder", { parentId: ROOT, name: `HQ ${tag}`, dept: "FIN" }); assert.equal(made.status, 200, JSON.stringify(made.body)); const folder = made.body.id;
  assert.ok((await there(ROOT)).includes(`HQ ${tag}`)); assert.ok((await names("clerk", ROOT)).includes(`HQ ${tag}`)); assert.ok(!(await names("fellow1", ROOT)).includes(`HQ ${tag}`), "Sales does not see Finance");
  // add a file through HQ
  const bytes = Buffer.from("name,price\nA,1\n"), up = await hq("dileep", "POST", "/upload/start", { parentId: folder, name: "prices.csv", ext: "csv", size: bytes.length, publish: true }); assert.equal(up.status, 200, JSON.stringify(up.body));
  const send = async (s: any) => { for (const u of s.uploads) { assert.match(u.url, /^http/, "upload links are whole addresses"); assert.equal((await realFetch(u.url, { method: u.method, headers: u.headers, body: bytes })).status, 200); } return hq("dileep", "POST", "/upload/finish", { id: s.id, version: s.version, publish: true }); };
  assert.equal((await send(up.body)).status, 200); assert.ok((await there(folder)).includes("prices.csv"));
  // replace
  const again = await hq("dileep", "POST", "/upload/start", { replaceId: up.body.id, name: "prices.csv", ext: "csv", size: bytes.length }); assert.equal((await send(again.body)).status, 200);
  assert.equal((await sales("GET", `/node?id=${up.body.id}`, undefined, admin)).body.node.version, 2);
  // edit here, see it there; edit there, see it here
  await hq("dileep", "POST", "/admin/rename", { id: up.body.id, name: "Fees.csv" }); assert.ok((await there(folder)).includes("Fees.csv"));
  await sales("POST", "/admin/rename", { id: up.body.id, name: "Fees 2027.csv" }, admin); assert.ok((await names("clerk", folder)).includes("Fees 2027.csv"));
  // permission
  await sales("POST", "/admin/perm", { ids: [up.body.id], preset: "restricted", perm: {} }, admin);
  assert.equal((await hq("clerk", "POST", "/download", { id: up.body.id })).status, 403);
  await hq("dileep", "POST", "/admin/perm", { ids: [up.body.id], inherit: true }); const dl = await hq("clerk", "POST", "/download", { id: up.body.id }); assert.equal(dl.status, 200); assert.equal((await realFetch(dl.body.url)).status, 200);
  // delete and restore
  await sales("POST", "/admin/delete", { ids: [up.body.id] }, admin); assert.ok(!(await names("clerk", folder)).includes("Fees 2027.csv"));
  await hq("dileep", "POST", "/admin/restore", { ids: [up.body.id] }); assert.ok((await there(folder)).includes("Fees 2027.csv"));
  await hq("dileep", "POST", "/admin/delete", { ids: [folder] }); assert.ok(!(await there(ROOT)).includes(`HQ ${tag}`)); await hq("dileep", "POST", "/admin/purge", { ids: [folder] });
});
