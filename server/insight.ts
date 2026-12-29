import { COUNTED } from "./kinds.ts";
// Trends, causes and what needs attention. Everything here only reads, uses records HQ already keeps,
// and shows a person nothing they could not already open: department figures go to its head and the CEO, money to Finance and the CEO.
import type { Me } from "./ctx.ts";
import type { Q, Row } from "./db.ts";
import { AREA, KINDS, doneStages, stageOf, type Kind } from "./kinds.ts";
import { scopeSql, seesHr, seesMoney } from "./scope.ts";
import { kpisFor, leads, METRICS } from "./people.ts";
import { budgetView, forecast, owed, profitLoss } from "./finance.ts";
import { deptHealth } from "./command.ts"; import { filesOf } from "./files.ts";
import { workSql } from "./work.ts"; import { board } from "./board.ts";
import { addDays, addMonths, days, denied, fyStart, inr, isId, missing, monthEnd, monthName, monthStart, nice, today } from "./util.ts";

const IST = (c: string) => `(${c} at time zone 'Asia/Kolkata')::date`;
const several = (n: number, one: string, many = one + "s") => `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;
const list = (a: string[]) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`);
/** Short rupees for a sentence: 12,40,000 reads better as ₹12.4 L. */
const short = (p: number) => { const r = Math.abs(p) / 100, f = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 1 }); return (p < 0 ? "−" : "") + (r >= 1e7 ? `₹${f(r / 1e7)} Cr` : r >= 1e5 ? `₹${f(r / 1e5)} L` : inr(Math.abs(p))); };
const back = (n: number) => Array.from({ length: n }, (_, i) => addMonths(monthStart(), i - n + 1));
/** This month so far is compared with the same days of last month, never with the whole of it. */
export const sameDays = () => { const m = monthStart(), prev = addMonths(m, -1); return { from: prev, to: addDays(prev, Math.min(days(m, today()), days(prev, m) - 1)) }; };

type Ask = { id: string; person: string; all: boolean };
/** Measures for each of the last n months, plus the same days of last month, in one question to the database. */
async function monthly(q: Q, asks: Ask[], n = 6) {
  if (!asks.length) return [];
  const m = monthStart(), was = sameDays(), spans = [...back(n).map((x) => [x, x === m ? today() : monthEnd(x)]), [was.from, was.to]], people = [...new Set(asks.map((a) => a.person))], P: any[] = [...spans.flat(), ...people];
  const parts = asks.flatMap((a, i) => { const sql = METRICS.find((x) => x.id === a.id)!.sql(a.all), who = spans.length * 2 + people.indexOf(a.person) + 1; return spans.map((_, j) => `select ${i} i, ${j} j, (${sql.replace(/\$([123])/g, (_x, k) => `$${k === "3" ? who : j * 2 + +k}`)}) v`); });
  const got = await q.q(parts.join(" union all "), P), at = (i: number, j: number) => { const v = got.find((g) => g.i === i && g.j === j)?.v; return v == null ? null : Number(v); };
  return asks.map((_, i) => ({ series: back(n).map((x, j) => ({ m: x.slice(0, 7), v: at(i, j) })), now: at(i, n - 1), was: at(i, n) }));
}
/* ───────── the work a department does */
const FLOW = Object.values(KINDS).filter((k) => (k.due && !["filing", "subscription", "quote", "paper", "service", "system"].includes(k.id)) || k.id === "creative");
const OWNER_DEPT = "(select coalesce((select code from department where head_id=r.owner_id order by pos limit 1), depts[1]) from person where id=r.owner_id)";
const areas = (code: string) => Object.entries(AREA).filter(([, d]) => d === code).map(([a]) => `'${a}'`);
/** Which rows of each kind count as this department's work. The same rule as the open-work list, so the figures agree. */
function worksOn(me: Me, code: string): { k: Kind; where: string }[] {
  return FLOW.map((k) => ({ k, where: k.id === "issue" ? (areas(code).length ? `r.area in (${areas(code).join(",")})` : "") : k.id === "task" ? `${OWNER_DEPT}='${code}'` : k.dept === code ? "true" : "" })).filter((x) => x.where).map((x) => ({ k: x.k, where: `${x.where} and ${scopeSql(me, x.k)}` }));
}
const done = (k: Kind) => `'{${doneStages(k).join(",")}}'`, isDept = (code: string) => Object.hasOwn(CODES, code), CODES: Row = { SALES: 1, MKT: 1, OPS: 1, LOGI: 1, LND: 1, TECH: 1, FIN: 1, HR: 1 };
const runs = (me: Me, code: string) => me.ceo || me.heads.includes(code);

