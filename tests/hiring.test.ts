// Hiring: from a public application to a joined employee, who may see what, the limits on the public form, bulk acts, the duplicate flag, joining once, and the rates.
import { readFileSync } from "node:fs"; import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { day, refused, world, type World } from "./help.ts"; import { runJobs } from "../server/jobs.ts"; import { setClock } from "../server/util.ts"; import { hooks, hiringForPerson, hiringSample, resumeKind } from "../server/hiring.ts"; import { loadMe } from "../server/ctx.ts";
let w: World, W: World["who"], opening: any, token = "", n = 0;
const PDF = "%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF", DOCX = Buffer.concat([Buffer.from("504b0304", "hex"), Buffer.from("....[Content_Types].xml....word/document.xml....")]), DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const letters: any[] = [], onboarded: any[] = [], LETTER = "11111111-2222-4333-8444-555555555555", real = { ...hooks };
before(async () => {
  process.env.TRUST_PROXY = "1"; w = await world("2026-09-15"); W = w.who;
  hooks.draftLetter = async (_c, o) => { letters.push(o); return { id: LETTER }; }; hooks.startOnboarding = async (_c, person, o) => { onboarded.push([person, o]); return { id: LETTER, person_id: person, fresh: true }; };
  opening = await W.shabana.post("/hiring/openings", { title: "School relationship manager", dept: "OPS", positions: 1, description: "Looks after partner schools." }); token = (await W.shabana.get("/hiring/openings")).rows.find((r: any) => r.id === opening.id).token;
});
after(async () => { Object.assign(hooks, real); delete process.env.TRUST_PROXY; setClock(null); await w.db.close(); });
/** One application through the public form, as a browser sends it. Each call comes from its own address unless one is given. */
const apply = (o: { fields?: any; file?: { bytes?: any; name?: string; type?: string } | null; ip?: string; headers?: any; token?: string } = {}) => {
  const f = new FormData(), i = ++n; for (const [k, v] of Object.entries({ name: `Applicant ${i}`, email: `applicant${i}@example.com`, phone: `98480${String(10000 + i)}`, ...o.fields })) f.set(k, String(v));
  if (o.file !== null) f.set("resume", new File([o.file?.bytes ?? PDF], o.file?.name ?? "cv.pdf", { type: o.file?.type ?? "application/pdf" }));
  return w.app.request(`/api/apply/${o.token ?? token}`, { method: "POST", headers: { "x-hq": "1", "x-forwarded-for": o.ip ?? `10.0.${Math.floor(i / 250)}.${i % 250}`, ...o.headers }, body: f });
};
const add = async (name: string, o: any = {}) => (await W.shabana.post("/hiring/candidates", { name, opening_id: opening.id, email: `${name.toLowerCase().replace(/\W+/g, ".")}@example.com`, ...o })).id as string;
const move = (id: string, to: string, o: any = {}, by = W.shabana) => by.try("POST", `/hiring/candidates/${id}/move`, { to, ...o }), stage = async (id: string) => (await w.db.one("select stage from candidate where id=$1", [id]))!.stage;
const count = async (sql: string, p: any[] = []) => Number((await w.db.one(`select count(*)::int n from ${sql}`, p))!.n);

