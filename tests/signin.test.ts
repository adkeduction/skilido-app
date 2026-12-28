// Email code, PIN and fingerprint sign-in, with Brevo stood in for so no mail is sent.
import test from "node:test"; import assert from "node:assert/strict"; import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { call, world } from "./help.ts"; import { makeApi } from "../server/api.ts"; import { useBlobs } from "../server/files.ts";

const sent: any[] = [], real = globalThis.fetch;
globalThis.fetch = (async (u: any, o: any) => { if (String(u).includes("api.brevo.com")) { sent.push(JSON.parse(o.body)); return new Response("{}", { status: 201 }); } return real(u, o); }) as typeof fetch;
process.env.BREVO_API_KEY = "test"; process.env.MAIL_FROM = "no-reply@skilido.com";
const SITE = "https://hq.skilido.com";

test("sign in by email code, then PIN or fingerprint, for 30 days", async () => {
  const w = await world(); await w.db.q("update person set email='shabana@skilido.com' where username='shabana'");
  const app = makeApi(w.db, { site: SITE }), jar: Record<string, string> = {};
  const go = async (path: string, body?: any) => { const r = await call(app as any, body ? "POST" : "GET", path, body, { cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; ") }); for (const c of r.res.headers.getSetCookie()) { const [k, v] = c.split(";")[0].split("="); if (v) jar[k] = v; else delete jar[k]; } return r; };
  const code = () => sent.at(-1).textContent.match(/\n(\d{6})\n/)![1];

  assert.deepEqual((await go("/start")).body, { demo: false, people: [], email: "skilido.com", device: null });
  assert.equal((await go("/login", { username: "shabana", password: "x" })).status, 400, "passwords are off");
  assert.equal((await go("/signin/code", { email: "shabana@gmail.com" })).status, 400);
  assert.equal((await go("/signin/code", { email: "nobody@skilido.com" })).status, 200); assert.equal(sent.length, 0, "no mail to a stranger");
  assert.equal((await go("/signin/code", { email: "Shabana@Skilido.com" })).status, 200);
  assert.equal(sent.length, 1); assert.match(sent[0].subject, /^\d{6} is your Skilido HQ sign-in code$/); assert.ok(sent[0].htmlContent && !/<a /.test(sent[0].htmlContent), "no links"); assert.deepEqual(sent[0].htmlContent.match(/<img [^>]*src="[^"]*"/g), ['<img src="https://hq.skilido.com/skilido-email.png"'], "no picture but the logo");
  assert.ok(!(await w.db.one("select hash from signin_code"))!.hash.includes(code()), "kept hashed");
  const wrong = code() === "000000" ? "111111" : "000000";
  assert.equal((await go("/signin/verify", { email: "shabana@skilido.com", code: wrong })).status, 401);
  assert.equal((await go("/signin/pin/set", { pin: "482915" })).status, 401, "no PIN before the code");
  const right = code(); assert.deepEqual((await go("/signin/verify", { email: "shabana@skilido.com", code: right })).body, { step: "pin" });
  assert.equal((await go("/signin/verify", { email: "shabana@skilido.com", code: right })).status, 401, "a code works once");
  assert.equal((await go("/signin/pin/set", { pin: "123456" })).status, 400);
  assert.equal((await go("/signin/pin/set", { pin: "482915" })).status, 200);
  assert.equal((await go("/boot")).body.me.name, "Shabana");
  assert.ok(new Date((await w.db.one("select min(until) u from signin"))!.u).getTime() - Date.now() < 29 * 3_600_000, "ends at midnight");

  // next day: the PIN
  await go("/logout", {}); assert.equal((await go("/boot")).status, 401);
  assert.deepEqual((await go("/start")).body.device, { name: "Shabana", bio: false });
  assert.equal((await go("/signin/pin", { pin: "000001" })).status, 403);
  assert.equal((await go("/signin/pin", { pin: "482915" })).status, 200);
  // A fresh load of the app ends the sign-in; the PIN opens it again, with no new email code.
  assert.equal((await go("/boot")).status, 200); assert.equal((await go("/signin/lock", {})).body.locked, true); assert.equal((await go("/boot")).status, 401);
  assert.equal((await go("/signin/pin", { pin: "482915" })).status, 200); assert.equal((await go("/boot")).status, 200);

  // fingerprint: enrol, sign out, unlock
  const k = generateKeyPairSync("ec", { namedCurve: "P-256" }), id = randomBytes(32).toString("base64url"), h = (b: Buffer | string) => createHash("sha256").update(b).digest();
  const data = (flags = 0x05) => Buffer.concat([h("hq.skilido.com"), Buffer.from([flags, 0, 0, 0, 1])]), client = (type: string, challenge: string, origin = SITE) => Buffer.from(JSON.stringify({ type, challenge, origin }));
  const reg = (await go("/me/bio/start", {})).body;
  assert.equal((await go("/me/bio", { id, publicKey: k.publicKey.export({ format: "der", type: "spki" }).toString("base64url"), clientDataJSON: client("webauthn.create", reg.challenge).toString("base64url"), authenticatorData: data().toString("base64url") })).status, 200);
  await go("/logout", {});
  const unlock = async (o: { origin?: string; flags?: number; key?: typeof k } = {}) => { const c = (await go("/signin/bio/start", {})).body, cd = client("webauthn.get", c.challenge, o.origin), ad = data(o.flags); return go("/signin/bio", { clientDataJSON: cd.toString("base64url"), authenticatorData: ad.toString("base64url"), signature: sign("sha256", Buffer.concat([ad, h(cd)]), (o.key || k).privateKey).toString("base64url") }); };
  assert.equal((await unlock({ origin: "https://evil.example" })).status, 401);
  assert.equal((await unlock({ flags: 0x01 })).status, 401, "the phone didn't check the person");
  assert.equal((await unlock({ key: generateKeyPairSync("ec", { namedCurve: "P-256" }) })).status, 401);
  assert.equal((await unlock()).status, 200);
  await go("/logout", {});

  // 30 days later the code is needed again
  await w.db.q("update device set code_at=now()-interval '31 days'");
  assert.equal((await go("/start")).body.device, null); assert.equal((await go("/signin/pin", { pin: "482915" })).status, 401);

  // five wrong PINs forget the device
  await go("/signin/code", { email: "shabana@skilido.com" }); assert.equal((await go("/signin/verify", { email: "shabana@skilido.com", code: code() })).body.step, "in");
  await go("/logout", {}); for (let i = 0; i < 4; i++) assert.equal((await go("/signin/pin", { pin: "000001" })).status, 403);
  assert.equal((await go("/signin/pin", { pin: "000001" })).status, 401); assert.equal((await go("/signin/pin", { pin: "482915" })).status, 401);
  assert.equal((await go("/signin/code", { email: "shabana@skilido.com" })).status, 200); assert.equal((await go("/signin/code", { email: "shabana@skilido.com" })).status, 429, "three codes in 15 minutes");
});

test("the CEO, Sales and Marketing have no punching or leave", async () => {
  const w = await world(); await w.db.q("delete from setting where key='no_attendance'");
  for (const u of ["dileep", "arrif", "vignesh"]) { assert.equal((await w.who[u].get("/boot")).punches, false, u); assert.equal((await w.who[u].try("POST", "/requests", { type: "leave", leave_type: "Casual", from_on: "2026-09-21", to_on: "2026-09-21" })).status, 400, u); assert.equal((await w.who[u].try("POST", "/punch", { kind: "in" })).status, 403, u); }
  assert.equal((await w.who.shabana.get("/boot")).punches, true);
});

test("new files go to file storage, sealed, and come back the same", async () => {
  const w = await world(), kept = new Map<string, Buffer>();
  useBlobs({ put: async (k, b) => void kept.set(k, b), get: async (k) => kept.get(k)!, del: async (k) => void kept.delete(k) });
  const body = Buffer.from("%PDF-1.4 the words inside");
  const r = await w.app.request("/api/files?name=a.pdf", { method: "POST", headers: { "x-hq": "1", cookie: w.who.shabana.cookie }, body }), f = await r.json() as any;
  assert.equal(r.status, 200); assert.equal(kept.size, 1); assert.ok(![...kept.values()][0].includes("words"), "sealed before it leaves");
  assert.equal((await w.db.one("select length(data) n from file"))!.n, 0);
  assert.equal(await (await w.app.request(`/api/files/${f.id}`, { headers: { cookie: w.who.shabana.cookie } })).text(), body.toString());
  await w.who.shabana.post(`/files/${f.id}/drop`, {}); assert.equal(kept.size, 0); useBlobs(null);
});
