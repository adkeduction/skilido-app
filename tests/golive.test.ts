// The switch from the sample workspace to the real one, rehearsed: the written file runs, the sample area survives under another name,
// the CEO gets in with the link, nobody gets in without a password, and going back restores what was there.
import test from "node:test"; import assert from "node:assert/strict";
import { execFileSync } from "node:child_process"; import { mkdtempSync, readFileSync } from "node:fs"; import { tmpdir } from "node:os"; import path from "node:path"; import { randomBytes } from "node:crypto";
import { openDb } from "../server/db.ts"; import { hosted } from "../server/hosted.ts";

test("go live: a real, empty workspace beside the kept sample one", async () => {
  process.env.HQ_FILE_KEY = randomBytes(32).toString("hex");
  const out = mkdtempSync(path.join(tmpdir(), "hq-golive-"));
  execFileSync("node", [path.join(import.meta.dirname, "../hosting/go-live-sql.mts"), out], { env: process.env, stdio: "pipe" });
  const db = await openDb();
  await db.exec("create schema extensions; create schema hq; create table hq.kept(n int); insert into hq.kept values (7)");
  await db.exec(readFileSync(path.join(out, "go-live.sql"), "utf8"));
  await db.exec("set search_path = hq, extensions");
  assert.equal((await db.one("select n from hq_sample.kept"))!.n, 7);

  const hq = await hosted({ db, later: () => {} });
  const call = (p: string, body?: any, cookie = "") => hq(new Request("https://hq.skilido.com/api" + p, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", "x-hq": "1", ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined }));
  assert.deepEqual(await (await call("/start")).json(), { demo: false, people: [] });
  assert.equal((await call("/as", { id: (await db.one("select id from person limit 1"))!.id })).status, 404);
  assert.equal((await call("/boot")).status, 401);
  assert.equal((await call("/login", { username: "dileep", password: "anything at all" })).status, 401);

  const token = readFileSync(path.join(out, "ceo-link.txt"), "utf8").trim().split("#")[1];
  const joined = await call("/join", { token, password: "a-long-test-passphrase" });
  assert.equal(joined.status, 200);
  const cookie = joined.headers.get("set-cookie")!.split(";")[0];
  const boot: any = await (await call("/boot", undefined, cookie)).json();
  assert.equal(boot.demo, false); assert.equal(boot.me.name, "Dileep Kumar"); assert.equal(boot.me.ceo, true);
  for (const p of ["/me", "/punch", "/hr/home", "/settings", "/today", "/chat"]) assert.equal((await call(p, undefined, cookie)).status, 200, p);
  const set: any = await (await call("/settings", undefined, cookie)).json();
  assert.match(set.company.address, /Tirupati/); assert.equal(set.company.state, "Andhra Pradesh");
  const names = (await db.q("select name from person order by name")).map((r) => r.name);
  assert.deepEqual(names, ["Aameah", "Arrif", "Dileep Kumar", "Fatima", "Rakesh", "Shabana", "Sreenivas Reddy", "Vignesh"]);
  assert.equal(Number((await db.one("select count(*)::int n from invoice"))!.n), 0);

  await db.exec("set search_path = public"); await db.exec(readFileSync(path.join(out, "go-back.sql"), "utf8"));
  assert.equal((await db.one("select n from hq.kept"))!.n, 7);
  await db.close();
});
