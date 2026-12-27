// What happens to a school after it goes live: the dated delivery plan, how healthy the relationship is, and renewal.
// The plan and the health rules below are starting references. Management replaces them on screen; nothing here is a promise to a school.
import type { Q, Row } from "./db.ts";
import { ANY, CALENDAR, COLS, LANES, coversFrom, firstOf, lastOf, monthName, yearFor, yearNow } from "./calendar.ts";
import { audit, headOf, notify, setting, type Ctx, type Me } from "./ctx.ts";
import { attach, filesOf, fileReaders } from "./files.ts";
import { addDays, bad, denied, isDate, isId, missing, today } from "./util.ts";

export { ANY };
export const KINDS_OF_WORK = ["Calendar", "Milestone", "Training", "Teacher support", "Material", "School visit", "Participation", "Review", "Feedback", "Report", "Renewal"];
export const DEPT_CODES = ["OPS", "LND", "LOGI", "SALES", "TECH", "FIN", "MKT", "HR"];

const boss = (me: Me) => me.ceo || me.heads.includes("OPS");
const fits = (programme: string, product: string) => programme === ANY || product.toLowerCase().startsWith(programme.toLowerCase());
export const planOn = async (q: Q) => (await setting<boolean>(q, "delivery_on")) === true;
const keep = (c: Ctx, key: string, value: unknown) => c.q("insert into setting(key,value) values($1,$2) on conflict(key) do update set value=excluded.value", [key, JSON.stringify(value)]);
const rowsOf = (q: Q) => q.q("select * from delivery_template where active order by pos, title");
async function ensureTemplates(c: Ctx) {
  if (await c.one("select 1 from delivery_template where lane<>'' limit 1")) return;   // rows from before the calendar don't count
  for (const [i, x] of CALENDAR.entries()) await c.q("insert into delivery_template(programme,title,kind,dept,start_day,every_days,times,needs_proof,after_title,pos,lane,service,m_from,m_to,auto) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)", [x.programme, x.title, x.kind, x.dept, x.start_day, x.every_days, x.times, x.needs_proof, x.after_title, i, x.lane, x.service, x.m_from, x.m_to, x.auto]);
}

export async function templates(q: Q, me: Me) {
  if (!boss(me) && !me.heads.length) throw denied();
  const rows = await rowsOf(q), used = !!(await q.one("select 1 from delivery_template where lane<>'' limit 1"));
  return { rows: used ? rows : CALENDAR.map((x, i) => ({ ...x, pos: i })), saved: used, on: await planOn(q), kinds: KINDS_OF_WORK, programmes: [ANY, "3L", "LEAP", "Spotlight"], can: { manage: boss(me) } };
}
export async function saveTemplates(c: Ctx, b: Row) {
  if (!boss(c.me)) throw denied("Only the CEO or the Head of Operations changes the delivery plan.");
  const v = b.rows; if (!Array.isArray(v) || !v.length || v.length > 120) throw bad("Keep between 1 and 120 rows in the plan.");
  const clean = v.map((x: Row, i: number) => {
    const title = String(x?.title || "").trim().slice(0, 160), n = (k: string, lo: number, hi: number) => { const y = Number(x[k] ?? lo); if (!Number.isInteger(y) || y < lo || y > hi) throw bad(`Check the numbers for “${title || "row " + (i + 1)}”.`); return y; };
    if (!title || !KINDS_OF_WORK.includes(x.kind) || !DEPT_CODES.includes(x.dept)) throw bad("Every row needs a name, a type and a department.");
    const month = (k: string) => (x[k] === "" || x[k] == null ? null : n(k, -6, 10)), from = month("m_from"), to = month("m_to") ?? from;
    if (from != null && to! < from) throw bad(`“${title}” ends before it starts.`);
    const times = n("times", 1, 52), every = n("every_days", 0, 366); if (from == null && times > 1 && !every) throw bad(`Say how often “${title}” repeats.`);
    return { id: isId(x.id) ? x.id : null, vals: [String(x.programme || ANY).trim().slice(0, 80) || ANY, title, x.kind, x.dept, n("start_day", 0, 730), every, times, !!x.needs_proof, String(x.after_title || "").slice(0, 160), i, String(x.lane || "other").slice(0, 40), Number.isInteger(x.service) && x.service >= 0 && x.service <= 12 ? x.service : 0, from, to, ["material", "training"].includes(x.auto) ? x.auto : ""] };
  });
  const kept: string[] = [];
  for (const x of clean) {
    const r = x.id && (await c.one("update delivery_template set programme=$2,title=$3,kind=$4,dept=$5,start_day=$6,every_days=$7,times=$8,needs_proof=$9,after_title=$10,pos=$11,lane=$12,service=$13,m_from=$14,m_to=$15,auto=$16,active=true where id=$1 returning id", [x.id, ...x.vals]));
    kept.push(r ? r.id : (await c.one("insert into delivery_template(programme,title,kind,dept,start_day,every_days,times,needs_proof,after_title,pos,lane,service,m_from,m_to,auto) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) returning id", x.vals))!.id);
  }
  await c.q("update delivery_template set active=false where id<>all($1::uuid[])", [kept]);
  if (b.on != null) await keep(c, "delivery_on", !!b.on);
  await audit(c, "changed", null, null, "Delivery plan", { rows: kept.length, on: b.on });
}

