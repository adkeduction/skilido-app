// The school year as one picture: the printed calendar, filled in from each school's own plan. Also the April sign-off.
import type { Q, Row } from "./db.ts";
import { audit, type Ctx, type Me } from "./ctx.ts";
import { LANES, SERVICES, colOf, label, lastOf, firstOf, monthName, monthsFrom, yearNow, coversFrom } from "./calendar.ts";
import { deptsSeen, healthFor, planOn, sees } from "./delivery.ts";
import { attach, filesOf, fileReaders } from "./files.ts";
import { seesMoney } from "./scope.ts";
import { addDays, bad, denied, isDate, isId, missing, today } from "./util.ts";

const boss = (me: Me) => me.ceo || me.heads.includes("OPS");
const inYear = (me: Me) => boss(me) || me.depts.some((d) => ["OPS", "SALES", "LND", "LOGI", "TECH", "MKT", "FIN"].includes(d));
const readYear = (v: unknown) => { const y = v ? Number(v) : yearNow(today()); if (!Number.isInteger(y) || y < 2024 || y > 2060) throw bad("Choose a school year."); return y; };
/** Where the school stands: still onboarding, or the phase this month of the year belongs to. */
export const phaseAt = (year: number, date: string) => { const m = monthsFrom(year, date); return m < 0 ? "Onboard" : m === 0 ? "Equip" : m <= 7 ? "Deliver" : m <= 9 ? "Showcase" : "Review"; };

export const SIGNOFF: [string, string, (r: Row) => boolean][] = [
  ["sessions", "All sessions delivered as per the calendar", (r) => r.lane === "episodes" || r.lane === "themes"],
  ["passport", "Every child's Skill Passport issued", (r) => r.title === "Issue every child's Skill Passport"],
  ["report", "Annual impact report presented", (r) => r.title === "Present the annual impact report"],
  ["next", "Next year's grades and calendar agreed", (r) => r.title === "Agree next year's grades, levels and calendar"],
  ["teachers", "Teachers certified and refreshed", (r) => r.lane === "certification" && /certify|refresher/i.test(r.title)],
  ["events", "Sales Day and Talent Carnival held", (r) => r.title === "LEAP Sales Day" || r.title === "3L Talent Carnival"],
  ["feedback", "Leadership and teacher feedback recorded", (r) => r.title === "Record leadership and teacher feedback"],
  ["renewal", "Renewal signed with 10% advance", (r) => r.lane === "renewal" && r.kind === "Renewal"],
];

const tally = (rows: Row[], now: string) => {
  const live = rows.filter((r) => r.stage !== "skipped"), month = now.slice(0, 7);
  return { total: live.length, done: live.filter((r) => r.stage === "done").length, late: live.filter((r) => r.stage !== "done" && r.planned_on < now).length, due: live.filter((r) => r.stage !== "done" && r.planned_on.slice(0, 7) === month && r.planned_on >= now).length };
};

