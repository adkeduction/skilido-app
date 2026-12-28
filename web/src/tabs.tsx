// The bar along the bottom of a phone: home, your department, punching in, chat, and everything else.
import { Boxes, Building2, CalendarCheck, Compass, Inbox, LayoutList, MessagesSquare, ScanLine, type LucideIcon } from "lucide-react"; import { Link } from "wouter"; import { Glide } from "./flow.tsx"; import { DEPT } from "./ui.tsx"; import { salesHome } from "./groups.ts"; import { SHORT } from "./hub.tsx"; import type { Any } from "./lib.tsx";
/** The portal someone is in: the department on screen, or else the one they work in. The CEO works across all of them. */
export function portalOf(b: Any, path: string): string { const has = (c?: string) => !!c && b.work.some((d: Any) => d.code === c), at = path.match(/^\/(?:w|hub)\/([A-Z]+)/)?.[1]; return has(at) ? at! : b.me.ceo ? "" : b.me.depts.find(has) || b.work[0]?.code || ""; }
/** Bills are scanned by Finance, so the scanner belongs to that portal. */
export const canScan = (b: Any, path: string) => portalOf(b, path) === "FIN";
export const hasFinance = (b: Any) => b.work.some((d: Any) => d.code === "FIN");
type Tab = { to: string; l: string; I: LucideIcon; n?: number; match?: RegExp };
export function TabBar({ b, path, talk, scan }: { b: Any; path: string; talk: number; scan: () => void }) {
  const code = portalOf(b, path), cap = code === "FIN";
  const first: Tab = b.me.ceo ? { to: "/", l: "Command", I: Compass } : { to: "/", l: "Today", I: LayoutList };
  const dept: Tab = code ? { to: `/w/${code}`, l: SHORT[code] || "My team", I: DEPT[code] || Boxes, match: new RegExp(`^/(w|hub)/${code}(/|$)`) } : b.work.length ? { to: "/hub", l: "Teams", I: Boxes, match: /^\/(w|hub)(\/|$)/ } : { to: "/schools", l: "Schools", I: Building2 };
  const third: Tab = !b.punches ? { to: "/requests", l: "Requests", I: Inbox } : { to: "/me/attendance", l: "Punch", I: CalendarCheck };
  const chat: Tab = { to: "/chat", l: "Chat", I: MessagesSquare, n: talk };
  const mid = cap ? [dept] : [dept, third], lead = salesHome(b) ? [] : [first];
  const on = (t: Tab) => (t.to === "/" ? path === "/" : t.match ? t.match.test(path) : path === t.to || path.startsWith(t.to + "/")), any = [...lead, ...mid, chat].some(on);
  const one = (t: Tab) => <Link key={t.l} href={t.to} aria-current={on(t) ? "page" : undefined}><t.I />{t.l}{!!t.n && <span className="count">{t.n > 99 ? "99+" : t.n}</span>}</Link>;
  return <nav className={"tabbar" + (cap ? " hascap" : "")} aria-label="Main" key={code}><Glide on="[aria-current]" />{lead.map(one)}{mid.map(one)}{cap && <button className="cap" onClick={scan}><span><ScanLine /></span>Scan</button>}{one(chat)}<Link href="/more" aria-current={any ? undefined : "page"}><Boxes />More</Link></nav>;
}
