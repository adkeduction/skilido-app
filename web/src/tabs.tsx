// The bar along the bottom of a phone. Four or five places, each an icon over its name; the one you are in is filled.
// Someone in Sales has their own sections here, so every part of the job is one tap away. Everyone else has home, their department, chat and the rest.
import { Boxes, Building2, CalendarCheck, Compass, House, Inbox, Layers, LayoutGrid, LayoutList, MessageCircle, ScanLine, Wallet, type LucideIcon } from "lucide-react"; import { Link } from "wouter"; import { DEPT } from "./ui.tsx"; import { groupsOf, salesHome } from "./groups.ts"; import { SHORT } from "./hub.tsx"; import type { Any } from "./lib.tsx";
/** The portal someone is in: the department on screen, or else the one they work in. The CEO works across all of them. */
export function portalOf(b: Any, path: string): string { const has = (c?: string) => !!c && b.work.some((d: Any) => d.code === c), at = path.match(/^\/(?:w|hub)\/([A-Z]+)/)?.[1]; return has(at) ? at! : b.me.ceo ? "" : b.me.depts.find(has) || b.work[0]?.code || ""; }
/** Bills are scanned by Finance, so the scanner belongs to that portal. */
export const canScan = (b: Any, path: string) => portalOf(b, path) === "FIN";
export const hasFinance = (b: Any) => b.work.some((d: Any) => d.code === "FIN");
type Tab = { to: string; l: string; I: LucideIcon; n?: number; match?: RegExp };
const SELLS: Record<string, LucideIcon> = { Home: House, Pipeline: Layers, Schools: Building2, Incentives: Wallet };
const sales = (b: Any) => (salesHome(b) ? groupsOf(b, b.work.find((d: Any) => d.code === "SALES")) : []);
/** True where the bar itself holds the department's sections, so the page needs no second row of them. */
export const barHolds = (b: Any, code: string) => code === "SALES" && !!salesHome(b);
/** The sections that don't fit on the bar. They are on the More page. */
export const offBar = (b: Any): { to: string; l: string; id: string }[] => sales(b).filter((g) => !SELLS[nameOf(g)]).map((g) => ({ to: `/w/SALES/${g.parts[0].id}`, l: g.label, id: g.parts[0].id }));
const HOLDS: Record<string, string> = { incentive: "Incentives", school: "Schools" };
const nameOf = (g: { label: string; parts: { id: string }[] }) => HOLDS[g.parts[0].id] || g.label;
export function TabBar({ b, path, talk, scan }: { b: Any; path: string; talk: number; scan: () => void }) {
  const code = portalOf(b, path), cap = code === "FIN", mine = code === "SALES" ? sales(b).filter((g) => SELLS[nameOf(g)]) : [];
  const first: Tab = b.me.ceo ? { to: "/", l: "Command", I: Compass } : { to: "/", l: "Today", I: LayoutList };
  const dept: Tab = code ? { to: `/w/${code}`, l: SHORT[code] || "My team", I: DEPT[code] || Boxes, match: new RegExp(`^/(w|hub)/${code}(/|$)`) } : b.work.length ? { to: "/hub", l: "Teams", I: Boxes, match: /^\/(w|hub)(\/|$)/ } : { to: "/schools", l: "Schools", I: Building2 };
  const third: Tab = !b.punches ? { to: "/requests", l: "Requests", I: Inbox } : { to: "/me/attendance", l: "Punch", I: CalendarCheck };
  const chat: Tab = { to: "/chat", l: "Chat", I: MessageCircle, n: talk };
  const tabs: Tab[] = mine.length ? mine.map((g, i) => ({ to: `/w/SALES/${g.parts[0].id}`, l: nameOf(g), I: SELLS[nameOf(g)], match: new RegExp(`^/w/SALES/(${g.parts.map((p) => p.id).join("|")})(/|$)${i ? "" : "|^/w/SALES/?$"}`) })) : [first, dept, ...(cap ? [] : [third]), chat];
  const on = (t: Tab) => (t.to === "/" ? path === "/" : t.match ? t.match.test(path) : path === t.to || path.startsWith(t.to + "/")), any = tabs.some(on);
  const one = (t: Tab) => <Link key={t.l} href={t.to} aria-current={on(t) ? "page" : undefined} className={"ti-" + t.l.toLowerCase().replace(/\W/g, "")}><span className="tbi"><t.I aria-hidden />{!!t.n && <span className="count">{t.n > 99 ? "99+" : t.n}</span>}</span>{t.l}</Link>;
  return <nav className="tabbar" aria-label="Main" key={code}>{tabs.slice(0, 2).map(one)}{cap && <button type="button" className="cap" onClick={scan}><span className="tbi"><ScanLine aria-hidden /></span>Scan</button>}{tabs.slice(2).map(one)}<Link href="/more" className="ti-more" aria-current={any ? undefined : "page"}><span className="tbi"><LayoutGrid aria-hidden /></span>More</Link></nav>;
}
