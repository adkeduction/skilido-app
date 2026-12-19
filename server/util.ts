// Small shared helpers: dates are Indian Standard Time, money is whole paise.
export class Fail extends Error { status: number; field?: string; constructor(status: number, message: string, field?: string) { super(message); this.status = status; this.field = field; } }
export const bad = (m: string, f?: string) => new Fail(400, m, f), denied = (m = "You don't have access to this.") => new Fail(403, m), missing = (m = "This record doesn't exist or isn't yours to see.") => new Fail(404, m);
let clock: (() => number) | null = null;
export const setClock = (f: (() => number) | null) => { clock = f; };          // tests only
export const clockSet = () => !!clock;
export const now = () => new Date(clock ? clock() : Date.now());
export const today = () => new Date(now().getTime() + 330 * 60_000).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
export const addMonths = (d: string, n: number) => { const [y, m, dd] = d.split("-").map(Number), t = new Date(Date.UTC(y, m - 1 + n, 1)), last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate(); t.setUTCDate(Math.min(dd, last)); return t.toISOString().slice(0, 10); };
export const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
export const monthStart = (d = today()) => d.slice(0, 8) + "01", monthEnd = (d = today()) => addDays(addMonths(monthStart(d), 1), -1);
export const fyStart = (d = today()) => `${+d.slice(5, 7) >= 4 ? d.slice(0, 4) : +d.slice(0, 4) - 1}-04-01`;
export const fyLabel = (d = today()) => { const y = +fyStart(d).slice(0, 4); return `${String(y).slice(2)}-${String(y + 1).slice(2)}`; };
export type Period = "day" | "week" | "month" | "quarter" | "year";
/** The calendar period containing d. Quarters and years follow the April to March financial year. */
export function span(p: Period, d = today()): { from: string; to: string; key: string } {
  if (p === "day") return { from: d, to: d, key: d };
  if (p === "week") { const from = addDays(d, -((new Date(d).getUTCDay() + 6) % 7)); return { from, to: addDays(from, 6), key: "W" + from }; }
  if (p === "month") return { from: monthStart(d), to: monthEnd(d), key: d.slice(0, 7) };
  if (p === "quarter") { const q = Math.floor(((+d.slice(5, 7) + 8) % 12) / 3), from = addMonths(fyStart(d), q * 3); return { from, to: addDays(addMonths(from, 3), -1), key: `FY${fyLabel(d)} Q${q + 1}` }; }
  const from = fyStart(d); return { from, to: addDays(addMonths(from, 12), -1), key: "FY" + fyLabel(d) };
}
export const nice = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }), monthName = (d: string) => new Date(d.slice(0, 7) + "-01").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
export const inr = (p: number) => (p < 0 ? "−" : "") + "₹" + Math.round(Math.abs(p) / 100).toLocaleString("en-IN");
/** A whole number from the address bar, kept inside sensible limits. */
export const whole = (v: any, def: number, min: number, max: number) => { const n = Math.trunc(Number(v)); return v == null || v === "" || !Number.isFinite(n) ? def : Math.min(max, Math.max(min, n)); };
export const onDay = (d: string, day: number) => d.slice(0, 8) + String(Math.min(day, +monthEnd(d).slice(8))).padStart(2, "0");
export const isDate = (s: any) => typeof s === "string" && /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
export const isId = (s: any) => typeof s === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