/** Writes the school's year from the calendar, for every service being set up or running. Running it again adds only what is missing. */
export async function makePlan(c: Ctx, schoolId: string, o: { manual?: boolean; year?: number; quiet?: boolean } = {}) {
  await ensureTemplates(c);
  const list = await rowsOf(c), school = (await c.one("select * from school where id=$1", [schoolId]))!, d = today();
  // newest first, so a renewal's service carries the new year
  const services = await c.q("select s.*, p.name product from service s join product p on p.id=s.product_id where s.school_id=$1 and s.stage in ('to_activate','active') order by s.starts_on desc nulls last, s.created_at desc, s.id", [schoolId]);
  const owner: Record<string, string> = {}, who = async (dept: string) => dept === "OPS" && school.cs_id ? school.cs_id : (owner[dept] ||= await headOf(c, dept));
  const had = new Set((await c.q("select template_id, year, seq from delivery where school_id=$1", [schoolId])).map((r) => `${r.template_id}|${r.year}|${r.seq}`));
  // a year planned before the calendar is left as it is
  const old = new Set((await c.q("select distinct d.year from delivery d join delivery_template t on t.id=d.template_id where d.school_id=$1 and t.lane=''", [schoolId])).map((r) => r.year));
  const proof = await c.q("select l.deal_id, s.auto from launch_step s join launch l on l.id=s.launch_id where l.school_id=$1 and l.stage<>'cancelled' and s.done_at is not null and s.auto is not null", [schoolId]);
  const made: Row[] = [];
  for (const s of services) {
    const start = s.starts_on || d, end = s.ends_on || addDays(start, 365), first = yearFor(start);
    const year = o.year ? Math.max(o.year, first) : Number((await c.one("select max(year) y from delivery where service_id=$1", [s.id]))?.y) || Math.max(first, yearNow(d));
    if (year < yearNow(d) || old.has(year) || (s.ends_on && s.ends_on < coversFrom(year))) continue;
    const add = async (x: Row, seq: number, title: string, from: string, due: string) => {
      const key = `${x.id}|${year}|${seq}`; if (had.has(key)) return; had.add(key);
      const done = !!x.auto && !!s.deal_id && proof.some((p) => p.deal_id === s.deal_id && p.auto === x.auto);
      const r = await c.one("insert into delivery(school_id,service_id,template_id,title,kind,dept,owner_id,planned_on,needs_proof,seq,sample,lane,service,starts_on,year,auto,stage,done_on,note) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) on conflict (service_id, template_id, year, seq) do nothing returning *",
        [schoolId, s.id, x.id, title, x.kind, x.dept, await who(x.dept), due, x.needs_proof, seq, c.sample, x.lane, x.service, from, year, x.auto, done ? "done" : "planned", done ? d : null, done ? "Already confirmed during onboarding" : ""]);
      if (r) made.push({ ...r, after_title: x.after_title });
    };
    for (const x of list) {
      if (!fits(x.programme, s.product)) continue;
      if (x.m_from != null && x.every_days) {   // once a month, for the months that are still ahead of the school
        for (let m = x.m_from; m <= x.m_to; m++) { const due = lastOf(year, m); if (due < start || (o.manual && due < d)) continue; await add(x, m + 10, `${x.title}, ${monthName(year, m)}`, firstOf(year, m), due); }
      } else if (x.m_from != null) {
        let from = firstOf(year, x.m_from), due = lastOf(year, x.m_to);
        if (due < (o.manual ? d : start)) { if (x.m_to > 1) continue; from = d; due = addDays(d, 14); }   // set-up work still has to happen; a passed event doesn't come back
        await add(x, 1, x.title, from, due);
      } else if (s.stage === "active") {   // counted from go-live
        for (let i = 0; i < x.times; i++) {
          let on = addDays(start, x.start_day + i * x.every_days); if (on > end) break;
          if (o.manual && on < d) { if (x.times > 1 || x.lane === "first30") continue; on = addDays(d, 14); }
          await add(x, i + 1, x.times > 1 ? `${x.title} ${i + 1} of ${x.times}` : x.title, on, on);
        }
      }
    }
  }
  for (const r of made) if (r.after_title) await c.q("update delivery set after_id=(select d.id from delivery d join delivery_template t on t.id=d.template_id where d.school_id=$2 and d.year=$4 and t.title=$3 and d.id<>$1 order by d.seq limit 1) where id=$1", [r.id, schoolId, r.after_title, r.year]);
  const byOwner: Record<string, number> = {}; for (const r of made) byOwner[r.owner_id] = (byOwner[r.owner_id] || 0) + 1;
  if (!o.quiet) for (const [p, n] of Object.entries(byOwner)) await notify(c, p, `${school.name}: ${n} delivery ${n === 1 ? "task is" : "tasks are"} yours this year`, { href: "/delivery", key: `plan:${schoolId}:${d}` });
  if (made.length) await audit(c, "planned delivery", "school", schoolId, school.name, { tasks: made.length });
  return made.length;
}
export async function planFor(c: Ctx, b: Row) {
  if (!boss(c.me)) throw denied("Only the CEO or the Head of Operations starts a school's delivery plan.");
  const year = b.year == null || b.year === "" ? undefined : Number(b.year); if (year !== undefined && (!Number.isInteger(year) || year < 2024 || year > 2060)) throw bad("Choose a school year.");
  if (year !== undefined && year < yearNow(today())) throw bad("That school year has ended.");
  if (b.all === true) {
    const schools = await c.q("select distinct s.id from school s join service v on v.school_id=s.id and v.stage in ('to_activate','active') where s.stage in ('onboarding','live','at_risk')");
    let made = 0; for (const s of schools) made += await makePlan(c, s.id, { manual: true, year, quiet: true });
    return { made, schools: schools.length };
  }
  if (!isId(b.school_id)) throw bad("Choose a school.");
  if (!(await c.one("select 1 from service where school_id=$1 and stage in ('to_activate','active')", [b.school_id]))) throw bad("This school has no programme yet. The plan starts once a deal is won.");
  return { made: await makePlan(c, b.school_id, { manual: true, year }) };
}
/** A confirmed delivery or a finished training ticks the same work on the school's calendar. */
export async function calendarTick(c: Ctx, schoolId: string, auto: string, dealId?: string) {
  const now = yearNow(today()), own = dealId ? Number((await c.one("select min(x.year) y from delivery x join service s on s.id=x.service_id where s.deal_id=$1", [dealId]))?.y) || 0 : 0;
  // one confirmation closes one year's work: the sale's own year, else the nearest open one
  const year = own ? Math.max(own, now) : Number((await c.one("select min(year) y from delivery where school_id=$1 and auto=$2 and stage in ('planned','doing') and year>=$3", [schoolId, auto, now]))?.y) || now;
  const rows = await c.q("update delivery set stage='done', done_on=$3, note=$4 where school_id=$1 and auto=$2 and year=$5 and stage in ('planned','doing') returning title", [schoolId, auto, today(), auto === "material" ? "Confirmed by the delivery record" : "Confirmed by the training record", year]);
  for (const r of rows) await audit(c, "delivered", "school", schoolId, r.title, { by: auto });
  if (rows.length) c.touched.add("school");
}

