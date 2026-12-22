// Growth: reviews with their evidence, training with skills and plans, and concerns (docs/HR-FINANCE-OPS.md).
// One connected system in place of the two flat lists "Reviews" and "Development":
//   a review reads its evidence from records (KPIs, work, attendance, training) and ends in agreed outcomes and, at most, a proposal for someone else to decide;
//   a training is one row in `course` for one person, taken from a catalogue, finished only with proof; skills and gaps are stated facts with their basis;
//   a concern is confidential: its words never reach the audit trail or a notification, and the person it is about never sees it here.
// Nothing here changes pay, a title or probation by itself. Those happen only when the person allowed to decide a proposal says yes.
import { randomInt } from "node:crypto";
import { audit, ceoId, headOf, leadOf, nextKey, notify, setting, type Ctx, type Me } from "./ctx.ts";
import type { Q, Row } from "./db.ts"; import type { Get, Post } from "./mod.ts";
import { KINDS, doneStages } from "./kinds.ts"; import { create, guard, move, onCreate, onEdit, onStage } from "./records.ts"; import * as Letters from "./letters.ts";
import { METRICS, leads, measure } from "./people.ts"; import { seesHr } from "./scope.ts"; import { fileReaders, filesOf } from "./files.ts";
import { addDays, bad, days, denied, inr, isDate, isId, missing, monthEnd, monthName, monthStart, nice, span, today, type Period } from "./util.ts";

export const TYPES = ["Quarterly", "Probation", "Monthly", "Annual"];
export const RECS: Record<string, string> = { none: "No recommendation", confirm_probation: "Confirm probation", extend_probation: "Extend probation", training: "Training", pip: "Improvement plan", increment: "Salary increment", promotion: "Promotion" };
export const LEVELS = ["", "Learning", "Does it with help", "Does it alone", "Can teach it"];
export const CATEGORIES = ["Workplace", "Conduct", "Pay", "Workload", "Safety", "Other"];
const CRITERIA = ["Quality of work", "Delivery and deadlines", "Ownership", "Working with others", "Learning"], STEPS = ["self_view", "head_view", "discussion", "shared"], CN_STEPS = ["new", "acknowledged", "looking_into", "resolved", "closed"];
const CN_LABEL: Record<string, string> = { new: "New", acknowledged: "Acknowledged", looking_into: "Looking into it", resolved: "Resolved", closed: "Closed" };
const IST = (col: string) => `(${col} at time zone 'Asia/Kolkata')::date`, pid = (c: any, k = "id") => String(c.req.param(k) || "").toLowerCase(), dayOf = (t: any) => new Date(new Date(t).getTime() + 330 * 60_000).toISOString().slice(0, 10);
const words = (v: any, max: number, field: string, label: string, need = true) => { const s = String(v ?? "").trim(); if (need && !s) throw bad(`${label} is needed.`, field); if (s.length > max) throw bad(`${label} is too long.`, field); return s; };
const person = async (q: Q, id: any, field = "person_id") => { const p = isId(id) ? await q.one("select id, name, title, depts, joined_on from person where id=$1 and status='active'", [id]) : null; if (!p) throw bad("Choose an active person.", field); return p; };
const nameOf = async (q: Q, id: string | null) => (id ? (await q.one("select name from person where id=$1", [id]))?.name || "" : "") as string;
/** Where a notice opens: the record itself, in the side panel, over whatever page the reader is on. It works for everyone, whether or not they have the HR tabs. */
const link = (kind: "review" | "course" | "plan" | "concern", id: string) => `?r=${kind}:${id}`, ago = (n: number) => (n === 1 ? "1 day" : `${n} days`);
export const criteria = async (q: Q): Promise<string[]> => { const v = await setting<any>(q, "review_criteria"); return Array.isArray(v) && v.length ? v : CRITERIA; };
export const expected = async (q: Q): Promise<Row[]> => { const v = await setting<any>(q, "role_skills"); return Array.isArray(v) ? v : []; };
const probationDays = async (q: Q) => { const n = Number(await setting<any>(q, "probation_days")); return Number.isInteger(n) && n > 0 && n <= 730 ? n : 180; };
const save = (q: Q, key: string, value: any) => q.q("insert into setting(key,value) values($1,$2) on conflict(key) do update set value=excluded.value", [key, JSON.stringify(value)]);
/** A letter is only ever drafted here. Issuing it stays with the letters module and the person allowed to sign. */
async function draft(c: Ctx, type: string, personId: string, fields: Row): Promise<string | null> { const f = (Letters as any).draftLetter; if (typeof f !== "function") return null; await c.q("savepoint letter"); try { const r = await f(c, { type, person_id: personId, fields }); await c.q("release savepoint letter"); return isId(r?.id) ? r.id : null; } catch (e) { await c.q("rollback to savepoint letter"); console.error(`Letter ${type}:`, (e as Error).message); return null; } }   // a missing template never undoes the decision itself