test("From the public form to a joined employee: one record all the way, the CEO approves the offer, and onboarding starts once", async () => {
  const seen = await w.app.request(`/api/apply/${token}`); assert.equal(seen.status, 200); { const page = (await seen.json()) as any; assert.deepEqual(Object.keys(page).sort(), ["choices", "dept", "description", "experience", "job_type", "location", "positions", "questions", "steps", "title"], "nothing else from HQ"); assert.deepEqual([page.title, page.dept, page.steps], ["School relationship manager", "Operations", ["screening", "shortlisted", "interview"]]); }
  const sent = await apply({ fields: { name: "Asha Rao", email: "asha.rao@example.com", phone: "+91 98480 11111", note: "I have looked after 12 schools." } }); assert.equal(sent.status, 200); assert.deepEqual(await sent.json(), { ok: true }, "nothing about the application comes back");
  const list = await W.shabana.get("/hiring/candidates"), row = list.rows.find((r: any) => r.name === "Asha Rao"), id = row.id as string; assert.equal(row.stage, "applied"); assert.equal(row.via, "form"); assert.equal(row.opening, "School relationship manager"); assert.equal(row.resume.mime, "application/pdf");
  assert.equal((await move(id, "screening")).status, 200); assert.equal((await move(id, "shortlisted")).status, 200); refused(await move(id, "interview"), "an interview needs a time and an interviewer"); refused(await move(id, "hired"), "joining is not a plain move"); refused(await move(id, "offer"));
  const iv = await W.shabana.post("/hiring/interviews", { candidate_id: id, at: "2026-09-16T15:00", mode: "Video", place: "Meet link", interviewers: [W.ops.id] }); assert.equal(await stage(id), "interview"); assert.equal((await w.db.one("select interview_on from candidate where id=$1", [id]))!.interview_on, "2026-09-16");
  // the interviewer: their own list, the resume, their own form, and nothing else
  const mine = await W.ops.get("/hiring/interviews"); assert.equal(mine.hr, false); assert.equal(mine.all, null); assert.equal(mine.mine.length, 1); assert.deepEqual(Object.keys(mine.mine[0]).sort(), ["at", "feedback", "id", "mode", "name", "past", "place", "resume", "role", "round", "state"]); assert.equal(/asha\.rao@|98480|salary/i.test(JSON.stringify(mine)), false);
  const file = (path: string, by: World["who"][string]) => w.app.request("/api" + path, { headers: { cookie: by.cookie } }); assert.equal((await file(`/files/${mine.mine[0].resume.id}`, W.ops)).status, 200); assert.equal((await file(`/files/${mine.mine[0].resume.id}`, W.fellow1)).status, 404);
  refused(await W.ops.try("POST", `/hiring/interviews/${iv.id}/feedback`, { ratings: { knowledge: 9 } })); await W.ops.post(`/hiring/interviews/${iv.id}/feedback`, { ratings: { knowledge: 4 }, notes: "Draft thoughts" });
  assert.deepEqual((await W.shabana.get(`/hiring/candidates/${id}`)).interviews[0].feedback, [], "a draft is the interviewer's alone"); refused(await W.ops.try("POST", `/hiring/interviews/${iv.id}/feedback`, { ratings: { knowledge: 4 }, submit: true }), "every criterion and a recommendation are needed");
  await W.ops.post(`/hiring/interviews/${iv.id}/feedback`, { ratings: { knowledge: 4, communication: 5, problem: 4, fit: 5 }, notes: "Knows schools well.", recommend: "yes", submit: true }); refused(await W.ops.try("POST", `/hiring/interviews/${iv.id}/feedback`, { notes: "Changed my mind", submit: true }), "submitted feedback is fixed");
  const fb = (await W.shabana.get(`/hiring/candidates/${id}`)).interviews[0]; assert.equal(fb.state, "done"); assert.equal(fb.feedback[0].recommend, "yes"); assert.equal(fb.feedback[0].by, "Omar Ops");
  assert.equal((await move(id, "selected")).status, 200); assert.equal((await w.db.one("select decided_by from candidate where id=$1", [id]))!.decided_by, W.shabana.id, "a person decided");
  // the offer: HR drafts, the CEO approves, only then is it marked sent
  refused(await W.shabana.try("POST", `/hiring/candidates/${id}/offer`, { designation: "Relationship manager", dept: "OPS", joining_on: "2026-10-01" }), "salary is needed");
  const o1 = await W.shabana.post(`/hiring/candidates/${id}/offer`, { designation: "Relationship manager", dept: "OPS", joining_on: "2026-10-01", salary_month: 40_000_00 }); assert.equal(await stage(id), "offer");
  refused(await W.shabana.try("POST", `/hiring/offers/${o1.id}/sent`), "not approved yet"); assert.equal((await W.shabana.try("POST", `/hiring/offers/${o1.id}/approve`, { yes: true })).status, 403, "HR can't approve its own offer"); refused(await W.dileep.try("POST", `/hiring/offers/${o1.id}/approve`, { yes: false }), "sending back needs a reason");
  await W.dileep.post(`/hiring/offers/${o1.id}/approve`, { yes: false, why: "Check the salary band" }); refused(await W.shabana.try("POST", `/hiring/candidates/${id}/offer`, { designation: "Relationship manager", dept: "OPS", joining_on: "2026-10-01", salary_month: 42_000_00 }), "a new version says what changed");
  const o2 = await W.shabana.post(`/hiring/candidates/${id}/offer`, { designation: "Relationship manager", dept: "OPS", joining_on: "2026-10-05", salary_month: 42_000_00, note: "Raised after the CEO's note" }); assert.equal(letters.length, 0);
  const ok = await W.dileep.post(`/hiring/offers/${o2.id}/approve`, { yes: true }); assert.equal(ok.letter_id, LETTER); assert.equal(letters.length, 1); assert.equal(letters[0].type, "offer"); assert.equal(letters[0].candidate_id, id); assert.equal(letters[0].fields.salary_month, "Rs. 42,000"); assert.equal(letters[0].fields.department, "Operations"); assert.equal(letters[0].fields.joining_date, "2026-10-05");
  refused(await W.shabana.try("POST", `/hiring/offers/${o2.id}/answer`, { accepted: true }), "not sent yet"); refused(await W.shabana.try("POST", `/hiring/candidates/${id}/join`, { joined_on: "2026-10-05" }), "joining needs an accepted offer");
  await W.shabana.post(`/hiring/offers/${o2.id}/sent`); await W.shabana.post(`/hiring/offers/${o2.id}/answer`, { accepted: true }); assert.equal(await stage(id), "accepted");
  const offers = (await W.dileep.get(`/hiring/candidates/${id}`)).offers; assert.deepEqual(offers.map((x: any) => [x.seq, x.state, x.salary_month]), [[1, "returned", 40_000_00], [2, "accepted", 42_000_00]], "the first version is kept as it was");
  // joining: the same record becomes a person, once
  const j = await W.shabana.post(`/hiring/candidates/${id}/join`, { joined_on: "2026-10-05" }); assert.equal(j.already, false); const p = (await w.db.one("select * from person where id=$1", [j.person_id]))!;
  assert.deepEqual([p.name, p.email, p.title, p.depts, p.joined_on, p.status], ["Asha Rao", "asha.rao@example.com", "Relationship manager", ["OPS"], "2026-10-05", "active"]); assert.equal((await w.db.one("select salary_month from person_private where person_id=$1", [p.id]))!.salary_month, 42_000_00);
  const c = (await w.db.one("select * from candidate where id=$1", [id]))!; assert.deepEqual([c.stage, c.person_id, c.start_on], ["hired", p.id, "2026-10-05"]); assert.deepEqual(onboarded, [[p.id, { candidate_id: id }]]);
  const again = await W.shabana.post(`/hiring/candidates/${id}/join`, { joined_on: "2026-10-05" }); assert.deepEqual(again, { person_id: p.id, already: true }); assert.equal(onboarded.length, 1, "onboarding is not started twice"); assert.equal(await count("person where name='Asha Rao'"), 1); assert.equal(await count("paper where type='CV' and stage='to_verify' and person_id=(select id from person where name='Asha Rao')"), 1, "the resume is already in their documents");
  refused(await move(id, "screening"), "a joined candidate is finished"); assert.deepEqual((await W.shabana.get(`/hiring/candidates/${id}`)).history.map((h: any) => h.to_stage), ["applied", "screening", "shortlisted", "interview", "selected", "offer", "accepted", "hired"]);
  const op = (await W.shabana.get("/hiring/openings")).rows.find((r: any) => r.id === opening.id); assert.deepEqual([op.state, op.filled_on, op.joined], ["filled", "2026-09-15", 1], "one position, one person joined"); assert.equal((await w.app.request(`/api/apply/${token}`)).status, 404, "a filled opening takes no more applications");
  // the People profile reads the same record
  const prof = (await hiringForPerson(w.db, (await loadMe(w.db, W.dileep.id))!, p.id))!; assert.equal(prof.opening.title, "School relationship manager"); assert.equal(prof.history.length, 8); assert.equal(prof.interviews[0].feedback[0].average, 4.5); assert.equal(await hiringForPerson(w.db, (await loadMe(w.db, W.ops.id))!, p.id), null);
  await W.shabana.patch(`/hiring/openings/${opening.id}`, { state: "open", positions: 40 });
});

