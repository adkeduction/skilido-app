// One person all the way through HQ, with every module real: applies, is interviewed, gets an approved offer letter, joins, hands in documents, is reviewed and given a rise, and leaves with a relieving letter.
import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { day, pdf as upload, refused, world, type World } from "./help.ts"; import { setClock } from "../server/util.ts"; import { runJobs } from "../server/jobs.ts";
let w: World, W: World["who"], cand = "", person = "";
/** The version the CEO is looking at, which an approval must name. */
const seen = async (id: string) => ({ stamp: (await W.dileep.get(`/letters/${id}`)).stamp });
before(async () => { process.env.TRUST_PROXY = "1"; w = await world("2026-09-15"); W = w.who;
  await W.dileep.post("/letters/signatory", { name: "Test Signatory", title: "Director" }); for (const t of (await W.shabana.get("/letters/templates")).rows) if (["offer", "increment", "relieving_experience"].includes(t.type)) await W.dileep.post(`/letters/templates/${t.id}/approve`); });
after(async () => { delete process.env.TRUST_PROXY; setClock(null); await w.db.close(); });
const issue = async (id: string) => { await W.shabana.post(`/letters/${id}/send`); refused(await W.shabana.try("POST", `/letters/${id}/issue`), "not before the CEO approves"); await W.dileep.post(`/letters/${id}/approve`, await seen(id)); await W.shabana.post(`/letters/${id}/issue`); return W.shabana.get(`/letters/${id}`); };

test("Application to joining: the offer letter carries the approved terms, and nothing is typed twice", async () => {
  const o = await W.shabana.post("/hiring/openings", { title: "Relationship manager", dept: "OPS", positions: 1 }), token = (await W.shabana.get("/hiring/openings")).rows.find((r: any) => r.id === o.id).token;
  const f = new FormData(); for (const [k, v] of Object.entries({ name: "Test Joiner", email: "joiner@example.com", phone: "9848012345" })) f.set(k, v); f.set("resume", new File(["%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF"], "cv.pdf", { type: "application/pdf" }));
  assert.equal((await w.app.request(`/api/apply/${token}`, { method: "POST", headers: { "x-hq": "1", "x-forwarded-for": "10.9.9.9" }, body: f })).status, 200); cand = (await w.db.one("select id from candidate where name='Test Joiner'"))!.id;
  for (const to of ["screening", "shortlisted"]) await W.shabana.post(`/hiring/candidates/${cand}/move`, { to }); const iv = await W.shabana.post("/hiring/interviews", { candidate_id: cand, at: "2026-09-16T11:00", mode: "Video", interviewers: [W.ops.id] });
  const home = await W.shabana.get("/hr/home"); assert.equal(home.hiring.upcoming[0].name, "Test Joiner"); assert.equal(home.hiring.stages.find((x: any) => x.id === "interview").v, 1); const cal = await W.dileep.get("/plan/company?month=2026-09"); assert.ok(JSON.stringify(cal).includes("Test Joiner, round 1"), "the interview is on the company calendar");
  await W.ops.post(`/hiring/interviews/${iv.id}/feedback`, { ratings: { knowledge: 4, communication: 4, problem: 4, fit: 4 }, notes: "Good", recommend: "yes", submit: true }); await W.shabana.post(`/hiring/candidates/${cand}/move`, { to: "selected" });
  const of = await W.shabana.post(`/hiring/candidates/${cand}/offer`, { designation: "Relationship manager", dept: "OPS", joining_on: "2026-09-21", salary_month: 40_000_00 }), ok = await W.dileep.post(`/hiring/offers/${of.id}/approve`, { yes: true });
  const l = await issue(ok.letter_id); assert.match(l.ref, /^LTR-/); assert.deepEqual([l.fields.salary_month, l.fields.joining_date, l.fields.department], ["Rs. 40,000", "2026-09-21", "Operations"]);
  await W.shabana.post(`/hiring/offers/${of.id}/sent`); await W.shabana.post(`/hiring/offers/${of.id}/answer`, { accepted: true }); day("2026-09-21"); person = (await W.shabana.post(`/hiring/candidates/${cand}/join`, {})).person_id;
  const c = await W.shabana.get(`/onboarding/of/${person}`), at = (code: string) => c.items.find((i: any) => i.code === code).status; assert.equal(at("offer"), "verified", "the issued offer letter is already on file"); assert.equal(at("cv"), "submitted", "the resume waits for HR's check"); assert.equal(at("bank"), "pending");
  const pdf = await w.app.request(`/api/letters/${ok.letter_id}/pdf`, { headers: { cookie: W.shabana.cookie } }); assert.equal(pdf.status, 200, "the letter still opens after they join"); const tech = await W.rakesh.get("/today"); assert.ok([...tech.today, ...tech.soon].some((i: any) => i.kind === "onboard" && /Test Joiner/.test(i.title)), "Technology sees its onboarding task on Today");
  const p = await W.shabana.get(`/people/${person}/profile`); for (const k of ["fellow1", "clerk"]) refused(await W[k].try("GET", `/people/${person}/profile`)); assert.ok(JSON.stringify(p).includes(l.ref), "the letter is on their profile"); assert.equal((await W.shabana.get("/hr/home")).onboarding.figs.onboarding, 1);
});