/* ───────── reviews */
/** How this reader stands to a review. Their own review is read as an employee, whatever else they are. */
export function role(me: Me, r: Row): "person" | "manager" | "hr" | null { return r.person_id === me.id ? "person" : leads(me, r.person_id) ? "manager" : seesHr(me) ? "hr" : null; }
const reviewRow = async (q: Q, id: string, lock = false) => { const r = isId(id) ? await q.one(`select * from review where id=$1${lock ? " for update" : ""}`, [id]) : null; if (!r) throw missing(); return r; };
const rated = async (q: Q, id: string, side: string) => q.q("select criterion, rating, note from review_rating where review_id=$1 and side=$2 order by criterion", [id, side]);
async function putRatings(c: Ctx, id: string, side: "self" | "manager", list: any) {
  if (list == null) return; if (!Array.isArray(list) || list.length > 20) throw bad("Check the ratings.", "ratings"); const ok = await criteria(c), rows: Row[] = [];
  for (const x of list) { const crit = String(x?.criterion || "").trim(), n = Number(x?.rating), note = String(x?.note || "").trim(); if (!ok.includes(crit) || rows.some((y) => y.crit === crit)) throw bad("One of the points rated isn't on the list.", "ratings"); if (!Number.isInteger(n) || n < 1 || n > 5) throw bad(`Choose a rating from 1 to 5 for ${crit}.`, "ratings"); if (!note) throw bad(`Say why for ${crit}. A rating is kept only with its reason.`, "ratings"); if (note.length > 2000) throw bad(`The note for ${crit} is too long.`, "ratings"); rows.push({ crit, n, note }); }
  await c.q("delete from review_rating where review_id=$1 and side=$2", [id, side]); for (const x of rows) await c.q("insert into review_rating(review_id,side,criterion,rating,note) values($1,$2,$3,$4,$5)", [id, side, x.crit, x.n, x.note]);
}
// One set of rules for every way a review moves, whether from the review form or the plain record panel.
guard.review = async (c, r, was) => {
  if (c.sys) return; if (STEPS.indexOf(r.stage) !== STEPS.indexOf(was!.stage) + 1) throw bad("A review moves one step at a time: their own view, the manager's view, the discussion, then closed."); const who = role(c.me, r);
  if (r.stage === "head_view") { if (who === "person") { if (!String(was!.self_note || "").trim()) throw bad("Write your own view before sending it.", "self_note"); } else if (!seesHr(c.me)) throw denied("Only they can send their own view. HR can move it on without one."); }
  if (r.stage === "discussion") { if (who !== "manager") throw denied("Their manager or the CEO writes this view."); const got = await rated(c, r.id, "manager"), miss = (await criteria(c)).filter((x) => !got.some((g) => g.criterion === x)); if (miss.length) throw bad(`Rate ${miss[0]} and say why. Every point is rated, with its reason, in the review form.`, "ratings"); }
  if (r.stage === "shared" && who !== "manager" && who !== "hr") throw denied("That step of the review isn't yours.");
};
/** The same rules for a plain edit of the record. Each view belongs to its writer and is fixed once it is sent; who a review is for never changes. */
onEdit.review = async (c, r, was) => {
  const who = role(c.me, was!), hit = (...f: string[]) => f.some((x) => r[x] !== was![x]);
  if (hit("person_id")) throw bad("A review stays with the person it was opened for.", "person_id"); if (was!.stage === "shared") throw bad("This review is closed, so it can't be changed.");
  if (hit("self_note") && (who !== "person" || was!.stage !== "self_view")) throw denied(who === "person" ? "Your own view has already been sent." : "Only they can write their own view.");
  if (hit("manager_note") && (who !== "manager" || was!.stage === "discussion")) throw denied(who === "manager" ? "The manager's view has already been sent." : "Their manager or the CEO writes this view."); if (who === "person" && !c.me.ceo && hit("agreed", "meet_on", "meet_notes")) throw denied("Your manager records the discussion.");
};
onCreate.review = async (c, r) => notify(c, r.person_id, `Write your own view: ${r.title}`, { href: link("review", r.id), level: "act" });
onStage.review = async (c, r) => {
  const to = r.stage === "head_view" ? await leadOf(c, r.person_id) : r.person_id, say = r.stage === "head_view" ? "Write your view" : r.stage === "discussion" ? "Your review is ready to discuss" : "Your review is closed";
  await notify(c, to, `${say}: ${r.title}`, { href: link("review", r.id), level: r.stage === "shared" ? "info" : "act" });
};
/** Opens the same review for a set of people. Someone who already has it, or has nobody to review them, is left out and named. */
export async function startCycle(c: Ctx, b: Row) {
  if (!seesHr(c.me)) throw denied("HR starts a review cycle."); if (!TYPES.includes(b.type)) throw bad("Choose the type of review.", "type"); if (!isDate(b.from_on) || !isDate(b.to_on) || b.to_on < b.from_on) throw bad("Give the dates the review covers.", "from_on"); if (!isDate(b.due_on)) throw bad("Give the date it is due.", "due_on");
  const ids = [...new Set<string>(Array.isArray(b.people) ? b.people : [])]; if (!ids.length || ids.length > 300 || ids.some((x) => !isId(x))) throw bad("Choose who is reviewed.", "people");
  const period = words(b.period, 60, "period", "The period", false) || `${nice(b.from_on)} to ${nice(b.to_on)}`, title = words(b.title, 120, "title", "The title", false) || `${b.type} review, ${period}`, ceo = await ceoId(c), made: string[] = [], skipped: Row[] = [];
  const cy = (await c.one("insert into review_cycle(key,title,type,period,from_on,to_on,due_on,created_by,sample) values($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id, key", [await nextKey(c, "RC"), title, b.type, period, b.from_on, b.to_on, b.due_on, c.me.id, c.sample]))!;
  for (const id of ids) { const p = await c.one("select id, name from person where id=$1 and status='active'", [id]), why = !p ? "they are no longer active" : id === ceo ? "the CEO has nobody to review them" : (await c.one("select 1 from review where person_id=$1 and type=$2 and from_on=$3 and to_on=$4", [id, b.type, b.from_on, b.to_on])) ? "they already have this review" : "";
    if (why) { skipped.push({ id, name: p?.name || "", why }); continue; } const r = await create(c, "review", { title, person_id: id, period, due_on: b.due_on, type: b.type, from_on: b.from_on, to_on: b.to_on }); await c.q("update review set cycle_id=$2 where id=$1", [r.id, cy.id]); made.push(r.id); }
  if (!made.length) throw bad(`Nobody was added: ${skipped[0].name ? skipped[0].name + ", " : ""}${skipped[0].why}.`, "people");
  await audit(c, "started a review cycle", "review_cycle", cy.id, title, { people: made.length }); return { id: cy.id, key: cy.key, made: made.length, skipped };
}
const changed = async (c: Ctx, r: Row, fields: string[]) => { await c.q("update review set rev=rev+1, updated_at=hq_now() where id=$1", [r.id]); await audit(c, "changed", "review", r.id, r.title, { fields }); c.touched.add("review"); };   // the trail names the fields, never the words
export async function saveSelf(c: Ctx, id: string, b: Row) {
  const r = await reviewRow(c, id, true), who = role(c.me, r); if (!who) throw missing(); if (r.stage !== "self_view") throw bad("Your own view has already been sent.");
  if (who !== "person") { if (!seesHr(c.me) || !b.send) throw denied("Only they can write their own view."); return move(c, "review", id, "head_view"); }
  if (b.self_note !== undefined) await c.q("update review set self_note=$2 where id=$1", [id, words(b.self_note, 8000, "self_note", "Your own view", false) || null]); await putRatings(c, id, "self", b.ratings); await changed(c, r, ["self_note"]);
  return b.send ? move(c, "review", id, "head_view") : { id, stage: r.stage };
}
export async function assessReview(c: Ctx, id: string, b: Row) {
  const r = await reviewRow(c, id, true), who = role(c.me, r); if (!who) throw missing(); if (who !== "manager") throw denied("Their manager or the CEO writes this view."); if (r.stage !== "head_view") throw bad(r.stage === "self_view" ? "They haven't sent their own view yet." : "The manager's view has already been sent.");
  if (b.manager_note !== undefined) await c.q("update review set manager_note=$2 where id=$1", [id, words(b.manager_note, 8000, "manager_note", "Your view", false) || null]); await putRatings(c, id, "manager", b.ratings); await c.q("update review set reviewer_id=$2 where id=$1", [id, c.me.id]); await changed(c, r, ["manager_note"]);
  return b.send ? move(c, "review", id, "discussion") : { id, stage: r.stage };
}
export async function discussReview(c: Ctx, id: string, b: Row) {
  const r = await reviewRow(c, id, true), who = role(c.me, r); if (!who) throw missing(); if (who === "person") throw denied("Your manager records the discussion."); if (r.stage !== "discussion") throw bad("The discussion is recorded after the manager's view is sent.");
  if (b.meet_on != null && b.meet_on !== "" && !isDate(b.meet_on)) throw bad("Check the meeting date.", "meet_on"); const f: Row = {}; if (b.meet_on !== undefined) f.meet_on = b.meet_on || null; if (b.meet_notes !== undefined) f.meet_notes = words(b.meet_notes, 8000, "meet_notes", "The meeting notes", false) || null; if (b.agreed !== undefined) f.agreed = words(b.agreed, 8000, "agreed", "The agreed outcomes", false) || null;
  const k = Object.keys(f); if (k.length) { await c.q(`update review set ${k.map((x, i) => `${x}=$${i + 2}`).join(",")} where id=$1`, [id, ...k.map((x) => f[x])]); await changed(c, r, k); if (f.meet_on && f.meet_on !== r.meet_on) await notify(c, r.person_id, `Review discussion on ${nice(f.meet_on)}: ${r.title}`, { href: link("review", id) }); }
  return { id, stage: r.stage };
}
/** Closing records the agreed outcomes. A recommendation becomes a proposal for whoever may decide it; nothing else changes. */
export async function closeReview(c: Ctx, id: string, b: Row) {
  const r = await reviewRow(c, id, true), who = role(c.me, r); if (!who) throw missing(); if (who === "person") throw denied("Your manager closes the review."); if (r.stage !== "discussion") throw bad("A review is closed after the discussion.");
  const rec = b.recommendation == null || b.recommendation === "" ? "none" : String(b.recommendation); if (!Object.hasOwn(RECS, rec)) throw bad("Choose a recommendation from the list.", "recommendation"); const why = words(b.note, 2000, "note", "The reason for the recommendation", rec !== "none");
  if (b.agreed !== undefined) await c.q("update review set agreed=$2 where id=$1", [id, words(b.agreed, 8000, "agreed", "The agreed outcomes", false) || null]);
  await move(c, "review", id, "shared"); await c.q("insert into review_outcome(review_id,recommendation,note,by_id) values($1,$2,$3,$4)", [id, rec, why, c.me.id]);
  const g = rec === "none" ? null : await propose(c, { kind: rec, person_id: r.person_id, review_id: id, note: why }); if (g) await c.q("update review_outcome set proposal_id=$2 where review_id=$1", [id, g.id]);
  return { id, stage: "shared", recommendation: rec, proposal: g?.id || null };
}
/** Work this person owned in the period: finished on or before its date, finished late, finished with no date set, and due in the period but not finished when it ended. Counts only, by kind. */
export async function workIn(q: Q, who: string, from: string, to: string) {
  const kinds = Object.values(KINDS).filter((k) => k.due && k.dept !== "HR" && k.f[k.due]?.t === "date"), quote = (a: string[]) => (a.length ? a.map((s) => `'${s}'`).join(",") : "''"), at = IST("r.closed_at");
  const rows = await q.q(kinds.map((k) => { const good = quote(k.stages.filter((s) => s.done && s.tone !== "bad").map((s) => s.id)), end = quote(doneStages(k)), d = `r.${k.due}`;
    return `select '${k.id}' kind, (count(*) filter (where r.stage in (${good}) and ${at} between $2::date and $3::date and ${at}<=${d}))::int on_time, (count(*) filter (where r.stage in (${good}) and ${at} between $2::date and $3::date and ${at}>${d}))::int late, (count(*) filter (where r.stage in (${good}) and ${at} between $2::date and $3::date and ${d} is null))::int undated, (count(*) filter (where ${d} between $2::date and $3::date and (r.stage not in (${end}) or ${at}>$3::date)))::int open from ${k.table} r where r.owner_id=$1`; }).join(" union all "), [who, from, to]);
  const by = rows.filter((r) => r.on_time + r.late + r.undated + r.open).map((r) => ({ ...r, label: KINDS[r.kind].label })), sum = (f: string) => by.reduce((a, r) => a + r[f], 0); return { on_time: sum("on_time"), late: sum("late"), undated: sum("undated"), open: sum("open"), by };
}
/** How many of a target's own periods fit exactly in these dates: a monthly target over a quarter is 3. Null when they do not line up, so nothing is guessed. */
export function periodsIn(p: string, from: string, to: string): number | null {
  if (p === "week") { const n = days(from, to) + 1; return n % 7 ? null : n / 7; } if (from !== monthStart(from) || to !== monthEnd(to)) return null;
  const m = (+to.slice(0, 4) - +from.slice(0, 4)) * 12 + +to.slice(5, 7) - +from.slice(5, 7) + 1, n = m / (p === "month" ? 1 : p === "quarter" ? 3 : 12); return Number.isInteger(n) ? n : null;
}
/** What the records say about a person for a period. Read each time it is shown, never typed and never stored. */
export async function evidence(q: Q, who: string, from: string | null, to: string | null) {
  if (!from || !to) return null; const ks = await q.q(`select * from (select distinct on (k.metric, k.period) k.id, k.metric, k.period, k.target, k.created_at from kpi k where k.person_id=$1 and ${IST("k.created_at")}<=$3 and (k.ended_at is null or ${IST("k.ended_at")}>=$2) order by k.metric, k.period, k.created_at desc) k order by created_at`, [who, from, to]), kpis: Row[] = [];   // the targets that stood during the period, not ones set since
  for (const k of ks) { const m = METRICS.find((x) => x.id === k.metric); if (!m) continue; const n = m.unit === "pct" ? 1 : periodsIn(k.period, from, to); kpis.push({ id: k.id, label: m.label, unit: m.unit, period: k.period, target: Number(k.target), target_all: n == null ? null : Number(k.target) * n, actual: await measure(q, k.metric, who, from, to), past: (await q.q("select period, target, actual from kpi_history where kpi_id=$1 order by period desc limit 3", [k.id])).map((h) => ({ period: h.period, target: Number(h.target), actual: Number(h.actual) })) }); }
  const a = (await q.one("select (count(*) filter (where status in ('present','remote')))::int present, (count(*) filter (where status='half'))::int half, (count(*) filter (where status='leave'))::int on_leave, (count(*) filter (where status='absent'))::int absent, (count(*) filter (where late_min>0))::int late_days, coalesce(sum(late_min),0)::int late_min, count(*)::int marked from attendance where person_id=$1 and on_date between $2 and $3", [who, from, to]))!;
  return { from, to, kpis, work: await workIn(q, who, from, to), attendance: a, training: await q.q(`select id, title, result, ${IST("closed_at")} done_on from course where person_id=$1 and stage='done' and ${IST("closed_at")} between $2 and $3 order by closed_at`, [who, from, to]) };
}
export async function reviewDetail(q: Q, me: Me, id: string) {
  const r = await reviewRow(q, id), who = role(me, r); if (!who) throw missing(); const own = who === "person", open = ["discussion", "shared"].includes(r.stage), sent = r.stage !== "self_view";
  const o = await q.one("select o.recommendation, o.note, o.at, g.id proposal_id, g.key proposal_key, g.stage proposal_stage from review_outcome o left join growth_proposal g on g.id=o.proposal_id where o.review_id=$1", [id]);
  // the employee learns of a recommendation only once it has been approved, and never reads the reason written for the decider
  const outcome = !o ? null : own ? (o.recommendation === "none" || o.proposal_stage === "approved" ? { recommendation: o.recommendation, label: RECS[o.recommendation], proposal_stage: o.proposal_stage } : null) : { ...o, label: RECS[o.recommendation] };
  const row = { id: r.id, key: r.key, title: r.title, type: r.type || "Quarterly", period: r.period, from_on: r.from_on, to_on: r.to_on, due_on: r.due_on, stage: r.stage, person_id: r.person_id, reviewer_id: r.reviewer_id, closed_at: r.closed_at, self_note: own || sent ? r.self_note : null, manager_note: own && !open ? null : r.manager_note, agreed: own && !open ? null : r.agreed, meet_on: own && !open ? null : r.meet_on, meet_notes: own && !open ? null : r.meet_notes };
  return { row, who, person: await q.one("select id, name, title, depts, joined_on from person where id=$1", [r.person_id]), reviewer: await nameOf(q, open ? r.reviewer_id : await leadOf(q, r.person_id)), criteria: await criteria(q), ratings: { self: own || sent ? await rated(q, id, "self") : [], manager: own && !open ? [] : await rated(q, id, "manager") }, outcome, evidence: await evidence(q, r.person_id, r.from_on, r.to_on),
    can: { self: own && r.stage === "self_view", skip: !own && seesHr(me) && r.stage === "self_view", assess: who === "manager" && r.stage === "head_view", discuss: !own && r.stage === "discussion", close: !own && r.stage === "discussion" },
    trail: await q.q("select a.id, a.at, a.action, a.detail->>'to' \"to\", p.name actor from audit a left join person p on p.id=a.actor_id where a.record_id=$1 and a.kind='review' order by a.id", [id]) };
}
export async function reviewsPage(q: Q, me: Me) {
  const all = seesHr(me), d = today(), rows: Row[] = await q.q(`select r.id, r.key, r.title, coalesce(r.type,'Quarterly') as type, r.period, r.from_on, r.to_on, r.due_on, r.stage, r.person_id, r.cycle_id, r.meet_on, r.closed_at, p.name person, p.title person_title, m.name reviewer, o.recommendation, g.stage proposal_stage
    from review r join person p on p.id=r.person_id left join person m on m.id=case when r.stage in ('discussion','shared') then r.reviewer_id else lead_of(r.person_id) end left join review_outcome o on o.review_id=r.id left join growth_proposal g on g.id=o.proposal_id where (p.status='active' or r.stage='shared') and ${all ? "true" : "(r.person_id=$1 or r.person_id=any($2::uuid[]))"} order by r.stage='shared', r.due_on nulls last, p.name limit 600`, all ? [] : [me.id, me.reports]);
  for (const r of rows) { const who = role(me, r); r.who = who; r.mine = (who === "person" && r.stage === "self_view") || (who === "manager" && ["head_view", "discussion"].includes(r.stage)); if (who === "person" && !(r.recommendation === "none" || r.proposal_stage === "approved")) r.recommendation = r.proposal_stage = null; }
  const live = rows.filter((r) => r.stage !== "shared"), strip = { due_month: live.filter((r) => r.due_on && r.due_on >= monthStart(d) && r.due_on <= monthEnd(d)).length, overdue: live.filter((r) => r.due_on && r.due_on < d).length, self: live.filter((r) => r.stage === "self_view").length, manager: live.filter((r) => r.stage === "head_view").length };
  const n = await probationDays(q);
  return { rows, strip, criteria: await criteria(q), can: { start: all, settings: all }, proposals: await proposals(q, me),
    cycles: all ? await q.q("select c.id, c.key, c.title, c.type, c.period, c.from_on, c.to_on, c.due_on, (select count(*)::int from review r where r.cycle_id=c.id) people, (select count(*)::int from review r where r.cycle_id=c.id and r.stage='shared') closed from review_cycle c order by c.created_at desc limit 40") : [],
    people: all ? await q.q("select p.id, p.name, p.title, p.depts, p.joined_on, lead_of(p.id) lead_id, case when coalesce(pr.state,'on')='on' and p.joined_on is not null then coalesce(pr.till, p.joined_on+$2::int) end probation_till from person p left join probation pr on pr.person_id=p.id where p.status='active' and p.id<>$1 order by p.name", [await ceoId(q), n]) : [] };
}

