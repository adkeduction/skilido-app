/* Skilido One · STAGING identity service + static host. Zero dependencies (node >= 20).
 *   node staging/server.mjs            -> http://localhost:4321
 * Holds ONLY: who a person is, which FLY / Club accounts are theirs, consent, sessions, audit.
 * Learning, shop, membership and school data stay in the platforms (staging/platforms.mjs stands in for them).
 * Not for production: OTP codes are readable at /staging/outbox so tests and reviewers can complete sign-in.
 */
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import * as learnMock from "./learn-mock.mjs";
import { createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { gzipSync } from "node:zlib";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { makeFly, makeClub, hashPin, checkPin } from "./platforms.mjs";
import { createHub } from "./hub.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = +(process.env.PORT || 4321);
const LOAD = process.env.LOADTEST === "1";          // lifts per-IP limits only (every virtual user shares 127.0.0.1)
const ADMIN_KEY = process.env.STAGING_ADMIN_KEY || "staging-school-office";
const SECRET = randomBytes(32);
const CONSENT_VERSION = "skilido-family-2026-11";
const CONSENT_ITEMS = ["guardian", "learning", "supervision", "data", "withdraw"];
const WEAK = new Set(["000000", "111111", "123456", "654321", "121212", "112233", "999999", "123123"]);
const MIN = 60e3;

export async function createApp(opts = {}) {
  const fly = await makeFly(), club = await makeClub(), P = { fly, club };
  const hub = await createHub(opts.hub || {});   // phone app: FLY, Bazaar and Club views (staging/hub.mjs)
  const persons = new Map(), byContact = new Map(), byLink = new Map(), otps = new Map(), sessions = new Map(), tickets = new Map(), reviews = new Map(), rate = new Map(), cache = new Map(), outbox = new Map(), audit = [];
  const stats = { requests: 0, cacheHits: 0, cacheMiss: 0 };
  const log = (type, who, detail = {}) => { audit.push({ at: new Date().toISOString(), type, who, ...detail }); if (audit.length > 20000) audit.shift(); };
  const limited = (key, max, windowMs) => { const now = Date.now(), r = rate.get(key); if (!r || r.reset < now) { rate.set(key, { n: 1, reset: now + windowMs }); return false; } return ++r.n > max; };
  const normContact = (v) => { const s = String(v || "").trim().toLowerCase(); const d = s.replace(/[\s-]/g, "").replace(/^\+?91(?=[6-9]\d{9}$)/, ""); if (/^[6-9]\d{9}$/.test(d)) return { kind: "mobile", value: d }; if (/^[^\s@]{1,64}@[^\s@]+\.[a-z]{2,}$/.test(s) && s.length <= 120) return { kind: "email", value: s }; return null; };
  const cleanName = (v) => String(v || "").replace(/[<>"'`\\]/g, "").replace(/\s+/g, " ").trim().slice(0, 60);
  const mask = (c) => c.includes("@") ? c.replace(/^(.).*(@.*)$/, "$1•••$2") : `•••••• ${c.slice(-4)}`;
  const sha = (s) => createHash("sha256").update(SECRET).update(String(s)).digest("hex");

  /* ---------- person helpers ---------- */
  const personFor = (contact) => { let p = persons.get(byContact.get(contact)); if (!p) { p = { id: "sk_" + randomUUID().slice(0, 12), name: "", ecosystem: null, pin: null, contacts: [contact], links: [], children: [], consents: [], pinFail: { n: 0, until: 0 }, created: Date.now() }; persons.set(p.id, p); byContact.set(contact, p.id); log("person_created", p.id); } return p; };
  const linkOf = (p, sys, role) => p.links.find((l) => l.sys === sys && (!role || l.role === role));
  const addLink = (p, sys, acc, how) => { const k = `${sys}:${acc.ref}`, owner = byLink.get(k); if (owner && owner !== p.id) return "conflict"; if (!owner) { byLink.set(k, p.id); p.links.push({ sys, ref: acc.ref, role: acc.role, how, at: Date.now() }); log("account_linked", p.id, { sys, how, role: acc.role }); } return "ok"; };
  const addFlyChild = (p, st, how) => {
    if (p.children.some((c) => c.flyId === st.id)) return false;
    // a direct (B2C) child with the same first name becomes the verified school child: same id, progress kept
    const own = p.children.find((c) => c.kind === "b2c" && c.name.split(" ")[0].toLowerCase() === st.first.toLowerCase());
    if (own) { Object.assign(own, { kind: "fly", flyId: st.id, name: st.name, cls: st.cls, school: st.school, schoolId: st.schoolId, upgradedFrom: "b2c" }); log("child_upgraded", p.id, { child: own.id }); }
    else p.children.push({ id: "ch_" + randomUUID().slice(0, 8), kind: "fly", flyId: st.id, name: st.name, cls: st.cls, school: st.school, schoolId: st.schoolId, starter: null });
    p.ecosystem = "b2b"; cache.delete(p.id); log("child_linked", p.id, { how });
    return true;
  };
  const entitlements = (p) => { const school = p.ecosystem === "b2b" && p.children.some((c) => c.kind === "fly"); return { fly: !!linkOf(p, "fly"), club: !!linkOf(p, "club"), passport: true, growth: true, mySchool: school, schoolFeatures: school ? ["notices", "ptm", "attendance", "class-progress"] : [], flyScope: school ? "school" : "open" }; };
  const stage = (s, p) => { if (!p) return "contact"; if (p.pin && !s.full) return "unlock"; if ((s.found || []).some((f) => f.state === "ask")) return "confirm"; if (!p.ecosystem) return "path"; if (!p.consents.length) return "consent"; if (!p.pin) return "pin"; return "done"; };
  const view = (s, p) => {
    const st = stage(s, p), base = { stage: st, csrf: s.csrf, contact: mask(s.contact), contactKind: s.kind, found: (s.found || []).map((f, i) => ({ i, sys: f.sys, label: f.label, role: f.role, state: f.state })) };
    if (st !== "done" && st !== "pin" && st !== "path" && st !== "consent") return base;
    return { ...base, person: { id: p.id, name: p.name, ecosystem: p.ecosystem, children: p.children.map((c) => ({ id: c.id, name: c.name, kind: c.kind, cls: c.cls || (c.grade ? `Grade ${c.grade}` : ""), school: c.school || null, upgradedFrom: c.upgradedFrom || null, avatar: c.avatar || null })), links: p.links.map((l) => ({ sys: l.sys, role: l.role, how: l.how })), reviews: [...reviews.values()].filter((r) => r.person === p.id && r.status === "pending").length }, entitlements: st === "done" ? entitlements(p) : null, consentVersion: CONSENT_VERSION };
  };

  /* ---------- handlers (all return [status, body]) ---------- */
  const H = {
    async "POST /api/id/start"(req, s, b, ip) {
      const c = normContact(b.contact); if (!c) return [400, { error: "invalid_contact", message: "Enter a 10-digit mobile number or an email address." }];
      if (!LOAD && limited("ip:start:" + ip, 20, 10 * MIN)) return [429, { error: "slow_down", message: "Too many attempts from this network. Try again in a few minutes." }];
      if (limited("otp:" + c.value, 5, 60 * MIN)) return [429, { error: "slow_down", message: "Too many codes requested for this contact. Try again in an hour." }];
      const code = String(randomInt(0, 1e6)).padStart(6, "0");
      otps.set(c.value, { hash: sha(c.value + code), exp: Date.now() + 10 * MIN, tries: 0 });
      outbox.set(c.value, code);                      // staging stand-in for SMS / email delivery
      log("otp_sent", sha(c.value).slice(0, 12), { kind: c.kind });
      return [200, { ok: true, channel: c.kind, sentTo: mask(c.value), ttl: 600 }];   // identical for known and unknown contacts
    },
    async "POST /api/id/verify"(req, s, b, ip) {
      const c = normContact(b.contact), o = c && otps.get(c.value);
      if (!LOAD && limited("ip:verify:" + ip, 40, 10 * MIN)) return [429, { error: "slow_down", message: "Too many attempts. Try again in a few minutes." }];
      const bad = [401, { error: "bad_code", message: "That code is wrong or has expired." }];
      if (!c || !o || o.exp < Date.now() || !/^\d{6}$/.test(String(b.code))) return bad;
      if (++o.tries > 5) { otps.delete(c.value); return bad; }
      if (o.hash !== sha(c.value + b.code)) return bad;
      otps.delete(c.value); outbox.delete(c.value);
      const sid = randomBytes(32).toString("base64url"), keep = !!b.keep;
      const p = personFor(c.value);
      const ns = { id: sid, contact: c.value, kind: c.kind, person: p.id, full: false, csrf: randomBytes(18).toString("base64url"), exp: Date.now() + (keep ? 30 * 24 * 60 : 12 * 60) * MIN, idle: Date.now() + 30 * MIN, keep, found: [] };
      if (!p.pin && c.kind === "mobile") {              // lookup happens only now, server to server, for a proven number
        const [f, k] = await Promise.all([fly.findByContact(c.value), club.findByContact(c.value)]);
        ns.found = [...f.map((x) => ({ sys: "fly", ...x })), ...k.map((x) => ({ sys: "club", ...x }))].map((x) => ({ ...x, state: p.links.some((l) => l.sys === x.sys && l.ref === x.ref) ? "linked" : "ask" }));
      }
      sessions.set(sid, ns); log("contact_verified", p.id, { kind: c.kind, found: ns.found.length });
      return [200, view(ns, p), { cookie: `sk_sid=${sid}; Path=/; HttpOnly; SameSite=Strict${keep ? `; Max-Age=${30 * 24 * 3600}` : ""}` }];
    },
    async "POST /api/id/unlock"(req, s, b) {
      const p = persons.get(s.person); if (!p.pin) return [409, { error: "no_pin" }];
      if (p.pinFail.until > Date.now()) return [423, { error: "locked", message: "Too many wrong PINs. Try again in 15 minutes or sign in with a new code." }];
      if (!/^\d{6}$/.test(String(b.pin)) || !(await checkPin(b.pin, p.pin))) { if (++p.pinFail.n >= 5) { p.pinFail = { n: 0, until: Date.now() + 15 * MIN }; log("pin_locked", p.id); } return [401, { error: "bad_pin", message: "That PIN is not right." }]; }
      p.pinFail = { n: 0, until: 0 }; s.full = true; log("unlocked", p.id);
      return [200, view(s, p)];
    },
    async "POST /api/id/link"(req, s, b) {
      const p = persons.get(s.person), f = (s.found || [])[b.i]; if (!f || f.state !== "ask") return [400, { error: "nothing_to_link" }];
      if (b.skip) { f.state = "skipped"; return [200, view(s, p)]; }
      const r = await P[f.sys].provePin(f.ref, String(b.pin || ""));
      if (!r.ok) { log("link_refused", p.id, { sys: f.sys, locked: !!r.locked }); return [r.locked ? 423 : 401, { error: r.locked ? "locked" : "bad_pin", message: r.locked ? "Too many wrong tries. That account is locked for 15 minutes." : "That PIN does not match this account." }]; }
      if (addLink(p, f.sys, f, "pin") === "conflict") { f.state = "conflict"; log("link_conflict", p.id, { sys: f.sys }); return [409, { error: "already_linked", message: "This account is already linked to another Skilido identity. The school office or club team can help." }]; }
      f.state = "linked";
      const acc = P[f.sys].account(f.ref); if (!p.name && acc) p.name = acc.name;
      if (f.sys === "fly" && f.role === "guardian") fly.childrenOf(f.ref).forEach((st) => addFlyChild(p, st, "existing-fly-link"));
      if (f.sys === "club" && !p.ecosystem && !(s.found || []).some((x) => x.sys === "fly" && x.state === "ask")) p.ecosystem = "b2c";
      if (f.sys === "fly" && f.role !== "guardian" && !p.ecosystem) p.ecosystem = "b2b";
      cache.delete(p.id);
      return [200, view(s, p)];
    },
    async "POST /api/id/child"(req, s, b) {           // B2B: prove a child at a partner school (also the B2C -> B2B upgrade)
      const p = persons.get(s.person);
      if (s.kind !== "mobile") return [400, { error: "need_mobile", message: "Partner-school verification needs the parent mobile number the school has on record." }];
      if (!/^[A-Za-z0-9]{4,8}$/.test(String(b.classCode)) || !/^[A-Za-z0-9]{4,12}$/.test(String(b.studentId))) return [400, { error: "invalid", message: "Check the class code and Student ID on the school slip." }];
      const r = fly.matchRoster(s.contact, b.classCode, b.studentId);
      if (r.status === "locked") return [423, { error: "locked", message: "Too many tries. Please wait 15 minutes or ask the school office." }];
      if (r.status === "review") {
        if (![...reviews.values()].some((x) => x.person === p.id && x.token === r.token && x.status === "pending")) { const id = "rv_" + randomUUID().slice(0, 8); reviews.set(id, { id, person: p.id, token: r.token, name: cleanName(b.name) || p.name, status: "pending", at: Date.now() }); log("review_requested", p.id); }
        if (!p.name && b.name) p.name = cleanName(b.name);
        return [202, { status: "review", message: "The school has no parent mobile on record for this slip, so the school office will confirm you. Nothing about the student is shown until they do.", me: view(s, p) }];
      }
      if (r.status !== "match") { log("child_refused", p.id); return [404, { error: "no_match", message: "We could not verify those details with this mobile number. Check the slip or ask the school office." }]; }
      const g = await fly.ensureGuardian(s.contact, cleanName(b.name) || p.name || "Parent", r.student.id);
      if (g.error) return [409, { error: "two_guardians", message: "Two parents are already linked to this student. The school office can change that." }];
      if (addLink(p, "fly", { ref: g.ref, role: "guardian" }, "roster+mobile") === "conflict") return [409, { error: "already_linked", message: "This school record is linked to another Skilido identity." }];
      if (!p.name && b.name) p.name = cleanName(b.name);
      const added = addFlyChild(p, r.student, "roster+mobile");
      return [200, { status: added ? "linked" : "already", child: { name: r.student.name, cls: r.student.cls, school: r.student.school }, me: view(s, p) }];
    },
    async "POST /api/id/register"(req, s, b) {        // B2C: direct family, no partner school
      const p = persons.get(s.person), name = cleanName(b.name), kids = Array.isArray(b.children) ? b.children.slice(0, 4) : [];
      if (name.length < 2) return [400, { error: "invalid", field: "name", message: "Enter your full name." }];
      if (!kids.length || kids.some((k) => cleanName(k.name).length < 2 || !(+k.grade >= 1 && +k.grade <= 12))) return [400, { error: "invalid", field: "children", message: "Add each child's first name and grade (1 to 12)." }];
      const got = b.consent || {}; if (got.version !== CONSENT_VERSION || !CONSENT_ITEMS.every((k) => got.items && got.items[k] === true)) return [400, { error: "consent_required", message: "Parental consent is needed for every statement." }];
      p.name = p.name || name;
      const [f, k] = await Promise.all([fly.createFamily(s.contact, p.name), club.createMember(s.contact, p.name, kids)]);   // idempotent: a retry never makes a second account
      if (addLink(p, "fly", { ref: f.ref, role: "family" }, f.created ? "created" : "existing") === "conflict" || addLink(p, "club", { ref: k.ref, role: "parent" }, k.created ? "created" : "existing") === "conflict") return [409, { error: "already_linked", message: "This contact already belongs to another Skilido identity." }];
      kids.forEach((c) => { const n = cleanName(c.name); if (!p.children.some((x) => x.name.toLowerCase() === n.toLowerCase())) p.children.push({ id: "ch_" + randomUUID().slice(0, 8), kind: "b2c", name: n, grade: +c.grade, starter: { activities: 0, stars: 0, joined: Date.now() } }); });
      p.consents.push({ version: CONSENT_VERSION, items: CONSENT_ITEMS, at: Date.now(), by: sha(s.contact).slice(0, 12) });
      if (!p.ecosystem) p.ecosystem = "b2c";
      cache.delete(p.id); log("b2c_registered", p.id, { children: kids.length });
      return [200, view(s, p)];
    },
    async "POST /api/id/consent"(req, s, b) { const p = persons.get(s.person), got = b || {}; if (got.version !== CONSENT_VERSION || !CONSENT_ITEMS.every((k) => got.items && got.items[k] === true)) return [400, { error: "consent_required", message: "Parental consent is needed for every statement." }]; p.consents.push({ version: CONSENT_VERSION, items: CONSENT_ITEMS, at: Date.now(), by: sha(s.contact).slice(0, 12) }); log("consent_recorded", p.id);
      const cl = linkOf(p, "club"); if (cl && !p.children.length) (club.membership(cl.ref).children || []).forEach((c) => p.children.push({ id: "ch_" + randomUUID().slice(0, 8), kind: "b2c", name: c.name, grade: c.grade, starter: { activities: 0, stars: 0, joined: Date.now() } }));
      return [200, view(s, p)]; },
    async "POST /api/id/pin"(req, s, b) {
      const p = persons.get(s.person); if (p.pin && !s.full) return [403, { error: "locked_session" }];
      if (!p.ecosystem) return [409, { error: "incomplete", message: "Finish setting up first." }];
      if (!/^\d{6}$/.test(String(b.pin)) || WEAK.has(b.pin)) return [400, { error: "weak_pin", message: "Choose 6 digits that are not a simple pattern." }];
      if (!p.consents.length) return [409, { error: "consent_required", message: "Parental consent comes first." }];
      if (!linkOf(p, "club")) { const k = await club.createMember(s.contact, p.name || "Parent", p.children.map((c) => ({ name: c.name.split(" ")[0], grade: c.grade || parseInt((c.cls || "").replace(/\D/g, ""), 10) || 1 }))); addLink(p, "club", { ref: k.ref, role: "parent" }, k.created ? "created" : "existing"); }
      if (!linkOf(p, "fly")) { const f = await fly.createFamily(s.contact, p.name || "Parent"); addLink(p, "fly", { ref: f.ref, role: "family" }, f.created ? "created" : "existing"); }
      p.pin = await hashPin(b.pin); s.full = true; cache.delete(p.id); log("pin_set", p.id);
      return [200, view(s, p)];
    },
    async "GET /api/me"(req, s) { return [200, view(s, persons.get(s.person))]; },
    async "POST /api/avatar"(req, s, b) {            // a colour and a symbol only; never a photo
      const p = persons.get(s.person), c = p.children.find((x) => x.id === b.child); if (!c) return [403, { error: "forbidden" }];
      if (!Number.isInteger(b.t) || b.t < 0 || b.t > 5 || !["initial", "star", "rocket", "book", "bulb", "mic", "heart", "sparkle"].includes(b.s)) return [400, { error: "invalid" }];
      c.avatar = { t: b.t, s: b.s }; log("avatar_set", p.id);
      return [200, view(s, p)];
    },
    async "POST /api/progress"(req, s, b) {           // a small write so B2C progress exists to be kept on upgrade
      const p = persons.get(s.person), c = p.children.find((x) => x.id === b.child); if (!c) return [403, { error: "forbidden" }];
      c.starter = c.starter || { activities: 0, stars: 0, joined: Date.now() }; c.starter.activities++; c.starter.stars += 10; cache.delete(p.id);
      return [200, { ok: true, starter: c.starter }];
    },
    async "GET /api/passport"(req, s, b, ip, url) {
      const p = persons.get(s.person), c = p.children.find((x) => x.id === url.searchParams.get("child")) || p.children[0];
      if (!c) return [404, { error: "no_child" }];
      const key = c.id, hit = (cache.get(p.id) || {})[key];
      if (hit && hit.exp > Date.now()) { stats.cacheHits++; return [200, hit.body, { etag: hit.etag }]; }
      stats.cacheMiss++;
      const fl = linkOf(p, "fly", "guardian"), cl = linkOf(p, "club"), g = c.kind === "fly" && fl ? fly.growth(fl.ref, c.flyId) : null, m = cl ? club.membership(cl.ref) : null;
      const body = { child: { id: c.id, name: c.name, cls: c.cls || `Grade ${c.grade}`, school: c.school || null, verified: c.kind === "fly", upgradedFrom: c.upgradedFrom || null }, sources: { fly: !!g, club: !!m, skilido: !!c.starter }, fly: g, club: m ? { card: m.card, familyPoints: m.points, childPoints: (m.children.find((x) => x.name.toLowerCase() === c.name.split(" ")[0].toLowerCase()) || {}).points ?? null } : null, starter: c.starter || null };
      const etag = `"${sha(JSON.stringify(body)).slice(0, 16)}"`; cache.set(p.id, { ...(cache.get(p.id) || {}), [key]: { body, etag, exp: Date.now() + 30e3 } });
      return [200, body, { etag }];
    },
    async "GET /api/school"(req, s, b, ip, url) {    // school-exclusive: enforced here AND again inside the platform
      const p = persons.get(s.person), e = entitlements(p), c = p.children.find((x) => x.id === url.searchParams.get("child"));
      if (!e.mySchool || !c || c.kind !== "fly") { log("school_denied", p.id); return [403, { error: "not_entitled", message: "My School is available to verified partner-school families." }]; }
      const data = fly.school(linkOf(p, "fly", "guardian").ref, c.flyId); if (!data) return [403, { error: "not_entitled" }];
      return [200, data];
    },
    async "POST /api/handoff"(req, s, b) {            // one account, no second login: single-use 60 s ticket for the linked account only
      const p = persons.get(s.person), sys = b.platform === "club" ? "club" : b.platform === "fly" || b.platform === "bazaar" ? "fly" : null, l = sys && linkOf(p, sys);
      if (!l) return [403, { error: "not_linked", message: "You do not have access to that platform yet." }];
      // FLY itself is the student's workspace: a parent's (guardian) FLY link opens FLY Bazaar only
      if (b.platform === "fly" && l.role !== "student") { log("handoff_refused", p.id, { sys, role: l.role }); return [403, { error: "students_only", message: "FLY is your child's workspace. Follow their progress in Skilido One, or shop FLY Bazaar." }]; }
      const to = b.platform === "bazaar" ? "bazaar" : null;
      const t = randomBytes(24).toString("base64url"); tickets.set(t, { person: p.id, sys, ref: l.ref, to, exp: Date.now() + 60e3, used: false }); log("handoff_issued", p.id, { sys });
      return [200, { url: `/sso/${sys}?ticket=${t}${b.platform === "bazaar" ? "&to=bazaar" : ""}` }];
    },
    async "POST /api/logout"(req, s) { sessions.delete(s.id); log("signed_out", s.person); return [200, { ok: true }, { cookie: "sk_sid=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0" }]; },
  };
  const OPEN = new Set(["POST /api/id/start", "POST /api/id/verify"]);
  const PARTIAL = new Set(["POST /api/id/unlock", "POST /api/id/link", "POST /api/id/child", "POST /api/id/register", "POST /api/id/consent", "POST /api/id/pin", "GET /api/me", "POST /api/logout"]);

  const sessionOf = (req) => { const m = /(?:^|;\s*)sk_sid=([\w-]{20,})/.exec(req.headers.cookie || ""); const s = m && sessions.get(m[1]); if (!s) return null; const now = Date.now(); if (s.exp < now || (!s.keep && s.idle < now)) { sessions.delete(s.id); return null; } s.idle = now + 30 * MIN; return s; };
  const send = (res, status, body, extra = {}) => { const h = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" }; if (extra.cookie) h["set-cookie"] = extra.cookie; if (extra.etag) { h.etag = extra.etag; h["cache-control"] = "private, max-age=0, must-revalidate"; } res.writeHead(status, h); res.end(status === 304 ? "" : JSON.stringify(body)); };

  // JSON body for the hub (same limits as the identity API: JSON only, 16 KB)
  const readJson = (req) => new Promise((ok) => { if (!/^application\/json/.test(req.headers["content-type"] || "")) return ok(null); let raw = ""; req.on("data", (d) => { raw += d; if (raw.length > 16384) req.destroy(); }); req.on("end", () => { try { const j = raw ? JSON.parse(raw) : {}; ok(j && typeof j === "object" && !Array.isArray(j) ? j : null); } catch { ok(null); } }); req.on("error", () => ok(null)); });
  async function api(req, res, url, ip) {
    const key = `${req.method} ${url.pathname}`, fn = H[key];
    if (!fn) return send(res, 404, { error: "not_found" });
    let body = {};
    if (req.method === "POST") {
      if (!/^application\/json/.test(req.headers["content-type"] || "")) return send(res, 415, { error: "json_only" });
      const origin = req.headers.origin; if (origin && new URL(origin).host !== req.headers.host) return send(res, 403, { error: "bad_origin" });
      let raw = ""; for await (const ch of req) { raw += ch; if (raw.length > 10240) return send(res, 413, { error: "too_large" }); }
      try { body = raw ? JSON.parse(raw) : {}; } catch { return send(res, 400, { error: "bad_json" }); }
      if (!body || typeof body !== "object" || Array.isArray(body)) return send(res, 400, { error: "bad_json" });
    }
    let s = null;
    if (!OPEN.has(key)) {
      s = sessionOf(req); if (!s) return send(res, 401, { error: "signed_out", message: "Your session has ended. Please sign in again." });
      if (req.method === "POST" && req.headers["x-csrf"] !== s.csrf) return send(res, 403, { error: "csrf" });
      if (!PARTIAL.has(key) && !(s.full && persons.get(s.person).pin)) return send(res, 403, { error: "setup_incomplete", message: "Finish sign-in first." });
    }
    const [status, out, extra = {}] = await fn(req, s, body, ip, url);
    if (extra.etag && req.headers["if-none-match"] === extra.etag) return send(res, 304, null, extra);
    send(res, status, out, extra);
  }

  /* ---------- platform stand-in pages: prove the hand-off without a second login ---------- */
  function sso(req, res, url) {
    const sys = url.pathname.split("/")[2], t = tickets.get(url.searchParams.get("ticket") || ""), page = (code, title, text) => { res.writeHead(code, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'" }); res.end(`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>${title}</title><body style="font:16px/1.5 system-ui;margin:0;display:grid;place-items:center;min-height:100vh;background:${sys === "club" ? "#EEF0FF" : "#FBFAF6"};color:#0A1048"><main style="max-width:420px;padding:28px;text-align:center"><p style="font:600 12px/1 system-ui;letter-spacing:.1em;text-transform:uppercase;opacity:.6">Staging stand-in · not the live ${sys === "club" ? "Club" : "FLY"}</p><h1 style="font-size:26px;margin:10px 0">${title}</h1><p>${text}</p><p><a href="/#/home" style="color:#4B3FD6;font-weight:600">Back to Skilido</a></p></main>`); };
    if (!t || t.sys !== sys || t.exp < Date.now()) return page(410, "Link expired", "Open the platform from Skilido again.");
    if (t.used) { log("handoff_replay", t.person, { sys }); return page(410, "Link already used", "Each hand-off link works once."); }
    t.used = true; const acc = P[sys].account(t.ref); log("handoff_used", t.person, { sys });
    page(200, `${sys === "club" ? "Icons Family Club" : t.to === "bazaar" ? "FLY Bazaar" : "FLY"} · signed in`, `Signed in as <b>${acc.name.replace(/[<>&]/g, "")}</b> (${acc.role}) with no second login. The platform issued this session for the linked account only, so its own permission rules still decide what this person can see.`);
  }

  /* ---------- static files ---------- */
  const TYPES = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".ico": "image/x-icon", ".avif": "image/avif", ".woff": "font/woff", ".ttf": "font/ttf", ".mp4": "video/mp4", ".webm": "video/webm", ".mp3": "audio/mpeg", ".pdf": "application/pdf", ".webmanifest": "application/manifest+json", ".txt": "text/plain; charset=utf-8", ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".woff2": "font/woff2" };
  const ECO_FRAMES = "'self'";   // FLY, Club and Spotlight are built into this site under /eco/
  const CSP = `default-src 'self'; img-src 'self' data: https://skilido.com https://i.ytimg.com; frame-src https://www.youtube-nocookie.com ${ECO_FRAMES}; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self'; connect-src 'self' https://qpcdaelthbydyldpetrx.supabase.co; frame-ancestors 'self'; base-uri 'none'; form-action 'self'`;
  const mem = new Map();
  async function file(req, res, url) {
    let rel = decodeURIComponent(url.pathname); if (rel === "/") rel = "/index.html";
    // /eco/<app>/: the built FLY, Club and Spotlight copies, served like Hostinger does (eco/*/.htaccess): folders open index.html, app pages open the app
    const eco = /^\/eco\/(fly|club|spotlight)(\/|$)/.exec(rel);
    if (eco) { if (rel.endsWith("/")) rel += "index.html"; else if (!path.extname(rel)) { try { await stat(path.join(ROOT, rel, "index.html")); rel += "/index.html"; } catch { rel = `/eco/${eco[1]}/index.html`; } } }
    const abs = path.join(ROOT, rel), ext = path.extname(abs);
    if (!abs.startsWith(ROOT + path.sep) || !TYPES[ext] || /(^|\/)\.|^\/(staging|concept)\//.test(rel)) { res.writeHead(404, { "content-type": "text/plain" }); return res.end("Not found"); }
    try {
      const st = await stat(abs), tag = `"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"`;
      const h = { "content-type": TYPES[ext], etag: tag, "cache-control": ext === ".html" ? "no-cache" : url.search ? "public, max-age=31536000, immutable" : "public, max-age=3600", "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin" };
      if (ext === ".html" && !eco) h["content-security-policy"] = CSP;   // the copies keep their own rules, as on Hostinger
      if (req.headers["if-none-match"] === tag) { res.writeHead(304, h); return res.end(); }
      let buf = await readFile(abs);
      if (/\.(html|js|css|svg|json)$/.test(ext) && /gzip/.test(req.headers["accept-encoding"] || "")) { let z = mem.get(abs); if (!z || z.tag !== tag) { z = { tag, buf: gzipSync(buf) }; mem.set(abs, z); } buf = z.buf; h["content-encoding"] = "gzip"; h.vary = "Accept-Encoding"; }
      res.writeHead(200, h); res.end(buf);
    } catch { res.writeHead(404, { "content-type": "text/plain" }); res.end("Not found"); }
  }

  const server = http.createServer(async (req, res) => {
    stats.requests++;
    const url = new URL(req.url, "http://x"), ip = req.socket.remoteAddress || "?";
    try {
      // staging aid: with the cookie sk_static=1 the service answers like the plain static live host (no API at all)
      if (url.pathname.startsWith("/api/") && /(?:^|;\s*)sk_static=1/.test(req.headers.cookie || "")) { res.writeHead(404, { "content-type": "text/html" }); return res.end("<h1>404</h1>"); }
      if (url.pathname === "/api/hub" || url.pathname === "/api/hub/act") return await hub.handle(req, res, url, send, readJson);
      if (url.pathname.startsWith("/api/")) return await api(req, res, url, ip);
      if (url.pathname.startsWith("/sso/")) return sso(req, res, url);
      // staging aid: a stand-in learning service (staging/learn-mock.mjs) for designing the signed-in Learn pages on localhost
      if (url.pathname.startsWith("/staging/learn/")) return learnMock.handle(req, res, url, send);
      if (url.pathname === "/staging/learn-mock") { const as = ["student", "teacher", "parent"].includes(url.searchParams.get("as")) ? url.searchParams.get("as") : "student"; res.writeHead(200, { "content-type": "text/html", "cache-control": "no-store" }); return res.end(`<!doctype html><meta charset="utf-8"><title>Mock sign-in</title><script src="/staging/learn-mock.js?as=${as}"></script>`); }
      if (url.pathname === "/staging/learn-mock.js") { const as = url.searchParams.get("as"); res.writeHead(200, { "content-type": "text/javascript", "cache-control": "no-store" }); return res.end(`try{sessionStorage.setItem("skilido.learnmock","1");localStorage.removeItem("skilido.lt");sessionStorage.setItem("skilido.lt","mock-${as}");}catch(e){}location.replace("/#/${as === "teacher" ? "ayati" : "learn"}");`); }
      // staging aid: one click signs in the synthetic family Neha Sharma (FLY + Club linked) to try the in-place ecosystems
      if (url.pathname === "/staging/quick-signin") {
        const contact = "9000000101", code = "000000", fake = { headers: {} };
        otps.set(contact, { hash: sha(contact + code), exp: Date.now() + 10 * MIN, tries: 0 });
        const [st, , ex] = await H["POST /api/id/verify"](fake, null, { contact, code }, "staging");
        if (st !== 200) return send(res, st, { error: "quick_signin_failed" });
        const s = sessions.get(/sk_sid=([\w-]+)/.exec(ex.cookie)[1]), p = persons.get(s.person), PINS = { fly: "246810", club: "135790" }, MY_PIN = "482913";
        if (p.pin) await H["POST /api/id/unlock"](fake, s, { pin: MY_PIN });
        for (const f of s.found || []) if (f.state === "ask") await H["POST /api/id/link"](fake, s, { i: s.found.indexOf(f), pin: PINS[f.sys] });
        if (!p.consents.length) await H["POST /api/id/consent"](fake, s, { version: CONSENT_VERSION, items: Object.fromEntries(CONSENT_ITEMS.map((k) => [k, true])) });
        if (!p.pin) await H["POST /api/id/pin"](fake, s, { pin: MY_PIN });
        res.writeHead(302, { location: "/#/home", "set-cookie": ex.cookie, "cache-control": "no-store" }); return res.end();
      }
      if (url.pathname === "/staging/outbox") { const c = normContact(url.searchParams.get("contact")); return send(res, 200, { code: (c && outbox.get(c.value)) || null }); }
      if (url.pathname === "/staging/stats") return send(res, 200, { ...stats, persons: persons.size, sessions: sessions.size, flyCalls: fly.calls.n, clubCalls: club.calls.n, fly: fly._count(), club: club._count(), audit: audit.length });
      if (url.pathname === "/staging/audit") { if (req.headers["x-staging-admin"] !== ADMIN_KEY) return send(res, 403, { error: "forbidden" }); return send(res, 200, audit.slice(-200)); }
      if (url.pathname === "/staging/review") {      // the school office confirming a parent the roster could not
        if (req.headers["x-staging-admin"] !== ADMIN_KEY) return send(res, 403, { error: "forbidden" });
        const r = reviews.get(url.searchParams.get("id")) || [...reviews.values()].find((x) => x.status === "pending"); if (!r) return send(res, 404, { error: "none" });
        const p = persons.get(r.person), st = fly.reviewInfo(r.token), mobile = p.contacts.find((c) => /^\d{10}$/.test(c));
        if (url.searchParams.get("decision") !== "approve") { r.status = "rejected"; log("review_rejected", p.id); return send(res, 200, { status: "rejected" }); }
        const g = await fly.ensureGuardian(mobile, p.name || "Parent", st.id); if (g.error) return send(res, 409, g);
        addLink(p, "fly", { ref: g.ref, role: "guardian" }, "school-office"); addFlyChild(p, st, "school-office"); r.status = "approved";
        return send(res, 200, { status: "approved" });
      }
      return await file(req, res, url);
    } catch (e) { console.error(e); if (!res.headersSent) send(res, 500, { error: "server_error", message: "Something went wrong. Please try again." }); }
  });
  server.keepAliveTimeout = 65e3;
  setInterval(() => { const now = Date.now(); for (const [k, s] of sessions) if (s.exp < now || (!s.keep && s.idle < now)) sessions.delete(k); for (const [k, t] of tickets) if (t.exp < now) tickets.delete(k); for (const [k, o] of otps) if (o.exp < now) otps.delete(k); for (const [k, r] of rate) if (r.reset < now) rate.delete(k); }, MIN).unref();
  return { server, hub, _state: { persons, sessions, audit, fly, club } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { server } = await createApp();
  server.listen(PORT, () => console.log(`Skilido One staging · http://localhost:${PORT}  (synthetic data only${LOAD ? ", LOADTEST limits" : ""})`));
}
