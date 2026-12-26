// The files of a content piece: the latest version in front, a place to add the next one, and every earlier one below.
import { useRef, useState } from "react"; import { Download, Eye, Upload, X } from "lucide-react"; import { api, day, refresh, toast, type Any } from "./lib.tsx"; import { ACCEPT_MATERIAL, size, upload } from "./files.tsx"; import { fileDoc, useOpenDoc } from "./preview.tsx"; import "./content.css";
const ext = (n: string) => (n.includes(".") ? n.split(".").pop()!.toUpperCase().slice(0, 4) : "FILE");
const family = (e: string) => (e === "PDF" ? "pdf" : ["DOC", "DOCX", "TXT"].includes(e) ? "doc" : ["PPT", "PPTX"].includes(e) ? "deck" : ["XLS", "XLSX", "CSV"].includes(e) ? "grid" : ["JPG", "JPEG", "PNG", "WEBP", "GIF"].includes(e) ? "pic" : "pack");
const seen = (mime: string) => /^(image|video|audio)\/|application\/pdf/.test(mime);
function File({ f }: { f: Any }) {
  const show = useOpenDoc(), e = ext(f.name), open = () => show(fileDoc(f));
  return <li className="cf"><span className={"cf-type " + family(e)} aria-hidden>{e}</span><span className="cf-name"><b title={f.name}>{f.name}</b><span>{size(f.size)}{!seen(f.mime) && ", download to open"}</span></span>
    {seen(f.mime) && <button type="button" className="btn s" onClick={open} aria-label={`View ${f.name}`}><Eye />View</button>}<a className="btn s i" href={`/api/files/${f.id}?save=1`} download aria-label={`Download ${f.name}`} title="Download"><Download /></a></li>;
}
function Add({ id, next, again }: { id: string; next: number; /** Already approved, so new files need another review. */ again: boolean }) {
  const [list, set] = useState<Any[]>([]), [busy, wait] = useState(0), [saving, save] = useState(false), [over, drag] = useState(false), [note, say] = useState(""), pick = useRef<HTMLInputElement>(null);
  const take = async (fs: FileList | null) => { for (const f of [...(fs || [])].slice(0, 10 - list.length)) { wait((n) => n + 1); try { const r = await upload(f, true); set((l) => [...l, r]); } catch (e: any) { toast(e.message, true); } wait((n) => n - 1); } };
  const send = async () => { save(true); try { await api(`/content/${id}/version`, { files: list.map((f) => f.id), note }); toast(`Version ${next} added`); set([]); say(""); refresh(); } catch (e: any) { toast(e.message, true); } save(false); };
  return <div className={"cf-add" + (over ? " over" : "") + (list.length ? " full" : "")} onDragOver={(e) => { e.preventDefault(); drag(true); }} onDragLeave={() => drag(false)} onDrop={(e) => { e.preventDefault(); drag(false); void take(e.dataTransfer.files); }}>
    <input ref={pick} className="vh" type="file" multiple accept={ACCEPT_MATERIAL} tabIndex={-1} aria-label="Choose files" onChange={(e) => { void take(e.target.files); e.target.value = ""; }} />
    {!!list.length && <ul className="cf-ready">{list.map((f) => <li key={f.id}><span className={"cf-type " + family(ext(f.name))} aria-hidden>{ext(f.name)}</span><span className="trunc grow">{f.name}</span><button type="button" className="btn q s i" aria-label={`Remove ${f.name}`} onClick={() => set(list.filter((x) => x.id !== f.id))}><X /></button></li>)}</ul>}
    <button type="button" className={"btn" + (list.length ? " s" : " p")} disabled={!!busy || list.length >= 10} onClick={() => pick.current?.click()}><Upload />{busy ? "Uploading…" : list.length ? "Add another file" : next === 1 ? "Upload files" : "Upload new version"}</button>
    {!list.length ? <p>PDF, Word, PowerPoint, Excel, pictures, ZIP modules, audio or video. Up to 20 MB each.</p> : <>
      <label className="field"><span>{next === 1 ? "Note (optional)" : "What changed? (optional)"}</span><input className="in" value={note} maxLength={500} onChange={(e) => say(e.target.value)} /></label>
      {again && <p>This piece is already approved. Saving sends it back to Drafting for another review.</p>}
      <button type="button" className="btn p" disabled={saving || !!busy} onClick={send}>{saving ? "Saving…" : `Save as version ${next}`}</button></>}
  </div>;
}
export function ContentFiles({ d }: { d: Any }) {
  const [latest, ...older] = d.versions || [], r = d.row, line = (v: Any) => `${v.by || "Someone who has left"}, ${day(v.at.slice(0, 10))}`;
  return <section className="cf-wrap" aria-label="Files">
    <header><h2>Files</h2>{latest && <span className="soft small">{older.length ? `${older.length + 1} versions` : "1 version"}</span>}</header>
    {latest ? <article className="cf-latest"><div className="cf-ver"><b>Version {latest.ver}</b><span>{line(latest)}</span></div>{latest.note && <p className="cf-note">{latest.note}</p>}<ul>{latest.files.map((f: Any) => <File key={f.id} f={f} />)}</ul></article>
      : !d.can.edit && <p className="soft">No files have been added yet.</p>}
    {d.can.edit && r.stage !== "dropped" && <Add key={latest?.ver || 0} id={r.id} next={(latest?.ver || 0) + 1} again={["approved", "published"].includes(r.stage)} />}
    {!!older.length && <ol className="cf-older">{older.map((v: Any) => <li key={v.ver}><details><summary><b>Version {v.ver}</b><span>{line(v)}{v.note ? `: ${v.note}` : ""}</span></summary><ul>{v.files.map((f: Any) => <File key={f.id} f={f} />)}</ul></details></li>)}</ol>}
  </section>;
}