const SELECT = "select d.*, s.name school, p.name owner, pr.name programme, w.title waits_for, (w.id is not null and w.stage not in ('done','skipped')) waiting from delivery d join school s on s.id=d.school_id join service sv on sv.id=d.service_id join product pr on pr.id=sv.product_id left join person p on p.id=d.owner_id left join delivery w on w.id=d.after_id";
/** A salesperson follows their own schools, not every school that has a renewal coming. */
export const deptsSeen = (me: Me) => me.depts.filter((d) => d !== "SALES" || me.heads.includes("SALES"));
/** Operations sees the whole year; everyone else sees their department's work and their own schools. */
export const sees = (me: Me) => boss(me) || me.depts.includes("OPS") ? { sql: "true", p: [] as unknown[] } : { sql: "(d.owner_id=$1 or d.dept=any($2::text[]) or s.cs_id=$1 or s.owner_id=$1)", p: [me.id, deptsSeen(me)] as unknown[] };
export const canWork = (me: Me, d: Row) => boss(me) || me.heads.includes(d.dept) || d.owner_id === me.id;
const withFiles = async (q: Q, me: Me, rows: Row[]) => { const files = await filesOf(q, "delivery", rows.map((r) => r.id)); return rows.map((r) => ({ ...r, files: files[r.id] || [], can: canWork(me, r), manage: boss(me) || me.heads.includes(r.dept) })); };
export const deliveriesOf = async (q: Q, me: Me, schoolId: string) => withFiles(q, me, await q.q(`${SELECT} where d.school_id=$1 order by d.planned_on, d.title limit 400`, [schoolId]));
export async function deliveries(q: Q, me: Me, o: Row = {}) {
  const s = sees(me), p = [...s.p], w = [s.sql], add = (v: unknown) => `$${p.push(v)}`, d = today();
  if (o.dept) { if (!DEPT_CODES.includes(o.dept)) throw missing(); w.push(`d.dept=${add(o.dept)}`); }
  if (o.school) { if (!isId(o.school)) throw missing(); w.push(`d.school_id=${add(o.school)}`); }
  if (o.lane === "other") w.push(`d.lane<>all(${add(["first30", ...LANES.map(([k]) => k)])}::text[])`); else if (o.lane) w.push(`d.lane=${add(String(o.lane))}`);
  if (o.year) { if (!/^20\d\d$/.test(o.year)) throw missing(); w.push(`d.year=${add(Number(o.year))}`); }
  if (o.col != null && o.year) {   // one mark of the year map: the same first and last column the map gave it
    const col = Number(o.col), end = Number(o.end ?? o.col), y = Number(o.year); if (![col, end].every((n) => Number.isInteger(n) && n >= 0 && n < COLS)) throw missing();
    const a = add(col), z = add(end), yy = add(y), fixed = (f: string) => `(select t.${f} from delivery_template t where t.id=d.template_id and t.every_days=0)`, months = (on: string) => `(extract(year from ${on})::int-${yy}::int)*12+extract(month from ${on})::int-6`, at = (m: string) => `least(${COLS - 1},greatest(0,(${m})+2))`;
    const from = at(`coalesce(${fixed("m_from")}, ${months("coalesce(d.starts_on,d.planned_on)")})`);
    w.push(`${from}=${a}::int and greatest(${from}, ${at(`coalesce(${fixed("m_to")}, ${months("d.planned_on")})`)})=${z}::int`); }
  if (o.name) { const n = add(String(o.name)); w.push(`(d.title=${n} or d.title like ${n}||', ___')`); }
  if (o.id) { if (!isId(o.id)) throw missing(); w.push(`d.id=${add(o.id)}`); }
  else if (o.filter === "done") w.push("d.stage in ('done','skipped')");
  else if (o.filter === "every") { /* a cell of the year map: done and open together */ }
  else { w.push("d.stage in ('planned','doing')"); if (o.filter === "late") w.push(`d.planned_on<${add(d)}`); else if (o.filter !== "all") w.push(`d.planned_on<=${add(addDays(d, 30))}`); }
  const rows = await q.q(`${SELECT} where ${w.join(" and ")} order by ${o.filter === "done" ? "d.done_on desc" : o.filter === "every" ? "d.stage in ('done','skipped'), d.planned_on" : "d.planned_on"}, s.name limit 200`, p);
  const cp: unknown[] = [...s.p, d, addDays(d, 30)], only = o.dept ? ` and d.dept=$${cp.push(o.dept)}` : "";
  const count = await q.one(`select (count(*) filter (where d.planned_on<$${s.p.length + 1}))::int late, (count(*) filter (where d.planned_on>=$${s.p.length + 1} and d.planned_on<=$${s.p.length + 2}))::int soon from delivery d join school s on s.id=d.school_id where ${s.sql} and d.stage in ('planned','doing')${only}`, cp);
  return { rows: await withFiles(q, me, rows), count, on: await planOn(q), can: { manage: boss(me) } };
}
fileReaders.delivery = async (q, me, f) => { const s = sees(me); return !!(await q.one(`select 1 from delivery d join school s on s.id=d.school_id where d.id=$${s.p.length + 1} and ${s.sql}`, [...s.p, f.ref_id])); };