/* ───────── proposals: what a recommendation turns into */
const PAY = ["increment", "promotion"];
/** Records that something is recommended and tells whoever decides it. Pay and promotion wait for the CEO; the rest for HR. */
export async function propose(c: Ctx, b: { kind: string; person_id: string; review_id?: string | null; note: string }) {
  const g = (await c.one("insert into growth_proposal(key,kind,person_id,review_id,note,raised_by,sample) values($1,$2,$3,$4,$5,$6,$7) returning id, key", [await nextKey(c, "GP"), b.kind, b.person_id, b.review_id || null, b.note, c.sys ? null : c.me.id, c.sample]))!, who = await nameOf(c, b.person_id), ceo = await ceoId(c), hr = await headOf(c, "HR");
  const to = PAY.includes(b.kind) || hr === b.person_id ? ceo : hr; await notify(c, to, `To decide: ${RECS[b.kind].toLowerCase()} recommended for ${who}`, { detail: g.key, href: "/w/HR/review?show=decide", level: "act", self: true });
  if (b.kind === "increment" && hr !== ceo && hr !== b.person_id) await notify(c, hr, `Add the proposed pay for ${who}, so the CEO can decide`, { detail: g.key, href: "/w/HR/review?show=decide", level: "act" });
  await audit(c, "recommended", "growth_proposal", g.id, g.key, { kind: b.kind }); c.touched.add("review"); return g;
}
const mayDecide = (me: Me, g: Row) => g.person_id !== me.id && (PAY.includes(g.kind) ? me.ceo : seesHr(me));
export async function proposals(q: Q, me: Me) {
  const all = seesHr(me), rows = await q.q(`select g.id, g.key, g.kind, g.person_id, g.review_id, g.note, g.salary_month, g.new_title, g.effective_on, g.applied_at, g.stage, g.raised_by, g.decided_at, g.decision_note, g.letter_id, g.created_at, p.name person, p.title person_title, a.name raised_by_name, d.name decided_by_name, pp.salary_month current_salary
    from growth_proposal g join person p on p.id=g.person_id left join person a on a.id=g.raised_by left join person d on d.id=g.decided_by left join person_private pp on pp.person_id=g.person_id where ${all ? "g.person_id<>$1" : "g.raised_by=$1"} order by g.stage<>'waiting', g.created_at desc limit 200`, [me.id]);
  return rows.map((g) => ({ ...g, label: RECS[g.kind], can: g.stage === "waiting" && mayDecide(me, g), ...(all ? {} : { salary_month: null, current_salary: null, decision_note: "" }) }));   // a manager sees where their recommendation stands, never the pay
}
/** Puts an approved increment or promotion into the person's record. It runs on the date the CEO approved, or at once when that date has come. If the pay was changed in between, nothing is touched and HR and the CEO are told. */
async function apply(c: Ctx, g: Row) {
  const who = await nameOf(c, g.person_id), now = (await c.one("select salary_month from person_private where person_id=$1", [g.person_id]))?.salary_month ?? null, was = g.was_salary_month == null ? null : Number(g.was_salary_month), pay = g.salary_month == null ? null : Number(g.salary_month);
  if (pay && (now == null ? null : Number(now)) !== was) { for (const to of new Set([await ceoId(c), await headOf(c, "HR")])) if (to !== g.person_id) await notify(c, to, `The approved pay for ${who} was not put in`, { detail: `${g.key}: their pay was changed after it was approved. Check it and decide again.`, href: "/w/HR/review?show=decide", level: "warn", key: `gpstop:${g.id}`, self: true }); return false; }
  if (pay && pay !== was) { await c.q("insert into person_private(person_id,salary_month) values($1,$2) on conflict(person_id) do update set salary_month=excluded.salary_month", [g.person_id, pay]); await audit(c, "changed private details", "person", g.person_id, who, { fields: ["salary_month"], approved: g.key }); }
  if (g.kind === "promotion") { await c.q("update person set title=$2 where id=$1", [g.person_id, g.new_title]); await audit(c, "changed", "person", g.person_id, who, { now: g.new_title, approved: g.key }); }
  await c.q("update growth_proposal set applied_at=hq_now() where id=$1", [g.id]); c.touched.add("person"); return true;
}
const amount = (v: any, field = "salary_month") => { const n = Number(v); if (!Number.isSafeInteger(n) || n <= 0) throw bad("Enter the new pay for a month.", field); return n; };
/** HR adds the figures before the CEO decides. This changes the proposal only. */
export async function fillProposal(c: Ctx, id: string, b: Row) {
  const g = isId(id) ? await c.one("select * from growth_proposal where id=$1 for update", [id]) : null; if (!g || (!seesHr(c.me) && g.raised_by !== c.me.id)) throw missing(); if (!seesHr(c.me) || g.person_id === c.me.id) throw denied("HR adds the figures to a proposal."); if (g.stage !== "waiting") throw bad("This has already been decided."); if (!PAY.includes(g.kind)) throw bad("Only pay and promotion proposals carry figures.");
  if (b.effective_on != null && b.effective_on !== "" && !isDate(b.effective_on)) throw bad("Check the date it takes effect.", "effective_on");
  await c.q("update growth_proposal set salary_month=$2, new_title=$3, effective_on=$4 where id=$1", [id, b.salary_month == null || b.salary_month === "" ? g.salary_month : amount(b.salary_month), b.new_title === undefined ? g.new_title : words(b.new_title, 120, "new_title", "The new title", false) || null, b.effective_on === undefined ? g.effective_on : b.effective_on || null]);
  await audit(c, "added figures", "growth_proposal", id, g.key); c.touched.add("review");
}
/** The only place a recommendation takes effect, and only on a yes from the person allowed to give it. */
export async function decideProposal(c: Ctx, id: string, b: Row) {
  const g = isId(id) ? await c.one("select * from growth_proposal where id=$1 for update", [id]) : null; if (!g || (!seesHr(c.me) && g.raised_by !== c.me.id)) throw missing(); if (!mayDecide(c.me, g)) throw denied(PAY.includes(g.kind) ? "Only the CEO decides pay and promotion." : "HR or the CEO decides this."); if (g.stage !== "waiting") throw bad("This has already been decided.");
  const yes = b.yes === true, note = words(b.note, 2000, "note", "The reason", !yes), who = await nameOf(c, g.person_id), d = today(); let letter: string | null = null, was0: number | null = null, eff: string | null = g.effective_on, pay = g.salary_month == null ? null : Number(g.salary_month), title = g.new_title;
  if (yes && PAY.includes(g.kind)) {
    if (b.effective_on != null && b.effective_on !== "") { if (!isDate(b.effective_on)) throw bad("Check the date it takes effect.", "effective_on"); eff = b.effective_on; } eff ||= d; if (b.salary_month != null && b.salary_month !== "") pay = amount(b.salary_month); if (b.new_title != null && String(b.new_title).trim()) title = words(b.new_title, 120, "new_title", "The new title");
    const w0 = (await c.one("select salary_month from person_private where person_id=$1", [g.person_id]))?.salary_month, was = w0 == null ? null : Number(w0);
    if (g.kind === "increment") { if (!pay) throw bad("Enter the new pay for a month.", "salary_month"); if (was != null && pay <= was) throw bad(`An increment has to be above the present pay of ${inr(was)} a month.`, "salary_month"); }
    if (g.kind === "promotion" && !title) throw bad("Enter the new title.", "new_title");
    was0 = was; if (eff! <= d) await apply(c, { ...g, salary_month: pay, was_salary_month: was, new_title: title });   // a later date waits for growthJobs
    letter = await draft(c, g.kind, g.person_id, { effective_date: eff, ...(g.kind === "increment" && was != null ? { salary_month: Letters.rupees(was) } : {}), ...(pay ? { new_salary_month: Letters.rupees(pay) } : {}), ...(title ? { new_designation: title } : {}) });
  }
  if (yes && g.kind === "confirm_probation") { await c.q("insert into probation(person_id,till,state,confirmed_on,updated_by) values($1,$2,'confirmed',$2,$3) on conflict(person_id) do update set state='confirmed', confirmed_on=excluded.confirmed_on, updated_by=excluded.updated_by, updated_at=hq_now()", [g.person_id, d, c.me.id]); letter = await draft(c, "probation", g.person_id, { effective_date: d }); }
  if (yes && g.kind === "extend_probation") { if (!isDate(b.till) || b.till <= d) throw bad("Give the new date probation runs to.", "till"); await c.q("insert into probation(person_id,till,state,updated_by) values($1,$2,'on',$3) on conflict(person_id) do update set till=excluded.till, state='on', confirmed_on=null, updated_by=excluded.updated_by, updated_at=hq_now()", [g.person_id, b.till, c.me.id]); }
  if (yes && g.kind === "training") await assign(c, { training_id: b.training_id, title: b.title, people: [g.person_id], due_on: b.due_on });
  if (yes && g.kind === "pip") await savePlan(c, { ...b, type: "pip", person_id: g.person_id, proposal_id: id });
  await c.q("update growth_proposal set stage=$2, decided_by=$3, decided_at=hq_now(), decision_note=$4, salary_month=$5, new_title=$6, effective_on=$7, letter_id=$8, was_salary_month=$9 where id=$1", [id, yes ? "approved" : "declined", c.me.id, note, pay, title, eff, letter, was0]);
  await audit(c, yes ? "approved" : "declined", "growth_proposal", id, g.key, { kind: g.kind }); await notify(c, g.raised_by, `${yes ? "Approved" : "Declined"}: ${RECS[g.kind].toLowerCase()} for ${who}`, { detail: yes ? "" : note, href: g.review_id ? link("review", g.review_id) : "/" });
  if (yes && letter) await notify(c, await headOf(c, "HR"), `A letter is drafted for ${who}: ${RECS[g.kind].toLowerCase()}`, { detail: "Check it before it is issued.", href: "/w/HR/letters" }); c.touched.add("review"); return { id, stage: yes ? "approved" : "declined", letter_id: letter };
}

