// Operations at a glance: the three steps on the overview, each month's work across schools, and the April sign-off.
import type { Q, Row } from "./db.ts";
import { audit, type Ctx, type Me } from "./ctx.ts";
import { label, readYear, yearNow } from "./calendar.ts";
import { DEPT_CODES, OPEN, STEPS, boss, healthFor, inMonth, readMonth, sees } from "./delivery.ts";
import { KINDS } from "./kinds.ts";
import { canCreate, scopeSql } from "./scope.ts";
import { standings } from "./schoolops.ts";
import { attach, filesOf, fileReaders } from "./files.ts";
import { bad, denied, isDate, isId, missing, monthEnd, today } from "./util.ts";

const opsView = (me: Me) => me.ceo || me.depts.includes("OPS");

export const SIGNOFF: [string, string][] = [
  ["sessions", "All sessions delivered as per the calendar"],
  ["passport", "Every child's Skill Passport issued"],
  ["report", "Annual impact report presented"],
  ["next", "Next year's grades and calendar agreed"],
  ["teachers", "Teachers certified and refreshed"],
  ["events", "Sales Day and Talent Carnival held"],
  ["feedback", "Leadership and teacher feedback recorded"],
  ["renewal", "Renewal signed with 10% advance"],
];
const TONES: Row = { red: 0, yellow: 1, grey: 2, green: 3 }, STATES: Row = { onboarding: 0, waiting: 1, live: 2, sales: 3 };

export async function overview(q: Q, me: Me) {
  if (!opsView(me)) throw denied();
  const d = today(), year = yearNow(d);
  const work = await q.q(`select d.school_id, d.step, (count(*) filter (where d.planned_on<$1::date))::int late, (count(*) filter (where d.planned_on>=$1::date and d.planned_on<=$2::date))::int due from delivery d where ${OPEN} group by 1, 2`, [d, monthEnd(d)]);
  const launches = await q.q("select l.school_id, count(*)::int total, count(x.done_at)::int done, (count(*) filter (where x.done_at is null and x.due_on<$1::date))::int late from launch l join launch_step x on x.launch_id=l.id where l.stage='running' group by 1", [d]);
  // Schools not won yet are listed only for those who could open them. The alias stays `r`: the scope rules use `s` for steps inside.
  const schools = await q.q(`select r.id, r.name, r.city, r.stage, p.name owner, exists(select 1 from delivery x where x.school_id=r.id and x.year>=$1::int) planned,
    exists(select 1 from service v where v.school_id=r.id and v.stage in ('to_activate','active')) sold from school r left join person p on p.id=coalesce(r.cs_id,r.owner_id) where r.stage in ('onboarding','live','at_risk') or (r.stage='prospect' and ${scopeSql(me, KINDS.school)}) order by r.stage='prospect', r.name limit 1000`, [year]);
  const stand = await standings(q, schools), health = await healthFor(q, schools.map((s) => s.id)), sum = (rows: Row[], k: string) => rows.reduce((a, r) => a + r[k], 0);
  const by = async (sql: string, p: unknown[] = []) => new Map((await q.q(sql, p)).map(({ school_id, ...r }) => [school_id, r]));
  const next = await by(`select distinct on (d.school_id) d.school_id, d.title, d.planned_on "on" from delivery d where ${OPEN} and d.planned_on>=$1::date order by d.school_id, d.planned_on, d.title`, [d]);
  const issues = await by("select school_id, count(*)::int open, (count(*) filter (where severity='Critical'))::int critical from issue where stage<>'resolved' and school_id is not null group by 1");
  const step = (name: string) => { const rows = work.filter((r) => r.step === name); return { due: sum(rows, "due"), late: sum(rows, "late") }; };
  const list = schools.flatMap((s) => {
    const { track, lost, ...at } = stand.get(s.id)!; if (lost) return [];
    const mine = work.filter((r) => r.school_id === s.id), late = sum(mine, "late"), open = issues.get(s.id) || { open: 0, critical: 0 };
    const problems = (track ? track.late + (track.over && s.stage === "onboarding" ? 1 : 0) : 0) + late + open.critical;   // past day 30 counts only until it is live
    return [{ id: s.id, name: s.name as string, city: s.city, owner: s.owner as string | null, planned: s.planned as boolean, late, due: sum(mine, "due"), tone: (health[s.id]?.tone || "grey") as string, ...at, onboarding: track, problems,
      reviews_late: sum(mine.filter((r) => r.step === "reviews"), "late"), next: next.get(s.id) || null, issues: open, why: (health[s.id]?.why || []).slice(0, 2) }];
  });
  list.sort((a, b) => b.problems - a.problems || STATES[a.state] - STATES[b.state] || TONES[a.tone] - TONES[b.tone] || a.name.localeCompare(b.name));
  return { today: d, onboarding: { schools: launches.length, late: launches.filter((r) => r.late > 0).length }, delivery: step("delivery"), reviews: step("reviews"), schools: list,
    unplanned: schools.filter((s) => s.sold && !s.planned).length, year, label: label(year), can: { plan: boss(me), manage: boss(me), add: canCreate(me, KINDS.school) } };
}

