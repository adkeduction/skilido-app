import { filesOf } from "./files.ts";
// Create, read, change and move any record declared in kinds.ts.
import { KINDS, AREA, doneStages, stageOf, type Kind, type Field } from "./kinds.ts";
import { versionsOf } from "./content.ts";
import { allSteps, FIELDS, fieldSql, marketingOnly, schoolView, stepSql } from "./schoolaccess.ts";
import { scopeSql, canCreate, canEdit, manages, hide, mayAdvance, pickSql, queue, works } from "./scope.ts";
import { audit, ceoId, headOf, loadMe, names, nextKey, notify, type Ctx, type Me } from "./ctx.ts";
import type { Q, Row } from "./db.ts";
import { BOOKED, POST_STATUS, postDateChange } from "./marketing2.ts";
import { bad, denied, Fail, isDate, isId, missing, monthName, today, whole } from "./util.ts";

export const kindOf = (id: string): Kind => { const k = Object.hasOwn(KINDS, id) ? KINDS[id] : null; if (!k) throw missing("That kind of record doesn't exist."); return k; };
// figures worked out on read, never stored
const ON_HAND = "coalesce((select sum(m.qty) from move m where m.item_id=r.id),0)", HELD = "coalesce((select sum(n.qty) from need n where n.item_id=r.id and n.stage in ('allocated','packed')),0)";
const EXTRA: Record<string, string> = {
  item: `, ${ON_HAND}::int on_hand, (${ON_HAND}-${HELD})::int free, coalesce((select round(sum(m.qty*m.unit_cost)) from move m where m.item_id=r.id),0)::bigint as value`,
  campaign: `, ((select count(*)::int from lead l where l.campaign_id=r.id)+(select count(*)::int from deal d where d.campaign_id=r.id and not exists(select 1 from lead l where l.deal_id=d.id))) leads, (select count(*)::int from deal d where d.campaign_id=r.id and d.stage='won') won, ${BOOKED("r.id")}::bigint spent, coalesce((select sum(d.value) from deal d where d.campaign_id=r.id and d.stage='won'),0)::bigint won_value`,
  get post() { return `, ${POST_STATUS(today())} status`; } };
/** A launch's progress counts only the steps this person receives. */
function extra(me: Me, kind: string): string {
  if (kind !== "launch") return EXTRA[kind] || "";
  const mine = `s.launch_id=r.id and ${stepSql(me, "s", "r.school_id")}`, next = (c: string) => `(select s.${c} from launch_step s where ${mine} and s.done_at is null order by s.due_on, s.pos limit 1)`;
  return `, (select count(*) filter (where s.done_at is not null)::text||' of '||count(*) from launch_step s where ${mine}) progress, ${next("title")} next_step, ${next("due_on")} next_due`;
}