/** Stages where open work has stopped moving: how many, and how long since each last moved. */
async function waits(q: Q, me: Me, codes: string[]) {
  const parts = codes.flatMap((code) => worksOn(me, code).filter((x) => !["post", "session", "visit", "opsvisit", "sprint", "release", "campaign"].includes(x.k.id)).map(({ k, where }) => `select '${code}' dept, '${k.id}' kind, r.stage, $1::date-${IST("coalesce((select max(a.at) from audit a where a.record_id=r.id and a.action in ('moved','finished step')),r.created_at)")} d from ${k.table} r where not(r.stage=any(${done(k)})) and ${where}`)); if (!parts.length) return [];
  return (await q.q(`select dept, kind, stage, count(*)::int n, round(avg(d))::int avg, max(d)::int max from (${parts.join(" union all ")}) w group by 1,2,3 order by avg desc`, [today()])).map((r) => ({ ...r, label: KINDS[r.kind].label, one: KINDS[r.kind].one, where: stageOf(KINDS[r.kind], r.stage).label, href: `/w/${r.dept}/${r.kind}?view=list&show=${r.stage}` })) as Row[];
}
const ownScore = (goals: Row[]) => { const k = goals.filter((x) => x.pct != null); return k.length ? Math.round(k.reduce((s, x) => s + Math.min(100, x.pct), 0) / k.length) : null; };
/** A department's page: its figures against last month, what comes in and goes out, where work waits, who carries it. */
export async function department(q: Q, me: Me, code: string) {
  // Learning & Development members get the same page as their head, filled with their own work and their own figures.
  const own = code === "LND" && !runs(me, code) && me.depts.includes(code);
  if (!isDept(code) || (!runs(me, code) && !own)) throw denied("A department's overview is for its head and the CEO.");
  const d = today(), kinds = worksOn(me, code), mine = METRICS.filter((m) => m.dept === code), h = (await deptHealth(q, me)).find((x) => x.code === code)!;
  const [figures, goals, people, wait] = [await monthly(q, mine.map((m) => ({ id: m.id, person: me.id, all: !own }))), own ? (await kpisFor(q, [me.id]))[me.id] : h.head_id ? (await kpisFor(q, [h.head_id]))[h.head_id] : [], await q.q("select id, name, title from person where status='active' and $1=any(depts) and id<>coalesce((select head_id from department where code='LEAD'),'00000000-0000-0000-0000-000000000000') order by name", [code]), await waits(q, me, [code])];
  const months = back(6), flow = kinds.length ? await q.q(`select m, sum(i)::int came, sum(o)::int went from (${kinds.map(({ k, where }) => `select to_char(${IST("r.created_at")},'YYYY-MM') m, 1 i, 0 o from ${k.table} r where ${IST("r.created_at")}>=$1 and ${where} union all select to_char(${IST("r.closed_at")},'YYYY-MM'), 0, 1 from ${k.table} r where r.closed_at is not null and ${IST("r.closed_at")}>=$1 and ${where}`).join(" union all ")}) x group by 1`, [months[0]]) : [];
  const load = await q.q(`select owner_id, count(*)::int open, (count(*) filter (where due<$1))::int late from (${workSql(me)}) w where dept=$2 group by 1`, [d, code]), out = await finished(q, me, people.map((p) => p.id)), seen = new Set(people.filter((p) => leads(me, p.id) || p.id === me.id).map((p) => p.id)), targets = await kpisFor(q, [...seen]);   // targets only of people this person leads
  const late = await q.q(`select w.*, p.name owner, s.name school from (select kind, id, title, due, stage, owner_id, school_id from (${workSql(me)}) x where dept=$2 and due<$1 union all select 'launch', l.id, t.title, t.due_on, 'step', t.owner_id, l.school_id from launch_step t join launch l on l.id=t.launch_id where l.stage='running' and t.done_at is null and t.dept=$2 and t.due_on<$1) w left join person p on p.id=w.owner_id left join school s on s.id=w.school_id order by w.due limit 8`, [d, code]);   // the same late work that a department's health counts
  return { code, own: own ? me.id : undefined, board: await board(q, me, code), name: h.name, head: h.head, state: h.state, open: h.open, late_n: h.late, very: h.very, kpi: own ? ownScore(goals) : h.kpi, vs: sameDays().to,
    measures: mine.map((m, i) => { const g = goals.find((x: Row) => x.metric === m.id); return { id: m.id, label: m.label, unit: m.unit, ...figures[i], target: g ? { target: g.target, period: g.period, actual: g.actual, state: g.state } : null }; }),
    flow: months.map((m) => ({ m: m.slice(0, 7), came: 0, went: 0, ...flow.find((f) => f.m === m.slice(0, 7)) })), waits: wait, late,
    people: people.filter((p) => !own || p.id === me.id).map((p) => { const k = (targets[p.id] || []).filter((x) => x.pct != null); return { ...p, open: 0, late: 0, ...load.find((x) => x.owner_id === p.id), ...out[p.id], may: seen.has(p.id), score: k.length ? Math.round(k.reduce((s, x) => s + Math.min(100, x.pct), 0) / k.length) : null, off: k.filter((x) => x.state === "bad").map((x) => x.label) }; }) };
}
/** What each person finished in the last 30 days, and in the 30 before. */
export async function finished(q: Q, me: Me, people: string[]): Promise<Record<string, Row>> {
  const none = () => ({ done: 0, before: 0 }), out: Record<string, Row> = Object.fromEntries(people.map((p) => [p, none()])); if (!people.length) return out;
  const rows = await q.q(`select owner_id, (count(*) filter (where d>$1::date-30))::int done, (count(*) filter (where d<=$1::date-30))::int before from (${FLOW.map((k) => `select r.owner_id, ${IST("r.closed_at")} d from ${k.table} r where r.closed_at is not null and r.owner_id=any($2::uuid[]) and ${IST("r.closed_at")}>$1::date-60 and ${scopeSql(me, k)}`).join(" union all ")}) x group by 1`, [today(), people]);
  for (const r of rows) out[r.owner_id] = { done: r.done, before: r.before }; return out;
}
/** One person over time: work finished each month and how much of it was on time, and days at work. For them and those who lead them. */
export async function personTrend(q: Q, me: Me, id: string) {
  if (!isId(id) || (id !== me.id && !leads(me, id))) throw denied("You can open people who report to you."); const months = back(6);
  const rows = await q.q(`select to_char(d,'YYYY-MM') m, count(*)::int done, (count(*) filter (where due is not null))::int dated, (count(*) filter (where d<=due))::int on_time from (${FLOW.map((k) => `select ${IST("r.closed_at")} d, ${k.due ? `r.${k.due}` : "null::date"} due from ${k.table} r where r.closed_at is not null and r.owner_id=$2 and ${IST("r.closed_at")}>=$1 and ${scopeSql(me, k)}`).join(" union all ")}) x group by 1`, [months[0], id]);
  const here = await q.q("select to_char(on_date,'YYYY-MM') m, (count(*) filter (where status in ('present','remote','half')))::int worked, (count(*) filter (where late_min>0))::int late, (count(*) filter (where status='leave'))::int on_leave, (count(*) filter (where status='absent'))::int absent, round(coalesce(sum(hours),0)*60)::int hours_min, coalesce(sum(over_min),0)::int over_min from attendance where person_id=$1 and on_date between $2 and $3 group by 1", [id, months[0], today()]);
  return { trend: months.map((m) => ({ m: m.slice(0, 7), done: 0, dated: 0, on_time: 0, ...rows.find((r) => r.m === m.slice(0, 7)) })), time: months.map((m) => ({ m: m.slice(0, 7), worked: 0, late: 0, on_leave: 0, absent: 0, hours_min: 0, over_min: 0, ...here.find((r) => r.m === m.slice(0, 7)) })).filter((r) => r.worked + r.on_leave + r.absent), finished: (await finished(q, me, [id]))[id] };
}
/** One school over time. The caller has already checked that this person may open the school. */
export async function schoolTrend(q: Q, me: Me, id: string) {
  const months = back(6), issue = KINDS.issue, sc = scopeSql(me, issue), money = seesMoney(me);
  const issues = await q.q(`select m, sum(i)::int came, sum(o)::int went from (select to_char(${IST("r.created_at")},'YYYY-MM') m, 1 i, 0 o from issue r where r.school_id=$1 and ${IST("r.created_at")}>=$2 and ${sc} union all select to_char(${IST("r.closed_at")},'YYYY-MM'), 0, 1 from issue r where r.school_id=$1 and r.closed_at is not null and ${IST("r.closed_at")}>=$2 and ${sc}) x group by 1`, [id, months[0]]);
  const at = (rows: Row[], m: string) => rows.find((r) => r.m === m.slice(0, 7)), out: Row = { trend: months.map((m) => ({ m: m.slice(0, 7), came: at(issues, m)?.came || 0, went: at(issues, m)?.went || 0 })) };
  if (money) {
    const billed = await q.q("select to_char(issued_on,'YYYY-MM') m, sum(total)::bigint v from invoice where school_id=$1 and stage not in ('draft','void') and issued_on>=$2 group by 1", [id, months[0]]), got = await q.q("select to_char(r.on_date,'YYYY-MM') m, sum(r.amount)::bigint v from receipt r join invoice i on i.id=r.invoice_id where i.school_id=$1 and r.on_date>=$2 group by 1", [id, months[0]]);
    out.money = months.map((m) => ({ m: m.slice(0, 7), billed: at(billed, m)?.v || 0, got: at(got, m)?.v || 0 })); out.pays = await paysIn(q, "i.school_id=$1", [id]);
  }
  return out;
}
/** How this customer usually pays, measured from money received against the due date. */
const paysIn = async (q: Q, where: string, p: any[]) => q.one(`select count(*)::int n, round(avg(r.on_date-i.due_on))::int avg from receipt r join invoice i on i.id=r.invoice_id where i.due_on is not null and i.stage<>'void' and ${where}`, p);