/* ───────── training, skills and plans */
const courseRow = async (q: Q, id: string) => { const r = isId(id) ? await q.one("select * from course where id=$1", [id]) : null; if (!r) throw missing(); return r; };
const seesPerson = (me: Me, id: string) => id === me.id || leads(me, id) || seesHr(me);
fileReaders.course = async (q, me, f) => { const r = await q.one("select person_id from course where id=$1", [f.ref_id]); return !!r && seesPerson(me, r.person_id); };
// a training counts as finished only with its proof: a link, or a file
guard.course = async (c, r, was) => { if (!c.sys && r.stage === "done" && !String(r.evidence_link || "").trim() && !(await c.one("select 1 from file where kind='course' and ref_id=$1", [r.id]))) throw bad("Add the proof that it was finished: a certificate or a link.", "evidence_link"); if (!c.sys && was?.stage === "done" && !seesHr(c.me)) throw denied("HR reopens a finished training."); };
/** The person writes what they learned and adds their proof. What was asked of them, and by when, stays with HR. */
onEdit.course = async (c, r, was) => { if (seesHr(c.me)) return; if (was!.stage === "done") throw bad("This training is finished, so it can't be changed."); if (["title", "person_id", "provider", "due_on", "cost", "skill", "mandatory"].some((f) => r[f] !== was![f])) throw denied("HR changes the training itself."); };
onCreate.course = async (c, r) => { await c.q("update course set owner_id=person_id where id=$1", [r.id]); await notify(c, r.person_id, `Training for you: ${r.title}`, { detail: r.due_on ? `Finish by ${nice(r.due_on)}` : "", href: link("course", r.id), level: "act" }); };
onStage.course = async (c, r) => {
  if (r.stage !== "done") return; await c.q("update dev_plan_item set done_at=hq_now(), done_by=$2 where course_id=$1 and done_at is null", [r.id, c.sys ? null : c.me.id]); const lead = await leadOf(c, r.person_id);
  await notify(c, lead, `${await nameOf(c, r.person_id)} finished a training: ${r.title}`, { detail: r.skill ? `It builds ${r.skill}. Record their level if it has changed.` : "", href: link("course", r.id) });
};
export async function saveTraining(c: Ctx, b: Row, id?: string) {
  if (!seesHr(c.me)) throw denied("HR keeps the training catalogue."); const was = id ? (isId(id) ? await c.one("select * from training where id=$1 for update", [id]) : null) : null; if (id && !was) throw missing();
  const v = [words(b.title ?? was?.title, 160, "title", "The title"), words(b.provider ?? was?.provider, 120, "provider", "The provider", false), words(b.skill ?? was?.skill, 60, "skill", "The skill", false), b.mandatory === undefined ? !!was?.mandatory : b.mandatory === true, words(b.about ?? was?.about, 2000, "about", "The description", false), b.link === undefined ? was?.link ?? null : String(b.link || "").trim() || null, b.active === undefined ? was?.active ?? true : b.active === true];
  if (v[5] && !/^https?:\/\/\S+$/.test(v[5] as string)) throw bad("The link should start with https://", "link");
  const r = was ? await c.one("update training set title=$2, provider=$3, skill=$4, mandatory=$5, about=$6, link=$7, active=$8 where id=$1 returning *", [id, ...v]) : await c.one("insert into training(key,title,provider,skill,mandatory,about,link,active,created_by,sample) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning *", [await nextKey(c, "TR"), ...v, c.me.id, c.sample]);
  await audit(c, was ? "changed" : "added", "training", r!.id, r!.title); c.touched.add("course"); return r!;
}
/** Gives one training to each person chosen. HR may give it to anyone, a head to their own team. Someone who already has it open is left out. */
export async function assign(c: Ctx, b: Row) {
  const t = b.training_id ? (isId(b.training_id) ? await c.one("select * from training where id=$1 and active", [b.training_id]) : null) : null; if (b.training_id && !t) throw bad("Choose a training from the catalogue.", "training_id"); const title = t ? t.title : words(b.title, 160, "title", "The training"); if (!isDate(b.due_on)) throw bad("Give the date to finish by.", "due_on");
  const ids = [...new Set<string>(Array.isArray(b.people) ? b.people : [])]; if (!ids.length || ids.length > 300) throw bad("Choose who it is for.", "people"); const made: Row[] = [];
  for (const id of ids) { const p = await person(c, id, "people"); if (!c.sys && !seesHr(c.me) && !leads(c.me, id)) throw denied("You can give training to your own team."); if (t && (await c.one("select 1 from course where person_id=$1 and training_id=$2 and stage<>'done'", [id, t.id]))) continue;
    const r = (await c.one("insert into course(key,stage,owner_id,created_by,sample,title,person_id,provider,due_on,skill,mandatory,training_id) values($1,'planned',$2,$3,$4,$5,$2,$6,$7,$8,$9,$10) returning *", [await nextKey(c, KINDS.course.pre), id, c.sys ? null : c.me.id, c.sample, title, t ? t.provider : words(b.provider, 120, "provider", "The provider", false), b.due_on, t ? t.skill : words(b.skill, 60, "skill", "The skill", false), t ? t.mandatory : b.mandatory === true, t?.id || null]))!;
    await audit(c, "added", "course", r.id, title); await notify(c, id, `Training for you: ${title}`, { detail: `Finish by ${nice(b.due_on)}${r.mandatory ? ". Mandatory." : ""}`, href: link("course", r.id), level: "act" }); made.push({ id: r.id, person_id: id, name: p.name }); }
  if (!made.length) throw bad("Everyone chosen already has this training open.", "people"); c.touched.add("course"); return { made };
}
export async function startCourse(c: Ctx, id: string) { const r = await courseRow(c, id); if (r.person_id !== c.me.id && !seesHr(c.me)) throw r.person_id && leads(c.me, r.person_id) ? denied("They mark their own training as started.") : missing(); if (r.stage !== "planned") throw bad("It has already been started."); return move(c, "course", id, "started"); }
/** Finishing needs proof: a file added just now, or a link. The assessment result is optional. */
export async function finishCourse(c: Ctx, id: string, b: Row) {
  const r = await courseRow(c, id); if (r.person_id !== c.me.id && !seesHr(c.me)) throw r.person_id && leads(c.me, r.person_id) ? denied("They mark their own training as finished, with its proof.") : missing(); if (r.stage === "done") throw bad("It is already finished.");
  const files = b.files == null ? [] : b.files; if (!Array.isArray(files) || files.length > 3 || files.some((x: any) => !isId(x))) throw bad("Add up to 3 files.", "files");
  if (files.length && (await c.q("update file set kind='course', ref_id=$3 where id=any($1::uuid[]) and uploaded_by=$2 and kind is null returning id", [files, c.me.id, id])).length !== new Set(files).size) throw bad("One of the files is no longer there. Add it again.", "files");
  const proof = String(b.evidence_link || "").trim(); if (!files.length && !proof) throw bad("Add the proof that it was finished: a certificate or a link.", "files");
  return move(c, "course", id, "done", { ...(proof ? { evidence_link: proof } : {}), ...(b.result !== undefined ? { result: b.result } : {}), ...(b.learned !== undefined ? { learned: b.learned } : {}) });
}
/** A skill level is the manager's own judgement, kept with who set it and when. Nobody sets their own. */
export async function setSkill(c: Ctx, b: Row) {
  const p = await person(c, b.person_id); if (p.id === c.me.id && !c.me.ceo) throw denied("Your manager records your skill levels."); if (!leads(c.me, p.id) && !seesHr(c.me)) throw denied("You record skills for your own team.");
  const skill = words(b.skill, 60, "skill", "The skill"), level = Number(b.level); if (!Number.isInteger(level) || level < 1 || level > 4) throw bad("Choose a level from 1 to 4.", "level"); const same = (await c.one("select skill from skill_level where person_id=$1 and lower(skill)=lower($2)", [p.id, skill]))?.skill || skill;
  await c.q("insert into skill_level(person_id,skill,level,note,set_by,set_on) values($1,$2,$3,$4,$5,$6) on conflict(person_id,skill) do update set level=excluded.level, note=excluded.note, set_by=excluded.set_by, set_on=excluded.set_on", [p.id, same, level, words(b.note, 500, "note", "The note", false), c.me.id, today()]);
  await audit(c, "set skill", "person", p.id, same, { level }); c.touched.add("course");
}
export async function saveExpected(c: Ctx, b: Row) {
  if (!seesHr(c.me)) throw denied("HR sets what each role is expected to know."); if (!Array.isArray(b.rows) || b.rows.length > 200) throw bad("Check the list."); const depts = (await c.q("select code from department")).map((r) => r.code), out: Row[] = [];
  for (const [i, x] of b.rows.entries()) { const dept = String(x?.dept || ""), skill = words(x?.skill, 60, `rows.${i}.skill`, "The skill"), level = Number(x?.level); if (dept !== "*" && !depts.includes(dept)) throw bad("Choose a department.", `rows.${i}.dept`); if (!Number.isInteger(level) || level < 1 || level > 4) throw bad("Choose a level from 1 to 4.", `rows.${i}.level`); out.push({ dept, title: words(x?.title, 120, `rows.${i}.title`, "The role", false), skill, level }); }
  await save(c, "role_skills", out); await audit(c, "changed setting", null, null, "role_skills"); c.touched.add("course");
}
export async function saveCriteria(c: Ctx, b: Row) {
  if (!seesHr(c.me)) throw denied("HR sets what a review rates."); const list = [...new Set((Array.isArray(b.list) ? b.list : []).map((x: any) => String(x || "").trim()).filter(Boolean))] as string[]; if (list.length < 2 || list.length > 8 || list.some((x) => x.length > 60)) throw bad("Name between 2 and 8 points, each under 60 characters.", "list");
  await save(c, "review_criteria", list); await audit(c, "changed setting", null, null, "review_criteria"); c.touched.add("review");
}
/** A gap is a skill the role is expected to have that the person lacks or holds below the expected level. Each row carries what it rests on. */
export function gapsOf(people: Row[], expect: Row[], skills: Row[], depts: Record<string, string>) {
  const out: Row[] = [];
  for (const p of people) for (const e of expect) { if ((e.dept !== "*" && !p.depts.includes(e.dept)) || (e.title && e.title.toLowerCase() !== String(p.title || "").toLowerCase())) continue; const have = skills.find((s) => s.person_id === p.id && s.skill.toLowerCase() === e.skill.toLowerCase()); if (have && have.level >= e.level) continue;
    const whom = e.title ? `A ${e.title}` : e.dept === "*" ? "Everyone" : `Everyone in ${depts[e.dept] || e.dept}`;
    out.push({ person_id: p.id, person: p.name, skill: e.skill, expected: e.level, have: have?.level || null, basis: `${whom} is expected to hold ${e.skill} at level ${e.level} (${LEVELS[e.level]}). ${have ? `Recorded at level ${have.level} (${LEVELS[have.level]}) by ${have.set_by_name || "their manager"} on ${nice(have.set_on)}.` : "No level has been recorded."}` }); }
  return out;
}
const deptNames = async (q: Q) => Object.fromEntries((await q.q("select code, name from department")).map((d) => [d.code, d.name])) as Record<string, string>;
const planRole = (me: Me, p: Row): "person" | "lead" | null => (p.person_id === me.id ? "person" : leads(me, p.person_id) || seesHr(me) ? "lead" : null);   // an improvement plan opens for the person, their manager, HR and the CEO, and nobody else
const planRow = async (q: Q, me: Me, id: string, lock = false) => { const p = isId(id) ? await q.one(`select * from dev_plan where id=$1${lock ? " for update" : ""}`, [id]) : null; if (!p || !planRole(me, p)) throw missing(); return p; };
async function addItems(c: Ctx, plan: Row, list: any, kind: "action" | "checkin") {
  const field = kind === "action" ? "actions" : "checkins"; if (list == null) return 0; if (!Array.isArray(list) || list.length > 40) throw bad("Check the list.", field); let n = (await c.one("select count(*)::int n from dev_plan_item where plan_id=$1", [plan.id]))!.n;
  for (const x of list) { const due = typeof x === "string" ? x : x?.due_on, text = typeof x === "string" ? "" : String(x?.text || "").trim().slice(0, 400), course = typeof x === "string" ? null : x?.course_id || null; if (kind === "checkin" ? !isDate(due) : !text) throw bad(kind === "checkin" ? "Give each check-in a date." : "Say what each action is.", field); if (due && !isDate(due)) throw bad("Check the dates.", field);
    if (course && !(isId(course) && (await c.one("select 1 from course where id=$1 and person_id=$2", [course, plan.person_id])))) throw bad("Link a training that was given to them.", field);
    await c.q("insert into dev_plan_item(plan_id,kind,text,due_on,course_id,pos) values($1,$2,$3,$4,$5,$6)", [plan.id, kind, text || (kind === "checkin" ? "Check-in" : ""), due || null, course, n++]); }
  return list.length;
}
/** A development plan (goals, actions, linked training) or an improvement plan (expectations, an end date, check-ins). */
export async function savePlan(c: Ctx, b: Row) {
  const pip = b.type === "pip"; if (!pip && b.type !== "idp") throw bad("Choose the kind of plan.", "type"); const p = await person(c, b.person_id), self = p.id === c.me.id, lead = leads(c.me, p.id) || seesHr(c.me);
  if (pip ? self || !lead : !self && !lead) throw denied(pip ? "Their manager or HR opens an improvement plan." : "You can make a plan for yourself or your own team.");
  const start = b.start_on || today(); if (!isDate(start)) throw bad("Check the start date.", "start_on"); if (b.end_on ? !isDate(b.end_on) || b.end_on < start : pip) throw bad("Give the date the plan runs to.", "end_on");
  const title = words(b.title, 160, "title", "The title", !pip) || "Improvement plan", goals = words(b.goals, 4000, "goals", "The goals", !pip), expect = words(b.expectations, 4000, "expectations", "What is expected", pip); if (pip && !(Array.isArray(b.checkins) && b.checkins.length)) throw bad("Give at least one check-in date.", "checkins");
  const r = (await c.one("insert into dev_plan(key,type,person_id,title,goals,expectations,start_on,end_on,proposal_id,created_by,sample) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning *", [await nextKey(c, pip ? "IP" : "DP"), b.type, p.id, title, goals, expect, start, b.end_on || null, isId(b.proposal_id) ? b.proposal_id : null, c.me.id, c.sample]))!;
  await addItems(c, r, b.actions, "action"); await addItems(c, r, b.checkins, "checkin"); await audit(c, "added", "dev_plan", r.id, r.key, { type: b.type });   // the trail carries the number, not what the plan says
  await notify(c, p.id, pip ? "An improvement plan has been opened with you" : `A development plan was made with you: ${title}`, { href: link("plan", r.id), level: "act" }); if (pip) { const hr = await headOf(c, "HR"); if (hr !== p.id) await notify(c, hr, `An improvement plan was opened for ${p.name}`, { detail: r.key, href: link("plan", r.id) }); }
  c.touched.add("course"); return { id: r.id, key: r.key };
}
export async function planDetail(q: Q, me: Me, id: string) {
  const p = await planRow(q, me, id), who = planRole(me, p)!; return { ...p, who, person: await nameOf(q, p.person_id), by: await nameOf(q, p.created_by), can: { act: p.stage === "open" && (who === "lead" || p.type === "idp"), lead: who === "lead" && p.stage === "open", close: p.stage === "open" && (who === "lead" || p.type === "idp") },
    items: await q.q("select i.*, c.title course, c.stage course_stage, d.name done_by_name from dev_plan_item i left join course c on c.id=i.course_id left join person d on d.id=i.done_by where i.plan_id=$1 order by i.kind, i.due_on nulls last, i.pos", [id]) };
}
export async function addPlanItem(c: Ctx, id: string, b: Row) { const p = await planRow(c, c.me, id, true), who = planRole(c.me, p); if (p.stage !== "open") throw bad("This plan is closed."); const kind = b.kind === "checkin" ? "checkin" : "action"; if (who !== "lead" && (p.type === "pip" || kind === "checkin")) throw denied("Their manager or HR changes this plan."); await addItems(c, p, [b], kind); await audit(c, "changed", "dev_plan", p.id, p.key); c.touched.add("course"); }
/** An action is ticked by the person or their manager. A check-in is recorded by the manager, with what was said. */
export async function tickPlanItem(c: Ctx, id: string, b: Row) {
  const i = isId(id) ? await c.one("select * from dev_plan_item where id=$1 for update", [id]) : null; if (!i) throw missing(); const p = await planRow(c, c.me, i.plan_id), who = planRole(c.me, p); if (p.stage !== "open") throw bad("This plan is closed."); if (i.done_at) throw bad("That is already done.");
  if ((i.kind === "checkin" || p.type === "pip") && who !== "lead") throw denied("Their manager or HR records this."); const note = words(b.note, 2000, "note", "What was said", i.kind === "checkin");
  await c.q("update dev_plan_item set done_at=hq_now(), done_by=$2, note=$3 where id=$1", [id, c.me.id, note]); await audit(c, i.kind === "checkin" ? "held a check-in" : "finished an action", "dev_plan", p.id, p.key); c.touched.add("course");
}
export async function closePlan(c: Ctx, id: string, b: Row) {
  const p = await planRow(c, c.me, id, true), who = planRole(c.me, p), pip = p.type === "pip"; if (p.stage !== "open") throw bad("This plan is already closed."); if (pip && who !== "lead") throw denied("Their manager or HR decides how an improvement plan ends.");
  const o = String(b.outcome || ""); if (!(pip ? ["met", "extended", "not_met"] : ["done", "dropped"]).includes(o)) throw bad("Choose how it ended.", "outcome"); const note = words(b.note, 2000, "note", "The note", pip);
  if (o === "extended") { if (!isDate(b.end_on) || b.end_on <= (p.end_on || today())) throw bad("Give a later date to run to.", "end_on"); await c.q("update dev_plan set end_on=$2, outcome_note=btrim(outcome_note||E'\\n'||$3) where id=$1", [id, b.end_on, `Extended to ${nice(b.end_on)}: ${note}`]); await c.q("insert into dev_plan_item(plan_id,kind,text,due_on,pos) values($1,'checkin','Check-in',$2,99)", [id, b.end_on]); }
  else await c.q("update dev_plan set stage='closed', outcome=$2, outcome_note=btrim(outcome_note||E'\\n'||$3), closed_at=hq_now() where id=$1", [id, o, note]);
  await audit(c, o === "extended" ? "extended" : "closed", "dev_plan", p.id, p.key, { outcome: o }); if (p.person_id !== c.me.id) await notify(c, p.person_id, pip ? "Your improvement plan has been updated" : `Your development plan was closed: ${p.title}`, { href: link("plan", id) }); c.touched.add("course");
}
export async function trainingPage(q: Q, me: Me) {
  const all = seesHr(me), ids = all ? null : [me.id, ...me.reports], w = (col: string) => (all ? "true" : `${col}=any($1::uuid[])`), p = all ? [] : [ids];
  const people = await q.q(`select p.id, p.name, p.title, p.depts from person p where p.status='active' and ${w("p.id")} order by p.name`, p), rows: Row[] = await q.q(`select c.id, c.key, c.title, c.provider, c.skill, coalesce(c.mandatory,false) mandatory, c.due_on, c.stage, c.person_id, c.training_id, c.evidence_link, c.result, c.learned, c.closed_at, x.name person from course c join person x on x.id=c.person_id where (x.status='active' or c.stage='done') and ${w("c.person_id")} order by c.stage='done', c.due_on nulls last limit 800`, p);
  const files = await filesOf(q, "course", rows.map((r) => r.id)); for (const r of rows) { r.files = files[r.id] || []; r.can = { finish: r.stage !== "done" && (r.person_id === me.id || all), start: r.stage === "planned" && (r.person_id === me.id || all) }; }
  const skills = await q.q(`select s.person_id, s.skill, s.level, s.note, s.set_on, x.name person, b.name set_by_name from skill_level s join person x on x.id=s.person_id left join person b on b.id=s.set_by where ${w("s.person_id")} order by x.name, s.skill`, p), expect = await expected(q), depts = await deptNames(q);
  const plans = await q.q(`select d.id, d.key, d.type, d.person_id, d.title, d.start_on, d.end_on, d.stage, d.outcome, x.name person, (select count(*)::int from dev_plan_item i where i.plan_id=d.id) items, (select count(*)::int from dev_plan_item i where i.plan_id=d.id and i.done_at is not null) done, (select min(i.due_on) from dev_plan_item i where i.plan_id=d.id and i.done_at is null) next_on from dev_plan d join person x on x.id=d.person_id where ${w("d.person_id")} order by d.stage, d.end_on nulls last limit 400`, p);
  const d = today(), open = rows.filter((r) => r.stage !== "done");
  return { catalogue: all || me.reports.length ? await q.q("select t.*, (select count(*)::int from course c where c.training_id=t.id) given, (select count(*)::int from course c where c.training_id=t.id and c.stage='done') finished from training t order by t.active desc, t.title") : [], rows, skills, expect, gaps: gapsOf(people, expect, skills, depts), plans, people, levels: LEVELS, depts,
    strip: { open: open.length, overdue: open.filter((r) => r.due_on && r.due_on < d).length, mandatory_overdue: open.filter((r) => r.mandatory && r.due_on && r.due_on < d).length, done_month: rows.filter((r) => r.stage === "done" && r.closed_at && dayOf(r.closed_at).slice(0, 7) === d.slice(0, 7)).length }, can: { catalogue: all, assign: all || me.reports.length > 0, expect: all, skills: all || me.reports.length > 0 } };
}

