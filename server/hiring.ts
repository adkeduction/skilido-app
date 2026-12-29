// Recruitment: openings, applications (the public form too), the candidate pipeline, interviews with private feedback, offers and their negotiation, and joining.
// Rules kept here: only HR and the CEO see candidates and pay. An interviewer sees the people they are assigned to and only name, role, resume and their own feedback.
// Select, reject and hold are always a person's decision. An offer is drafted by HR, approved by the CEO and only then marked sent. A candidate who joins becomes a person once.
import { createHash, randomBytes } from "node:crypto"; import { bodyLimit } from "hono/body-limit";
import "./flow.ts";   // loaded first on purpose: it sets the older candidate hooks, which this file replaces below
import { act, audit, ceoId, headOf, loadMe, nextKey, notify, type Ctx, type Me } from "./ctx.ts"; import type { Db, Q, Row } from "./db.ts"; import type { Get, Post } from "./mod.ts";
import { addFile, fileReaders, filesOf, readFile } from "./files.ts"; import { savePay, savePerson } from "./people.ts"; import { create, guard, onCreate, onStage } from "./records.ts"; import { seesHr } from "./scope.ts";
import { adoptLetters, draftLetter, rupees } from "./letters.ts"; import { startOnboarding } from "./onboard.ts";
import { compose, reachable, tell, type Extra, type Kind } from "./hiremail.ts";
import { Fail, addDays, bad, days, denied, isDate, isId, missing, monthStart, nice, now, today } from "./util.ts";

/** The two calls into other modules, in one place so a test can watch them. */
export const hooks = { draftLetter, startOnboarding };
export const PIPE = ["applied", "screening", "shortlisted", "exam", "interview", "selected", "offer", "accepted", "hired"], OUT = ["on_hold", "not_selected", "withdrawn"];
const EARLY = ["applied", "screening", "shortlisted", "exam"], LABEL: Row = { applied: "Applied", screening: "Screening", shortlisted: "Shortlisted", exam: "Exam", interview: "Interview", selected: "Selected", offer: "Offer", accepted: "Accepted", hired: "Joined", on_hold: "On hold", not_selected: "Rejected", withdrawn: "Withdrawn" };
export const CRITERIA: [string, string][] = [["knowledge", "Knowledge for the role"], ["communication", "Communication"], ["problem", "Problem solving"], ["fit", "Attitude and fit"]];
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const MODES = ["In person", "Video", "Phone"], MAX_RESUME = 5_000_000, FEW = 5, IDLE = 7;
const hr = (c: Ctx) => { if (!c.sys && !seesHr(c.me)) throw denied("Hiring is with HR and the CEO."); }, hrOnly = (me: Me) => { if (!seesHr(me)) throw denied("Hiring is with HR and the CEO."); };
/** Control characters and the ones that turn text round are dropped: they can hide what a name or a note really says. */
const clean = (v: any) => String(v ?? "").replace(/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, "").trim();
const text = (v: any, most: number, label: string, f: string, need = false) => { const s = clean(v); if (need && !s) throw bad(`${label} is needed.`, f); if (s.length > most) throw bad(`${label} is too long. Keep it under ${most} characters.`, f); return s; };
const mail = (v: any, f = "email") => { const s = clean(v); if (s && (s.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))) throw bad("Check the email address.", f); return s || null; };
const phone = (v: any, f = "phone") => { const s = clean(v); if (s && !/^\+?[0-9][0-9 ()-]{6,18}$/.test(s)) throw bad("Check the phone number.", f); return s || null; };
const DIGITS = (col: string) => `right(regexp_replace(coalesce(${col},''),'\\D','','g'),10)`;

// the generic record routes can add and correct a candidate, but never move one: every move goes through this file, where it is checked and written to the history
guard.candidate = async () => { throw bad("Candidates are moved from Hiring, where each step asks for what it needs."); };
onStage.candidate = async () => {};
// a resume opens for HR, the CEO and the people interviewing that candidate
fileReaders.candidate = async (q, me, f) => seesHr(me) || !!(await q.one("select 1 from hire_interviewer x join hire_interview i on i.id=x.interview_id where i.candidate_id=$1 and x.person_id=$2 and i.state<>'cancelled'", [f.ref_id, me.id]));

/* ───────── what a vacancy asks and the steps it has */
export const STEPS = ["screening", "shortlisted", "exam", "interview"], DEFAULT_STEPS = ["screening", "shortlisted", "interview"], ASK = ["text", "long", "select", "yesno"];
export const EXPERIENCE = ["Fresher", "Under 1 year", "1 to 3 years", "3 to 5 years", "5 to 8 years", "8 years or more"], QUALIFICATION = ["Class 12", "Diploma", "Bachelor's degree", "Master's degree", "Doctorate", "Other"], NOTICE = ["Can join now", "15 days", "1 month", "2 months", "3 months or more"], JOB_TYPE = ["Full time", "Part time", "Internship", "Contract"];
export function questionsOf(v: any): Row[] {
  if (!Array.isArray(v) || v.length > 12) throw bad("Keep at most 12 questions.", "questions"); const ids = new Set<string>();
  return v.map((x: Row, n: number) => { const label = text(x?.label, 200, "Every question", "questions", true), type = ASK.includes(x?.type) ? x.type : "text", options = type === "select" ? [...new Set((Array.isArray(x.options) ? x.options : []).map((o: any) => clean(o).slice(0, 100)).filter(Boolean))].slice(0, 20) : [];
    if (type === "select" && options.length < 2) throw bad(`Give "${label}" at least two choices.`, "questions"); let id = /^q[a-z0-9]{1,12}$/.test(x?.id) && !ids.has(x.id) ? x.id : "q" + randomBytes(5).toString("hex"); ids.add(id); return { id, label, type, options, required: !!x?.required }; });
}
const stepsOf = (v: any) => { if (!Array.isArray(v)) throw bad("Choose the steps.", "steps"); return STEPS.filter((s) => v.includes(s)); };

/* ───────── openings */
const dept = async (q: Q, d: any, f = "dept") => { if (typeof d !== "string" || d === "LEAD" || !(await q.one("select 1 from department where code=$1", [d]))) throw bad("Choose a department.", f); return d; };
export async function saveOpening(c: Ctx, b: Row, id?: string) {
  hr(c); const was = id ? await c.one("select * from opening where id=$1 for update", [isId(id) ? id : null]) : null; if (id && !was) throw missing();
  const title = text(b.title ?? was?.title, 120, "The job title", "title", true), d = await dept(c, b.dept ?? was?.dept), about = text(b.description ?? was?.description, 6000, "The description", "description"), n = Number(b.positions ?? was?.positions ?? 1), state = String(b.state ?? was?.state ?? "open");
  if (!Number.isSafeInteger(n) || n < 1 || n > 500) throw bad("Enter how many people are needed.", "positions"); if (!["open", "on_hold", "closed", "filled"].includes(state)) throw bad("Choose open, on hold, closed or filled.", "state");
  const opened = b.opened_on ?? was?.opened_on ?? today(); if (!isDate(opened)) throw bad("Check the date it opened.", "opened_on");
  const extra = [text(b.location ?? was?.location, 120, "The location", "location"), text(b.job_type ?? was?.job_type, 40, "The job type", "job_type"), text(b.experience ?? was?.experience, 60, "The experience", "experience"), JSON.stringify(questionsOf(b.questions ?? was?.questions ?? [])), JSON.stringify(stepsOf(b.steps ?? was?.steps ?? DEFAULT_STEPS))]; const filled = state === "filled" ? b.filled_on || was?.filled_on || today() : null; if (filled && (!isDate(filled) || filled < opened)) throw bad("The date it was filled can't be before it opened.", "filled_on");
  const r = was ? (await c.one("update opening set title=$2, dept=$3, description=$4, positions=$5, state=$6, opened_on=$7, filled_on=$8 where id=$1 returning *", [id, title, d, about, n, state, opened, filled]))!
    : (await c.one("insert into opening(key,title,dept,description,positions,state,opened_on,filled_on,token,created_by,sample) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning *", [await nextKey(c, "JO"), title, d, about, n, state, opened, filled, randomBytes(24).toString("base64url"), c.sys ? null : c.me.id, c.sample]))!;
  await c.q("update opening set location=$2, job_type=$3, experience=$4, questions=$5, steps=$6 where id=$1", [r.id, ...extra]);
  await audit(c, was ? (was.state !== state ? `marked ${state.replace("_", " ")}` : "changed") : "added", "opening", r.id, title); c.touched.add("candidate"); return { id: r.id as string, key: r.key as string };
}
export async function openings(q: Q, me: Me) {
  hrOnly(me); const rows = await q.q(`select o.*, d.name dept_name, coalesce((select jsonb_object_agg(stage, n) from (select stage, count(*)::int n from candidate where opening_id=o.id group by 1) s), '{}') stages,
    (select count(*)::int from candidate where opening_id=o.id) applicants, (select count(*)::int from candidate where opening_id=o.id and stage='hired') joined from opening o join department d on d.code=o.dept order by array_position(array['open','on_hold','filled','closed'], o.state), o.opened_on desc, o.created_at desc limit 500`);
  return { rows, figures: await figures(q), stages: [...PIPE, ...OUT].map((id) => ({ id, label: LABEL[id] })) };
}

