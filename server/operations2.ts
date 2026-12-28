// Operations, part 4 of the v2 port: issues that escalate when nobody updates them, the compliance register, and follow-ups after school visits.
// Every rule here also runs from the daily jobs (opsJobs) and is safe to run any number of times: each step is keyed and happens once.
import { audit, ceoId, headOf, names, notify, setting, type Ctx, type Me } from "./ctx.ts";
import type { Q, Row } from "./db.ts";
import { fileReaders } from "./files.ts";
import { overdueJobs } from "./opsdesk.ts";
import { KINDS, doneStages } from "./kinds.ts";
import { create, guard, onStage, read } from "./records.ts";
import { canEdit, scopeSql } from "./scope.ts";
import { addDays, addMonths, bad, denied, isId, missing, nice, today } from "./util.ts";

const asHq = async <T>(c: Ctx, f: () => Promise<T>) => { const was = c.sys; c.sys = true; try { return await f(); } finally { c.sys = was; } };
const once = async (c: Ctx, name: string, key: string) => !!(await c.one("insert into job_run(name,key) values($1,$2) on conflict do nothing returning 1", [name, key]));
const opsLead = (me: Me) => me.ceo || me.heads.includes("OPS");
const ist = (t: any) => new Date(new Date(t).getTime() + 330 * 60_000).toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/* ───────── issues that escalate when left open */
export const SEVERITIES = ["Critical", "High", "Normal"] as const;
/** Days without an update before an open issue reaches the head of Operations, then the CEO. The owner is reminded after one quiet day. */
export const ESCALATION: Record<string, [number, number]> = { Critical: [1, 2], High: [2, 5], Normal: [5, 10] };
export async function escalation(q: Q): Promise<Record<string, [number, number]>> { const v = (await setting(q, "issue_escalation")) || {}; return Object.fromEntries(SEVERITIES.map((s) => [s, Array.isArray(v[s]) ? v[s] : ESCALATION[s]])) as any; }
export async function setEscalation(c: Ctx, v: any) {
  if (!opsLead(c.me)) throw denied("The head of Operations sets when issues escalate.");
  const out: Record<string, [number, number]> = {};
  for (const s of SEVERITIES) { const [h, ceo] = Array.isArray(v?.[s]) ? v[s].map(Number) : [NaN, NaN]; if (![h, ceo].every((n) => Number.isInteger(n) && n >= 1 && n <= 90)) throw bad(`Give whole days from 1 to 90 for ${s.toLowerCase()} issues.`, s); if (ceo <= h) throw bad(`For ${s.toLowerCase()} issues the CEO comes after the head of Operations, so use more days.`, s); out[s] = [h, ceo]; }
  const was = await escalation(c); await c.q("insert into setting(key,value) values('issue_escalation',$1) on conflict(key) do update set value=excluded.value", [JSON.stringify(out)]);
  await audit(c, "changed setting", "setting", null, "issue_escalation", { from: was, to: out }); c.touched.add("setting"); return out;
}
/** Open issues that nobody has touched: the owner is reminded after a quiet day, then the head of Operations and the CEO on the severity's schedule. A change or a comment starts the count again. */
export async function escalateIssues(c: Ctx) {
  const d = today(), days = await escalation(c), ops = await headOf(c, "OPS"), ceo = await ceoId(c), who = await names(c, [ops, ceo]);
  const rows = await c.q(`select i.*, greatest(i.updated_at, coalesce((select max(n.at) from note n where n.kind='issue' and n.record_id=i.id), i.updated_at)) last_at from issue i where not(i.stage=any($1::text[]))`, [doneStages(KINDS.issue)]);
  for (const r of rows) {
    const quiet = daysBetween(ist(r.last_at), d), [h, top] = days[r.severity] || days.Normal, o = { href: `?r=issue:${r.id}`, detail: [r.severity, `no update for ${quiet} ${quiet === 1 ? "day" : "days"}`].filter(Boolean).join(", ") }, stamp = new Date(r.last_at).toISOString();
    let to: string | null = null, on: string | null = r.escalated_on;
    if (quiet >= 1 && r.owner_id) { await notify(c, r.owner_id, `Please update this issue: ${r.title}`, { ...o, level: "act", key: `iesc:${r.id}:${stamp}:owner` }); to = `${(await names(c, [r.owner_id]))[r.owner_id] || "The owner"} (owner)`; }
    if (quiet >= h) { await notify(c, ops, `Issue left open: ${r.title}`, { ...o, level: "warn", key: `iesc:${r.id}:${stamp}:head` }); to = `${who[ops] || "Head of Operations"} (head of Operations)`; }
    if (quiet >= top) { await notify(c, ceo, `Issue still open after ${quiet} days: ${r.title}`, { ...o, level: "warn", key: `iesc:${r.id}:${stamp}:ceo` }); to = `${who[ceo] || "The CEO"} (CEO)`; }
    if (to === (r.escalated_to ?? null)) continue;
    if (to) on = d; else on = null;
    await c.q("update issue set escalated_to=$2, escalated_on=$3, rev=rev+1 where id=$1", [r.id, to, on]);   // updated_at stays, so the quiet days keep counting
    await audit(c, to ? "escalated" : "escalation cleared", "issue", r.id, r.title, to ? { to, quiet } : null); c.touched.add("issue");
  }
}