export async function yearView(q: Q, me: Me, o: Row = {}) {
  if (!inYear(me)) throw denied();
  const year = readYear(o.year), now = today(), school = o.school ? String(o.school) : null; if (school && !isId(school)) throw missing();
  const s = sees(me), p: unknown[] = [...s.p], add = (v: unknown) => `$${p.push(v)}`, w = [s.sql, `d.year=${add(year)}`];
  if (school) w.push(`d.school_id=${add(school)}`);
  const rows = await q.q(`select d.id, d.school_id, d.title, d.kind, d.dept, d.stage, d.lane, d.service, d.starts_on, d.planned_on, coalesce(t.every_days,0)>0 ongoing, t.m_from, t.m_to from delivery d join school s on s.id=d.school_id left join delivery_template t on t.id=d.template_id where ${w.join(" and ")}`, p);

  // one block per piece of work per stretch of months, counted across the schools on screen
  const blocks = new Map<string, Row>();
  for (const r of rows) {
    if (r.lane === "first30") continue;
    // work sits in the month the calendar gives it, even when a school that joined late has its own due date
    const fixed = !r.ongoing && r.m_from != null, from = colOf(fixed ? r.m_from : monthsFrom(year, r.starts_on || r.planned_on)), to = Math.max(from, colOf(fixed ? r.m_to : monthsFrom(year, r.planned_on))), lane = LANES.some(([k]) => k === r.lane) ? r.lane : "other";
    const name = r.ongoing ? String(r.title).replace(/, [A-Z][a-z]{2}$/, "") : r.title, key = [lane, name, from, to].join("|");
    const b = blocks.get(key) || { lane, name, from, to, ongoing: r.ongoing, rows: [] as Row[] }; b.rows.push(r); blocks.set(key, b);
  }
  const lanes: Row[] = [...LANES, ["other", "Other work"] as [string, string]].map(([key, name]) => ({ key, label: name, blocks: [...blocks.values()].filter((b) => b.lane === key).sort((a, b) => a.from - b.from || a.name.localeCompare(b.name)).map(({ rows: r, lane: _, ...b }) => ({ ...b, ...tally(r, now) })) })).filter((l) => l.blocks.length);   // a school that bought one programme doesn't get empty rows for the other

  // Finance's side of the same calendar, for those who may see money
  if (seesMoney(me)) {
    const ip: unknown[] = [firstOf(year, -6), lastOf(year, 10)], mine = school ? ` and school_id=$${ip.push(school)}` : "";
    const inv = await q.q(`select due_on, stage from invoice where part is not null and stage<>'void' and due_on between $1 and $2${mine}`, ip), by = new Map<number, Row[]>();
    for (const x of inv) { const col = colOf(monthsFrom(year, x.due_on)); by.set(col, [...(by.get(col) || []), x]); }
    if (by.size) lanes.push({ key: "money", label: "Payment schedule", blocks: [...by].sort((a, b) => a[0] - b[0]).map(([col, v]) => ({ name: "Instalments", from: col, to: col, ongoing: false, total: v.length, done: v.filter((x) => x.stage === "paid").length, late: v.filter((x) => !["paid", "draft"].includes(x.stage) && x.due_on < now).length, due: v.filter((x) => x.stage !== "paid" && x.due_on.slice(0, 7) === now.slice(0, 7)).length })) });
  }

  const cols = [{ label: "Dec–Apr", term: "Pre-year", month: null }, ...[-1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((m) => ({ label: monthName(year, m), term: m < 0 ? "Pre-year" : m === 0 ? "Set up" : m <= 3 ? "Term 1" : m <= 6 ? "Term 2" : m <= 9 ? "Term 3" : "Close", month: firstOf(year, m) }))];
  const nowCol = (() => { const m = monthsFrom(year, now); return m >= -6 && m <= 10 ? colOf(m) : null; })();

  // the whole list for Operations; otherwise their own schools and those with work for their department
  const sp: unknown[] = [], put = (v: unknown) => `$${sp.push(v)}`, sw = ["s.stage in ('onboarding','live','at_risk')"];
  if (school) sw.push(`s.id=${put(school)}`);
  if (s.p.length) { const who = put(me.id); sw.push(`(s.cs_id=${who} or s.owner_id=${who} or exists(select 1 from delivery x where x.school_id=s.id and x.year=${put(year)} and (x.owner_id=${who} or x.dept=any(${put(deptsSeen(me))}::text[]))))`); }
  const schools = await q.q(`select s.id, s.name, s.city, s.stage, p.name owner, exists(select 1 from launch l where l.school_id=s.id and l.stage='running') onboarding, exists(select 1 from service v where v.school_id=s.id and v.stage in ('to_activate','active') and (v.starts_on is null or v.starts_on<${put(`${year}-12-01`)}::date) and (v.ends_on is null or v.ends_on>=${put(coversFrom(year))}::date)) has_programme
    from school s left join person p on p.id=coalesce(s.cs_id,s.owner_id) where ${sw.join(" and ")} order by s.name limit 600`, sp);
  const health = await healthFor(q, schools.map((x) => x.id));
  const bySchool = new Map<string, Row[]>(); for (const r of rows) bySchool.set(r.school_id, [...(bySchool.get(r.school_id) || []), r]);

  const names = Object.fromEntries((await q.q("select code, name from department")).map((r) => [r.code, r.name]));
  const depts = [...new Set(rows.map((r) => r.dept))].map((code) => ({ dept: code, name: names[code] || code, ...tally(rows.filter((r) => r.dept === code), now) })).sort((a, b) => b.late - a.late || b.due - a.due);
  const support = await q.q(`select area, count(*)::int open, (count(*) filter (where severity='Critical'))::int critical from issue where closed_at is null and school_id=any($1::uuid[]) group by area order by open desc`, [schools.map((x) => x.id)]);

  const out: Row = {
    year, label: label(year), now, now_col: nowCol, cols, lanes, depts, support,
    services: SERVICES.map(([name, about, dept], i) => ({ n: i + 1, name, about, dept, ...tally(rows.filter((r) => r.service === i + 1), now) })),
    schools: schools.map((x) => { const mine = bySchool.get(x.id) || []; return { id: x.id, name: x.name, city: x.city, stage: x.stage, owner: x.owner, phase: x.onboarding ? "Onboard" : phaseAt(year, now), planned: mine.length > 0, can_plan: x.has_programme && year >= yearNow(now), tone: health[x.id]?.tone || "grey", ...tally(mine, now) }; }),
    totals: tally(rows, now), auto_on: await planOn(q), can: { plan: boss(me), sign: boss(me) },
  };
  if (school) {
    if (!schools.length) throw missing();
    const sign = await q.one("select * from year_signoff where school_id=$1 and year=$2", [school, year]);
    out.first30 = rows.filter((r) => r.lane === "first30").sort((a, b) => a.planned_on.localeCompare(b.planned_on)).map((r) => ({ id: r.id, title: r.title, stage: r.stage, planned_on: r.planned_on, dept: r.dept }));
    out.signoff = {
      points: SIGNOFF.map(([key, text, test]) => { const t = tally(rows.filter(test), now); return { key, label: text, done: t.done, total: t.total, checked: !!sign?.checks?.[key] }; }),
      owner_name: sign?.owner_name || "", principal_name: sign?.principal_name || "", skilido_name: sign?.skilido_name || "", signed_on: sign?.signed_on || null,
      files: sign ? (await filesOf(q, "signoff", [sign.id]))[sign.id] || [] : [],
    };
  }
  return out;
}

/** The eight points are ticked through the year; signing needs all of them, the three names and the signed copy. */
export async function saveSignoff(c: Ctx, b: Row) {
  if (!boss(c.me)) throw denied("The CEO or the Head of Operations records the year-end sign-off.");
  if (!isId(b.school_id) || !(await c.one("select 1 from school where id=$1", [b.school_id]))) throw bad("Choose a school.");
  const year = readYear(b.year), was = await c.one("select * from year_signoff where school_id=$1 and year=$2 for update", [b.school_id, year]);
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
fileReaders.signoff = async (q, me, f) => { const r = await q.one("select school_id from year_signoff where id=$1", [f.ref_id]); if (!r) return false; const s = sees(me); return boss(me) || me.depts.includes("OPS") || !!(await q.one(`select 1 from school s where s.id=$1 and (s.cs_id=$2 or s.owner_id=$2)`, [r.school_id, me.id])); };
