// Email: seen before it is sent, followed after, retried when it fails. Brevo is a stub here: nothing leaves this computer.
import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { LAKH, call, pdf, refused, world, type World } from "./help.ts";
import { trackMail, deliveryOf } from "../server/mailtrack.ts"; import { setClock } from "../server/util.ts";

let w: World, W: World["who"]; const real = globalThis.fetch, sent: any[] = [], asked: string[] = []; let events: any[] = [], refuse = false, n = 0;
before(async () => {
  w = await world("2026-09-15"); W = w.who;
  globalThis.fetch = (async (url: any, o: any) => { if (String(url).includes("/statistics/events")) { asked.push(String(url)); return Response.json({ events }); }
    if (refuse) return Response.json({ code: "invalid_parameter", message: "sender not valid" }, { status: 400 }); sent.push(JSON.parse(o.body)); return Response.json({ messageId: `<m${++n}@test>` }, { status: 201 }); }) as any;
  Object.assign(process.env, { BREVO_API_KEY: "test", MAIL_FROM: "hq@example.com" });
});
after(async () => { globalThis.fetch = real; delete process.env.BREVO_API_KEY; delete process.env.MAIL_FROM; setClock(null); await w.db.close(); });

const invoice = async (name: string) => {
  const school = (await W.dileep.post("/r/school", { name, city: "Hyderabad", students: 100, email: "office@school-test.in" })).id as string;
  const inv = await W.shabana.post("/fin/invoices", { school_id: school, bill_to: name, email: "typed@school-test.in", due_on: "2026-10-01", lines: [{ description: "Programme", qty: 1, rate: LAKH }] });
  await W.dileep.post(`/fin/invoices/${inv.id}/approve`); return { school, id: inv.id as string };
};
const last = (where: string, p: any[]) => w.db.one(`select * from mail where ${where} order by at desc, retried_at nulls first limit 1`, p);
const notes = (who: string) => w.db.q("select text, href from notification where person_id=$1 and text like 'Email to %'", [W[who].id]);

test("An invoice email is shown first: the school's registered address, the words and the PDF; then exactly that is sent", async () => {
  const { school, id } = await invoice("Preview School");
  const seen = await W.dileep.get(`/fin/invoices/${id}/email`); assert.equal(seen.to, "office@school-test.in"); assert.equal(seen.from, "school"); assert.match(seen.subject, /^Invoice /); assert.match(seen.body, /Preview School/); assert.match(seen.attachment.name, /\.pdf$/);
  assert.equal(sent.length, 0, "looking sends nothing");
  const file = await call(w.app, "GET", seen.attachment.url.slice(4), undefined, { cookie: W.dileep.cookie }); assert.equal(file.status, 200); assert.match(String(file.body), /^%PDF/);
  refused(await W.dileep.try("POST", `/fin/invoices/${id}/email`, { to: "someone@else.in" }), "a changed address is checked again");
  assert.equal((await W.dileep.post(`/fin/invoices/${id}/email`, { to: seen.to })).status, "sent"); assert.equal(sent.length, 1);
  assert.deepEqual([sent[0].to[0].email, sent[0].subject, sent[0].textContent, sent[0].attachment[0].name.endsWith(".pdf")], [seen.to, seen.subject, seen.body, true]);
  const m = (await last("invoice_id=$1", [id]))!; assert.equal(m.message_id, "<m1@test>"); assert.equal(m.school_id, school); assert.ok(m.sent_at);
  assert.equal((await W.dileep.get(`/mail?school=${school}`)).rows.length, 1);
});

test("Brevo's events are recorded against the message; a bounce is told to the sender and can be sent again to a corrected address", async () => {
  const { school, id } = await invoice("Bounce School"); await W.dileep.post(`/fin/invoices/${id}/email`); const m = (await last("invoice_id=$1", [id]))!;
  events = [{ messageId: m.message_id, event: "requests", date: "2026-09-15T10:00:00Z" }, { messageId: m.message_id, event: "delivered", date: "2026-09-15T10:01:00Z" }, { messageId: "<sign-in@test>", event: "hardBounces", date: "2026-09-15T10:01:00Z" }];
  await trackMail(w.db); assert.equal((await last("id=$1", [m.id]))!.delivery, "delivered"); assert.match(asked.at(-1)!, /days=7/);
  events = [{ messageId: m.message_id, event: "hardBounces", date: "2026-09-15T10:05:00Z", reason: "No such mailbox" }]; await trackMail(w.db); await trackMail(w.db);
  assert.equal((await last("id=$1", [m.id]))!.delivery, "hard_bounce"); assert.equal((await notes("dileep")).length, 1, "told once"); assert.equal((await notes("dileep"))[0].href, "/w/FIN/mail");
  assert.ok(await w.db.one("select 1 from audit where action='email bounced' and record_id=$1", [id]));
  const bad = (await W.dileep.get("/mail?problems=1")).rows; assert.deepEqual(bad.map((r: any) => [r.id, r.problem, r.delivery_note]), [[m.id, true, "No such mailbox"]]);
  await w.db.q("update school set email='right@school-test.in' where id=$1", [school]);
  const seen = await W.dileep.get(`/mail/${m.id}`); assert.equal(seen.to, "right@school-test.in"); const file = await call(w.app, "GET", seen.attachment.url.slice(4), undefined, { cookie: W.dileep.cookie }); assert.match(String(file.body), /^%PDF/);
  const before = sent.length; assert.equal((await W.dileep.post(`/mail/${m.id}/retry`, { to: seen.to })).status, "sent"); assert.equal(sent.length, before + 1); assert.equal(sent.at(-1).to[0].email, "right@school-test.in"); assert.ok(sent.at(-1).attachment);
  refused(await W.dileep.try("POST", `/mail/${m.id}/retry`), "not twice"); assert.equal((await W.dileep.get("/mail?problems=1")).rows.length, 0);
});

