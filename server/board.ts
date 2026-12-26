import { COUNTED } from "./kinds.ts";
// What each department's overview draws, and nothing else: every department answers a different question, so each has its own figures.
// Reads only, and only rows the person may already open (scopeSql). insight.ts has checked that they run the department.
import type { Me } from "./ctx.ts"; import type { Q, Row } from "./db.ts"; import { AREA, KINDS } from "./kinds.ts"; import { scopeSql } from "./scope.ts"; import { addDays, addMonths, monthStart, today } from "./util.ts";
const IST = (c: string) => `(${c} at time zone 'Asia/Kolkata')::date`, YM = (c: string) => `to_char(${c},'YYYY-MM')`;
const twelve = () => Array.from({ length: 12 }, (_, i) => addMonths(monthStart(), i - 11));
/** Five whole weeks, Monday to Sunday: `before` weeks behind this one, the rest ahead. */
const weeks = (before: number) => { const t = today(), mon = addDays(t, -((new Date(t).getUTCDay() + 6) % 7)); return { from: addDays(mon, -7 * before), to: addDays(mon, 7 * (5 - before) - 1) }; };
/** One row for each of the last twelve months, with zeros where nothing happened. */
const fill = (rows: Row[], zero: Row) => twelve().map((m) => ({ m: m.slice(0, 7), ...zero, ...rows.find((r) => r.m === m.slice(0, 7)) }));
const cap = <T>(rows: T[], n: number) => rows.slice(0, n);

