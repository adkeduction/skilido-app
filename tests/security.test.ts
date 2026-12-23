// Each of these was once possible. They came from a security review on 16 Dec 2026.
import { after, before, test } from "node:test"; import assert from "node:assert/strict"; import { randomUUID } from "node:crypto";
import { billDoc, call, LAKH, refused, world, type World } from "./help.ts"; import { checkUrl } from "../server/db.ts"; import { makeInvite } from "../server/people.ts"; import { setClock } from "../server/util.ts"; import { syncNow } from "../server/salarybox.ts"; import { runJobs } from "../server/jobs.ts";
let w: World, W: World["who"]; before(async () => { w = await world(); W = w.who; }); after(async () => { setClock(null); await w.db.close(); });
const PASS = "a long enough passphrase", upload = async (who: string, name: string) => { const r = await w.app.request(`/api/files?name=${name}`, { method: "POST", headers: { "x-hq": "1", cookie: W[who].cookie }, body: "%PDF-1.4\n%%EOF" }); assert.equal(r.status, 200); return ((await r.json()) as any).id as string; };

test("Finance can't raise the amount on the CEO's bill and approve it alone", async () => {
  const v = (await W.stores.post("/r/vendor", { name: "Paper Co", terms_days: 20 })).id; await W.dileep.post("/fin/bills", { vendor_id: v, title: "Small thing", account: "6900", dept: "FIN", amount: 10_00 });
  const id = await w.id("select id from bill where title='Small thing'"); await W.shabana.patch(`/fin/bills/${id}`, { amount: 50 * LAKH, gst: 0 }); await billDoc(w, W.shabana, id);
  await W.shabana.try("POST", `/fin/bills/${id}/approve`); const b = (await w.db.one("select stage, total from bill where id=$1", [id]))!; assert.equal(b.total, 50 * LAKH); assert.equal(b.stage, "waiting", "the CEO decides"); refused(await W.shabana.try("POST", `/fin/bills/${id}/pay`, { amount: 50 * LAKH, reference: "X1" }));
});
test("Nobody can hang a file on someone else's message", async () => {
  const room = (await W.dileep.get("/chat")).chats.find((c: any) => c.kind !== "direct"), tag = randomUUID(); await W.dileep.post(`/chat/${room.id}`, { body: "Please read this", tag, files: [await upload("dileep", "real.pdf")] });
  const d = await W.fellow1.post("/chat/direct", { person_id: W.fellow2.id }); refused(await W.fellow1.try("POST", `/chat/${d.id}`, { body: "", tag, files: [await upload("fellow1", "new-bank-details.pdf")] }));
  const m = (await W.fellow2.get(`/chat/${room.id}`)).rows.find((x: any) => x.tag === tag); assert.deepEqual(m.files.map((f: any) => f.name), ["real.pdf"]);
});
test("A very long message is refused at once", async () => { const d = await W.fellow1.post("/chat/direct", { person_id: W.mkt.id }), t = Date.now(); refused(await W.fellow1.try("POST", `/chat/${d.id}`, { body: "a" + "!".repeat(300_000) + "a", tag: randomUUID() })); assert.ok(Date.now() - t < 500, `${Date.now() - t} ms`); });
test("A head sees their team's work activity but not private requests or HR records", async () => {
  const add = (kind: string, label: string, id: string) => w.db.q("insert into audit(actor_id,action,kind,record_id,label) values($1,'added',$2,$3,$4)", [W.fellow1.id, kind, id, label]), t = await W.fellow1.post("/r/task", { title: "Call the school" }); await add("request", "Surgery leave", randomUUID()); await add("paper", "Clinic certificate", randomUUID());
  const seen = (await W.arrif.get(`/person/${W.fellow1.id}`)).activity; assert.ok(seen.some((a: any) => a.record_id === t.id)); assert.equal(seen.some((a: any) => /Surgery|Clinic/.test(a.label)), false); assert.ok((await W.dileep.get(`/person/${W.fellow1.id}`)).activity.some((a: any) => /Surgery/.test(a.label)));
});
test("The database connection must be encrypted unless it is on this computer", () => {
  for (const u of ["postgres://a:b@db.example.com/hq", "postgres://a:b@db.example.com/hq?sslmode=require", "postgres://a:b@db.example.com/hq?sslmode=no-verify"]) assert.throws(() => checkUrl(u), /verify-full/); for (const u of ["postgres://a:b@localhost/hq", "postgres://a:b@127.0.0.1:5433/hq", "postgres://a:b@db.example.com/hq?sslmode=verify-full"]) checkUrl(u);
});
test("A former HR head no longer reads HR records", async () => {
  const c = await W.shabana.post("/r/candidate", { name: "Private Person", role: "Trainer", for_dept: "LND", phone: "9000000000" }); assert.equal((await W.shabana.try("GET", `/r/candidate/${c.id}`)).status, 200);
  await W.dileep.post("/heads/HR", { person_id: W.opsstaff.id }); refused(await W.shabana.try("GET", `/r/candidate/${c.id}`)); const l = await W.shabana.try("GET", "/r/candidate"); assert.equal(JSON.stringify(l.body).includes("Private Person"), false); await W.dileep.post("/heads/HR", { person_id: W.shabana.id });
});
test("HR can't correct her own attendance or alter a checked document", async () => {
  refused(await W.shabana.try("POST", "/attendance/set", { person_id: W.shabana.id, on_date: "2026-09-14", status: "present" })); await W.dileep.post("/attendance/set", { person_id: W.shabana.id, on_date: "2026-09-14", status: "present" });
  const id = await w.id("insert into paper(key,title,person_id,type,stage,expires_on) values('DC-9001','My certificate',$1,'Certificate','verified','2026-12-01') returning id", [W.shabana.id]); refused(await W.shabana.try("PATCH", `/r/paper/${id}`, { expires_on: "2099-01-01" })); assert.equal((await w.db.one("select expires_on from paper where id=$1", [id]))!.expires_on, "2026-12-01");
});
test("HR can't take over a Super Admin, and only a Super Admin gets HR's attendance tools", async () => {
  await W.dileep.patch(`/people/${W.mkt.id}`, { super_admin: true }); refused(await W.shabana.try("POST", `/people/${W.mkt.id}/invite`)); assert.equal((await W.dileep.try("POST", `/people/${W.mkt.id}/invite`)).status, 200); refused(await W.shabana.try("PATCH", `/people/${W.mkt.id}`, { email: "mine@skilido.com" })); refused(await W.fellow1.try("POST", "/attendance/link", { person_id: W.mkt.id, salarybox_id: "X" }));
});
test("Wrong guesses from one place don't lock a person out everywhere else", async () => {
  process.env.TRUST_PROXY = "1"; try { await call(w.app, "POST", "/join", { token: await makeInvite(w.db, W.arrif.id), password: PASS }); const from = (ip: string, password: string) => call(w.app, "POST", "/login", { username: "arrif", password }, { "x-forwarded-for": ip }); for (let i = 0; i < 8; i++) assert.equal((await from("203.0.113.9", "wrong")).status, 401);
    assert.equal((await from("203.0.113.9", PASS)).status, 429); assert.equal((await from("198.51.100.7", PASS)).status, 200); } finally { delete process.env.TRUST_PROXY; }
});
test("If the database fails during an attendance fetch, the next fetch still runs", async () => {
  const one = w.db.one; w.db.one = async () => { throw new Error("line dropped"); }; await assert.rejects(syncNow(w.db, { key: "k" }), /line dropped/); w.db.one = one; await assert.rejects(syncNow(w.db, { key: "k", get: (async () => new Response("{}", { status: 401 })) as any }), /didn't accept the key/);
});
test("Two servers running the timed jobs together send a reminder once", async () => {
  const inv = await w.id("insert into invoice(number,bill_to,issued_on,due_on,stage,subtotal,total) values('T/1','School','2026-08-01','2026-09-01','sent',100,100) returning id"); await w.db.q("insert into mail(to_addr,subject,body,invoice_id) values('a@example.com','Reminder T/1','Hello',$1)", [inv]);
  const was = globalThis.fetch; let sent = 0; globalThis.fetch = (async () => { sent++; await new Promise((r) => setTimeout(r, 50)); return new Response("{}", { status: 201 }); }) as any; process.env.BREVO_API_KEY = "test"; process.env.MAIL_FROM = "hq@example.com"; try { await Promise.all([runJobs(w.db), runJobs(w.db)]); assert.equal((await w.db.one("select status from mail where invoice_id=$1 and subject='Reminder T/1'", [inv]))!.status, "sent"); assert.equal(sent, (await w.db.one("select count(*)::int n from mail where status='sent'"))!.n); } finally { globalThis.fetch = was; delete process.env.BREVO_API_KEY; delete process.env.MAIL_FROM; }
});
