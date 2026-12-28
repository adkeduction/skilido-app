// Which lists sit together under one tab. The server still decides what each person may open; this only arranges it.
import type { Any } from "./lib.tsx";
const G: Record<string, [string, string[]][]> = {
  SALES: [["Overview", ["overview", "team", "results", "lifecycle"]], ["Today", ["desk"]], ["Pipeline", ["deal", "proposal", "quote", "visit"]], ["School work", ["delivery"]], ["Resources", ["resource"]], ["Work plan", ["plan"]]],
  MKT: [["Overview", ["overview", "results", "webstat"]], ["Leads", ["lead"]], ["Campaigns", ["campaign", "adstat", "post", "creative"]], ["School work", ["delivery"]], ["Resources", ["resource"]], ["Work plan", ["plan"]]],
  OPS: [["Schools", ["overview"]], ["Services", ["delivery", "service", "opsvisit"]], ["Issues and reviews", ["issue", "reviews", "feedback", "risk", "commitment"]], ["Set up", ["calendar", "steps"]], ["More", ["launch", "need", "compliance", "proposal", "plan", "lifecycle"]]],
  LOGI: [["Overview", ["overview"]], ["Deliveries", ["need"]], ["Stock", ["item", "moves", "asset"]], ["Orders", ["orders", "vendor"]], ["School work", ["delivery"]], ["Work plan", ["plan"]]],
  LND: [["Overview", ["overview"]], ["Content", ["content", "need"]], ["Training", ["session", "feedback"]], ["School work", ["delivery"]], ["Work plan", ["plan"]]],
  TECH: [["Overview", ["overview"]], ["Issues", ["issue", "incident", "system"]], ["Roadmap", ["feature", "sprint", "release"]], ["Products", ["product", "subscription"]], ["School work", ["delivery"]], ["Work plan", ["plan"]]],
  FIN: [["Overview", ["overview"]], ["Books", ["entries", "ledger", "sheet"]], ["Invoices", ["invoices"]], ["Money out", ["bills", "claims", "payroll", "subscription"]], ["GST and tax", ["filing"]], ["Reports", ["profit", "cash", "budget", "spend", "profitability"]], ["Work plan", ["plan"]]],
  HR: [["Overview", ["overview"]], ["Hiring", ["opening", "candidate", "interview"]], ["People", ["people", "onboarding", "paper", "letters"]], ["Concerns", ["concern"]], ["Time", ["attendance", "holiday"]], ["Payroll", ["payroll"]], ["Work plan", ["plan"]]],
};
const CALL: Any = { "SALES/overview": "Summary", "MKT/overview": "Summary", "SALES/deal": "Deals", "MKT/webstat": "Website", "OPS/overview": "Schools", "OPS/launch": "Onboarding records" };
/** The same list can belong to two departments. Someone who sees both finds it once, here. */
const HOME: Record<string, string> = { resource: "MKT", need: "LOGI", feedback: "OPS", subscription: "FIN" };
/** Someone in Sales has their day inside Sales, so it is not repeated in the main menu and HQ opens straight on it. */
export const salesHome = (b: Any): string => !b.me.ceo && b.me.depts.includes("SALES") && b.work.some((d: Any) => d.code === "SALES" && d.tabs.some((t: Any) => t.id === "desk")) ? "/w/SALES/desk" : "";
/** Where a list has moved to for this person, or nothing when it is at home. */
export function movedTo(b: Any, dept: string, tab: string) {
  if (tab === "school" && b.kinds.school && b.schools) return "/schools";
  const h = HOME[tab]; return h && h !== dept && b.work.some((d: Any) => d.code === h && d.tabs.some((t: Any) => t.id === tab)) ? `/w/${h}/${tab}` : "";
}
export type Group = { label: string; parts: { id: string; label: string }[] };
export function groupsOf(b: Any, d: Any): Group[] {
  const left = new Map<string, Any>(d.tabs.filter((t: Any) => !movedTo(b, d.code, t.id) && !(b.me.ceo && !b.me.superAdmin && t.id === "desk")).map((t: Any) => [t.id, t])), out: Group[] = [];
  for (const [label, ids] of G[d.code] || []) { const parts = ids.filter((i) => left.has(i)).map((i) => { const t = left.get(i)!; left.delete(i); return { id: i, label: CALL[`${d.code}/${i}`] || t.label }; }); if (parts.length) out.push({ label: parts.length === 1 && parts[0].id !== "overview" ? d.tabs.find((t: Any) => t.id === parts[0].id).label : label, parts }); }
  for (const t of left.values()) out.push({ label: t.label, parts: [{ id: t.id, label: t.label }] });   // anything new on the server still shows
  // someone without the summary starts on their own day
  if (!left.size && d.code === "SALES" && !d.tabs.some((t: Any) => t.id === "overview")) out.sort((x, y) => +(y.label === "Today") - +(x.label === "Today"));
  return out;
}
