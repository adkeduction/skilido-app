// The bar along the bottom of a phone. It changes with the portal: each team gets the two lists it opens most.
import { BookOpenCheck, Boxes, Building2, Bug, CalendarCheck, Compass, FileCheck2, GraduationCap, Handshake, Inbox, LayoutList, Lightbulb, ListChecks, MapPin, Megaphone, MessagesSquare, Package, ReceiptText, Rocket, ScanLine, Truck, UserPlus, Users, type LucideIcon } from "lucide-react"; import { Link } from "wouter"; import { Glide } from "./flow.tsx"; import { movedTo } from "./groups.ts"; import type { Any } from "./lib.tsx";
const OWN: Record<string, [string, string, LucideIcon][]> = {
  SALES: [["deal", "Deals", Handshake], ["visit", "Visits", MapPin]], MKT: [["lead", "Leads", UserPlus], ["post", "Posts", Megaphone], ["campaign", "Campaigns", Megaphone]], OPS: [["launch", "Launches", Rocket], ["issue", "Issues", Bug]],
  LOGI: [["need", "Deliveries", Truck], ["item", "Stock", Package]], LND: [["content", "Content", BookOpenCheck], ["session", "Training", GraduationCap]], TECH: [["issue", "Issues", Bug], ["feature", "Roadmap", Lightbulb]],
  FIN: [["invoices", "Invoices", ReceiptText], ["bills", "Bills", FileCheck2]], HR: [["people", "People", Users], ["candidate", "Hiring", UserPlus], ["attendance", "Attendance", CalendarCheck]],
};
/** The portal someone is in: the department on screen, or else the one they work in. The CEO works across all of them. */
export function portalOf(b: Any, path: string): string { const has = (c?: string) => !!c && b.work.some((d: Any) => d.code === c), at = path.match(/^\/w\/([A-Z]+)/)?.[1]; return has(at) ? at! : b.me.ceo ? "" : b.me.depts.find(has) || b.work[0]?.code || ""; }
/** Bills are scanned by Finance, so the scanner belongs to that portal. */
export const canScan = (b: Any, path: string) => portalOf(b, path) === "FIN";
export const hasFinance = (b: Any) => b.work.some((d: Any) => d.code === "FIN");
type Tab = { to: string; l: string; I: LucideIcon; n?: number };
export function TabBar({ b, path, talk, scan }: { b: Any; path: string; talk: number; scan: () => void }) {
  const code = portalOf(b, path), dept = b.work.find((d: Any) => d.code === code), cap = code === "FIN", own: Tab[] = (OWN[code] || []).filter(([id]) => dept.tabs.some((t: Any) => t.id === id)).map(([id, l, I]) => ({ to: movedTo(b, code, id) || `/w/${code}/${id}`, l, I }));
  const spare: Tab[] = [...(!own.length && dept?.tabs.some((t: Any) => t.id === "plan") ? [{ to: `/w/${code}/plan`, l: "Work plan", I: ListChecks }] : []), { to: "/requests", l: "Requests", I: Inbox }, ...(b.schools ? [{ to: "/schools", l: "Schools", I: Building2 }] : []), { to: "/me/time", l: "Leave", I: CalendarCheck }], mid = [...own, ...spare].slice(0, cap ? 1 : 2);
  const on = (t: Tab) => (t.to === "/" ? path === "/" : path === t.to || path.startsWith(t.to + "/")), first: Tab = b.me.ceo ? { to: "/", l: "Command", I: Compass } : { to: "/", l: "Today", I: LayoutList }, chat: Tab = { to: "/chat", l: "Chat", I: MessagesSquare, n: talk }, any = [first, ...mid, chat].some(on);
  const one = (t: Tab) => <Link key={t.to} href={t.to} aria-current={on(t) ? "page" : undefined}><t.I />{t.l}{!!t.n && <span className="count">{t.n > 99 ? "99+" : t.n}</span>}</Link>;
  return <nav className={"tabbar" + (cap ? " hascap" : "")} aria-label="Main" key={code}><Glide on="[aria-current]" />{one(first)}{mid.map(one)}{cap && <button className="cap" onClick={scan}><span><ScanLine /></span>Scan</button>}{one(chat)}<Link href="/more" aria-current={any ? undefined : "page"}><Boxes />More</Link></nav>;
}