/* ───────── candidates */
const lock = async (c: Ctx, id: string) => { const r = isId(id) ? await c.one("select * from candidate where id=$1 for update", [id]) : null; if (!r) throw missing(); return r; };
/** The one place a candidate's stage changes: the stage, who decided, the reason, and a history row, together. */
async function setStage(c: Ctx, r: Row, to: string, reason = "") {
  const out = OUT.includes(to), done = ["hired", "not_selected", "withdrawn"].includes(to), by = c.sys ? null : c.me.id, decides = out || to === "selected";
  await c.q(`update candidate set stage=$2, stage_at=hq_now(), updated_at=hq_now(), rev=rev+1, closed_at=${done ? "coalesce(closed_at,hq_now())" : "null"}, held_from=$3, reason=$4, decided_by=case when $5 then $6::uuid else decided_by end, decided_at=case when $5 then hq_now() else decided_at end where id=$1`, [r.id, to, out ? (OUT.includes(r.stage) ? r.held_from : r.stage) : null, out ? reason : null, decides, by]);
  await c.q("insert into hire_move(candidate_id,from_stage,to_stage,reason,by_id) values($1,$2,$3,$4,$5)", [r.id, r.stage, to, reason || null, by]); await audit(c, "moved", "candidate", r.id, r.name, { from: LABEL[r.stage], to: LABEL[to] }); c.touched.add("candidate");
}
const nextInterview = (c: Ctx, id: string) => c.q("update candidate set interview_on=(select min((at at time zone 'Asia/Kolkata')::date) from hire_interview where candidate_id=$1 and state='scheduled' and at is not null) where id=$1", [id]);
/** The earliest other application on the same opening with the same email or phone. A flag for HR to look at: nothing is merged or refused. */
async function dupeOf(q: Q, opening: string | null, email: string | null, ph: string | null) {
  if (!opening || (!email && !ph)) return null; const d = (ph || "").replace(/\D/g, "").slice(-10);
  return (await q.one(`select id from candidate where opening_id=$1 and (($2::text is not null and lower(email)=lower($2)) or ($3<>'' and length($3)>=7 and ${DIGITS("phone")}=$3)) order by created_at limit 1`, [opening, email, d]))?.id || null;
}
async function insertCandidate(c: Ctx, v: Row) {
  const o = v.opening_id ? await c.one("select * from opening where id=$1", [v.opening_id]) : null, role = v.role || o?.title, d = v.for_dept || o?.dept || null; if (!role) throw bad("Choose the opening, or write the role.", "role");
  const r = (await c.one("insert into candidate(key,stage,owner_id,created_by,sample,name,role,for_dept,email,phone,source,opening_id,dupe_of,via,note) values($1,'applied',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) returning *",
    [await nextKey(c, "CA"), await headOf(c, "HR"), c.sys ? null : c.me.id, c.sample, v.name, role, d, v.email, v.phone, v.source || null, o?.id || null, await dupeOf(c, o?.id || null, v.email, v.phone), v.via || "hr", v.note || null]))!;
  if (v.profile || v.answers) await c.q("update candidate set profile=$2, answers=$3 where id=$1", [r.id, JSON.stringify(v.profile || {}), JSON.stringify(v.answers || [])]);
  await c.q("insert into hire_move(candidate_id,from_stage,to_stage,by_id) values($1,null,'applied',$2)", [r.id, c.sys ? null : c.me.id]); await audit(c, v.via === "form" ? "applied" : "added", "candidate", r.id, r.name); c.touched.add("candidate"); return r;
}
/** A candidate added from the New menu starts the same history, and is checked for a repeat, like any other. */
onCreate.candidate = async (c, r) => {
  await c.q("insert into hire_move(candidate_id,from_stage,to_stage,by_id) values($1,null,'applied',$2)", [r.id, c.sys ? null : c.me.id]); c.touched.add("candidate");
};
/** Ties a resume this person has just added to the candidate. The latest one is the one shown; earlier ones stay. */
async function addResume(c: Ctx, id: string, files: any) {
  if (files == null || (Array.isArray(files) && !files.length)) return; if (!Array.isArray(files) || files.length > 1 || !isId(files[0])) throw bad("Add one resume.", "files");
  if (!(await c.one("update file set kind='candidate', ref_id=$3 where id=$1 and uploaded_by=$2 and kind is null and mime=any($4::text[]) returning id", [files[0], c.me.id, id, ["application/pdf", DOCX]]))) throw bad("The resume should be a PDF or Word (DOCX) file you have just added.", "files");
}
export async function addCandidate(c: Ctx, b: Row) {
  hr(c); const opening: string | null = isId(b.opening_id) ? (await c.one("select id from opening where id=$1", [b.opening_id]))?.id || null : null; if (b.opening_id && !opening) throw bad("Choose an opening from the list.", "opening_id");
  const r = await insertCandidate(c, { name: text(b.name, 120, "Their name", "name", true), email: mail(b.email), phone: phone(b.phone), source: text(b.source, 60, "The source", "source"), note: text(b.note, 2000, "The note", "note"), role: text(b.role, 120, "The role", "role"), for_dept: b.for_dept ? await dept(c, b.for_dept, "for_dept") : null, opening_id: opening });
  await addResume(c, r.id, b.files);
  return { id: r.id as string, key: r.key as string, dupe: !!r.dupe_of };
}
export async function editCandidate(c: Ctx, id: string, b: Row) {
  hr(c); const r = await lock(c, id), v: Row = {}; if (b.name !== undefined) v.name = text(b.name, 120, "Their name", "name", true); if (b.email !== undefined) v.email = mail(b.email); if (b.phone !== undefined) v.phone = phone(b.phone); if (b.source !== undefined) v.source = text(b.source, 60, "The source", "source") || null; if (b.note !== undefined) v.note = text(b.note, 2000, "The note", "note") || null; if (b.role !== undefined) v.role = text(b.role, 120, "The role", "role", true);
  if (b.dupe === false) v.dupe_of = null;   // HR looked and it is a different person
  await addResume(c, r.id, b.files); const k = Object.keys(v); if (!k.length) { if (b.files?.length) { await audit(c, "added a resume", "candidate", r.id, r.name); c.touched.add("candidate"); } return; } await c.q(`update candidate set ${k.map((x, i) => `${x}=$${i + 2}`).join(", ")}, rev=rev+1, updated_at=hq_now() where id=$1`, [r.id, ...k.map((x) => v[x])]); await audit(c, "changed", "candidate", r.id, v.name || r.name, { fields: k }); c.touched.add("candidate");
}
/** HR's own reading of an application: one to five and why. It decides nothing by itself. */
export async function review(c: Ctx, id: string, b: Row) {
  hr(c); const r = await lock(c, id), n = b.rating == null || b.rating === "" ? null : Number(b.rating); if (n != null && (!Number.isInteger(n) || n < 1 || n > 5)) throw bad("Rate them from 1 to 5.", "rating");
  await c.q("update candidate set rating=$2, rating_note=$3, updated_at=hq_now(), rev=rev+1 where id=$1", [r.id, n, text(b.note, 1000, "Your note", "note") || null]); await audit(c, "reviewed an application", "candidate", r.id, r.name); c.touched.add("candidate");
}
export async function mailPreview(q: Q, me: Me, id: string, kind: string, f: Row = {}) {
  hrOnly(me); const r = isId(id) ? await q.one("select * from candidate where id=$1", [id]) : null; if (!r) throw missing(); if (kind === "interview") {   // what scheduling would send, from what is typed so far
    const round = (await q.one("select coalesce(max(round),0)+1 n from hire_interview where candidate_id=$1 and state<>'cancelled'", [id]))!.n, m = await compose(q, r, "interview", { at: when(f.at), mode: MODES.includes(f.mode) ? f.mode : "In person", place: String(f.place || "").trim().slice(0, 300), instructions: instructions(f), note: note(f), round: Number(round) });
    return { to: r.email, can: reachable(r), subject: m.subject, body: m.body, attachment: f.at ? { name: "invite.ics" } : null };
  }
  if (!["screening", "shortlisted", "selected", "not_selected", "offer"].includes(kind)) throw bad("There is no standard email for that.");
  const letter = kind === "offer" ? await offerLetter(q, r.id, await q.one("select * from hire_offer where candidate_id=$1 order by seq desc limit 1", [r.id])) : null;
  const m = await compose(q, r, kind as Kind, { file_id: letter?.file_id }); return { to: r.email, can: reachable(r), subject: m.subject, body: m.body, attachment: letter ? { name: "Offer letter.pdf", url: `/api/letters/${letter.id}/pdf` } : null };
}
/** The issued letter that goes with an offer: the one drafted at approval, or one HR issued for it since. */
const offerLetter = async (q: Q, candidate: string, o?: Row) => (o ? q.one("select id, file_id from letter where type in ('offer','revised_offer') and candidate_id=$1 and state='issued' and file_id is not null and (id=$2 or created_at>=$3) order by created_at desc limit 1", [candidate, o.letter_id, o.approved_at]) : undefined);
/** Moves a candidate. What each stage needs is asked for here, and the stages that belong to an offer or to joining are reached only through those acts. */
export async function moveCandidate(c: Ctx, id: string, to: string, b: Row = {}) {
  hr(c); const r = await lock(c, id); if (!Object.hasOwn(LABEL, to)) throw bad("That stage doesn't exist.", "to"); if (r.stage === to) return { stage: to }; if (r.stage === "hired") throw bad("They have joined, so this is finished. Use People from now on.");
  if (OUT.includes(to)) {
    const why = text(b.reason, 500, "The reason", "reason"); if (!why) throw bad(to === "on_hold" ? "Say why they are on hold." : to === "withdrawn" ? "Say why they withdrew." : "Say why they are not going ahead.", "reason");
    if (to !== "on_hold") { await c.q("update hire_offer set state='withdrawn' where candidate_id=$1 and state in ('waiting','returned','approved','sent')", [r.id]); await c.q("update hire_interview set state='cancelled' where candidate_id=$1 and state='scheduled'", [r.id]); await nextInterview(c, r.id); }
    await setStage(c, r, to, why); return { stage: to, mailed: to === "not_selected" && b.tell !== false ? await tell(c, r, "not_selected", { note: note(b) }) : false };
  }
  if (OUT.includes(r.stage)) { const back = r.held_from || "applied"; if (to !== back) throw bad(`They were at “${LABEL[back]}” before. Bring them back there first.`, "to"); await setStage(c, r, to, text(b.reason, 500, "The note", "reason")); return { stage: to }; }
  if (["offer", "accepted"].includes(r.stage)) throw bad("An offer is under way. Record its answer, or mark them rejected, withdrawn or on hold with a reason.", "to");
  if (to === "offer") throw bad("Draft the offer and they move to Offer.", "to"); if (to === "accepted") throw bad("They move to Accepted when the answer to a sent offer is recorded.", "to"); if (to === "hired") throw bad("Mark them joined once they have accepted, with the joining date.", "to");
  if (to === "interview") { if (b.interviewers || b.at) { await schedule(c, { ...b, candidate_id: r.id }, r); if (!EARLY.includes(r.stage)) await setStage(c, r, "interview"); return { stage: "interview" }; } if (!(await c.one("select 1 from hire_interview where candidate_id=$1 and state in ('scheduled','done')", [r.id]))) throw bad("Schedule the interview and choose who takes it.", "interviewers"); }
  await setStage(c, r, to, text(b.reason, 500, "The note", "reason"));
  let mailed = false;   // only a move forward is written to them; stepping back after a mistake says nothing
  if (b.tell !== false && ["screening", "shortlisted", "exam", "selected"].includes(to) && PIPE.indexOf(to) > PIPE.indexOf(r.stage)) mailed = await tell(c, r, to as Kind, { note: note(b), at: to === "exam" ? when(b.at) : null, place: to === "exam" ? text(b.place, 300, "The place or link", "place") : "", instructions: to === "exam" ? instructions(b) : "" });
  return { stage: to, mailed };
}
const note = (b: Row) => text(b.message, 1000, "The message", "message"), instructions = (b: Row) => text(b.instructions, 2000, "The instructions", "instructions");
/** The same act on many candidates. Each is checked by itself: those it does not fit are left as they were and named in the answer. */
export async function bulk(c: Ctx, b: Row) {
  hr(c); const ids: string[] = Array.isArray(b.ids) ? [...new Set(b.ids as string[])] : []; if (!ids.length || ids.length > 200 || ids.some((x) => !isId(x))) throw bad("Choose up to 200 candidates.", "ids"); if (!["screening", "shortlisted", "not_selected", "assign"].includes(b.action)) throw bad("Choose what to do.", "action");
  if (b.action === "not_selected" && !text(b.reason, 500, "The reason", "reason")) throw bad("Say why they are not going ahead.", "reason"); if (b.action === "assign") await who(c, b.interviewers);
  const done: string[] = [], skipped: Row[] = [];
  for (const id of ids) { await c.q("savepoint one_candidate"); let name = ""; const sent = c.sends.length;
    try { const r = await c.one("select name, stage from candidate where id=$1", [id]); if (!r) throw missing(); name = r.name;
      if (b.action === "screening" && r.stage !== "applied") throw bad(`Already at ${LABEL[r.stage]}.`); if (b.action === "shortlisted" && !["applied", "screening"].includes(r.stage)) throw bad(`Already at ${LABEL[r.stage]}.`);
      if (b.action === "assign") await schedule(c, { candidate_id: id, interviewers: b.interviewers, at: b.at, mode: b.mode, place: b.place, instructions: b.instructions, tell: b.tell, message: b.message }, undefined, true); else await moveCandidate(c, id, b.action, { reason: b.reason, tell: b.tell, message: b.message });
      await c.q("release savepoint one_candidate"); done.push(id);
    } catch (e) { await c.q("rollback to savepoint one_candidate"); c.sends.length = sent; if (!(e instanceof Fail)) throw e; skipped.push({ id, name, why: e.message }); } }
  if (b.action === "assign" && done.length) for (const p of new Set(b.interviewers as string[])) await notify(c, p, done.length === 1 ? "An interview for you" : `${done.length} interviews for you`, { detail: told(when(b.at)), href: await hrefFor(c, p), level: "act" });   // one notice, not one for each candidate
  return { done: done.length, skipped };
}
export async function candidates(q: Q, me: Me) {
  hrOnly(me); const rows = await q.q(`select c.id, c.key, c.name, c.role, c.for_dept, c.email, c.phone, c.source, c.stage, c.stage_at, c.created_at, c.opening_id, c.via, c.interview_on, c.person_id, c.reason, c.held_from, c.rating, c.profile->>'experience' experience, o.steps, c.dupe_of is not null dupe, o.title opening,
    (select json_build_object('id',f.id,'name',f.name,'mime',f.mime) from file f where f.kind='candidate' and f.ref_id=c.id order by f.at desc limit 1) resume,
    (select x.state from hire_offer x where x.candidate_id=c.id order by x.seq desc limit 1) offer, exists(select 1 from hire_interview i where i.candidate_id=c.id and i.state<>'cancelled') met,
    (select count(*)::int from hire_interview i join hire_interviewer w on w.interview_id=i.id where i.candidate_id=c.id and (i.state='done' or (i.state='scheduled' and i.at<$1)) and not exists(select 1 from hire_feedback f where f.interview_id=i.id and f.person_id=w.person_id and f.submitted_at is not null)) feedback_due
    from candidate c left join opening o on o.id=c.opening_id order by c.created_at desc limit 3000`, [now().toISOString()]);
  for (const r of rows) { r.next = nextFor(me, r, r.offer ? { state: r.offer } : undefined, r.met, r.steps); r.mailable = reachable(r); delete r.steps; }
  return { rows, openings: await q.q("select id, key, title, dept, state, steps from opening order by state<>'open', title"), figures: await figures(q), stages: [...PIPE, ...OUT].map((id) => ({ id, label: LABEL[id] })), criteria: CRITERIA, modes: MODES };
}
const interviewsOf = (q: Q, where: string, p: any[]) => q.q(`select i.id, i.candidate_id, i.round, i.at, i.mode, i.place, i.instructions, i.state, (select coalesce(json_agg(json_build_object('id',p.id,'name',p.name,'given',exists(select 1 from hire_feedback f where f.interview_id=i.id and f.person_id=p.id and f.submitted_at is not null)) order by p.name),'[]') from hire_interviewer w join person p on p.id=w.person_id where w.interview_id=i.id) interviewers,
  (select coalesce(json_agg(json_build_object('by',p.name,'ratings',f.ratings,'notes',f.notes,'recommend',f.recommend,'at',f.submitted_at) order by f.submitted_at),'[]') from hire_feedback f join person p on p.id=f.person_id where f.interview_id=i.id and f.submitted_at is not null) feedback from hire_interview i where ${where} order by i.round, i.created_at`, p);
