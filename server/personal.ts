// A person's own settings: working hours, private routine, reminders, alert choices, and asking HR to change a locked detail.
// Everything under /me acts on the signed-in person only. No person id is ever taken from the request.
import { audit, CATEGORIES, ceoId, headOf, notify, TOPICS, type Ctx, type Me } from "./ctx.ts";
import type { Db, Q, Row } from "./db.ts";
import { duties, leads } from "./people.ts";
import { seesHr } from "./scope.ts";
import { addDays, addMonths, bad, denied, isDate, isId, missing, monthStart, now, onDay, span, today } from "./util.ts";

const HM = /^([01]\d|2[0-3]):[0-5]\d$/, IST = 330 * 60_000;
const hm = (v: any) => (typeof v === "string" && HM.test(v.slice(0, 5)) ? v.slice(0, 5) : null);
const weekdays = (v: any) => [...new Set((Array.isArray(v) ? v : []).map(Number))].filter((n) => Number.isInteger(n) && n >= 1 && n <= 7).sort();
export const dowOf = (d: string) => ((new Date(d).getUTCDay() + 6) % 7) + 1;   // Monday is 1
/** The India date and time of a moment. */
export const local = (t: Date | string) => { const s = new Date(new Date(t).getTime() + IST).toISOString(); return { date: s.slice(0, 10), time: s.slice(11, 16) }; };
export const moment = (date: string, time: string) => new Date(`${date}T${time}:00+05:30`);

const myDepts = (me: Me) => me.depts.filter((d) => d !== "LEAD");
const topics = (me: Me) => myDepts(me).flatMap((d) => (TOPICS[d] || []).map(([id, label]) => ({ id: `${d}.${id}`, label, dept: d })));
/** The pages HQ can open on. The CEO always starts on the Command Centre. */
const homes = async (q: Q, me: Me): Promise<[string, string][]> => (me.ceo ? [] : [["/", "Today"], ["/requests", "Requests"], ["/chat", "Chat"], ...(await q.q("select code, name from department where code=any($1::text[]) and code<>'LEAD' order by pos", [myDepts(me)])).map((d) => [`/w/${d.code}`, d.name] as [string, string])]);

/** `viewing` is set while someone else looks at this person's screens: their private routine and reminders stay theirs. */
export async function mySettings(q: Q, me: Me, viewing = false) {
  const p = (await q.one("select p.name, p.title, p.depts, p.joined_on, p.employee_code, m.name manager, x.salary_month from person p left join person m on m.id=p.manager_id left join person_private x on x.person_id=p.id where p.id=$1", [me.id]))!;
  const pref = await q.one("select work, alerts, dept from person_pref where person_id=$1", [me.id]);
  const deps = await q.q("select d.code, d.name, h.name head from department d left join person h on h.id=d.head_id where d.code=any($1::text[]) order by d.pos", [p.depts]);
  return {
    locked: { name: p.name, title: p.title, departments: deps.map((d) => d.name).join(", "), head: [...new Set(deps.map((d) => d.head).filter((h) => h && h !== p.name))].join(", ") || p.manager, joined_on: p.joined_on, employee_code: p.employee_code, salary_month: viewing ? null : p.salary_month,
      role: me.ceo ? "CEO" : [me.superAdmin && "Super Admin", me.heads.length && !me.superAdmin && `Head of ${deps.filter((d) => me.heads.includes(d.code)).map((d) => d.name).join(" and ") || me.heads.join(", ")}`].filter(Boolean).join(", ") || "Team member" },
    work: pref?.work || {}, alerts: pref?.alerts || {}, dept: pref?.dept || {}, topics: topics(me), homes: await homes(q, me),
    duties: await duties(q, me.id, me.heads, !viewing),
    routine: viewing ? [] : await q.q("select id, text, cadence, at_time, days, remind from responsibility where person_id=$1 and own order by array_position(array['day','week','month'],cadence), at_time nulls last, text", [me.id]),
    reminders: viewing ? [] : await q.q("select id, text, due_at, repeat, href from reminder where person_id=$1 and done_at is null order by due_at limit 100", [me.id]),
    viewing,
  };
}