/* ───────── the compliance register */
const filesFor = async (q: Q, ids: string[]) => { const out: Record<string, Row[]> = {}; if (ids.length) for (const f of await q.q("select id, name, mime, size, ref_id from file where kind='compliance' and ref_id=any($1::uuid[]) order by at, name", [ids])) (out[f.ref_id] ||= []).push({ id: f.id, name: f.name, mime: f.mime, size: f.size }); return out; };
fileReaders.compliance = async (q, me, f) => !!(await q.one(`select 1 from compliance r where r.id=$1 and ${scopeSql(me, KINDS.compliance)}`, [f.ref_id]));
/** Done needs proof: a file added here or a link to where it is kept. */
guard.compliance = async (c, r) => { if (r.stage === "done" && !r.evidence && !(await c.one("select 1 from file where kind='compliance' and ref_id=$1 limit 1", [r.id]))) throw bad("Add the evidence first: a file, or a link to where it is kept.", "evidence"); };
/** Done with a renewal period: the next one is added, once, for the same owner. */
onStage.compliance = async (c, r) => {
  if (r.stage !== "done" || !r.renew_months || !(await once(c, "compliance-renewal", r.id))) return;
  const active = r.owner_id && (await c.one("select 1 from person where id=$1 and status='active'", [r.owner_id])), due = addMonths(r.due_on, r.renew_months);
  const next = await asHq(c, () => create(c, "compliance", { item: r.item, school_id: r.school_id, requirement: r.requirement, due_on: due, renew_months: r.renew_months, prev_id: r.id, owner_id: active ? r.owner_id : undefined }));
  if (!active) await c.q("update compliance set owner_id=$2 where id=$1", [next.id, await headOf(c, "OPS")]);
  await audit(c, "renewal added", "compliance", r.id, r.item, { next: next.key, due });
};
export async function addEvidence(c: Ctx, id: string, b: Row) {
  const r = await read(c, c.me, "compliance", id); if (!canEdit(c.me, KINDS.compliance, r)) throw denied("You can see this but not change it.");
  const ids = b.files; if (!Array.isArray(ids) || !ids.length || ids.length > 5 || ids.some((x) => !isId(x))) throw bad("Add between one and five files.", "files");
  const got = await c.q("update file set kind='compliance', ref_id=$3 where id=any($1::uuid[]) and uploaded_by=$2 and kind is null returning id, name", [ids, c.me.id, id]); if (got.length !== new Set(ids).size) throw bad("One of the files is no longer there. Add it again.", "files");
  await c.q("update compliance set rev=rev+1, updated_at=hq_now() where id=$1", [id]); await audit(c, "added evidence", "compliance", id, r.item, { files: got.map((f) => f.name) }); c.touched.add("compliance");
  return { files: (await filesFor(c, [id]))[id] || [] };
}
/** The register as Operations works it: what is due soon or overdue, with its evidence, and the year's totals. */
export async function register(q: Q, me: Me) {
  const k = KINDS.compliance, d = today(), w = scopeSql(me, k);
  const rows = await q.q(`select r.* from compliance r where ${w} and (r.stage<>'done' or r.closed_at>$1::date-60) order by r.stage='done', r.due_on, r.created_at limit 200`, [d]);
  const t = (await q.one(`select count(*) filter (where r.stage<>'done' and r.due_on<$1)::int overdue, count(*) filter (where r.stage<>'done' and r.due_on between $1 and $2)::int soon, count(*) filter (where r.stage='done' and r.closed_at>$1::date-365)::int done, count(*) filter (where r.stage<>'done' and r.evidence is null and not exists(select 1 from file f where f.kind='compliance' and f.ref_id=r.id))::int bare from compliance r where ${w}`, [d, addDays(d, 30)]))!;
  const ppl = await names(q, [...new Set(rows.map((r) => r.owner_id).filter(Boolean))]), schools = Object.fromEntries((await q.q("select id, name from school where id=any($1::uuid[])", [[...new Set(rows.map((r) => r.school_id).filter(Boolean))]])).map((s) => [s.id, s.name])), files = await filesFor(q, rows.map((r) => r.id));
  return { rows: rows.map((r) => ({ ...r, owner: ppl[r.owner_id] || null, school: schools[r.school_id] || null, files: files[r.id] || [], can: canEdit(me, k, r) })), totals: t, today: d };
}
/** Daily: reminds the owner 30 days, 7 days and the day before; marks what has run past its date as overdue and tells the head of Operations. */
export async function complianceDue(c: Ctx) {
  const d = today(), ops = await headOf(c, "OPS");
  for (const r of await c.q("select * from compliance where stage<>'done' and due_on<=$1", [addDays(d, 30)])) {
    const left = daysBetween(d, r.due_on), href = `?r=compliance:${r.id}`;
    if (left < 0 && r.stage !== "overdue") { await c.q("update compliance set stage='overdue', rev=rev+1, updated_at=hq_now() where id=$1", [r.id]); await audit(c, "moved", "compliance", r.id, r.item, { from: KINDS.compliance.stages.find((s) => s.id === r.stage)!.label, to: "Overdue", by: "HQ" }); c.touched.add("compliance"); }
    const step = left < 0 ? "x" : left <= 1 ? 1 : left <= 7 ? 7 : 30, text = left < 0 ? `Compliance overdue since ${nice(r.due_on)}: ${r.item}` : `Compliance due ${left === 0 ? "today" : left === 1 ? "tomorrow" : `on ${nice(r.due_on)}`}: ${r.item}`;
    await notify(c, r.owner_id || ops, text, { href, level: left < 0 ? "warn" : "act", key: `cmp:${r.id}:${r.due_on}:${step}` });
    if (left < 0) await notify(c, ops, `Overdue: ${r.item}`, { detail: `Was due ${nice(r.due_on)}`, href, level: "warn", key: `cmph:${r.id}:${r.due_on}` });
  }
}

