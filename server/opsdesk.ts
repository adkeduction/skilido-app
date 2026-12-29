// The Operations command centre: how every school and department stands, the work Operations hands to departments,
// and the check that it was really finished. Nothing new is stored: work is an issue or a task, proof is a file on it,
// and "verified" is a line in the history dated after it was last finished.
import { audit, headOf, notify, type Ctx, type Me } from "./ctx.ts";
import type { Q, Row } from "./db.ts";
import { DEPT_CODES, healthFor } from "./delivery.ts";
import { attach, fileReaders, filesOf } from "./files.ts";
import { AREA, KINDS, doneStages } from "./kinds.ts";
import { create, move, read } from "./records.ts";
import { canEdit, scopeSql } from "./scope.ts";
import { addDays, bad, denied, isDate, isId, missing, today } from "./util.ts";

export const inOps = (me: Me) => me.ceo || me.depts.includes("OPS");
const gate = (me: Me) => { if (!inOps(me)) throw denied("This is for Operations."); };
const areaDept = `case r.area ${Object.entries(AREA).map(([a, d]) => `when '${a}' then '${d}'`).join(" ")} else 'OPS' end`;
/** The area that sends an issue to a department. */
export const AREA_OF: Record<string, string> = Object.fromEntries(Object.entries(AREA).map(([a, d]) => [d, a]));
const gap = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);
const ist = (t: unknown) => new Date(new Date(t as string).getTime() + 330 * 60_000).toISOString().slice(0, 10);
/** How long finished work waits to be checked before it is left as it is. */
const CHECK_FOR = 30;

const workSql = (me: Me) => `
  select 'issue' kind, r.id, r.key, r.title, r.stage, r.school_id, r.owner_id, r.due_on, r.severity priority, r.detail, r.resolution, r.closed_at, r.created_at, r.created_by, ${areaDept} dept
    from issue r where ${scopeSql(me, KINDS.issue)}
  union all
  select 'task' kind, r.id, r.key, r.title, r.stage, r.school_id, r.owner_id, r.due_on, r.priority, r.detail, null resolution, r.closed_at, r.created_at, r.created_by, coalesce((select a.detail->>'dept' from audit a where a.record_id=r.id and a.action='assigned' order by a.id desc limit 1), (select depts[1] from person where id=r.owner_id), 'OPS') dept
    from task r where r.school_id is not null and r.created_by is not null and ${scopeSql(me, KINDS.task)}`;
const isVerified = "exists(select 1 from audit a where a.record_id=w.id and a.action='verified' and a.at>=w.closed_at)";

/** Tasks HQ writes by itself for a weak health score are reminders to their owner, not work handed to a department, so they are left out. */
/** Every piece of work handed to a department: open ones, ones waiting to be checked, and what was closed lately. */
export async function deptWork(q: Q, me: Me, o: Row = {}) {
  gate(me);
  const d = today(), p: unknown[] = [addDays(d, -CHECK_FOR)], w = ["(w.closed_at is null or w.closed_at>$1::date)"];
  if (o.dept) { if (!DEPT_CODES.includes(o.dept)) throw missing(); w.push(`w.dept=$${p.push(o.dept)}`); }
  if (o.school) { if (!isId(o.school)) throw missing(); w.push(`w.school_id=$${p.push(o.school)}::uuid`); }
  const rows = await q.q(`select w.*, s.name school, o.name owner, ${isVerified} verified from (${workSql(me)}) w left join school s on s.id=w.school_id left join person o on o.id=w.owner_id where ${w.join(" and ")} order by w.closed_at is not null, w.due_on nulls last, w.created_at desc limit 2000`, p);
  const ids = rows.map((r) => r.id), files = { ...(await filesOf(q, "issue", ids)), ...(await filesOf(q, "task", ids)) };
  return {
    today: d,
    rows: rows.map((r): Row => {
      const state = !r.closed_at ? (r.due_on && r.due_on < d ? "late" : r.stage === "waiting" ? "waiting" : r.stage === "open" || r.stage === "to_do" ? "new" : "working") : r.verified ? "closed" : "check";
      return { ...r, state, late: state === "late" ? gap(d, r.due_on) : 0, files: files[r.id] || [] };
    }),
  };
}