test("Only HR and the CEO see candidates; an interviewer reaches only the people they interview, and never through the record routes", async () => {
  const a = await add("Bina Shah", { phone: "9848022222" }), b = await add("Chetan Kumar"); await W.shabana.post("/hiring/interviews", { candidate_id: a, at: "2026-09-18T11:00", interviewers: [W.mkt.id] }); const other = await W.shabana.post("/hiring/interviews", { candidate_id: b, at: "2026-09-18T12:00", interviewers: [W.ops.id] });
  for (const who of [W.fellow1, W.hrstaff, W.mkt, W.clerk]) { for (const path of ["/hiring/candidates", "/hiring/openings", `/hiring/candidates/${a}`]) assert.equal((await who.try("GET", path)).status, 403, path); refused(await move(a, "shortlisted", {}, who)); refused(await who.try("POST", "/hiring/candidates/bulk", { ids: [a], action: "screening" })); refused(await who.try("POST", "/hiring/candidates", { name: "X", role: "Y" })); refused(await who.try("POST", `/hiring/candidates/${a}/offer`, { designation: "X", dept: "OPS", joining_on: "2026-10-01", salary_month: 1 })); refused(await who.try("POST", "/hiring/openings", { title: "X", dept: "OPS" })); refused(await who.try("POST", "/hiring/interviews", { candidate_id: a, interviewers: [who.id] })); }
  const mine = await W.mkt.get("/hiring/interviews"); assert.deepEqual(mine.mine.map((x: any) => x.name), ["Bina Shah"]); assert.equal(/Chetan|9848022222|bina\.shah@/.test(JSON.stringify(mine)), false, "one candidate, no contact details");
  assert.equal((await W.mkt.try("POST", `/hiring/interviews/${other.id}/feedback`, { notes: "x" })).status, 404, "someone else's interview"); assert.equal((await W.shabana.try("POST", `/hiring/interviews/${other.id}/feedback`, { notes: "x" })).status, 403, "HR writes feedback only for interviews it takes");
  refused(await W.mkt.try("POST", `/hiring/interviews/${other.id}/state`, { state: "done" })); refused(await W.mkt.try("POST", `/hiring/interviews/${mine.mine[0].id}/state`, { state: "cancelled" }), "HR cancels"); await W.mkt.post(`/hiring/interviews/${mine.mine[0].id}/state`, { state: "no_show" }); refused(await W.mkt.try("POST", `/hiring/interviews/${mine.mine[0].id}/feedback`, { notes: "x" }), "nobody to rate");
  // the generic record routes: nothing for the interviewer, no stage moves for anyone, and no pay on the record
  for (const who of [W.mkt, W.ops, W.fellow1]) { assert.equal(JSON.stringify((await who.get("/r/candidate")).rows).includes("Bina"), false); assert.equal((await who.try("GET", `/r/candidate/${a}`)).status, 404); }
  const rec = await W.shabana.get(`/r/candidate/${a}`); assert.equal(/salary/.test(JSON.stringify(rec)), false); assert.equal((await W.shabana.try("POST", `/r/candidate/${a}/move`, { to: "hired" })).status, 400); assert.equal((await W.dileep.try("POST", `/r/candidate/${a}/move`, { to: "selected" })).status, 400);
  await W.shabana.patch(`/r/candidate/${a}`, { interviewer_id: W.fellow1.id, source: "Referral" }); assert.equal((await w.db.one("select interviewer_id from candidate where id=$1", [a]))!.interviewer_id, null, "the old interviewer column can no longer be set, so it opens the record to nobody");
  assert.equal((await W.dileep.get("/hiring/candidates")).rows.some((r: any) => r.id === a), true); assert.equal((await W.dileep.get(`/hiring/candidates/${a}`)).row.name, "Bina Shah");
});