/* ───────── concerns */
/** Who a concern opens for. The person it is about never opens it, whatever else they are. A concern about the HR head goes to the CEO only. */
export function concernRole(me: Me, r: Row): "raiser" | "handler" | null { return r.about_id === me.id ? null : r.raised_by === me.id ? "raiser" : r.owner_id === me.id || me.ceo || (me.heads.includes("HR") && !r.to_ceo) ? "handler" : null; }
const knows = (me: Me, r: Row) => r.raised_by === me.id || !r.anonymous || me.ceo || (me.heads.includes("HR") && !r.to_ceo);   // an anonymous concern names its writer to HR and the CEO only
const inCharge = (me: Me, r: Row) => r.about_id !== me.id && r.raised_by !== me.id && (me.ceo || (me.heads.includes("HR") && !r.to_ceo));
const cnSql = (a = "c") => `(${a}.about_id is distinct from $1 and (${a}.raised_by=$1 or ${a}.owner_id=$1 or $2::boolean or ($3::boolean and not ${a}.to_ceo)))`, cnArgs = (me: Me) => [me.id, me.ceo, me.heads.includes("HR")];
const concernRow = async (q: Q, me: Me, id: string, lock = false) => { const r = isId(id) ? await q.one(`select * from concern where id=$1${lock ? " for update" : ""}`, [id]) : null; if (!r || !concernRole(me, r)) throw missing(); return r; };
/** The concern's own trail. It also goes to the company trail by number only, and not at all when the concern is about the CEO, who reads that trail. Open screens are not told that a concern changed, because everyone listens to that; the people it concerns get a notice. */
async function happened(c: Ctx, r: Row, action: string, detail: Row | null = null, hide = false) {
  await c.q("insert into concern_note(concern_id,kind,author_id,body) values($1,'event',$2,$3)", [r.id, hide ? null : c.me.id, action]); await c.q("update concern set updated_at=hq_now() where id=$1", [r.id]);
  if (r.about_id !== (await ceoId(c))) await c.q("insert into audit(actor_id,action,kind,record_id,label,detail) values($1,$2,'concern',$3,$4,$5)", [hide || c.sys ? null : c.me.id, action, r.id, r.key, detail && JSON.stringify(detail)]);
}
/** A number that says nothing: in a running count, a gap would tell the HR head that a concern exists which they may not see. */
async function concernKey(c: Ctx) { for (;;) { const k = "CN-" + Array.from({ length: 6 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[randomInt(32)]).join(""); if (!(await c.one("select 1 from concern where key=$1", [k]))) return k; } }
/** Who looks after a new concern: the HR head, or the CEO when it is about the HR head or there is none. Never the person it is about. */
async function desk(q: Q, r: Row) { const ceo = await ceoId(q), hr = await headOf(q, "HR"); return [...new Set([r.to_ceo ? null : hr, ceo])].filter((x) => x && x !== r.about_id && x !== r.raised_by) as string[]; }
export async function raiseConcern(c: Ctx, b: Row) {
  if (!CATEGORIES.includes(b.category)) throw bad("Choose what it is about.", "category"); const text = words(b.description, 4000, "description", "What happened"); if (text.length < 10) throw bad("Say a little more, so it can be looked into.", "description");
  const about = b.about_id ? (await person(c, b.about_id, "about_id")).id : null; if (about === c.me.id) throw bad("Choose someone else, or leave this empty.", "about_id"); const hr = await headOf(c, "HR"), ceo = await ceoId(c), toCeo = !!about && about === hr && hr !== ceo, anon = b.anonymous === true;
  const r = (await c.one("insert into concern(key,category,description,about_id,raised_by,anonymous,to_ceo,sample) values($1,$2,$3,$4,$5,$6,$7,$8) returning *", [await concernKey(c), b.category, text, about, c.me.id, anon, toCeo, c.sample]))!, to = await desk(c, r);
  if (!to.length) throw bad("There is nobody in HQ who can take this. Speak to a director directly.", "about_id");
  await happened(c, r, "raised a concern", null, anon); await notify(c, to[0], `A concern was raised: ${r.key}`, { detail: "Confidential. Open Concerns to read it.", href: link("concern", r.id), level: "act" }); return { id: r.id, key: r.key };
}
export async function assignConcern(c: Ctx, id: string, b: Row) {
  const r = await concernRow(c, c.me, id, true); if (!inCharge(c.me, r)) throw denied("HR or the CEO chooses who looks into a concern."); if (["resolved", "closed"].includes(r.stage)) throw bad("This concern is already finished."); const o = await person(c, b.owner_id, "owner_id");
  if (o.id === r.about_id) throw bad("The person it is about can't look into it.", "owner_id"); if (o.id === r.raised_by) throw bad("The person who raised it can't look into it.", "owner_id"); if (b.due_on != null && b.due_on !== "" && !isDate(b.due_on)) throw bad("Check the date.", "due_on");
  await c.q("update concern set owner_id=$2, due_on=coalesce($3,due_on) where id=$1", [id, o.id, b.due_on || null]); await happened(c, r, "gave it an owner"); await notify(c, o.id, `A concern is yours to look into: ${r.key}`, { detail: "Confidential.", href: link("concern", id), level: "act" });
}
export async function moveConcern(c: Ctx, id: string, b: Row) {
  const r = await concernRow(c, c.me, id, true); if (concernRole(c.me, r) !== "handler") throw denied("The person looking into it moves it on."); const to = String(b.to || ""), i = CN_STEPS.indexOf(to); if (i < 0) throw bad("That step doesn't exist."); if (i <= CN_STEPS.indexOf(r.stage)) throw bad(`It is already at “${CN_LABEL[r.stage]}”.`);
  const res = b.resolution === undefined ? r.resolution : words(b.resolution, 4000, "resolution", "The resolution", false); if (i >= 3 && !res) throw bad("Say how it was resolved. The person who raised it reads this.", "resolution");
  await c.q("update concern set stage=$2, resolution=$3, closed_at=case when $2 in ('resolved','closed') then coalesce(closed_at,hq_now()) end where id=$1", [id, to, res]); await happened(c, r, "moved it on", { to: CN_LABEL[to] });
  if (r.raised_by !== c.me.id) await notify(c, r.raised_by, `Your concern ${r.key} is now: ${CN_LABEL[to]}`, { href: link("concern", id) });
}
export async function noteConcern(c: Ctx, id: string, b: Row) {
  const r = await concernRow(c, c.me, id, true), who = concernRole(c.me, r)!, body = words(b.body, 4000, "body", "The note"); if (r.stage === "closed") throw bad("This concern is closed."); if (b.due_on != null && b.due_on !== "" && (who !== "handler" || !isDate(b.due_on))) throw bad("Check the follow-up date.", "due_on"); const shared = who === "raiser" || b.shared === true;
  await c.q("insert into concern_note(concern_id,author_id,body,shared,due_on) values($1,$2,$3,$4,$5)", [id, c.me.id, body, shared, b.due_on || null]); if (b.due_on) await c.q("update concern set due_on=$2 where id=$1", [id, b.due_on]); await happened(c, r, "added a note", null, who === "raiser" && r.anonymous);
  if (who === "raiser") { const to = r.owner_id || (await desk(c, r))[0]; await notify(c, to, `A note was added to ${r.key}`, { href: link("concern", id) }); } else if (shared) await notify(c, r.raised_by, `There is a reply on your concern ${r.key}`, { href: link("concern", id) });
}
const lookedAt = (me: Me, r: Row, n: Row): Row => ({ ...r, who: concernRole(me, r), raised_by: knows(me, r) ? r.raised_by : null, raised_by_name: knows(me, r) ? n[r.raised_by] : "Anonymous", about: r.about_id ? n[r.about_id] : null, owner: r.owner_id ? n[r.owner_id] : null, label: CN_LABEL[r.stage], open_days: days(dayOf(r.created_at), today()) });
const namesOf = async (q: Q, rows: Row[]) => { const ids = [...new Set(rows.flatMap((r) => [r.raised_by, r.about_id, r.owner_id, r.author_id]).filter(Boolean))]; return Object.fromEntries((await q.q("select id, name from person where id=any($1::uuid[])", [ids])).map((p) => [p.id, p.name])) as Row; };
export async function concernsPage(q: Q, me: Me) {
  const raw = await q.q(`select c.id, c.key, c.category, c.about_id, c.raised_by, c.anonymous, c.to_ceo, c.owner_id, c.stage, c.due_on, c.created_at, c.updated_at, not ${UNOWNED} owner_active from concern c where ${cnSql()} order by array_position(array['new','acknowledged','looking_into','resolved','closed'],c.stage), c.created_at desc limit 400`, cnArgs(me)), n = await namesOf(q, raw), rows = raw.map((r) => lookedAt(me, r, n));
  const d = today(), mine = rows.filter((r) => r.who === "handler"), open = mine.filter((r) => !["resolved", "closed"].includes(r.stage)), boss = me.ceo || me.heads.includes("HR");
  return { rows, categories: CATEGORIES, strip: { fresh: open.filter((r) => r.stage === "new").length, unowned: open.filter((r) => !r.owner_active).length, due: open.filter((r) => r.due_on && r.due_on <= d).length, open: open.length }, can: { assign: boss },
    people: await q.q("select id, name, title from person where status='active' order by name") };
}
export async function concernDetail(q: Q, me: Me, id: string) {
  const r = await concernRow(q, me, id), who = concernRole(me, r)!, notes = await q.q(`select id, kind, author_id, body, shared, due_on, at from concern_note where concern_id=$1 ${who === "raiser" ? "and ((kind='note' and (shared or author_id=$2)) or (kind='event' and body in ('raised a concern','moved it on')))" : "and $2::uuid is not null"} order by at, id`, [id, me.id]), n = await namesOf(q, [r, ...notes]);
  const by = (x: Row) => (x.author_id === me.id || (x.kind === "event" && x.body === "raised a concern" && who === "raiser") ? "You" : !x.author_id ? (x.body === "raised a concern" ? "Anonymous" : knows(me, r) ? n[r.raised_by] : "The person who raised it") : x.author_id === r.raised_by && !knows(me, r) ? "The person who raised it" : who === "raiser" ? "HR" : n[x.author_id]);
  return { ...lookedAt(me, r, n), steps: CN_STEPS.map((s) => [s, CN_LABEL[s]]), can: { move: who === "handler" && r.stage !== "closed", assign: inCharge(me, r) && !["resolved", "closed"].includes(r.stage), note: r.stage !== "closed" },
    notes: notes.map((x) => ({ id: x.id, kind: x.kind, body: x.body, shared: x.shared, due_on: x.due_on, at: x.at, by: by(x) })) };
}

const UNOWNED = "not exists(select 1 from person o where o.id=c.owner_id and o.status='active')";   // an owner who has left is no owner
const ON_PROBATION = "person p left join probation pr on pr.person_id=p.id where p.status='active' and p.joined_on is not null and coalesce(pr.state,'on')='on'", PROB_REVIEWED = "exists(select 1 from review r where r.person_id=p.id and r.type='Probation' and (r.stage<>'shared' or pr.updated_at is null or r.created_at>pr.updated_at))";   // after an extension the earlier review no longer counts
/** Whether two kept results are the last one and the one just before it. Results from long ago, or with a gap between them, are not two periods running. */
function inARow(p: Period, latest: string, before: string) { const back = (d: string) => span(p, addDays(span(p, d).from, -1)), a = back(today()), b = back(a.from), e = back(b.from); return (latest === a.key && before === b.key) || (latest === b.key && before === e.key); }   // the second case is the morning before last period's result is written

/* ───────── who needs attention: stated facts only, each with its reason and the record behind it */
const spell = (key: string) => (/^\d{4}-\d\d$/.test(key) ? monthName(`${key}-01`) : key.startsWith("W") ? `the week of ${nice(key.slice(1))}` : key);
const fig = (v: any, unit: string) => (unit === "money" ? inr(Number(v)) : unit === "pct" ? `${Number(v)}%` : Number(v).toLocaleString("en-IN"));
export async function attention(q: Q, me: Me) {
  if (!seesHr(me)) throw denied("This list is for HR and the CEO."); const d = today(), n = await probationDays(q), out: Row[] = [], add = (kind: string, r: Row, why: string, href: string) => out.push({ kind, person_id: r.person_id, person: r.person, why, href });
  for (const r of await q.q(`select p.id person_id, p.name person, coalesce(pr.till, p.joined_on+$3::int) till from ${ON_PROBATION} and coalesce(pr.till, p.joined_on+$3::int) between $1 and $2 and not ${PROB_REVIEWED} order by 3`, [addDays(d, -30), addDays(d, 30), n]))   // one that ended in the last 30 days stays on the list, so it can't slip past unseen
    add("probation", r, `Probation ${r.till < d ? `ended on ${nice(r.till)}, ${ago(days(r.till, d))} ago,` : r.till === d ? "ends today," : `ends on ${nice(r.till)}, in ${ago(days(d, r.till))},`} and no probation review has been started.`, `/w/HR/review?start=${r.person_id}`);
  for (const r of await q.q("select r.id, r.person_id, r.title, r.due_on, r.stage, p.name person, m.name reviewer from review r join person p on p.id=r.person_id and p.status='active' left join person m on m.id=lead_of(r.person_id) where r.stage<>'shared' and r.due_on<$1 order by r.due_on", [d]))
    add("review", r, `${r.title} was due on ${nice(r.due_on)}, ${ago(days(r.due_on, d))} ago. It is waiting for ${r.stage === "self_view" ? "their own view" : `${r.reviewer || "the manager"}${r.stage === "discussion" ? " to hold the discussion and close it" : "'s view"}`}.`, link("review", r.id));
  for (const r of await q.q("select c.id, c.person_id, c.title, c.due_on, p.name person from course c join person p on p.id=c.person_id and p.status='active' where c.stage<>'done' and c.mandatory and c.due_on<$1 order by c.due_on", [d]))
    add("training", r, `Mandatory training “${r.title}” was due on ${nice(r.due_on)}, ${ago(days(r.due_on, d))} ago, and is not finished.`, link("course", r.id));
  const hist = await q.q("select k.id, k.person_id, k.metric, k.period kp, p.name person, h.period, h.target, h.actual from kpi k join person p on p.id=k.person_id and p.status='active' join kpi_history h on h.kpi_id=k.id where k.ended_at is null order by k.id, h.period desc"), seen = new Set<string>();
  for (const h of hist) { if (seen.has(h.id)) continue; seen.add(h.id); const two = hist.filter((x) => x.id === h.id).slice(0, 2), m = METRICS.find((x) => x.id === h.metric); if (two.length < 2 || !m || !inARow(two[0].kp, two[0].period, two[1].period) || two.some((x) => Number(x.actual) >= Number(x.target))) continue;
    add("kpi", h, `${m.label} was below target two periods running: ${fig(two[1].actual, m.unit)} against ${fig(two[1].target, m.unit)} in ${spell(two[1].period)}, then ${fig(two[0].actual, m.unit)} against ${fig(two[0].target, m.unit)} in ${spell(two[0].period)}.`, `/w/HR/people?p=${h.person_id}`); }
  for (const r of await q.q("select i.id, i.due_on, d.id plan_id, d.person_id, p.name person from dev_plan_item i join dev_plan d on d.id=i.plan_id join person p on p.id=d.person_id and p.status='active' where d.type='pip' and d.stage='open' and i.kind='checkin' and i.done_at is null and i.due_on<=$1 order by i.due_on", [d]))
    add("pip", r, `An improvement plan check-in was due on ${nice(r.due_on)}${r.due_on < d ? `, ${ago(days(r.due_on, d))} ago,` : ", today,"} and has not been recorded.`, link("plan", r.plan_id));
  for (const r of await q.q(`select c.id, c.key, c.created_at from concern c where ${cnSql()} and ${UNOWNED} and c.stage not in ('resolved','closed') and c.created_at<hq_now()-interval '2 days' order by c.created_at`, cnArgs(me)))
    add("concern", { person_id: null, person: null }, `Concern ${r.key} has had no owner for ${ago(days(dayOf(r.created_at), d))}.`, link("concern", r.id));
  return { rows: out, basis: `Probation is taken as ${n} days from the joining date unless HR has set another date.` };
}

/* ───────── a person's own part, and what the People profile shows */
export async function minePage(q: Q, me: Me) {
  const reviews = await q.q("select r.id, r.title, coalesce(r.type,'Quarterly') as type, r.period, r.due_on, r.stage, r.person_id, p.name person from review r join person p on p.id=r.person_id where r.person_id=$1 or (r.stage in ('head_view','discussion') and r.person_id=any($2::uuid[]) and not $3::boolean) order by r.stage='shared', r.due_on nulls last limit 60", [me.id, me.reports, seesHr(me)]);
  const t = await trainingPage(q, { ...me, heads: me.heads.filter((h) => h !== "HR" && h !== "LEAD"), ceo: false, reports: [] }), cn = await q.q("select c.id, c.key, c.category, c.stage, c.raised_by, c.owner_id, c.about_id, c.to_ceo, c.anonymous, c.created_at, c.due_on from concern c where c.about_id is distinct from $1 and (c.raised_by=$1 or c.owner_id=$1) order by c.created_at desc limit 40", [me.id]);
  return { reviews: reviews.map((r) => ({ ...r, who: role(me, r), mine: r.person_id === me.id ? r.stage === "self_view" : true })), training: t.rows, skills: t.skills, gaps: t.gaps, plans: t.plans, levels: LEVELS, concerns: cn.map((r) => ({ id: r.id, key: r.key, category: r.category, stage: r.stage, label: CN_LABEL[r.stage], who: concernRole(me, r), created_at: r.created_at, due_on: r.due_on })), categories: CATEGORIES,
    people: await q.q("select id, name, title from person where status='active' and id<>$1 order by name", [me.id]) };
}
/** What this module knows about one person, for the People profile. Null when there is nothing or the reader may not see it. A manager never sees concerns. */
export async function growthForPerson(q: Q, me: Me, id: string): Promise<Row | null> {
  if (!isId(id) || !seesPerson(me, id)) return null; const own = id === me.id, d = today();
  const who = await q.one("select id, name, title, depts from person where id=$1", [id]); if (!who) return null;
  const rv = await q.q("select r.id, r.title, r.period, r.stage, r.due_on, r.closed_at from review r where r.person_id=$1 order by r.created_at desc limit 8", [id]), tr = await q.q("select id, title, stage, due_on, coalesce(mandatory,false) mandatory from course where person_id=$1 order by stage='done', due_on nulls last limit 12", [id]);
  const sk = await q.q("select s.skill, s.level, s.set_on, b.name by from skill_level s left join person b on b.id=s.set_by where s.person_id=$1 order by s.skill", [id]), pl = await q.q("select id, key, type, title, stage, end_on, outcome from dev_plan where person_id=$1 order by stage, created_at desc limit 12", [id]);
  const gaps = gapsOf([who], await expected(q), sk.map((s) => ({ ...s, person_id: id, set_by_name: s.by })), await deptNames(q)), open = rv.filter((r) => r.stage !== "shared"), todo = tr.filter((t) => t.stage !== "done"), last = rv.find((r) => r.stage === "shared");
  const ST = Object.fromEntries(KINDS.review.stages.map((s) => [s.id, s.label])), lists: Row[] = [
    { title: "Reviews", items: rv.map((r) => ({ title: r.title, sub: `${r.period}. ${ST[r.stage]}${r.stage !== "shared" && r.due_on ? `, due ${nice(r.due_on)}` : ""}`, tone: r.stage === "shared" ? "ok" : r.due_on && r.due_on < d ? "bad" : "", href: link("review", r.id) })) },
    { title: "Training", items: tr.map((t) => ({ title: t.title, sub: `${t.stage === "done" ? "Completed" : t.stage === "started" ? "Started" : "Assigned"}${t.stage !== "done" && t.due_on ? `, finish by ${nice(t.due_on)}` : ""}${t.mandatory ? ". Mandatory" : ""}`, tone: t.stage === "done" ? "ok" : t.due_on && t.due_on < d ? "bad" : "", href: link("course", t.id) })) },
    { title: "Skills", items: [...sk.map((s) => ({ title: s.skill, sub: `Level ${s.level}, ${LEVELS[s.level].toLowerCase()}. Set by ${s.by || "their manager"} on ${nice(s.set_on)}` })), ...gaps.map((g) => ({ title: `Gap: ${g.skill}`, sub: g.basis, tone: "warn" }))] },
    { title: "Plans", items: pl.map((p) => ({ title: p.type === "pip" ? "Improvement plan" : p.title, sub: `${p.type === "pip" ? "Improvement plan" : "Development plan"}, ${p.stage === "open" ? `open${p.end_on ? ` to ${nice(p.end_on)}` : ""}` : "closed"}`, tone: p.stage === "open" && p.type === "pip" ? "warn" : "", href: link("plan", p.id) })) }];
  if (own || me.ceo || me.heads.includes("HR")) {   // concerns: the person's own, or HR and the CEO. Never one the reader is the subject of, and never for a manager
    const cn = await q.q(`select c.id, c.key, c.category, c.stage, c.raised_by, c.about_id, c.anonymous from concern c where ${cnSql()} and (c.raised_by=$4 ${own ? "" : "or c.about_id=$4"}) order by c.created_at desc limit 12`, [...cnArgs(me), id]);
    if (cn.length) lists.push({ title: "Concerns", items: cn.map((c) => ({ title: `${c.key}, ${c.category.toLowerCase()}`, sub: `${c.raised_by === id ? (own ? "You raised it" : c.anonymous ? "Raised by them, anonymously" : "Raised by them") : "About them"}. ${CN_LABEL[c.stage]}`, tone: ["resolved", "closed"].includes(c.stage) ? "ok" : "", href: link("concern", c.id) })) });
  }
  if (!lists.some((l) => l.items.length)) return null;
  return { title: "Reviews and training", rows: [{ label: "Open reviews", value: String(open.length), href: open[0] ? link("review", open[0].id) : undefined }, { label: "Last review closed", value: last ? nice(dayOf(last.closed_at)) : "None yet" }, { label: "Training to finish", value: String(todo.length) }, { label: "Skills recorded", value: String(sk.length) }, { label: "Skill gaps", value: String(gaps.length) }], lists: lists.filter((l) => l.items.length) };
}

/* ───────── daily follow-ups: notices inside HQ only, each one once */
export async function growthJobs(c: Ctx) {
  const d = today(), hr = await headOf(c, "HR"), ceo = await ceoId(c), n = await probationDays(c);
  for (const r of await c.q("select r.id, r.title, r.due_on, r.stage, r.person_id from review r join person p on p.id=r.person_id and p.status='active' where r.stage<>'shared' and r.due_on<=$1", [addDays(d, 7)])) {
    const to = r.stage === "self_view" ? r.person_id : await leadOf(c, r.person_id), late = r.due_on < d;
    await notify(c, to, late ? `Review overdue since ${nice(r.due_on)}: ${r.title}` : `Review due on ${nice(r.due_on)}: ${r.title}`, { href: link("review", r.id), level: late ? "warn" : "act", key: late ? `rvlate:${r.id}` : `rvdue:${r.id}` });
    if (late && hr !== to) await notify(c, hr, `A review is overdue: ${r.title}, ${await nameOf(c, r.person_id)}`, { href: link("review", r.id), level: "warn", key: `rvlatehr:${r.id}` }); }
  for (const r of await c.q("select c.id, c.title, c.due_on, c.person_id, coalesce(c.mandatory,false) mandatory, p.name person from course c join person p on p.id=c.person_id and p.status='active' where c.stage<>'done' and c.due_on<$1", [d])) {
    await notify(c, r.person_id, `Training overdue since ${nice(r.due_on)}: ${r.title}`, { href: link("course", r.id), level: "warn", key: `trlate:${r.id}` }); if (r.mandatory && hr !== r.person_id) await notify(c, hr, `Mandatory training overdue: ${r.title}, ${r.person}`, { href: link("course", r.id), level: "warn", key: `trlatehr:${r.id}` }); }
  for (const r of await c.q(`select p.id, p.name, coalesce(pr.till, p.joined_on+$3::int) till, ${PROB_REVIEWED} reviewed from ${ON_PROBATION} and coalesce(pr.till, p.joined_on+$3::int) between $1 and $2`, [d, addDays(d, 30), n]))
    for (const to of new Set([hr === r.id ? ceo : hr, await leadOf(c, r.id)])) await notify(c, to, `Probation ends on ${nice(r.till)}: ${r.name}`, { detail: r.reviewed ? "A probation review has been started." : "No probation review has been started.", href: to === hr || to === ceo ? `/w/HR/review?start=${r.id}` : "/team", level: "act", key: `prob:${r.id}:${r.till}` });
  for (const r of await c.q("select i.id, i.due_on, d.id plan_id, d.created_by, d.person_id, p.name person from dev_plan_item i join dev_plan d on d.id=i.plan_id join person p on p.id=d.person_id and p.status='active' where d.type='pip' and d.stage='open' and i.kind='checkin' and i.done_at is null and i.due_on<=$1", [d]))
    for (const to of new Set<string>([await leadOf(c, r.person_id), hr === r.person_id ? ceo : hr])) if (to && to !== r.person_id) await notify(c, to, `Improvement plan check-in due: ${r.person}`, { detail: nice(r.due_on), href: link("plan", r.plan_id), level: "act", key: `pipci:${r.id}` });
  for (const r of await c.q(`select c.* from concern c where ${UNOWNED} and c.stage not in ('resolved','closed') and c.created_at<hq_now()-interval '2 days'`)) { const to = (await desk(c, r))[0]; await notify(c, to, `Concern ${r.key} has had no owner for 2 days`, { detail: "Confidential.", href: link("concern", r.id), level: "warn", key: `cnown:${r.id}` }); }
  for (const g of await c.q("select * from growth_proposal where stage='approved' and kind in ('increment','promotion') and applied_at is null and effective_on<=$1 for update", [d])) await apply(c, g);   // what the CEO approved for a later date, on that date
}

/* ───────── sample records for the demo */
/** A review cycle at every step, a small catalogue with trainings given, skills with one gap, a development plan, and two concerns. Runs once. */
export async function growthSample(c: Ctx) {
  if (await c.one("select 1 from review_cycle where sample limit 1")) return; const ppl = await c.q("select p.id, p.username, p.name, p.depts, lead_of(p.id) lead from person p where p.status='active' order by p.username"), ceo = await ceoId(c), hr = await headOf(c, "HR"), staff = ppl.filter((p) => p.id !== ceo && p.id !== hr && p.lead && !ppl.some((x) => x.lead === p.id)).slice(0, 8); if (staff.length < 3) return;
  const d = today(), q = span("quarter", addDays(span("quarter").from, -1)), crit = await criteria(c), key = (pre: string) => nextKey(c, pre), ins = async (sql: string, p: any[]) => (await c.one(sql, p))!, now = new Date().toISOString();
  const cy = await ins("insert into review_cycle(key,title,type,period,from_on,to_on,due_on,created_by,sample) values($1,$2,'Quarterly',$3,$4,$5,$6,$7,true) returning id", [await key("RC"), `Quarterly review, ${q.key}`, q.key, q.from, q.to, addDays(d, 10), hr]);
  for (const [i, p] of staff.slice(0, 5).entries()) { const stage = STEPS[Math.min(3, i)], r = await ins("insert into review(key,stage,owner_id,created_by,sample,title,person_id,period,due_on,type,from_on,to_on,cycle_id,reviewer_id,self_note,manager_note,agreed,meet_on,closed_at) values($1,$2,$3,$3,true,$4,$5,$6,$7,'Quarterly',$8,$9,$10,$11,$12,$13,$14,$15,$16) returning id", [await key("PR"), stage, hr, `Quarterly review, ${q.key}`, p.id, q.key, i === 4 ? addDays(d, -3) : addDays(d, 10), q.from, q.to, cy.id, p.lead, i ? "I met most of what I set out to do. I want to plan my week better." : null, i > 1 ? "Steady, careful work. Follow-ups need to be quicker." : null, i > 2 ? "Plan each week by Monday noon. One training on negotiation this quarter." : null, i > 1 ? addDays(d, i > 2 ? -1 : 2) : null, i > 2 ? now : null]);
    if (i > 1) for (const [j, x] of crit.entries()) await c.q("insert into review_rating(review_id,side,criterion,rating,note) values($1,'manager',$2,$3,$4)", [r.id, x, 3 + ((i + j) % 2), "Seen in this quarter's work and the figures beside this form."]);
    if (i === 3) { const g = await ins("insert into growth_proposal(key,kind,person_id,review_id,note,raised_by,sample) values($1,'increment',$2,$3,$4,$5,true) returning id", [await key("GP"), p.id, r.id, "Consistent delivery for three quarters.", p.lead]); await c.q("insert into review_outcome(review_id,recommendation,note,proposal_id,by_id) values($1,'increment',$2,$3,$4)", [r.id, "Consistent delivery for three quarters.", g.id, p.lead]); } }
  const cat: Row[] = []; for (const [t, pv, sk, m] of [["Safe conduct at work", "Skilido HR", "Workplace conduct", true], ["Negotiation basics", "Sample Academy", "Negotiation", false], ["Spreadsheets for daily work", "Sample Academy", "Spreadsheets", false]] as [string, string, string, boolean][]) cat.push(await ins("insert into training(key,title,provider,skill,mandatory,created_by,sample) values($1,$2,$3,$4,$5,$6,true) returning *", [await key("TR"), t, pv, sk, m, hr]));
  for (const [i, p] of staff.slice(0, 6).entries()) { const t = cat[i % 3], stage = ["planned", "started", "done"][i % 3]; await c.q("insert into course(key,stage,owner_id,created_by,sample,title,person_id,provider,due_on,skill,mandatory,training_id,evidence_link,closed_at) values($1,$2,$3,$4,true,$5,$3,$6,$7,$8,$9,$10,$11,$12)", [await key("EV"), stage, p.id, hr, t.title, t.provider, i === 0 ? addDays(d, -6) : addDays(d, 12 + i * 3), t.skill, t.mandatory, t.id, stage === "done" ? "https://example.com/certificate" : null, stage === "done" ? now : null]); }
  await save(c, "role_skills", [...(await expected(c)).filter((e) => e.skill !== "Negotiation"), { dept: "SALES", title: "", skill: "Negotiation", level: 3 }]);
  for (const [i, p] of ppl.filter((p) => p.depts.includes("SALES") && p.lead && p.id !== ceo).slice(0, 2).entries()) await c.q("insert into skill_level(person_id,skill,level,note,set_by,set_on) values($1,'Negotiation',$2,'',$3,$4) on conflict do nothing", [p.id, i + 2, p.lead, addDays(d, -20)]);
  const one = staff[0], plan = await ins("insert into dev_plan(key,type,person_id,title,goals,start_on,end_on,created_by,sample) values($1,'idp',$2,'Lead a school visit alone','Run a full demo without help by the end of the quarter.',$3,$4,$5,true) returning id", [await key("DP"), one.id, addDays(d, -14), addDays(d, 60), one.lead]);
  for (const [i, t] of ["Shadow two demos", "Run one demo with support", "Run one demo alone"].entries()) await c.q("insert into dev_plan_item(plan_id,kind,text,due_on,pos,done_at,done_by) values($1,'action',$2,$3,$4,$5,$6)", [plan.id, t, addDays(d, i * 20 - 7), i, i ? null : now, i ? null : one.id]);
  for (const [i, [kind, text, anon]] of ([["Workload", "Sample concern: the Saturday visits have run past seven in the evening three weeks in a row.", false], ["Workplace", "Sample concern: the meeting room is booked over our training slot most weeks.", true]] as [string, string, boolean][]).entries()) { const r = await ins("insert into concern(key,category,description,raised_by,anonymous,owner_id,stage,sample,created_at) values($1,$2,$3,$4,$5,$6,$7,true,hq_now()-make_interval(days => $8::int)) returning id", [await concernKey(c), kind, text, staff[i + 1].id, anon, i ? null : hr, i ? "new" : "looking_into", i ? 3 : 6]); await c.q("insert into concern_note(concern_id,kind,author_id,body) values($1,'event',$2,'raised a concern')", [r.id, anon ? null : staff[i + 1].id]); }
  c.touched.add("review"); c.touched.add("course");
}

/* ───────── routes */
export function growthRoutes(db: Q, get: Get, post: Post, _app: any) {
  get("/growth/reviews", (me) => reviewsPage(db, me)); get("/growth/reviews/:id", (me, c) => reviewDetail(db, me, pid(c))); get("/growth/attention", (me) => attention(db, me)); get("/growth/mine", (me) => minePage(db, me)); get("/growth/person/:id", (me, c) => growthForPerson(db, me, pid(c)));
  post("/growth/cycles", (x, b) => startCycle(x, b)); post("/growth/criteria", (x, b) => saveCriteria(x, b));
  const told = (r: Row) => ({ id: r.id, stage: r.stage });   // an answer to a save never carries the review itself
  post("/growth/reviews/:id/self", (x, b, c) => saveSelf(x, pid(c), b).then(told)); post("/growth/reviews/:id/assess", (x, b, c) => assessReview(x, pid(c), b).then(told)); post("/growth/reviews/:id/discuss", (x, b, c) => discussReview(x, pid(c), b)); post("/growth/reviews/:id/close", (x, b, c) => closeReview(x, pid(c), b));
  post("/growth/proposals/:id", (x, b, c) => fillProposal(x, pid(c), b)); post("/growth/proposals/:id/decide", (x, b, c) => decideProposal(x, pid(c), b));
  get("/growth/training", (me) => trainingPage(db, me)); post("/growth/training", (x, b) => saveTraining(x, b)); post("/growth/training/:id", (x, b, c) => saveTraining(x, b, pid(c)), "patch"); post("/growth/assign", (x, b) => assign(x, b));
  post("/growth/courses/:id/start", (x, _, c) => startCourse(x, pid(c)).then(told)); post("/growth/courses/:id/done", (x, b, c) => finishCourse(x, pid(c), b).then(told)); post("/growth/skills", (x, b) => setSkill(x, b)); post("/growth/expected", (x, b) => saveExpected(x, b));
  post("/growth/plans", (x, b) => savePlan(x, { ...b, proposal_id: null })); get("/growth/plans/:id", (me, c) => planDetail(db, me, pid(c))); post("/growth/plans/:id/items", (x, b, c) => addPlanItem(x, pid(c), b)); post("/growth/plan-items/:id/done", (x, b, c) => tickPlanItem(x, pid(c), b)); post("/growth/plans/:id/close", (x, b, c) => closePlan(x, pid(c), b));
  get("/growth/concerns", (me) => concernsPage(db, me)); post("/growth/concerns", (x, b) => raiseConcern(x, b)); get("/growth/concerns/:id", (me, c) => concernDetail(db, me, pid(c)));
  post("/growth/concerns/:id/assign", (x, b, c) => assignConcern(x, pid(c), b)); post("/growth/concerns/:id/move", (x, b, c) => moveConcern(x, pid(c), b)); post("/growth/concerns/:id/note", (x, b, c) => noteConcern(x, pid(c), b));
}
