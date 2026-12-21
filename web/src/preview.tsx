// One viewer for every document in HQ. A download or an attachment opens here first: in the side panel when one is open, otherwise in a preview window.
import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react"; import { ArrowLeft, Download, ExternalLink, Printer } from "lucide-react"; import { Modal } from "./ui.tsx";
export type Doc = { name: string; src?: string; save?: string; table?: { head: string[]; rows: any[][]; file: () => Blob }; sub?: string };
let cur: Doc | null = null; const subs = new Set<() => void>(), tell = () => subs.forEach((f) => f());
/** Opens the preview window. */
export function preview(d: Doc | null) { cur = d; tell(); }
/** A side panel sets this, so documents opened inside it stay inside it. */
export const PanelDocs = createContext<((d: Doc) => void) | null>(null);
export const useOpenDoc = () => useContext(PanelDocs) || preview;
export const fileDoc = (f: Record<string, any>): Doc => ({ name: f.name, src: `/api/files/${f.id}`, save: `/api/files/${f.id}?save=1` });
type Got = { url: string; mime: string; blob: Blob } | { error: string } | null;
function useBlob(d: Doc): Got {
  const [g, set] = useState<Got>(null);
  useEffect(() => { let url = "", gone = false; set(null); if (d.table) { const blob = d.table.file(); url = URL.createObjectURL(blob); set({ url, mime: "text/csv", blob }); } else if (d.src) fetch(d.src, { headers: { "x-hq": "1" } }).then(async (r) => { if (!r.ok) throw new Error((await r.json().catch(() => null))?.error || "This document couldn't be opened."); const blob = await r.blob(); if (gone) return; url = URL.createObjectURL(blob); set({ url, mime: (r.headers.get("content-type") || blob.type || "").split(";")[0], blob }); }).catch((e) => !gone && set({ error: e.message || "This document couldn't be opened. Check your connection and try again." })); return () => { gone = true; if (url) URL.revokeObjectURL(url); }; }, [d.src, d.table]);
  return g;
}
const saveAs = (url: string, name: string) => { const a = document.createElement("a"); a.href = url; a.download = name; a.click(); };
const printPage = () => { document.body.classList.add("printdoc"); const done = () => { document.body.classList.remove("printdoc"); removeEventListener("afterprint", done); }; addEventListener("afterprint", done); print(); };
/** The page itself and its Download and Print buttons. `bar` places the buttons: the window and the panel put them in different spots. */
export function DocView({ d, bar }: { d: Doc; bar: (acts: React.ReactNode) => React.ReactNode }) {
  const g = useBlob(d), frame = useRef<HTMLIFrameElement>(null), ok = g && "url" in g ? g : null, pdf = ok?.mime === "application/pdf", img = !!ok?.mime.startsWith("image/"), touch = matchMedia("(pointer:coarse)").matches, rows = d.table?.rows || [], shown = rows.slice(0, 200);
  const acts = <>{ok && (pdf || img || d.table) && !(pdf && touch) && <button type="button" className="btn" onClick={() => { if (pdf) try { frame.current!.contentWindow!.print(); } catch { open(ok.url, "_blank", "noopener"); } else printPage(); }}><Printer />Print</button>}<button type="button" className="btn p" disabled={!ok} onClick={() => ok && saveAs(ok.url, d.name)}><Download />Download</button></>;
  return <>{bar(acts)}<div className={"pv-stage" + (d.table ? " sheet" : "")} aria-busy={!g}>
    {!g ? <div className="pv-paper wait" aria-label="Opening the document" /> : "error" in g ? <div className="pv-card"><b>{g.error}</b></div>
      : d.table ? <div className="pv-paper tab"><table><thead><tr>{d.table.head.map((h, i) => <th key={i} className={typeof rows[0]?.[i] === "number" ? "r" : ""}>{h}</th>)}</tr></thead><tbody>{shown.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className={typeof v === "number" ? "r num" : ""}>{typeof v === "number" ? v.toLocaleString("en-IN", { maximumFractionDigits: 2 }) : v == null ? "" : String(v)}</td>)}</tr>)}</tbody></table>{!rows.length && <p className="soft" style={{ padding: 18 }}>This file has headings but no rows.</p>}{rows.length > shown.length && <p className="soft small" style={{ padding: "12px 14px" }}>Showing the first {shown.length} of {rows.length.toLocaleString("en-IN")} rows. The download has all of them.</p>}</div>
      : pdf && !touch ? <iframe ref={frame} className="pv-frame" title={d.name} src={ok!.url + "#toolbar=0&view=FitH"} />
      : img ? <div className="pv-paper pic"><img src={ok!.url} alt={d.name} /></div>
      : <div className="pv-card"><b>{pdf ? "Open this PDF in your phone's viewer" : "This kind of file can't be shown here"}</b><span className="soft">{pdf ? "Or download it to keep a copy." : "Download it to open it on your computer."}</span>{pdf && <a className="btn" href={ok!.url} target="_blank" rel="noreferrer"><ExternalLink />Open the PDF</a>}</div>}
  </div></>;
}
/** The preview window. Mounted once for the whole app. */
export function Preview() { const d = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => cur); return d ? <Modal key={d.name + (d.src || "")} title={d.name} close={() => preview(null)} cls="pv"><DocView d={d} bar={(acts) => <div className="pv-bar"><span className="soft small grow trunc">{d.sub || "Check it, then download or print."}</span>{acts}</div>} /></Modal> : null; }
/** The same page inside a side panel, with a way back to the record. */
export function PanelDoc({ d, back }: { d: Doc; back: () => void }) { return <DocView d={d} bar={(acts) => <header className="pv-head"><button type="button" className="btn q i" aria-label="Back to the record" onClick={back}><ArrowLeft /></button><b className="grow trunc">{d.name}</b>{acts}</header>} />; }