/** Operations hands a piece of school work to a department, with the date it is needed by. */
export async function raise(c: Ctx, b: Row) {
  gate(c.me);
  if (!isId(b.school_id)) throw bad("Choose a school.", "school_id");
  if (!DEPT_CODES.includes(b.dept)) throw bad("Choose a department.", "dept");
  if (!isDate(b.due_on) || b.due_on < today()) throw bad("Choose a date from today on.", "due_on");
  // Issues have an area for five departments. The others get a task for their head, with the department written in its history.
  if (!AREA_OF[b.dept]) {
    const head = await headOf(c, b.dept), t = await create(c, "task", { title: b.title, school_id: b.school_id, due_on: b.due_on, detail: b.detail, priority: b.severity === "Critical" ? "Urgent" : b.severity || "Normal" });
    await c.q("update task set owner_id=$2 where id=$1", [t.id, head]);
    await audit(c, "assigned", "task", t.id, t.title, { dept: b.dept });
    if (head !== c.me.id) await notify(c, head, `Task for you: ${t.title}`, { detail: `From ${c.me.name}`, href: `?r=task:${t.id}`, level: "act" });
    return { id: t.id, key: t.key, kind: "task" };
  }
  const r = await create(c, "issue", { title: b.title, school_id: b.school_id, area: AREA_OF[b.dept], severity: b.severity || "Normal", due_on: b.due_on, detail: b.detail });
  return { id: r.id, key: r.key, kind: "issue" };
}

const kindOf = (v: unknown) => { if (v !== "issue" && v !== "task") throw missing(); return v; };
/** Who may accept finished work or send it back: the head of Operations, the CEO, or the person who asked for it (outside Operations, not when they did the work themselves). */
export const mayCheck = (me: Me, r: Row) => me.ceo || me.heads.includes("OPS") || (r.created_by === me.id && (inOps(me) || r.owner_id !== me.id));
async function finished(c: Ctx, kind: string, id: string) {
  const k = KINDS[kind], r = isId(id) ? await read(c, c.me, kind, id) : null; if (!r) throw missing();
  if (!mayCheck(c.me, r)) throw denied("The head of Operations or whoever asked for this checks it.");
  if (!doneStages(k).includes(r.stage)) throw bad("This isn't finished yet.");
  return r;
}
export async function verify(c: Ctx, kind: string, id: string) {
  const r = await finished(c, kindOf(kind), id);
  await audit(c, "verified", kind, id, r.title); c.touched.add(kind);
}
export async function reopen(c: Ctx, kind: string, id: string, b: Row) {
  const r = await finished(c, kindOf(kind), id), why = String(b.reason || "").trim();
  if (!why) throw bad("Say what still needs doing.", "reason");
  if (why.length > 1000) throw bad("Keep it under 1,000 characters.", "reason");
  // whoever may check the work may send it back, even when it belongs to another department
  const was = c.sys; c.sys = true; try { await move(c, kind, id, KINDS[kind].stages[0].id); } finally { c.sys = was; }
  await c.q("insert into note(kind,record_id,author_id,body) values($1,$2,$3,$4)", [kind, id, c.me.id, `Reopened: ${why}`]);
  if (r.owner_id && r.owner_id !== c.me.id) await notify(c, r.owner_id, `Reopened: ${r.title}`, { detail: why, href: `?r=${kind}:${id}`, level: "warn" });
}

/** Proof that the work was done: a photo or document added by whoever can work on it. */
export async function addProof(c: Ctx, kind: string, id: string, b: Row) {
  const k = KINDS[kindOf(kind)], r = isId(id) ? await read(c, c.me, kind, id) : null; if (!r) throw missing();
  if (!canEdit(c.me, k, r)) throw denied("You can see this but not change it.");
  const got = await attach(c, b.files, kind as "issue" | "task", id); if (!got.length) throw bad("Choose a file.", "files");
  await c.q(`update ${k.table} set rev=rev+1, updated_at=hq_now() where id=$1`, [id]);
  await audit(c, "added proof", kind, id, r.title, { files: got.map((f) => f.name) }); c.touched.add(kind);
}
/** The proof and check state of one piece of work, for its side panel. */
export async function proofOf(q: Q, me: Me, kind: string, id: string) {
  const k = KINDS[kindOf(kind)], r = isId(id) ? await read(q, me, kind, id) : null; if (!r) throw missing();
  const done = doneStages(k).includes(r.stage), seen = done && r.closed_at ? await q.one("select p.name, a.at from audit a left join person p on p.id=a.actor_id where a.record_id=$1 and a.action='verified' and a.at>=$2 order by a.id desc limit 1", [id, r.closed_at]) : null;
  return { files: (await filesOf(q, kind, [id]))[id] || [], done, verified: seen || null, canAdd: canEdit(me, k, r), canCheck: done && !seen && mayCheck(me, r) };
}
for (const kind of ["issue", "task"] as const) fileReaders[kind] = async (q, me, f) => !!(await q.one(`select 1 from ${kind} r where r.id=$1 and ${scopeSql(me, KINDS[kind])}`, [f.ref_id]));

