// Sign-in: a code to the person's Skilido address proves who they are and trusts this device for 30 days.
// Each day after that the device asks for the 6-digit PIN, or the phone's fingerprint or face check.
import { createHash, createPublicKey, randomBytes, randomInt, verify } from "node:crypto";
import type { Db, Row } from "./db.ts"; import { setting } from "./ctx.ts"; import { codeMail, mailReady, sendCode } from "./mail.ts"; import { hashPass, passOk, sha, slow, startSession } from "./people.ts";
import { bad, Fail, isId } from "./util.ts";

/** On once Brevo is connected. The sample workspace keeps its one-click sign-in. */
export const emailSignin = (demo?: boolean) => !demo && mailReady();
export const mailDomain = () => (process.env.HQ_MAIL_DOMAIN || "skilido.com").toLowerCase();
const again = () => new Fail(401, "Enter your email to get a new code.");
/** Signed in until midnight in India, or the next one when midnight is under four hours away. */
export function dayEnd(t = Date.now()) { const IST = 330 * 60_000, D = 86_400_000; let end = Math.ceil((t + IST) / D) * D - IST; if (end - t < 4 * 3_600_000) end += D; return new Date(end); }
const session = async (db: Db, p: Row, how: string) => { await db.q("insert into audit(actor_id,action,kind,record_id,label,detail) values($1,'signed in','person',$1,$2,$3)", [p.id, p.name, JSON.stringify({ how })]); return startSession(db, p.id, dayEnd()); };

export async function requestCode(db: Db, email: string, ip: string) {
  slow([`ip:code:${ip}`]); const e = String(email || "").trim().toLowerCase(); if (!/^\S+@\S+\.\S+$/.test(e)) throw bad("Check the email address.", "email");
  if (!e.endsWith("@" + mailDomain())) throw bad(`Use your @${mailDomain()} address.`, "email");
  const p = await db.one("select id, name from person where lower(email)=$1 and status='active'", [e]); if (!p) return;   // the answer is the same, so this can't be used to find who works here
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  // one statement, so two requests at once are both counted: three codes in any 15 minutes
  const ok = await db.one(`insert into signin_code(person_id,hash,until,sent) values($1,$2,now()+interval '10 minutes',1) on conflict(person_id) do update set hash=$2, until=now()+interval '10 minutes', tries=0,
    sent=case when signin_code.sent_from<now()-interval '15 minutes' then 1 else signin_code.sent+1 end, sent_from=case when signin_code.sent_from<now()-interval '15 minutes' then now() else signin_code.sent_from end
    where signin_code.sent<3 or signin_code.sent_from<now()-interval '15 minutes' returning 1 x`, [p.id, sha(`${p.id}:${code}`)]);
  if (!ok) throw new Fail(429, "We've sent three codes. Use the newest one, or wait 15 minutes.");
  if (!(await sendCode(e, codeMail(String(p.name).split(" ")[0], code, (await setting<Row>(db, "company"))?.address || "")))) throw new Fail(502, "The code couldn't be emailed. Try again in a minute.");
}

const found = (db: Db, secret?: string) => (secret ? db.one("select d.*, p.name from device d join person p on p.id=d.person_id where d.hash=$1 and p.status='active' and d.code_at>now()-interval '30 days'", [sha(secret)]) : Promise.resolve(null));
const hasPin = async (db: Db, id: string) => !!(await db.one("select 1 from signin_pin where person_id=$1", [id]));

/** What the sign-in screen needs to know about this device. */
export async function deviceHint(db: Db, secret?: string) { const d = await found(db, secret); return d && (await hasPin(db, d.person_id)) ? { name: String(d.name).split(" ")[0], bio: !!d.cred_id } : null; }

/** A right code trusts the device. It signs them in, or asks for a PIN first when there is none or they forgot it. */
export async function checkCode(db: Db, email: string, code: string, reset: boolean, secret: string | undefined, ip: string) {
  const good = slow([`ip:verify:${ip}`]), e = String(email || "").trim().toLowerCase(), wrong = () => new Fail(401, "That code isn't right, or it has expired.");
  const p = await db.one("select id, name from person where lower(email)=$1 and status='active'", [e]); if (!p) throw wrong();
  const c = await db.one("update signin_code set tries=tries+1 where person_id=$1 and tries<5 and until>now() and hash is not null returning hash", [p.id]);
  if (!c || c.hash !== sha(`${p.id}:${String(code || "").trim()}`)) throw wrong();
  if (!(await db.one("update signin_code set hash=null where person_id=$1 and hash=$2 returning 1 x", [p.id, c.hash]))) throw wrong();
  good(); const fresh = randomBytes(32).toString("base64url"), had = secret ? await db.one("update device set code_at=now(), bad=0 where hash=$1 and person_id=$2 returning 1 x", [sha(secret), p.id]) : null;
  if (!had) await db.q("insert into device(person_id,hash) values($1,$2)", [p.id, sha(fresh)]); await db.q("delete from device where code_at<now()-interval '30 days'");
  const device = had ? secret! : fresh;
  return (await hasPin(db, p.id)) && !reset ? { device, token: await session(db, p, "email code") } : { device, token: null };
}

