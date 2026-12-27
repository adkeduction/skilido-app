// The Skilido services and implementation calendar: a May to April school year. This is the built-in starting calendar;
// the Head of Operations changes each year's copy on screen (servicecal.ts). Plain data and dates, so the plan, the screens and the tests read the same year.
import { addDays, bad } from "./util.ts";

export const ANY = "Every programme";
export type Step = "delivery" | "reviews";
export type Template = { code: string; programme: string; title: string; service: string; kind: string; dept: string; step: Step; m_from: number | null; m_to: number | null; start_day: number; every_days: number; times: number; needs_proof: boolean; after_code: string; auto: string; point: string };

const SERVICE = ["School onboarding", "Teacher training and certification", "Curriculum and lesson planning", "Student kits and materials", "Classroom implementation", "App and technical support",
  "Skill Passport and assessment", "Student projects and FLY", "Skilido Spotlight", "Family Club and parents", "School branding and marketing", "Reviews and quality"];
type Built = Omit<Template, "code" | "after_code"> & { after?: string };
const base = { programme: ANY, step: "delivery" as Step, start_day: 0, every_days: 0, times: 1, needs_proof: true, auto: "", point: "" };
/** One piece of work in a month or a stretch of months. */
const at = (service: number, title: string, kind: string, dept: string, m_from: number, m_to = m_from, o: Partial<Built> = {}): Built => ({ ...base, service: SERVICE[service - 1], title, kind, dept, m_from, m_to, ...o });
/** The same work every month of the stretch. */
const monthly = (service: number, title: string, kind: string, dept: string, m_from: number, m_to: number, o: Partial<Built> = {}): Built => at(service, title, kind, dept, m_from, m_to, { every_days: 30, needs_proof: false, ...o });
/** Counted in days from the day the school goes live. */
const day = (service: number, title: string, dept: string, start_day: number, o: Partial<Built> = {}): Built => ({ ...base, service: SERVICE[service - 1], title, kind: "Milestone", dept, m_from: null, m_to: null, start_day, ...o });
const three = { programme: "3L" }, leap = { programme: "LEAP" }, review = { step: "reviews" as Step };

const BUILT: Built[] = [
  at(2, "Certify every teacher at Ayati Academy", "Training", "LND", 0, 0, { auto: "training", point: "teachers" }),
  at(3, "Share the annual plan and weekly lesson guides", "Teacher support", "LND", 0),
  monthly(5, "Teacher refresher and in-class coaching", "Teacher support", "LND", 1, 9, { point: "teachers" }),
  at(4, "Deliver Student Kits and Skill Champion Kits", "Material", "LOGI", 0, 0, { auto: "material" }),
  at(6, "Set up app access for teachers and parents", "Milestone", "TECH", 0),
  ...[1, 2, 3, 4].map((n) => at(3, `3L story episode ${n}`, "Milestone", "LND", 2 * n - 1, 2 * n, { ...three, point: "sessions" })),
  at(5, "3L performance 1", "Participation", "LND", 4, 4, three),
  at(5, "3L performance 2", "Participation", "LND", 7, 7, three),
  at(9, "3L Championship", "Participation", "LND", 8, 8, three),
  ...[1, 2, 3, 4].map((n) => at(8, `LEAP theme ${n}`, "Milestone", "LND", 2 * n - 1, 2 * n, { ...leap, point: "sessions" })),
  at(8, "LEAP pitch", "Participation", "LND", 5, 5, leap),
  at(8, "LEAP Sales Day", "Participation", "LND", 8, 8, { ...leap, point: "events" }),
  at(8, "LEAP Venture Mission", "Participation", "LND", 9, 9, leap),
  at(9, "3L Talent Carnival", "Participation", "LND", 8, 8, { ...three, point: "events" }),
  at(9, "Open Spotlight registrations", "Participation", "OPS", 4),
  at(9, "Run the Spotlight school round", "Participation", "OPS", 6, 7, { after: "Open Spotlight registrations" }),
  at(7, "Skill Passport baseline", "Milestone", "LND", 1),
  at(7, "Skill Passport mid-year review", "Milestone", "LND", 5),
  at(7, "Issue every child's Skill Passport", "Milestone", "LND", 9, 9, { point: "passport" }),
  monthly(12, "Monthly progress review", "Review", "OPS", 1, 9, review),
  at(12, "Quarter 1 leadership review", "Review", "OPS", 3, 3, review),
  at(12, "Quarter 2 leadership review", "Review", "OPS", 6, 6, review),
  at(12, "Quarter 3 leadership review", "Review", "OPS", 9, 9, review),
  at(12, "Record leadership and teacher feedback", "Feedback", "OPS", 9, 9, { ...review, point: "feedback" }),
  at(12, "Year-end leadership review", "Review", "OPS", 10, 10, review),
  at(10, "Parent orientation and Family Club launch", "Milestone", "OPS", 0),
  monthly(10, "Family mission", "Participation", "OPS", 1, 9),
  at(11, "Co-branded launch creatives", "Milestone", "MKT", 0),
  at(11, "Success stories and admission assets", "Report", "MKT", 6, 9),
  at(12, "Present the annual impact report", "Report", "OPS", 10, 10, { ...review, point: "report" }),
  at(1, "Agree next year's grades, levels and calendar", "Calendar", "OPS", 10, 10, { ...review, point: "next" }),
  at(12, "Renewal sign-off with 10% advance", "Renewal", "SALES", 10, 10, { ...review, point: "renewal", after: "Present the annual impact report" }),
  day(5, "First sessions with Skill Champion support", "LND", 15),
  day(5, "Observe the first classes and give feedback", "LND", 25),
  day(10, "First parent update", "OPS", 28),
  day(12, "Leadership check-in", "OPS", 30, review),
];
const two = (n: number) => String(n).padStart(2, "0"), code = (i: number) => "W" + two(i + 1);
export const CALENDAR: Template[] = BUILT.map(({ after, ...x }, i) => ({ ...x, code: code(i), after_code: after ? code(BUILT.findIndex((y) => y.title === after)) : "" }));

