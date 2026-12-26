import { useRef, useState } from "react"; import { FileUp, Upload } from "lucide-react";
import { api, refresh, s, toast, useBoot, type Any } from "./lib.tsx"; import { Do, Modal } from "./ui.tsx"; import { sendRaw } from "./files.tsx"; import { csv } from "./sheet.tsx";

const template = () => csv("leads-template", ["School", "City", "Contact", "Phone", "Email", "Source", "Students", "Interest", "Notes"], [["Example Public School", "Hyderabad", "Principal's name", "9000000000", "", "Event", "600", "Warm", "Asked for a demo"]]);
export function UploadLeads() {
  const b = useBoot(), [open, set] = useState(false);
  if (!(b.me.ceo || b.me.depts.includes("MKT") || b.me.heads.includes("MKT"))) return null;
  return <><button className="btn" onClick={() => set(true)}><Upload />Upload leads</button>{open && <Box close={() => set(false)} />}</>;
}
function Box({ close }: { close: () => void }) {
  const b = useBoot(), file = useRef<HTMLInputElement>(null), [from, setFrom] = useState("Event"), [r, setR] = useState<Any | null>(null), [e, err] = useState<any>(null), [busy, wait] = useState(false);
  const read = async (x: File) => { wait(true); err(null); setR(null); try { setR(await sendRaw(`/leads/read?platform=${encodeURIComponent(from)}`, x)); } catch (z) { err(z); } wait(false); };
  const ready = r ? r.rows.filter((x: Any) => !x.problem) : [], sources: string[] = b.kinds.lead?.f.platform?.o || [from];
  const save = async () => { const g = await api("/leads/add", { rows: r!.rows }); refresh(); toast(`${s(g.added, "lead")} added`); close(); };
  return <Modal big title="Upload leads" close={close}><div className="db stack"><p className="soft">Choose an Excel, CSV or Word file with a School column. Nothing is saved until you add.</p>
    <div className="row wrap"><button className="btn" onClick={() => file.current?.click()}><FileUp />Choose the file</button><input ref={file} type="file" className="vh" accept=".xlsx,.csv,.txt,.docx" tabIndex={-1} aria-label="Leads file" onChange={(x) => { const n = x.target.files?.[0]; if (n) void read(n); x.target.value = ""; }} /><label className="row small soft">If the file has no source <select className="in" value={from} onChange={(x) => setFrom(x.target.value)}>{sources.map((p) => <option key={p}>{p}</option>)}</select></label><button className="btn q" onClick={template}>Template</button></div>
    {e && <p className="note" role="alert">{e.message}</p>}{busy && <p className="soft" role="status">Reading the file…</p>}
    {r && <div className="list">{r.rows.slice(0, 100).map((x: Any, i: number) => <div className="item" key={i}><span className="grow"><span className="ttl">{x.name || "No name"}</span><span className="sub">{[x.city, x.contact_name, x.phone, x.email, x.platform].filter(Boolean).join(", ")}</span>{x.problem && <span className="sub warn">{x.problem}</span>}</span></div>)}{r.rows.length > 100 && <p className="small soft">And {r.rows.length - 100} more rows.</p>}</div>}</div>
    <div className="df"><span className="grow small soft" role="status">{r && `${ready.length} of ${r.rows.length} will be added.`}</span><button className="btn q x-cancel" onClick={close}>Cancel</button>{ready.length ? <Do cls="btn p" run={save}>{`Add ${s(ready.length, "lead")}`}</Do> : <button className="btn p" disabled>Add leads</button>}</div></Modal>;
}
