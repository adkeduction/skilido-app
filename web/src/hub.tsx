// The department page behind the second phone tab: every list of the department as a large button, grouped the way the department works.
import "./hub.css";
import { Link } from "wouter";
import { AlarmClock, BadgeCheck, BarChart3, BookOpen, Boxes, Briefcase, Bug, Building2, CalendarCheck, ChevronRight, ClipboardList, FileCheck2, FileText, FolderOpen, GraduationCap, Handshake, IndianRupee, LayoutDashboard, Lightbulb, ListChecks, MapPin, Megaphone, Package, ReceiptText, Rocket, ShieldCheck, Truck, UserPlus, Users, Wallet, type LucideIcon } from "lucide-react";
import { useBoot, type Any } from "./lib.tsx";
import { DeptIcon, Empty, Head } from "./ui.tsx";
import { groupsOf, movedTo } from "./groups.ts";

export const SHORT: Record<string, string> = { SALES: "Sales", MKT: "Marketing", OPS: "Operations", LOGI: "Logistics", LND: "Learning", TECH: "Tech", FIN: "Finance", HR: "HR", LEAD: "Leadership" };
const ICON: Record<string, LucideIcon> = { overview: LayoutDashboard, team: Users, results: BarChart3, desk: ListChecks, deal: Handshake, quote: ReceiptText, visit: MapPin, resource: FolderOpen, plan: CalendarCheck, lead: UserPlus, campaign: Megaphone, adstat: BarChart3, post: Megaphone, creative: Lightbulb, webstat: BarChart3, launch: Rocket, need: Truck, service: BadgeCheck, opsvisit: MapPin, issue: Bug, commitment: BadgeCheck, risk: ShieldCheck, feedback: ClipboardList, compliance: ShieldCheck, item: Package, moves: Boxes, asset: Boxes, orders: FileCheck2, vendor: Building2, content: BookOpen, session: GraduationCap, incident: AlarmClock, system: Boxes, feature: Lightbulb, sprint: ListChecks, release: Rocket, product: Package, subscription: Wallet, entries: ClipboardList, ledger: BookOpen, sheet: FileText, invoices: ReceiptText, bills: FileCheck2, claims: IndianRupee, payroll: Wallet, filing: FileText, profit: BarChart3, cash: IndianRupee, budget: Wallet, spend: BarChart3, profitability: BarChart3, opening: Briefcase, candidate: UserPlus, interview: Users, people: Users, onboarding: BadgeCheck, paper: FolderOpen, letters: FileText, review: ClipboardList, course: GraduationCap, concern: ShieldCheck, attendance: CalendarCheck, holiday: CalendarCheck };

function One({ code }: { code: string }) {
  const b = useBoot(), d = b.work.find((x: Any) => x.code === code);
  if (!d) return <Empty>That department isn't one of yours.</Empty>;
  const groups = groupsOf(b, d), to = (id: string) => movedTo(b, code, id) || `/w/${code}/${id}`;
  return <div className="hub"><Head title={d.name} />
    {groups.map((g) => { const big = g.label === "Overview"; return <section key={g.label}>{!big && <h2>{g.label}</h2>}<div className={"hub-grid" + (big ? " big" : "")}>{g.parts.map((p) => { const I = ICON[p.id] || FileText; return <Link key={p.id} href={to(p.id)}><span className="hub-i"><I aria-hidden /></span><span>{p.label}</span>{big && <ChevronRight className="chev" aria-hidden />}</Link>; })}</div></section>; })}
    {code === "HR" || code === "FIN" ? <section><h2>Attendance</h2><div className="hub-grid"><Link href="/late"><span className="hub-i"><AlarmClock aria-hidden /></span><span>Late report</span></Link></div></section> : null}
  </div>;
}
export default function Hub({ code }: { code?: string }) {
  const b = useBoot(), only = code || (b.work.length === 1 ? b.work[0].code : "");
  if (only) return <One code={only} />;
  return <div className="hub"><Head title="Departments" /><div className="hub-grid">{b.work.map((d: Any) => <Link key={d.code} href={`/hub/${d.code}`}><span className="hub-i"><DeptIcon code={d.code} /></span><span>{SHORT[d.code] || d.name}</span></Link>)}</div></div>;
}
