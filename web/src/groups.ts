// Which lists sit together under one tab. The server still decides what each person may open; this only arranges it.
import type { Any } from "./lib.tsx";
const G: Record<string, [string, string[]][]> = {
  SALES: [["Overview", ["results", "team", "overview"]], ["Today", ["desk"]], ["Pipeline", ["deal", "proposal", "quote", "visit"]], ["Schools", ["school", "lifecycle"]], ["Commissions", ["incentive"]], ["Resources", ["resource"]], ["Work plan", ["plan"]]],
  MKT: [["Overview", ["overview", "results", "webstat"]], ["Leads", ["lead"]], ["Campaigns", ["campaign", "adstat", "post", "creative"]], ["Schools", ["school", "delivery"]], ["Resources", ["resource"]], ["Work plan", ["plan"]]],
  OPS: [["Overview", ["overview"]], ["Schools", ["launch", "lifecycle"]], ["Tasks", ["issue", "delivery", "commitment", "opsvisit", "reviews", "need", "compliance", "service", "risk", "feedback", "help"]], ["Resources", ["resource"]], ["Settings", ["calendar", "steps", "proposal", "plan"]]],
  LOGI: [["Overview", ["overview"]], ["Deliveries", ["need"]], ["Stock", ["item", "moves", "asset"]], ["Orders", ["orders", "vendor"]], ["Schools", ["school", "delivery"]], ["Work plan", ["plan"]]],
  LND: [["Overview", ["overview"]], ["Content", ["content", "need"]], ["Training", ["session", "feedback"]], ["Schools", ["school", "delivery"]], ["Work plan", ["plan"]]],
  TECH: [["Overview", ["overview"]], ["Issues", ["issue", "incident", "system"]], ["Roadmap", ["feature", "sprint", "release"]], ["Products", ["product", "subscription"]], ["Schools", ["school", "delivery"]], ["Work plan", ["plan"]]],
  FIN: [["Overview", ["overview"]], ["Books", ["entries", "ledger", "sheet"]], ["Invoices", ["invoices", "mail"]], ["Money out", ["bills", "claims", "incentive", "payroll", "subscription"]], ["GST and tax", ["filing"]], ["Reports", ["profit", "cash", "budget", "spend", "profitability"]], ["Schools", ["school"]], ["Work plan", ["plan"]]],
  HR: [["Overview", ["overview"]], ["Hiring", ["opening", "candidate", "interview"]], ["People", ["people", "onboarding", "paper", "letters"]], ["Emails", ["mail"]], ["Concerns", ["concern"]], ["Time", ["attendance", "holiday"]], ["Payroll", ["payroll"]], ["Work plan", ["plan"]]],
};
const CALL: Any = { "OPS/delivery": "Services", "OPS/opsvisit": "Visits", "OPS/reviews": "Reviews", "OPS/need": "Kits", "OPS/issue": "Department work", "OPS/launch": "All schools", "OPS/compliance": "Compliance", "OPS/commitment": "Promises", "OPS/calendar": "Year plan", "OPS/steps": "30-day steps", "OPS/proposal": "Approvals", "OPS/plan": "Work plan", "SALES/overview": "Summary", "MKT/overview": "Summary", "SALES/deal": "Deals", "MKT/webstat": "Website", "SALES/school": "All schools", "MKT/school": "All schools", "LOGI/school": "All schools", "LND/school": "All schools", "TECH/school": "All schools", "SALES/lifecycle": "Overview", "SALES/incentive": "Commissions", "MKT/delivery": "School work", "LOGI/delivery": "School work", "LND/delivery": "School work", "TECH/delivery": "School work" };
/** Still open from a link or from inside a school, but not offered as a chip: the school's own view covers them. */
const QUIET = ["OPS/lifecycle", "OPS/service", "OPS/risk", "OPS/feedback", "SALES/quote"];
/** Someone whose schools are the Operations tab has no second Schools list in the menu. */
export const opsHome = (b: Any): boolean => b.portal === "OPS" || (!b.me.ceo && b.me.depts.includes("OPS") && !b.me.depts.includes("SALES"));
/** The CEO and the Super Admin see every school from the main menu. Everyone else finds schools inside their department. */
const allSchools = (b: Any): boolean => !!(b.me.ceo || b.me.superAdmin);
export const menuSchools = (b: Any): boolean => !!b.schools && !opsHome(b) && (allSchools(b) || !b.work.some((d: Any) => d.tabs.some((t: Any) => t.id === "school")));
/** The same list can belong to two departments. Someone who sees both finds it once, here. */
const HOME: Record<string, string> = { resource: "MKT", need: "LOGI", feedback: "OPS", subscription: "FIN" };
/** Someone in Sales has their day inside Sales, so it is not repeated in the main menu and HQ opens straight on it. */
export const salesHome = (b: Any): string => !b.me.ceo && b.me.depts.includes("SALES") && b.work.some((d: Any) => d.code === "SALES" && d.tabs.some((t: Any) => t.id === "desk")) ? "/w/SALES/desk" : "";
/** Where a list has moved to for this person, or nothing when it is at home. */
export function movedTo(b: Any, dept: string, tab: string) {
  if (tab === "help") return "/requests";   // one Requests page holds help between teams too
  if (dept === "SALES" && tab === "delivery") return "/w/SALES/school";
  if (tab === "school" && b.kinds.school && b.schools) return dept === "OPS" ? "/w/OPS/launch" : allSchools(b) ? "/schools" : "";
  const h = HOME[tab]; return h && h !== dept && b.work.some((d: Any) => d.code === h && d.tabs.some((t: Any) => t.id === tab)) ? `/w/${h}/${tab}` : "";
}
/** No section shows more than three tabs. The first two stay in place; the third holds the rest, or the one that is open. */
export function threeTabs<T extends { id: string; quiet?: boolean }>(parts: T[], at: string): { show: T[]; rest: T[] } {
  const seen = parts.filter((p) => !p.quiet || p.id === at);
  return seen.length <= 3 ? { show: seen, rest: [] } : { show: seen.slice(0, 2), rest: seen.slice(2) };
}
export type Group = { label: string; parts: { id: string; label: string; quiet?: boolean }[] };
export function groupsOf(b: Any, d: Any): Group[] {
  const left = new Map<string, Any>(d.tabs.filter((t: Any) => !movedTo(b, d.code, t.id) && !(b.me.ceo && !b.me.superAdmin && t.id === "desk")).map((t: Any) => [t.id, t])), out: Group[] = [];
  // someone who works in Sales, head or not, starts at Home: their day first, then the figures. A head also finds the team there.
  const own = d.code === "SALES" && left.has("desk") && !b.me.ceo, plan: [string, string[]][] = own ? [["Home", ["desk", "results", "team", "overview"]], ...G.SALES.filter(([l]) => l !== "Overview" && l !== "Today")] : G[d.code] || [];
  if (own) { const r = left.get("results"); if (r) left.set("results", { ...r, label: "Overview" }); const t = left.get("desk"); left.set("desk", { ...t, label: "Today" }); }
  for (const [label, ids] of plan) { const parts = ids.filter((i) => left.has(i)).map((i) => { const t = left.get(i)!; left.delete(i); return { id: i, label: CALL[`${d.code}/${i}`] || t.label, quiet: QUIET.includes(`${d.code}/${i}`) }; }); if (parts.length) out.push({ label: parts.length === 1 && parts[0].id !== "overview" && d.code !== "OPS" ? d.tabs.find((t: Any) => t.id === parts[0].id).label : label, parts }); }
  for (const t of left.values()) out.push({ label: t.label, parts: [{ id: t.id, label: t.label }] });   // anything new on the server still shows
  return out;
}
