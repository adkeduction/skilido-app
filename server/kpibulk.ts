// The CEO's targets for every department head at once: read a sheet, show what was understood, save the lot together.
import { audit, type Ctx, type Me } from "./ctx.ts"; import type { Q, Row } from "./db.ts"; import { sheet } from "./sheet.ts"; import { METRICS, setKpi } from "./people.ts"; import { addEntry, amountOf, metricOf } from "./plan.ts"; import { Fail, bad, denied, isId, monthEnd, today } from "./util.ts";
const only = (me: Me) => { if (!me.ceo) throw denied("The CEO sets these targets."); };
const norm = (s: unknown) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export async function kpiBoard(q: Q, me: Me) {
  only(me);
  const depts = await q.q("select d.code, d.name, h.id head_id, h.name head from department d left join person h on h.id=d.head_id and h.status='active' where d.code<>'LEAD' order by d.pos");
  const people = await q.q("select id, name, depts from person where status='active' order by name");
  const current = await q.q("select person_id, metric, period, target from kpi where ended_at is null");
  return { depts: depts.map((d) => { const team = people.filter((p) => p.depts.includes(d.code) || p.id === d.head_id), ids = new Set(team.map((p) => p.id)), metrics = METRICS.filter((m) => m.dept === d.code || m.dept === "*"), may = new Set(metrics.map((m) => m.id));
    return { code: d.code as string, name: d.name as string, head_id: (d.head_id || null) as string | null, head: (d.head || null) as string | null, people: team.map((p) => ({ id: p.id as string, name: p.name as string })), metrics: metrics.map(({ id, label, unit }) => ({ id, label, unit })),
      current: current.filter((k) => ids.has(k.person_id) && may.has(k.metric) && (METRICS.find((m) => m.id === k.metric)!.dept !== "*" || k.person_id === d.head_id)).map((k) => ({ person_id: k.person_id as string, metric: k.metric as string, period: k.period as string, target: Number(k.target) })) }; }) };
}
const HEAD: [string, RegExp][] = [["dept", /depart|^team$|vertical/], ["person", /responsib|head|owner|assigned|person|employee|^name$|^who$/], ["metric", /\bkpi\b|metric|measure(?!d)|indicator|^goal$/], ["target", /target|\bqty\b|number|value/], ["period", /measured|frequency|period|how often|every/]];
/** Reads a sheet of targets. Nothing is saved. Rows with no target are left out, so the filled-in template can be uploaded as it is. */
export async function readKpis(q: Q, me: Me, file: Buffer) {
  const board = await kpiBoard(q, me); if (!file.length) throw bad("That file is empty.", "format"); const g = sheet(file);
  let at = -1; const col: Record<string, number> = {};
  for (let i = 0; i < Math.min(g.length, 15) && at < 0; i++) { g[i].forEach((c, j) => { const h = norm(c), m = h && HEAD.find(([k, re]) => col[k] == null && re.test(h)); if (m) col[m[0]] = j; }); if (col.target != null && col.metric != null) at = i; else for (const k of Object.keys(col)) delete col[k]; }
  if (at < 0) throw bad("HQ needs a KPI column and a Target column. Download the template and fill in the targets.", "format");
  let last: (typeof board.depts)[number] | undefined, skipped = 0; const rows: Row[] = [];
  for (const [i, r] of g.slice(at + 1).entries()) {
    const x = (k: string) => (col[k] == null ? "" : (r[col[k]] || "").trim()); if (!r.some(Boolean)) continue;
    const dn = norm(x("dept")), who = norm(x("person")), named = dn ? board.depts.find((d) => norm(d.name) === dn || d.code.toLowerCase() === dn || norm(d.name).startsWith(dn)) : undefined;
    const fits = (p: { name: string }) => norm(p.name) === who || norm(p.name).split(" ")[0] === who;
    const dept = named || (dn ? undefined : (who ? board.depts.find((d) => d.people.some((p) => p.id === d.head_id && fits(p))) || board.depts.find((d) => d.people.some(fits)) : undefined) || last);
    if (named || (!dn && dept)) last = dept;
    const label = x("metric"), raw = x("target"); if (!label || !raw) { skipped++; continue; }
    const person = dept && who ? dept.people.find(fits) : undefined, m = dept ? metricOf(label, dept.code) : null, a = amountOf(raw), per = norm(x("period"));
    const problem = !dept ? `No department called "${x("dept") || x("person") || "(blank)"}"` : who && !person ? `"${x("person")}" isn't in ${dept.name}` : !who && !dept.head_id ? `${dept.name} has no head. Name someone` : !a || !(a.n > 0) ? `"${raw}" isn't a number above zero` : "";
    rows.push({ n: at + i + 2, dept: dept?.code || null, person_id: person?.id || dept?.head_id || null, metric: m?.id || null, label: m?.label || label.slice(0, 200), target: a ? (m?.unit === "money" ? Math.round(a.n * 100) : a.n) : null, period: /week/.test(per) ? "week" : /quarter/.test(per) ? "quarter" : /year|annual/.test(per) ? "year" : "month", problem });
    if (rows.length > 300) throw bad("Upload up to 300 targets at a time.", "format");
  }
  if (!rows.length) throw bad("No row has both a KPI and a target.", "format");
  return { rows, skipped };
}
/** All of them or none. A target that has not changed is left alone, so nobody is told about it twice. A KPI HQ doesn't measure becomes a task with that target, due at the end of the month. */
export async function saveKpis(c: Ctx, b: Row) {
  only(c.me); if (!Array.isArray(b.rows) || !b.rows.length || b.rows.length > 300 || b.rows.some((r: unknown) => !r || typeof r !== "object")) throw bad("There is nothing to save.");
  const board = await kpiBoard(c, c.me), seen = new Set<string>(), due = monthEnd(today()); let set = 0, tasks = 0, same = 0;
  for (const [i, r] of (b.rows as Row[]).entries()) {
    const d = board.depts.find((x) => x.code === r.dept), p = d?.people.find((x) => x.id === r.person_id), m = d?.metrics.find((x) => x.id === r.metric), t = Number(r.target), label = String(r.label || "").trim().slice(0, 200), name = `${d?.name || "Row " + (i + 1)}, ${m?.label || label || "no KPI"}`;
    if (!d || !p) throw bad(`${name}: choose who it is for.`); if (!m && !label) throw bad(`${name}: choose what to measure.`); if (!(t > 0) || !Number.isFinite(t)) throw bad(`${name}: enter a target above zero.`);
    const key = `${p.id}|${m?.id || norm(label)}|${r.period}`; if (seen.has(key)) throw bad(`${name}: the same target is there twice for ${p.name}.`); seen.add(key);
    try {
      if (m) { if (await c.one("select 1 from kpi where person_id=$1 and metric=$2 and period=$3 and ended_at is null and target=$4", [p.id, m.id, r.period, t])) { same++; continue; } await setKpi(c, { person_id: p.id, metric: m.id, period: r.period, target: t }); set++; }
      else {
        const old = await c.one("select id, target, state from plan_entry where dept=$1 and lower(title)=lower($2) and due_on=$3 and $4=any(owners) and state<>'cancelled'", [d.code, label, due, p.id]);
        if (!old) { await addEntry(c, d.code, { title: label, kind: "task", on_date: due, owners: [p.id], target: t }); tasks++; }
        else if (Number(old.target) !== t && ["planned", "started"].includes(old.state)) { await c.q("update plan_entry set target=$2 where id=$1", [old.id, t]); await audit(c, "changed a KPI target", "plan_entry", old.id, label, { was: Number(old.target), target: t }); c.touched.add("plan"); tasks++; }
        else same++;
      }
    } catch (e) { if (e instanceof Fail) throw new Fail(e.status, `${name}: ${e.message}`); throw e; }
  }
  return { set, tasks, same };
}
