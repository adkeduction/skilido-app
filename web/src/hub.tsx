// The list of departments behind the phone's Teams tab. A department itself opens with its tabs, the same as on a laptop (/w/CODE).
import "./hub.css";
import { Link, Redirect } from "wouter";
import { useBoot, type Any } from "./lib.tsx";
import { DeptIcon, Head } from "./ui.tsx";

export const SHORT: Record<string, string> = { SALES: "Sales", MKT: "Marketing", OPS: "Operations", LOGI: "Logistics", LND: "Learning", TECH: "Tech", FIN: "Finance", HR: "HR", LEAD: "Leadership" };

export default function Hub({ code }: { code?: string }) {
  const b = useBoot(), only = code || (b.work.length === 1 ? b.work[0].code : "");
  if (only) return <Redirect to={`/w/${only}`} replace />;
  return <div className="hub"><Head title="Departments" /><div className="hub-grid">{b.work.map((d: Any) => <Link key={d.code} href={`/w/${d.code}`}><span className="hub-i"><DeptIcon code={d.code} /></span><span>{SHORT[d.code] || d.name}</span></Link>)}</div></div>;
}