test("Hold, reject and withdraw each need a reason and a person; coming back returns to where they were; rejecting withdraws an open offer", async () => {
  const id = await add("Dev Malhotra"); await move(id, "screening"); refused(await move(id, "on_hold"), "a reason is needed"); assert.equal((await move(id, "on_hold", { reason: "Travelling until October" })).status, 200);
  let c = (await W.shabana.get(`/hiring/candidates/${id}`)); assert.deepEqual([c.row.stage, c.row.reason, c.row.held_from, c.row.decided_by, c.next], ["on_hold", "Travelling until October", "screening", W.shabana.id, ["back"]]); assert.ok(c.row.decided_by_name);
  refused(await move(id, "selected"), "back to where they were first"); assert.equal((await move(id, "screening")).status, 200); assert.equal((await w.db.one("select reason from candidate where id=$1", [id]))!.reason, null);
  await move(id, "selected"); const o = await W.shabana.post(`/hiring/candidates/${id}/offer`, { designation: "Associate", dept: "OPS", joining_on: "2026-10-10", salary_month: 30_000_00 }); refused(await move(id, "shortlisted"), "an offer is under way"); refused(await move(id, "not_selected"));
  assert.equal((await move(id, "not_selected", { reason: "Budget for the role was withdrawn" })).status, 200); assert.equal((await w.db.one("select state from hire_offer where id=$1", [o.id]))!.state, "withdrawn"); refused(await W.dileep.try("POST", `/hiring/offers/${o.id}/approve`, { yes: true }));
  // on hold with an offer out: the answer waits until they are brought back, so a hold can't be skipped
  const h = await add("Hema Held"); await move(h, "selected"); const ho = await W.shabana.post(`/hiring/candidates/${h}/offer`, { designation: "Associate", dept: "OPS", joining_on: "2026-10-10", salary_month: 30_000_00 }); await W.dileep.post(`/hiring/offers/${ho.id}/approve`, { yes: true }); await W.shabana.post(`/hiring/offers/${ho.id}/sent`); await move(h, "on_hold", { reason: "Budget check" });
  refused(await W.shabana.try("POST", `/hiring/offers/${ho.id}/answer`, { accepted: true })); assert.equal(await stage(h), "on_hold"); await move(h, "offer"); await W.shabana.post(`/hiring/offers/${ho.id}/answer`, { accepted: true }); assert.equal(await stage(h), "accepted");
  c = await W.shabana.get(`/hiring/candidates/${id}`); assert.deepEqual(c.history.map((h: any) => [h.to_stage, h.reason]).slice(-2), [["offer", null], ["not_selected", "Budget for the role was withdrawn"]]); assert.ok(c.history.every((h: any) => h.by_name));
});

