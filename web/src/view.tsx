// The CEO and Super Admins: open any head's or member's HQ, to see it as they do. Looking only.
import { ChevronRight, Eye } from "lucide-react";
import { api, toast, useGet, type Any } from "./lib.tsx";
import { Ava, Head, Load, Sect } from "./ui.tsx";

const open = async (id: string) => { try { await api("/view", { id }); location.assign("/"); } catch (e: any) { toast(e.message, true); } };
export default function Screens() {
  const q = useGet<Any>("/view");
  return <><Head title="Team screens" /><p className="soft" style={{ marginBottom: 14 }}>Open someone's HQ exactly as they see it. You can look but not change anything there. Make changes from your own HQ.</p>
    <Load q={q}>{(d) => [["Heads", d.people.filter((p: Any) => p.heads.length)], ["Team members", d.people.filter((p: Any) => !p.heads.length)]].map(([title, list]: any) => !!list.length && <Sect key={title} title={title}><div className="list">{list.map((p: Any) => <button key={p.id} type="button" className="item go" onClick={() => open(p.id)}><Ava name={p.name} /><span className="grow">{p.name}<br /><span className="sub">{p.heads.length ? `Head of ${p.heads.join(", ")}` : p.title}</span></span><ChevronRight className="chev" /></button>)}</div></Sect>)}</Load></>;
}
/** Always on screen while you look at someone else's HQ. */
export const Viewing = ({ name }: { name: string }) => <div className="viewing" role="status"><Eye aria-hidden /><span>Viewing as <b>{name}</b>, view only</span><button type="button" className="btn s" onClick={async () => { await api("/view/stop", {}); location.assign("/view"); }}>Exit</button></div>;
