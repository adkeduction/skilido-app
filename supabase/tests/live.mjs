// Journeys against the DEPLOYED Skilido One backend (stand-in platforms, synthetic test numbers only).
//   node supabase/tests/live.mjs          Writes supabase/tests/results-live.json. Leaves test rows behind; see cleanup.sql.
import { writeFile } from "node:fs/promises";
const BASE = process.env.SK_API || "https://qpcdaelthbydyldpetrx.supabase.co/functions/v1/identity";
const CONSENT = { version: "skilido-family-2026-11", items: { guardian: true, learning: true, supervision: true, data: true, withdraw: true } };
const results = [], lat = []; let group = "";
const check = (name, ok, got) => { results.push({ group, name, pass: !!ok }); console.log(`${ok ? "PASS" : "FAIL"}  ${group} · ${name}${ok ? "" : "  -> " + JSON.stringify(got).slice(0, 300)}`); };
function client() {
  const c = { token: "" };
  c.call = async (method, path, body, headers = {}) => { const t = performance.now(); const r = await fetch(BASE + path, { method, headers: { ...(method === "POST" ? { "content-type": "application/json" } : {}), ...(c.token ? { "x-sk-session": c.token } : {}), ...headers }, body: method === "POST" ? JSON.stringify(body || {}) : undefined }); lat.push(performance.now() - t); let j = null; try { j = await r.json(); } catch {} if (j && j.token) c.token = j.token; return { status: r.status, body: j }; };
  c.post = (p, b, h) => c.call("POST", p, b, h); c.get = (p) => c.call("GET", p);
  c.signin = async (contact) => { await c.post("/id/start", { contact }); const o = await c.get(`/staging/outbox?contact=${contact}`); return c.post("/id/verify", { contact, code: o.body.code }); };
  return c;
}

group = "On FLY and the Club, two children";
{ const c = client(); let r = await c.signin("9000000101");
  if (r.body.stage === "unlock") { r = await c.post("/id/unlock", { pin: "481516" }); check("returning user unlocks with the Skilido PIN", r.body.stage === "done", r.body); }
  else { check("both accounts found, nothing linked yet", r.body.stage === "confirm" && r.body.found.length === 2 && !r.body.person, r.body);
    check("no data before proof", (await c.get("/passport")).status === 403);
    check("wrong FLY PIN refused", (await c.post("/id/link", { i: 0, pin: "000000" })).status === 401);
    r = await c.post("/id/link", { i: 0, pin: "246810" }); r = await c.post("/id/link", { i: 1, pin: "135790" }); check("both proved; two children arrive", r.body.stage === "consent" && r.body.person.children.length === 2, r.body);
    await c.post("/id/consent", CONSENT); check("weak PIN refused", (await c.post("/id/pin", { pin: "123456" })).status === 400); r = await c.post("/id/pin", { pin: "481516" }); }
  check("B2B entitlements with My School", r.body.stage === "done" && r.body.entitlements.mySchool && r.body.person.ecosystem === "b2b", r.body);
  const kids = r.body.person.children, s1 = await c.get(`/school?child=${kids[0].id}`), pp = await c.get(`/passport?child=${kids[0].id}`);
  check("school page for a linked child", s1.status === 200 && !!s1.body.teacher, s1.body); check("passport merges FLY skills and Club points", pp.body.sources.fly && pp.body.club.childPoints === 260, pp.body);
  r = await c.post("/avatar", { child: kids[0].id, t: 2, s: "star" }); check("avatar saved to the account", r.body.person.children[0].avatar.s === "star", r.body);
  check("avatar input validated", (await c.post("/avatar", { child: kids[0].id, t: 9, s: "x" })).status === 400);
  await c.post("/logout"); check("signed out session is dead", (await c.get("/me")).status === 401);
  const d = client(); r = await d.signin("9000000101"); check("data survives: next sign-in asks only for the PIN", r.body.stage === "unlock", r.body);
  check("locked session reads nothing", (await d.get("/passport")).status === 403);
  r = await d.post("/id/unlock", { pin: "481516" }); check("unlock restores children and avatar from the database", r.body.person.children.length === 2 && r.body.person.children[0].avatar.s === "star", r.body); }

group = "Club only = direct family";
{ const c = client(); let r = await c.signin("9000000103");
  if (r.body.stage !== "unlock") { r = await c.post("/id/link", { i: 0, pin: "445566" }); check("classified B2C, only consent asked", r.body.stage === "consent" && r.body.person.ecosystem === "b2c", r.body); r = await c.post("/id/consent", CONSENT); check("child taken from the Club record", r.body.person.children[0]?.name === "Rohan", r.body); r = await c.post("/id/pin", { pin: "902714" }); }
  else r = await c.post("/id/unlock", { pin: "902714" });
  check("FLY and Club yes, My School no", r.body.entitlements.fly && r.body.entitlements.club && !r.body.entitlements.mySchool, r.body);
  check("My School refused by the server", (await c.get(`/school?child=${r.body.person.children[0].id}`)).status === 403); }

