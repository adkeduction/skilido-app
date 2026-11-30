/* STAGING ONLY. In-memory stand-ins for the FLY and Icons Family Club backends.
 * Synthetic people only (mobiles 90000001xx never belong to real users). Nothing here talks to a live system.
 * Each adapter exposes the SAME small surface the real platforms would add as one signed edge function
 * ("option 2b" in the architecture note): lookup by verified contact, prove a PIN, match a roster row,
 * issue a session for one linked user. Swapping these for the real functions needs no change in identity.mjs.
 */
import { scrypt, randomBytes, timingSafeEqual, randomUUID } from "node:crypto";
import { promisify } from "node:util";
const scryptA = promisify(scrypt);

export async function hashPin(pin, salt = randomBytes(12).toString("hex")) {
  const key = await scryptA(String(pin), salt, 32, { N: 4096, r: 8, p: 1 });
  return `${salt}:${key.toString("hex")}`;
}
export async function checkPin(pin, stored) {
  const [salt, hex] = String(stored).split(":");
  const key = await scryptA(String(pin), salt, 32, { N: 4096, r: 8, p: 1 });
  const want = Buffer.from(hex, "hex");
  return want.length === key.length && timingSafeEqual(want, key);
}

const LOCK_TRIES = 5, LOCK_MS = 15 * 60e3;
function lockable(store) {   // per-account wrong-PIN lockout, same rule both live platforms use
  return {
    locked(id) { const l = store.get(id); return !!(l && l.until > Date.now()); },
    fail(id) { const l = store.get(id) || { n: 0, until: 0 }; l.n++; if (l.n >= LOCK_TRIES) { l.until = Date.now() + LOCK_MS; l.n = 0; } store.set(id, l); },
    clear(id) { store.delete(id); },
  };
}

