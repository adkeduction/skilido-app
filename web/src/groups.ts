// Which lists sit together under one tab. The server still decides what each person may open; this only arranges it.
import type { Any } from "./lib.tsx";
const G: Record<string, [string, string[]][]> = {
  SALES: [["Overview", ["overview", "team", "results"]], ["My day", ["desk"]], ["Pipeline", ["deal", "quote", "visit"]], ["Resources", ["resource"]]],
  MKT: [["Overview", ["overview", "results", "webstat"]], ["Leads", ["lead"]], ["Campaigns", ["campaign", "adstat", "post", "creative"]], ["Resources", ["resource"]]],
  OPS: [["Overview", ["overview"]], ["Onboarding", ["launch", "need", "service", "opsvisit"]], ["Issues", ["issue", "commitment", "risk", "feedback"]], ["Compliance", ["compliance"]]],
  LOGI: [["Overview", ["overview"]], ["Deliveries", ["need"]], ["Stock", ["item", "moves", "asset"]], ["Orders", ["orders", "vendor"]]],
  LND: [["Overview", ["overview"]], ["Content", ["content", "need"]], ["Training", ["session", "feedback"]]],
  TECH: [["Overview", ["overview"]], ["Issues", ["issue", "incident", "system"]], ["Roadmap", ["feature", "sprint", "release"]], ["Products", ["product", "subscription"]]],
  FIN: [["Overview", ["overview"]], ["Cash book", ["entries", "bank", "ledger", "filing"]], ["Invoices", ["invoices"]], ["Money out", ["bills", "claims", "payroll", "subscription"]], ["Reports", ["sheet", "profit", "cash", "budget", "spend", "profitability"]]],
  HR: [["Overview", ["overview"]], ["People", ["people", "paper", "review", "course"]], ["Attendance", ["attendance", "holiday"]], ["Payroll", ["payroll"]], ["Hiring", ["candidate"]]],
};
const CALL: Any = { "SALES/overview": "Summary", "MKT/overview": "Summary", "SALES/deal": "Deals", "MKT/webstat": "Website", "OPS/launch": "Launches" };
/** The same list can belong to two departments. Someone who sees both finds it once, here. */
const HOME: Record<string, string> = { resource: "MKT", need: "LOGI", feedback: "OPS", subscription: "FIN" };
/** Where a list has moved to for this person, or nothing when it is at home. */
export function movedTo(b: Any, dept: string, tab: string) {
  if (tab === "school" && b.kinds.school && b.schools) return "/schools";
  const h = HOME[tab]; return h && h !== dept && b.work.some((d: Any) => d.code === h && d.tabs.some((t: Any) => t.id === tab)) ? `/w/${h}/${tab}` : "";
}
export type Group = { label: string; parts: { id: string; label: string }[] };
export function groupsOf(b: Any, d: Any): Group[] {
  const left = new Map<string, Any>(d.tabs.filter((t: Any) => !movedTo(b, d.code, t.id) && !(b.me.ceo && t.id === "desk")).map((t: Any) => [t.id, t])), out: Group[] = [];
  for (const [label, ids] of G[d.code] || []) { const parts = ids.filter((i) => left.has(i)).map((i) => { const t = left.get(i)!; left.delete(i); return { id: i, label: CALL[`${d.code}/${i}`] || t.label }; }); if (parts.length) out.push({ label: parts.length === 1 && parts[0].id !== "overview" ? d.tabs.find((t: Any) => t.id === parts[0].id).label : label, parts }); }
  for (const t of left.values()) out.push({ label: t.label, parts: [{ id: t.id, label: t.label }] });   // anything new on the server still shows
  // someone without the summary starts on their own day
  if (!left.size && d.code === "SALES" && !d.tabs.some((t: Any) => t.id === "overview")) out.sort((x, y) => +(y.label === "My day") - +(x.label === "My day"));
  return out;
}