test("The public form takes only what it should: open openings, one PDF or DOCX up to 5 MB, sensible lengths, a hidden field left empty, and a few tries an hour", async () => {
  const before = await count("candidate"), no = async (r: Promise<Response> | Response, status: number, field?: string) => { const x = await r, j: any = await x.json(); assert.equal(x.status, status, JSON.stringify(j)); if (field) assert.equal(j.field, field); assert.equal(Object.keys(j).some((k) => !["error", "field"].includes(k)), false); };
  await no(apply({ token: "nope" }), 404); await no(apply({ token: "A".repeat(32) }), 404); assert.equal((await w.app.request("/api/apply/" + "A".repeat(32))).status, 404);
  const held = await W.shabana.post("/hiring/openings", { title: "Paused role", dept: "FIN", state: "on_hold" }), heldToken = (await w.db.one("select token from opening where id=$1", [held.id]))!.token; assert.ok(heldToken.length >= 32 && heldToken !== token); await no(apply({ token: heldToken }), 404);
  assert.equal((await apply({ headers: { "x-hq": "0" } })).status, 403, "a request other sites can make is refused");
  await no(apply({ file: null }), 400, "resume"); await no(apply({ file: { bytes: "MZ\u0090\u0000 not a pdf", name: "cv.pdf" } }), 400, "resume"); await no(apply({ file: { bytes: PDF, name: "cv.exe" } }), 400, "resume"); await no(apply({ file: { bytes: PDF, name: "cv.pdf", type: "image/png" } }), 400, "resume");
  await no(apply({ file: { bytes: Buffer.from("d0cf11e0a1b11ae1", "hex"), name: "cv.doc", type: "application/msword" } }), 400, "resume"); await no(apply({ file: { bytes: Buffer.from("504b0304aaaa", "hex"), name: "cv.docx", type: DOCX_TYPE } }), 400, "resume");
  const bigFile = await apply({ file: { bytes: Buffer.concat([Buffer.from(PDF), Buffer.alloc(5_000_001)]), name: "cv.pdf" } }); assert.ok([400, 413].includes(bigFile.status)); await bigFile.text();
  await no(apply({ fields: { name: "N".repeat(121) } }), 400, "name"); await no(apply({ fields: { name: " " } }), 400, "name"); await no(apply({ fields: { email: "not-an-email" } }), 400, "email"); await no(apply({ fields: { email: "" } }), 400, "email"); await no(apply({ fields: { phone: "call me" } }), 400, "phone"); await no(apply({ fields: { note: "x".repeat(2001) } }), 400, "note");
  const bot = await apply({ fields: { website: "http://spam.example" } }); assert.equal(bot.status, 200); assert.deepEqual(await bot.json(), { ok: true }); assert.equal(await count("candidate"), before, "nothing was saved from any of these");
  const good = await apply({ fields: { name: "Word User" }, file: { bytes: DOCX, name: "cv.docx", type: DOCX_TYPE } }); assert.equal(good.status, 200); assert.equal((await w.db.one("select f.mime from file f join candidate c on c.id=f.ref_id where f.kind='candidate' and c.name='Word User'"))!.mime, DOCX_TYPE);
  assert.equal(resumeKind(Buffer.from(PDF), "a.pdf"), "pdf"); assert.equal(resumeKind(Buffer.from(PDF), "a.docx"), null); assert.equal(resumeKind(DOCX, "a.docx", DOCX_TYPE), "docx");
  for (let i = 0; i < 10; i++) assert.equal((await apply({ ip: "203.0.113.9" })).status, 200); const logged = await count("hire_apply_log"); await no(apply({ ip: "203.0.113.9" }), 429); await no(apply({ ip: "203.0.113.9", file: null }), 429); assert.equal((await apply({ ip: "203.0.113.10" })).status, 200, "another address is not held up"); assert.equal(await count("hire_apply_log"), logged + 1, "a refused try leaves no row, so hammering can't fill the table");
  assert.equal(await count("file where kind='candidate' and uploaded_by is not null"), 0, "a resume from the form uses up nobody's daily allowance");
  const odd = await apply({ fields: { name: "Zed\u202e\u0000 Name\u0007" } }); assert.equal(odd.status, 200); assert.equal(await count("candidate where name='Zed Name'"), 1, "hidden characters are dropped");
  await apply({ fields: { name: "<img src=x onerror=alert(1)>" } }); assert.equal(await count("file where name ~ '[<>]'"), 0, "the file is named by HQ, not by the sender");
  assert.equal(await count("hire_apply_log where ip like '%203.0.113%'"), 0, "the address itself is not kept"); assert.equal(await count("notification where text like 'New applications: School relationship manager'"), 1, "HR is told once a day, not once an application");
});

test("A second application with the same email or phone on the same opening is kept and flagged, not merged", async () => {
  await apply({ fields: { name: "Esha Nair", email: "esha@example.com", phone: "98480 33333" } }); await apply({ fields: { name: "Esha N", email: "ESHA@example.com", phone: "9000000001" } }); await apply({ fields: { name: "E Nair", email: "other@example.com", phone: "+91-98480-33333" } });
  const other = await W.shabana.post("/hiring/openings", { title: "Trainer", dept: "LND" }), elsewhere = await W.shabana.post("/hiring/candidates", { name: "Esha Nair", email: "esha@example.com", opening_id: other.id }); assert.equal(elsewhere.dupe, false, "another opening is another application");
  const rows = (await W.shabana.get("/hiring/candidates")).rows.filter((r: any) => /^(Esha|E Nair)/.test(r.name) && r.opening_id === opening.id); assert.equal(rows.length, 3, "all three are kept"); assert.deepEqual(rows.map((r: any) => [r.name, r.dupe]).sort(), [["E Nair", true], ["Esha N", true], ["Esha Nair", false]]);
  const first = rows.find((r: any) => r.name === "Esha Nair"), d = await W.shabana.get(`/hiring/candidates/${first.id}`); assert.deepEqual(d.dupes.map((x: any) => x.name).sort(), ["E Nair", "Esha N"]);
  const flagged = rows.find((r: any) => r.name === "Esha N"); await W.shabana.patch(`/hiring/candidates/${flagged.id}`, { dupe: false }); assert.equal((await W.shabana.get("/hiring/candidates")).rows.find((r: any) => r.id === flagged.id).dupe, false, "HR clears the flag after looking");
  assert.equal((await W.shabana.post("/hiring/candidates", { name: "Esha Again", email: "esha@example.com", opening_id: opening.id })).dupe, true);
});