test("Missing documents remind HR after three days, once", async () => { day("2026-09-25"); await runJobs(w.db, true); await runJobs(w.db, true); const n = await w.db.q("select 1 from notification where person_id=$1 and text ilike '%Test Joiner%' and text ilike '%document%' and at > '2026-09-24'", [W.shabana.id]); assert.equal(n.length, 1); });

test("A rise recommended in a review is the CEO's decision, and its letter shows the old and new pay", async () => {
  const { propose } = await import("../server/growth.ts"), { act, loadMe } = await import("../server/ctx.ts"); await act(w.db, (await loadMe(w.db, W.shabana.id))!, (c) => propose(c, { kind: "increment", person_id: person, note: "Strong first months" })); const row = (await W.dileep.get("/growth/reviews")).proposals.find((x: any) => x.person_id === person);
  refused(await W.shabana.try("POST", `/growth/proposals/${row.id}/decide`, { yes: true, salary_month: 44_000_00 })); const r = await W.dileep.post(`/growth/proposals/${row.id}/decide`, { yes: true, salary_month: 44_000_00 }); assert.ok(r.letter_id, "a letter is drafted"); const l = await W.shabana.get(`/letters/${r.letter_id}`); assert.equal(l.state, "draft"); assert.deepEqual([l.fields.salary_month, l.fields.new_salary_month], ["Rs. 40,000", "Rs. 44,000"]); assert.equal((await issue(r.letter_id)).state, "issued");
});

test("Leaving hands the work over and drafts the relieving letter, which the CEO approves", async () => {
  day("2026-11-30"); await W.ops.post("/plan/dept/OPS/entries", { title: "School visit report", kind: "task", on_date: "2026-12-02", due_on: "2026-12-04", owners: [person] }); await W.shabana.post(`/people/${person}/leave`); assert.equal((await w.db.one("select count(*)::int n from plan_entry where $1=any(owners) and state='planned'", [person]))!.n, 0);
  const l = (await w.db.one("select id, state, fields from letter where person_id=$1 and type='relieving_experience'", [person]))!; assert.equal(l.state, "draft", "nothing goes out by itself"); assert.equal(l.fields.last_working_date, "2026-11-30"); assert.equal((await issue(l.id)).state, "issued"); const h = (await W.shabana.get("/hr/home")).head; assert.equal(h.left, 1); assert.ok(h.turnover > 0);
});

test("The HR overview is for HR and the CEO only", async () => { for (const p of ["fellow1", "ops", "hrstaff", "clerk", "rakesh"]) assert.equal((await W[p].try("GET", "/hr/home")).status, 403, p); assert.ok((await W.dileep.get("/hr/home")).head.now > 5); });