/** One month's work, one line for each piece of work across the schools this person sees. */
export async function workByMonth(q: Q, me: Me, o: Row = {}) {
  const d = today(), now = d.slice(0, 7), month = o.month ? readMonth(o.month) : now, present = month === now, first = `${month}-01`;
  const s = sees(me), p = [...s.p], add = (v: unknown) => `$${p.push(v)}`, w = [s.sql, "d.stage<>'skipped'"];
  if (o.step) { if (!STEPS.includes(o.step)) throw missing(); w.push(`d.step=${add(o.step)}`); }
  if (o.dept) { if (!DEPT_CODES.includes(o.dept)) throw missing(); w.push(`d.dept=${add(o.dept)}`); }
  if (o.school) { if (!isId(o.school) || !(await q.one("select 1 from school where id=$1", [o.school]))) throw missing(); w.push(`d.school_id=${add(o.school)}::uuid`); }
  const within = inMonth(add(first), add(monthEnd(first)));
  w.push(present ? `((${within}) or (${OPEN} and d.planned_on<${add(d)}::date))` : within);
  const rows = await q.q(`select coalesce(d.template_id,d.id) work, d.title, d.service, d.dept, d.step, d.planned_on, d.stage, d.seq, coalesce(t.pos,0) pos from delivery d join school s on s.id=d.school_id left join delivery_template t on t.id=d.template_id where ${w.join(" and ")} order by d.planned_on, d.title, d.id`, p);
  const names = new Map((await q.q("select code, name from department")).map((r) => [r.code, r.name]));
  const open = (r: Row) => r.stage === "planned" || r.stage === "doing", late = (r: Row) => open(r) && r.planned_on < d;
  const groups = (list: Row[]) => {
    const by = new Map<string, Row[]>(); for (const r of list) { if (!by.has(r.work)) by.set(r.work, []); by.get(r.work)!.push(r); }
    return [...by.values()].map((g) => { const x = g[0]; return { pos: x.pos as number, group: { work: x.work as string, title: (x.seq >= 9 ? x.title.replace(/, (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)$/, "") : x.title) as string, service: x.service, dept: x.dept, dept_name: names.get(x.dept) || x.dept, step: x.step,
      due: (g.find(open) || x).planned_on as string, total: g.length, done: g.filter((r) => r.stage === "done").length, late: g.filter(late).length } }; })
      .sort((a, b) => a.group.due.localeCompare(b.group.due) || a.pos - b.pos || a.group.title.localeCompare(b.group.title)).map((x) => x.group);
  };
  // the lists to choose from don't narrow with the choice
  const all = `from delivery d join school s on s.id=d.school_id where ${s.sql} and d.stage<>'skipped'`;
  return { month, now, late: present ? groups(rows.filter(late)) : [], rows: groups(present ? rows.filter((r) => !late(r)) : rows),
    schools: await q.q(`select id, name from school where id in (select d.school_id ${all}) order by name, id`, s.p),
    depts: await q.q(`select code, name from department where code in (select d.dept ${all}) order by pos`, s.p), can: { rules: boss(me) } };
}

