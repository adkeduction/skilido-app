/* Load test against a SEPARATE staging process started with LOADTEST=1 (synthetic users 91xxxxxxxx).
 *   LOADTEST=1 PORT=4399 node staging/server.mjs &   then   node staging/tests/load.mjs 500 [baseUrl]
 * Each virtual user: sign in with a code, register a direct family, set a PIN, then 10 rounds of
 * me + passport (+ a refused school read and a platform hand-off on some rounds) with 200-800 ms think time. */
import { writeFile } from "node:fs/promises";
const VUS = +(process.argv[2] || 500), BASE = process.argv[3] || "http://127.0.0.1:4399", ROUNDS = 10;
const CONSENT = { version: "skilido-family-2026-11", items: { guardian: true, learning: true, supervision: true, data: true, withdraw: true } };
const lat = {}, errors = {}; let done = 0, n304 = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rec = (k, ms) => (lat[k] ||= []).push(ms);
async function vu(i) {
  const contact = String(9100000000 + i + VUS * 7), c = { cookie: "", csrf: "", etag: "" };
  const call = async (k, method, path, body, expect = 200) => {
    const t = performance.now();
    try {
      const r = await fetch(BASE + path, { method, headers: { ...(body ? { "content-type": "application/json" } : {}), ...(c.cookie ? { cookie: c.cookie } : {}), ...(c.csrf ? { "x-csrf": c.csrf } : {}), ...(k === "passport" && c.etag ? { "if-none-match": c.etag } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const set = r.headers.get("set-cookie"); if (set) c.cookie = set.split(";")[0];
      const j = r.status === 304 ? null : await r.json().catch(() => null); rec(k, performance.now() - t);
      if (j && j.csrf) c.csrf = j.csrf; if (k === "passport") { if (r.status === 304) n304++; else c.etag = r.headers.get("etag") || ""; }
      const ok = Array.isArray(expect) ? expect.includes(r.status) : r.status === expect; if (!ok) errors[`${k}:${r.status}`] = (errors[`${k}:${r.status}`] || 0) + 1;
      return j;
    } catch (e) { rec(k, performance.now() - t); errors[`${k}:${e.cause?.code || e.name}`] = (errors[`${k}:${e.cause?.code || e.name}`] || 0) + 1; return null; }
  };
  await sleep(Math.random() * 5000);                       // everyone arrives inside 5 seconds
  await call("start", "POST", "/api/id/start", { contact });
  const o = await call("outbox", "GET", `/staging/outbox?contact=${contact}`);
  await call("verify", "POST", "/api/id/verify", { contact, code: o && o.code });
  await call("register", "POST", "/api/id/register", { name: `Load Parent ${i}`, children: [{ name: "Kid", grade: 1 + (i % 10) }], consent: CONSENT });
  const me = await call("pin", "POST", "/api/id/pin", { pin: "48" + String(1000 + (i % 9000)) });
  const kid = me && me.person && me.person.children[0] && me.person.children[0].id;
  for (let r = 0; r < ROUNDS; r++) {
    await sleep(200 + Math.random() * 600);
    await call("me", "GET", "/api/me");
    await call("passport", "GET", `/api/passport?child=${kid}`, null, [200, 304]);
    if (r % 4 === 1) await call("school(403)", "GET", `/api/school?child=${kid}`, null, 403);
    if (r % 5 === 2) await call("handoff", "POST", "/api/handoff", { platform: "club" });
  }
  done++;
}
const t0 = performance.now();
await Promise.all(Array.from({ length: VUS }, (_, i) => vu(i)));
const secs = (performance.now() - t0) / 1000, all = Object.values(lat).flat().sort((a, b) => a - b), q = (a, p) => a[Math.min(a.length - 1, Math.floor(a.length * p))];
const per = Object.fromEntries(Object.entries(lat).map(([k, a]) => { a.sort((x, y) => x - y); return [k, { n: a.length, p50: +q(a, .5).toFixed(1), p95: +q(a, .95).toFixed(1), p99: +q(a, .99).toFixed(1), max: +a[a.length - 1].toFixed(1) }]; }));
const st = await fetch(BASE + "/staging/stats").then((r) => r.json());
const out = { ranAt: new Date().toISOString(), vus: VUS, completed: done, seconds: +secs.toFixed(1), requests: all.length, rps: +(all.length / secs).toFixed(0), errors, errorCount: Object.values(errors).reduce((a, b) => a + b, 0), overall: { p50: +q(all, .5).toFixed(1), p95: +q(all, .95).toFixed(1), p99: +q(all, .99).toFixed(1), max: +all[all.length - 1].toFixed(1) }, per, passport304: n304, server: st };
console.log(JSON.stringify(out, null, 1));
await writeFile(new URL(`./results-load-${VUS}.json`, import.meta.url), JSON.stringify(out, null, 1));