export async function setDelivery(c: Ctx, id: string, b: Row) {
  const d = isId(id) && (await c.one("select * from delivery where id=$1 for update", [id])); if (!d) throw missing();
  if (!canWork(c.me, d)) throw denied("This task belongs to someone else.");
  const manage = boss(c.me) || c.me.heads.includes(d.dept), next: Row = { stage: d.stage, owner_id: d.owner_id, planned_on: d.planned_on, delay_reason: d.delay_reason, note: d.note };
  if (b.owner_id !== undefined && b.owner_id !== d.owner_id) { if (!manage) throw denied("Ask the department head to move this to someone else."); if (!isId(b.owner_id) || !(await c.one("select 1 from person where id=$1 and status='active'", [b.owner_id]))) throw bad("Choose someone who works here.", "owner_id"); next.owner_id = b.owner_id; }
  if (b.planned_on !== undefined && b.planned_on !== d.planned_on) { if (!manage) throw denied("Ask the department head to move the date."); if (!isDate(b.planned_on)) throw bad("Choose a date.", "planned_on"); next.planned_on = b.planned_on; }
  for (const k of ["delay_reason", "note"]) if (b[k] !== undefined) next[k] = String(b[k] || "").trim().slice(0, 1000);
  if (b.files?.length) await attach(c, b.files, "delivery", id);
  if (b.stage !== undefined && b.stage !== d.stage) {
    if (!["planned", "doing", "done", "skipped"].includes(b.stage)) throw bad("That isn't a status.");
    if ((d.stage === "done" || d.stage === "skipped") && !manage) throw denied("Ask the department head to reopen this.");
    if (b.stage === "skipped") { if (!manage) throw denied("Only the department head can drop a task."); if (!next.note) throw bad("Say why this is being dropped.", "note"); }
    if (b.stage === "done") {
      const w = d.after_id && (await c.one("select title from delivery where id=$1 and stage not in ('done','skipped')", [d.after_id])); if (w) throw bad(`Finish “${w.title}” first.`);
      if (next.planned_on < today() && !next.delay_reason) throw bad("Say why this is late.", "delay_reason");
      if (d.needs_proof && !(await c.one("select 1 from file where kind='delivery' and ref_id=$1 limit 1", [id]))) throw bad("Add a photo or document as proof first.", "files");
    }
    next.stage = b.stage;
  }
  await c.q("update delivery set stage=$2, owner_id=$3, planned_on=$4, delay_reason=$5, note=$6, done_on=case when $2 in ('done','skipped') then coalesce(done_on,$7::date) end where id=$1", [id, next.stage, next.owner_id, next.planned_on, next.delay_reason, next.note, today()]);
  if (next.owner_id !== d.owner_id) await notify(c, next.owner_id, `Yours now: ${d.title}`, { href: `/delivery?d=${id}`, level: "act" });
  await audit(c, next.stage !== d.stage ? (next.stage === "done" ? "delivered" : "updated delivery") : "updated delivery", "school", d.school_id, d.title, next.stage !== d.stage ? { to: next.stage } : null);
  c.touched.add("school");
}

