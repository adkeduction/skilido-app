// The April sign-off: eight points, three names and the signed copy, for one school's year.
import { useState } from "react"; import { ChevronRight } from "lucide-react";
import { FileField, Files } from "./files.tsx";
import { api, day, iso, refresh, toast, useBoot, useGet, type Any } from "./lib.tsx";
import { Empty, Load, Modal, Sect, Seg } from "./ui.tsx";
import "./srm.css";
import "./operations.css";

/** The sheet for one school. Without a year the server picks the one waiting to be signed. */
export function Signoff({ school, year, close }: { school: string; year?: number; close: () => void }) {
  const q = useGet<Any>(`/ops/signoff/${school}${year ? `?year=${year}` : ""}`), d = q.data;
  return <Modal big title={d ? `${d.school.name}: year-end sign-off ${d.label}` : "Year-end sign-off"} close={close}>{d ? <Form d={d} close={close} /> : <div className="db">{q.error ? <p className="err" role="alert">{q.error.message}</p> : <p className="soft">Loading</p>}</div>}</Modal>;
}
function Form({ d, close }: { d: Any; close: () => void }) {
  const boot = useBoot(), locked = !d.can.sign || (!!d.signed_on && !boot.me.ceo);
  const [v, set] = useState<Any>({ checks: Object.fromEntries(d.points.map((p: Any) => [p.key, p.checked])), owner_name: d.owner_name, principal_name: d.principal_name, skilido_name: d.skilido_name, signed_on: d.signed_on ? String(d.signed_on).slice(0, 10) : "" }), [files, setFiles] = useState<string[]>([]), [e, err] = useState(""), [busy, setBusy] = useState(false);
  const save = async () => { err(""); setBusy(true); try { await api("/ops/signoff", { school_id: d.school.id, year: d.year, ...v, ...(files.length ? { files } : {}) }); refresh(); toast("Saved"); close(); } catch (z: any) { err(z.message); } finally { setBusy(false); } };
  const name = (k: string, label: string) => <label className="field"><span className="small soft">{label}</span><input className="in" value={v[k]} disabled={locked} onChange={(z) => set({ ...v, [k]: z.target.value })} /></label>;
  return <><div className="db pr">
    <ul className="ops-checks">{d.points.map((p: Any) => <li key={p.key}><label><input type="checkbox" checked={!!v.checks[p.key]} disabled={locked} onChange={(z) => set({ ...v, checks: { ...v.checks, [p.key]: z.target.checked } })} /><span>{p.label}<small>{p.total ? `The plan shows ${p.done} of ${p.total} done` : "Nothing in this school's plan records this"}</small></span></label></li>)}</ul>
    <div className="pr-grid">{name("owner_name", "School owner or chairperson")}{name("principal_name", "Principal")}{name("skilido_name", "For Skilido")}<label className="field"><span className="small soft">Signed on</span><input className="in" type="date" max={iso()} value={v.signed_on} disabled={locked} onChange={(z) => set({ ...v, signed_on: z.target.value })} /></label></div>
    {!!d.files.length && <Files list={d.files} />}{!locked && <FileField set={setFiles} label="Add the signed copy" />}
    {!locked && <p className="small soft">Leave the date empty to save progress. The date records the year as signed.</p>}</div>
    <div className="df">{e && <span className="err grow" role="alert">{e}</span>}<button type="button" className="btn q x-cancel" onClick={close}>{locked ? "Close" : "Cancel"}</button>{!locked && <button type="button" className="btn p" disabled={busy} onClick={save}>{v.signed_on ? "Sign off the year" : "Save progress"}</button>}</div></>;
}

/** Every school planned for a year, with how far its sign-off has got. */
export function SignoffList() {
  const b = useBoot(), may = b.me.ceo || b.me.depts.includes("OPS") || b.me.heads.includes("OPS");
  const [year, setYear] = useState(""), [open, set] = useState(""), [all, setAll] = useState(false), q = useGet<Any>(...(may ? [`/ops/signoff${year ? `?year=${year}` : ""}`] : [null]));
  if (!may) return null;
  return <Load q={q} n={3}>{(d) => <div className="ops-signoff">
    <Sect title="Year-end sign-off" n={d.rows.length ? `${d.rows.filter((r: Any) => r.signed_on).length} of ${d.rows.length} signed` : undefined} act={<Seg label="School year" v={String(d.year)} set={setYear} o={d.years.map((y: Any) => [String(y.year), y.label])} />}>
      <div className="list">{d.rows.length ? d.rows.slice(0, all ? undefined : 8).map((r: Any) => <button type="button" key={r.school_id} className="item go" onClick={() => set(r.school_id)}><span className="grow"><span className="ttl">{r.name}</span></span><span className={"small" + (r.signed_on ? " soft" : "")}>{r.signed_on ? `Signed ${day(r.signed_on)}` : `${r.points} of 8 points`}</span><ChevronRight className="chev" aria-hidden /></button>) : <Empty>No school has a {d.label} plan yet.</Empty>}
        {d.rows.length > 8 && <button type="button" className="item more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${d.rows.length}`}</button>}</div>
    </Sect>
    {open && <Signoff school={open} year={d.year} close={() => set("")} />}
  </div>}</Load>;
}
