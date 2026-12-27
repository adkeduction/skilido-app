// Each school year's service calendar: the Head of Operations changes it on screen or from a spreadsheet, then brings schools already planned up to date.
// A year with no calendar of its own shows the nearest earlier one, and gets its own copy the first time it is changed or a school is planned for it.
import { ANY, CALENDAR, MONTHS, holds, label, monthName, readYear, slots, yearNow } from "./calendar.ts";
import { audit, headOf, nextKey, notify, type Ctx, type Me } from "./ctx.ts";
import { DEPT_CODES, boss, fits, keep, makePlan, planOn } from "./delivery.ts";
import type { Q, Row } from "./db.ts";
import { sheet } from "./sheet.ts";
import { Fail, bad, denied, today } from "./util.ts";

const MOST = 200;
const REVIEW_KINDS = ["Review", "Feedback", "Report", "Renewal"];
const HEAD = ["Service", "Work", "Department", "From month", "To month", "Every month", "Days after go-live", "Programme", "Shows in", "Needs proof", "Waits for", "Ref"];
const STEP_NAME: Record<string, string> = { delivery: "Service delivery", reviews: "Reviews" };

const mayChange = (me: Me) => { if (!boss(me)) throw denied("Only the CEO or the Head of Operations changes the service calendar."); };
/** Earlier years are closed. */
const openYear = (v: unknown) => { const y = readYear(v), now = yearNow(today()); if (y !== now && y !== now + 1) throw bad("Only this school year and the next can be changed."); return y; };

// ── Reading a year ─────────────────────────────────────────────────────────────
const rowsOf = (q: Q, year: number) => q.q("select * from delivery_template where year=$1::int and active order by pos, title", [year]);
/** The rows a year holds, or would be given: the latest calendar up to `upto`, else the built-in one. Writes nothing. */
async function latest(q: Q, upto: number): Promise<Row[]> {
  const from = (await q.one("select max(year) y from service_year where year<=$1::int", [upto]))?.y;
  return from ? rowsOf(q, from) : CALENDAR.map((x, pos) => ({ ...x, pos, active: true }));
}
const COLS = ["programme", "title", "kind", "dept", "start_day", "every_days", "times", "needs_proof", "pos", "code", "service", "step", "m_from", "m_to", "auto", "point", "after_code"];
const insert = (c: Ctx, year: number, x: Row) => c.q(`insert into delivery_template(year,${COLS.join(",")}) values(${[year, ...COLS].map((_, i) => `$${i + 1}`).join(",")})`, [year, ...COLS.map((k) => x[k])]);
/** The year's own calendar, copied from the earlier one the first time it is needed. */
export async function calendarFor(c: Ctx, year: number): Promise<Row[]> {
  if (await c.one("insert into service_year(year) values($1) on conflict do nothing returning year", [year])) for (const x of await latest(c, year - 1)) await insert(c, year, x);
  return rowsOf(c, year);
}
const calRows = (list: Row[]) => {
  const titles = new Map(list.map((x) => [x.code, x.title]));
  return list.map((x): Row => ({ code: x.code, service: x.service, title: x.title, dept: x.dept, programme: x.programme, from: x.m_from, to: x.m_to, monthly: x.every_days > 0, day: x.m_from == null ? x.start_day : null, step: x.step, proof: x.needs_proof, after: titles.get(x.after_code) || null }));
};
const deptList = (q: Q) => q.q("select code, name from department where code=any($1::text[]) order by pos", [DEPT_CODES]);
/** Names HQ accepts under Programme: the two programme families, any active product, and whatever the calendar already uses. */
async function programmeNames(q: Q, rows: Row[]) {
  const products = (await q.q("select name from product where stage='active' order by name")).map((r) => r.name as string);
  const offered = [...new Set([ANY, "3L", "LEAP", ...products.filter((n) => !/^(3l|leap)/i.test(n)), ...rows.map((r) => r.programme)])];
  return { offered, known: new Map([...products, ...offered].map((n) => [n.toLowerCase(), n])) };
}