/** The whole picture on one screen: schools, service delivery, open work, relationship health and each department. */
export async function command(q: Q, me: Me) {
  gate(me);
  const d = today(), month = d.slice(0, 7);
  const schools = await q.q("select s.id, s.name, s.city, s.stage, s.renewal_on from school s where s.stage in ('onboarding','live','at_risk')");
  const health = await healthFor(q, schools.map((s) => s.id)), tones = { green: 0, yellow: 0, red: 0, grey: 0 } as Record<string, number>;
  for (const s of schools) tones[health[s.id].tone]++;
  const work = (await deptWork(q, me)).rows, open = work.filter((r) => !r.closed_at);
  const delivery = await q.q(`select dept,
      count(*) filter (where planned_on<$1 and stage<>'skipped')::int due,
      count(*) filter (where planned_on<$1 and stage='done' and done_on<=planned_on+7)::int ontime,
      count(*) filter (where planned_on<$1 and stage in ('planned','doing'))::int late,
      count(*) filter (where to_char(planned_on,'YYYY-MM')=$2 and stage<>'skipped')::int as month,
      count(*) filter (where to_char(planned_on,'YYYY-MM')=$2 and stage='done')::int month_done
    from delivery group by dept`, [d, month]);
  const onboarding = await q.one("select count(distinct l.id)::int running, count(*) filter (where x.done_at is null and x.due_on<$1)::int late, count(*) filter (where x.done_at is not null)::int done, count(*)::int steps from launch l join launch_step x on x.launch_id=l.id where l.stage='running'", [d]);
  const names = Object.fromEntries((await q.q("select d.code, d.name, p.name head from department d left join person p on p.id=d.head_id")).map((r) => [r.code, r]));
  const depts = DEPT_CODES.map((code) => {
    const x: Row = delivery.find((r) => r.dept === code) || { due: 0, ontime: 0, late: 0, month: 0, month_done: 0 }, mine = work.filter((r) => r.dept === code);
    return { code, name: names[code]?.name || code, head: names[code]?.head || null, due: x.due, onTime: x.due ? Math.round((100 * x.ontime) / x.due) : null, late: x.late, month: x.month, monthDone: x.month_done,
      open: mine.filter((r) => !r.closed_at).length, overdue: mine.filter((r) => r.state === "late").length, check: mine.filter((r) => r.state === "check").length };
  }).filter((x) => x.due || x.month || x.open || x.check);
  const rank: Record<string, number> = { red: 0, yellow: 1 };
  return {
    today: d,
    schools: { live: schools.filter((s) => s.stage !== "onboarding").length, onboarding: schools.filter((s) => s.stage === "onboarding").length, renewing: schools.filter((s) => s.renewal_on && s.renewal_on >= d && gap(s.renewal_on, d) <= 90).length },
    onboarding,
    health: tones,
    service: delivery.reduce((a, x) => ({ month: a.month + x.month, done: a.done + x.month_done, late: a.late + x.late }), { month: 0, done: 0, late: 0 }),
    work: { open: open.length, late: open.filter((r) => r.state === "late").length, critical: open.filter((r) => r.priority === "Critical" || r.priority === "Urgent").length, check: work.filter((r) => r.state === "check").length },
    watch: schools.filter((s) => health[s.id].tone in rank).sort((a, b) => rank[health[a.id].tone] - rank[health[b.id].tone] || (health[a.id].score ?? 0) - (health[b.id].score ?? 0)).slice(0, 8)
      .map((s) => ({ id: s.id, name: s.name, city: s.city, tone: health[s.id].tone, why: health[s.id].why.slice(0, 2) })),
    depts,
  };
}