// ── Relationship health ────────────────────────────────────────────────────────
export type Factor = { on: boolean; weight: number; green: number; yellow: number };
const f = (weight: number, green: number, yellow: number): Factor => ({ on: true, weight, green, yellow });
export const HEALTH: { factors: Record<string, Factor>; green: number; yellow: number; enough: number; alerts: number[] } = {
  factors: { delivery: f(20, 90, 70), pending: f(10, 0, 2), payments: f(20, 0, 30), feedback: f(15, 4, 3), complaints: f(15, 0, 2), contact: f(10, 30, 60), participation: f(5, 80, 50), renewal: f(5, 90, 30) },
  green: 80, yellow: 55, enough: 60, alerts: [90, 60, 30],
};
export const FACTOR: Record<string, { label: string; low?: boolean; unit: string }> = {
  delivery: { label: "Service delivered on time", unit: "% of work due" }, pending: { label: "Overdue deliverables", low: true, unit: "tasks" }, payments: { label: "Payment delay", low: true, unit: "days late" },
  feedback: { label: "School feedback", unit: "out of 5" }, complaints: { label: "Open complaints", low: true, unit: "open" }, contact: { label: "Last contact", low: true, unit: "days ago" },
  participation: { label: "Programme participation", unit: "% of events held" }, renewal: { label: "Renewal readiness", unit: "days left" },
};
export async function healthRules(q: Q): Promise<typeof HEALTH> { const v = await setting<Partial<typeof HEALTH> | undefined>(q, "health_rules"); return { ...HEALTH, ...v, factors: { ...HEALTH.factors, ...(v?.factors || {}) } }; }
export async function saveHealthRules(c: Ctx, b: Row) {
  if (!boss(c.me)) throw denied("Only the CEO or the Head of Operations changes how health is scored.");
  const n = (v: unknown, lo: number, hi: number) => { const y = Number(v); if (!Number.isFinite(y) || y < lo || y > hi) throw bad("Check the numbers."); return y; }, factors: Record<string, Factor> = {};
  for (const k of Object.keys(FACTOR)) { const x = b.factors?.[k]; if (!x) throw bad("Check the factors."); factors[k] = { on: !!x.on, weight: n(x.weight, 0, 100), green: n(x.green, 0, 1000), yellow: n(x.yellow, 0, 1000) }; if (FACTOR[k].low ? factors[k].yellow < factors[k].green : factors[k].yellow > factors[k].green) throw bad(`For ${FACTOR[k].label.toLowerCase()}, the yellow line is on the wrong side of the green one.`); }
  if (!Object.values(factors).some((x) => x.on && x.weight > 0)) throw bad("Keep at least one factor on.");
  const green = n(b.green, 1, 100), yellow = n(b.yellow, 0, 100), enough = n(b.enough, 0, 100); if (yellow >= green) throw bad("The healthy line has to be above the attention line.");
  const alerts = [...new Set((Array.isArray(b.alerts) ? b.alerts : []).map((x: unknown) => Math.round(n(x, 1, 365))))].sort((x, y) => y - x); if (!alerts.length) throw bad("Keep at least one renewal reminder.");
  await keep(c, "health_rules", { factors, green, yellow, enough, alerts }); await audit(c, "changed", null, null, "School health rules", { green, yellow, alerts });
}