/** What HR may do next with this candidate, so the screen offers that and nothing else. */
function nextFor(me: Me, r: Row, offer: Row | undefined, hasInterview: boolean, steps?: string[] | null): string[] {
  const has = (s: string) => (steps || DEFAULT_STEPS).includes(s), at = PIPE.indexOf(r.stage);
  const a: string[] = []; if (r.stage === "hired") return a; if (OUT.includes(r.stage)) return ["back"];
  for (const s of ["screening", "shortlisted", "exam"]) if (EARLY.includes(r.stage) && PIPE.indexOf(s) > at && has(s)) a.push(s);
  if (has("interview") && (EARLY.includes(r.stage) || r.stage === "interview")) a.push("schedule");
  // without an interview step, the last step the vacancy has is where someone is selected from
  if (r.stage === "interview" || (EARLY.includes(r.stage) && (hasInterview || (!has("interview") && !STEPS.some((s) => has(s) && PIPE.indexOf(s) > at))))) a.push("selected"); if (r.stage === "selected") a.push("draft_offer");
  if (r.stage === "offer") { if (!offer || ["returned", "declined", "withdrawn", "superseded"].includes(offer.state)) a.push("draft_offer"); else if (offer.state === "waiting") a.push(me.ceo ? "approve_offer" : "wait_ceo", "revise_offer"); else if (offer.state === "approved") a.push("send_offer", "revise_offer"); else if (offer.state === "sent") a.push("answer_offer", "revise_offer"); }
  if (r.stage === "accepted") a.push("join"); a.push("on_hold", "not_selected", "withdrawn"); return a;
}
export async function candidate(q: Q, me: Me, id: string) {
  hrOnly(me); const r = isId(id) ? await q.one("select c.*, p.name decided_by_name, e.name person_name from candidate c left join person p on p.id=c.decided_by left join person e on e.id=c.person_id where c.id=$1", [id]) : null; if (!r) throw missing();
  const offers = await q.q("select o.*, d.name drafted_by_name, a.name approved_by_name from hire_offer o left join person d on d.id=o.drafted_by left join person a on a.id=o.approved_by where o.candidate_id=$1 order by o.seq", [id]), ints = await interviewsOf(q, "i.candidate_id=$1", [id]);
  return { row: r, opening: r.opening_id ? await q.one("select id, key, title, dept, state, steps from opening where id=$1", [r.opening_id]) : null, mailable: reachable(r), mails: await q.q("select id, subject, status, at from mail where candidate_id=$1 order by at desc limit 30", [id]), files: (await filesOf(q, "candidate", [id]))[id] || [], interviews: ints, offers,
    history: await q.q("select m.id, m.from_stage, m.to_stage, m.reason, m.at, p.name by_name from hire_move m left join person p on p.id=m.by_id where m.candidate_id=$1 order by m.id", [id]),
    dupes: r.opening_id ? await q.q(`select id, key, name, stage, created_at from candidate where id<>$1 and opening_id=$2 and (($3::text is not null and lower(email)=lower($3)) or ($4<>'' and length($4)>=7 and ${DIGITS("phone")}=$4)) order by created_at`, [id, r.opening_id, r.email, (r.phone || "").replace(/\D/g, "").slice(-10)]) : [],
    next: nextFor(me, r, offers.at(-1), ints.some((i) => i.state !== "cancelled"), r.opening_id ? (await q.one("select steps from opening where id=$1", [r.opening_id]))?.steps : null), labels: LABEL, criteria: CRITERIA, modes: MODES };
}

