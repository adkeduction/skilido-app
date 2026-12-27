// The Skilido services and implementation calendar: 12 services, a June to March school year that closes in April.
// Plain data and dates, so the plan, the screens and the tests read the same year.

export const SERVICES: [string, string, string][] = [
  ["School onboarding", "Readiness check, programme mapping, implementation calendar, app activation", "OPS"],
  ["Teacher training and certification", "3L and LEAP facilitation and certification through Ayati Academy", "LND"],
  ["Curriculum and lesson planning", "Annual plan, weekly lesson guides, activities, digital resources", "LND"],
  ["Student kits and materials", "Kit supply, distribution guidance, usage demo and replacements", "LOGI"],
  ["Classroom implementation", "Demonstration, observation, feedback and coaching for Skill Champions", "LND"],
  ["App and technical support", "Teacher and parent access, helpdesk and troubleshooting", "TECH"],
  ["Skill Passport and assessment", "Five-level rubric, assessment calendar, evidence and reports", "LND"],
  ["Student projects and FLY", "LEAP venture milestones, pitch templates, mentor resources", "LND"],
  ["Skilido Spotlight", "Registration, school round, certificates and showcases", "OPS"],
  ["Family Club and parents", "Parent orientation, family missions, updates", "OPS"],
  ["School branding and marketing", "Co-branded creatives, success stories and admission assets", "MKT"],
  ["Reviews and quality", "Implementation dashboard, monthly and quarterly reviews", "OPS"],
];
/** The rows of the year map, in the order the printed calendar shows them. */
export const LANES: [string, string][] = [
  ["signup", "Sign-up and onboarding"], ["certification", "Teacher certification"], ["kits", "Kits and app"], ["episodes", "3L story episodes"], ["performances", "3L performances"],
  ["themes", "LEAP themes and milestones"], ["pitch", "LEAP pitch and sales day"], ["carnival", "Talent carnival"], ["spotlight", "Skilido Spotlight"], ["passport", "Skill Passport"],
  ["reviews", "Leadership reviews"], ["parents", "Parents and Family Club"], ["branding", "Branding and admissions"], ["renewal", "Renewal sign-off"],
];
export const ANY = "Every programme";
export type Template = { programme: string; title: string; kind: string; dept: string; lane: string; service: number; m_from: number | null; m_to: number | null; start_day: number; every_days: number; times: number; needs_proof: boolean; after_title: string; auto: string };
const base = { programme: ANY, start_day: 0, every_days: 0, times: 1, needs_proof: true, after_title: "", auto: "" };
/** One piece of work in a month or a stretch of months. */
const at = (lane: string, service: number, title: string, kind: string, dept: string, m_from: number, m_to = m_from, o: Partial<Template> = {}): Template => ({ ...base, lane, service, title, kind, dept, m_from, m_to, ...o });
/** The same work every month of the stretch. */
const monthly = (lane: string, service: number, title: string, kind: string, dept: string, m_from: number, m_to: number): Template => at(lane, service, title, kind, dept, m_from, m_to, { every_days: 30, needs_proof: false });
/** Counted in days from the day the school goes live. */
const day = (service: number, title: string, dept: string, start_day: number): Template => ({ ...base, lane: "first30", service, title, kind: "Milestone", dept, m_from: null, m_to: null, start_day });
const three = { programme: "3L" }, leap = { programme: "LEAP" };