/** The months of a school year, May (-1) to April (10). */
export const MONTHS: [number, string][] = ["May", "June", "July", "August", "September", "October", "November", "December", "January", "February", "March", "April"].map((name, i) => [i - 1, name]);
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** The school year a sign-up belongs to: December to May starts the coming June, June to November joins the one running. */
export const yearFor = (date: string) => Number(date.slice(0, 4)) + (date.slice(5, 7) === "12" ? 1 : 0);
/** The school year on screen today. May is already the preparation month of the next one. */
export const yearNow = (date: string) => Number(date.slice(0, 4)) - (Number(date.slice(5, 7)) < 5 ? 1 : 0);
export const readYear = (v: unknown) => { const y = Number(v); if (!Number.isInteger(y) || y < 2024 || y > 2060) throw bad("Choose a school year."); return y; };
export const firstOf = (year: number, m: number) => { const d = new Date(Date.UTC(year, 5 + m, 1)); return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-01`; };
export const lastOf = (year: number, m: number) => new Date(Date.UTC(year, 6 + m, 0)).toISOString().slice(0, 10);
/** A programme covers a school year when it runs past that year's first weeks of term. */
export const coversFrom = (year: number) => firstOf(year, 3);
export const monthName = (year: number, m: number) => MON[Number(firstOf(year, m).slice(5, 7)) - 1];
export const label = (year: number) => `${year}–${two((year + 1) % 100)}`;
/** Booking advance first, then the rest in June, September and December in the ratio 40 : 30 : 20. */
export const instalments = (rest: number, year: number) => { const a = Math.round((rest * 4) / 9), b = Math.round((rest * 3) / 9); return [{ amount: a, due: firstOf(year, 0) }, { amount: b, due: firstOf(year, 3) }, { amount: rest - a - b, due: firstOf(year, 6) }]; };

/** Whether a calendar row still has a piece with this number: month 0 to 10 of monthly work is seq 10 to 20, anything else is seq 1. */
export const holds = (x: { m_from: number | null; m_to: number | null; every_days: number }, seq: number) => (x.m_from != null && x.every_days ? seq >= x.m_from + 10 && seq <= x.m_to! + 10 : seq === 1);
export type Slot = { seq: number; title: string; from: string; due: string; make: { from: string; due: string; moved: boolean } | null };
/** Every dated piece one calendar row asks of one service in one school year. `make` is what a plan written today would give the school:
 *  null when the time has passed, and moved when set-up work gets a catch-up date instead of the calendar's. `manual`: someone pressed the button, so nothing may arrive already late. */
export function slots(x: { title: string; m_from: number | null; m_to: number | null; start_day: number; every_days: number }, year: number, sv: { start: string; end: string; active: boolean }, now: string, manual: boolean): Slot[] {
  const same = (seq: number, title: string, from: string, due: string, skip: boolean): Slot => ({ seq, title, from, due, make: skip ? null : { from, due, moved: false } });
  if (x.m_from != null && x.every_days) return Array.from({ length: x.m_to! - x.m_from + 1 }, (_, i) => { const m = x.m_from! + i, due = lastOf(year, m); return same(m + 10, `${x.title}, ${monthName(year, m)}`, firstOf(year, m), due, due < sv.start || (manual && due < now)); });
  if (x.m_from != null) {
    const from = firstOf(year, x.m_from), due = lastOf(year, x.m_to!), passed = due < (manual ? now : sv.start), s = same(1, x.title, from, due, passed);
    if (passed && x.m_to! <= 1) s.make = { from: now, due: addDays(now, 14), moved: true };   // set-up work still has to happen; a passed event doesn't come back
    return [s];
  }
  const on = addDays(sv.start, x.start_day);   // counted from go-live
  return !sv.active || on > sv.end ? [] : [same(1, x.title, on, on, manual && on < now)];
}