/* ---------------- FLY ---------------- */
export async function makeFly() {
  const schools = { ACD: { id: "ACD", name: "Accord Demo School", city: "Tirupati" }, GID: { id: "GID", name: "Global Icons Demo School", city: "Tirupati" } };
  const classes = { ACD5A: { code: "ACD5A", school: "ACD", label: "Grade 5 A", teacher: "Ms. Priya" }, ACD2B: { code: "ACD2B", school: "ACD", label: "Grade 2 B", teacher: "Ms. Kavya" }, GID6A: { code: "GID6A", school: "GID", label: "Grade 6 A", teacher: "Mr. Arun" } };
  // roster rows as a school upload would create them. parentMobile is present only where the school supplied one.
  const students = new Map([
    ["AC1042", { id: "AC1042", name: "Aarav Sharma", cls: "ACD5A", parentMobile: "9000000101", leap: 62, stars: 148, company: "Daisy Candles Co.", role: "CMO", skills: { Communication: [2, 3], Confidence: [3, 4], "Critical Thinking": [3, 3], "Problem-Solving": [2, 2] }, badges: ["Confident Speaker", "Water Saver", "3L Performer", "Problem Spotter"] }],
    ["AC0718", { id: "AC0718", name: "Diya Sharma", cls: "ACD2B", parentMobile: "9000000101", leap: 35, stars: 64, company: "Bunny Clips", role: "CEO", skills: { Communication: [2, 2], Confidence: [1, 2], "Critical Thinking": [1, 2], "Problem-Solving": [1, 1] }, badges: ["3L Performer"] }],
    ["AC2001", { id: "AC2001", name: "Kabir Menon", cls: "ACD5A", parentMobile: "9000000104", leap: 20, stars: 30, company: "Paper Planes", role: "CFO", skills: { Communication: [1, 2], Confidence: [2, 2], "Critical Thinking": [2, 3], "Problem-Solving": [1, 2] }, badges: [] }],
    ["AC3001", { id: "AC3001", name: "Ishaan Rao", cls: "ACD5A", parentMobile: null, leap: 48, stars: 90, company: "Green Sprouts", role: "CEO", skills: { Communication: [2, 3], Confidence: [2, 3], "Critical Thinking": [2, 2], "Problem-Solving": [2, 3] }, badges: ["Problem Spotter"] }],
    ["GI6007", { id: "GI6007", name: "Tara Iyer", cls: "GID6A", parentMobile: "9000000102", leap: 71, stars: 210, company: "Glowbar", role: "CPO", skills: { Communication: [3, 4], Confidence: [3, 3], "Critical Thinking": [3, 4], "Problem-Solving": [3, 3] }, badges: ["Confident Speaker", "First Venture"] }],
    ["GI6011", { id: "GI6011", name: "Anaya Bose", cls: "GID6A", parentMobile: "9000000109", leap: 55, stars: 120, company: "Glowbar", role: "CMO", skills: { Communication: [2, 3], Confidence: [2, 3], "Critical Thinking": [2, 2], "Problem-Solving": [2, 3] }, badges: [] }],
  ]);
  const accounts = new Map();   // FLY auth users: guardians, teachers, B2C families
  const guardianLinks = [];     // { guardian, student } max two guardians per child (live rule)
  const add = async (a) => { accounts.set(a.id, { ...a, pin: a.pin ? await hashPin(a.pin) : null }); };
  await add({ id: "fly-g-neha", role: "guardian", name: "Neha Sharma", mobile: "9000000101", pin: "246810" });
  await add({ id: "fly-g-ravi", role: "guardian", name: "Ravi Iyer", mobile: "9000000102", pin: "112233" });
  await add({ id: "fly-t-lakshmi", role: "teacher", name: "Lakshmi Rao", mobile: "9000000108", pin: "654321", school: "ACD", cls: "ACD5A" });
  await add({ id: "fly-g-lakshmi", role: "guardian", name: "Lakshmi Rao", mobile: "9000000108", pin: "654321" });
  guardianLinks.push({ guardian: "fly-g-neha", student: "AC1042" }, { guardian: "fly-g-neha", student: "AC0718" }, { guardian: "fly-g-ravi", student: "GI6007" }, { guardian: "fly-g-lakshmi", student: "GI6011" });
  const locks = lockable(new Map()), rosterTries = new Map();
  const pub = (s) => { const c = classes[s.cls]; return { id: s.id, name: s.name, first: s.name.split(" ")[0], cls: c.label, classCode: c.code, schoolId: c.school, school: schools[c.school].name, city: schools[c.school].city, teacher: c.teacher }; };
  const calls = { n: 0 };
  return {
    name: "fly", calls,
    // server-to-server, only ever called for a contact the identity service has verified with a code
    findByContact(mobile) { calls.n++; return [...accounts.values()].filter((a) => a.mobile === mobile).map((a) => ({ ref: a.id, role: a.role, label: a.role === "guardian" ? `Parent · ${guardianLinks.filter((l) => l.guardian === a.id).length} child(ren)` : a.role === "teacher" ? `Teacher · ${classes[a.cls].label}` : "Skilido family" })); },
    async provePin(ref, pin) { calls.n++; const a = accounts.get(ref); if (!a || !a.pin) return { ok: false }; if (locks.locked(ref)) return { ok: false, locked: true }; if (await checkPin(pin, a.pin)) { locks.clear(ref); return { ok: true }; } locks.fail(ref); return { ok: false, locked: locks.locked(ref) }; },
    childrenOf(ref) { calls.n++; return guardianLinks.filter((l) => l.guardian === ref).map((l) => pub(students.get(l.student))); },
    /* Roster match. Class code + Student ID alone NEVER returns a record: the verified mobile must equal the
       parent mobile the school uploaded. No mobile on file -> "review" (school office approves). Wrong pair and
       wrong mobile give the same answer, and tries are counted per verified contact. */
    matchRoster(mobile, classCode, studentId) {
      calls.n++;
      const t = rosterTries.get(mobile) || { n: 0, until: 0 };
      if (t.until > Date.now()) return { status: "locked" };
      const s = students.get(String(studentId).toUpperCase());
      const okPair = s && s.cls === String(classCode).toUpperCase();
      if (okPair && s.parentMobile === mobile) { rosterTries.delete(mobile); return { status: "match", student: pub(s) }; }
      if (okPair && !s.parentMobile) return { status: "review", token: s.id };   // nothing about the child is returned
      t.n++; if (t.n >= LOCK_TRIES) { t.until = Date.now() + LOCK_MS; t.n = 0; } rosterTries.set(mobile, t);
      return { status: t.until > Date.now() ? "locked" : "nomatch" };
    },
    // ADDITIVE write (needs owner approval before it exists on live FLY): create the guardian + link, never edits a student row
    async ensureGuardian(mobile, name, studentId) {
      calls.n++;
      let g = [...accounts.values()].find((a) => a.mobile === mobile && a.role === "guardian");
      if (!g) { g = { id: `fly-g-${randomUUID().slice(0, 8)}`, role: "guardian", name, mobile, pin: null }; accounts.set(g.id, g); }
      if (guardianLinks.some((l) => l.guardian === g.id && l.student === studentId)) return { ref: g.id, created: false };
      if (guardianLinks.filter((l) => l.student === studentId).length >= 2) return { error: "two_guardians" };
      guardianLinks.push({ guardian: g.id, student: studentId });
      return { ref: g.id, created: true };
    },
    async createFamily(mobile, name) { calls.n++; let a = [...accounts.values()].find((x) => x.mobile === mobile && x.role === "family"); if (a) return { ref: a.id, created: false }; a = { id: `fly-f-${randomUUID().slice(0, 8)}`, role: "family", name, mobile, pin: null }; accounts.set(a.id, a); return { ref: a.id, created: true }; },
    reviewInfo(token) { const s = students.get(token); return s ? pub(s) : null; },
    growth(ref, studentId) { calls.n++; if (!guardianLinks.some((l) => l.guardian === ref && l.student === studentId)) return null; const s = students.get(studentId); return { leap: s.leap, stars: s.stars, company: s.company, role: s.role, skills: s.skills, badges: s.badges }; },
    school(ref, studentId) { calls.n++; if (!guardianLinks.some((l) => l.guardian === ref && l.student === studentId)) return null; const p = pub(students.get(studentId)); return { ...p, notices: [{ t: "LEAP Sales Day", d: "Sat 13 Dec · school courtyard" }, { t: "Term 2 skill review", d: "12 Feb · with " + p.teacher }], attendance: 96, nextPtm: "Sat 20 Dec · 10:30 AM" }; },
    account(ref) { const a = accounts.get(ref); return a ? { ref: a.id, role: a.role, name: a.name } : null; },
    _count() { return { accounts: accounts.size, links: guardianLinks.length, students: students.size }; },
  };
}