export const CALENDAR: Template[] = [
  at("signup", 1, "Readiness check and grade-wise programme mapping", "Calendar", "OPS", -6, -2),
  at("certification", 2, "Certify every teacher at Ayati Academy", "Training", "LND", 0, 0, { auto: "training" }),
  at("certification", 3, "Share the annual plan and weekly lesson guides", "Teacher support", "LND", 0),
  monthly("certification", 5, "Teacher refresher and in-class coaching", "Teacher support", "LND", 1, 9),
  at("kits", 4, "Deliver Student Kits and Skill Champion Kits", "Material", "LOGI", 0, 0, { auto: "material" }),
  at("kits", 6, "Set up app access for teachers and parents", "Milestone", "TECH", 0),
  ...[1, 2, 3, 4].map((n) => at("episodes", 3, `3L story episode ${n}`, "Milestone", "LND", 2 * n - 1, 2 * n, three)),
  at("performances", 5, "3L performance 1", "Participation", "LND", 4, 4, three),
  at("performances", 5, "3L performance 2", "Participation", "LND", 7, 7, three),
  at("performances", 9, "3L Championship", "Participation", "LND", 8, 8, three),
  ...[1, 2, 3, 4].map((n) => at("themes", 8, `LEAP theme ${n}`, "Milestone", "LND", 2 * n - 1, 2 * n, leap)),
  at("pitch", 8, "LEAP pitch", "Participation", "LND", 5, 5, leap),
  at("pitch", 8, "LEAP Sales Day", "Participation", "LND", 8, 8, leap),
  at("pitch", 8, "LEAP Venture Mission", "Participation", "LND", 9, 9, leap),
  at("carnival", 9, "3L Talent Carnival", "Participation", "LND", 8, 8, three),
  at("spotlight", 9, "Open Spotlight registrations", "Participation", "OPS", 4),
  at("spotlight", 9, "Run the Spotlight school round", "Participation", "OPS", 6, 7, { after_title: "Open Spotlight registrations" }),
  at("passport", 7, "Skill Passport baseline", "Milestone", "LND", 1),
  at("passport", 7, "Skill Passport mid-year review", "Milestone", "LND", 5),
  at("passport", 7, "Issue every child's Skill Passport", "Milestone", "LND", 9),
  monthly("reviews", 12, "Monthly progress review", "Review", "OPS", 1, 9),
  at("reviews", 12, "Quarter 1 leadership review", "Review", "OPS", 3),
  at("reviews", 12, "Quarter 2 leadership review", "Review", "OPS", 6),
  at("reviews", 12, "Quarter 3 leadership review", "Review", "OPS", 9),
  at("reviews", 12, "Record leadership and teacher feedback", "Feedback", "OPS", 9),
  at("reviews", 12, "Year-end leadership review", "Review", "OPS", 10),
  at("parents", 10, "Parent orientation and Family Club launch", "Milestone", "OPS", 0),
  monthly("parents", 10, "Family mission", "Participation", "OPS", 1, 9),
  at("branding", 11, "Co-branded launch creatives", "Milestone", "MKT", 0),
  at("branding", 11, "Success stories and admission assets", "Report", "MKT", 6, 9),
  at("renewal", 12, "Present the annual impact report", "Report", "OPS", 10),
  at("renewal", 1, "Agree next year's grades, levels and calendar", "Calendar", "OPS", 10),
  at("renewal", 0, "Renewal sign-off with 10% advance", "Renewal", "SALES", 10, 10, { after_title: "Present the annual impact report" }),
  day(5, "First sessions with Skill Champion support", "LND", 15),
  day(5, "Observe the first classes and give feedback", "LND", 25),
  day(10, "First parent update", "OPS", 28),
  day(12, "Leadership check-in", "OPS", 30),
];

const two = (n: number) => String(n).padStart(2, "0"), MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** The school year a sign-up belongs to: December to May starts the coming June, June to November joins the one running. */
export const yearFor = (date: string) => Number(date.slice(0, 4)) + (date.slice(5, 7) === "12" ? 1 : 0);
/** The school year on screen today. May is already the preparation month of the next one. */
export const yearNow = (date: string) => Number(date.slice(0, 4)) - (Number(date.slice(5, 7)) < 5 ? 1 : 0);
export const firstOf = (year: number, m: number) => { const d = new Date(Date.UTC(year, 5 + m, 1)); return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-01`; };
export const lastOf = (year: number, m: number) => new Date(Date.UTC(year, 6 + m, 0)).toISOString().slice(0, 10);
/** A programme covers a school year when it runs past that year's first weeks of term. */
export const coversFrom = (year: number) => firstOf(year, 3);
export const monthName = (year: number, m: number) => MON[Number(firstOf(year, m).slice(5, 7)) - 1];
export const monthsFrom = (year: number, date: string) => (Number(date.slice(0, 4)) - year) * 12 + Number(date.slice(5, 7)) - 6;
/** The 13 columns of the map: the pre-year, then May to April. */
export const COLS = 13;
export const colOf = (m: number) => Math.min(COLS - 1, Math.max(0, m + 2));
export const label = (year: number) => `${year}–${two((year + 1) % 100)}`;
/** Booking advance first, then the rest in June, September and December in the ratio 40 : 30 : 20. */
export const instalments = (rest: number, year: number) => { const a = Math.round((rest * 4) / 9), b = Math.round((rest * 3) / 9); return [{ amount: a, due: firstOf(year, 0) }, { amount: b, due: firstOf(year, 3) }, { amount: rest - a - b, due: firstOf(year, 6) }]; };