test("A refused send is kept with Brevo's reason, the sender is told, and it goes on retry", async () => {
  const { id } = await invoice("Refused School"); refuse = true; const r = await W.dileep.post(`/fin/invoices/${id}/email`); refuse = false; assert.equal(r.status, "failed"); assert.equal((await w.db.one("select stage from invoice where id=$1", [id]))!.stage, "approved", "not sent, so not marked sent");
  const m = (await last("invoice_id=$1", [id]))!; assert.match(m.error, /400: sender not valid/); assert.ok((await notes("dileep")).some((x) => /didn't go out/.test(x.text)));
  assert.equal((await W.dileep.post(`/mail/${m.id}/retry`)).status, "sent");
  assert.equal((await w.db.one("select stage from invoice where id=$1", [id]))!.stage, "sent");
});

test("HR sees hiring email, Finance sees invoice email, the CEO sees both, nobody else any", async () => {
  const opening = await W.shabana.post("/hiring/openings", { title: "Trainer", dept: "LND" });
  const c = (await W.shabana.post("/hiring/candidates", { name: "Real Person", opening_id: opening.id, email: "real@school-test.in" })).id;
  await W.shabana.post("/hiring/interviews", { candidate_id: c, at: "2026-09-25T11:00", mode: "In person", place: "Office", instructions: "Bring your ID and a short demo lesson.", interviewers: [W.ops.id] });
  const m = (await last("candidate_id=$1", [c]))!; assert.match(m.subject, /next round/); assert.match(m.body, /selected for the next round/); assert.match(m.body, /11:00 am \(India time\)/); assert.match(m.body, /Instructions:\nBring your ID/);
  // Finance and HR are one person at the start; a separate HR head shows the line between them
  await W.dileep.post("/heads/HR", { person_id: W.hrstaff.id });
  const hr = await W.hrstaff.get("/mail"), fin = await W.shabana.get("/mail"), ceo = await W.dileep.get("/mail");
  assert.ok(hr.rows.length && hr.rows.every((r: any) => !r.invoice_id)); assert.ok(fin.rows.length && fin.rows.every((r: any) => r.invoice_id)); assert.equal(ceo.rows.length, hr.rows.length + fin.rows.length);
  assert.equal((await W.fellow1.try("GET", "/mail")).status, 403); assert.equal((await W.shabana.try("GET", `/mail/${m.id}`)).status, 404); assert.equal((await W.hrstaff.try("GET", `/mail/${fin.rows[0].id}`)).status, 404);
  assert.equal((await W.shabana.get(`/mail?candidate=${c}`)).rows.length, 0);
  await W.dileep.post("/heads/HR", { person_id: W.shabana.id });
});

test("An offer is emailed only with its issued letter attached", async () => {
  const c = (await W.shabana.post("/hiring/candidates", { name: "Offer Person", role: "Trainer", email: "offer@school-test.in" })).id;
  await W.shabana.post(`/hiring/candidates/${c}/move`, { to: "selected" }); assert.match((await last("candidate_id=$1", [c]))!.subject, /selected/);
  const o = await W.shabana.post(`/hiring/candidates/${c}/offer`, { designation: "Trainer", dept: "LND", joining_on: "2026-10-10", salary_month: 30_000_00 }); await W.dileep.post(`/hiring/offers/${o.id}/approve`, { yes: true });
  const no = await W.shabana.try("POST", `/hiring/offers/${o.id}/sent`); refused(no); assert.match(no.body.error, /offer letter/);
  const file = await pdf(w, W.shabana, "Offer.pdf");
  const letter = (await w.db.one("select letter_id from hire_offer where id=$1", [o.id]))!.letter_id; assert.ok(letter, "approval drafts the letter");
  await w.db.q("update letter set state='issued', file_id=$2, ref='LTR-TEST', issued_on=current_date where id=$1", [letter, file]);
  const seen = await W.shabana.get(`/hiring/candidates/${c}/mail/offer`); assert.match(seen.body, /offer letter is attached/); assert.ok(seen.attachment.url.includes(letter));
  await W.shabana.post(`/hiring/offers/${o.id}/sent`); assert.equal((await last("candidate_id=$1 and kind='offer'", [c]))!.file_id, file);
});

test("Brevo's event names are understood whichever way they are spelt", () => {
  assert.deepEqual(["requests", "delivered", "hardBounces", "hard_bounce", "soft_bounce", "blocked", "opened", "unique_opened", "clicks", "invalid_email", "spam", "deferred", "unsubscribed"].map(deliveryOf), [null, "delivered", "hard_bounce", "hard_bounce", "soft_bounce", "blocked", "opened", "opened", "clicked", "invalid", "spam", "deferred", null]);
});