/* ───────── interviews and feedback */
async function who(c: Ctx, list: any): Promise<string[]> { const ids: string[] = Array.isArray(list) ? [...new Set(list as string[])] : []; if (!ids.length || ids.length > 5 || ids.some((x) => !isId(x))) throw bad("Choose one to five interviewers.", "interviewers"); if ((await c.q("select 1 from person where id=any($1::uuid[]) and status='active'", [ids])).length !== ids.length) throw bad("Choose active people as interviewers.", "interviewers"); return ids; }
const when = (v: any) => { if (v == null || v === "") return null; const s = String(v), t = Date.parse(/([zZ]|[+-]\d\d:?\d\d)$/.test(s) ? s : `${s.length === 10 ? s + "T10:00" : s}+05:30`); if (!Number.isFinite(t)) throw bad("Check the date and time.", "at"); return new Date(t).toISOString(); };
/** Where an interview opens. HR and the CEO have the Hiring tab; anyone else has no HR workspace, so their interviews have a page of their own (web/src/apply.tsx). */
const hrefFor = async (q: Q, person: string, id = "") => ((await q.one("select 1 from department where head_id=$1 and code in ('HR','LEAD')", [person])) ? "/w/HR/interview" : "/apply/interviews") + (id ? `?i=${id}` : "");
const told = (at: any) => (at ? new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }) : "time to be set");
export async function schedule(c: Ctx, b: Row, locked?: Row, quiet = false) {
  hr(c); const r = locked || (await lock(c, b.candidate_id)); if (![...EARLY, "interview", "selected"].includes(r.stage)) throw bad(`${r.name} is at ${LABEL[r.stage]}, so an interview can't be scheduled.`, "candidate_id");
  const ids = await who(c, b.interviewers), at = when(b.at), mode = b.mode || "In person"; if (!MODES.includes(mode)) throw bad("Choose in person, video or phone.", "mode"); const place = text(b.place, 300, "The place or link", "place"), send = b.tell !== false && reachable(r);
  if (send && mode === "Video" && !/^https:\/\/\S+$/.test(place)) throw bad("Paste the Teams meeting link, or choose not to email them.", "place");
  const i = (await c.one("insert into hire_interview(candidate_id,round,at,mode,place,created_by,sample,instructions) values($1,(select coalesce(max(round),0)+1 from hire_interview where candidate_id=$1 and state<>'cancelled'),$2,$3,$4,$5,$6,$7) returning *", [r.id, at, mode, place, c.sys ? null : c.me.id, c.sample, instructions(b)]))!;
  for (const p of ids) { await c.q("insert into hire_interviewer(interview_id,person_id) values($1,$2)", [i.id, p]); if (!quiet) await notify(c, p, `Interview for you: ${r.name}, ${r.role}`, { detail: `Round ${i.round}, ${mode.toLowerCase()}, ${told(at)}`, href: await hrefFor(c, p, i.id), level: "act" }); }
  if (send) await tell(c, r, "interview", { at, mode, place, note: note(b), instructions: i.instructions, round: i.round }, i.id);
  await nextInterview(c, r.id); await audit(c, "scheduled an interview", "candidate", r.id, r.name, { round: i.round }); if (EARLY.includes(r.stage)) await setStage(c, r, "interview"); c.touched.add("candidate"); return { id: i.id as string, round: i.round as number, mailed: send };
}
const person = (c: Ctx, id: string) => c.one("select * from candidate where id=$1", [id]);
const interviewRow = async (c: Ctx, id: string) => { const i = isId(id) ? await c.one("select i.*, c.name, c.role from hire_interview i join candidate c on c.id=i.candidate_id where i.id=$1 for update of i", [id]) : null; if (!i) throw missing(); return i; };
const assigned = async (q: Q, interview: string, person: string) => !!(await q.one("select 1 from hire_interviewer where interview_id=$1 and person_id=$2", [interview, person]));
export async function editInterview(c: Ctx, id: string, b: Row) {
  hr(c); const i = await interviewRow(c, id); if (i.state !== "scheduled") throw bad("Only an interview still to happen can be changed.");
  const at = b.at !== undefined ? when(b.at) : i.at && new Date(i.at).toISOString(), mode = b.mode ?? i.mode; if (!MODES.includes(mode)) throw bad("Choose in person, video or phone.", "mode"); const place = b.place !== undefined ? text(b.place, 300, "The place or link", "place") : i.place, how = b.instructions !== undefined ? instructions(b) : i.instructions;
  await c.q("update hire_interview set at=$2, mode=$3, place=$4, instructions=$5 where id=$1", [id, at, mode, place, how]);
  if (b.tell !== false && (String(at) !== String(i.at && new Date(i.at).toISOString()) || mode !== i.mode || place !== i.place || how !== i.instructions)) await tell(c, (await person(c, i.candidate_id))!, "moved", { at, mode, place, instructions: how, note: note(b) }, id);
  if (b.interviewers !== undefined) { const ids = await who(c, b.interviewers), was = (await c.q("select person_id from hire_interviewer where interview_id=$1", [id])).map((x) => x.person_id);
    for (const p of was.filter((x) => !ids.includes(x))) { if (await c.one("select 1 from hire_feedback where interview_id=$1 and person_id=$2 and submitted_at is not null", [id, p])) throw bad("Someone who has already given feedback can't be taken off.", "interviewers"); await c.q("delete from hire_feedback where interview_id=$1 and person_id=$2", [id, p]); await c.q("delete from hire_interviewer where interview_id=$1 and person_id=$2", [id, p]); }
    for (const p of ids.filter((x) => !was.includes(x))) { await c.q("insert into hire_interviewer(interview_id,person_id) values($1,$2)", [id, p]); await notify(c, p, `Interview for you: ${i.name}, ${i.role}`, { detail: `Round ${i.round}, ${String(mode).toLowerCase()}, ${told(at)}`, href: await hrefFor(c, p, id), level: "act" }); } }
  if (String(at) !== String(i.at && new Date(i.at).toISOString())) for (const p of await c.q("select person_id from hire_interviewer where interview_id=$1", [id])) await notify(c, p.person_id, `Interview time changed: ${i.name}`, { detail: told(at), href: await hrefFor(c, p.person_id, id) });
  await nextInterview(c, i.candidate_id); await audit(c, "changed an interview", "candidate", i.candidate_id, i.name, { round: i.round }); c.touched.add("candidate");
}
export async function markInterview(c: Ctx, id: string, state: string) {
  const i = await interviewRow(c, id), mine = await assigned(c, id, c.me.id), isHr = c.sys || seesHr(c.me); if (!isHr && !mine) throw missing(); if (!["done", "no_show", "cancelled", "scheduled"].includes(state)) throw bad("Choose attended, no-show or cancelled.", "state");
  if ((state === "cancelled" || state === "scheduled") && !isHr) throw denied("HR cancels or reopens an interview."); if (i.state === "cancelled") throw bad("This interview was cancelled. Schedule a new one."); if (i.state === state) return;
  if (["cancelled", "no_show"].includes(state) && (await c.one("select 1 from hire_feedback where interview_id=$1 and submitted_at is not null", [id]))) throw bad("Feedback has been given, so this interview stays as attended.");
  await c.q("update hire_interview set state=$2 where id=$1", [id, state]); await nextInterview(c, i.candidate_id); await audit(c, state === "done" ? "marked attended" : state === "no_show" ? "marked no-show" : state === "cancelled" ? "cancelled an interview" : "reopened an interview", "candidate", i.candidate_id, i.name, { round: i.round }); c.touched.add("candidate");
  if (state === "cancelled") await tell(c, (await person(c, i.candidate_id))!, "cancelled", { at: i.at && new Date(i.at).toISOString() });
  if (state === "cancelled") for (const p of await c.q("select person_id from hire_interviewer where interview_id=$1", [id])) await notify(c, p.person_id, `Interview cancelled: ${i.name}`, { href: await hrefFor(c, p.person_id, id) });
}
/** An interviewer's own form. It stays theirs alone until they submit it; after that it can't be changed. */
export async function saveFeedback(c: Ctx, id: string, b: Row) {
  const i = await interviewRow(c, id); if (!(await assigned(c, id, c.me.id))) throw (seesHr(c.me) ? denied("Only the people taking this interview write its feedback.") : missing()); if (["cancelled", "no_show"].includes(i.state)) throw bad(i.state === "no_show" ? "The candidate didn't attend, so there is nothing to rate." : "This interview was cancelled.");
  const was = await c.one("select * from hire_feedback where interview_id=$1 and person_id=$2 for update", [id, c.me.id]); if (was?.submitted_at) throw bad("You have already submitted this feedback.");
  const ratings: Row = {}; for (const [k, label] of CRITERIA) { const v = b.ratings?.[k]; if (v == null || v === "") continue; const n = Number(v); if (!Number.isInteger(n) || n < 1 || n > 5) throw bad(`Rate ${label.toLowerCase()} from 1 to 5.`, k); ratings[k] = n; }
  const notes = text(b.notes, 4000, "Your notes", "notes"), rec = b.recommend || null; if (rec && !["yes", "no", "hold"].includes(rec)) throw bad("Choose yes, no or hold.", "recommend"); const submit = b.submit === true;
  if (submit) { for (const [k, label] of CRITERIA) if (!ratings[k]) throw bad(`Rate ${label.toLowerCase()} from 1 to 5.`, k); if (!rec) throw bad("Say whether you recommend them: yes, no or hold.", "recommend"); if (!notes) throw bad("Add a few lines on why.", "notes"); }
  await c.q(`insert into hire_feedback(interview_id,person_id,ratings,notes,recommend,submitted_at) values($1,$2,$3,$4,$5,${submit ? "hq_now()" : "null"}) on conflict(interview_id,person_id) do update set ratings=excluded.ratings, notes=excluded.notes, recommend=excluded.recommend, submitted_at=excluded.submitted_at, updated_at=hq_now()`, [id, c.me.id, JSON.stringify(ratings), notes, rec]);
  if (submit) { if (i.state === "scheduled") await c.q("update hire_interview set state='done' where id=$1", [id]); await nextInterview(c, i.candidate_id); await audit(c, "gave interview feedback", "candidate", i.candidate_id, i.name, { round: i.round }); await notify(c, await headOf(c, "HR"), `Feedback in: ${i.name}`, { detail: `From ${c.me.name}, round ${i.round}`, href: `/w/HR/candidate?c=${i.candidate_id}`, level: "act" }); c.touched.add("candidate"); } return { submitted: submit };
}
/** HR and the CEO get every interview. Everyone gets the ones they take, with only what an interviewer needs: no contact details, no pay, nobody else's feedback. */
export async function interviews(q: Q, me: Me) {
  const all = seesHr(me) ? await q.q(`select i.id, i.candidate_id, i.round, i.at, i.mode, i.place, i.instructions, i.state, i.at<$1 past, c.name, c.role, c.key, c.stage, o.title opening,
    (select coalesce(json_agg(json_build_object('id',p.id,'name',p.name,'given',exists(select 1 from hire_feedback f where f.interview_id=i.id and f.person_id=p.id and f.submitted_at is not null)) order by p.name),'[]') from hire_interviewer w join person p on p.id=w.person_id where w.interview_id=i.id) interviewers
    from hire_interview i join candidate c on c.id=i.candidate_id left join opening o on o.id=c.opening_id order by i.at desc nulls first, i.created_at desc limit 1000`, [now().toISOString()]) : null;
  const mine = await q.q(`select i.id, i.round, i.at, i.mode, i.place, i.state, i.at<$2 past, c.name, coalesce(o.title, c.role) role,
    (select json_build_object('id',f.id,'name',f.name,'mime',f.mime) from file f where f.kind='candidate' and f.ref_id=c.id order by f.at desc limit 1) resume,
    (select json_build_object('ratings',f.ratings,'notes',f.notes,'recommend',f.recommend,'submitted_at',f.submitted_at) from hire_feedback f where f.interview_id=i.id and f.person_id=$1) feedback
    from hire_interviewer w join hire_interview i on i.id=w.interview_id join candidate c on c.id=i.candidate_id left join opening o on o.id=c.opening_id where w.person_id=$1 and i.state<>'cancelled' order by i.at desc nulls first limit 300`, [me.id, now().toISOString()]);
  return { hr: seesHr(me), all, mine, criteria: CRITERIA, modes: MODES };
}