// ── Year-end sign-off ──────────────────────────────────────────────────────────
export async function signoffList(q: Q, me: Me, wanted?: string) {
  if (!opsView(me)) throw denied();
  const now = yearNow(today()), year = wanted ? readYear(wanted) : now;
  const rows = await q.q("select s.id school_id, s.name, g.checks, g.signed_on from school s left join year_signoff g on g.school_id=s.id and g.year=$1::int where exists(select 1 from delivery d where d.school_id=s.id and d.year=$1::int) order by s.name, s.id", [year]);
  return { year, label: label(year), years: [now - 1, now].map((y) => ({ year: y, label: label(y) })),
    rows: rows.map((r) => ({ school_id: r.school_id, name: r.name, points: SIGNOFF.filter(([k]) => r.checks?.[k] === true).length, signed_on: r.signed_on || null })) };
}
export async function signoffOne(q: Q, me: Me, schoolId: string, wanted?: string) {
  const school = isId(schoolId) && (await q.one("select id, name, cs_id, owner_id from school where id=$1", [schoolId])); if (!school) throw missing();
  if (!opsView(me) && school.cs_id !== me.id && school.owner_id !== me.id) throw denied();
  const now = yearNow(today());
  // left out: the earliest year from last year on that still needs signing
  const year = wanted ? readYear(wanted) : (await q.one("select min(d.year) y from delivery d where d.school_id=$1 and d.year>=$2::int and not exists(select 1 from year_signoff g where g.school_id=d.school_id and g.year=d.year and g.signed_on is not null)", [schoolId, now - 1]))?.y || now;
  const rows = await q.q("select point, stage from delivery where school_id=$1 and year=$2::int", [schoolId, year]), sign = await q.one("select * from year_signoff where school_id=$1 and year=$2::int", [schoolId, year]);
  return { school: { id: school.id, name: school.name }, year, label: label(year), planned: rows.length > 0,
    points: SIGNOFF.map(([key, text]) => { const live = rows.filter((r) => r.point === key && r.stage !== "skipped"); return { key, label: text, done: live.filter((r) => r.stage === "done").length, total: live.length, checked: !!sign?.checks?.[key] }; }),
    owner_name: sign?.owner_name || "", principal_name: sign?.principal_name || "", skilido_name: sign?.skilido_name || "", signed_on: sign?.signed_on || null,
    files: sign ? (await filesOf(q, "signoff", [sign.id]))[sign.id] || [] : [], can: { sign: boss(me) } };
}

/** The eight points are ticked through the year; signing needs all of them, the three names and the signed copy. */
export async function saveSignoff(c: Ctx, b: Row) {
  if (!boss(c.me)) throw denied("The CEO or the Head of Operations records the year-end sign-off.");
  if (!isId(b.school_id) || !(await c.one("select 1 from school where id=$1", [b.school_id]))) throw bad("Choose a school.");
  const year = readYear(b.year || yearNow(today())), was = await c.one("select * from year_signoff where school_id=$1 and year=$2 for update", [b.school_id, year]);
  if (was?.signed_on && !c.me.ceo) throw denied("This year is signed. Only the CEO can change it.");
  const checks = Object.fromEntries(SIGNOFF.map(([k]) => [k, b.checks?.[k] === true])), name = (k: string) => String(b[k] || "").trim().slice(0, 120), on = b.signed_on || null;
  if (on && (!isDate(on) || on > today())) throw bad("Choose the date it was signed.", "signed_on");
  const row = (await c.one("insert into year_signoff(school_id,year,checks,owner_name,principal_name,skilido_name,signed_on,by_id,sample) values($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict(school_id,year) do update set checks=excluded.checks, owner_name=excluded.owner_name, principal_name=excluded.principal_name, skilido_name=excluded.skilido_name, signed_on=excluded.signed_on, by_id=excluded.by_id, updated_at=hq_now() returning id",
    [b.school_id, year, JSON.stringify(checks), name("owner_name"), name("principal_name"), name("skilido_name"), on, c.me.id, c.sample]))!;
  if (b.files?.length) await attach(c, b.files, "signoff", row.id);
  if (on) {
    if (!Object.values(checks).every(Boolean)) throw bad("Tick all eight points before signing off.", "checks");
    if (!name("owner_name") || !name("principal_name") || !name("skilido_name")) throw bad("Enter the three people who signed.", "owner_name");
    if (!(await c.one("select 1 from file where kind='signoff' and ref_id=$1 limit 1", [row.id]))) throw bad("Add the signed copy.", "files");
  }
  await audit(c, on ? "signed off the year" : "updated sign-off", "school", b.school_id, label(year)); c.touched.add("school");
}
fileReaders.signoff = async (q, me, f) => { const r = await q.one("select school_id from year_signoff where id=$1", [f.ref_id]); if (!r) return false; return opsView(me) || !!(await q.one("select 1 from school where id=$1 and (cs_id=$2 or owner_id=$2)", [r.school_id, me.id])); };
