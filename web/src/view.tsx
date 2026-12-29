// The CEO and Super Admins: open any head's or member's HQ, to see it as they do. The CEO looks only; a Super Admin can also act there.
import { ChevronRight, Compass, Eye } from "lucide-react";
import { api, toast, useGet, type Any, stay } from "./lib.tsx";
import { Ava, DEPT, Head, Load, Sect } from "./ui.tsx";

const open = async (id: string) => { try { await api("/view", { id }); stay(); location.assign("/"); } catch (e: any) { toast(e.message, true); } };
export default function Screens() {
  const q = useGet<Any>("/view");
  return <><Head title="Team screens" /><p className="soft" style={{ marginBottom: 14 }}>Open someone's HQ exactly as they see it. {q.data?.act ? "What you do there is saved as them, and the activity record shows it was you." : "You can look but not change anything there. Make changes from your own HQ."}</p>
    <Load q={q}>{(d) => [["Heads", d.people.filter((p: Any) => p.heads.length)], ["Team members", d.people.filter((p: Any) => !p.heads.length)]].map(([title, list]: any) => !!list.length && <Sect key={title} title={title}><div className="list">{list.map((p: Any) => <button key={p.id} type="button" className="item go" onClick={() => open(p.id)}><Ava name={p.name} /><span className="grow">{p.name}<br /><span className="sub">{p.heads.length ? `Head of ${p.heads.join(", ")}` : p.title}</span></span><ChevronRight className="chev" /></button>)}</div></Sect>)}</Load></>;
}
/** After signing in, someone who is the CEO and also heads departments chooses which HQ to open. */
export function Portals({ list, name }: { list: Any[]; name: string }) {
  const go = async (code: string) => { try { await api("/portal", { code }); stay(); location.assign("/"); } catch (e: any) { toast(e.message, true); } };
  return <div className="gate"><div><div className="brand"><img src="/skilido.webp" alt="Skilido" width="134" height="40" /><b>HQ</b></div><div><h1>Where to, {name.split(" ")[0]}?</h1><p className="soft" style={{ marginTop: 6 }}>Choose the portal to open. You can switch at any time.</p></div>
    <div className="sections">{list.map((p) => { const I = p.code === "LEAD" ? Compass : DEPT[p.code]; return <button key={p.code} type="button" onClick={() => go(p.code)}><span className="sections-i"><I aria-hidden /></span><span className="grow"><b>{p.name}</b></span><ChevronRight aria-hidden /></button>; })}</div></div></div>;
}
export const switchPortal = async () => { try { await api("/portal", { code: "" }); stay(); location.assign("/"); } catch (e: any) { toast(e.message, true); } };
/** Always on screen while you look at someone else's HQ. */
export const Viewing = ({ name, act }: { name: string; act?: boolean }) => <div className="viewing" role="status"><Eye aria-hidden /><span>{act ? "Acting as" : "Viewing as"} <b>{name}</b>, {act ? "changes are saved" : "view only"}</span><button type="button" className="btn s" onClick={async () => { await api("/view/stop", {}); stay(); location.assign("/view"); }}>Exit</button></div>;