/* ───────── offers */
const offerRow = async (c: Ctx, id: string) => { const o = isId(id) ? await c.one("select * from hire_offer where id=$1 for update", [id]) : null; if (!o) throw missing(); return { o, r: await lock(c, o.candidate_id) }; };
/** HR drafts the terms and they go to the CEO. Changing terms later adds a new row; the earlier one stays as it was, so the negotiation can be read back. */
export async function draftOffer(c: Ctx, id: string, b: Row) {
  hr(c); const r = await lock(c, id); if (!["selected", "offer"].includes(r.stage)) throw bad("An offer is drafted for someone who has been selected.", "stage");
  const title = text(b.designation, 120, "The designation", "designation", true), d = await dept(c, b.dept ?? r.for_dept), pay = Number(b.salary_month); if (!isDate(b.joining_on)) throw bad("Choose the joining date.", "joining_on"); if (!Number.isSafeInteger(pay) || pay <= 0) throw bad("Enter the salary each month.", "salary_month"); const note = text(b.note, 1000, "The note", "note");
  const last = await c.one("select * from hire_offer where candidate_id=$1 order by seq desc limit 1", [r.id]); if (last?.state === "accepted") throw bad("They have accepted the offer."); if (last && !note) throw bad("Say what changed from the last offer.", "note");
  if (last && ["waiting", "approved", "sent"].includes(last.state)) await c.q("update hire_offer set state='superseded' where id=$1", [last.id]);
  const o = (await c.one("insert into hire_offer(candidate_id,seq,designation,dept,joining_on,salary_month,note,drafted_by) values($1,$2,$3,$4,$5,$6,$7,$8) returning id, seq", [r.id, (last?.seq || 0) + 1, title, d, b.joining_on, pay, note, c.sys ? null : c.me.id]))!;
  await audit(c, last ? "revised an offer" : "drafted an offer", "candidate", r.id, r.name, { version: o.seq }); if (r.stage === "selected") await setStage(c, r, "offer"); await notify(c, await ceoId(c), `Offer to approve: ${r.name}, ${title}`, { detail: `From ${c.me.name}`, href: `/w/HR/candidate?c=${r.id}`, level: "act" }); c.touched.add("candidate"); return { id: o.id as string, seq: o.seq as number };
}
export async function approveOffer(c: Ctx, id: string, yes: boolean, why = "") {
  if (!c.me.ceo || c.sys) throw denied("The CEO approves offers."); const { o, r } = await offerRow(c, id); if (o.state !== "waiting") throw bad("This offer isn't waiting for approval."); if (r.stage !== "offer") throw bad(`${r.name} is at ${LABEL[r.stage]}, so the offer can't be approved now.`);
  if (!yes) { const w = text(why, 500, "The reason", "why"); if (!w) throw bad("Say what should change.", "why"); await c.q("update hire_offer set state='returned', returned_why=$2 where id=$1", [id, w]); await audit(c, "sent an offer back", "candidate", r.id, r.name, { version: o.seq }); await notify(c, o.drafted_by, `Offer sent back: ${r.name}`, { detail: w, href: `/w/HR/candidate?c=${r.id}`, level: "act" }); c.touched.add("candidate"); return { state: "returned" }; }
  const letter = await hooks.draftLetter(c, { type: "offer", candidate_id: r.id, fields: { name: r.name, designation: o.designation, department: (await c.one("select name from department where code=$1", [o.dept]))?.name || o.dept, joining_date: o.joining_on, salary_month: rupees(o.salary_month) } }), letterId = isId(letter?.id) ? (letter.id as string) : null;
  await c.q("update hire_offer set state='approved', approved_by=$2, approved_at=hq_now(), letter_id=$3 where id=$1", [id, c.me.id, letterId]); await audit(c, "approved an offer", "candidate", r.id, r.name, { version: o.seq });
  await notify(c, o.drafted_by, `Offer approved: ${r.name}`, { detail: "Issue the letter, then mark the offer sent.", href: `/w/HR/candidate?c=${r.id}`, level: "act" }); c.touched.add("candidate"); return { state: "approved", letter_id: letterId };
}
/** Records that the approved offer went to the candidate, and emails it unless HR has sent it themselves. The issued letter is attached when there is one. */
export async function sendOffer(c: Ctx, id: string, b: Row = {}) { hr(c); const { o, r } = await offerRow(c, id); if (r.stage !== "offer") throw bad(`${r.name} is at ${LABEL[r.stage]}. Bring them back to Offer first.`); if (o.state !== "approved") throw bad(o.state === "waiting" ? "The CEO approves the offer before it is sent." : "Only an approved offer can be marked sent."); await c.q("update hire_offer set state='sent', sent_at=hq_now() where id=$1", [id]); await audit(c, "marked an offer sent", "candidate", r.id, r.name, { version: o.seq }); c.touched.add("candidate");
  const file = (await offerLetter(c, r.id, o))?.file_id || null; if (b.tell !== false && reachable(r) && !file) throw bad("Issue the offer letter in Letters first, so it goes attached. Or untick Email the candidate if you have sent it yourself.", "tell");
  return { state: "sent", mailed: b.tell !== false ? await tell(c, r, "offer", { file_id: file, note: note(b) }) : false }; }