const when = (r: Row) => {
  if (r.from == null) return r.day == null ? "No date" : `${r.day} ${r.day === 1 ? "day" : "days"} after go-live`;
  const name = (m: number) => MONTHS[m + 1][1], span = r.from === r.to ? name(r.from) : `${name(r.from)} to ${name(r.to)}`;
  return r.monthly ? `Every month, ${span}` : span;
};
/** The download. Uploading it unchanged changes nothing. */
function asSheet(year: number, rows: Row[], depts: Row[]) {
  const dept = new Map(depts.map((d) => [d.code, d.name])), month = (m: number | null) => (m == null ? "" : MONTHS[m + 1][1]), yes = (v: boolean) => (v ? "Yes" : "No");
  return { name: `skilido-calendar-${year}-${String((year + 1) % 100).padStart(2, "0")}`, head: HEAD,
    rows: rows.map((r) => [r.service, r.title, dept.get(r.dept) || r.dept, month(r.from), month(r.to), yes(r.monthly), r.day == null ? "" : String(r.day), r.programme, STEP_NAME[r.step], yes(r.proof), r.after || "", r.code] as string[]) };
}

export async function readCalendar(q: Q, me: Me, wanted?: string) {
  if (!boss(me) && !me.depts.includes("OPS") && !me.heads.length) throw denied();
  const now = yearNow(today()), year = wanted ? readYear(wanted) : now;
  const own = await q.one("select rev, applied from service_year where year=$1::int", [year]), rows = calRows(await latest(q, year)), depts = await deptList(q);
  const planned = (await q.one("select count(distinct d.school_id)::int n from delivery d join delivery_template t on t.id=d.template_id where d.year=$1::int and t.year=$1::int", [year]))!.n;
  return { year, label: label(year), years: [now, now + 1].map((y) => ({ year: y, label: label(y) })), own: !!own, rev: own?.rev || 0, rows, programmes: (await programmeNames(q, rows)).offered, depts,
    planned, behind: !!own && own.applied < own.rev && planned > 0, auto: await planOn(q), sheet: asSheet(year, rows, depts), can: { manage: boss(me) && (year === now || year === now + 1) } };
}

// ── One check for the form and the upload ──────────────────────────────────────
type Known = { depts: Row[]; programmes: Map<string, string>; /** The calendar as it stands. */ was: Row[] };
const text = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
const low = (v: unknown) => text(v, 160).toLowerCase();
const DEPT_ALIAS: Record<string, string> = { "l&d": "LND", learning: "LND", "learning and development": "LND", logistics: "LOGI", tech: "TECH", hr: "HR" };
const deptOf = (v: string, depts: Row[]) => { const x = v.toLowerCase(); return depts.find((d) => d.code.toLowerCase() === x || d.name.toLowerCase() === x)?.code || (Object.hasOwn(DEPT_ALIAS, x) ? DEPT_ALIAS[x] : null); };
const blank = (v: unknown) => v == null || v === "";
const whole = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;