export async function board(q: Q, me: Me, code: string): Promise<Row | null> {
  const may = (kind: string) => scopeSql(me, KINDS[kind]), since = twelve()[0], t = today(), all = (sql: string, p: any[] = []) => q.q(sql, p);
  const grid = async (kind: string, before: number, where = "true") => { const w = weeks(before); return { ...w, today: t, days: await all(`select r.on_date::text d, count(*)::int n, (count(*) filter (where r.stage in ('done','published')))::int done from ${kind} r where r.on_date between $1 and $2 and ${where} and ${may(kind)} group by 1 order by 1`, [w.from, w.to]) }; };
  if (code === "SALES") return {
    stages: await all(`select r.stage id, count(*)::int n, coalesce(sum(r.value),0)::bigint v from deal r where (r.closed_at is null or (r.stage='won' and ${IST("r.closed_at")}>=$1)) and r.stage<>'lost' and ${may("deal")} group by 1`, [since]),
    months: fill(await all(`select ${YM(IST("r.closed_at"))} m, coalesce(sum(r.value) filter (where r.stage='won'),0)::bigint won, (count(*) filter (where r.stage='won'))::int n, (count(*) filter (where r.stage='lost'))::int lost from deal r where r.stage in ('won','lost') and ${IST("r.closed_at")}>=$1 and ${may("deal")} group by 1`, [since]), { won: 0, n: 0, lost: 0 }),
    products: await all(`select coalesce(p.name,'No product') label, sum(r.value)::bigint v, count(*)::int n from deal r left join product p on p.id=r.product_id where r.stage='won' and ${IST("r.closed_at")}>=$1 and ${may("deal")} group by 1 having sum(r.value)>0 order by 2 desc limit 5`, [since]),
    lost: await all(`select coalesce(r.lost_reason,'No reason given') label, count(*)::int v from deal r where r.stage='lost' and ${IST("r.closed_at")}>=$1 and ${may("deal")} group by 1 order by 2 desc limit 5`, [since]),
    closing: await all(`select r.id, r.title, r.stage, r.value, r.expected_on, s.name school, p.name owner from deal r left join school s on s.id=r.school_id left join person p on p.id=r.owner_id where r.stage not in ('won','lost') and r.expected_on is not null and ${may("deal")} order by r.expected_on, r.value desc nulls last limit 8`),
    visits: await grid("visit", 4, `r.stage<>'cancelled' and (r.stage<>'done' or ${COUNTED("r")})`) };
  if (code === "MKT") return {
    platforms: await all(`select ${YM(IST("r.created_at"))} m, r.platform p, count(*)::int n from lead r where ${IST("r.created_at")}>=$1 and ${may("lead")} group by 1,2 order by 1,2`, [since]), months: twelve().map((m) => m.slice(0, 7)),
    stages: await all(`select r.stage id, count(*)::int n from lead r where ${IST("r.created_at")}>=$1 and ${may("lead")} group by 1`, [since]),
    campaigns: cap(await all(`select r.id, r.name label, r.stage, r.budget, r.goal_leads goal, coalesce((select sum(a.spend) from adstat a where a.campaign_id=r.id),0)::bigint spend, (select count(*) from lead l where l.campaign_id=r.id)::int leads, (select count(*) from lead l where l.campaign_id=r.id and l.stage='won')::int won from campaign r where ${may("campaign")} order by r.created_at desc`), 40).filter((r) => Number(r.spend) > 0 || r.leads > 0).slice(0, 12),
    posts: await grid("post", 2, "r.stage<>'dropped'"),
    web: fill(await all(`select r.month m, sum(r.visits)::int visits, coalesce(sum(r.enquiries),0)::int asked from webstat r where r.month>=$1 and ${may("webstat")} group by 1`, [since.slice(0, 7)]), { visits: null, asked: null }) };
  if (code === "OPS") { const areas = Object.entries(AREA).filter(([, d]) => d === "OPS").map(([a]) => a); return {
    issues: await all(`select r.area a, r.severity b, count(*)::int n from issue r where r.stage<>'resolved' and ${may("issue")} group by 1,2`), areas: [...new Set([...areas, ...Object.keys(AREA)])],
    months: fill(await all(`select m, sum(i)::int came, sum(o)::int went from (select ${YM(IST("r.created_at"))} m, 1 i, 0 o from issue r where ${IST("r.created_at")}>=$1 and ${may("issue")} union all select ${YM(IST("r.closed_at"))}, 0, 1 from issue r where r.stage='resolved' and ${IST("r.closed_at")}>=$1 and ${may("issue")}) x group by 1`, [since]), { came: 0, went: 0 }),
    scores: await all(`select r.score s, count(*)::int n from feedback r where ${IST("r.created_at")}>=$1 and ${may("feedback")} group by 1 order by 1`, [since]),
    topics: await all(`select coalesce(r.topic,'Overall') label, round(avg(r.score),1)::float v, count(*)::int n from feedback r where ${IST("r.created_at")}>=$1 and ${may("feedback")} group by 1 order by 2`, [since]),
    promises: await all(`select case when r.stage='open' and r.due_on<$1 then 'late' else r.stage end id, count(*)::int n from commitment r where ${may("commitment")} group by 1`, [t]) }; }
  if (code === "LOGI") return {
    items: await all(`select i.*, i.on_hand-i.held free from (select r.id, r.name, r.type, r.reorder_at, coalesce((select sum(qty) from move where item_id=r.id),0)::int on_hand, coalesce((select sum(qty) from need where item_id=r.id and stage in ('allocated','packed')),0)::int held from item r where r.stage='active' and ${may("item")}) i order by case when coalesce(i.reorder_at,0)>0 then (i.on_hand-i.held)::float/i.reorder_at else 99 end, i.name`),
    stages: await all(`select r.stage id, count(*)::int n, sum(r.qty)::int qty, (count(*) filter (where r.needed_on<$1))::int late from need r where r.stage not in ('delivered','cancelled') and ${may("need")} group by 1`, [t]),
    months: fill(await all(`select ${YM("r.delivered_on")} m, (count(*) filter (where r.needed_on is null or r.delivered_on<=r.needed_on))::int good, (count(*) filter (where r.delivered_on>r.needed_on))::int late, sum(coalesce(r.good_qty,r.qty))::int qty from need r where r.stage='delivered' and r.delivered_on>=$1 and ${may("need")} group by 1`, [since]), { good: 0, late: 0, qty: 0 }),
    carriers: await all(`select r.carrier label, round(avg(r.delivered_on-r.sent_on),1)::float v, count(*)::int n from need r where r.stage='delivered' and r.carrier is not null and r.sent_on is not null and r.delivered_on>=$1 and ${may("need")} group by 1 order by 2 limit 6`, [since]) };
  if (code === "LND") return {
    content: await all(`select coalesce(r.type,'Other') a, r.stage b, count(*)::int n from content r where r.stage<>'dropped' and ${may("content")} group by 1,2`),
    months: fill(await all(`select ${YM("r.on_date")} m, coalesce(sum(r.planned),0)::int planned, coalesce(sum(r.attended),0)::int came, count(*)::int n from session r where r.stage='done' and r.on_date>=$1 and r.attended is not null and ${may("session")} group by 1`, [since]), { planned: 0, came: 0, n: 0 }),
    calendar: await grid("session", 2, "r.stage<>'cancelled'"),
    types: await all(`select coalesce(r.type,'Other') label, count(*)::int v, coalesce(sum(r.attended),0)::int people from session r where r.stage='done' and r.on_date>=$1 and ${may("session")} group by 1 order by 2 desc`, [since]),
    next: await all(`select r.id, r.title, r.type, r.on_date, r.planned, s.name school from session r left join school s on s.id=r.school_id where r.stage in ('to_schedule','scheduled') and (r.on_date>=$1 or r.on_date is null) and ${may("session")} order by r.on_date nulls last limit 5`, [t]) };
  if (code === "TECH") return {
    systems: await all(`select r.id, r.name, r.provider, r.stage, r.uptime_pct::float up, r.last_backup_on from system r where ${may("system")} order by array_position(array['down','slow','healthy'],r.stage), r.uptime_pct nulls last, r.name limit 8`),
    severity: await all(`select r.severity id, count(*)::int n from issue r where r.stage<>'resolved' and r.area='Technology' and ${may("issue")} group by 1`),
    months: fill(await all(`select m, sum(i)::int came, sum(o)::int went, sum(d)::int down from (select ${YM(IST("r.created_at"))} m, 1 i, 0 o, 0 d from issue r where r.area='Technology' and ${IST("r.created_at")}>=$1 and ${may("issue")} union all select ${YM(IST("r.closed_at"))}, 0, 1, 0 from issue r where r.area='Technology' and r.stage='resolved' and ${IST("r.closed_at")}>=$1 and ${may("issue")} union all select ${YM("r.started_on")}, 0, 0, coalesce(r.minutes_down,0) from incident r where r.started_on>=$1 and ${may("incident")}) x group by 1`, [since]), { came: 0, went: 0, down: 0 }),
    sprint: await q.one(`select r.id, r.name, r.goal, r.starts_on, r.ends_on, (select count(*) from issue i where i.sprint_id=r.id)::int n, (select count(*) from issue i where i.sprint_id=r.id and i.stage='resolved')::int done from sprint r where r.stage='running' and ${may("sprint")} order by r.ends_on limit 1`),
    roadmap: await all(`select coalesce(r.impact,'Medium') a, r.stage b, count(*)::int n from feature r where r.stage<>'parked' and ${may("feature")} group by 1,2`) };
  return null;
}