group = "New partner-school parent";
{ const c = client(); let r = await c.signin("9000000104");
  if (r.body.stage !== "unlock") { check("unknown number chooses a path", r.body.stage === "path", r.body); r = await c.post("/id/child", { classCode: "ACD5A", studentId: "AC2001", name: "Anil Menon" }); check("class code + Student ID + verified mobile links the child", r.status === 200 && r.body.child.name === "Kabir Menon", r.body);
    r = await c.post("/id/child", { classCode: "ACD5A", studentId: "AC2001" }); check("no duplicate on a second try", r.body.status === "already" && r.body.me.person.children.length === 1, r.body); await c.post("/id/consent", CONSENT); r = await c.post("/id/pin", { pin: "517290" }); }
  else r = await c.post("/id/unlock", { pin: "517290" });
  check("B2B with My School", r.body.person.ecosystem === "b2b" && r.body.entitlements.mySchool, r.body); }

group = "New direct family";
{ const c = client(); let r = await c.signin("9000000105");
  if (r.body.stage !== "unlock") { check("registration without consent refused", (await c.post("/id/register", { name: "Sana Kapoor", children: [{ name: "Ishaan", grade: 5 }], consent: {} })).status === 400);
    r = await c.post("/id/register", { name: "Sana <b>Kapoor", children: [{ name: "Ishaan", grade: 5 }], consent: CONSENT }); check("registered, name sanitised", r.status === 200 && !/[<>]/.test(r.body.person.name), r.body);
    r = await c.post("/id/register", { name: "Sana Kapoor", children: [{ name: "Ishaan", grade: 5 }], consent: CONSENT }); check("retry creates nothing twice", r.body.person.children.length === 1 && r.body.person.links.length === 2, r.body); r = await c.post("/id/pin", { pin: "640281" }); }
  else r = await c.post("/id/unlock", { pin: "640281" });
  check("B2C: no My School", !r.body.entitlements.mySchool && r.body.entitlements.fly && r.body.entitlements.club, r.body);
  const rv = await c.post("/id/child", { classCode: "ACD5A", studentId: "AC3001" }); check("no parent mobile on file: waits for the school office, no student data", rv.status === 202 && !JSON.stringify(rv.body).includes("Rao"), rv.body); }

group = "Refusals";
{ const c = client(); await c.signin("9000000106");
  const a = await c.post("/id/child", { classCode: "ACD5A", studentId: "AC2001" }), b = await c.post("/id/child", { classCode: "ACD5A", studentId: "ZZ9999" });
  check("right slip, wrong mobile: refused with nothing disclosed", (a.status === 404 || a.status === 423) && !JSON.stringify(a.body).includes("Kabir"), a.body); check("wrong slip gets the same answer", b.status === a.status || b.status === 423, b.body);
  const n = client(); const s1 = await n.post("/id/start", { contact: "9000000101" }), s2 = await n.post("/id/start", { contact: "9812345678" }); check("start looks the same for known and unknown numbers", s1.status === s2.status && Object.keys(s1.body).join() === Object.keys(s2.body).join(), [s1.body, s2.body]);
  check("a real-looking number cannot read a code", (await n.get("/staging/outbox?contact=9812345678")).body.code === null);
  check("wrong code refused", (await n.post("/id/verify", { contact: "9812345678", code: "000000" })).status === 401);
  check("no session, no data", (await client().get("/me")).status === 401 && (await client().get("/school?child=x")).status === 401);
  check("forged session token refused", (await client().call("GET", "/me", null, { "x-sk-session": "a".repeat(64) })).status === 401);
  check("other websites cannot call it", (await client().call("GET", "/me", null, { origin: "https://evil.example" })).status === 403);
  const h = client(); await h.signin("9000000107"); check("half-finished account reaches no data", (await h.get("/passport")).status === 403 && (await h.post("/handoff", { platform: "fly" })).status === 403);
  const anon = await fetch(BASE.replace("/functions/v1/identity", "/rest/v1/sk_person?select=*"), { headers: { apikey: "x" } }); check("tables are not readable through the public data API", anon.status === 401 || anon.status === 403 || anon.status === 404, anon.status); }

lat.sort((a, b) => a - b); const pass = results.filter((r) => r.pass).length, q = (p) => Math.round(lat[Math.floor(lat.length * p)]);
console.log(`\n${pass}/${results.length} checks passed · ${lat.length} requests · p50 ${q(.5)} ms · p95 ${q(.95)} ms`);
await writeFile(new URL("./results-live.json", import.meta.url), JSON.stringify({ ranAt: new Date().toISOString(), base: BASE, pass, total: results.length, requests: lat.length, p50: q(.5), p95: q(.95), results }, null, 1));
process.exit(pass === results.length ? 0 : 1);