/* ───────── one measure in detail */
type Src = { kind: string; date: string; where: string };
const closed = (kind: string, where: string): Src => ({ kind, date: "closed_at", where });
const FROM: Record<string, Src> = {
  tasks_done: closed("task", "r.stage='done'"), tasks_on_time: closed("task", "r.stage='done' and r.due_on is not null"), won_value: closed("deal", "r.stage='won'"), deals_won: closed("deal", "r.stage='won'"), sales_visits: closed("visit", `r.stage='done' and ${COUNTED("r")}`), demos: closed("visit", `r.stage='done' and r.type='Demo' and ${COUNTED("r")}`), new_deals: { kind: "deal", date: "created_at", where: "true" }, win_rate: closed("deal", "r.stage in ('won','lost')"),
  posts: closed("post", "r.stage='published'"), creatives: closed("creative", "r.stage='done'"), leads: { kind: "deal", date: "created_at", where: "r.campaign_id is not null" }, launched: closed("launch", "r.stage='live'"), ops_visits: closed("opsvisit", "r.stage='done'"), kept: closed("commitment", "r.stage='kept'"), rating: { kind: "feedback", date: "created_at", where: "true" },
  content_done: closed("content", "r.stage in ('approved','published')"), trainings: closed("session", "r.stage='done'"), issues_fixed: closed("issue", "r.stage='resolved' and r.area='Technology'"), features: closed("feature", "r.stage='released'"), releases: closed("release", "r.stage='deployed'"), deliveries: closed("need", "r.stage='delivered'"), deliveries_on_time: { kind: "need", date: "delivered_on", where: "r.stage='delivered'" },
  filings_on_time: { kind: "filing", date: "filed_on", where: "r.stage='filed'" }, hired: closed("candidate", "r.stage='hired'"), reviews: closed("review", "r.stage='shared'") };