/** Cleans every row and says the first thing wrong with each. `after` comes back as the position of the row it waits for. */
function vet(input: Row[], known: Known) {
  const seen = new Set<string>(), out = input.map((r) => {
    const title = text(r.title, 160), service = text(r.service, 80), rawDept = text(r.dept, 80), dept = deptOf(rawDept, known.depts), rawProgramme = text(r.programme, 80) || ANY, programme = known.programmes.get(rawProgramme.toLowerCase());
    const from = blank(r.from) ? null : r.from, to = blank(r.to) ? from : r.to, day = blank(r.day) ? null : r.day, monthly = r.monthly ?? false, proof = r.proof ?? !monthly, step = r.step || "delivery";
    const month = (v: unknown) => (whole(v, -1, 10) ? null : `“${text(v, 40)}” is not a month. Use May to April.`);
    let problem = !title ? "Add a name for this work." : !service ? "Add the service this belongs to." : !dept ? (rawDept ? `“${rawDept}” is not a department.` : "Choose a department.") : "";
    problem ||= (from != null && month(from)) || (from != null && month(to)) || (from == null && day == null ? "Choose a month, or days after go-live." : from != null && day != null ? "Use a month or days after go-live, not both." : "")
      || (from != null && to! < from ? "It ends before it starts. The school year runs from May to April." : "") || (day != null && !whole(day, 0, 365) ? "Days after go-live must be a whole number from 0 to 365." : "")
      || (!programme ? `“${rawProgramme}” is not a programme HQ knows.` : "") || (typeof monthly !== "boolean" ? "Write Yes or No under Every month." : typeof proof !== "boolean" ? "Write Yes or No under Needs proof." : "")
      || (monthly && from == null ? "Use a month or days after go-live, not both." : "") || (step !== "delivery" && step !== "reviews" ? "Shows in must be Service delivery or Reviews." : "");
    problem ||= seen.has(title.toLowerCase()) ? "Another row has the same name. Give each piece of work its own name." : ""; seen.add(title.toLowerCase());
    const okFrom = whole(from, -1, 10) ? (from as number) : null;
    const x: Row = { code: text(r.code, 40) || null, service, title, dept: dept || rawDept, programme: programme || rawProgramme, from: okFrom, to: okFrom != null && whole(to, -1, 10) ? to : null, monthly: monthly === true && okFrom != null,
      day: whole(day, 0, 365) ? day : null, step: step === "reviews" ? "reviews" : "delivery", proof: proof === true, after: text(r.after, 160) || null };
    return { x, problem, after: null as number | null };
  });
  const byTitle = new Map<string, number>(), byCode = new Map<string, number>();
  out.forEach((o, i) => { if (!byTitle.has(o.x.title.toLowerCase())) byTitle.set(o.x.title.toLowerCase(), i); if (o.x.code && !byCode.has(o.x.code)) byCode.set(o.x.code, i); });
  for (const o of out) {
    if (!o.x.after) continue;
    const named = byTitle.get(o.x.after.toLowerCase()), before = known.was.find((w) => w.title.toLowerCase() === o.x.after.toLowerCase());
    if (named != null) o.after = named;
    else if (before) o.after = byCode.get(before.code) ?? null;   // renamed: follow it. Being removed: nothing left to wait for
    else o.problem ||= `“${o.x.after}” is not in this calendar, so this can't wait for it.`;
  }
  out.forEach((o, i) => { const trail = new Set<number>(); for (let at = o.after; at != null && !trail.has(at); at = out[at].after) { trail.add(at); if (at === i) { o.problem ||= "This waits for itself, directly or through other work."; break; } } });
  return out;
}

// ── Saving ─────────────────────────────────────────────────────────────────────
const stored = (x: Row, was: Row | undefined, after_code: string) => {
  let kind = was ? was.kind : x.step === "reviews" ? "Review" : "Milestone";
  if (was && was.step !== x.step && REVIEW_KINDS.includes(kind) !== (x.step === "reviews")) kind = x.step === "reviews" ? "Review" : "Milestone";
  return { service: x.service, title: x.title, dept: x.dept, programme: x.programme, m_from: x.from, m_to: x.to, every_days: x.monthly ? 30 : 0, times: 1, start_day: x.day ?? 0, step: x.step, needs_proof: x.proof, after_code, kind, auto: was?.auto || "", point: was?.point || "" };
};
const SAME = ["service", "title", "dept", "programme", "m_from", "m_to", "step", "needs_proof", "after_code"];
const differs = (a: Row, b: Row) => SAME.some((k) => (a[k] ?? null) !== (b[k] ?? null)) || a.every_days > 0 !== b.every_days > 0 || (b.m_from == null && a.start_day !== b.start_day);