test("Bulk acts check each candidate, say how many were done, and leave the rest named", async () => {
  const ids: string[] = []; for (const nm of ["Bulk One", "Bulk Two", "Bulk Three", "Bulk Four", "Bulk Five", "Bulk Six"]) ids.push(await add(nm)); await move(ids[0], "screening"); await move(ids[1], "shortlisted");
  let r = await W.shabana.post("/hiring/candidates/bulk", { ids, action: "screening" }); assert.equal(r.done, 4); assert.deepEqual(r.skipped.map((x: any) => x.name).sort(), ["Bulk One", "Bulk Two"]); assert.match(r.skipped[0].why, /Already at/);
  r = await W.shabana.post("/hiring/candidates/bulk", { ids: ids.slice(0, 4), action: "shortlisted" }); assert.equal(r.done, 3); assert.equal(await stage(ids[3]), "shortlisted");
  refused(await W.shabana.try("POST", "/hiring/candidates/bulk", { ids, action: "not_selected" }), "a reason first"); refused(await W.shabana.try("POST", "/hiring/candidates/bulk", { ids, action: "hired" })); refused(await W.shabana.try("POST", "/hiring/candidates/bulk", { ids: [], action: "screening" })); refused(await W.shabana.try("POST", "/hiring/candidates/bulk", { ids, action: "assign", interviewers: [] }));
  r = await W.shabana.post("/hiring/candidates/bulk", { ids: ids.slice(0, 3), action: "assign", interviewers: [W.stores.id], mode: "Phone" }); assert.equal(r.done, 3); assert.equal(await stage(ids[0]), "interview"); assert.equal((await W.stores.get("/hiring/interviews")).mine.filter((x: any) => /^Bulk/.test(x.name)).length, 3);
  assert.equal((await W.stores.get("/hiring/interviews")).mine[0].at, null, "the time can be set later"); assert.equal(await count("notification where person_id=$1 and text='3 interviews for you'", [W.stores.id]), 1, "one notice, not one for each candidate"); assert.equal(await count("notification where person_id=$1 and text ilike '%interview%'", [W.stores.id]), 1);
  r = await W.shabana.post("/hiring/candidates/bulk", { ids: ids.slice(3), action: "not_selected", reason: "Role filled from the first round" }); assert.equal(r.done, 3); const rej = (await w.db.one("select stage, reason, decided_by, closed_at from candidate where id=$1", [ids[5]]))!; assert.deepEqual([rej.stage, rej.reason, rej.decided_by, !!rej.closed_at], ["not_selected", "Role filled from the first round", W.shabana.id, true]);
  assert.equal(await count("hire_move where candidate_id=any($1::uuid[]) and to_stage='not_selected' and by_id=$2", [ids, W.shabana.id]), 3);
});

test("Rates say how they are worked out and wait for five cases; counts carry the rows behind them", async () => {
  const x = await world("2026-09-15"), X = x.who; try {
    const op = await X.shabana.post("/hiring/openings", { title: "Trainer", dept: "LND", positions: 3, opened_on: "2026-09-01" }), mk = async (nm: string, to?: string) => { const c = await X.shabana.post("/hiring/candidates", { name: nm, opening_id: op.id }); if (to) await X.shabana.post(`/hiring/candidates/${c.id}/move`, { to, reason: "Not the right fit" }); return c.id as string; };
    const a = await mk("A", "selected"); await mk("B", "selected"); await mk("C", "selected"); const d = await mk("D", "not_selected"); await mk("E", "withdrawn"); const f6 = await mk("F");
    let f = Object.fromEntries((await X.shabana.get("/hiring/candidates")).figures.map((g: any) => [g.id, g]));
    assert.equal(f.selection.v, null); assert.match(f.selection.note, /Not enough data: 4 so far, 5 needed/); assert.match(f.selection.basis, /÷/); assert.equal(f.acceptance.v, null); assert.equal(f.attendance.v, null); assert.equal(f.time_to_fill.v, null);
    assert.deepEqual((await X.shabana.get("/hiring/candidates")).rows.find((r: any) => r.id === f6).next, ["screening", "shortlisted", "schedule", "on_hold", "not_selected", "withdrawn"], "the board offers what the panel offers"); assert.deepEqual([f.total.v, f.total.ids.length, f.stage_selected.v, f.stage_applied.ids, f.open_positions.v, f.month.v], [6, 6, 3, [f6], 3, 6]);
    await mk("G", "not_selected"); f = Object.fromEntries((await X.shabana.get("/hiring/openings")).figures.map((g: any) => [g.id, g])); assert.deepEqual([f.selection.v, f.selection.note, f.rejection.v, f.rejection.n], [60, "3 of 5", 40, 5]); assert.ok(f.rejection.ids.includes(d) && f.selection.ids.includes(a));
    // interviews: five held, four attended; one whose interviewer still owes feedback; one still ahead
    for (const [i, id] of [a, a, a, a, a].entries()) { const iv = await X.shabana.post("/hiring/interviews", { candidate_id: id, at: `2026-09-1${i}T10:00`, interviewers: [X.ops.id] }); await X.shabana.post(`/hiring/interviews/${iv.id}/state`, { state: i === 4 ? "no_show" : "done" }); if (i < 3) await X.ops.post(`/hiring/interviews/${iv.id}/feedback`, { ratings: { knowledge: 3, communication: 3, problem: 3, fit: 3 }, notes: "Fine", recommend: "hold", submit: true }); }
    await X.shabana.post("/hiring/interviews", { candidate_id: a, at: "2026-09-20T10:00", interviewers: [X.ops.id] }); await x.db.q("update candidate set stage_at='2026-09-05T10:00:00+05:30' where id=$1", [f6]);
    f = Object.fromEntries((await X.dileep.get("/hiring/candidates")).figures.map((g: any) => [g.id, g])); assert.deepEqual([f.attendance.v, f.attendance.note, f.upcoming.v, f.feedback_due.v, f.idle.ids], [80, "4 of 5", 1, 1, [f6]]);
    // one opening filled in 14 days
    await x.db.q("update opening set state='filled', filled_on='2026-09-15' where id=$1", [op.id]); f = Object.fromEntries((await X.shabana.get("/hiring/openings")).figures.map((g: any) => [g.id, g])); assert.deepEqual([f.time_to_fill.v, f.time_to_fill.note, f.open_positions.v], [14, "From 1 filled opening", 0]);
    // the sample: two openings and fifteen candidates, made once
    await x.hq((c) => hiringSample(c)); await x.hq((c) => hiringSample(c)); assert.equal(Number((await x.db.one("select count(*)::int n from opening where sample"))!.n), 2); assert.equal(Number((await x.db.one("select count(*)::int n from candidate where sample"))!.n), 15);
    assert.deepEqual((await x.db.q("select stage, count(*)::int n from candidate where sample group by 1 order by 1")).map((r) => `${r.stage}:${r.n}`), ["accepted:1", "applied:3", "interview:3", "not_selected:1", "offer:1", "on_hold:1", "screening:2", "selected:1", "shortlisted:1", "withdrawn:1"]);
  } finally { await x.db.close(); day("2026-09-15"); }
});

