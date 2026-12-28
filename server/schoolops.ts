// One school for Operations: where it stands on the way to live, and the steps and services added or removed for that school alone.
// The school list and the school's panel both read from here, so they can never disagree. (Employee onboarding is onboard.ts.)
import { audit, headOf, notify, type Ctx, type Me } from "./ctx.ts";
import type { Q, Row } from "./db.ts";
import { yearNow } from "./calendar.ts";
import { DEPT_CODES, STEPS, boss } from "./delivery.ts";
import { KINDS, stageOf } from "./kinds.ts";
import { scopeSql } from "./scope.ts";
import { allSteps, schoolView } from "./schoolaccess.ts";
import { missingToWin } from "./srm.ts";
import { bad, days, denied, isDate, isId, missing, nice, today } from "./util.ts";

export type Track = { launch_id: string; start: string; target_on: string | null; day: number; of: number; over: number; done: number; total: number; late: number; next: { title: string; due_on: string; owner: string | null } | null; /** The step `next` speaks of, and whether HQ ticks it by itself. */ step: { id: string; auto: boolean } | null; marks: { day: number; state: "done" | "open" | "late" }[] };
const IST = (x: string) => `(${x} at time zone 'Asia/Kolkata')::date`;

/** The 30 days of one launch. `start` is the India date it began, which is day 0; a go-live target further off makes it longer. */
export function track(launch: { id: string; start: string; target_on: string | null }, steps: Row[], today: string): Track {
  const { id, start, target_on } = launch, day = Math.max(0, days(start, today)), of = Math.max(30, target_on ? days(start, target_on) : 0);
  const rows = [...steps].sort((a, b) => a.due_on.localeCompare(b.due_on) || a.pos - b.pos), late = (s: Row) => !s.done_at && s.due_on < today, next = rows.find((s) => !s.done_at);
  return { launch_id: id, start, target_on, day, of, over: Math.max(0, day - of), done: rows.filter((s) => s.done_at).length, total: rows.length, late: rows.filter(late).length,
    next: next ? { title: next.title, due_on: next.due_on, owner: next.owner ?? null } : null, step: next?.id ? { id: next.id, auto: !!next.auto } : null,
    marks: rows.map((s) => ({ day: Math.min(of, Math.max(0, days(start, s.due_on))), state: s.done_at ? "done" : late(s) ? "late" : "open" })) };
}
/** A signed deal that hasn't started: what is still missing, since when it was signed, and when the unpaid advance falls due. */
export async function waitingOf(q: Q, deal: Row) {
  const x = (await q.one(`select ${IST("coalesce((select max(at) from deal_stage_log where deal_id=$1 and to_stage='signed'), $2::timestamptz)")} since, (select due_on from invoice where deal_id=$1 and part='advance' and stage not in ('void','paid') limit 1) due_on`, [deal.id, deal.updated_at]))!;
  return { missing: await missingToWin(q, deal), since: x.since as string, due_on: (x.due_on || null) as string | null };
}
/** Where each school stands. `launches` limits which launches the reader may see; `lost` marks a prospect with nothing left open. */
export async function standings(q: Q, schools: Row[], launches = "true") {
  const d = today(), label = (stage: string) => stageOf(KINDS.deal, stage).label;
  const runs = await q.q(`select l.id, l.school_id, l.stage, l.target_on, ${IST("l.created_at")} start, ${IST("l.closed_at")} closed from launch l where l.school_id=any($1::uuid[]) and l.stage<>'stopped' and ${launches} order by l.created_at desc, l.key desc`, [schools.map((s) => s.id)]);
  const steps = await q.q("select s.launch_id, s.pos, s.title, s.due_on, s.done_at, p.name owner from launch_step s left join person p on p.id=s.owner_id where s.launch_id=any($1::uuid[])", [runs.filter((l) => l.stage === "running").map((l) => l.id)]);
  const deals = await q.q("select * from deal where school_id=any($1::uuid[]) order by updated_at desc, key desc", [schools.filter((s) => s.stage === "prospect").map((s) => s.id)]);
  const out = new Map<string, { state: "sales" | "waiting" | "onboarding" | "live" | "ended"; sale: string | null; waiting: Awaited<ReturnType<typeof waitingOf>> | null; track: Track | null; live_on: string | null; lost: boolean }>();
  for (const s of schools) {
    const mine = runs.filter((l) => l.school_id === s.id), run = mine.find((l) => l.stage === "running") as any, all = deals.filter((x) => x.school_id === s.id), open = all.filter((x) => !["won", "lost"].includes(x.stage)), signed = open.find((x) => x.stage === "signed");
    const state = s.stage === "prospect" ? (signed ? "waiting" : "sales") : s.stage === "onboarding" || s.stage === "ended" ? s.stage : "live";
    out.set(s.id, { state, sale: state === "sales" && all.length ? label((open[0] || all[0]).stage) : null, waiting: signed ? await waitingOf(q, signed) : null,
      track: run ? track(run, steps.filter((x) => x.launch_id === run.id), d) : null, live_on: mine.map((l) => l.closed).filter(Boolean).sort().at(-1) || null, lost: s.stage === "prospect" && all.length > 0 && !open.length });
  }
  return out;
}
/** The school's panel: the same answers as its row in the list. Operations sees every school's launch there, as the list does. */
export async function opsOf(q: Q, me: Me, school: Row) {
  const view = schoolView(me, school); if (!view.full && !view.parts.has("invoices")) return null;   // where onboarding stands: the whole view, Sales and Finance
  const { lost, ...s } = (await standings(q, [school], view.full ? "true" : scopeSql(me, KINDS.launch, "l"))).get(school.id)!;
  return { ...s, track: view.full || allSteps(me) ? s.track : null, can: { steps: boss(me), services: boss(me) } };   // the track names every department's steps
}