export async function saveCalendar(c: Ctx, b: Row) {
  mayChange(c.me);
  const year = openYear(b.year), lock = () => c.one("select rev from service_year where year=$1::int for update", [year]);
  const stale = () => new Fail(409, "Someone else changed this calendar. Look at it again, then make your change."), own = await lock();
  if (b.rev !== (own?.rev ?? 0)) throw stale();
  if (!Array.isArray(b.rows) || !b.rows.length) throw bad("Keep at least one piece of work in the calendar.");
  if (b.rows.length > MOST) throw bad(`Keep the calendar to ${MOST} pieces of work.`);
  const was = await latest(c, year), input: Row[] = b.rows.map((r: unknown) => (r && typeof r === "object" ? r : {}));
  if (b.keep_missing === true) { const sent = new Set(input.map((r) => r.code)); input.push(...calRows(was).filter((r) => !sent.has(r.code))); }
  if (input.length > MOST) throw bad(`Keep the calendar to ${MOST} pieces of work.`);
  const rows = vet(input, { depts: await deptList(c), programmes: (await programmeNames(c, was)).known, was });
  const wrong = rows.findIndex((o) => o.problem);
  if (wrong >= 0) throw new Fail(400, `${rows[wrong].x.title || `Row ${wrong + 1}`}: ${rows[wrong].problem}`, `rows.${wrong}`);

  // a code follows its work between years, so work coming back keeps its kind, automatic tick and sign-off point
  const now = new Map(was.map((x) => [x.code, x])), others = [...CALENDAR, ...await c.q("select * from delivery_template where year is not null and code=any($1::text[]) order by (year=$2::int), year", [rows.map((o) => o.x.code).filter(Boolean), year])];
  const before = new Map<string, Row>([...others, ...was].map((x: Row) => [x.code, x])), used = new Set<string>();
  const codes = rows.map((o): string | null => { const k = o.x.code; if (!k || !before.has(k) || used.has(k)) return null; used.add(k); return k; });
  let changed = 0, added = 0;
  rows.forEach((o, i) => {
    const at = codes[i] ? now.get(codes[i]!) : undefined;
    if (!at) added++;
    else if ((o.after != null && !codes[o.after]) || differs(stored(o.x, at, o.after == null ? "" : codes[o.after]!), at)) changed++;
  });
  const removed = was.filter((x) => !used.has(x.code)).length;
  if (!changed && !added && !removed) return { rev: own?.rev ?? 0, changed, added, removed };

  if (!own) { await calendarFor(c, year); if ((await lock())!.rev !== 0) throw stale(); }
  const fresh = new Set<number>();
  for (let i = 0; i < rows.length; i++) if (!codes[i]) { codes[i] = await nextKey(c, "W"); fresh.add(i); }
  let pos = Math.max(0, ...was.map((x) => x.pos));
  for (const [i, o] of rows.entries()) {
    const code = codes[i]!, was1 = fresh.has(i) ? undefined : before.get(code), v: Row = stored(o.x, was1, o.after == null ? "" : codes[o.after]!), keys = Object.keys(v), place = now.get(code)?.pos ?? ++pos;
    const there = await c.one(`update delivery_template set active=true, pos=$3, ${keys.map((k, n) => `${k}=$${n + 4}`).join(", ")} where year=$1::int and code=$2 returning id`, [year, code, place, ...keys.map((k) => v[k])]);
    if (!there) await insert(c, year, { ...v, code, pos: place });
  }
  await c.q("update delivery_template set active=false where year=$1::int and active and code<>all($2::text[])", [year, codes]);
  // with no school planned there is nothing to bring up to date
  const r = (await c.one("update service_year set rev=rev+1, applied=case when exists(select 1 from delivery d join delivery_template t on t.id=d.template_id where d.year=$1::int and t.year=$1::int) then applied else rev+1 end, changed_at=hq_now(), changed_by=$2::uuid where year=$1::int returning rev", [year, c.me.id]))!;
  await audit(c, "changed", null, null, `Service calendar ${label(year)}`, { changed, added, removed });
  c.touched.add("setting");
  return { rev: r.rev, changed, added, removed };
}

// ── Reading a spreadsheet ──────────────────────────────────────────────────────
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const HEADINGS: Record<string, string> = { service: "service", work: "title", activity: "title", task: "title", department: "dept", "from month": "from", month: "from", from: "from", "to month": "to", until: "to", to: "to", "every month": "monthly",
  "days after go live": "day", programme: "programme", "shows in": "step", "needs proof": "proof", "waits for": "after", ref: "code", "ref do not change": "code" };