const WEAK = /^(\d)\1{5}$|^(012345|123456|234567|345678|456789|567890|654321|543210)$/;
/** Only within ten minutes of a right code. */
export async function setPin(db: Db, secret: string | undefined, pin: string) {
  const d = await found(db, secret); if (!d || Date.now() - new Date(d.code_at).getTime() > 600_000) throw again();
  if (!/^\d{6}$/.test(String(pin))) throw bad("Use 6 numbers.", "pin"); if (WEAK.test(pin)) throw bad("That PIN is too easy to guess.", "pin");
  await db.q("insert into signin_pin(person_id,pin_hash) values($1,$2) on conflict(person_id) do update set pin_hash=$2, at=now()", [d.person_id, await hashPass(pin)]);
  return session(db, { id: d.person_id, name: d.name }, "email code");
}

/** Five wrong PINs and the device has to prove the email address again. */
export async function pinLogin(db: Db, secret: string | undefined, pin: string) {
  const d = await found(db, secret); if (!d) throw again();
  const t = await db.one("update device set bad=bad+1 where id=$1 and bad<5 returning bad", [d.id]), h = await db.one("select pin_hash from signin_pin where person_id=$1", [d.person_id]);
  if (!t || !h) { await db.q("delete from device where id=$1", [d.id]); throw again(); }
  if (!(await passOk(String(pin || "").slice(0, 12), h.pin_hash))) { const left = 5 - Number(t.bad); if (!left) { await db.q("delete from device where id=$1", [d.id]); throw new Fail(401, "Too many wrong PINs. Enter your email to get a new code."); } throw new Fail(403, `That PIN isn't right. ${left} ${left === 1 ? "try" : "tries"} left.`); }
  await db.q("update device set bad=0, seen_at=now() where id=$1", [d.id]); return session(db, { id: d.person_id, name: d.name }, "PIN");
}

export async function forget(db: Db, secret?: string) { if (secret) await db.q("delete from device where hash=$1", [sha(secret)]); }

/* Fingerprint and face check (WebAuthn). The phone keeps the private key and only signs our one-time challenge. */
const hash = (b: Buffer | string) => createHash("sha256").update(b).digest(), from = (s: unknown) => Buffer.from(String(s || "").slice(0, 8000), "base64url");
const challenge = async (db: Db, id: string) => { const c = randomBytes(32).toString("base64url"); await db.q("update device set challenge=$2, challenge_until=now()+interval '5 minutes' where id=$1", [id, c]); return c; };
/** The phone's answer must be for this challenge, this site, and made after it checked the person. */
function checked(b: Row, type: string, wanted: string, site: string) {
  const cd = from(b.clientDataJSON), ad = from(b.authenticatorData), no = () => new Fail(401, "That check didn't work. Use your PIN."); let j: any; try { j = JSON.parse(cd.toString("utf8")); } catch { throw no(); }
  if (j.type !== type || j.challenge !== wanted || j.origin !== site || ad.length < 37 || !ad.subarray(0, 32).equals(hash(new URL(site).hostname)) || (ad[32] & 0x05) !== 0x05) throw no();
  return { cd, ad, no };
}
/** Each challenge is used once. */
const take = async (db: Db, id: string) => (await db.one("with old as (select id, challenge from device where id=$1 and challenge_until>now() for update) update device d set challenge=null from old where d.id=old.id returning old.challenge", [id]))?.challenge as string | undefined;

export async function bioEnrol(db: Db, me: { id: string; name: string }, secret: string | undefined) { const d = await found(db, secret); if (!d || d.person_id !== me.id) throw again(); return { challenge: await challenge(db, d.id), user: Buffer.from(me.id).toString("base64url"), name: me.name }; }
export async function bioSave(db: Db, me: { id: string }, secret: string | undefined, b: Row, site: string) {
  const d = await found(db, secret); if (!d || d.person_id !== me.id) throw again(); const c = await take(db, d.id); if (!c) throw bad("That took too long. Try again.");
  checked(b, "webauthn.create", c, site); const key = from(b.publicKey), id = String(b.id || "");
  try { createPublicKey({ key, format: "der", type: "spki" }); } catch { throw bad("This phone's check isn't supported. Keep using your PIN."); } if (!/^[A-Za-z0-9_-]{16,1400}$/.test(id)) throw bad("This phone's check isn't supported. Keep using your PIN.");
  await db.q("update device set cred_id=$2, cred_key=$3 where id=$1", [d.id, id, key.toString("base64")]);
}
export async function bioChallenge(db: Db, secret?: string) { const d = await found(db, secret); if (!d?.cred_id) throw again(); return { challenge: await challenge(db, d.id), id: d.cred_id as string }; }
export async function bioLogin(db: Db, secret: string | undefined, b: Row, site: string) {
  const d = await found(db, secret); if (!d?.cred_id || !isId(d.id)) throw again(); const c = await take(db, d.id); if (!c) throw new Fail(401, "That took too long. Try again.");
  const { cd, ad, no } = checked(b, "webauthn.get", c, site);
  if (!verify("sha256", Buffer.concat([ad, hash(cd)]), createPublicKey({ key: Buffer.from(d.cred_key, "base64"), format: "der", type: "spki" }), from(b.signature))) throw no();
  await db.q("update device set bad=0, seen_at=now() where id=$1", [d.id]); return session(db, { id: d.person_id, name: d.name }, "fingerprint or face");
}