export async function answerOffer(c: Ctx, id: string, accepted: boolean, note = "") {
  hr(c); const { o, r } = await offerRow(c, id); if (r.stage !== "offer") throw bad(`${r.name} is at ${LABEL[r.stage]}. Bring them back to Offer first.`); if (o.state !== "sent") throw bad("Only an offer that was sent can be answered."); const why = text(note, 500, "The note", "note"); if (!accepted && !why) throw bad("Say what the candidate said.", "note");
  await c.q("update hire_offer set state=$2, answered_at=hq_now(), returned_why=$3 where id=$1", [id, accepted ? "accepted" : "declined", why || null]); await audit(c, accepted ? "recorded an accepted offer" : "recorded a declined offer", "candidate", r.id, r.name, { version: o.seq }); if (accepted) { await setStage(c, r, "accepted", why);
    // the appointment letter is drafted now, so it is ready to check by the joining day; a missing template never blocks the answer
    await c.q("savepoint appointment"); try { await hooks.draftLetter(c, { type: "appointment", candidate_id: r.id, fields: { name: r.name, designation: o.designation, department: (await c.one("select name from department where code=$1", [o.dept]))?.name || o.dept, joining_date: o.joining_on, salary_month: rupees(o.salary_month) } }); await c.q("release savepoint appointment"); } catch (e) { await c.q("rollback to savepoint appointment"); if (!(e instanceof Fail)) throw e; } }
  c.touched.add("candidate"); return { state: accepted ? "accepted" : "declined" };
}
/** What hiring already holds goes into the new employee's folder, so nobody uploads it twice: the resume, for HR to check like any other document, and the offer letter that was issued. */
async function handOver(c: Ctx, candidate: string, person: string) {
  await adoptLetters(c, candidate, person); const f = await c.one("select id from file where kind='candidate' and ref_id=$1 order by at desc limit 1", [candidate]); if (!f) return;
  const cv = await readFile(c, f.id), copy = await addFile(c, cv.name, cv.body); await c.q("insert into paper(key,stage,owner_id,created_by,sample,title,person_id,type) values($1,'to_verify',$2,$3,$4,'CV',$5,'CV')", [await nextKey(c, "DC"), await headOf(c, "HR"), c.me.id, c.sample, person]);
  await c.q("update file set kind='paper', ref_id=(select id from paper where person_id=$2 and type='CV' order by created_at desc limit 1) where id=$1", [copy.id, person]); c.touched.add("paper");
}
/** The candidate becomes an employee: the same record gains its person, made by the People code from what hiring already knows. Run twice, it answers with the same person. */
export async function join(c: Ctx, id: string, b: Row = {}) {
  hr(c); const r = await lock(c, id); if (r.person_id) return { person_id: r.person_id as string, already: true }; if (r.stage !== "accepted") throw bad("Only someone who has accepted an offer can be marked as joined.");
  const o = await c.one("select * from hire_offer where candidate_id=$1 and state='accepted' order by seq desc limit 1", [r.id]); if (!o) throw bad("There is no accepted offer on record."); const on = b.joined_on || o.joining_on; if (!isDate(on)) throw bad("Choose the joining date.", "joined_on");
  if (r.email && (await c.one("select 1 from person where lower(email)=lower($1) and status='active'", [r.email]))) throw bad("Someone at Skilido already uses this email address. Correct the candidate's email first.", "email");
  let u = r.name.toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.+|\.+$/g, "").slice(0, 34) || "person", n = 1; if (!/^[a-z0-9]/.test(u) || u.length < 2) u = "person." + u; while (await c.one("select 1 from person where username=$1", [n > 1 ? u + n : u])) n++; if (n > 1) u += n;
  const { id: person } = await savePerson(c, { name: r.name, username: u, email: r.email || undefined, title: o.designation, depts: [o.dept], joined_on: on }); await savePay(c, person, { salary_month: o.salary_month, ...(r.phone ? { phone: r.phone } : {}) });
  await c.q("update candidate set person_id=$2, start_on=$3 where id=$1", [r.id, person, on]); await setStage(c, r, "hired");
  if (r.opening_id) { const op = (await c.one("select o.*, (select count(*)::int from candidate where opening_id=o.id and stage='hired') got from opening o where o.id=$1 for update of o", [r.opening_id]))!; if (op.state === "open" && op.got >= op.positions) { await c.q("update opening set state='filled', filled_on=$2 where id=$1", [op.id, today()]); await audit(c, "marked filled", "opening", op.id, op.title); } }
  await handOver(c, r.id, person); await hooks.startOnboarding(c, person, { candidate_id: r.id }); await notify(c, await headOf(c, o.dept), `${r.name} joins as ${o.designation} on ${nice(on)}`, { href: `/team/${person}` }); c.touched.add("person"); return { person_id: person, already: false };
}

/* ───────── figures: each one says how it is worked out and carries the rows behind it */
type Fig = { id: string; label: string; v: number | null; unit: "count" | "pct" | "days"; basis: string; n?: number; kind: "candidate" | "interview" | "opening"; ids: string[]; note?: string };
const rate = (id: string, label: string, top: string[], all: string[], basis: string, kind: Fig["kind"] = "candidate"): Fig => ({ id, label, unit: "pct", v: all.length >= FEW ? Math.round((100 * top.length) / all.length) : null, n: all.length, basis, kind, ids: all, note: all.length >= FEW ? `${top.length} of ${all.length}` : `Not enough data: ${all.length} so far, ${FEW} needed` });
export async function figures(q: Q): Promise<Fig[]> {
  const cs = await q.q("select c.id, c.stage, c.created_at, c.stage_at, exists(select 1 from hire_move m where m.candidate_id=c.id and m.to_stage='selected') picked from candidate c"), is = await q.q("select i.id, i.state, i.at, i.at>=$1 ahead, exists(select 1 from hire_interviewer w where w.interview_id=i.id and (i.state='done' or (i.state='scheduled' and i.at<$1)) and not exists(select 1 from hire_feedback f where f.interview_id=i.id and f.person_id=w.person_id and f.submitted_at is not null)) owing from hire_interview i", [now().toISOString()]);
  const os = await q.q("select distinct on (candidate_id) candidate_id, state from hire_offer where state in ('waiting','approved','sent','accepted','declined') order by candidate_id, seq desc"), ops = await q.q("select o.id, o.state, o.positions, o.opened_on, o.filled_on, (select count(*)::int from candidate where opening_id=o.id and stage='hired') got from opening o");
  const ids = (l: Row[], f: (r: Row) => any) => l.filter(f).map((r) => r.id as string), m = monthStart(), t = now().getTime(), open = (r: Row) => !["hired", "not_selected", "withdrawn"].includes(r.stage);
  const count = (id: string, label: string, l: string[], basis: string, kind: Fig["kind"] = "candidate"): Fig => ({ id, label, v: l.length, unit: "count", basis, kind, ids: l });
  const picked = ids(cs, (r) => r.picked || ["selected", "offer", "accepted", "hired"].includes(r.stage)), turned = ids(cs, (r) => r.stage === "not_selected" && !picked.includes(r.id)), decided = [...picked, ...turned], held = is.filter((i) => ["done", "no_show"].includes(i.state));
  const answered = os.filter((o) => ["accepted", "declined"].includes(o.state)), filled = ops.filter((o) => o.state === "filled" && o.filled_on), took = filled.map((o) => days(o.opened_on, o.filled_on));
  const left = ops.filter((o) => o.state === "open").reduce((a, o) => a + Math.max(0, o.positions - o.got), 0);
  return [
    { id: "open_positions", label: "Open positions", v: left, unit: "count", basis: "Positions on open openings, less the people who have joined against them.", kind: "opening", ids: ids(ops, (o) => o.state === "open") },
    count("month", "Applications this month", ids(cs, (r) => new Date(new Date(r.created_at).getTime() + 330 * 60_000).toISOString().slice(0, 10) >= m), "Candidates added or applied since the 1st of this month."),
    { id: "time_to_fill", label: "Average days to fill", v: took.length ? Math.round(took.reduce((a, b) => a + b, 0) / took.length) : null, unit: "days", n: took.length, basis: "Days from the day an opening opened to the day it was filled, averaged over filled openings.", kind: "opening", ids: filled.map((o) => o.id), note: took.length ? `From ${took.length} filled ${took.length === 1 ? "opening" : "openings"}` : "No opening has been filled yet" },
    count("offers_out", "Offers out", os.filter((o) => o.state === "sent").map((o) => o.candidate_id), "Offers marked sent that the candidate has not answered."),
    count("total", "Total applications", cs.map((r) => r.id), "Every candidate on record."),
    ...[...PIPE, ...OUT].map((s) => count(`stage_${s}`, LABEL[s], ids(cs, (r) => r.stage === s), `Candidates at ${LABEL[s]} now.`)),
    rate("attendance", "Interview attendance", ids(held, (i) => i.state === "done"), held.map((i) => i.id), "Interviews marked attended ÷ interviews marked attended or no-show.", "interview"),
    rate("selection", "Selection rate", picked, decided, "Candidates selected ÷ candidates decided (selected or rejected). Selected counts everyone who reached Selected, even if they left later. Others still in progress, on hold or withdrawn are left out."),
    rate("rejection", "Rejection rate", turned, decided, "Candidates rejected without being selected ÷ candidates decided (selected or rejected)."),
    rate("acceptance", "Offer acceptance", answered.filter((o) => o.state === "accepted").map((o) => o.candidate_id), answered.map((o) => o.candidate_id), "Offers accepted ÷ offers answered (accepted or declined), counting each candidate's latest offer."),
    count("upcoming", "Upcoming interviews", ids(is, (i) => i.state === "scheduled" && i.ahead), "Scheduled interviews from now on.", "interview"),
    count("feedback_due", "Feedback not given", ids(is, (i) => i.owing), "Interviews that were held, or whose time has passed, where an interviewer has not submitted feedback.", "interview"),
    count("offers_waiting", "Offers waiting", os.filter((o) => ["waiting", "approved", "sent"].includes(o.state)).map((o) => o.candidate_id), "Offers waiting for the CEO, approved but not sent, or sent and not answered."),
    count("idle", `Idle more than ${IDLE} days`, ids(cs, (r) => open(r) && r.stage !== "on_hold" && t - new Date(r.stage_at).getTime() > IDLE * 864e5), `Candidates still in progress whose stage has not changed for more than ${IDLE} days.`),
  ];
}

