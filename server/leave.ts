// Leave and the days that count. Sundays and declared holidays are never leave. Only the CEO approves a request; HR may record leave that was agreed outside HQ.
import { audit, ceoId, headOf, leadOf, loadMe, nextKey, notify, type Ctx } from "./ctx.ts"; import type { Q, Row } from "./db.ts"; import { seesHr } from "./scope.ts"; import { leaveLeft } from "./flow.ts";
import { addDays, bad, days, denied, isDate, isId, missing, nice, today } from "./util.ts";

export const workingDays = async (q: Q, from: string, to: string) => Number((await q.one("select working_days($1,$2) n", [from, to]))!.n);
/** Why the office is closed that day, or null on a working day. */
export const dayOff = async (q: Q, d: string): Promise<string | null> => ((await q.one("select name from holiday where on_date=$1 order by name limit 1", [d]))?.name as string) || (new Date(d).getUTCDay() === 0 ? "Sunday" : null);
export const spanText = (from: string, to: string) => `${nice(from)}${to === from ? "" : ` to ${nice(to)}`}`;

/** The same checks whether the person asks or HR records it. */
export async function checkLeave(c: Ctx, person: string, b: Row, they = false) {
  if (!isDate(b.from_on) || !isDate(b.to_on) || b.to_on < b.from_on) throw bad("Choose the first and last day.", "from_on"); if (days(b.from_on, b.to_on) > 90) throw bad("Leave can be up to 90 days at a time.", "to_on"); if (!["Casual", "Sick", "Unpaid"].includes(b.leave_type)) throw bad("Choose the kind of leave.", "leave_type");
  if (await c.one("select 1 from request where requester_id=$1 and type='leave' and stage in ('waiting','approved','done') and from_on<=$3 and to_on>=$2", [person, b.from_on, b.to_on])) throw bad(`${they ? "They" : "You"} already have leave on some of these days.`, "from_on");
  if (!(await workingDays(c, b.from_on, b.to_on))) throw bad("These days are Sundays or holidays, so no leave is needed.", "from_on");
  if (b.leave_type !== "Unpaid") for (let y = +b.from_on.slice(0, 4); y <= +b.to_on.slice(0, 4); y++) { const a = `${y}-01-01`, z = `${y}-12-31`, left = (await leaveLeft(c, person, a))[b.leave_type]; if ((await workingDays(c, b.from_on > a ? b.from_on : a, b.to_on < z ? b.to_on : z)) > left) throw bad(`${they ? "They have" : "You have"} ${left} ${b.leave_type.toLowerCase()} days left in ${y}.`, "to_on"); }
}
/** Marks the working days of a leave in attendance. */
export async function markLeave(c: Ctx, person: string, from: string, to: string) {
  for (let d = from; d <= to; d = addDays(d, 1)) if (await workingDays(c, d, d)) await c.q("insert into attendance(person_id,on_date,status,source) values($1,$2,'leave','leave') on conflict(person_id,on_date) do update set status='leave', source='leave'", [person, d]);
  c.touched.add("attendance");
}
/** HR and the person's department head are told about their leave. They do not decide it. */
export async function tellAbout(c: Ctx, person: string, text: string, detail: string, more: string[] = []) {
  const ceo = await ceoId(c), hr = await headOf(c, "HR"), lead = await leadOf(c, person);
  for (const p of new Set([hr, lead, ...more])) if (p && p !== person && (p !== ceo || more.includes(p))) await notify(c, p, text, { detail, href: p === hr ? "/w/HR/attendance" : "/team" });
}

/** HR records leave for someone (not for themselves; the CEO may for anyone). It counts at once. */
export async function recordLeave(c: Ctx, b: Row) {
  if (!seesHr(c.me)) throw denied("HR records leave."); if (!isId(b.person_id)) throw bad("Choose the person.", "person_id"); if (b.person_id === c.me.id && !c.me.ceo) throw denied("Ask for your own leave. The CEO approves it.");
  await c.q("select 1 from person where id=$1 for update", [b.person_id]); const p = await loadMe(c, b.person_id); if (!p) throw missing(); if (!p.punches) throw bad("Leave isn't used for their role.", "person_id");
  if (isDate(b.from_on) && b.from_on < addDays(today(), -60)) throw bad("Leave can be recorded up to 60 days back.", "from_on");
  const why = String(b.reason || "").trim().slice(0, 300); if (why.length < 3) throw bad("Say why HR is recording it.", "reason"); await checkLeave(c, p.id, b, true);
  const title = `${b.leave_type} leave`, r = (await c.one("insert into request(key,type,title,detail,from_on,to_on,leave_type,for_dept,requester_id,sample,stage,decided_at) values($1,'leave',$2,$3,$4,$5,$6,'HR',$7,$8,'done',hq_now()) returning id, key", [await nextKey(c, "R"), title, `Recorded by ${c.me.name}: ${why}`, b.from_on, b.to_on, b.leave_type, p.id, c.sample]))!;
  await markLeave(c, p.id, b.from_on, b.to_on); const n = await workingDays(c, b.from_on, b.to_on), when = spanText(b.from_on, b.to_on);
  await notify(c, p.id, `Leave recorded for you: ${when}`, { detail: `${title}, ${n} ${n === 1 ? "day" : "days"}. ${why}`, href: "/me/leave" });
  const ceo = await ceoId(c); await tellAbout(c, p.id, `On leave: ${p.name}, ${when}`, `${title}, recorded by ${c.me.name}`, c.me.id === ceo ? [] : [ceo]);
  await audit(c, "recorded leave", "request", r.id, `${p.name}: ${title}`, { from: b.from_on, to: b.to_on, why }); c.touched.add("request"); return { id: r.id, days: n };
}

/** A new holiday gives back any leave on that day, and time worked on it counts as overtime, with no late mark. */
export async function holidayAdded(c: Ctx, on: string, name: string) {
  await c.q("update attendance set over_min=coalesce(round(hours*60),over_min), early_min=0, late_min=0 where on_date=$1 and in_at is not null", [on]);
  await c.q("update attendance set status='present', source='hq' where on_date=$1 and status='leave' and in_at is not null", [on]); await c.q("delete from attendance where on_date=$1 and status='leave'", [on]);
  if (new Date(on).getUTCDay() !== 0) for (const r of await c.q("select id, requester_id, title from request where type='leave' and stage in ('waiting','approved','done') and from_on<=$1 and to_on>=$1", [on])) {
    await notify(c, r.requester_id, `${nice(on)} is now a holiday (${name})`, { detail: `It no longer counts in your ${r.title.toLowerCase()}. The day is back in your balance.`, href: "/me/leave", key: `holidayback:${on}:${r.id}`, self: true });
    await audit(c, "gave back a leave day", "request", r.id, r.title, { on, holiday: name }); c.touched.add("request");
  }
  c.touched.add("attendance");
}