const WHOLE = ["leads", "rating", "steps_on_time", "deliveries_on_time", "collected", "filings_on_time"];   // measured for the whole department, whoever is asked about
/** A measure month by month: for the whole department, or for one person when `person` is given. */
export async function measureView(q: Q, me: Me, id: string, person?: string) {
  const m = METRICS.find((x) => x.id === id); if (!m) throw missing("HQ doesn't measure that.");
  let who: Row | undefined, all = true;
  if (person) { if (!isId(person) || (person !== me.id && !leads(me, person))) throw denied("You can open people who report to you."); who = await q.one("select p.id, p.name, p.depts, exists(select 1 from department where head_id=p.id and code=$2) runs from person p where p.id=$1", [person, m.dept]); if (!who || (m.dept !== "*" && !who.depts.includes(m.dept))) throw missing(); all = !!who.runs; }
  else if (m.dept === "*" || !runs(me, m.dept)) throw denied("A department's figures are for its head and the CEO.");
  const [f] = await monthly(q, [{ id, person: person || me.id, all }], 12), head = person || (await q.one("select head_id id from department where code=$1", [m.dept]))?.id, target = head ? (await kpisFor(q, [head]))[head].find((x) => x.metric === id) || null : null;
  const src = FROM[id], own = !!person && !all && !WHOLE.includes(id), from = addDays(today(), -90), out: Row = { id, label: m.label, unit: m.unit, dept: m.dept, person: who && { id: who.id, name: who.name }, vs: sameDays().to, ...f, target, by: [], rows: [] };
  if (src) {
    const k = KINDS[src.kind], date = src.date.endsWith("_at") ? IST(`r.${src.date}`) : `r.${src.date}`, base = `from ${k.table} r left join person p on p.id=r.owner_id where ${src.where} and ${scopeSql(me, k)} and ${date}`;
    out.kind = k.id; out.rows = await q.q(`select r.id, r.${k.title} title, r.stage, p.name owner, ${date} at ${id === "won_value" || k.id === "deal" ? ", r.value" : ""} ${k.id === "feedback" ? ", r.score" : ""} ${base}>=$1 ${own ? "and r.owner_id=$2" : ""} order by ${date} desc, r.id limit 25`, own ? [from, person] : [from]);
    if (!own && m.unit !== "pct" && !person) out.by = await q.q(`select r.owner_id id, coalesce(p.name,'Nobody') name, ${id === "won_value" ? "coalesce(sum(r.value),0)::bigint" : "count(*)::int"} v, ${id === "won_value" ? `coalesce(sum(r.value) filter (where ${date}<=$1::date-30),0)::bigint` : `(count(*) filter (where ${date}<=$1::date-30))::int`} old ${base}>$1::date-60 group by 1,2`, [today()]).then((r) => r.map((x) => ({ id: x.id, name: x.name, now: x.v - x.old, was: x.old, may: !!x.id && (leads(me, x.id) || x.id === me.id) })).sort((a, b) => b.now - a.now));
  } else if (id === "collected" && seesMoney(me)) { out.kind = "invoice"; out.rows = await q.q("select i.id, i.bill_to title, i.stage, null owner, r.on_date at, r.amount as value from receipt r join invoice i on i.id=r.invoice_id where r.on_date>=$1 order by r.on_date desc limit 25", [from]); }
  else if (id === "steps_on_time") { out.kind = "launch"; out.rows = await q.q(`select l.id, s.title||', '||l.title title, l.stage, p.name owner, ${IST("s.done_at")} at, (${IST("s.done_at")}-s.due_on) late from launch_step s join launch l on l.id=s.launch_id left join person p on p.id=s.owner_id where s.done_at is not null and ${IST("s.done_at")}>=$1 and ${scopeSql(me, KINDS.launch, "l")} order by s.done_at desc limit 25`, [from]); }
  return out;
}
/* ───────── money over time. Every caller has passed the Finance and CEO check */
/** Cash in the bank and money owed by schools, at the end of each of the last months. */
export async function balances(q: Q, n = 6) {
  const rows = await q.q("select to_char(j.on_date,'YYYY-MM') m, l.account, sum(l.debit-l.credit)::bigint v from journal_line l join journal j on j.id=l.journal_id where l.account in ('1000','1100') and j.on_date<=$1 group by 1,2", [today()]);
  const till = (a: string, m: string) => rows.filter((r) => r.account === a && r.m <= m).reduce((s, r) => s + r.v, 0); return back(n).map((x) => x.slice(0, 7)).map((m) => ({ m, cash: till("1000", m), owed: till("1100", m) }));
}
export async function moneyNow(q: Q) {
  const b = sameDays(), was = await profitLoss(q, b.from, b.to), o = await owed(q), ages = ["Not due", "1–30 days", "31–60 days", "61–90 days", "Over 90 days"], debt = new Map<string, Row>();
  for (const r of o.receivable.rows) { const x = debt.get(r.who) || { who: r.who, school_id: r.school_id, v: 0, late: 0, days: 0, n: 0 }; x.v += r.v; x.n++; if (r.late) { x.late += r.v; x.days = Math.max(x.days, r.late); } debt.set(r.who, x); }
  return { vs: b.to, before: { income: was.income.total, expense: was.expense.total, profit: was.profit.total }, history: await balances(q), ages: ages.map((a) => ({ a, in: o.receivable.rows.filter((r) => r.bucket === a).reduce((s, r) => s + r.v, 0), out: o.payable.rows.filter((r) => r.bucket === a).reduce((s, r) => s + r.v, 0) })), debtors: [...debt.values()].filter((x) => x.late).sort((a, b2) => b2.late - a.late).slice(0, 6) };
}
/** One cost or income account over twelve months, beside its budget, and which departments it belongs to. */
export async function accountTrend(q: Q, code: string) {
  const a = await q.one("select code, name, type from account where code=$1", [code]); if (!a) throw missing(); const months = back(12), sign = a.type === "income" || a.type === "liability" || a.type === "equity" ? "l.credit-l.debit" : "l.debit-l.credit";
  const rows = await q.q(`select to_char(j.on_date,'YYYY-MM') m, sum(${sign})::bigint v from journal_line l join journal j on j.id=l.journal_id where l.account=$1 and j.on_date between $2 and $3 group by 1`, [code, months[0], today()]), plan = await q.q("select to_char(month,'YYYY-MM') m, sum(amount)::bigint v from budget where account=$1 and month between $2 and $3 group by 1", [code, months[0], today()]), b = sameDays(), was = await q.one(`select coalesce(sum(${sign}),0)::bigint v from journal_line l join journal j on j.id=l.journal_id where l.account=$1 and j.on_date between $2 and $3`, [code, b.from, b.to]);
  const at = (r: Row[], m: string) => r.find((x) => x.m === m.slice(0, 7))?.v; return { ...a, vs: b.to, series: months.map((m) => ({ m: m.slice(0, 7), v: at(rows, m) || 0, budget: at(plan, m) ?? null })), now: at(rows, monthStart()) || 0, was: was!.v, depts: a.type === "expense" ? await q.q("select coalesce(l.dept,'—') dept, sum(l.debit-l.credit)::bigint v from journal_line l join journal j on j.id=l.journal_id where l.account=$1 and j.on_date between $2 and $3 group by 1 order by 2 desc", [code, fyStart(), today()]) : [] };
}
/** What sits around an invoice: this customer's other invoices and how they usually pay. */
export async function customer(q: Q, inv: Row) {
  const by = inv.school_id ? "i.school_id=$1" : "i.bill_to=$1", key = inv.school_id || inv.bill_to;
  return { pays: await paysIn(q, by, [key]), sum: await q.one(`select coalesce(sum(total),0)::bigint billed, coalesce(sum(paid),0)::bigint paid, coalesce(sum(total-paid) filter (where due_on<$2),0)::bigint late from invoice i where ${by} and stage not in ('draft','void')`, [key, today()]), others: await q.q(`select id, number, stage, total, paid, issued_on, due_on from invoice i where ${by} and id<>$2 and stage<>'void' order by created_at desc limit 8`, [key, inv.id]) };
}
export async function bill(q: Q, id: string) {
  const r = isId(id) ? await q.one("select b.*, v.name vendor, v.phone vendor_phone, v.email vendor_email, v.terms_days, p.name by_name, a.name account_name, s.name school, c.name campaign from bill b join vendor v on v.id=b.vendor_id join account a on a.code=b.account left join person p on p.id=b.created_by left join school s on s.id=b.school_id left join campaign c on c.id=b.campaign_id where b.id=$1", [id]) : null; if (!r) throw missing(); const months = back(6);
  const spent = await q.q("select to_char(on_date,'YYYY-MM') m, sum(amount)::bigint v from bill where vendor_id=$1 and stage<>'void' and on_date>=$2 group by 1", [r.vendor_id, months[0]]);
  return { ...r, files: (await filesOf(q, "bill", [id]))[id] || [], history: await q.q("select a.id, a.at, a.action, p.name actor from audit a left join person p on p.id=a.actor_id where a.record_id=$1 order by a.id desc limit 30", [id]), others: await q.q("select id, title, stage, total, paid, due_on, on_date from bill where vendor_id=$1 and id<>$2 and stage<>'void' order by on_date desc limit 8", [r.vendor_id, id]), owed_now: (await q.one("select coalesce(sum(total-paid),0)::bigint v from bill where vendor_id=$1 and stage in ('approved','part_paid')", [r.vendor_id]))!.v, spend: months.map((m) => ({ m: m.slice(0, 7), v: spent.find((x) => x.m === m.slice(0, 7))?.v || 0 })) };
}
/* ───────── what needs attention, and why */
/** Plain rules over live records. Each one names what is wrong, the reason found in the records, and where to act. */
export async function insights(q: Q, me: Me) {
  const codes = me.ceo ? Object.keys(CODES) : me.heads.filter(isDept), out: Row[] = [], d = today(); if (!codes.length) return { rows: out };
  const add = (tone: string, dept: string, title: string, why: string, act: string, href: string, w = 0) => out.push({ id: `${dept}:${href}:${title.replace(/[\d,.₹]+/g, "")}`, tone, dept, title, why, act, href, w });
  const names = Object.fromEntries((await q.q("select code, name from department")).map((r) => [r.code, r.name]));
  // late work, and what most of it is
  const health = (await deptHealth(q, me)).filter((h) => codes.includes(h.code) && (h.state === "bad" || h.state === "warn") && h.late >= 2), cause = health.length ? await q.q(`select w.dept, w.kind, coalesce(p.name,'nobody') who, count(*)::int n from (${workSql(me)}) w left join person p on p.id=w.owner_id where w.due<$1 group by 1,2,3`, [d]) : [];
  for (const h of health) { const c = cause.filter((x) => x.dept === h.code), top = (f: (x: Row) => string) => { const t: Row = {}; for (const x of c) t[f(x)] = (t[f(x)] || 0) + x.n; return Object.entries(t).sort((a, b) => b[1] - a[1])[0]; }, kind = top((x) => x.kind), who = top((x) => x.who), step = h.late - c.reduce((s, x) => s + x.n, 0);
    add(h.very >= 3 || (h.late >= 3 && h.late / h.open > 0.35) ? "bad" : "warn", h.code, `${h.name} has ${several(h.late, "late item")}`, [step > 0 && step > (kind?.[1] || 0) ? `${several(step, "launch step")} past ${step === 1 ? "its" : "their"} date` : kind && kind[1] >= 2 && `Most are ${KINDS[kind[0]].label.toLowerCase()} (${kind[1]})`, who && who[1] >= 2 && who[1] >= h.late * 0.4 && `${who[0]} has ${who[1]}`, h.very && `${h.very} more than a week late`].filter(Boolean).join(", ").replace(/^$/, `${h.open} open in all`) + ".", "See the work", `/w/${h.code}`, h.very * 2 + h.late); }
  // results against the same days of last month
  if (+d.slice(8) >= 6) { const ms = METRICS.filter((m) => codes.includes(m.dept) && m.unit !== "pct"), f = await monthly(q, ms.map((m) => ({ id: m.id, person: me.id, all: true })), 1);
    ms.forEach((m, i) => { const { now, was } = f[i], enough = m.unit === "money" ? 1e7 : 6; if (now == null || was == null || Math.max(now, was) < enough || !was) return; const r = now / was, n = (v: number) => (m.unit === "money" ? short(v) : v.toLocaleString("en-IN")), why = `${n(now)} so far this month, against ${n(was)} by ${nice(sameDays().to).replace(/ \d{4}$/, "")}.`, href = `/kpi/${m.id}`;
      if (r <= 0.7) add(r <= 0.3 ? "bad" : "warn", m.dept, `${m.label} down ${Math.round((1 - r) * 100)}%`, why, "See the trend", href, (1 - r) * 10); else if (r >= 1.25) add("ok", m.dept, `${m.label} up ${Math.round((r - 1) * 100)}%`, why, "See the trend", href, Math.min(r, 3)); }); }
  // people behind on what was agreed
  const team = await q.q("select id, name, depts from person where status='active' and id=any($1::uuid[])", [me.reports.length ? me.reports : []]), goals = await kpisFor(q, team.map((p) => p.id));
  for (const c of codes) { const off = team.filter((p) => p.depts[0] === c && goals[p.id].some((k) => k.state === "bad")); if (off.length) add(off.length > 2 ? "bad" : "warn", c, off.length === 1 ? `${off[0].name} is behind on a target` : `${off.length} people in ${names[c]} are behind on targets`, off.slice(0, 3).map((p) => { const k = goals[p.id].find((x) => x.state === "bad")!; return off.length > 1 ? `${p.name}: ${k.label.toLowerCase()} at ${k.pct}%` : `${k.label} is at ${k.pct}% of the target for this ${k.period}`; }).join("; ") + ".", off.length === 1 ? "Open their page" : "See the team", off.length === 1 ? `/team/${off[0].id}` : "/team", off.length * 2); }
  // where work has stopped moving
  const stuck = await waits(q, me, codes); for (const c of codes) { const w = stuck.filter((x) => x.dept === c && x.n >= 3 && x.avg >= 10 && x.stage !== "idea").sort((a, b) => b.n * b.avg - a.n * a.avg)[0]; if (w) add(w.avg >= 45 ? "bad" : "warn", c, `${several(w.n, w.one.toLowerCase())} are waiting at ${w.where}`, `${w.avg} days on average since the last step. The longest is ${w.max} days.`, "See them", w.href, (w.n * w.avg) / 20); }
  // money
  if (seesMoney(me)) {
    const now = await moneyNow(q), late = now.ages.slice(1).reduce((s, x) => s + x.in, 0), all = now.ages.reduce((s, x) => s + x.in, 0), top = now.debtors.slice(0, 3);
    if (late) add(late / all > 0.35 ? "bad" : "warn", "FIN", `${short(late)} from schools is overdue`, `${list(top.map((x) => x.who))} ${top.length === 1 ? "owes" : "owe"} ${Math.round((100 * top.reduce((s, x) => s + x.late, 0)) / late)}% of it. The oldest is ${Math.max(...now.debtors.map((x) => x.days))} days late.`, "See late invoices", "/w/FIN/invoices?show=late", 20);
    const b = await budgetView(q, monthStart()), over = b.rows.filter((r) => r.budget && r.actual > r.budget).sort((x, y) => y.actual - y.budget - (x.actual - x.budget)); if (over.length) add(over.some((r) => r.actual > r.budget * 1.2) ? "bad" : "warn", "FIN", over.length === 1 ? `${over[0].name} is over budget` : `${over.length} costs are over budget this month`, `${over[0].name}${over[0].dept !== "—" ? ` in ${names[over[0].dept]}` : ""} is at ${short(over[0].actual)} against ${short(over[0].budget)}${over.length > 1 ? ", the largest gap" : ""}.`, "See the budget", "/w/FIN/budget", 8 + over.length);
    const m0 = monthStart(), pl = await profitLoss(q, addMonths(m0, -4), addDays(m0, -1)), ms = pl.months, jump = pl.rows.filter((r) => r.type === "expense" && !r.direct).map((r) => { const last = r.by[ms[3]] || 0, usual = ms.slice(0, 3).reduce((s, m) => s + (r.by[m] || 0), 0) / 3; return { ...r, last, usual } as Row; }).filter((r) => r.usual > 0 && r.last > r.usual * 1.35 && r.last - r.usual > 25_000_00).sort((x, y) => y.last - y.usual - (x.last - x.usual))[0];
    if (jump) add("warn", "FIN", `Spending on ${jump.name.toLowerCase()} rose ${Math.round(100 * (jump.last / jump.usual - 1))}% in ${monthName(ms[3]).split(" ")[0]}`, `${short(jump.last)}, against a usual ${short(jump.usual)} in the three months before.`, "See the entries", `/w/FIN/ledger?account=${jump.code}`, 6);
    const f = await forecast(q), owes = now.ages.slice(1).reduce((s, x) => s + x.out, 0); if (f.short) add("bad", "FIN", `Cash runs short in ${monthName(f.short)}`, "From unpaid invoices and bills, subscriptions and salaries already in HQ.", "See cash ahead", "/w/FIN/cash", 40); if (owes) add("warn", "FIN", `${short(owes)} owed to suppliers is late`, "These bills are approved and past their due date.", "See the bills", "/w/FIN/bills", 7);
  }
  // schools
  const serve = codes.includes("OPS") ? "OPS" : codes.includes("SALES") ? "SALES" : ""; if (serve) {
    const risky = await q.q("select name from school where stage='at_risk' order by name"), renew = await q.q("select name, renewal_on from school where stage in ('live','at_risk') and renewal_on between $1 and $2 order by renewal_on", [d, addDays(d, 30)]), many = codes.includes("OPS") ? await q.q("select s.id, s.name, count(*)::int n from issue i join school s on s.id=i.school_id where i.stage<>'resolved' group by 1,2 having count(*)>=3 order by 3 desc limit 3") : [];
    if (risky.length) add("bad", serve, `${several(risky.length, "school is", "schools are")} at risk`, `${list(risky.slice(0, 3).map((x) => x.name))}${risky.length > 3 ? ` and ${risky.length - 3} more` : ""}.`, "See the schools", "/schools?stage=at_risk", 12 + risky.length); if (renew.length) add("warn", serve, `${several(renew.length, "renewal")} in the next 30 days`, `First is ${renew[0].name}, on ${nice(renew[0].renewal_on)}.`, "See renewals", "/schools?sort=renewal&stage=live", 6);
    if (many.length) add("warn", "OPS", many.length === 1 ? `${many[0].name} has ${many[0].n} open issues` : `${many.length} schools have 3 or more open issues`, many.length === 1 ? "More than any other school." : `${list(many.map((x) => `${x.name} (${x.n})`))}.`, "Open the school", `?r=school:${many[0].id}`, 5);
  }
  if (codes.includes("SALES")) { const r = await q.one("select count(*)::int n, coalesce(sum(value),0)::bigint v from deal where closed_at is null and next_on is null"); if (r!.n >= 3) add("warn", "SALES", `${several(r!.n, "open deal has", "open deals have")} no next step date`, `${short(r!.v)} of sales with nothing planned.`, "See the deals", "/w/SALES/deal?view=list", 7); }
  if (codes.includes("LOGI")) { const r = await q.q("select * from (select r.name, coalesce((select sum(qty) from move where item_id=r.id),0)-coalesce((select sum(qty) from need where item_id=r.id and stage in ('allocated','packed')),0) free, r.reorder_at from item r where r.stage='active' and r.reorder_at>0) x where free<=reorder_at order by free-reorder_at"); if (r.length) add(r.some((x) => Number(x.free) <= 0) ? "bad" : "warn", "LOGI", `${several(r.length, "item is", "items are")} at or below the reorder level`, `${list(r.slice(0, 3).map((x) => `${x.name} (${Number(x.free).toLocaleString("en-IN")} free)`))}.`, "See the stock", "/w/LOGI/item", 9); }
  if (codes.includes("SALES")) { const r = await q.q("select l.name, d.id from lead l join deal d on d.id=l.deal_id where l.stage='with_sales' and d.stage='lead' and (l.updated_at at time zone 'Asia/Kolkata')::date<=$1", [addDays(d, -2)]); if (r.length) add(r.length > 4 ? "bad" : "warn", "SALES", `${several(r.length, "lead")} from Marketing not called yet`, `${list(r.slice(0, 3).map((x) => x.name))}. They were passed on two or more days ago.`, r.length === 1 ? "Open the deal" : "See the team", r.length === 1 ? `?r=deal:${r[0].id}` : "/w/SALES/team", 11 + r.length); }
  if (codes.includes("MKT")) { const r = await q.q("select name, next_on from lead where stage in ('new','contacted') and next_on<$1 order by next_on", [d]), dry = await q.q("select c.name, (select coalesce(sum(spend),0) from adstat where campaign_id=c.id)::bigint v from campaign c where c.stage='live' and not exists(select 1 from lead where campaign_id=c.id) and not exists(select 1 from deal where campaign_id=c.id) and (select coalesce(sum(spend),0) from adstat where campaign_id=c.id)>0"); if (r.length) add(r.length > 4 ? "bad" : "warn", "MKT", `${several(r.length, "lead")} should have been contacted`, `${list(r.slice(0, 3).map((x) => x.name))}${r.length > 3 ? ` and ${r.length - 3} more` : ""}.`, "See the leads", "/w/MKT/lead?show=late", 8 + r.length); if (dry.length) add("bad", "MKT", `${dry[0].name} has cost money and brought no leads`, `${short(Number(dry[0].v))} spent so far.`, "See campaign results", "/w/MKT/results", 10); }
  if (codes.includes("LOGI")) { const r = await q.q("select n.title, s.name from need n join school s on s.id=n.school_id where n.stage='asked' and n.created_at<now()-interval '2 days'"), l = await q.q("select n.title, s.name, n.needed_on from need n join school s on s.id=n.school_id where n.stage in ('needed','allocated','packed') and n.needed_on<$1 order by n.needed_on", [d]); if (r.length) add("warn", "LOGI", `${several(r.length, "school request")} waiting for approval`, `${r[0].title} for ${r[0].name} is the oldest.`, "Decide now", "/requests", 7); if (l.length) add(l.length > 3 ? "bad" : "warn", "LOGI", `${several(l.length, "delivery", "deliveries")} past the date needed`, `${l[0].title} for ${l[0].name} was needed on ${nice(l[0].needed_on)}.`, "See deliveries", "/w/LOGI/need?show=late", 12 + l.length); }
  if (codes.includes("OPS")) { const r = await q.q("select n.id, n.title, s.name from need n join school s on s.id=n.school_id where n.stage='arrived' and n.delivered_on<$1 order by n.delivered_on", [addDays(d, -2)]); if (r.length) add("warn", "OPS", `${several(r.length, "delivery", "deliveries")} not confirmed by the school`, `${r[0].title} reached ${r[0].name}, but nobody has checked it.`, "Confirm it", `?r=need:${r[0].id}`, 6 + r.length); }
  if (codes.includes("TECH")) { const r = await q.q("select name, stage from system where stage in ('slow','down')"); if (r.length) add(r.some((x) => x.stage === "down") ? "bad" : "warn", "TECH", `${list(r.map((x) => x.name))} ${r.length === 1 ? "is" : "are"} not healthy`, r.map((x) => `${x.name} is ${x.stage}`).join(", ") + ".", "See the systems", "/w/TECH/system", 15); }
  if (seesHr(me)) { const b = sameDays(), r = await q.one("select (count(*) filter (where on_date>=$1))::int now, (count(*) filter (where on_date between $2 and $3))::int was from attendance where late_min>0 and on_date between $2 and $4", [monthStart(), b.from, b.to, d]); if (r!.now >= 8 && r!.now > r!.was * 1.25) add("warn", "HR", `Late arrivals are up`, `${r!.now} so far this month, against ${r!.was} in the same days last month.`, "See attendance", "/w/HR/attendance", 4); }
  if (me.ceo) for (const r of await q.q("select p.id, p.name, count(*)::int n, max($1::date-(r.created_at at time zone 'Asia/Kolkata')::date) d from request r join lateral (select * from request_step where request_id=r.id and decision is null order by seq limit 1) s on true join person p on p.id=s.approver_id where r.stage='waiting' and p.id<>$2 group by 1,2 having max($1::date-(r.created_at at time zone 'Asia/Kolkata')::date)>=3 order by 4 desc limit 2", [d, me.id])) add("warn", "HR", `${several(r.n, "request")} waiting with ${r.name}`, `The oldest has waited ${r.d} days for an answer.`, "Open their page", `/team/${r.id}`, 5);
  const rank: Row = { bad: 0, warn: 1, ok: 2 }; return { rows: out.sort((a, b) => rank[a.tone] - rank[b.tone] || b.w - a.w).map(({ w, ...r }) => r) };
}