/** Only the parts sent are changed. Anything else in the request, such as title, departments or pay, is never read. */
export async function saveSettings(c: Ctx, b: Row) {
  const f: Row = {}, obj = (v: any): v is Row => !!v && typeof v === "object" && !Array.isArray(v);
  if (obj(b.work)) {
    const days = weekdays(b.work.days), from = hm(b.work.from), to = hm(b.work.to);
    if ((b.work.from && !from) || (b.work.to && !to) || !!from !== !!to) throw bad("Give both a start and an end time.", "from");
    if (from && to && from >= to) throw bad("The end time must be after the start.", "to");
    f.work = { days, from, to };
  }
  if (obj(b.alerts)) {
    const q = b.alerts.quiet, from = hm(q?.from), to = hm(q?.to);
    if ((q?.from || q?.to) && (!from || !to || from === to)) throw bad("Give two different times for quiet hours.", "from");
    f.alerts = { off: CATEGORIES.filter((k) => k !== "approval" && Array.isArray(b.alerts.off) && b.alerts.off.includes(k)), quiet: from && to ? { from, to } : null };
  }
  if (obj(b.dept)) {
    const home = String(b.dept.home || "/");
    if (home !== "/" && !(await homes(c, c.me)).some(([h]) => h === home)) throw bad("Choose a page from the list.", "home");
    f.dept = { off: topics(c.me).map((t) => t.id).filter((t) => Array.isArray(b.dept.off) && b.dept.off.includes(t)), home };
  }
  const k = Object.keys(f); if (!k.length) return;
  await c.q(`insert into person_pref(person_id,${k.join(",")}) values($1,${k.map((_, i) => `$${i + 2}`).join(",")}) on conflict(person_id) do update set ${k.map((x) => `${x}=excluded.${x}`).join(",")}, updated_at=hq_now()`, [c.me.id, ...k.map((x) => JSON.stringify(f[x]))]);
}

/** Only rows that are the person's own private routine can be reached from here. */
export async function saveRoutine(c: Ctx, b: Row, id?: string) {
  const was = id ? (isId(id) ? await c.one("select id from responsibility where id=$1 and own and person_id=$2", [id, c.me.id]) : null) : null;
  if (id && !was) throw missing();
  if (was && b.remove === true) { await c.q("delete from responsibility where id=$1 and own and person_id=$2", [id, c.me.id]); c.touched.add("duty"); return; }
  const text = String(b.text || "").trim(); if (!text || text.length > 200) throw bad("Write what you do, in under 200 characters.", "text");
  if (!["day", "week", "month"].includes(b.cadence)) throw bad("Choose how often.", "cadence");
  const at = hm(b.at_time), days = b.cadence === "month" ? [] : weekdays(b.days), remind = b.remind === true;
  if (b.at_time && !at) throw bad("Check the time.", "at_time");
  if (remind && b.cadence === "month") throw bad("Monthly items have no time reminder. Add a monthly reminder instead.", "remind");
  if (remind && !at) throw bad("Give a time to be reminded at.", "at_time");
  if (remind && b.cadence === "week" && !days.length) throw bad("Choose the day to be reminded on.", "days");
  const v = [text, b.cadence, at, days.length ? days : null, remind];
  if (was) await c.q("update responsibility set text=$3, cadence=$4, at_time=$5, days=$6, remind=$7 where id=$1 and own and person_id=$2", [id, c.me.id, ...v]);
  else {
    if ((await c.one("select count(*)::int n from responsibility where person_id=$1 and own", [c.me.id]))!.n >= 40) throw bad("That is a long routine already. Remove one first.", "text");
    await c.q("insert into responsibility(person_id,dept,text,cadence,at_time,days,remind,own,pos) values($1,$2,$3,$4,$5,$6,$7,true,100)", [c.me.id, myDepts(c.me)[0] || "LEAD", ...v]);
  }
  c.touched.add("duty");
}

/** The next time a repeating reminder is due after `after`. */
export function nextDue(due: Date | string, repeat: string, monthDay?: number | null, after: Date = now()) {
  let { date, time } = local(due), next = new Date(due); const day = monthDay || +date.slice(8);
  for (let i = 0; i < 5000 && next <= after; i++) { date = repeat === "day" ? addDays(date, 1) : repeat === "week" ? addDays(date, 7) : onDay(addMonths(monthStart(date), 1), day); next = moment(date, time); }
  return next;
}
export async function saveReminder(c: Ctx, b: Row, id?: string) {
  const was = id ? (isId(id) ? await c.one("select * from reminder where id=$1 and person_id=$2", [id, c.me.id]) : null) : null;
  if (id && !was) throw missing();
  if (was && b.remove === true) return void (await c.q("delete from reminder where id=$1 and person_id=$2", [id, c.me.id]));
  if (was && b.done === true) return void (await c.q("update reminder set done_at=hq_now() where id=$1 and person_id=$2", [id, c.me.id]));
  const text = String(b.text || "").trim(); if (!text || text.length > 200) throw bad("Write what to remind you of, in under 200 characters.", "text");
  const [d, t] = String(b.when || "").split("T"), time = hm(t); if (!isDate(d) || !time) throw bad("Choose a date and time.", "when");
  const due = moment(d, time); if (due.getTime() < now().getTime() - 60_000) throw bad("Choose a time that is still to come.", "when");
  const repeat = String(b.repeat || "none"); if (!["none", "day", "week", "month"].includes(repeat)) throw bad("Choose how often.", "repeat");
  const href = String(b.href || ""); if (href && !/^(\/(?!\/)|\?r=)[\w\-./?=&:]{0,200}$/.test(href)) throw bad("That link isn't a page in HQ.", "href");
  const v = [text, due.toISOString(), repeat, href || null, +d.slice(8)];
  if (was) await c.q("update reminder set text=$3, due_at=$4, repeat=$5, href=$6, month_day=$7, done_at=null where id=$1 and person_id=$2", [id, c.me.id, ...v]);
  else {
    if ((await c.one("select count(*)::int n from reminder where person_id=$1 and done_at is null", [c.me.id]))!.n >= 100) throw bad("You have 100 reminders waiting. Remove one first.", "text");
    await c.q("insert into reminder(person_id,text,due_at,repeat,href,month_day) values($1,$2,$3,$4,$5,$6)", [c.me.id, ...v]);
  }
}