/* ───────── the People profile, daily follow-ups */
/** For someone who joined through hiring: the opening, every stage move, interviews and what interviewers said. HR and the CEO only. */
export async function hiringForPerson(q: Q, me: Me, person: string): Promise<Row | null> {
  if (!seesHr(me) || !isId(person)) return null; const r = await q.one("select c.id, c.key, c.name, c.role, c.source, c.created_at, c.start_on, c.opening_id from candidate c where c.person_id=$1", [person]); if (!r) return null;
  const ints = await interviewsOf(q, "i.candidate_id=$1 and i.state<>'cancelled'", [r.id]);
  return { candidate: r, opening: r.opening_id ? await q.one("select id, key, title, dept, opened_on from opening where id=$1", [r.opening_id]) : null, history: await q.q("select m.from_stage, m.to_stage, m.reason, m.at, p.name by_name from hire_move m left join person p on p.id=m.by_id where m.candidate_id=$1 order by m.id", [r.id]),
    interviews: ints.map((i) => ({ round: i.round, at: i.at, mode: i.mode, state: i.state, interviewers: i.interviewers.map((x: Row) => x.name), feedback: i.feedback.map((f: Row) => ({ by: f.by, recommend: f.recommend, notes: f.notes, average: Math.round((10 * Object.values(f.ratings as Row).reduce((a: number, b: any) => a + Number(b), 0)) / Math.max(1, Object.keys(f.ratings).length)) / 10 })) })),
    offer: await q.one("select designation, dept, joining_on, salary_month, seq from hire_offer where candidate_id=$1 and state='accepted' order by seq desc limit 1", [r.id]), labels: LABEL };
}
/** Notices for HR, inside HQ only, each once: interviews tomorrow, feedback two days overdue, offers five days without an answer. Nothing is decided or sent. */
export async function hiringJobs(c: Ctx) {
  const head = await headOf(c, "HR"), d = today(); await c.q("delete from hire_apply_log where at<now()-interval '2 days'");   // the form's own limits look back a day at most
  for (const i of await c.q("select i.id, i.at, c.name, c.role, c.id candidate_id from hire_interview i join candidate c on c.id=i.candidate_id where i.state='scheduled' and (i.at at time zone 'Asia/Kolkata')::date=$1", [addDays(d, 1)])) await notify(c, head, `Interview tomorrow: ${i.name}, ${i.role}`, { detail: told(i.at), href: `/w/HR/interview?i=${i.id}`, key: `hi-int:${i.id}:${d}`, self: true });
  for (const i of await c.q("select i.id, c.name, p.name who, w.person_id, c.id candidate_id from hire_interview i join candidate c on c.id=i.candidate_id join hire_interviewer w on w.interview_id=i.id join person p on p.id=w.person_id where i.state in ('scheduled','done') and i.at<hq_now()-interval '2 days' and c.closed_at is null and not exists(select 1 from hire_feedback f where f.interview_id=i.id and f.person_id=w.person_id and f.submitted_at is not null)"))
    await notify(c, head, `Feedback overdue: ${i.name}`, { detail: `${i.who} has not given feedback`, href: `/w/HR/candidate?c=${i.candidate_id}`, level: "warn", key: `hi-fb:${i.id}:${i.person_id}`, self: true });
  for (const o of await c.q("select o.id, c.name, c.id candidate_id, o.sent_at from hire_offer o join candidate c on c.id=o.candidate_id where o.state='sent' and o.sent_at<hq_now()-interval '5 days'")) await notify(c, head, `No answer to the offer yet: ${o.name}`, { detail: `Sent ${nice(new Date(o.sent_at).toISOString().slice(0, 10))}`, href: `/w/HR/candidate?c=${o.candidate_id}`, level: "act", key: `hi-offer:${o.id}`, self: true });
}

/* ───────── the public application form: no sign-in, so every limit is here */
/** The contents decide: a PDF starts %PDF-, a Word document is a zip that holds word/. The name and the type the browser gave must agree with it. */
export function resumeKind(b: Buffer, name: string, type = ""): "pdf" | "docx" | null {
  const ext = name.toLowerCase().split(".").pop() || "", t = type.toLowerCase().split(";")[0].trim(), loose = !t || t === "application/octet-stream";
  if (b.subarray(0, 5).toString("latin1") === "%PDF-" && ext === "pdf" && (loose || t === "application/pdf")) return "pdf";
  if (b.subarray(0, 4).toString("hex") === "504b0304" && ext === "docx" && (loose || t === DOCX) && b.includes("word/")) return "docx";
  return null;
}
const GONE = "This opening is closed or the link is not right.";
const json = (v: string) => { try { return JSON.parse(v || "null"); } catch { return null; } };
/** What an applicant says about themself, and their answers to this vacancy's questions. Each answer is kept with the question as it was asked. */
function applicant(s: (k: string) => string, questions: Row[]) {
  const one = (k: string, list: string[]) => (list.includes(s(k)) ? s(k) : ""), link = clean(s("linkedin"));
  if (link && !/^https:\/\/([a-z]+\.)?linkedin\.com\/[^\s]{2,200}$/i.test(link)) throw bad("Paste your LinkedIn profile address, starting https://www.linkedin.com/", "linkedin");
  const jobs = (Array.isArray(json(s("history"))) ? json(s("history")) : []).slice(0, 5).map((j: Row) => ({ role: clean(j?.role).slice(0, 100), company: clean(j?.company).slice(0, 100), from: clean(j?.from).slice(0, 20), to: clean(j?.to).slice(0, 20) })).filter((j: Row) => j.role || j.company);
  const profile = { experience: one("experience", EXPERIENCE), qualification: one("qualification", QUALIFICATION), notice: one("notice", NOTICE), city: text(s("city"), 80, "Your city", "city"), linkedin: link, jobs };
  const given = json(s("answers")) || {}, answers = questions.map((q) => { let a = text(given[q.id], q.type === "long" ? 2000 : 300, "Your answer", q.id); if (q.type === "select" && !q.options.includes(a)) a = ""; if (q.type === "yesno" && !["Yes", "No"].includes(a)) a = ""; if (q.required && !a) throw bad(`Answer: ${q.label}`, q.id); return { label: q.label, answer: a }; }).filter((x) => x.answer);
  return { profile, answers };
}
/** Called from api.ts before sign-in is asked for. "local" is what api.ts answers when it can't tell where a request came from (the hosted copy today): then everyone shares one count, so that count is wider. */
export function hiringPublic(db: Db, app: any, o: { ip: (c: any) => string; sample?: boolean }) {
  const find = async (token: string) => { const r = /^[A-Za-z0-9_-]{20,64}$/.test(token) ? await db.one("select o.id, o.title, o.description, o.location, o.job_type, o.experience, o.questions, o.steps, o.positions, d.name dept from opening o join department d on d.code=o.dept where o.token=$1 and o.state='open'", [token]) : null; if (!r) throw new Fail(404, GONE); return r; };
  app.get("/apply/:token", async (c: any) => { const r = await find(c.req.param("token")); const { id: _, ...open } = r; return c.json({ ...open, choices: { experience: EXPERIENCE, qualification: QUALIFICATION, notice: NOTICE } }); });
  app.post("/apply/:token", bodyLimit({ maxSize: MAX_RESUME + 200_000, onError: (c) => c.json({ error: "The resume can be up to 5 MB.", field: "resume" }, 413) }), async (c: any) => {
    const r = await find(c.req.param("token")), from = o.ip(c), most = from === "local" ? 100 : 10, ip = createHash("sha256").update("apply:" + from).digest("hex").slice(0, 32), log = (await db.one("insert into hire_apply_log(ip,opening_id) values($1,$2) returning id", [ip, r.id]))!.id;   // counted before anything is checked, so many tries at once are all counted
    const n = (await db.one("select (select count(*) from hire_apply_log where ip=$1 and at>now()-interval '1 hour')::int ip, (select count(*) from hire_apply_log where opening_id=$2 and at>now()-interval '1 day')::int opening, (select coalesce(sum(size),0) from hire_apply_log where at>now()-interval '1 day')::bigint bytes", [ip, r.id]))!;
    if (n.ip > most || n.opening > 300 || Number(n.bytes) > 150_000_000) { await db.q("delete from hire_apply_log where id=$1", [log]); throw new Fail(429, "Too many applications just now. Please try again in an hour."); }   // a refused try leaves no row, so hammering the form can't fill the table
    const f = await c.req.parseBody().catch(() => null); if (!f) throw bad("That form wasn't readable. Please try again.");
    if (String(f.website || "").trim()) return c.json({ ok: true });   // a field people never see: whatever fills it is not a person, and is told nothing
    const s = (k: string) => (typeof f[k] === "string" ? f[k] : ""), name = text(s("name"), 120, "Your name", "name", true), email = mail(s("email")), ph = phone(s("phone")), note = text(s("note"), 2000, "Your note", "note"); if (!email) throw bad("Your email address is needed.", "email"); if (!ph) throw bad("Your phone number is needed.", "phone");
    const file = f.resume; if (!file || typeof file === "string") throw bad("Attach your resume as a PDF or Word (DOCX) file.", "resume"); if (file.size > MAX_RESUME) throw bad("The resume can be up to 5 MB.", "resume"); const bytes = Buffer.from(await file.arrayBuffer()), kind = bytes.length ? resumeKind(bytes, String(file.name || ""), String(file.type || "")) : null;
    if (!kind) throw bad("Attach your resume as a PDF or Word (DOCX) file. For an older .doc file, save it as PDF first.", "resume");
    const { profile, answers } = applicant(s, r.questions);
    const me = (await loadMe(db, await ceoId(db)))!;
    try { await act(db, me, async (x) => { const row = await insertCandidate(x, { name, email, phone: ph, note, profile, answers, opening_id: r.id, source: "Application form", via: "form" }), saved = await addFile(x, `${name.replace(/[^\p{L}\p{N} .-]+/gu, " ").trim().slice(0, 60) || "resume"} resume.${kind}`, bytes);
      await x.q("update file set kind='candidate', ref_id=$2, uploaded_by=null where id=$1", [saved.id, row.id]); await x.q("update hire_apply_log set size=$2 where id=$1", [log, bytes.length]); // The form is public, so its thank-you mail is capped for the day: it must never use up the allowance sign-in codes share.
      if (!o.sample && Number((await x.one("select count(*) n from mail where by_id is null and candidate_id is not null and at>hq_now()-interval '1 day'"))!.n) < 50) await tell(x, row, "received");
      await notify(x, await headOf(x, "HR"), `New applications: ${r.title}`, { detail: "Open Candidates to screen them.", href: "/w/HR/candidate", level: "act", key: `hi-app:${r.id}:${today()}`, self: true }); }, { sys: true, sample: !!o.sample });
    } catch (e) { console.error("Application form:", (e as Error).message); throw new Fail(503, "We couldn't take your application just now. Please try again in a little while."); }
    return c.json({ ok: true });   // nothing about the application is sent back
  });
}