test("HR can add a resume later: PDF or Word only, and only a file they have just added", async () => {
  const id = await add("Resume Later"), up = async (by: World["who"][string], name: string, body: any) => (await (await w.app.request(`/api/files?name=${name}`, { method: "POST", headers: { "x-hq": "1", cookie: by.cookie }, body })).json() as any).id as string;
  refused(await W.shabana.try("PATCH", `/hiring/candidates/${id}`, { files: [await up(W.shabana, "notes.txt", "plain words")] })); refused(await W.shabana.try("PATCH", `/hiring/candidates/${id}`, { files: [await up(W.ops, "cv.pdf", PDF)] }), "someone else's file");
  await W.shabana.patch(`/hiring/candidates/${id}`, { files: [await up(W.shabana, "cv.pdf", PDF)] }); assert.equal((await W.shabana.get(`/hiring/candidates/${id}`)).files[0].name, "cv.pdf");
});

test("Two people pressing Joined at the same moment still make one employee", async () => {
  const id = await add("Twice Pressed"); await move(id, "selected"); const o = await W.shabana.post(`/hiring/candidates/${id}/offer`, { designation: "Associate", dept: "OPS", joining_on: "2026-10-10", salary_month: 30_000_00 }); await W.dileep.post(`/hiring/offers/${o.id}/approve`, { yes: true }); await W.shabana.post(`/hiring/offers/${o.id}/sent`); await W.shabana.post(`/hiring/offers/${o.id}/answer`, { accepted: true });
  const r = await Promise.all([W.shabana, W.dileep].map((p) => p.try("POST", `/hiring/candidates/${id}/join`, {}))); assert.deepEqual(r.map((x) => x.body.already).sort(), [false, true]); assert.equal(await count("person where name='Twice Pressed'"), 1);
});

test("When HQ can't tell where applications come from, they share a wider count instead of locking everyone out after a few", async () => {
  delete process.env.TRUST_PROXY; try { for (let i = 0; i < 12; i++) assert.equal((await apply()).status, 200); } finally { process.env.TRUST_PROXY = "1"; }
});

test("The upgrade runs again safely and moves an older candidate's interviewer into an interview", async () => {
  const c = await W.shabana.post("/r/candidate", { name: "Older Record", role: "Trainer", for_dept: "LND" }); await w.db.q("update candidate set stage='interview', interviewer_id=$2, interview_on='2026-08-01', interview_notes='Good' where id=$1", [c.id, W.ops.id]); const all = await count("candidate");
  const sql = readFileSync(new URL("../db/019_hiring.sql", import.meta.url), "utf8"); for (let i = 0; i < 2; i++) await w.db.exec(sql);
  const r = (await w.db.one("select stage, interviewer_id, interview_notes from candidate where id=$1", [c.id]))!; assert.deepEqual([r.stage, r.interviewer_id, r.interview_notes], ["interview", null, "Good"]); assert.equal(await count("candidate"), all); assert.equal(await count("hire_interview i join hire_interviewer x on x.interview_id=i.id where i.candidate_id=$1 and x.person_id=$2", [c.id, W.ops.id]), 1);
});

test("HR is told once about interviews tomorrow, feedback two days overdue and offers five days unanswered; nothing else happens", async () => {
  const told = (like: string) => count("notification where person_id=$1 and text like $2", [W.shabana.id, like]), a = await add("Jobs Tomorrow"), b = await add("Jobs Overdue"), c = await add("Jobs Offer");
  await W.shabana.post("/hiring/interviews", { candidate_id: a, at: "2026-09-16T10:00", interviewers: [W.ops.id] }); await W.shabana.post("/hiring/interviews", { candidate_id: b, at: "2026-09-12T10:00", interviewers: [W.loader.id] });
  await move(c, "selected"); const o = await W.shabana.post(`/hiring/candidates/${c}/offer`, { designation: "Associate", dept: "OPS", joining_on: "2026-10-20", salary_month: 28_000_00 }); await W.dileep.post(`/hiring/offers/${o.id}/approve`, { yes: true }); await W.shabana.post(`/hiring/offers/${o.id}/sent`);
  await w.db.q("update hire_apply_log set at=now()-interval '3 days'"); await runJobs(w.db); await runJobs(w.db); assert.equal(await count("hire_apply_log"), 0, "the form's own log is cleared after two days"); assert.equal(await told("Interview tomorrow: Jobs Tomorrow%"), 1); assert.equal(await told("Feedback overdue: Jobs Overdue"), 1); assert.equal(await told("No answer to the offer yet%"), 0, "only after five days");
  day("2026-09-21"); await runJobs(w.db); await runJobs(w.db); assert.equal(await told("No answer to the offer yet: Jobs Offer"), 1); assert.equal(await told("Feedback overdue: Jobs Overdue"), 1); assert.equal(await stage(c), "offer", "the offer is still for a person to answer"); assert.equal((await w.db.one("select state from hire_offer where id=$1", [o.id]))!.state, "sent");
  assert.equal(await count("mail where at>now()-interval '1 hour'"), 0, "no mail is written by any of this");
});