/** Tells the Head of HR what the person wants changed. It changes nothing by itself. */
export async function askChange(c: Ctx, b: Row) {
  const words = String(b.words || "").trim(); if (words.length < 3 || words.length > 500) throw bad("Say what should change, in under 500 characters.", "words");
  if ((await c.one("select count(*)::int n from audit where actor_id=$1 and action='asked HR to change their details' and at>hq_now()-interval '1 day'", [c.me.id]))!.n >= 5) throw bad("HR already has your requests from today.", "words");
  const hr = await headOf(c, "HR"), to = hr === c.me.id ? await ceoId(c) : hr;
  await notify(c, to, `${c.me.name} asks to change their details`, { detail: words, href: `/team/${c.me.id}`, level: "act" });
  await audit(c, "asked HR to change their details", "person", c.me.id, c.me.name, { words });
}

/** Another person's usual working hours, for their head and HR. Nothing else about their settings is shared. */
export async function schedule(q: Q, me: Me, id: string) {
  if (!isId(id)) throw missing(); if (id !== me.id && !leads(me, id) && !seesHr(me)) throw denied("Working hours are shown to the person's head and HR.");
  return { work: (await q.one("select work from person_pref where person_id=$1", [id]))?.work || {} };
}

/** Sends due reminders and routine times, each once. HQ looks every 10 minutes. */
export async function personalJobs(c: Ctx, each: (c: Ctx, name: string, rows: Row[], f: (r: Row) => Promise<any>) => Promise<void>) {
  const t = now();
  await each(c, "personal", await c.q("select r.* from reminder r join person p on p.id=r.person_id and p.status='active' where r.done_at is null and r.due_at<=$1 order by r.due_at limit 500 for update of r", [t.toISOString()]), async (r) => {
    await notify(c, r.person_id, r.text, { detail: "Your reminder", href: r.href || "/me/settings", level: "act", key: `reminder:${r.id}:${new Date(r.due_at).toISOString()}`, self: true });
    if (r.repeat === "none") await c.q("update reminder set done_at=hq_now() where id=$1", [r.id]);
    else await c.q("update reminder set due_at=$2 where id=$1", [r.id, nextDue(r.due_at, r.repeat, r.month_day, t).toISOString()]);
  });
  // A routine time is sent within the hour after it, so one added later in the day does not go off at once.
  const day = today(), rows = await c.q("select r.* from responsibility r join person p on p.id=r.person_id and p.status='active' where r.own and r.remind and r.at_time is not null");
  await each(c, "personal", rows, async (r) => {
    for (const d of [day, addDays(day, -1)]) {
      const ago = t.getTime() - moment(d, String(r.at_time).slice(0, 5)).getTime();
      if (ago < 0 || ago >= 60 * 60_000 || (r.days?.length && !r.days.includes(dowOf(d)))) continue;
      if (await c.one("select 1 from responsibility_done where responsibility_id=$1 and period=$2", [r.id, span(r.cadence, d).key])) continue;   // already ticked
      await notify(c, r.person_id, r.text, { detail: "Your routine", href: "/me/settings", level: "act", key: `routine:${r.id}:${d}`, self: true });
    }
  });
}

type Get = (path: string, f: (me: Me, c: any) => Promise<any>) => unknown;
type Post = (path: string, f: (x: Ctx, b: Row, c: any) => Promise<any>) => unknown;
/** While someone's screens are being looked at, the server refuses every change before it reaches these. */
export function personalRoutes(db: Db, get: Get, post: Post, _app?: unknown) {
  const id = (c: any) => String(c.req.param("id") || "").toLowerCase();
  get("/me/settings", (me, c) => mySettings(db, me, !!c.get("real")));
  post("/me/settings", (x, b) => saveSettings(x, b));
  post("/me/routine", (x, b) => saveRoutine(x, b));
  post("/me/routine/:id", (x, b, c) => saveRoutine(x, b, id(c)));
  post("/me/reminder", (x, b) => saveReminder(x, b));
  post("/me/reminder/:id", (x, b, c) => saveReminder(x, b, id(c)));
  post("/me/ask-change", (x, b) => askChange(x, b));
  get("/schedule/:id", (me, c) => schedule(db, me, id(c)));
}
