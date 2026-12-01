/* End-to-end journeys against a fresh in-process staging server. Synthetic people only.
 *   node staging/tests/journeys.mjs        -> prints PASS/FAIL per check, writes staging/tests/results-journeys.json
 */
import { createApp } from "../server.mjs";
import { writeFile } from "node:fs/promises";

const { server, _state } = await createApp();
await new Promise((r) => server.listen(0, r));
const BASE = `http://127.0.0.1:${server.address().port}`;
const CONSENT = { version: "skilido-family-2026-11", items: { guardian: true, learning: true, supervision: true, data: true, withdraw: true } };
const results = []; let group = "";
const check = (name, ok, got) => { results.push({ group, name, pass: !!ok, got: ok ? undefined : got }); console.log(`${ok ? "PASS" : "FAIL"}  ${group} · ${name}${ok ? "" : "  -> " + JSON.stringify(got)}`); };

function client() {
  const c = { cookie: "", csrf: "" };
  c.call = async (method, path, body, headers = {}) => {
    const r = await fetch(BASE + path, { method, redirect: "manual", headers: { ...(body ? { "content-type": "application/json" } : {}), ...(c.cookie ? { cookie: c.cookie } : {}), ...(c.csrf ? { "x-csrf": c.csrf } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
    const set = r.headers.get("set-cookie"); if (set) c.cookie = set.split(";")[0];
    let j = null; try { j = await r.json(); } catch {}
    if (j && j.csrf) c.csrf = j.csrf; if (j && j.me && j.me.csrf) c.csrf = j.me.csrf;
    return { status: r.status, body: j, headers: r.headers };
  };
  c.post = (p, b, h) => c.call("POST", p, b || {}, h); c.get = (p, h) => c.call("GET", p, null, h);
  c.signin = async (contact, keep = false) => { await c.post("/api/id/start", { contact }); const { body } = await c.get(`/staging/outbox?contact=${encodeURIComponent(contact)}`); return c.post("/api/id/verify", { contact, code: body.code, keep }); };
  return c;
}

/* 1 */ group = "Existing on both platforms, two children (Neha)";
{ const c = client(); let r = await c.signin("9000000101");
  check("verified, both accounts found, nothing linked yet", r.body.stage === "confirm" && r.body.found.length === 2 && !r.body.person, r.body);
  check("no private data before the accounts are proved", (await c.get("/api/passport")).status === 403);
  r = await c.post("/api/id/link", { i: 0, pin: "000000" }); check("wrong FLY PIN refused", r.status === 401);
  r = await c.post("/api/id/link", { i: 0, pin: "246810" }); check("FLY PIN proves the account; both children appear without re-entry", r.status === 200 && r.body.stage === "confirm", r.body);
  r = await c.post("/api/id/link", { i: 1, pin: "135790" }); check("Club PIN proves the Club account", r.body.stage === "consent" && r.body.person.children.length === 2 && r.body.person.ecosystem === "b2b", r.body);
  r = await c.post("/api/id/consent", CONSENT); r = await c.post("/api/id/pin", { pin: "123456" }); check("weak PIN refused", r.status === 400);
  r = await c.post("/api/id/pin", { pin: "481516" }); check("setup done; B2B entitlements include My School", r.body.stage === "done" && r.body.entitlements.mySchool && r.body.entitlements.fly && r.body.entitlements.club, r.body);
  const kids = r.body.person.children; const s1 = await c.get(`/api/school?child=${kids[0].id}`), s2 = await c.get(`/api/school?child=${kids[1].id}`);
  check("parent reads each linked child's school page", s1.status === 200 && s2.status === 200 && s1.body.name !== s2.body.name, [s1.status, s2.status]);
  const p1 = await c.get(`/api/passport?child=${kids[0].id}`); check("growth merges FLY skills with Club points, sources labelled", p1.body.sources.fly && p1.body.sources.club && p1.body.club.childPoints === 260, p1.body);
  const p2 = await c.get(`/api/passport?child=${kids[0].id}`, { "if-none-match": p1.headers.get("etag") }); check("repeat read is a 304 from cache (no platform call)", p2.status === 304, p2.status);
  const flyDenied = await c.post("/api/handoff", { platform: "fly" }); check("a parent cannot open FLY itself (students only)", flyDenied.status === 403 && flyDenied.body.error === "students_only", flyDenied.status);
  const before = _state.fly._count(); const h = await c.post("/api/handoff", { platform: "bazaar" }); const page = await fetch(BASE + h.body.url); const again = await fetch(BASE + h.body.url);
  { const html = await page.text(); check("parent opens FLY Bazaar with no second login", page.status === 200 && html.includes("no second login") && html.includes("FLY Bazaar"), page.status); }
  check("hand-off link is single use", again.status === 410, again.status);
  check("no duplicate platform accounts were created for an existing user", JSON.stringify(before) === JSON.stringify(_state.fly._count()) && _state.club._count().members === 5, [_state.fly._count(), _state.club._count()]);
  const av = await c.post("/api/avatar", { child: kids[0].id, t: 3, s: "rocket" }); check("avatar saved to the account", av.status === 200 && av.body.person.children[0].avatar.s === "rocket", av.body);
  check("avatar rejects anything but a listed colour and symbol", (await c.post("/api/avatar", { child: kids[0].id, t: 9, s: "<img>" })).status === 400 && (await c.post("/api/avatar", { child: "ch_other", t: 1, s: "star" })).status === 403);
  await c.post("/api/logout"); check("after sign-out the session is dead", (await c.get("/api/me")).status === 401);
  const d = client(); r = await d.signin("9000000101"); check("returning: asks only for the Skilido PIN", r.body.stage === "unlock" && r.body.found.length === 0, r.body);
  check("locked session cannot read data", (await d.get("/api/passport")).status === 403);
  r = await d.post("/api/id/unlock", { pin: "481516" }); check("PIN unlock restores everything, no re-linking", r.body.stage === "done" && r.body.person.children.length === 2, r.body);
  check("avatar follows the account to a new session", r.body.person.children[0].avatar && r.body.person.children[0].avatar.t === 3, r.body.person.children[0]); }

/* 2 */ group = "Existing FLY user only (Ravi)";
{ const c = client(); let r = await c.signin("9000000102"); check("one FLY account found", r.body.found.length === 1 && r.body.found[0].sys === "fly", r.body);
  r = await c.post("/api/id/link", { i: 0, pin: "112233" }); await c.post("/api/id/consent", CONSENT); r = await c.post("/api/id/pin", { pin: "730915" });
  check("Club membership is created for them, once", r.body.person.links.some((l) => l.sys === "club" && l.how === "created") && r.body.entitlements.club && r.body.entitlements.mySchool, r.body); }

/* 3 */ group = "Existing Icons Club user only (Meera) = B2C";
{ const c = client(); let r = await c.signin("9000000103"); check("one Club account found", r.body.found.length === 1 && r.body.found[0].sys === "club");
  r = await c.post("/api/id/link", { i: 0, pin: "445566" }); check("classified B2C, asked only for consent", r.body.stage === "consent" && r.body.person.ecosystem === "b2c", r.body);
  r = await c.post("/api/id/consent", CONSENT); check("child comes from the Club record, not typed again", r.body.person.children.length === 1 && r.body.person.children[0].name === "Rohan", r.body);
  r = await c.post("/api/id/pin", { pin: "902714" }); check("FLY access added; My School hidden", r.body.entitlements.fly && !r.body.entitlements.mySchool, r.body.entitlements);
  check("My School blocked at the backend too", (await c.get(`/api/school?child=${r.body.person.children[0].id}`)).status === 403); }

/* 4 */ group = "New B2B parent (roster has their mobile)";
{ const c = client(); let r = await c.signin("9000000104"); check("not found anywhere -> choose a path", r.body.stage === "path" && r.body.found.length === 0, r.body);
  r = await c.post("/api/id/child", { classCode: "ACD5A", studentId: "AC2001", name: "Anil Menon" }); check("class code + Student ID + verified mobile links the child", r.status === 200 && r.body.child.name === "Kabir Menon", r.body);
  r = await c.post("/api/id/child", { classCode: "ACD5A", studentId: "AC2001" }); check("linking the same child again makes no duplicate", r.body.status === "already" && r.body.me.person.children.length === 1, r.body);
  await c.post("/api/id/consent", CONSENT); r = await c.post("/api/id/pin", { pin: "517290" }); check("B2B with My School", r.body.person.ecosystem === "b2b" && r.body.entitlements.mySchool, r.body); }

/* 5 */ group = "New B2C parent, then joins a partner school";
{ const c = client(); let r = await c.signin("9000000105");
  r = await c.post("/api/id/register", { name: "Sana Kapoor", children: [{ name: "Ishaan", grade: 5 }], consent: { version: CONSENT.version, items: { guardian: true } } }); check("registration without full consent refused", r.status === 400 && r.body.error === "consent_required", r.body);
  r = await c.post("/api/id/register", { name: "Sana <script>", children: [{ name: "Ishaan", grade: 5 }], consent: CONSENT }); check("registered; name sanitised", r.status === 200 && !/[<>]/.test(r.body.person.name), r.body);
  r = await c.post("/api/id/register", { name: "Sana Kapoor", children: [{ name: "Ishaan", grade: 5 }], consent: CONSENT }); check("retrying registration creates nothing twice", r.body.person.children.length === 1 && r.body.person.links.length === 2, r.body);
  r = await c.post("/api/id/pin", { pin: "640281" }); const kid = r.body.person.children[0]; check("B2C: FLY + Club yes, My School no", r.body.entitlements.fly && r.body.entitlements.club && !r.body.entitlements.mySchool, r.body.entitlements);
  check("school data refused for B2C", (await c.get(`/api/school?child=${kid.id}`)).status === 403);
  await c.post("/api/progress", { child: kid.id }); await c.post("/api/progress", { child: kid.id });
  r = await c.post("/api/id/child", { classCode: "ACD5A", studentId: "AC3001" }); check("school has no parent mobile -> goes to school office, no student data returned", r.status === 202 && !JSON.stringify(r.body).includes("Rao"), r.body);
  check("still no My School while pending", !(await c.get("/api/me")).body.entitlements.mySchool);
  const ap = await fetch(`${BASE}/staging/review?decision=approve`, { headers: { "x-staging-admin": "staging-school-office" } }); check("school office approves", ap.status === 200);
  r = await c.get("/api/me"); const up = r.body.person.children[0]; check("same child, now verified B2B, My School on", r.body.person.ecosystem === "b2b" && r.body.entitlements.mySchool && up.id === kid.id && up.upgradedFrom === "b2c", r.body);
  const pp = await c.get(`/api/passport?child=${kid.id}`); check("earlier B2C progress kept after the upgrade", pp.body.starter.activities === 2 && pp.body.sources.fly, pp.body); }

/* 6 */ group = "Wrong details and unauthorised access";
{ const c = client(); await c.signin("9000000106");
  let r = await c.post("/api/id/child", { classCode: "ACD5A", studentId: "AC2001" }); check("right class code + Student ID, wrong mobile: refused, nothing disclosed", r.status === 404 && !JSON.stringify(r.body).includes("Kabir"), r.body);
  const r2 = await c.post("/api/id/child", { classCode: "ACD5A", studentId: "ZZ9999" }); check("a wrong pair gets the identical answer (no probing)", r2.status === 404 && r2.body.message === r.body.message);
  for (let i = 0; i < 4; i++) r = await c.post("/api/id/child", { classCode: "ACD5A", studentId: "AC104" + i }); check("guessing Student IDs locks out", r.status === 423, r.status);
  const a = client(); const s1 = await a.post("/api/id/start", { contact: "9000000101" }), s2 = await a.post("/api/id/start", { contact: "9000000199" }); check("start answer is the same for known and unknown numbers", JSON.stringify(Object.keys(s1.body)) === JSON.stringify(Object.keys(s2.body)) && s1.status === s2.status);
  r = await a.post("/api/id/verify", { contact: "9000000199", code: "000000" }); check("wrong code refused", r.status === 401);
  for (let i = 0; i < 6; i++) r = await a.post("/api/id/verify", { contact: "9000000199", code: "11111" + i }); const real = (await a.get("/staging/outbox?contact=9000000199")).body.code; r = await a.post("/api/id/verify", { contact: "9000000199", code: real }); check("code is burned after 5 wrong tries", r.status === 401, r.status);
  check("no session, no data", (await client().get("/api/me")).status === 401 && (await client().get("/api/school?child=x")).status === 401);
  const b = client(); await b.signin("9000000110"); const saved = b.csrf; b.csrf = "forged"; check("request without the CSRF token refused", (await b.post("/api/id/register", { name: "X Y", children: [{ name: "Aa", grade: 3 }], consent: CONSENT })).status === 403); b.csrf = saved;
  check("cross-origin POST refused", (await b.post("/api/logout", {}, { origin: "https://evil.example" })).status === 403);
  check("half-finished account cannot reach data or hand-off", (await b.get("/api/passport")).status === 403 && (await b.post("/api/handoff", { platform: "fly" })).status === 403);
  const n = client(); await n.signin("9000000101"); await n.post("/api/id/unlock", { pin: "481516" }); const other = [..._state.persons.values()].find((p) => p.name === "Ravi Iyer").children[0].id;
  check("a parent cannot read another family's child", (await n.get(`/api/school?child=${other}`)).status === 403);
  check("staging files and dotfiles are not served", (await fetch(BASE + "/staging/server.mjs")).status === 404 && (await fetch(BASE + "/.backup-v94/app.js")).status === 404 && (await fetch(BASE + "/..%2f..%2fetc/passwd")).status === 404);
  const u = client(); await u.signin("9000000101"); for (let i = 0; i < 5; i++) r = await u.post("/api/id/unlock", { pin: "00000" + i }); r = await u.post("/api/id/unlock", { pin: "481516" }); check("5 wrong Skilido PINs lock the account even for the right PIN", r.status === 423, r.status); }

/* 7 */ group = "Duplicate and conflicting accounts";
{ const c = client(); let r = await c.signin("9000000107"); check("two Club accounts on one number are both listed", r.body.found.filter((f) => f.sys === "club").length === 2, r.body);
  r = await c.post("/api/id/link", { i: 0, pin: "777111" }); r = await c.post("/api/id/link", { i: 1, skip: true }); check("one proved, one skipped, both left untouched in the Club", r.body.person.links.filter((l) => l.sys === "club").length === 1 && _state.club._count().members >= 5, r.body);
  const t = client(); r = await t.signin("9000000108"); check("teacher who is also a parent: three accounts found", r.body.found.length === 3, r.body);
  for (const f of r.body.found) r = await t.post("/api/id/link", { i: f.i, pin: "654321" }); check("one identity holds all three, child attached", r.body.person.links.length === 3 && r.body.person.children.length === 1, r.body);
  const e = client(); r = await e.signin("parent.test@example.org"); check("email sign-in works; school linking asks for the registered mobile", r.body.stage === "path" && (await e.post("/api/id/child", { classCode: "ACD5A", studentId: "AC2001" })).body.error === "need_mobile", r.body);
  const x = client(); await x.signin("9000000109"); r = await x.post("/api/id/child", { classCode: "GID6A", studentId: "GI6011" }); check("second parent links to the same student", r.status === 200 && r.body.status === "linked", r.body);
  const third = await _state.fly.ensureGuardian("9000000120", "Third Adult", "GI6011"); check("third guardian for one student refused (FLY's two-parent rule kept)", third.error === "two_guardians", third); }

/* 8 */ group = "Resilience";
{ const c = client(); await c.signin("9000000111"); const cookie = c.cookie; const d = client(); d.cookie = cookie; const r = await d.get("/api/me"); check("incomplete registration resumes where it stopped", r.body.stage === "path", r.body);
  check("malformed JSON answered cleanly", (await fetch(BASE + "/api/id/start", { method: "POST", headers: { "content-type": "application/json" }, body: "{oops" })).status === 400);
  check("oversized body refused", (await fetch(BASE + "/api/id/start", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ contact: "x".repeat(20000) }) })).status === 413);
  const s = [..._state.sessions.values()].find((v) => v.contact === "9000000111"); s.idle = Date.now() - 1; check("expired session gets a clear signed-out answer", (await d.get("/api/me")).body.error === "signed_out");
  check("audit trail recorded sign-ins, links, refusals", ["contact_verified", "account_linked", "child_refused", "link_refused", "handoff_used", "school_denied"].every((t) => _state.audit.some((a) => a.type === t)));
  check("audit holds no raw mobile numbers", !JSON.stringify(_state.audit).match(/9000000\d{3}/)); }

const pass = results.filter((r) => r.pass).length;
console.log(`\n${pass}/${results.length} checks passed`);
await writeFile(new URL("./results-journeys.json", import.meta.url), JSON.stringify({ ranAt: new Date().toISOString(), pass, total: results.length, results }, null, 1));
server.close(); process.exit(pass === results.length ? 0 : 1);
