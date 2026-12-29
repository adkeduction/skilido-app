// Punch in and out: a photo and the place, the late rule, HR's entry when the network was down, and holidays told to everyone.
// The rule: the office day is 9:30 to 6:30, with 5 minutes' grace. In a month, three late arrivals are let go and the fourth costs half a day's pay; then the count starts again.
import { audit, headOf, noAttendance, notify, setting, type Ctx, type Me } from "./ctx.ts"; import type { Q, Row } from "./db.ts"; import { attach, fileReaders } from "./files.ts"; import { create, onCreate } from "./records.ts"; import { seesHr, seesMoney } from "./scope.ts"; import { dayOff, holidayAdded } from "./leave.ts"; import { source } from "./time.ts";
import { addDays, bad, denied, isDate, isId, missing, monthEnd, monthStart, nice, now, today } from "./util.ts";

export type Office = { lat: number; lng: number; radius: number; accuracy: number; away: boolean };
export type WorkDay = { start: string; end: string; grace: number };
/** Every fourth late arrival in a month costs half a day. */
export const EVERY = 4;
export const workDay = async (q: Q): Promise<WorkDay> => (await setting<WorkDay>(q, "work_day")) || { start: "09:30", end: "18:30", grace: 5 };
export const office = async (q: Q) => (await setting<Office>(q, "office")) || null;
export const halfDays = (late: number) => Math.floor(late / EVERY) * 0.5;
const mins = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5), clock = (d: Date) => { const x = new Date(d.getTime() + 330 * 60_000); return x.getUTCHours() * 60 + x.getUTCMinutes(); };
const lateBy = (w: WorkDay, at: Date) => { const l = clock(at) - mins(w.start); return l > Number(w.grace) ? l : 0; };
/** Hours actually worked, and overtime: the time past the end of the office day, or all of it on a Sunday or holiday. */
export function worked(w: WorkDay, on: string, a: Date, z: Date, off: boolean) {
  const end = new Date(`${on}T${w.end}:00+05:30`).getTime(), min = (x: number) => Math.max(0, Math.floor(x / 60_000));
  return { hours: Math.round(Math.max(0, (z.getTime() - a.getTime()) / 36e5) * 100) / 100, early: off ? 0 : min(end - z.getTime()), over: min(z.getTime() - (off ? a.getTime() : Math.max(end, a.getTime()))) };
}
/** Someone still in from yesterday can sign out until 6 in the morning. After that HR enters the time. */
const LAST_OUT = 6 * 60;
const openNight = async (q: Q, person: string) => (clock(now()) < LAST_OUT ? q.one("select on_date, status, in_at, out_at, late_min, early_min, over_min, hours, source from attendance where person_id=$1 and on_date=$2 and in_at is not null and out_at is null and status<>'leave'", [person, addDays(today(), -1)]) : undefined);
export function metres(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = (x: number) => (x * Math.PI) / 180, s = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return Math.round(12_742_000 * Math.asin(Math.min(1, Math.sqrt(s))));
}
export const lateCount = async (q: Q, person: string, on: string) => Number((await q.one("select count(*)::int n from attendance where person_id=$1 and on_date between $2 and $3 and late_min>0 and status<>'leave'", [person, monthStart(on), on]))!.n);
const nth = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;

/** Told once for each late day. The fourth, eighth and so on also go to HR and Accounts, because pay changes. */
async function toldLate(c: Ctx, person: string, on: string, min: number) {
  const n = await lateCount(c, person, on), cut = n % EVERY === 0, name = (await c.one("select name from person where id=$1", [person]))!.name, left = EVERY - 1 - (n % EVERY);
  await notify(c, person, cut ? `${nth(n)} late arrival this month: half a day's pay` : `Late today by ${min} minutes`, { detail: cut ? `Recorded for this month's payroll. ${nice(on)}.` : left ? `${left} more late ${left === 1 ? "arrival" : "arrivals"} this month cost nothing.` : "The next late arrival this month costs half a day's pay.", href: "/me/attendance", level: cut ? "warn" : "info", key: `late:${person}:${on}`, self: true });
  if (cut) for (const p of await c.q("select id from person where status='active' and depts && '{HR,FIN}'::text[] and id<>$1", [person])) await notify(c, p.id, `${name}: ${nth(n)} late arrival, half a day to be cut`, { detail: `${nice(on)}. It appears on this month's payroll for approval.`, href: "/late", level: "act", key: `latecut:${person}:${on}` });
}