test("A vacancy asks its own questions and has its own steps, and the answers are kept with the application", async () => {
  const q = [{ label: "Which classes have you taught?", type: "select", options: ["6 to 8", "9 and 10"], required: true }, { label: "Can you travel?", type: "yesno" }];
  const op = await W.shabana.post("/hiring/openings", { title: "Robotics trainer", dept: "LND", positions: 1, location: "Hyderabad", job_type: "Full time", questions: q, steps: ["screening", "exam", "nonsense"] });
  const o = (await W.shabana.get("/hiring/openings")).rows.find((r: any) => r.id === op.id); assert.deepEqual(o.steps, ["screening", "exam"]); const [a, b] = o.questions;
  refused(await W.shabana.try("POST", "/hiring/openings", { title: "X", dept: "LND", questions: [{ label: "Pick", type: "select", options: ["only"] }] }), "two choices");
  const missing = await apply({ token: o.token }); assert.equal(missing.status, 400); assert.equal(((await missing.json()) as any).field, a.id);
  const badLink = await apply({ token: o.token, fields: { answers: JSON.stringify({ [a.id]: "6 to 8" }), linkedin: "https://evil.test/me" } }); assert.equal(badLink.status, 400);
  const good = await apply({ token: o.token, fields: { name: "Kiran Test", experience: "1 to 3 years", city: "Hyderabad", answers: JSON.stringify({ [a.id]: "9 and 10", [b.id]: "Yes", stray: "ignored" }), history: JSON.stringify([{ role: "Trainer", company: "A school", from: "2024", to: "2026" }, {}]) } }); assert.equal(good.status, 200, await good.clone().text());
  const row = (await W.shabana.get("/hiring/candidates")).rows.find((r: any) => r.name === "Kiran Test"); assert.equal(row.experience, "1 to 3 years"); assert.deepEqual(row.next.slice(0, 2), ["screening", "exam"]);
  const full = await W.shabana.get(`/hiring/candidates/${row.id}`); assert.deepEqual(full.row.answers, [{ label: q[0].label, answer: "9 and 10" }, { label: q[1].label, answer: "Yes" }]); assert.equal(full.row.profile.jobs.length, 1);
  { const m = await move(row.id, "exam"); assert.equal(m.status, 200, JSON.stringify(m.body)); } assert.ok((await W.shabana.get(`/hiring/candidates/${row.id}`)).next.includes("selected"), "no interview step, so they are selected from the exam");
  await W.shabana.post(`/hiring/candidates/${row.id}/review`, { rating: 4, note: "Clear answers" }); assert.equal((await W.shabana.get(`/hiring/candidates/${row.id}`)).row.rating, 4); refused(await W.shabana.try("POST", `/hiring/candidates/${row.id}/review`, { rating: 9 }));
});

test("The candidate is written to at each step unless HR says not, and never at a made-up address", async () => {
  const sent = (id: string) => w.db.q("select subject, body, ics, to_addr, status from mail where candidate_id=$1 order by at, id", [id]);
  const fake = await add("Made Up"); assert.equal(((await move(fake, "screening")) as any).body.mailed, false); assert.equal((await sent(fake)).length, 0);
  const id = await add("Real Person", { email: "real.person@school-test.in" });
  assert.equal(((await move(id, "screening", { message: "Thank you for your patience." })) as any).body.mailed, true); assert.equal(((await move(id, "shortlisted", { tell: false })) as any).body.mailed, false);
  refused(await W.shabana.try("POST", "/hiring/interviews", { candidate_id: id, at: "2026-09-25T11:00", mode: "Video", place: "", interviewers: [W.ops.id] }), "the Teams link");
  await W.shabana.post("/hiring/interviews", { candidate_id: id, at: "2026-09-25T11:00", mode: "Video", place: "https://teams.microsoft.com/l/meetup-join/abc", interviewers: [W.ops.id] });
  await move(id, "not_selected", { reason: "Internal reason that stays inside" });
  const list = await sent(id), of = (t: string) => list.find((m: any) => m.subject.includes(t))!, all = [of("being screened"), of("Interview for"), of("Your application for School relationship manager")].map((m, i) => (i === 2 ? list.find((x: any) => x.body.includes("not be taking"))! : m)); assert.equal(list.length, 3); assert.match(all[0].body, /^Dear Real,/); assert.match(all[0].body, /Thank you for your patience/); assert.match(all[1].body, /teams\.microsoft\.com/); assert.match(all[1].body, /11:00 am \(India time\)/); assert.match(all[1].ics, /DTSTART:20260925T053000Z/);
  assert.doesNotMatch(all[2].body, /Internal reason/); assert.ok(all.every((m: any) => m.status === "waiting"), "nothing leaves while email isn't set up");
});