/* ───────── routes */
export function hiringRoutes(db: Db, get: Get, post: Post, _app: any) {
  const id = (c: any, k = "id") => String(c.req.param(k) || "").toLowerCase();
  get("/hiring/openings", (me) => openings(db, me)); post("/hiring/openings", (x, b) => saveOpening(x, b)); post("/hiring/openings/:id", (x, b, c) => saveOpening(x, b, id(c)), "patch");
  get("/hiring/candidates", (me) => candidates(db, me)); get("/hiring/candidates/:id", (me, c) => candidate(db, me, id(c))); post("/hiring/candidates", (x, b) => addCandidate(x, b)); post("/hiring/candidates/bulk", (x, b) => bulk(x, b));
  post("/hiring/candidates/:id", (x, b, c) => editCandidate(x, id(c), b), "patch"); post("/hiring/candidates/:id/review", (x, b, c) => review(x, id(c), b)); get("/hiring/candidates/:id/mail/:kind", (me, c) => mailPreview(db, me, id(c), id(c, "kind"), c.req.query())); post("/hiring/candidates/:id/move", (x, b, c) => moveCandidate(x, id(c), String(b.to || ""), b)); post("/hiring/candidates/:id/offer", (x, b, c) => draftOffer(x, id(c), b)); post("/hiring/candidates/:id/join", (x, b, c) => join(x, id(c), b));
  post("/hiring/offers/:id/approve", (x, b, c) => approveOffer(x, id(c), b.yes === true, String(b.why || ""))); post("/hiring/offers/:id/sent", (x, b, c) => sendOffer(x, id(c), b)); post("/hiring/offers/:id/answer", (x, b, c) => answerOffer(x, id(c), b.accepted === true, String(b.note || "")));
  get("/hiring/interviews", (me) => interviews(db, me)); post("/hiring/interviews", (x, b) => schedule(x, b)); post("/hiring/interviews/:id", (x, b, c) => editInterview(x, id(c), b), "patch"); post("/hiring/interviews/:id/state", (x, b, c) => markInterview(x, id(c), String(b.state || ""))); post("/hiring/interviews/:id/feedback", (x, b, c) => saveFeedback(x, id(c), b));
}

/* ───────── sample data for the demo: two openings and fifteen candidates across the stages. Runs once. */
export async function hiringSample(c0: Ctx) {
  const c: Ctx = { ...c0, sys: true, sample: true }; if (await c.one("select 1 from opening where sample limit 1")) return; const d = today(), ago = (n: number) => `hq_now()-interval '${n} days'`;
  const hrHead = await headOf(c, "HR"), ceo = await ceoId(c), people = (await c.q("select id from person where status='active' and id<>all($1::uuid[]) order by name limit 6", [[ceo, hrHead]])).map((p) => p.id as string), pick = (i: number) => people[i % Math.max(1, people.length)] || ceo;
  const o1 = await saveOpening(c, { title: "School relationship manager", dept: "OPS", positions: 2, opened_on: addDays(d, -34), description: "Looks after a set of partner schools: launches, visits, renewals and the day-to-day questions from principals and coordinators.\n\nYou have worked with schools or customers for two years or more, write clearly, and are comfortable travelling within the city." });
  const o2 = await saveOpening(c, { title: "Curriculum trainer, AI and robotics", dept: "LND", positions: 1, opened_on: addDays(d, -21), description: "Trains teachers to run Skilido programmes in class and improves the material from what you see there.\n\nYou have taught students of classes 6 to 10, and enjoy building small projects with them." });
  const list: [string, string, string, string][] = [["Aarav Menon", o1.id, "applied", "Application form"], ["Bhavna Iyer", o1.id, "applied", "Application form"], ["Chirag Shah", o1.id, "screening", "Referral"], ["Divya Nair", o1.id, "shortlisted", "Job site"], ["Eshan Rao", o1.id, "interview", "Job site"], ["Farida Khan", o1.id, "interview", "Referral"], ["Gautam Reddy", o1.id, "selected", "Application form"], ["Harini Das", o1.id, "offer", "Referral"], ["Imran Sheikh", o1.id, "not_selected", "Job site"], ["Jaya Pillai", o1.id, "on_hold", "Application form"],
    ["Kiran Joshi", o2.id, "applied", "Application form"], ["Lata Verma", o2.id, "screening", "Job site"], ["Manoj Kulkarni", o2.id, "interview", "Referral"], ["Nisha Bose", o2.id, "accepted", "Job site"], ["Omkar Patil", o2.id, "withdrawn", "Application form"]];
  for (const [i, [name, opening, stage, source]] of list.entries()) {
    const r = await insertCandidate(c, { name, email: `${name.toLowerCase().replace(/\s+/g, ".")}@example.com`, phone: `98480${String(10000 + i * 137).slice(0, 5)}`, source, opening_id: opening, via: source === "Application form" ? "form" : "hr" }), go = (to: string, b: Row = {}) => moveCandidate(c, r.id, to, b), at = PIPE.filter((s) => s !== "exam").indexOf(stage), end = OUT.includes(stage);
    if (at >= 1 || end) await go("screening"); if (at >= 2 || stage === "on_hold") await go("shortlisted");
    if (at >= 3) { const i1 = await schedule(c, { candidate_id: r.id, interviewers: [pick(i), hrHead], at: `${addDays(d, stage === "interview" ? (i % 2 ? 1 : -3) : -6)}T11:00`, mode: MODES[i % 3], place: i % 3 === 1 ? "Video link sent by email" : "Skilido office" });
      if (at >= 4 || i % 2 === 0) { await c.q("update hire_interview set state='done' where id=$1", [i1.id]); await c.q("insert into hire_feedback(interview_id,person_id,ratings,notes,recommend,submitted_at) values($1,$2,$3,$4,$5,hq_now())", [i1.id, hrHead, JSON.stringify({ knowledge: 4, communication: 4 + (i % 2), problem: 3 + (i % 2), fit: 4 }), "Clear answers with real examples from schools. Would work well with coordinators.", at >= 4 ? "yes" : "hold"]); await nextInterview(c, r.id); } }
    if (at >= 4) await go("selected"); if (at >= 5) { const o = await draftOffer(c, r.id, { designation: opening === o1.id ? "School relationship manager" : "Curriculum trainer", dept: opening === o1.id ? "OPS" : "LND", joining_on: addDays(d, 20), salary_month: 42_000_00 + i * 500_00 });
      if (at >= 6) { await c.q("update hire_offer set state='accepted', approved_by=$2, approved_at=hq_now(), sent_at=hq_now(), answered_at=hq_now() where id=$1", [o.id, ceo]); await setStage(c, await lock(c, r.id), "accepted"); } }
    if (stage === "not_selected") await go("not_selected", { reason: "Less experience with schools than the role needs." }); if (stage === "on_hold") await go("on_hold", { reason: "Can join only after March. Look again then." }); if (stage === "withdrawn") await go("withdrawn", { reason: "Took another offer." });
    await c.q(`update candidate set created_at=${ago(30 - i * 2)}, stage_at=${ago(Math.max(0, 12 - i))} where id=$1`, [r.id]);
  }
}