/** One school, department by department: what each has finished, still owes and is late on. */
export async function schoolDepts(q: Q, me: Me, id: string) {
  gate(me);
  if (!isId(id) || !(await q.one(`select 1 from school r where r.id=$1 and ${scopeSql(me, KINDS.school)}`, [id]))) throw missing();
  const d = today(), rows = await q.q(`select dept, count(*)::int total, count(*) filter (where stage='done')::int done, count(*) filter (where stage in ('planned','doing') and planned_on<$2)::int late, min(planned_on) filter (where stage in ('planned','doing'))::text next
      from (select dept, stage, planned_on from delivery where school_id=$1 and stage<>'skipped'
        union all select x.dept, case when x.done_at is null then 'planned' else 'done' end, x.due_on from launch_step x join launch l on l.id=x.launch_id where l.school_id=$1 and l.stage<>'cancelled') t group by dept`, [id, d]);
  const work = (await deptWork(q, me, { school: id })).rows, heads = Object.fromEntries((await q.q("select d.code, d.name, p.name head from department d left join person p on p.id=d.head_id")).map((r) => [r.code, r]));
  const depts = DEPT_CODES.map((code) => {
    const x: Row = rows.find((r) => r.dept === code) || { total: 0, done: 0, late: 0, next: null }, mine = work.filter((r) => r.dept === code && r.state !== "closed");
    return { code, name: heads[code]?.name || code, head: heads[code]?.head || null, total: x.total, done: x.done, late: x.late + mine.filter((r) => r.state === "late").length, next: x.next, open: mine.filter((r) => r.state !== "check").length, check: mine.filter((r) => r.state === "check").length };
  }).filter((x) => x.total || x.open || x.check);
  return { depts, work };
}

/** Daily: work and promises past their date are chased; two days on, the department head and Operations hear too. */
export async function overdueJobs(c: Ctx) {
  const d = today(), ops = await headOf(c, "OPS"), week = (due: string) => Math.floor(gap(d, due) / 7);
  for (const r of await c.q(`select r.id, r.title, r.owner_id, r.due_on, ${areaDept} dept from issue r where r.stage<>'resolved' and r.due_on<$1`, [d])) {
    const n = gap(d, r.due_on), o = { detail: `Was due ${n} ${n === 1 ? "day" : "days"} ago`, href: `?r=issue:${r.id}`, level: "warn" as const };
    if (r.owner_id) await notify(c, r.owner_id, `Past its date: ${r.title}`, { ...o, key: `idue:${r.id}:${r.due_on}:${week(r.due_on)}` });
    if (n >= 2) for (const who of new Set([await headOf(c, r.dept), ops])) if (who !== r.owner_id) await notify(c, who, `Past its date: ${r.title}`, { ...o, key: `idueh:${r.id}:${r.due_on}:${week(r.due_on)}:${who}` });
  }
  for (const r of await c.q("select r.id, r.promise, r.owner_id, r.due_on, s.name school from commitment r join school s on s.id=r.school_id where r.stage='open' and r.due_on<$1", [d]))
    for (const who of new Set([r.owner_id || ops, ...(gap(d, r.due_on) >= 2 ? [ops] : [])])) await notify(c, who, `Promise past its date: ${r.promise}`, { detail: r.school, href: `?r=commitment:${r.id}`, level: "warn", key: `cmdue:${r.id}:${r.due_on}:${week(r.due_on)}:${who}` });
}

/** Routes, added to the API in one line. */
type Get = (path: string, f: (me: Me, c: any) => Promise<any>) => any; type Post = (path: string, f: (x: Ctx, b: Row, c: any) => Promise<any>) => any;
export function opsDeskRoutes(db: Q, get: Get, post: Post) {
  const p = (c: any, k: string) => String(c.req.param(k)).toLowerCase();
  get("/ops/command", (me) => command(db, me));
  get("/ops/tasks", (me, c) => deptWork(db, me, c.req.query()));
  post("/ops/tasks", (x, b) => raise(x, b));
  post("/ops/tasks/:kind/:id/verify", (x, _, c) => verify(x, p(c, "kind"), p(c, "id")));
  post("/ops/tasks/:kind/:id/reopen", (x, b, c) => reopen(x, p(c, "kind"), p(c, "id"), b));
  get("/proof/:kind/:id", (me, c) => proofOf(db, me, p(c, "kind"), p(c, "id")));
  post("/proof/:kind/:id", (x, b, c) => addProof(x, p(c, "kind"), p(c, "id"), b));
  get("/ops/school/:id", (me, c) => schoolDepts(db, me, p(c, "id")));
}