/** May is -1, June 0 and April 10. Anything else comes back as written, so the row check can quote it. */
function readMonthName(t: string): number | string {
  let n = 0; const word = /^([a-z]{3,})\.?(?:[\s,-]+\d{4})?$/i.exec(t)?.[1].toLowerCase();
  if (word) n = MONTHS.findIndex(([, name]) => name.toLowerCase().startsWith(word)) + 1;   // 1 = May
  else if (/^\d{5}(\.\d+)?$/.test(t) && +t >= 40000 && +t <= 60000) n = ((new Date(Date.UTC(1899, 11, 30) + Math.floor(+t) * 864e5).getUTCMonth() + 8) % 12) + 1;   // an Excel date
  return n ? n - 2 : t;
}
const yesNo = (t: string) => (/^(yes|y)$/i.test(t) ? true : /^(no|n)$/i.test(t) ? false : t);

export async function readFile(q: Q, me: Me, wanted: string | undefined, file: Buffer) {
  mayChange(me);
  const year = openYear(wanted), wrongFile = (m: string) => bad(m, "format");
  if (!file.length) throw wrongFile("That file is empty.");
  if (file.subarray(0, 4).toString("latin1") === "%PDF") throw wrongFile("HQ can't read a PDF. Download the calendar, change it in Excel and upload that file.");
  const g = sheet(file); if (!g.length) throw wrongFile("That file is empty.");
  let at = -1, col: Record<string, number> = {};
  for (let i = 0; i < Math.min(g.length, 15) && at < 0; i++) {
    col = {}; g[i].forEach((cell, j) => { const h = norm(cell || ""); if (Object.hasOwn(HEADINGS, h)) col[HEADINGS[h]] ??= j; });
    if (col.title != null && col.dept != null) at = i;
  }
  if (at < 0) throw wrongFile("HQ couldn't find the Work and Department columns. Download the calendar and use that file.");
  if (col.from == null && col.day == null) throw wrongFile("HQ couldn't find the From month column. Download the calendar and use that file.");
  const body = g.slice(at + 1);
  if (!body.length) throw wrongFile("There is no work in that file.");
  if (body.length > MOST) throw wrongFile(`Keep the calendar to ${MOST} pieces of work.`);
  // undefined: the file has no such column. csv() on screen puts ' before a cell that looks like a formula
  const cell = (r: string[], k: string) => { if (col[k] == null) return undefined; const t = (r[col[k]] || "").trim(); return /^'[=+\-@\t]/.test(t) ? t.slice(1).trim() : t; };

  const was = await latest(q, year), cur = calRows(was), byCode = new Map(cur.map((r) => [r.code, r])), byName = new Map(cur.map((r) => [r.title.toLowerCase(), r]));
  const elsewhere = new Set<string>([...CALENDAR.map((x) => x.code), ...(await q.q("select distinct code from delivery_template where year is not null")).map((r) => r.code)]);
  const taken = new Set<string>(), found: (Row | undefined)[] = [], revived: (string | null)[] = [];
  body.forEach((r, i) => { const ref = cell(r, "code") || ""; if (ref && !taken.has(ref)) { if (byCode.has(ref)) { found[i] = byCode.get(ref); taken.add(ref); } else if (elsewhere.has(ref)) revived[i] = ref; } });
  body.forEach((r, i) => { if (found[i]) return; const m = byName.get((cell(r, "title") || "").slice(0, 160).toLowerCase()); if (m && !taken.has(m.code)) { found[i] = m; taken.add(m.code); } else if (revived[i]) { if (taken.has(revived[i]!)) revived[i] = null; else taken.add(revived[i]!); } });

  let above = "";
  const input = body.map((r, i) => {
    const m = found[i], has = (k: string) => col[k] != null, written = cell(r, "service");
    const service = written === undefined ? m?.service || above : written || above; above = service;
    const from = !has("from") ? m?.from ?? null : cell(r, "from") ? readMonthName(cell(r, "from")!) : null, day = !has("day") ? m?.day ?? null : !cell(r, "day") ? null : /^\d+$/.test(cell(r, "day")!) ? Number(cell(r, "day")) : cell(r, "day");
    // with no To column, work that runs over several months keeps its end; a single month moves with From
    const to = !has("to") ? (from == null ? null : m && m.from !== m.to ? m.to : from) : cell(r, "to") ? readMonthName(cell(r, "to")!) : from;
    const monthly = !has("monthly") ? m?.monthly ?? false : cell(r, "monthly") ? yesNo(cell(r, "monthly")!) : false;
    return { code: m?.code || revived[i] || null, service, title: cell(r, "title"), dept: cell(r, "dept"), from, to, day, monthly,
      programme: !has("programme") ? m?.programme ?? ANY : cell(r, "programme") || ANY,
      step: !has("step") ? m?.step ?? "delivery" : !cell(r, "step") ? "delivery" : norm(cell(r, "step")!) === "reviews" ? "reviews" : norm(cell(r, "step")!) === "service delivery" ? "delivery" : cell(r, "step"),
      proof: !has("proof") ? m?.proof ?? monthly !== true : cell(r, "proof") ? yesNo(cell(r, "proof")!) : monthly !== true,
      after: !has("after") ? m?.after ?? null : cell(r, "after") || null };
  });
  const depts = await deptList(q), checked = vet(input, { depts, programmes: (await programmeNames(q, was)).known, was }), deptName = (v: string) => depts.find((d) => d.code === v)?.name || v;
  const rows = checked.map((o, i) => {
    const x = o.x, m = found[i], changes: string[] = [];
    if (m) {
      const diff = (a: unknown, b: unknown) => { if (a !== b) changes.push(`${a} → ${b}`); };
      diff(m.title, x.title); diff(m.service, x.service); diff(deptName(m.dept), deptName(x.dept)); diff(m.programme, x.programme); diff(when(m), when(x)); diff(STEP_NAME[m.step], STEP_NAME[x.step]);
      if (m.proof !== x.proof) changes.push(`Needs proof: ${m.proof ? "Yes → No" : "No → Yes"}`);
      const waited = was.find((w) => w.code === was.find((y) => y.code === m.code)!.after_code), next = o.after == null ? null : checked[o.after].x;
      if ((waited?.code || null) !== (next ? next.code || "new" : null) && !(o.problem && x.after === m.after)) changes.push(`Waits for: ${m.after || "Nothing"} → ${next?.title || x.after || "Nothing"}`);
    }
    return { ...x, line: at + i + 2, status: !m ? "new" : changes.length ? "changed" : "same", changes, problem: o.problem };
  });
  const missing = cur.filter((r) => !taken.has(r.code)).map((r) => ({ code: r.code, title: r.title, service: r.service })), count = (s: string) => rows.filter((r) => r.status === s).length;
  return { rev: (await q.one("select rev from service_year where year=$1::int", [year]))?.rev || 0, rows, missing, counts: { same: count("same"), changed: count("changed"), new: count("new"), missing: missing.length, problems: rows.filter((r) => r.problem).length } };
}

// ── Bringing schools already planned up to date ────────────────────────────────
/** Only work not yet started changes. Finished, started and hand-moved work stays, and no date is set in the past. */
export async function applyCalendar(c: Ctx, b: Row) {
  mayChange(c.me);
  const year = openYear(b.year), out = { schools: 0, changed: 0, added: 0, removed: 0 }, d = today();
  if (!(await c.one("select 1 from service_year where year=$1::int for update", [year]))) return out;
  const calendar = new Map((await c.q("select * from delivery_template where year=$1::int", [year])).map((x) => [x.id, x]));
  const schools = await c.q("select id, cs_id from school where id in (select d.school_id from delivery d join delivery_template t on t.id=d.template_id where d.year=$1::int and t.year=$1::int) order by name, id", [year]);
  const gained: Record<string, number> = {}, gains = (p: string) => (gained[p] = (gained[p] || 0) + 1), head: Record<string, string> = {};
  for (const school of schools) {
    const services = await c.q("select s.id, s.stage, s.starts_on, s.ends_on, p.name product from service s join product p on p.id=s.product_id where s.school_id=$1 order by s.starts_on desc nulls last, s.created_at desc, s.id", [school.id]);
    const rows = await c.q(`select d.*, (d.note<>'' or d.delay_reason<>'' or exists(select 1 from file f where f.kind='delivery' and f.ref_id=d.id)) kept from delivery d join delivery_template t on t.id=d.template_id
      where d.school_id=$1 and d.year=$2::int and t.year=$2::int and d.stage='planned' order by d.seq, d.id for update of d`, [school.id, year]);
    const touched = new Set<string>(); let removed = 0;
    for (const r of rows) {
      const x = calendar.get(r.template_id)!, cover = services.filter((s) => fits(x.programme, s.product));
      if (!x.active || !cover.length || !holds(x as any, r.seq)) {
        if (r.kept) await c.q("update delivery set stage='skipped', done_on=$2::date where id=$1", [r.id, d]); else await c.q("delete from delivery where id=$1", [r.id]);
        removed++; continue;
      }
      const live = (s: Row) => s.stage === "active" || s.stage === "to_activate", sv = cover.find((s) => s.id === r.service_id) || cover.find(live) || cover[0];
      let { owner_id, starts_on, planned_on } = r;
      if (r.dept !== x.dept && !r.moved) owner_id = x.dept === "OPS" && school.cs_id ? school.cs_id : (head[x.dept] ||= await headOf(c, x.dept));
      if (!r.moved) {
        const start = sv.starts_on || d, slot = slots(x as any, year, { start, end: sv.ends_on || start, active: sv.stage === "active" && !!sv.starts_on }, d, true).find((s) => s.seq === r.seq);
        if (slot && (slot.due >= d || slot.due === r.planned_on)) { starts_on = slot.from; planned_on = slot.due; }
      }
      const next: Row = { title: x.every_days ? `${x.title}, ${monthName(year, r.seq - 10)}` : x.title, kind: x.kind, dept: x.dept, owner_id, service: x.service, step: x.step, needs_proof: x.needs_proof, auto: x.auto, point: x.point, starts_on, planned_on, service_id: sv.id };
      const keys = Object.keys(next); if (keys.every((k) => next[k] === r[k])) continue;
      await c.q(`update delivery set ${keys.map((k, i) => `${k}=$${i + 2}`).join(", ")} where id=$1`, [r.id, ...keys.map((k) => next[k])]);
      touched.add(r.id); if (owner_id !== r.owner_id) gains(owner_id);
    }
    const had = (await c.q("select id from delivery where school_id=$1 and year=$2::int", [school.id, year])).map((r) => r.id);
    await makePlan(c, school.id, { manual: true, year, only: year, quiet: true });
    const made = await c.q("select id, owner_id from delivery where school_id=$1 and year=$2::int and id<>all($3::uuid[])", [school.id, year, had]);
    for (const r of made) gains(r.owner_id);
    // what waits for what, for everything not yet started
    const relinked = await c.q(`update delivery d set after_id=n.waits from (select x.id, (select w.id from delivery w join delivery_template tw on tw.id=w.template_id where w.school_id=x.school_id and w.year=x.year and tw.code=t.after_code and t.after_code<>'' and w.id<>x.id order by w.seq, w.id limit 1) waits
      from delivery x join delivery_template t on t.id=x.template_id where x.school_id=$1 and x.year=$2::int and t.year=$2::int and x.stage='planned') n where d.id=n.id and d.after_id is distinct from n.waits returning d.id`, [school.id, year]);
    const fresh = new Set(made.map((r) => r.id)); for (const r of relinked) if (!fresh.has(r.id)) touched.add(r.id);
    if (touched.size || made.length || removed) out.schools++;
    out.changed += touched.size; out.added += made.length; out.removed += removed;
  }
  await c.q("update service_year set applied=rev where year=$1::int", [year]);
  for (const [p, n] of Object.entries(gained)) await notify(c, p, `${n} ${n === 1 ? "piece of school work is" : "pieces of school work are"} now yours`, { href: "/delivery" });
  if (out.schools) { await audit(c, "changed", null, null, `School plans updated from the ${label(year)} calendar`, out); c.touched.add("school"); }
  return out;
}

export async function setAuto(c: Ctx, b: Row) {
  mayChange(c.me); if (typeof b.on !== "boolean") throw bad("Choose Yes or No.");
  await keep(c, "delivery_on", b.on); await audit(c, "changed", null, null, "Automatic planning for new schools", { on: b.on }); c.touched.add("setting");
  return { ok: true };
}