/* ───────── school visits: outcome and follow-up */
guard.opsvisit = async (c, r) => { if (r.stage === "done" && r.outcome === "Follow-up needed" && !r.follow_up_on) throw bad("Set the follow-up date: the outcome says a follow-up is needed.", "follow_up_on"); };
const PAST_DUE = "r.stage='done' and r.follow_up_on<$1 and r.followed_up_on is null";
/** Visits whose follow-up date has passed with nobody following up. The head of Operations sees all of them; others see their own. */
export async function followUps(q: Q, me: Me) {
  const rows = await q.q(`select r.*, s.name school, p.name owner from opsvisit r join school s on s.id=r.school_id left join person p on p.id=r.owner_id where ${PAST_DUE} and ${scopeSql(me, KINDS.opsvisit)} order by r.follow_up_on, r.created_at`, [today()]);
  return { rows: rows.map((r) => ({ ...r, late: daysBetween(r.follow_up_on, today()), can: canEdit(me, KINDS.opsvisit, r) })), head: opsLead(me) };
}
export async function followedUp(c: Ctx, id: string, b: Row) {
  const r = await read(c, c.me, "opsvisit", id); if (!canEdit(c.me, KINDS.opsvisit, r)) throw denied("You can see this but not change it."); if (r.stage !== "done" || !r.follow_up_on) throw bad("This visit has no follow-up to record."); if (r.followed_up_on) return r;
  const note = String(b.note || "").trim(); if (note.length > 4000) throw bad("Keep the note under 4,000 characters.", "note");
  const x = (await c.one("update opsvisit set followed_up_on=$2, rev=rev+1, updated_at=hq_now() where id=$1 and followed_up_on is null returning *", [id, today()]))!; if (note) await c.q("insert into note(kind,record_id,author_id,body) values('opsvisit',$1,$2,$3)", [id, c.me.id, note]);
  await audit(c, "followed up", "opsvisit", id, r.purpose, note ? { note: note.slice(0, 200) } : null); c.touched.add("opsvisit"); return x;
}
async function followUpsDue(c: Ctx) { const ops = await headOf(c, "OPS"); for (const r of await c.q(`select r.*, s.name school from opsvisit r join school s on s.id=r.school_id where ${PAST_DUE}`, [today()])) { const o = { detail: `${r.school}: was due ${nice(r.follow_up_on)}`, href: `?r=opsvisit:${r.id}`, key: `ovfu:${r.id}:${r.follow_up_on}` }; await notify(c, r.owner_id, `Follow-up past due: ${r.purpose}`, { ...o, level: "act" }); await notify(c, ops, `Follow-up past due: ${r.purpose}`, { ...o, level: "warn" }); } }

/** The daily part, called from jobs.ts. */
export async function opsJobs(c: Ctx) { await escalateIssues(c); await complianceDue(c); await followUpsDue(c); await overdueJobs(c); }

/** Routes, added to the API in one line. */
type Get = (path: string, f: (me: Me, c: any) => Promise<any>) => any; type Post = (path: string, f: (x: Ctx, b: Row, c: any) => Promise<any>) => any;
export function opsRoutes(db: Q, get: Get, post: Post) {
  const id = (c: any) => { const v = String(c.req.param("id")); if (!isId(v)) throw missing(); return v.toLowerCase(); }, inOps = (me: Me) => { if (!me.ceo && !me.depts.includes("OPS")) throw denied("This is for Operations."); };
  get("/ops/escalation", async (me) => { inOps(me); return { days: await escalation(db), defaults: ESCALATION, can: opsLead(me) }; });
  post("/ops/escalation", (x, b) => setEscalation(x, b.days));
  get("/ops/compliance", async (me) => { inOps(me); return register(db, me); });
  post("/ops/compliance/:id/evidence", (x, b, c) => addEvidence(x, id(c), b));
  get("/ops/followups", async (me) => { inOps(me); return followUps(db, me); });
  post("/ops/followups/:id", (x, b, c) => followedUp(x, id(c), b));
}