function value(f: Field, v: any, c: string): any {
  if (v === "" || v === undefined || v === null) { if (f.req) throw bad(`${f.label} is needed.`, c); return null; }
  const n = Number(v);
  switch (f.t) {
    case "date": if (!isDate(v)) throw bad(`${f.label} isn't a valid date.`, c); return v;
    case "month": if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) throw bad(`${f.label} should be a month.`, c); return v;
    case "bool": return v === true || v === "true";
    case "select": if (!f.o!.includes(v)) throw bad(`Choose one of the options for ${f.label}.`, c); return v;
    case "person": case "ref": if (!isId(v)) throw bad(`Choose a ${f.label.toLowerCase()} from the list.`, c); return v.toLowerCase();
    case "url": { let u; try { u = new URL(v); } catch {} if (!u || !["http:", "https:"].includes(u.protocol)) throw bad(`${f.label} should be a web address starting with https://`, c); return v; }
    case "int": case "money": case "num": case "pct":
      if (!Number.isFinite(n) || (f.t !== "num" && f.t !== "pct" && !Number.isSafeInteger(n))) throw bad(`${f.label} should be a number.`, c);
      if ((f.min != null && n < f.min) || (f.max != null && n > f.max)) throw bad(f.max != null ? `${f.label} should be between ${f.min} and ${f.max}.` : `${f.label} can't be below ${f.min}.`, c); return n;
    default: { const s = String(v).trim(); if (f.req && !s) throw bad(`${f.label} is needed.`, c); if (s.length > (f.t === "long" ? 8000 : 300)) throw bad(`${f.label} is too long.`, c); return s; }
  }
}
export async function read(c: Q, me: Me, kind: string, id: string): Promise<Row> {
  const k = kindOf(kind); if (!isId(id)) throw missing();
  const r = await c.one(`select r.*${extra(me, kind)} from ${k.table} r where r.id=$1 and ${scopeSql(me, k)}`, [id]); if (!r) throw missing(); return r;
}
/** Names for every linked id in these rows, so the screen never shows a raw id. */
export async function labels(q: Q, k: Kind, rows: Row[]): Promise<Row> {
  const by: Record<string, Set<string>> = { person: new Set() };
  for (const r of rows) { for (const p of [r.owner_id, r.created_by]) if (p) by.person.add(p); for (const [c, f] of Object.entries(k.f)) if (r[c] && (f.t === "person" || f.t === "ref")) (by[f.t === "person" ? "person" : f.ref!] ||= new Set()).add(r[c]); }
  const out: Row = {}; for (const [t, ids] of Object.entries(by)) if (ids.size) Object.assign(out, t === "person" ? await names(q, [...ids]) : Object.fromEntries((await q.q(`select id, ${KINDS[t].title} l from ${KINDS[t].table} where id=any($1::uuid[])`, [[...ids]])).map((r) => [r.id, r.l])));
  return out;
}
/** Sorting by a column the list shows. Names are sorted by what people read, and a figure someone may not see can't be sorted by either. */
const FIGURES: Record<string, string[]> = { item: ["on_hand", "free", "value"], launch: ["next_due", "next_step"] };
function orderBy(me: Me, k: Kind, c: string, down: boolean): string | null {
  const way = `${down ? "desc" : "asc"} nulls last`; if (c === "stage") return `array_position(array[${k.stages.map((s) => `'${s.id}'`).join(",")}], r.stage) ${way}`;
  if (c !== k.title && !k.list.includes(c)) return null; if (hide(me, k, { owner_id: null }).hidden?.includes(c) && k.id !== "school") return null;
  if (FIGURES[k.id]?.includes(c)) return c === "value" && hide(me, k, { value: 1 }).value === null ? null : `${c} ${way}`;
  if (k.id === "school" && FIELDS[c]) return `(case when ${fieldSql(me, c)} then r.${c} end) ${way}`;
  const f = c === "owner_id" ? { t: "person" } as Field : Object.hasOwn(k.f, c) ? k.f[c] : null; if (!f) return null;
  return f.t === "person" ? `(select lower(name) from person where id=r.${c}) ${way}` : f.t === "ref" ? `(select lower(${KINDS[f.ref!].title}) from ${KINDS[f.ref!].table} where id=r.${c}) ${way}` : f.t === "select" ? `array_position(array[${f.o!.map((x) => `'${x.replace(/'/g, "''")}'`).join(",")}], r.${c}) ${way}` : ["text", "long", "url"].includes(f.t) ? `lower(r.${c}) ${way}` : `r.${c} ${way}`;
}
export async function list(q: Q, me: Me, kind: string, o: Row = {}) {
  const k = kindOf(kind), p: any[] = [], w = [scopeSql(me, k)], add = (s: string, v: any) => { p.push(v); w.push(s.replaceAll("?", `$${p.length}`)); };
  if (o.owner) { if (!isId(o.owner)) throw bad("Unknown person."); add("r.owner_id=?", o.owner); } if (o.mine) add("r.owner_id=?", me.id);
  for (const [c, f] of Object.entries(k.f)) if (o[c] && ["ref", "person", "select", "month"].includes(f.t)) { if (!["select", "month"].includes(f.t) && !isId(o[c])) throw bad("Unknown link."); add(`r.${c}=?${k.id === "school" && FIELDS[c] ? ` and ${fieldSql(me, c)}` : ""}`, o[c]); }
  if (o.cal && k.due && /^\d{4}-(0[1-9]|1[0-2])$/.test(o.cal)) { p.push(`${o.cal}-01`); w.push(`(r.${k.due} between $${p.length}::date and ($${p.length}::date + interval '1 month' - interval '1 day')::date or (r.${k.due} is null and r.closed_at is null))`); }
  if (o.q) add(`(r.${k.title} ilike ? or r.key ilike ?${k.f.school_id ? " or exists(select 1 from school sc where sc.id=r.school_id and (sc.name ilike ? or sc.city ilike ?))" : ""})`, `%${String(o.q).slice(0, 80).replace(/[%_\\]/g, "\\$&")}%`);
  // how many sit at each stage, before one stage is picked, so a list can offer them as filters
  const late = k.due ? `(count(*) filter (where r.${k.due}<'${today()}' and not(r.stage=any('{${doneStages(k).join(",")}}'))))::int` : "0", tally = await q.q(`select r.stage, count(*)::int n, ${late} late from ${k.table} r where ${w.join(" and ")} group by 1`, p), stages = Object.fromEntries(tally.map((r) => [r.stage, r.n]));
  if (o.stage) add("r.stage=any(?::text[])", String(o.stage).split(",")); if (o.open) add("not(r.stage=any(?::text[]))", doneStages(k));
  if (o.late && k.due) add(`r.${k.due}<? and not(r.stage=any('{${doneStages(k).join(",")}}'))`, today());
  const chosen = orderBy(me, k, String(o.sort || ""), o.dir === "desc"), sort = chosen ? `${chosen}, r.created_at desc` : o.sort === "new" || !k.due ? "r.created_at desc" : `r.${k.due} asc nulls last, r.created_at desc`, limit = whole(o.limit, 60, 1, 200), offset = whole(o.offset, 0, 0, 1e6), where = w.join(" and ");
  const rows = await q.q(`select r.*${extra(me, kind)} from ${k.table} r where ${where} order by ${sort}, r.id limit ${limit + 1} offset ${offset}`, p), more = rows.length > limit; if (more) rows.pop();
  const counts = o.stage || o.open || (o.late && k.due) ? Object.fromEntries((await q.q(`select r.stage, count(*)::int n from ${k.table} r where ${where} group by 1`, p)).map((r) => [r.stage, r.n])) : stages;
  return { rows: rows.map((r) => hide(me, k, r)), names: await labels(q, k, rows), counts, stages, late: tally.reduce((a, r) => a + r.late, 0), more, total: Object.values(counts).reduce((a: number, n) => a + Number(n), 0) };
}
async function checkOwner(c: Ctx, k: Kind, owner: any, current: string | null, row: Row) {
  if (owner == null || owner === current) return current;
  if (!isId(owner) || !(await c.one("select 1 from person where id=$1 and status='active'", [owner]))) throw bad("Choose an active person.", "owner_id");
  if (c.sys || c.me.ceo || owner === c.me.id || c.me.reports.includes(owner)) return owner;
  if (k.id !== "task" && owner === (await headOf(c, k.routed ? AREA[row.area] || k.dept : k.dept))) return owner;   // handing work to the responsible head is always fine
  throw bad("You can give work to yourself or your own team. To ask another department, send a request.", "owner_id");
}
async function checkRefs(c: Ctx, k: Kind, row: Row) {   // a link must point to something this person can see
  if (c.sys) return; for (const [f, d] of Object.entries(k.f)) if (d.t === "ref" && row[f]) { const x = KINDS[d.ref!]; if (!(await c.one(`select 1 from ${x.table} r where r.id=$1 and ${x.id === "school" && !c.me.heads.length ? pickSql(c.me) : x.id === "school" ? "true" : scopeSql(c.me, x)}`, [row[f]]))) { throw bad(`Choose a ${d.label.toLowerCase()} from the list.`, f); } }
}
export type Hook = (c: Ctx, r: Row, was: Row | null) => Promise<any>;
export const onStage: Record<string, Hook> = {}, onCreate: Record<string, Hook> = {}, guard: Record<string, Hook> = {}, onEdit: Record<string, Hook> = {};   // onEdit: a module's own rules on who may change what