const DENY = "Ask HR to enter it for you.";
function place(o: Office | null, b: Row) {
  const lat = Number(b.lat), lng = Number(b.lng), acc = Math.round(Number(b.accuracy));
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat || lng) && acc >= 0)) throw bad("HQ needs your location. Allow location for this site and try again.", "location");
  if (!o) return { lat, lng, acc, dist: null as number | null, at: "unknown" as const };
  const dist = metres(o, { lat, lng });
  if (b.away === true) { if (!o.away) throw bad(`Punching outside the office is turned off. ${DENY}`, "location"); return { lat, lng, acc, dist, at: (dist <= o.radius ? "office" : "away") as "office" | "away" }; }
  if (acc > o.accuracy) throw bad(`Your location is only accurate to about ${acc} m. Turn on precise location, move near a window and try again. A phone does this better than a laptop.`, "location");
  if (dist > o.radius + Math.min(acc, 20)) throw bad(`You are about ${dist} m from the office. Punch in once you are inside.`, "location");
  return { lat, lng, acc, dist, at: "office" as const };
}

/** One punch by the person themselves: the photo just taken and where the device is. */
export async function punchNow(c: Ctx, b: Row) {
  if ((await source(c)) === "salarybox") throw bad("Attendance is marked in SalaryBox. HQ brings it in, so there is nothing to mark here.");
  const kind = b.kind === "out" ? "out" : "in", t = now(), w = await workDay(c), o = await office(c);
  await c.q("select 1 from person where id=$1 for update", [c.me.id]);
  const f = isId(b.file_id) && (await c.one("select mime from file where id=$1 and uploaded_by=$2 and kind is null", [b.file_id, c.me.id])); if (!f || !/^image\//.test(f.mime)) throw bad("Take your photo to punch.", "photo");
  const at = place(o, b), why = String(b.reason || "").trim().slice(0, 200); if (b.away === true && why.length < 3) throw bad("Say where you are working, for HR.", "reason");
  const night = await openNight(c, c.me.id), here = await c.one("select * from attendance where person_id=$1 and on_date=$2", [c.me.id, today()]), last = !!night && !here?.in_at;
  if (last && kind === "in") throw bad("Sign out of yesterday first, then punch in.");
  const d = last ? (night!.on_date as string) : today(), r = last ? night : here, off = !!(await dayOff(c, d));
  if (r?.status === "leave") throw bad("You are on leave today.");
  if (kind === "in" && r?.in_at) throw bad("You have already punched in today."); if (kind === "out" && !r?.in_at) throw bad("Punch in first."); if (kind === "out" && r?.out_at) throw bad("You have already punched out today.");
  const late = kind === "in" && !off ? lateBy(w, t) : 0;
  if (kind === "in") await c.q("insert into attendance(person_id,on_date,status,in_at,source,late_min) values($1,$2,$3,$4,'hq',$5) on conflict(person_id,on_date) do update set status=excluded.status, in_at=excluded.in_at, late_min=excluded.late_min, source='hq'", [c.me.id, d, b.away === true ? "remote" : "present", t, late]);
  else { const m = worked(w, d, new Date(r!.in_at), t, off); await c.q("update attendance set out_at=$3, hours=$4, early_min=$5, over_min=$6 where person_id=$1 and on_date=$2", [c.me.id, d, t, m.hours, m.early, m.over]); }
  const p = (await c.one("insert into punch(person_id,on_date,kind,at,lat,lng,accuracy_m,distance_m,place,file_id,by_id,reason,sample) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$1,$11,$12) returning id", [c.me.id, d, kind, t, at.lat, at.lng, at.acc, at.dist, at.at, b.file_id, why, c.sample]))!;
  await attach(c, [b.file_id], "punch", p.id);
  if (late) await toldLate(c, c.me.id, d, late);
  c.touched.add("attendance"); return { kind, at: t.toISOString(), late_min: late, place: at.at, distance_m: at.dist };
}

/** When the network was down the person calls HR, and HR enters the times with proof. Nobody enters their own except the CEO. */
export async function hrEntry(c: Ctx, b: Row) {
  if (!seesHr(c.me)) throw denied("HR enters attendance."); if (b.person_id === c.me.id && !c.me.ceo) throw denied("The CEO enters your own attendance.");
  const d = String(b.on_date || ""); if (!isId(b.person_id) || !isDate(d) || d > today() || d < addDays(today(), -60)) throw bad("Choose the person and a day in the last 60 days.", "on_date");
  const p = await c.one("select id, name from person where id=$1 and status='active'", [b.person_id]); if (!p) throw missing();
  const time = /^([01]\d|2[0-3]):[0-5]\d$/, stamp = (x: any) => (x ? (time.test(String(x)) ? new Date(`${d}T${x}:00+05:30`) : null) : undefined), a = stamp(b.in), z = stamp(b.out);
  if (a && z && z <= a && String(b.out) < "06:00") z.setTime(z.getTime() + 864e5);   // they left after midnight
  if (a === null || z === null) throw bad("Use a time like 09:30.", "in"); if (!a) throw bad("Enter the time they came in.", "in"); if (z && z <= a) throw bad("The time out is before the time in.", "out"); if ((z && z > now()) || a > now()) throw bad("That time hasn't happened yet.", "in");
  const why = String(b.reason || "").trim().slice(0, 300); if (why.length < 3) throw bad("Say why HR is entering it.", "reason"); if (!Array.isArray(b.files) || b.files.length !== 1 || !isId(b.files[0])) throw bad("Add the proof: a photo, screenshot or PDF.", "files");
  const w = await workDay(c), was = await c.one("select status, in_at, out_at, late_min from attendance where person_id=$1 and on_date=$2", [p.id, d]), off = !!(await dayOff(c, d)), late = off ? 0 : lateBy(w, a), m = z ? worked(w, d, a, z, off) : null;
  await c.q("insert into attendance(person_id,on_date,status,in_at,out_at,source,late_min,early_min,over_min,hours) values($1,$2,'present',$3,$4,'hr',$5,$6,$7,$8) on conflict(person_id,on_date) do update set status='present', in_at=$3, out_at=$4, source='hr', late_min=$5, early_min=$6, over_min=$7, hours=$8", [p.id, d, a, z || null, late, m?.early ?? 0, m?.over ?? 0, m?.hours ?? null]);
  await c.q("update attendance_feed set kept='hq' where person_id=$1 and on_date=$2", [p.id, d]);
  let first = ""; for (const [kind, at] of [["in", a], ["out", z]] as const) if (at) { const x = (await c.one("insert into punch(person_id,on_date,kind,at,source,by_id,reason,file_id,sample) values($1,$2,$3,$4,'hr',$5,$6,$7,$8) returning id", [p.id, d, kind, at, c.me.id, why, b.files[0], c.sample]))!; first ||= x.id; }
  await attach(c, b.files, "punch", first);
  await audit(c, "entered attendance", "person", p.id, d, { why, was: was || null }); await notify(c, p.id, `HR entered your attendance for ${nice(d)}`, { detail: why, href: "/me/attendance" });
  if (late && !(was?.late_min > 0)) await toldLate(c, p.id, d, late); c.touched.add("attendance"); return { late_min: late };
}

/** What the punch screen needs. */
export async function myPunch(q: Q, me: Me) {
  const t = today(), here = await q.one("select on_date, status, in_at, out_at, late_min, over_min, hours, source from attendance where person_id=$1 and on_date=$2", [me.id, t]), night = here?.in_at ? undefined : await openNight(q, me.id), d = night ? (night.on_date as string) : t;
  const [w, o, row, late, src, punches] = await Promise.all([workDay(q), office(q), Promise.resolve(night || here), lateCount(q, me.id, d), source(q), q.q("select kind, at, place, distance_m, source, file_id from punch where person_id=$1 and on_date=$2 order by created_at", [me.id, d])]);
  return { on: d, work_day: w, office: o && { radius: o.radius, away: o.away, lat: o.lat, lng: o.lng, accuracy: o.accuracy }, source: src, today: row || null, punches, late, free: EVERY - 1 - (late % EVERY), half_days: halfDays(late), holiday: (await q.one("select name from holiday where on_date=$1", [t]))?.name || null, off: await dayOff(q, t), yesterday: !!night, can: { hr: seesHr(me), report: seesHr(me) || seesMoney(me) } };
}
/** A month for HR and Accounts: who was late how often, what that costs, and today's punches. Photos and places go to HR and the CEO only. */
export async function punchReport(q: Q, me: Me, month: string) {
  if (!seesHr(me) && !seesMoney(me)) throw denied("HR and Accounts see this report.");
  const from = monthStart(month), to = monthEnd(month), people = await q.q("select id, name, title from person where status='active' and not (depts || array(select code from department where head_id=person.id) && $1::text[]) order by name", [await noAttendance(q)]), rows = await q.q("select person_id, on_date, status, in_at, out_at, late_min, hours, over_min from attendance where on_date between $1 and $2", [from, to]);
  const list = people.map((p) => { const m = rows.filter((r) => r.person_id === p.id), lates = m.filter((r) => r.late_min > 0 && r.status !== "leave"); return { ...(p as { id: string; name: string; title: string }), days: m.filter((r) => ["present", "remote"].includes(r.status)).length, late: lates.length, late_min: lates.reduce((a, r) => a + r.late_min, 0), half_days: halfDays(lates.length), hours: Math.round(m.reduce((a, r) => a + Number(r.hours || 0), 0) * 100) / 100, over_min: m.reduce((a, r) => a + (r.over_min || 0), 0), open: m.filter((r) => r.in_at && !r.out_at && r.on_date < today()).length, leave: m.filter((r) => r.status === "leave").length, dates: lates.map((r) => r.on_date).sort() }; });
  const punches = seesHr(me) ? await q.q("select x.id, x.person_id, p.name, x.kind, x.at, x.place, x.distance_m, x.accuracy_m, x.source, x.file_id, x.reason, b.name by_name from punch x join person p on p.id=x.person_id left join person b on b.id=x.by_id where x.on_date=$1 order by x.at desc", [today()]) : [];
  return { from, to, rows: list, punches, out: seesHr(me) ? people.filter((p) => !punches.some((x) => x.person_id === p.id)).map((p) => ({ id: p.id, name: p.name })) : [], can: { hr: seesHr(me) }, work_day: await workDay(q), office: await office(q) };
}

/** HR declares a holiday of one or more days. Everyone is told once. */
export async function declareHoliday(c: Ctx, b: Row) {
  if (!seesHr(c.me)) throw denied("HR declares holidays.");
  const name = String(b.name || "").trim().slice(0, 120), from = String(b.on_date || ""), to = String(b.to_on || "") || from;
  if (!name) throw bad("Name the holiday.", "name"); if (!isDate(from) || !isDate(to) || to < from || to > addDays(from, 14)) throw bad("Choose the first and last day, up to two weeks.", "on_date");
  let added = 0; for (let d = from; d <= to; d = addDays(d, 1)) if (!(await c.one("select 1 from holiday where on_date=$1", [d]))) { await create(c, "holiday", { name, on_date: d }); added++; }
  if (!added) throw bad("Those days are already holidays.", "on_date"); await audit(c, "declared a holiday", "holiday", null, name, { from, to }); c.touched.add("attendance"); return { added };
}
/** A holiday added from anywhere is announced to everyone. A range with one name is announced once. */
onCreate.holiday = async (c, r) => {
  await holidayAdded(c, r.on_date, r.name);
  if (r.on_date < today()) return;
  for (const p of await c.q("select id from person where status='active'")) await notify(c, p.id, `Holiday: ${r.name}`, { detail: `${nice(r.on_date)}. The office is closed.`, href: "/me/attendance", level: "act", key: `holiday:${r.name}:${r.on_date.slice(0, 7)}`, self: true });
};

/** A punch photo or proof opens for the person it is about, HR and the CEO. */
fileReaders.punch = async (q, me, f) => { const r = await q.one("select person_id from punch where id=$1", [f.ref_id]); return !!r && (r.person_id === me.id || seesHr(me)); };

export async function saveOffice(c: Ctx, v: any): Promise<Office> {
  if (!setsOffice(c.me)) throw denied("HR or an admin sets the office location.");
  const lat = Number(v?.lat), lng = Number(v?.lng), radius = Math.round(Number(v?.radius)), accuracy = Math.round(Number(v?.accuracy ?? 60));
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat || lng))) throw bad("Use your location while standing in the office.", "lat"); if (!(radius >= 10 && radius <= 500)) throw bad("Choose a distance from 10 to 500 m.", "radius"); if (!(accuracy >= 10 && accuracy <= 500)) throw bad("Choose an accuracy from 10 to 500 m.", "accuracy");
  return { lat, lng, radius, accuracy, away: v.away !== false };
}
const setsOffice = (me: Me) => me.admin || seesHr(me);