const gap = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);
/** Scores schools from their own records. A factor with nothing to measure is grey and counts for nothing. */
export async function healthFor(q: Q, ids: string[]): Promise<Record<string, Row>> {
  if (!ids.length) return {};
  const d = today(), rules = await healthRules(q);
  const rows = await q.q(`select s.id, s.renewal_on,
    (select count(*)::int from delivery x where x.school_id=s.id and x.stage<>'skipped' and x.planned_on<$2) due,
    (select count(*)::int from delivery x where x.school_id=s.id and x.stage='done' and x.planned_on<$2 and x.done_on<=x.planned_on+7) ontime,
    (select count(*)::int from delivery x where x.school_id=s.id and x.stage in ('planned','doing') and x.planned_on<$2) overdue,
    (select count(*)::int from delivery x where x.school_id=s.id) planned,
    (select count(*)::int from delivery x where x.school_id=s.id and x.kind='Participation' and x.stage<>'skipped' and x.planned_on<$2) events,
    (select count(*)::int from delivery x where x.school_id=s.id and x.kind='Participation' and x.stage='done' and x.planned_on<$2) held,
    (select count(*)::int from invoice i where i.school_id=s.id and i.stage not in ('draft','void')) bills,
    (select max($2::date-i.due_on)::int from invoice i where i.school_id=s.id and i.stage not in ('draft','void','paid') and i.due_on<$2) late,
    (select avg(score)::float from feedback x where x.school_id=s.id and x.score is not null and x.created_at>$2::date-365) score,
    (select count(*)::int from issue x where x.school_id=s.id and x.closed_at is null) issues,
    (select count(*)::int from issue x where x.school_id=s.id and x.closed_at is null and x.severity='Critical') critical,
    greatest((select max(closed_at) from visit x where x.school_id=s.id and x.stage='done'), (select max(closed_at) from opsvisit x where x.school_id=s.id and x.stage='done'))::date::text last,
    exists(select 1 from deal x where x.school_id=s.id and x.title like 'Renewal:%' and x.stage in ('proposal_draft','proposal','negotiation','signed','won')) renewing
    from school s where s.id=any($1::uuid[])`, [ids, d]);
  const out: Record<string, Row> = {};
  for (const r of rows) {
    const value: Record<string, number | null> = {
      delivery: r.due ? Math.round((100 * r.ontime) / r.due) : null, pending: r.planned ? r.overdue : null, payments: r.bills ? r.late || 0 : null,
      feedback: r.score == null ? null : Math.round(r.score * 10) / 10, complaints: r.issues, contact: r.last ? gap(d, r.last) : null,
      participation: r.events ? Math.round((100 * r.held) / r.events) : null, renewal: r.renewal_on ? gap(r.renewal_on, d) : null,
    };
    const factors = Object.entries(rules.factors).filter(([, x]) => x.on).map(([k, x]) => {
      const v = value[k], low = FACTOR[k].low;
      let tone = v == null ? "grey" : (low ? v <= x.green : v >= x.green) ? "green" : (low ? v <= x.yellow : v >= x.yellow) ? "yellow" : "red";
      if (k === "renewal" && v != null && r.renewing) tone = "green";
      if (k === "complaints" && r.critical) tone = "red";
      return { key: k, label: FACTOR[k].label, value: v, unit: FACTOR[k].unit, tone, weight: x.weight };
    });
    const known = factors.filter((x) => x.tone !== "grey"), all = factors.reduce((a, x) => a + x.weight, 0), have = known.reduce((a, x) => a + x.weight, 0);
    const score = have && (100 * have) / all >= rules.enough ? Math.round(known.reduce((a, x) => a + x.weight * ({ green: 100, yellow: 60, red: 20 } as Row)[x.tone], 0) / have) : null;
    const forced = factors.find((x) => (x.key === "payments" && x.tone === "red") || (x.key === "complaints" && r.critical));   // these are serious on their own
    const tone = forced ? "red" : score == null ? "grey" : score >= rules.green ? "green" : score >= rules.yellow ? "yellow" : "red";
    out[r.id] = { tone, score: forced && score != null ? Math.min(score, rules.yellow - 1) : score, factors, why: factors.filter((x) => x.tone === "red" || x.tone === "yellow").sort((a, b) => (a.tone === "red" ? 0 : 1) - (b.tone === "red" ? 0 : 1) || b.weight - a.weight).map((x) => x.label) };
  }
  return out;
}
export async function healthList(q: Q, me: Me) {
  if (!boss(me) && !me.depts.includes("OPS")) throw denied();
  const schools = await q.q("select s.id, s.name, s.city, s.renewal_on, s.stage, p.name owner from school s left join person p on p.id=coalesce(s.cs_id,s.owner_id) where s.stage in ('onboarding','live','at_risk') order by s.name limit 500");
  const h = await healthFor(q, schools.map((s) => s.id)), order: Row = { red: 0, yellow: 1, grey: 2, green: 3 };
  return { rows: schools.map((s): Row => ({ ...s, ...h[s.id], factors: undefined })).sort((a, b) => order[a.tone] - order[b.tone]), rules: await healthRules(q), factor: FACTOR, can: { manage: boss(me) } };
}

