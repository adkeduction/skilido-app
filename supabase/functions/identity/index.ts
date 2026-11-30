// Skilido One identity service (Supabase Edge Function, verify_jwt OFF: it does its own session checks).
// Same rules as staging/server.mjs, with Postgres instead of memory. FLY and the Club are STAND-IN tables
// (standin_*) holding synthetic people until the real platform connectors are approved.
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const ORIGINS = ["https://one.skilido.com", "http://localhost:4321", "http://localhost:4322"];
const CONSENT_VERSION = "skilido-family-2026-11", CONSENT_ITEMS = ["guardian", "learning", "supervision", "data", "withdraw"];
const WEAK = new Set(["000000", "111111", "123456", "654321", "121212", "112233", "999999", "123123"]);
const SYMS = ["initial", "star", "rocket", "book", "bulb", "mic", "heart", "sparkle"];
const MIN = 60_000, enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const unhex = (h: string) => new Uint8Array(h.match(/../g)!.map((x) => parseInt(x, 16)));
let KEY: CryptoKey | null = null;
async function sha(s: string) {   // keyed hash; the key never leaves the function
  KEY ??= await crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", enc.encode("sk-identity:" + Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"))), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", KEY, enc.encode(s)));
}
async function pbk(pin: string, salt: Uint8Array) { const k = await crypto.subtle.importKey("raw", enc.encode(pin), "PBKDF2", false, ["deriveBits"]); return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" }, k, 256)); }
const hashPin = async (pin: string) => { const salt = crypto.getRandomValues(new Uint8Array(12)); return `pbkdf2$100000$${hex(salt.buffer)}$${await pbk(pin, salt)}`; };
const checkPin = async (pin: string, stored: string | null) => { if (!stored) return false; const [, , salt, want] = stored.split("$"); const got = await pbk(String(pin), unhex(salt)); let d = got.length ^ want.length; for (let i = 0; i < got.length; i++) d |= got.charCodeAt(i) ^ (want.charCodeAt(i) || 0); return d === 0; };
const token = () => hex(crypto.getRandomValues(new Uint8Array(32)).buffer);
const normContact = (v: unknown) => { const s = String(v ?? "").trim().toLowerCase(), d = s.replace(/[\s-]/g, "").replace(/^\+?91(?=[6-9]\d{9}$)/, ""); if (/^[6-9]\d{9}$/.test(d)) return { kind: "mobile", value: d }; if (/^[^\s@]{1,64}@[^\s@]+\.[a-z]{2,}$/.test(s) && s.length <= 120) return { kind: "email", value: s }; return null; };
const cleanName = (v: unknown) => String(v ?? "").replace(/[<>"'`\\]/g, "").replace(/\s+/g, " ").trim().slice(0, 60);
const mask = (c: string) => c.includes("@") ? c.replace(/^(.).*(@.*)$/, "$1•••$2") : `•••••• ${c.slice(-4)}`;
const log = (type: string, person: string | null, detail: Record<string, unknown> = {}) => db.from("sk_audit").insert({ type, person_id: person, detail });
const hit = async (key: string, max: number, secs: number) => (await db.rpc("sk_hit", { p_key: key, p_max: max, p_window_seconds: secs })).data === true;
const iso = (ms: number) => new Date(Date.now() + ms).toISOString();

/* ---------- platform stand-ins (same five calls the real connectors will expose) ---------- */
type Acc = { ref: string; role: string; label: string };
const pubStudent = (s: any) => ({ id: s.id, name: s.name, first: s.name.split(" ")[0], cls: s.class_label, schoolId: s.school_id, school: s.school, teacher: s.teacher });
async function provePin(table: string, ref: string, pin: string) {
  const { data: a } = await db.from(table).select("pin_hash,fail,locked_until").eq("id", ref).maybeSingle();
  if (!a || !a.pin_hash) return { ok: false, locked: false };
  if (a.locked_until && new Date(a.locked_until) > new Date()) return { ok: false, locked: true };
  if (await checkPin(pin, a.pin_hash)) { await db.from(table).update({ fail: 0, locked_until: null }).eq("id", ref); return { ok: true, locked: false }; }
  const locked = a.fail + 1 >= 5; await db.from(table).update({ fail: locked ? 0 : a.fail + 1, locked_until: locked ? iso(15 * MIN) : null }).eq("id", ref);
  return { ok: false, locked };
}
const fly = {
  async find(mobile: string): Promise<Acc[]> { const { data } = await db.from("standin_fly_account").select("id,role,cls").eq("mobile", mobile); return (data ?? []).map((a) => ({ ref: a.id, role: a.role, label: a.role === "guardian" ? "Parent account" : a.role === "teacher" ? `Teacher · ${a.cls ?? ""}` : "Skilido family" })); },
  prove: (ref: string, pin: string) => provePin("standin_fly_account", ref, pin),
  async childrenOf(ref: string) { const { data } = await db.from("standin_fly_guardian_link").select("student, standin_fly_student(*)").eq("guardian", ref); return (data ?? []).map((l: any) => pubStudent(l.standin_fly_student)); },
  async matchRoster(mobile: string, classCode: string, studentId: string) {
    const { data: r } = await db.from("sk_rate").select("n,reset_at").eq("key", "roster:" + mobile).maybeSingle();
    if (r && r.n >= 5 && new Date(r.reset_at) > new Date()) return { status: "locked" };
    const { data: s } = await db.from("standin_fly_student").select("*").eq("id", studentId.toUpperCase()).maybeSingle();
    const pair = s && s.class_code === classCode.toUpperCase();
    if (pair && s.parent_mobile === mobile) return { status: "match", student: pubStudent(s) };
    if (pair && !s.parent_mobile) return { status: "review", token: s.id };
    return { status: (await hit("roster:" + mobile, 4, 900)) ? "locked" : "nomatch" };
  },
  async ensureGuardian(mobile: string, name: string, studentId: string) {
    let { data: g } = await db.from("standin_fly_account").select("id").eq("mobile", mobile).eq("role", "guardian").maybeSingle();
    if (!g) { g = { id: "fly-g-" + token().slice(0, 8) }; await db.from("standin_fly_account").insert({ id: g.id, role: "guardian", name, mobile }); }
    const { data: links } = await db.from("standin_fly_guardian_link").select("guardian").eq("student", studentId);
    if ((links ?? []).some((l) => l.guardian === g!.id)) return { ref: g.id };
    if ((links ?? []).length >= 2) return { error: "two_guardians" };
    await db.from("standin_fly_guardian_link").insert({ guardian: g.id, student: studentId }); return { ref: g.id };
  },
  async createFamily(mobile: string, name: string) { const { data: a } = await db.from("standin_fly_account").select("id").eq("mobile", mobile).eq("role", "family").maybeSingle(); if (a) return { ref: a.id, created: false }; const id = "fly-f-" + token().slice(0, 8); await db.from("standin_fly_account").insert({ id, role: "family", name, mobile }); return { ref: id, created: true }; },
  async linked(ref: string, studentId: string) { const { data } = await db.from("standin_fly_guardian_link").select("student, standin_fly_student(*)").eq("guardian", ref).eq("student", studentId).maybeSingle(); return data ? (data as any).standin_fly_student : null; },
  async account(ref: string) { const { data } = await db.from("standin_fly_account").select("name,role").eq("id", ref).maybeSingle(); return data; },
};
const club = {
  async find(mobile: string): Promise<Acc[]> { const { data } = await db.from("standin_club_member").select("id,role,card").eq("mobile", mobile); return (data ?? []).map((m) => ({ ref: m.id, role: m.role, label: `${m.card} card · ${m.role === "teacher" ? "Ayati Academy" : "family membership"}` })); },
  prove: (ref: string, pin: string) => provePin("standin_club_member", ref, pin),
  async createMember(mobile: string, name: string, children: { name: string; grade: number }[]) { const { data: m } = await db.from("standin_club_member").select("id").eq("mobile", mobile).limit(1).maybeSingle(); if (m) return { ref: m.id, created: false }; const id = "club-" + token().slice(0, 8); await db.from("standin_club_member").insert({ id, name, mobile, card: "Explore", role: "parent", children: children.map((c) => ({ ...c, points: 0 })) }); return { ref: id, created: true }; },
  async membership(ref: string) { const { data } = await db.from("standin_club_member").select("card,points,role,children,name").eq("id", ref).maybeSingle(); return data; },
};
const P: Record<string, any> = { fly, club };

/* ---------- person ---------- */
async function load(id: string) {
  const [p, links, children, consents, reviews] = await Promise.all([
    db.from("sk_person").select("*").eq("id", id).single(), db.from("sk_account_link").select("*").eq("person_id", id).order("created_at"),
    db.from("sk_child").select("*").eq("person_id", id).order("created_at"), db.from("sk_consent").select("id", { count: "exact", head: true }).eq("person_id", id),
    db.from("sk_review").select("id", { count: "exact", head: true }).eq("person_id", id).eq("status", "pending")]);
  return { ...p.data, links: links.data ?? [], children: children.data ?? [], consents: consents.count ?? 0, reviews: reviews.count ?? 0 } as any;
}
const linkOf = (p: any, sys: string, role?: string) => p.links.find((l: any) => l.sys === sys && (!role || l.role === role));
async function addLink(p: any, sys: string, acc: { ref: string; role: string }, how: string) {
  if (p.links.some((l: any) => l.sys === sys && l.ref === acc.ref)) return "ok";
  const { error } = await db.from("sk_account_link").insert({ person_id: p.id, sys, ref: acc.ref, role: acc.role, how });
  if (error) return "conflict";                    // unique (sys, ref): already linked to another identity
  p.links.push({ sys, ref: acc.ref, role: acc.role, how }); await log("account_linked", p.id, { sys, how, role: acc.role }); return "ok";
}
async function addFlyChild(p: any, st: any, how: string) {
  if (p.children.some((c: any) => c.fly_id === st.id)) return false;
  const own = p.children.find((c: any) => c.kind === "b2c" && c.name.split(" ")[0].toLowerCase() === st.first.toLowerCase());
  const row = { kind: "fly", fly_id: st.id, name: st.name, cls: st.cls, school: st.school, school_id: st.schoolId };
  if (own) { await db.from("sk_child").update({ ...row, upgraded_from: "b2c" }).eq("id", own.id); Object.assign(own, row, { upgraded_from: "b2c" }); }
  else { const { data } = await db.from("sk_child").insert({ person_id: p.id, ...row }).select().single(); p.children.push(data); }
  await db.from("sk_person").update({ ecosystem: "b2b" }).eq("id", p.id); p.ecosystem = "b2b"; await log("child_linked", p.id, { how }); return true;
}
const ents = (p: any) => { const school = p.ecosystem === "b2b" && p.children.some((c: any) => c.kind === "fly"); return { fly: !!linkOf(p, "fly"), club: !!linkOf(p, "club"), passport: true, growth: true, mySchool: school, schoolFeatures: school ? ["notices", "ptm", "attendance", "class-progress"] : [], flyScope: school ? "school" : "open" }; };
const stage = (s: any, p: any) => p.pin_hash && !s.is_full ? "unlock" : (s.found ?? []).some((f: any) => f.state === "ask") ? "confirm" : !p.ecosystem ? "path" : !p.consents ? "consent" : !p.pin_hash ? "pin" : "done";
function view(s: any, p: any, extra: Record<string, unknown> = {}) {
  const st = stage(s, p), base: any = { stage: st, contact: mask(s.contact), contactKind: s.kind, found: (s.found ?? []).map((f: any, i: number) => ({ i, sys: f.sys, label: f.label, role: f.role, state: f.state })), ...extra };
  if (!["done", "pin", "path", "consent"].includes(st)) return base;
  return { ...base, consentVersion: CONSENT_VERSION, entitlements: st === "done" ? ents(p) : null, person: { id: p.id, name: p.name, ecosystem: p.ecosystem, reviews: p.reviews, links: p.links.map((l: any) => ({ sys: l.sys, role: l.role, how: l.how })), children: p.children.map((c: any) => ({ id: c.id, name: c.name, kind: c.kind, cls: c.cls || (c.grade ? `Grade ${c.grade}` : ""), school: c.school, upgradedFrom: c.upgraded_from, avatar: c.avatar })) } };
}
const consentOk = (c: any) => c && c.version === CONSENT_VERSION && CONSENT_ITEMS.every((k) => c.items && c.items[k] === true);
const saveFound = (s: any) => db.from("sk_session").update({ found: s.found }).eq("token_hash", s.token_hash);

/* ---------- handlers ---------- */
type H = (s: any, b: any, ip: string, q: URLSearchParams) => Promise<[number, unknown]>;
const routes: Record<string, H> = {
  "POST /id/start": async (_s, b, ip) => {
    const c = normContact(b.contact); if (!c) return [400, { error: "invalid_contact", message: "Enter a 10-digit mobile number or an email address." }];
    if (await hit("ip:start:" + ip, 20, 600)) return [429, { error: "slow_down", message: "Too many attempts from this network. Try again in a few minutes." }];
    if (await hit("otp:" + c.value, 5, 3600)) return [429, { error: "slow_down", message: "Too many codes requested for this contact. Try again in an hour." }];
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0");
    await db.from("sk_otp").upsert({ contact: c.value, code_hash: await sha(c.value + code), expires_at: iso(10 * MIN), tries: 0 });
    // No SMS or email provider is connected yet. Test numbers (90000001xx) can read their code at /staging/outbox; nobody else can sign in.
    if (/^90000001\d\d$/.test(c.value)) await db.from("sk_rate").upsert({ key: "outbox:" + c.value, n: +code, reset_at: iso(10 * MIN) });
    await log("otp_sent", null, { kind: c.kind });
    return [200, { ok: true, channel: c.kind, sentTo: mask(c.value), ttl: 600 }];
  },
  "GET /staging/outbox": async (_s, _b, _ip, q) => { const c = normContact(q.get("contact")); if (!c || !/^90000001\d\d$/.test(c.value)) return [200, { code: null }]; const { data } = await db.from("sk_rate").select("n,reset_at").eq("key", "outbox:" + c.value).maybeSingle(); return [200, { code: data && new Date(data.reset_at) > new Date() ? String(data.n).padStart(6, "0") : null }]; },
  "POST /id/verify": async (_s, b, ip) => {
    const c = normContact(b.contact), bad: [number, unknown] = [401, { error: "bad_code", message: "That code is wrong or has expired." }];
    if (await hit("ip:verify:" + ip, 40, 600)) return [429, { error: "slow_down", message: "Too many attempts. Try again in a few minutes." }];
    if (!c || !/^\d{6}$/.test(String(b.code))) return bad;
    const { data: o } = await db.from("sk_otp").select("*").eq("contact", c.value).maybeSingle();
    if (!o || new Date(o.expires_at) < new Date()) return bad;
    if (o.tries >= 5) { await db.from("sk_otp").delete().eq("contact", c.value); return bad; }
    if (o.code_hash !== await sha(c.value + b.code)) { await db.from("sk_otp").update({ tries: o.tries + 1 }).eq("contact", c.value); return bad; }
    await Promise.all([db.from("sk_otp").delete().eq("contact", c.value), db.from("sk_rate").delete().eq("key", "outbox:" + c.value)]);
    let { data: ct } = await db.from("sk_contact").select("person_id").eq("value", c.value).maybeSingle();
    if (!ct) { const { data: np } = await db.from("sk_person").insert({}).select("id").single(); await db.from("sk_contact").insert({ value: c.value, kind: c.kind, person_id: np!.id }); ct = { person_id: np!.id }; await log("person_created", np!.id); }
    const p = await load(ct.person_id), tk = token(), keep = !!b.keep;
    let found: any[] = [];
    if (!p.pin_hash && c.kind === "mobile") { const [f, k] = await Promise.all([fly.find(c.value), club.find(c.value)]); found = [...f.map((x) => ({ sys: "fly", ...x })), ...k.map((x) => ({ sys: "club", ...x }))].map((x) => ({ ...x, state: p.links.some((l: any) => l.sys === x.sys && l.ref === x.ref) ? "linked" : "ask" })); }
    const s = { token_hash: await sha(tk), person_id: p.id, contact: c.value, kind: c.kind, is_full: false, keep, found, expires_at: iso((keep ? 30 * 24 * 60 : 12 * 60) * MIN), idle_at: iso(30 * MIN) };
    await db.from("sk_session").insert(s); await log("contact_verified", p.id, { kind: c.kind, found: found.length });
    return [200, view(s, p, { token: tk })];
  },
  "POST /id/unlock": async (s, b) => {
    const p = await load(s.person_id); if (!p.pin_hash) return [409, { error: "no_pin" }];
    if (p.pin_locked_until && new Date(p.pin_locked_until) > new Date()) return [423, { error: "locked", message: "Too many wrong PINs. Try again in 15 minutes." }];
    if (!/^\d{6}$/.test(String(b.pin)) || !(await checkPin(b.pin, p.pin_hash))) { const lock = p.pin_fail + 1 >= 5; await db.from("sk_person").update({ pin_fail: lock ? 0 : p.pin_fail + 1, pin_locked_until: lock ? iso(15 * MIN) : null }).eq("id", p.id); return [401, { error: "bad_pin", message: "That PIN is not right." }]; }
    await Promise.all([db.from("sk_person").update({ pin_fail: 0, pin_locked_until: null }).eq("id", p.id), db.from("sk_session").update({ is_full: true }).eq("token_hash", s.token_hash)]); s.is_full = true;
    return [200, view(s, p)];
  },
  "POST /id/link": async (s, b) => {
    const p = await load(s.person_id), f = (s.found ?? [])[b.i]; if (!f || f.state !== "ask") return [400, { error: "nothing_to_link" }];
    if (b.skip) { f.state = "skipped"; await saveFound(s); return [200, view(s, p)]; }
    const r = await P[f.sys].prove(f.ref, String(b.pin ?? ""));
    if (!r.ok) { await log("link_refused", p.id, { sys: f.sys, locked: r.locked }); return [r.locked ? 423 : 401, { error: r.locked ? "locked" : "bad_pin", message: r.locked ? "Too many wrong tries. That account is locked for 15 minutes." : "That PIN does not match this account." }]; }
    if (await addLink(p, f.sys, f, "pin") === "conflict") { f.state = "conflict"; await saveFound(s); return [409, { error: "already_linked", message: "This account is already linked to another Skilido identity." }]; }
    f.state = "linked"; await saveFound(s);
    if (!p.name) { const a = f.sys === "fly" ? await fly.account(f.ref) : await club.membership(f.ref); if (a) { p.name = a.name; await db.from("sk_person").update({ name: a.name }).eq("id", p.id); } }
    if (f.sys === "fly" && f.role === "guardian") for (const st of await fly.childrenOf(f.ref)) await addFlyChild(p, st, "existing-fly-link");
    const eco = f.sys === "club" && !p.ecosystem && !s.found.some((x: any) => x.sys === "fly" && x.state === "ask") ? "b2c" : f.sys === "fly" && f.role !== "guardian" && !p.ecosystem ? "b2b" : null;
    if (eco) { p.ecosystem = eco; await db.from("sk_person").update({ ecosystem: eco }).eq("id", p.id); }
    return [200, view(s, p)];
  },
  "POST /id/child": async (s, b) => {
    const p = await load(s.person_id);
    if (s.kind !== "mobile") return [400, { error: "need_mobile", message: "Partner-school verification needs the parent mobile number the school has on record." }];
    if (!/^[A-Za-z0-9]{4,8}$/.test(String(b.classCode)) || !/^[A-Za-z0-9]{4,12}$/.test(String(b.studentId))) return [400, { error: "invalid", message: "Check the class code and Student ID on the school slip." }];
    const r: any = await fly.matchRoster(s.contact, b.classCode, b.studentId), nm = cleanName(b.name);
    if (nm && !p.name) { p.name = nm; await db.from("sk_person").update({ name: nm }).eq("id", p.id); }
    if (r.status === "locked") return [423, { error: "locked", message: "Too many tries. Please wait 15 minutes or ask the school office." }];
    if (r.status === "review") { const { count } = await db.from("sk_review").select("id", { count: "exact", head: true }).eq("person_id", p.id).eq("token", r.token).eq("status", "pending"); if (!count) { await db.from("sk_review").insert({ person_id: p.id, token: r.token, name: p.name }); p.reviews++; await log("review_requested", p.id); } return [202, { status: "review", message: "The school office will confirm you. Nothing about the student is shown until they do.", me: view(s, p) }]; }
    if (r.status !== "match") { await log("child_refused", p.id); return [404, { error: "no_match", message: "We could not verify those details with this mobile number. Check the slip or ask the school office." }]; }
    const g: any = await fly.ensureGuardian(s.contact, p.name || "Parent", r.student.id);
    if (g.error) return [409, { error: "two_guardians", message: "Two parents are already linked to this student. The school office can change that." }];
    if (await addLink(p, "fly", { ref: g.ref, role: "guardian" }, "roster+mobile") === "conflict") return [409, { error: "already_linked", message: "This school record is linked to another Skilido identity." }];
    const added = await addFlyChild(p, r.student, "roster+mobile");
    return [200, { status: added ? "linked" : "already", child: { name: r.student.name, cls: r.student.cls, school: r.student.school }, me: view(s, p) }];
  },
  "POST /id/register": async (s, b) => {
    const p = await load(s.person_id), name = cleanName(b.name), kids = (Array.isArray(b.children) ? b.children.slice(0, 4) : []).map((k: any) => ({ name: cleanName(k.name), grade: +k.grade }));
    if (name.length < 2) return [400, { error: "invalid", field: "name", message: "Enter your full name." }];
    if (!kids.length || kids.some((k: any) => k.name.length < 2 || !(k.grade >= 1 && k.grade <= 12))) return [400, { error: "invalid", field: "children", message: "Add each child's first name and grade (1 to 12)." }];
    if (!consentOk(b.consent)) return [400, { error: "consent_required", message: "Parental consent is needed for every statement." }];
    if (!p.name) { p.name = name; }
    const [f, k] = await Promise.all([fly.createFamily(s.contact, p.name), club.createMember(s.contact, p.name, kids)]);
    if (await addLink(p, "fly", { ref: f.ref, role: "family" }, f.created ? "created" : "existing") === "conflict" || await addLink(p, "club", { ref: k.ref, role: "parent" }, k.created ? "created" : "existing") === "conflict") return [409, { error: "already_linked", message: "This contact already belongs to another Skilido identity." }];
    for (const c of kids) if (!p.children.some((x: any) => x.name.toLowerCase() === c.name.toLowerCase())) { const { data } = await db.from("sk_child").insert({ person_id: p.id, kind: "b2c", name: c.name, grade: c.grade, starter: { activities: 0, stars: 0 } }).select().single(); p.children.push(data); }
    await db.from("sk_consent").insert({ person_id: p.id, version: CONSENT_VERSION, items: CONSENT_ITEMS }); p.consents++;
    if (!p.ecosystem) p.ecosystem = "b2c"; await db.from("sk_person").update({ name: p.name, ecosystem: p.ecosystem }).eq("id", p.id); await log("b2c_registered", p.id, { children: kids.length });
    return [200, view(s, p)];
  },
  "POST /id/consent": async (s, b) => {
    const p = await load(s.person_id); if (!consentOk(b)) return [400, { error: "consent_required", message: "Parental consent is needed for every statement." }];
    await db.from("sk_consent").insert({ person_id: p.id, version: CONSENT_VERSION, items: CONSENT_ITEMS }); p.consents++; await log("consent_recorded", p.id);
    const cl = linkOf(p, "club"); if (cl && !p.children.length) for (const c of ((await club.membership(cl.ref))?.children ?? [])) { const { data } = await db.from("sk_child").insert({ person_id: p.id, kind: "b2c", name: c.name, grade: c.grade, starter: { activities: 0, stars: 0 } }).select().single(); p.children.push(data); }
    return [200, view(s, p)];
  },
  "POST /id/pin": async (s, b) => {
    const p = await load(s.person_id); if (p.pin_hash && !s.is_full) return [403, { error: "locked_session" }];
    if (!p.ecosystem) return [409, { error: "incomplete", message: "Finish setting up first." }];
    if (!p.consents) return [409, { error: "consent_required", message: "Parental consent comes first." }];
    if (!/^\d{6}$/.test(String(b.pin)) || WEAK.has(b.pin)) return [400, { error: "weak_pin", message: "Choose 6 digits that are not a simple pattern." }];
    if (!linkOf(p, "club")) { const k = await club.createMember(s.contact, p.name || "Parent", p.children.map((c: any) => ({ name: c.name.split(" ")[0], grade: c.grade || parseInt(String(c.cls ?? "").replace(/\D/g, ""), 10) || 1 }))); await addLink(p, "club", { ref: k.ref, role: "parent" }, k.created ? "created" : "existing"); }
    if (!linkOf(p, "fly")) { const f = await fly.createFamily(s.contact, p.name || "Parent"); await addLink(p, "fly", { ref: f.ref, role: "family" }, f.created ? "created" : "existing"); }
    p.pin_hash = await hashPin(b.pin); await Promise.all([db.from("sk_person").update({ pin_hash: p.pin_hash }).eq("id", p.id), db.from("sk_session").update({ is_full: true }).eq("token_hash", s.token_hash)]); s.is_full = true; await log("pin_set", p.id);
    return [200, view(s, p)];
  },
  "GET /me": async (s) => [200, view(s, await load(s.person_id))],
  "POST /avatar": async (s, b) => { const p = await load(s.person_id), c = p.children.find((x: any) => x.id === b.child); if (!c) return [403, { error: "forbidden" }]; if (!Number.isInteger(b.t) || b.t < 0 || b.t > 5 || !SYMS.includes(b.s)) return [400, { error: "invalid" }]; c.avatar = { t: b.t, s: b.s }; await db.from("sk_child").update({ avatar: c.avatar }).eq("id", c.id); return [200, view(s, p)]; },
  "GET /passport": async (s, _b, _ip, q) => {
    const p = await load(s.person_id), c = p.children.find((x: any) => x.id === q.get("child")) ?? p.children[0]; if (!c) return [404, { error: "no_child" }];
    const fl = linkOf(p, "fly", "guardian"), cl = linkOf(p, "club"), st = c.kind === "fly" && fl ? await fly.linked(fl.ref, c.fly_id) : null, m = cl ? await club.membership(cl.ref) : null;
    return [200, { child: { id: c.id, name: c.name, cls: c.cls || `Grade ${c.grade}`, school: c.school, verified: c.kind === "fly", upgradedFrom: c.upgraded_from }, sources: { fly: !!st, club: !!m, skilido: !!c.starter }, fly: st ? st.growth : null, club: m ? { card: m.card, familyPoints: m.points, childPoints: (m.children.find((x: any) => x.name.toLowerCase() === c.name.split(" ")[0].toLowerCase()) ?? {}).points ?? null } : null, starter: c.starter }];
  },
  "GET /school": async (s, _b, _ip, q) => {   // enforced here and again by the platform link check
    const p = await load(s.person_id), c = p.children.find((x: any) => x.id === q.get("child")), fl = linkOf(p, "fly", "guardian");
    const st = ents(p).mySchool && c && c.kind === "fly" && fl ? await fly.linked(fl.ref, c.fly_id) : null;
    if (!st) { await log("school_denied", p.id); return [403, { error: "not_entitled", message: "My School is available to verified partner-school families." }]; }
    return [200, { ...pubStudent(st), notices: [{ t: "LEAP Sales Day", d: "Sat 13 Dec · school courtyard" }, { t: "Term 2 skill review", d: "12 Feb · with " + st.teacher }], attendance: 96, nextPtm: "Sat 20 Dec · 10:30 AM" }];
  },
  "POST /handoff": async (s, b) => {
    const p = await load(s.person_id), sys = b.platform === "club" ? "club" : b.platform === "fly" || b.platform === "bazaar" ? "fly" : null, l = sys && linkOf(p, sys);
    if (!l) return [403, { error: "not_linked", message: "You do not have access to that platform yet." }];
    // Until the real connectors exist there is no platform session to hand over, so the public site opens instead.
    await log("handoff_requested", p.id, { sys }); return [200, { url: null, pending: true }];
  },
  "POST /logout": async (s) => { await db.from("sk_session").delete().eq("token_hash", s.token_hash); await log("signed_out", s.person_id); return [200, { ok: true }]; },
};
const OPEN = new Set(["POST /id/start", "POST /id/verify", "GET /staging/outbox"]);
const PARTIAL = new Set(["POST /id/unlock", "POST /id/link", "POST /id/child", "POST /id/register", "POST /id/consent", "POST /id/pin", "GET /me", "POST /logout"]);

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "", ok = ORIGINS.includes(origin);
  const cors: Record<string, string> = { "access-control-allow-origin": ok ? origin : ORIGINS[0], vary: "Origin", "access-control-allow-headers": "content-type, x-sk-session, authorization, apikey", "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-max-age": "600" };
  const send = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (origin && !ok) return send(403, { error: "bad_origin" });
  try {
    const url = new URL(req.url), path = url.pathname.replace(/^.*\/identity/, "") || "/", key = `${req.method} ${path}`, fn = routes[key];
    if (!fn) return send(404, { error: "not_found" });
    let body: any = {};
    if (req.method === "POST") { const raw = await req.text(); if (raw.length > 10240) return send(413, { error: "too_large" }); try { body = raw ? JSON.parse(raw) : {}; } catch { return send(400, { error: "bad_json" }); } if (!body || typeof body !== "object" || Array.isArray(body)) return send(400, { error: "bad_json" }); }
    let s: any = null;
    if (!OPEN.has(key)) {
      const tk = req.headers.get("x-sk-session") ?? ""; if (!/^[0-9a-f]{64}$/.test(tk)) return send(401, { error: "signed_out", message: "Your session has ended. Please sign in again." });
      const { data } = await db.from("sk_session").select("*").eq("token_hash", await sha(tk)).maybeSingle(), now = new Date();
      if (!data || new Date(data.expires_at) < now || (!data.keep && new Date(data.idle_at) < now)) { if (data) await db.from("sk_session").delete().eq("token_hash", data.token_hash); return send(401, { error: "signed_out", message: "Your session has ended. Please sign in again." }); }
      s = data; if (new Date(s.idle_at).getTime() - now.getTime() < 25 * MIN) await db.from("sk_session").update({ idle_at: iso(30 * MIN) }).eq("token_hash", s.token_hash);
      if (!PARTIAL.has(key)) { const { data: pp } = await db.from("sk_person").select("pin_hash").eq("id", s.person_id).single(); if (!(s.is_full && pp?.pin_hash)) return send(403, { error: "setup_incomplete", message: "Finish sign-in first." }); }
    }
    const ip = (req.headers.get("x-forwarded-for") ?? "?").split(",")[0].trim();
    const [status, out] = await fn(s, body, ip, url.searchParams);
    return send(status, out);
  } catch (e) { console.error(e); return send(500, { error: "server_error", message: "Something went wrong. Please try again." }); }
});