/* ---------------- Icons Family Club ---------------- */
export async function makeClub() {
  const members = new Map(), locks = lockable(new Map()), calls = { n: 0 };
  const add = async (m) => { members.set(m.id, { ...m, pin: m.pin ? await hashPin(m.pin) : null }); };
  await add({ id: "club-neha", name: "Neha Sharma", mobile: "9000000101", pin: "135790", card: "Gold", roles: ["parent"], points: 420, children: [{ name: "Aarav", grade: 5, points: 260 }, { name: "Diya", grade: 2, points: 160 }] });
  await add({ id: "club-meera", name: "Meera Nair", mobile: "9000000103", pin: "445566", card: "Explore", roles: ["parent"], points: 90, children: [{ name: "Rohan", grade: 4, points: 90 }] });
  await add({ id: "club-lakshmi", name: "Lakshmi Rao", mobile: "9000000108", pin: "654321", card: "Blue", roles: ["teacher"], points: 0, children: [] });
  // the same mobile registered twice in the Club (a real-world duplicate): both stay, the person picks one
  await add({ id: "club-dup-a", name: "Farah Khan", mobile: "9000000107", pin: "777111", card: "Green", roles: ["parent"], points: 40, children: [{ name: "Zoya", grade: 3, points: 40 }] });
  await add({ id: "club-dup-b", name: "Farah K", mobile: "9000000107", pin: "777222", card: "Explore", roles: ["parent"], points: 0, children: [] });
  return {
    name: "club", calls,
    findByContact(mobile) { calls.n++; return [...members.values()].filter((m) => m.mobile === mobile).map((m) => ({ ref: m.id, role: m.roles[0], label: `${m.card} card · ${m.roles[0] === "teacher" ? "Ayati Academy" : "family membership"}` })); },
    async provePin(ref, pin) { calls.n++; const m = members.get(ref); if (!m || !m.pin) return { ok: false }; if (locks.locked(ref)) return { ok: false, locked: true }; if (await checkPin(pin, m.pin)) { locks.clear(ref); return { ok: true }; } locks.fail(ref); return { ok: false, locked: locks.locked(ref) }; },
    async createMember(mobile, name, children) { calls.n++; let m = [...members.values()].find((x) => x.mobile === mobile); if (m) return { ref: m.id, created: false }; m = { id: `club-${randomUUID().slice(0, 8)}`, name, mobile, pin: null, card: "Explore", roles: ["parent"], points: 0, children: children.map((c) => ({ name: c.name, grade: c.grade, points: 0 })) }; members.set(m.id, m); return { ref: m.id, created: true }; },
    membership(ref) { calls.n++; const m = members.get(ref); return m ? { card: m.card, points: m.points, roles: m.roles, children: m.children } : null; },
    account(ref) { const m = members.get(ref); return m ? { ref: m.id, role: m.roles[0], name: m.name } : null; },
    _count() { return { members: members.size }; },
  };
}