/** Run by the daily jobs: reminders for work that is due, and one corrective task for each thing that has turned red. */
export async function deliveryJobs(c: Ctx, once: (name: string, key: string) => Promise<boolean>, create: (kind: string, body: Row) => Promise<unknown>) {
  const d = today();
  if (await planOn(c)) for (const s of await c.q("select distinct s.school_id id from service s where s.stage in ('to_activate','active') and not exists (select 1 from delivery x where x.service_id=s.id) and s.sample=false")) await makePlan(c, s.id, { manual: true });
  for (const r of await c.q("select x.*, s.name school from delivery x join school s on s.id=x.school_id where x.stage in ('planned','doing') and x.planned_on<=$1", [addDays(d, 3)])) {
    const late = gap(d, r.planned_on), o = { detail: r.school, href: `/delivery?d=${r.id}` };
    if (late <= 0) await notify(c, r.owner_id, `Due ${late ? "soon" : "today"}: ${r.title}`, { ...o, level: "act", key: `dlv:${r.id}:${r.planned_on}` });
    else { await notify(c, r.owner_id, `${late} days late: ${r.title}`, { ...o, level: "warn", key: `dlvlate:${r.id}:${Math.floor(late / 7)}` }); if (late >= 7) await notify(c, await headOf(c, r.dept), `${late} days late: ${r.title}`, { ...o, level: "warn", key: `dlvhead:${r.id}` }); }
  }
  const schools = await c.q("select * from school where stage in ('live','at_risk')"), h = await healthFor(c, schools.map((s) => s.id));
  for (const s of schools) for (const x of h[s.id].factors.filter((y: Row) => y.tone === "red")) {
    if (!(await once("corrective", `${s.id}:${x.key}:${d.slice(0, 7)}`))) continue;
    const owner = x.key === "payments" ? await headOf(c, "FIN") : x.key === "renewal" ? s.owner_id || (await headOf(c, "SALES")) : s.cs_id || (await headOf(c, "OPS"));
    await create("task", { title: `Fix “${x.label.toLowerCase()}” at ${s.name}`.slice(0, 200), owner_id: owner, due_on: addDays(d, 7), priority: "High", school_id: s.id });
  }
}
/** A school is won, or goes live: its year is written if management has switched the delivery plan on. */
export const onLive = async (c: Ctx, launch: Row) => { if (await planOn(c)) await makePlan(c, launch.school_id); };