/* ───────── changes for one school */
async function theirs(c: Ctx, id: string, what: string): Promise<Row> {
  if (!boss(c.me)) throw denied(`Only the CEO or the Head of Operations changes a school's ${what}.`);
  const s = isId(id) && (await c.one("select id, name, cs_id from school where id=$1 for update", [id])); if (!s) throw missing(); return s;
}
function named(b: Row) {
  const title = String(b.title || "").trim(); if (title.length < 3 || title.length > 200) throw bad("Say what it is, in 3 to 200 characters.", "title");
  if (!DEPT_CODES.includes(b.dept)) throw bad("Choose a department.", "dept"); return { title, dept: b.dept as string };
}
export async function addStep(c: Ctx, schoolId: string, b: Row) {
  const s = await theirs(c, schoolId, "steps"), L = await c.one("select id from launch where school_id=$1 and stage='running' order by created_at desc, key desc limit 1 for update", [s.id]); if (!L) throw bad("This school isn't being onboarded.");
  const { title, dept } = named(b); if (!isDate(b.due_on) || b.due_on < today()) throw bad("Choose a date from today on.", "due_on");
  if (b.owner_id && !(isId(b.owner_id) && (await c.one("select 1 from person where id=$1 and status='active' and ($2=any(depts) or id in (select head_id from department where code=$2))", [b.owner_id, dept])))) throw bad("Choose someone from that department.", "owner_id");
  const owner = b.owner_id || (await headOf(c, dept)), r = (await c.one("insert into launch_step(launch_id,pos,dept,owner_id,title,due_on,needs_proof) values($1,(select coalesce(max(pos),-1)+1 from launch_step where launch_id=$1),$2,$3,$4,$5,$6) returning id", [L.id, dept, owner, title, b.due_on, !!b.needs_proof]))!;
  await audit(c, "added step", "launch", L.id, `${s.name}: ${title}`); c.touched.add("launch"); c.touched.add("school");
  await notify(c, owner, `${s.name}: ${title}`, { detail: `Due ${nice(b.due_on)}. Added by ${c.me.name}.`, href: `?r=launch:${L.id}`, level: "act" }); return { id: r.id as string };
}
export async function removeStep(c: Ctx, id: string) {
  if (!boss(c.me)) throw denied("Only the CEO or the Head of Operations changes a school's steps.");
  const s = isId(id) && (await c.one("select s.*, l.stage lstage, l.title launch from launch_step s join launch l on l.id=s.launch_id where s.id=$1 for update of s, l", [id])); if (!s) throw missing();
  if (s.lstage !== "running") throw bad("This launch has finished.");
  if (s.done_at) throw bad("This step is done, so it stays on record.");
  if (s.auto) throw bad("HQ ticks this step from the record behind it, so it stays.");
  if (s.last) throw bad("The final step always stays.");
  if (await c.one("select 1 from file where kind='step' and ref_id=$1 limit 1", [id])) throw bad("This step has a file on it, so it stays on record.");
  await c.q("delete from launch_step where id=$1", [id]); await c.q("update launch_step set after=array_remove(after,$2::int) where launch_id=$1", [s.launch_id, s.pos]);   // nothing is left waiting for it
  await audit(c, "removed step", "launch", s.launch_id, `${s.launch}: ${s.title}`); c.touched.add("launch"); c.touched.add("school"); return { ok: true };
}
/** One piece of work for one school, on top of its year from the calendar. */
export async function addService(c: Ctx, schoolId: string, b: Row) {
  const s = await theirs(c, schoolId, "services"), { title, dept } = named(b), step = b.step || "delivery";
  if (!isDate(b.planned_on)) throw bad("Choose a date.", "planned_on"); if (!STEPS.includes(step)) throw bad("Choose where it shows.", "step");
  const sv = await c.one("select v.id, p.name from service v join product p on p.id=v.product_id where v.school_id=$1 and v.stage in ('to_activate','active') order by v.starts_on desc nulls last, v.created_at desc, v.id limit 1", [s.id]); if (!sv) throw bad("This school has no programme yet.");
  if (b.owner_id && !(isId(b.owner_id) && (await c.one("select 1 from person where id=$1 and status='active'", [b.owner_id])))) throw bad("Choose someone who works here.", "owner_id");
  const owner = b.owner_id || (dept === "OPS" && s.cs_id ? s.cs_id : await headOf(c, dept));
  const r = (await c.one("insert into delivery(school_id,service_id,title,kind,dept,owner_id,planned_on,needs_proof,sample,service,step,year) values($1,$2,$3,$4,$5,$6,$7,false,$8,$9,$10,$11) returning id",
    [s.id, sv.id, title, step === "reviews" ? "Review" : "Session", dept, owner, b.planned_on, c.sample, String(b.service || "").trim().slice(0, 120) || sv.name, step, yearNow(b.planned_on)]))!;
  await audit(c, "added work", "school", s.id, title); c.touched.add("school");
  await notify(c, owner, `Yours: ${title}`, { detail: `${s.name}, due ${nice(b.planned_on)}.`, href: `/delivery?d=${r.id}`, level: "act" }); return { id: r.id as string };
}