export async function create(c: Ctx, kind: string, b: Row): Promise<Row> {
  const k = kindOf(kind); if (!c.sys && !canCreate(c.me, k)) throw denied(`You can't add ${k.label.toLowerCase()}.`);
  const row: Row = {}; for (const [f, d] of Object.entries(k.f)) { if (d.ro && !c.sys) continue; row[f] = value(d, b[f] === undefined ? d.def : b[f], f); }
  if (k.id === "adstat") { if (!row.name) row.name = `${row.platform}, ${monthName(`${row.month}-01`)}`; if (await c.one("select 1 from adstat where campaign_id=$1 and platform=$2 and month=$3", [row.campaign_id, row.platform, row.month])) throw bad("These figures are already entered. Open them to change a number.", "month"); }
  if (k.id === "need" && !row.title) row.title = `${row.qty} × ${(await c.one("select name from item where id=$1", [row.item_id]))?.name || "item"}`;
  if (k.id === "review" && !c.sys && !c.me.ceo && row.person_id === c.me.id) row.manager_note = row.agreed = null;
  const stage = k.id === "need" && !(c.sys && b.stage) ? (c.sys || c.me.ceo || c.me.heads.includes("LOGI") ? "needed" : "asked") : b.stage && !CHECKED.has(k.id) && k.stages.some((s) => s.id === b.stage && !s.sys && !s.done && !s.needs) ? b.stage : c.sys && b.stage ? b.stage : k.stages[0].id;
  const home = c.sys || k.id === "task" || (c.me.depts.includes(k.dept) && !k.routed) || has(k.editors, c.me.depts) ? c.me.id : await headOf(c, k.id === "school" ? "SALES" : k.routed ? AREA[row.area] : k.dept);
  const inside = c.sys || c.me.ceo || k.id === "task" || c.me.depts.includes(k.routed ? AREA[row.area] : k.dept) || has(k.editors, c.me.depts);
  const owner = inside ? (await checkOwner(c, k, b.owner_id, home, row)) ?? home : home; await checkRefs(c, k, row);
  const cols = Object.keys(row), r = (await c.one(`insert into ${k.table}(key,stage,owner_id,created_by,sample,${cols.join(",")}) values($1,$2,$3,$4,$5,${cols.map((_, i) => `$${i + 6}`).join(",")}) returning *`, [await nextKey(c, k.pre), stage, owner, c.sys ? null : c.me.id, c.sample, ...cols.map((x) => row[x])]))!;
  await audit(c, "added", kind, r.id, r[k.title]); c.touched.add(kind); if (owner !== c.me.id) await notify(c, owner, `${k.one} for you: ${r[k.title]}`, { detail: c.sys ? "Raised by HQ" : `From ${c.me.name}`, href: `?r=${kind}:${r.id}`, level: "act" });
  await onCreate[kind]?.(c, r, null); return r;
}
const CHECKED = new Set(["need", "content", "candidate", "review", "lead", "quote"]);   // always start at the first stage, because later ones are checks
const has = (a: string[] | undefined, b: string[]) => !!a?.some((x) => b.includes(x));
/** What someone working a shared queue may fill in while moving a record on. Everything else stays with its owner and head. */
const ONWARD: Record<string, string[]> = { need: ["carrier", "tracking", "ship_cost", "received_by", "good_qty"], lead: ["city", "contact_name", "phone", "email", "reason", "next_on"] };
export async function update(c: Ctx, kind: string, id: string, b: Row, moving = false): Promise<Row> {
  const k = kindOf(kind), was = c.sys ? await c.one(`select * from ${k.table} where id=$1 for update`, [id]) : await read(c, c.me, kind, id); if (!was) throw missing();
  if (!c.sys && !canEdit(c.me, k, was) && !(moving && queue(c.me, k, was) && Object.keys(b).every((f) => f === "rev" || ONWARD[k.id]?.includes(f)))) throw denied("You can see this but not change it.");
  if (!c.sys && b.owner_id !== undefined && b.owner_id !== was.owner_id && !works(c.me, k, was)) throw denied("You asked for this, so the person doing it decides who takes it.");
  if (b.rev != null && Number(b.rev) !== was.rev) throw new Fail(409, "Someone else changed this a moment ago. The latest version is showing now.");
  // Refused whatever the value, so a blank on screen can't wipe what is stored and a guess can't be confirmed.
  const unseen: string[] = c.sys ? [] : hide(c.me, k, was).hidden || [], blind = unseen.find((f) => b[f] !== undefined); if (blind) throw denied(`${k.f[blind].label} isn't shown to you, so you can't change it.`);
  const row: Row = {}; for (const [f, v] of Object.entries(b)) { const d = k.f[f]; if (!d || (d.ro && !c.sys)) continue; const x = value(d, v, f); if (x !== was[f]) row[f] = x; }
  if (k.id === "review" && was.stage === "shared" && ["self_note", "manager_note", "agreed"].some((f) => f in row)) throw bad("This review has been shared, so it can't be changed.");
  if (k.id === "subscription" && row.next_on) row.bill_day = null;
  if (!c.sys && k.id === "review" && !c.me.ceo && (was.person_id === c.me.id || !manages(c.me, k, was))) for (const f of Object.keys(row)) if (was.person_id === c.me.id ? f !== "self_note" : !["manager_note", "agreed"].includes(f)) throw denied("You can only write your own part of this review.");
  if (!c.sys && k.id === "candidate" && !manages(c.me, k, was) && Object.keys(row).some((f) => f !== "interview_notes")) throw denied("Interviewers can only add interview notes.");
  if (k.id === "need" && !["asked", "needed"].includes(was.stage) && (row.qty || row.item_id || row.school_id)) throw bad("This is already allocated. Cancel it and raise a new one to change what is sent.");
  if (k.id === "deal" && was.stage === "won" && ["value", "product_id", "school_id", "students"].some((f) => f in row)) throw bad("This deal is won and has been handed over, so its terms are fixed.");
  if (k.id === "post" && "on_date" in row) await postDateChange(c, was, row.on_date, b.reason);
  if (!c.sys && Object.keys(row).length) await onEdit[kind]?.(c, { ...was, ...row }, was);
  const owner = b.owner_id !== undefined ? await checkOwner(c, k, b.owner_id, was.owner_id, { ...was, ...row }) : k.routed && row.area && row.area !== was.area ? await headOf(c, AREA[row.area]) : was.owner_id;
  if (owner !== was.owner_id) row.owner_id = owner; if (!Object.keys(row).length) return was; await checkRefs(c, k, row);
  const cols = Object.keys(row), r = (await c.one(`update ${k.table} set ${cols.map((x, i) => `${x}=$${i + 3}`).join(", ")}, rev=rev+1, updated_at=hq_now() where id=$1 and rev=$2 returning *`, [id, was.rev, ...cols.map((x) => row[x])])); if (!r) throw new Fail(409, "Someone else changed this a moment ago. The latest version is showing now.");
  await audit(c, "changed", kind, id, r[k.title], Object.fromEntries(cols.map((x) => [x, [was[x], r[x]]]))); c.touched.add(kind);
  if (row.owner_id) await notify(c, owner, `${k.one} is now yours: ${r[k.title]}`, { detail: `From ${c.me.name}`, href: `?r=${kind}:${id}`, level: "act" }); return r;
}
/** A sale a person moves on the pipeline carries what happens next, and when, exactly as a logged visit does. */
export async function moveByHand(c: Ctx, kind: string, id: string, to: string, b: Row = {}): Promise<Row> {
  if (kind !== "deal" || ["won", "lost", "on_hold"].includes(to)) return move(c, kind, id, to, b);
  const r = await move(c, kind, id, to, b);
  // checked after the move so what the sale itself needs (an approved proposal, a signature) is said first; a refusal undoes the whole change
  if (!r.next_step) throw bad("Choose the next step.", "next_step");
  if (!r.next_on || r.next_on < today()) throw bad("Choose the follow-up day, from today on.", "next_on");
  if (!/^([01]\d|2[0-3]):[0-5]\d/.test(String(r.next_time || ""))) throw bad("Choose the follow-up time.", "next_time");
  // the older follow-up is replaced by this one, so it can't stay on anyone's list
  if (b.next_on) await c.q("update task set stage='done', closed_at=hq_now(), rev=rev+1 where deal_id=$1 and title like 'Follow up%' and stage<>'done'", [id]);
  return r;
}
export async function move(c: Ctx, kind: string, id: string, to: string, b: Row = {}): Promise<Row> {
  const k = kindOf(kind), s = stageOf(k, to); if (!s) throw bad("That stage doesn't exist.");
  const { rev, ...fields } = b; let was = c.sys ? (await c.one(`select * from ${k.table} where id=$1 for update`, [id]))! : await read(c, c.me, kind, id); if (!was) throw missing();
  if (!c.sys && !canEdit(c.me, k, was) && !queue(c.me, k, was)) throw denied("You can see this but not change it."); if (!c.sys && !works(c.me, k, was)) throw denied("You asked for this. The person doing it moves it on."); if (was.stage === to) return was;
  if (s.sys && !c.sys) throw bad(`HQ sets “${s.label}” by itself when the work behind it is finished.`);
  if (Object.keys(fields).length) was = await update(c, kind, id, rev == null ? fields : { ...fields, rev }, true);
  for (const f of s.needs || []) if (was[f] == null || was[f] === "") throw bad(`${k.f[f].label} is needed before “${s.label}”.`, f);
  if (guard[kind]) await guard[kind](c, { ...was, stage: to }, was);
  const r = await c.one(`update ${k.table} set stage=$2, closed_at=${s.done ? "coalesce(closed_at,hq_now())" : "null"}, rev=rev+1, updated_at=hq_now() where id=$1 and stage=$3 returning *`, [id, to, was.stage]); if (!r) throw new Fail(409, "Someone else moved this a moment ago.");
  await audit(c, "moved", kind, id, r[k.title], { from: stageOf(k, was.stage).label, to: s.label }); c.touched.add(kind);
  await onStage[kind]?.(c, r, was); if (s.done && r.created_by && r.created_by !== r.owner_id) await notify(c, r.created_by, `${s.label}: ${r[k.title]}`, { href: `?r=${kind}:${id}` });
  return (await c.one(`select * from ${k.table} where id=$1`, [id]))!;
}
export async function open(q: Q, me: Me, kind: string, id: string) {
  const k = kindOf(kind), r = await read(q, me, kind, id), edit = canEdit(me, k, r);
  // A school's comments and history go with the view of the school; Marketing follows a deal without what was said about it.
  const view = kind === "school" ? schoolView(me, r) : null, told = !view || view.parts.has("history"), mktDeal = kind === "deal" && r.owner_id !== me.id && marketingOnly(me);
  const notes = told ? await q.q("select n.*, p.name author from note n join person p on p.id=n.author_id where n.kind=$1 and n.record_id=$2 and ($3::uuid is null or n.author_id=$3) order by n.at", [kind, id, mktDeal ? me.id : null]) : [];
  const hidden = (k.id === "review" && r.person_id === me.id && !me.ceo) || (kind === "launch" && !allSteps(me)) || JSON.stringify(hide(me, k, r)) !== JSON.stringify(r);
  const history = told ? await q.q(`select a.id, a.at, a.action, ${hidden ? "null::jsonb" : "a.detail"} detail, p.name actor from audit a left join person p on p.id=a.actor_id where a.record_id=$1 order by a.id desc limit 40`, [id]) : [];
  return { row: hide(me, k, r), names: await labels(q, k, [r]), notes, history, can: { edit, move: (edit || queue(me, k, r)) && works(me, k, r) && (k.id !== "candidate" && k.id !== "review" && k.id !== "need" ? true : mayAdvance(me, k, r)), next: mayAdvance(me, k, r), assign: manages(me, k, r), note: told }, steps: kind === "launch" ? await q.q(`select s.*, p.name owner from launch_step s left join person p on p.id=s.owner_id where launch_id=$1 and ${stepSql(me, "s", "(select school_id from launch where id=s.launch_id)")} order by pos`, [id]) : undefined,
    versions: kind === "content" ? await versionsOf(q, id) : undefined,
    proof: kind === "visit" ? (await filesOf(q, "visit", [id]))[id] || [] : undefined,
    moves: kind === "item" ? (await q.q("select m.*, s.name school, p.name by_name from move m left join school s on s.id=m.school_id left join person p on p.id=m.by_id where item_id=$1 order by m.id desc limit 30", [id])).map((m) => (hide(me, k, r).value === null ? { ...m, unit_cost: null } : m)) : undefined };
}
export async function addNote(c: Ctx, kind: string, id: string, body: string) {
  const r = await read(c, c.me, kind, id), k = kindOf(kind), t = String(body || "").trim(); if (!t || t.length > 4000) throw bad("Write a comment of up to 4,000 characters.", "body");
  if (!(await c.one(`select 1 from ${k.table} r where r.id=$1 and ${scopeSql(c.me, k, "r", false)}`, [id]))) throw denied("You can see this but not comment on it.");
  if (kind === "school" && !schoolView(c.me, r).parts.has("history")) throw denied("School comments are for Sales and Operations.");
  await c.q("insert into note(kind,record_id,author_id,body) values($1,$2,$3,$4)", [kind, id, c.me.id, t]); c.touched.add(kind);
  for (const p of new Set([r.owner_id, r.created_by])) {   // the words go only to someone who may read them on the record
    const them = p && ["school", "deal"].includes(kind) ? await loadMe(c, p) : null;
    if (them && kind === "school" && !schoolView(them, r).parts.has("history")) continue;
    await notify(c, p, `${c.me.name} commented on ${r[k.title]}`, { detail: them && kind === "deal" && p !== r.owner_id && marketingOnly(them) ? "" : t.slice(0, 140), href: `?r=${kind}:${id}` });
  }
}
export const whoIsCeo = ceoId;
