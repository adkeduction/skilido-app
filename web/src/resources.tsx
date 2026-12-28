// Resources: the shared Workspace files (the same ones the Sales Workspace shows) and HQ's older list of links.
// Nothing here decides access. Every list, page and byte comes from the sales service after its own check.
import { Suspense, lazy, useEffect, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { ChevronRight, File, FileText, Folder, FolderPlus, Image, MoreHorizontal, Play, Star, Upload, X } from "lucide-react";
import { api, refresh, toast, useBoot, useGet, when, type Any } from "./lib.tsx";
import { Empty, Head, Load, Menu, Modal, Pill, Seg, useParam } from "./ui.tsx";
import { KindView } from "./kind.tsx";
import "./resources.css";

const Viewer = lazy(() => import("./viewer.tsx"));
const PART = 10, MAX_PART = 50 * 1048576, BOOKS = "00000000-0000-4000-8000-000000000002", ROOT = "00000000-0000-4000-8000-000000000001";
const ORDER = ["COMMON", "SALES", "MKT", "OPS", "LND", "LOGI", "TECH", "FIN", "HR"];
const HONEST = "HQ discourages screenshots and records attempts. It can't block every one.";
const BLOCKED = ["exe", "msi", "bat", "cmd", "com", "scr", "ps1", "vbs", "js", "jar", "app", "sh", "command", "html", "htm", "svg", "hta", "dll"];
const OFFICE = ["pptx", "ppt", "docx", "doc", "xlsx", "xls", "csv"];
const MIME: Any = { pdf: "application/pdf", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", ppt: "application/vnd.ms-powerpoint", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", doc: "application/msword", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", xls: "application/vnd.ms-excel", csv: "text/csv", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm" };

export const size = (n: number) => (!n ? "" : n > 1073741824 ? `${(n / 1073741824).toFixed(1)} GB` : n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
let libP: Promise<any> | null = null;
export const pdfLib = () => (libP ||= new Promise((res, rej) => { const w = window as any; if (w.PDFLib) return res(w.PDFLib); const s = document.createElement("script"); s.src = "/vendor/pdf-lib/pdf-lib.min.js"; s.onload = () => res(w.PDFLib); s.onerror = () => { libP = null; rej(new Error("The upload tools didn't load.")); }; document.head.appendChild(s); }));
/** A change in the Workspace: say what happened, then ask again for what is on screen. */
const send = async (path: string, body: Any, done?: string) => { try { const r = await api("/ws" + path, body); if (done) toast(done); refresh(); return r ?? {}; } catch (e: any) { toast(e.message, true); return null; } };

/* ── uploads: PDFs are cut into 10-page parts here, then everything goes straight to private storage ── */
type Job = { n: number; file: File; parentId?: string; replaceId?: string; preview?: File | null; publish?: boolean; access?: string; pct: number; state: "wait" | "run" | "done" | "error"; msg: string };
let jobs: Job[] = [], running = 0, ver = 0, seq = 0;
const subs = new Set<() => void>(), tell = () => { ver++; subs.forEach((f) => f()); };
const useJobs = () => { useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => ver); return jobs; };
addEventListener("beforeunload", (e) => { if (running) e.preventDefault(); });
const fatal = (m: string) => Object.assign(new Error(m), { fatal: true });
const online = () => (navigator.onLine === false ? new Promise<void>((r) => { const f = () => { removeEventListener("online", f); r(); }; addEventListener("online", f); setTimeout(f, 60_000); }) : Promise.resolve());
async function retry<T>(fn: () => Promise<T>, tries = 5): Promise<T> { for (let t = 0; ; t++) { try { return await fn(); } catch (e: any) { if (t >= tries - 1 || e.fatal) throw e; await online(); await new Promise((r) => setTimeout(r, Math.min(15000, 1000 * 2 ** t) + Math.random() * 400)); } } }
const put1 = (u: Any, body: Blob | Uint8Array, onp: (n: number) => void) => new Promise<void>((res, rej) => { const x = new XMLHttpRequest(); x.open(u.method || "PUT", u.url); for (const [k, v] of Object.entries(u.headers || {})) x.setRequestHeader(k, v as string); x.upload.onprogress = (e) => e.lengthComputable && onp(e.loaded); x.onload = () => (x.status < 300 ? res() : rej([403, 413, 415].includes(x.status) ? fatal(`Storage refused the upload (${x.status}).`) : new Error(`Storage refused the upload (${x.status}).`))); x.onerror = () => rej(new Error("The connection dropped.")); x.send(body as XMLHttpRequestBodyInit); });
/** Big files go up in parts, three at a time, each retried; storage joins them. */
async function putParts(u: Any, file: File, onp: (n: number) => void) {
  const { url, partSize, parts } = u.multipart, post = (q: string, body?: string) => fetch(`${url}?${q}`, { method: "POST", body });
  const start: Any = await retry(async () => { const r = await post("a=start"); if (r.status === 403) throw fatal("This upload link expired. Start the upload again."); if (!r.ok) throw new Error(`Storage refused the upload (${r.status}).`); return r.json(); }), q = encodeURIComponent(start.id);
  const etags = new Array(parts), sent = new Array(parts).fill(0), report = () => onp(sent.reduce((a, b) => a + b, 0));
  const one = (i: number) => new Promise<void>((res, rej) => {
    const x = new XMLHttpRequest(); let stall: any; const arm = () => { clearTimeout(stall); stall = setTimeout(() => { x.abort(); rej(new Error("The connection stalled.")); }, 45_000); };
    x.open("PUT", `${url}?a=part&id=${q}&n=${i + 1}`); arm();
    x.upload.onprogress = (e) => { arm(); sent[i] = e.loaded; report(); };
    x.onload = () => { clearTimeout(stall); const no = `Storage refused part ${i + 1} (${x.status}).`; if ([400, 403, 413].includes(x.status)) return rej(fatal(no)); if (x.status >= 300) return rej(new Error(no)); try { etags[i] = JSON.parse(x.responseText).etag; res(); } catch { rej(new Error("Storage sent an unexpected answer.")); } };
    x.onerror = () => { clearTimeout(stall); rej(new Error("The connection dropped.")); };
    x.send(file.slice(i * partSize, (i + 1) * partSize));
  });
  let next = 0, failed: any = null;
  const lane = async () => { while (next < parts && !failed) { const i = next++; try { await retry(() => { sent[i] = 0; return one(i); }, 6); sent[i] = Math.min(partSize, file.size - i * partSize); report(); } catch (e) { failed = e; } } };
  await Promise.all([lane(), lane(), lane()]);
  if (failed) { post(`a=abort&id=${q}`).catch(() => {}); throw failed; }
  await retry(async () => { const r = await post(`a=done&id=${q}`, JSON.stringify({ parts: etags.map((etag, i) => ({ partNumber: i + 1, etag })) })); if (!r.ok) throw [400, 403, 413].includes(r.status) ? fatal(`Storage couldn't join the file (${r.status}).`) : new Error(`Storage couldn't finish the file (${r.status}).`); });
}
async function splitPdf(file: File) {
  const L = await pdfLib(), src = await L.PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true, updateMetadata: false }), n = src.getPageCount(), parts: Uint8Array[] = [];
  if (src.isEncrypted) throw new Error("This PDF is password-protected. Remove the password and upload it again.");
  for (let i = 0; i < n; i += PART) { const d = await L.PDFDocument.create(); (await d.copyPages(src, [...Array(Math.min(PART, n - i)).keys()].map((k) => i + k))).forEach((p: any) => d.addPage(p)); const b = await d.save(); if (b.length > MAX_PART) throw new Error("A 10-page section of this PDF is over 50 MB. Compress the images and try again."); parts.push(b); }
  return { pages: n, parts };
}
async function run(it: Job) {
  const show = (msg: string) => { it.msg = msg; tell(); };
  try {
    const ext = it.file.name.split(".").pop()!.toLowerCase(); if (BLOCKED.includes(ext) || !/^[a-z0-9]{1,10}$/.test(ext)) throw new Error("Programs and scripts (like .exe, .bat, .js, .html) can't be uploaded.");
    show(ext === "pdf" ? "Preparing pages…" : "Starting…");
    const sp = ext === "pdf" ? await splitPdf(it.file) : null, pv = it.preview ? await splitPdf(it.preview) : null;
    const s: Any = await api("/ws/upload/start", { parentId: it.parentId, replaceId: it.replaceId, name: it.file.name, ext, mime: it.file.type || MIME[ext], size: it.file.size, pages: sp?.pages, chunks: sp?.parts.length, preview: pv ? { pages: pv.pages, chunks: pv.parts.length } : null, publish: it.publish });
    const bodies: any[] = s.uploads.map((u: Any) => (u.key === "original" ? it.file : u.key[0] === "c" ? sp!.parts[+u.key.slice(1)] : pv!.parts[+u.key.slice(1)])), total = bodies.reduce((a, b) => a + (b.size ?? b.length), 0), sent = new Array(bodies.length).fill(0);
    show(`Uploading ${size(total)}…`);
    for (let i = 0; i < bodies.length; i += 3) await Promise.all(s.uploads.slice(i, i + 3).map((u: Any, k: number) => { const prog = (n: number) => { sent[i + k] = n; it.pct = Math.round(sent.reduce((a, b) => a + b, 0) / total * 95); tell(); }; return u.multipart ? putParts(u, bodies[i + k], prog) : retry(() => put1(u, bodies[i + k], prog)); }));
    show("Checking the file…");
    // with its own access setting, a new file is finished as a draft so nobody sees it before the setting applies
    const own = it.access && !it.replaceId, f: Any = await api("/ws/upload/finish", { id: s.id, version: s.version, publish: own ? false : it.publish });
    let status = f.status;
    if (own) {
      show("Applying its access…");
      await api("/ws/admin/perm", { ids: [s.id], preset: it.access, perm: {} });
      if (it.publish) { await api("/ws/admin/status", { ids: [s.id], status: "published" }); status = "published"; }
    }
    it.state = "done"; it.msg = it.replaceId ? `Version ${f.version} is live` : status === "published" ? "Published" : "Saved as a draft";
  } catch (e: any) { it.state = "error"; it.msg = e.message || "The upload failed."; }
  it.pct = 100; running--; tell(); refresh(); pump();
}
function pump() { while (running < 2) { const it = jobs.find((x) => x.state === "wait"); if (!it) break; running++; it.state = "run"; void run(it); } tell(); }
const enqueue = (o: Partial<Job> & { file: File }) => { jobs = [...jobs, { pct: 0, ...o, n: ++seq, state: "wait", msg: "Waiting…" }]; pump(); };
function Uploads() {
  const all = useJobs(); if (!all.length) return null;
  const done = all.filter((x) => x.state === "done").length, failed = all.filter((x) => x.state === "error").length;
  return <section className="list ws-up" aria-label="Uploads"><div className="item"><b className="grow" role="status">{done} of {all.length} uploaded{failed ? `, ${failed} failed` : ""}</b>{!running && <button className="btn q i s" aria-label="Clear the upload list" onClick={() => { jobs = []; tell(); }}><X /></button>}</div>
    {[...all].reverse().map((x) => <div className="item" key={x.n}><div className="grow"><span className="ws-name">{x.file.name}</span><span className={"sub " + (x.state === "error" ? "bad" : "soft")}>{x.msg}</span>{x.state === "run" && <progress max={100} value={x.pct} aria-label={`Uploading ${x.file.name}`} />}</div></div>)}</section>;
}

/* ── one row ── */
const ICON = (it: Any) => (it.kind === "folder" ? Folder : it.type === "image" ? Image : it.type === "video" ? Play : it.type === "pdf" || it.type === "office" ? FileText : File);
function Chips({ it }: { it: Any }) {
  const p = it.perm || {};
  return <>{p.confidential ? <Pill t="bad">Confidential</Pill> : p.level === "restricted" ? <Pill>Restricted</Pill> : null}{p.watermark && !p.confidential && <Pill>Watermarked</Pill>}{p.expires && <Pill t="warn">Until {new Date(p.expires).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</Pill>}{it.status === "draft" && <Pill t="warn">Draft</Pill>}{it.status === "archived" && <Pill>Archived</Pill>}</>;
}
function Row({ it, open, actions }: { it: Any; open: () => void; actions: { label: ReactNode; go: () => void; bad?: boolean }[] }) {
  const I = ICON(it), [fav, setFav] = useState(!!it.fav); useEffect(() => setFav(!!it.fav), [it.fav]);
  const sub = [it.path, it.kind === "folder" ? (it.children != null ? `${it.children} item${it.children === 1 ? "" : "s"}` : "Folder") : "", it.pages ? `${it.pages} pages` : "", it.kind === "file" ? size(it.size) : "", it.viewedAt ? `viewed ${when(it.viewedAt)}` : it.kind === "file" && it.updatedAt ? when(it.updatedAt) : ""].filter(Boolean).join(" · ");
  return <div className="item ws-row"><button type="button" className="ws-open" onClick={open}><span className={"ws-ico " + it.kind} aria-hidden><I /></span><span className="grow"><span className="ws-name">{it.name}</span><span className="sub soft">{sub}</span><span className="ws-chips"><Chips it={it} /></span></span></button>
    {it.fav !== undefined && <button type="button" className={"btn q i s ws-star" + (fav ? " on" : "")} aria-pressed={fav} aria-label={fav ? `Remove ${it.name} from favourites` : `Add ${it.name} to favourites`} onClick={async () => { setFav(!fav); if (!(await send("/fav", { id: it.id, on: !fav }))) setFav(fav); }}><Star /></button>}
    {!!actions.length && <Menu icon cls="btn q i s" name={`Actions for ${it.name}`} label={<MoreHorizontal />} items={actions} />}{it.kind === "folder" && <ChevronRight className="chev" aria-hidden />}</div>;
}

/* ── dialogs ── */
function Box({ title, close, go, submit, bad, children }: { title: string; close: () => void; go?: string; submit?: () => Promise<boolean | void>; bad?: boolean; children: ReactNode }) {
  const [busy, wait] = useState(false);
  const done = async (e: FormEvent) => { e.preventDefault(); if (busy || !submit) return; wait(true); const ok = await submit(); wait(false); if (ok !== false) close(); };
  return <Modal title={title} close={close}><form onSubmit={done}><div className="db"><div className="stack">{children}</div></div><div className="df"><button type="button" className="btn x-cancel" onClick={close}>{submit ? "Cancel" : "Close"}</button>{submit && <button className={"btn " + (bad ? "d" : "p")} disabled={busy}>{busy ? "Please wait…" : go || "Save"}</button>}</div></form></Modal>;
}
const Text = ({ label, v, set, max = 140, auto }: { label: string; v: string; set: (v: string) => void; max?: number; auto?: boolean }) => <label className="field"><span>{label}</span><input className="in" value={v} maxLength={max} autoFocus={auto} onChange={(e) => set(e.target.value)} /></label>;
const Choose = ({ label, v, set, o }: { label: string; v: string; set: (v: string) => void; o: [string, string][] }) => <label className="field"><span>{label}</span><select className="in" value={v} onChange={(e) => set(e.target.value)}>{o.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>;
const useDepts = (): [string, string][] => { const b = useBoot(); return ORDER.map((c) => [c, c === "COMMON" ? "Company (everyone)" : b.depts.find((d: Any) => d.code === c)?.name || c]); };

const LEVELS: [string, string, string][] = [["standard", "Standard", "Open, download, print, copy and share."], ["restricted", "Restricted", "Open only. No download, print, copy or share."], ["confidential", "Confidential", "Open only, with each person's name stamped on every page, and every page opened is recorded."]];
function Permissions({ node, info, close }: { node: Any; info: Any; close: () => void }) {
  const p = info.perm, root = node.system === "root", now = !p ? "inherit" : p.confidential ? "confidential" : p.download === false && p.print === false && p.copy === false ? "restricted" : "standard";
  const [level, setLevel] = useState<string>(root && !p ? "standard" : now), [aud, setAud] = useState<string>(p?.audience === "selected" ? "selected" : "all"), [users, setUsers] = useState<string[]>(p?.users || []), [until, setUntil] = useState<string>(p?.expires ? p.expires.slice(0, 10) : ""), [find, setFind] = useState("");
  const people: Any[] = info.people || [], shown = people.filter((u) => (u.name + u.email).toLowerCase().includes(find.toLowerCase()));
  const save = async () => {
    if (level !== "inherit" && aud === "selected" && !users.length && !confirm("Nobody is chosen, so only administrators will be able to open it. Save anyway?")) return false;
    const set = { audience: aud, users, expires: until ? new Date(until + "T23:59:00").toISOString() : null };
    // the same level keeps any finer switches set in the Sales Workspace; a new level starts from its own
    const body = level === "inherit" ? { ids: [node.id], inherit: true } : p && level === now ? { ids: [node.id], perm: { ...p, ...set }, confirmEmpty: true } : { ids: [node.id], preset: level, perm: set, confirmEmpty: true };
    return !!(await send("/admin/perm", body, "Saved. It applies at once, here and in the Sales Workspace."));
  };
  return <Box title={`Who can open “${node.name}”`} close={close} submit={save}>
    <p className="soft small">{info.canOpen} of {info.team} people can open it now.{info.lockedAbove ? " A folder above has locked its settings." : ""}</p>
    <fieldset className="ws-levels"><legend>Access</legend>{[...(root ? [] : [["inherit", "Same as the folder", "Follows the folder it is in."] as [string, string, string]]), ...LEVELS].map(([k, l, sub]) => <label key={k}><input type="radio" name="level" checked={level === k} onChange={() => setLevel(k)} /><span><b>{l}</b><small>{sub}</small></span></label>)}</fieldset>
    {level !== "inherit" && <>
      <Choose label="Who" v={aud} set={setAud} o={[["all", "Everyone in its department"], ["selected", "Chosen people"]]} />
      {aud === "selected" && <div className="field"><input className="in" type="search" aria-label="Find someone" placeholder="Find someone" value={find} onChange={(e) => setFind(e.target.value)} /><div className="ws-people">{shown.map((u) => <label key={u.id}><input type="checkbox" checked={users.includes(u.id)} onChange={(e) => setUsers(e.target.checked ? [...users, u.id] : users.filter((x) => x !== u.id))} /><span>{u.name}<small>{u.email}</small></span></label>)}{!shown.length && <p className="soft small">{people.length ? "No match." : "No one is listed yet. People appear after they first open Resources or have a Sales Workspace account."}</p>}</div></div>}
      <label className="field"><span>Access ends on (leave empty for no end)</span><input className="in" type="date" value={until} onChange={(e) => setUntil(e.target.value)} /></label></>}
    <p className="note">{HONEST} A video link can be copied and works for a limited time.</p>
  </Box>;
}
function NewFolder({ parent, close }: { parent: string; close: () => void }) {
  const [name, setName] = useState(""), [dept, setDept] = useState("COMMON"), depts = useDepts(), top = parent === ROOT;
  return <Box title="New folder" close={close} go="Create" submit={async () => !!(await send("/admin/folder", { parentId: parent, name, ...(top ? { dept } : {}) }, "Folder created."))}><Text label="Name" v={name} set={setName} max={120} auto />{top && <Choose label="Department" v={dept} set={setDept} o={depts} />}</Box>;
}
function Rename({ node, top, dept, close }: { node: Any; top: boolean; dept: string; close: () => void }) {
  const [name, setName] = useState<string>(node.name), [d, setD] = useState(dept), depts = useDepts(), folder = top && node.kind === "folder" && !!dept;
  return <Box title="Rename" close={close} submit={async () => { if (name !== node.name && !(await send("/admin/rename", { id: node.id, name }))) return false; if (folder && d !== dept && !(await send("/admin/meta", { id: node.id, dept: d }))) return false; toast("Saved."); }}><Text label="Name" v={name} set={setName} auto />{folder && <Choose label="Department" v={d} set={setD} o={depts} />}</Box>;
}
function Move({ node, close }: { node: Any; close: () => void }) {
  const q = useGet<Any>("/ws/admin/tree"), [to, setTo] = useState(""), [dept, setDept] = useState("COMMON"), depts = useDepts();
  const nodes: Any[] = q.data?.nodes || [], options: [string, string][] = [["", "Choose a folder"]];
  const walk = (id: string, deep: number) => { const n = nodes.find((x) => x.id === id); if (!n || n.deleted || n.id === node.id) return; options.push([id, "\u2003".repeat(deep) + (n.system === "root" ? "Resources (top level)" : n.name)]); nodes.filter((x) => x.parentId === id && x.kind === "folder").sort((a, b) => a.name.localeCompare(b.name)).forEach((x) => walk(x.id, deep + 1)); };
  walk(ROOT, 0); walk(BOOKS, 1);
  const needs = to === ROOT && node.kind === "folder";
  return <Box title={`Move “${node.name}”`} close={close} go="Move here" submit={async () => { if (!to) { toast("Choose a folder.", true); return false; } return !!(await send("/admin/move", { ids: [node.id], parentId: to, ...(needs ? { dept } : {}) }, "Moved.")); }}><Choose label="Move to" v={to} set={setTo} o={options} />{needs && <Choose label="Department" v={dept} set={setDept} o={depts} />}{q.error && <p className="bad">{(q.error as Error).message}</p>}</Box>;
}
const VERB: Any = { view: "opened", "view.part": "read pages", download: "downloaded", print: "printed", share: "shared", denied: "was refused", capture: "tried to capture", "admin.perm": "changed access", "admin.upload": "uploaded", "file.version": "uploaded a new version", "admin.status": "changed status", "admin.delete": "moved to the bin", "admin.restore": "restored", "admin.move": "moved", "admin.rename": "renamed", "admin.meta": "changed details", "admin.folder.create": "created the folder", "admin.version.restore": "restored a version" };
function History({ node, close }: { node: Any; close: () => void }) {
  const v = useGet<Any>(node.kind === "file" ? "/ws/admin/versions" : null, `?id=${node.id}`), e = useGet<Any>("/ws/admin/events", `?node=${node.id}&limit=30`);
  return <Box title={`History of “${node.name}”`} close={close}>
    {v.data && <div className="list">{v.data.items.map((x: Any) => <div className="item" key={x.version}><div className="grow">Version {x.version}{x.version === v.data.current ? " · current" : ""}<span className="sub soft">{[when(x.at), x.by, size(x.size)].filter(Boolean).join(" · ")}</span></div>{x.version !== v.data.current && <button type="button" className="btn s" onClick={() => send("/admin/version/restore", { id: node.id, version: x.version }, `Version ${x.version} is current again.`)}>Restore</button>}</div>)}</div>}
    <Load q={e}>{(d) => d.items.length ? <div className="list">{d.items.map((x: Any) => <div className="item" key={x.id}><div className="grow">{x.user || "Someone"} {VERB[x.type] || x.type}<span className="sub soft">{when(x.at)}{x.detail?.via === "hq" ? " · from HQ" : ""}</span></div></div>)}</div> : <p className="soft">Nothing recorded yet.</p>}</Load>
  </Box>;
}
function UploadBox({ folder, close }: { folder: Any; close: () => void }) {
  const [files, setFiles] = useState<globalThis.File[]>([]), [access, setAccess] = useState(""), [publish, setPublish] = useState(true);
  const go = async () => {
    if (!files.length) { toast("Choose files first.", true); return false; }
    // a PowerPoint, Word or Excel file with a PDF of the same name gets that PDF as its viewing copy
    const base = (f: globalThis.File) => f.name.replace(/\.[^.]+$/, "").toLowerCase(), pdfs = new Map(files.filter((f) => /\.pdf$/i.test(f.name)).map((f) => [base(f), f])), used = new Set<globalThis.File>(), office = (f: globalThis.File) => OFFICE.includes(f.name.split(".").pop()!.toLowerCase());
    for (const f of files) if (office(f) && pdfs.has(base(f))) used.add(pdfs.get(base(f))!);
    for (const f of files) if (!used.has(f)) enqueue({ file: f, parentId: folder.id, publish, access, preview: office(f) ? pdfs.get(base(f)) || null : null });
  };
  return <Box title={`Upload to “${folder.name}”`} close={close} go="Upload" submit={go}>
    <label className="field"><span>Files</span><input className="in ws-file" type="file" multiple onChange={(e) => setFiles([...(e.target.files || [])])} /></label>
    <p className="soft small">A PDF with the same name as a PowerPoint, Word or Excel file becomes its preview.</p>
    <Choose label="Access" v={access} set={setAccess} o={[["", "Same as the folder"], ...LEVELS.map(([k, l]) => [k, l] as [string, string])]} />
    <label className="ws-check"><input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} /><span>Publish straight away (off: only administrators see it)</span></label>
  </Box>;
}
function Replace({ node, close }: { node: Any; close: () => void }) {
  const [file, setFile] = useState<globalThis.File | null>(null), [preview, setPreview] = useState<globalThis.File | null>(null), office = OFFICE.includes(node.ext);
  return <Box title={`Replace “${node.name}”`} close={close} go="Upload new version" submit={async () => { if (!file || file.name.split(".").pop()!.toLowerCase() !== node.ext) { toast(`Choose a .${node.ext} file.`, true); return false; } enqueue({ file, replaceId: node.id, preview: office ? preview : null }); }}>
    <p className="soft small">The new file becomes the current version at once. Earlier versions are kept.</p>
    <label className="field"><span>New .{node.ext} file</span><input className="in ws-file" type="file" accept={`.${node.ext}`} onChange={(e) => setFile(e.target.files?.[0] || null)} /></label>
    {office && <label className="field"><span>PDF viewing copy (recommended)</span><input className="in ws-file" type="file" accept=".pdf" onChange={(e) => setPreview(e.target.files?.[0] || null)} /></label>}
  </Box>;
}

/* ── the Workspace itself ── */
function Files({ st, inside }: { st: Any; inside?: boolean }) {
  const b = useBoot(), [f, setF] = useParam("f"), [, setFile] = useParam("file"), [tab, setTab] = useParam("tab", "files"), [typed, setTyped] = useState(""), [q, setQ] = useState(""), [box, setBox] = useState<Any | null>(null), admin = !!st.admin && !inside;   // files are added and managed by head office on the Resources page; a department's tab only shows them
  useEffect(() => { const t = setTimeout(() => setQ(typed.trim()), 250); return () => clearTimeout(t); }, [typed]);
  const searching = q.length > 1, here = f || ROOT, atTop = here === ROOT;
  const folder = useGet<Any>(!searching && tab === "files" ? "/ws/folder" : null, `?limit=200${f ? `&id=${f}` : ""}`);
  const found = useGet<Any>(searching ? "/ws/search" : null, `?q=${encodeURIComponent(q)}`);
  const recent = useGet<Any>(!searching && tab === "recent" ? "/ws/recent" : null), favs = useGet<Any>(!searching && tab === "favs" ? "/ws/favourites" : null);
  // the folder list may not say which department a top folder is for; an administrator's tree does
  const tree = useGet<Any>(admin && (atTop || tab === "bin") ? "/ws/admin/tree" : null);
  const nodes: Any[] = tree.data?.nodes || [];
  const deptOf = (it: Any): string => ("dept" in it ? it.dept || "SALES" : it.system === "books" ? "SALES" : nodes.find((n) => n.id === it.id) ? nodes.find((n) => n.id === it.id)!.dept || "SALES" : "");
  const open = (it: Any) => { if (it.kind === "folder") { setTyped(""); setQ(""); history.pushState(null, "", `${location.pathname}?f=${it.id}`); } else setFile(it.id); };
  const access = async (it: Any) => { try { setBox({ t: "perm", it, info: await api(`/ws/admin/perm?id=${it.id}`) }); } catch (e: any) { toast(e.message, true); } };
  const actions = (it: Any) => {
    const replace = { label: "Replace with a new version", go: () => setBox({ t: "replace", it }) };
    if (!admin) return [];
    if (it.system === "root" || it.system === "books") return [{ label: "Who can open it", go: () => void access(it) }];
    const status = (s: string, done: string) => () => void send("/admin/status", { ids: [it.id], status: s }, done);
    return [{ label: "Who can open it", go: () => void access(it) }, { label: "Rename", go: () => setBox({ t: "rename", it }) }, ...(it.kind === "file" ? [replace] : []), { label: "Move", go: () => setBox({ t: "move", it }) }, { label: "History", go: () => setBox({ t: "history", it }) },
      it.status === "published" ? { label: "Unpublish", go: status("draft", "Unpublished. Only administrators see it.") } : { label: "Publish", go: status("published", "Published.") }, ...(it.status === "archived" ? [] : [{ label: "Archive", go: status("archived", "Archived.") }]),
      { label: "Move to the bin", bad: true, go: () => setBox({ t: "delete", it }) }];
  };
  const list = (items: Any[], empty: string) => items.length ? <div className="list">{items.map((it) => <Row key={it.id} it={it} open={() => open(it)} actions={actions(it)} />)}</div> : <div className="list"><Empty>{empty}</Empty></div>;
  const sections = (items: Any[]) => {
    const known = items.every((it) => deptOf(it));
    if (!known) return list(items, "Nothing here yet.");
    const mine = new Set<string>(["COMMON", ...(admin ? [] : st.depts)]);
    return <>{ORDER.filter((c) => mine.has(c) || (!st.viewing && items.some((it) => deptOf(it) === c))).map((c) => <section className="sect" key={c}><header><h2>{c === "COMMON" ? "Company" : b.depts.find((d: Any) => d.code === c)?.name || c}</h2></header>{list(items.filter((it) => deptOf(it) === c), "Nothing here yet.")}</section>)}</>;
  };
  const crumbs: Any[] = folder.data?.crumbs || [], at = folder.data?.folder;
  const bin = nodes.filter((n) => n.deleted && !nodes.some((p) => p.id === n.parentId && p.deleted));
  return <>
    <div className="row wrap tools"><input className="in find2" type="search" aria-label="Search files and folders" placeholder="Search files and folders" value={typed} onChange={(e) => setTyped(e.target.value)} />
      <Seg label="Show" v={tab} set={(v) => { setTyped(""); setQ(""); setTab(v); }} o={[["files", "Files"], ["recent", "Recent"], ["favs", "Favourites"], ...(admin ? [["bin", "Bin"] as [string, string]] : [])]} />
      {admin && !searching && tab === "files" && <><span className="grow" /><button className="btn" onClick={() => setBox({ t: "folder" })}><FolderPlus />New folder</button>{!atTop && at && <button className="btn p" onClick={() => setBox({ t: "upload" })}><Upload />Upload</button>}</>}</div>
    {searching ? <Load q={found}>{(d) => <><p className="soft small ws-count" role="status">{d.total} result{d.total === 1 ? "" : "s"} in what you can open{d.total > d.items.length ? `, showing ${d.items.length}` : ""}</p>{list(d.items, "Nothing found.")}</>}</Load>
      : tab === "recent" ? <Load q={recent}>{(d) => <><section className="sect"><header><h2>Opened by you</h2></header>{list(d.viewed, "Files you open appear here.")}</section><section className="sect"><header><h2>Newly added</h2></header>{list(d.uploads, "Nothing has been added yet.")}</section></>}</Load>
      : tab === "favs" ? <Load q={favs}>{(d) => list(d.items, "Star a file or folder to keep it here.")}</Load>
      : tab === "bin" && admin ? <Load q={tree}>{() => bin.length ? <div className="list">{bin.map((n) => <div className="item" key={n.id}><div className="grow"><span className="ws-name">{n.name}</span><span className="sub soft">Deleted {when(n.deletedAt)}</span></div><button className="btn s" onClick={() => send("/admin/restore", { ids: [n.id] }, "Restored.")}>Restore</button><button className="btn s no" onClick={() => setBox({ t: "purge", it: n })}>Delete forever</button></div>)}</div> : <div className="list"><Empty>The bin is empty.</Empty></div>}</Load>
      : <Load q={folder}>{(d) => <>
        {!atTop && <nav className="ws-crumbs" aria-label="Folder path"><button onClick={() => setF("")}>Resources</button>{crumbs.filter((c) => c.id !== ROOT).map((c, i, all) => <span key={c.id}><ChevronRight aria-hidden />{i === all.length - 1 ? <b aria-current="page">{c.name}</b> : <button onClick={() => open({ kind: "folder", id: c.id })}>{c.name}</button>}</span>)}{admin && d.folder.system !== "books" && <button className="btn s ws-perm" onClick={() => void access(d.folder)}>Who can open it</button>}</nav>}
        {atTop ? sections(d.items) : list(d.items, "This folder is empty.")}{d.total > d.items.length && <p className="soft small">Showing the first {d.items.length}. Search to find the rest.</p>}</>}</Load>}
    <Uploads />
    {box?.t === "folder" && <NewFolder parent={here} close={() => setBox(null)} />}
    {box?.t === "upload" && at && <UploadBox folder={at} close={() => setBox(null)} />}
    {box?.t === "replace" && <Replace node={box.it} close={() => setBox(null)} />}
    {box?.t === "perm" && <Permissions node={box.it} info={box.info} close={() => setBox(null)} />}
    {box?.t === "rename" && <Rename node={box.it} top={atTop} dept={atTop ? deptOf(box.it) : ""} close={() => setBox(null)} />}
    {box?.t === "move" && <Move node={box.it} close={() => setBox(null)} />}
    {box?.t === "history" && <History node={box.it} close={() => setBox(null)} />}
    {box?.t === "delete" && <Box title="Move to the bin?" close={() => setBox(null)} go="Move to bin" bad submit={async () => !!(await send("/admin/delete", { ids: [box.it.id] }, "Moved to the bin."))}><p>“{box.it.name}” is hidden from everyone at once, here and in the Sales Workspace. You can restore it from the bin.</p></Box>}
    {box?.t === "purge" && <Box title="Delete forever?" close={() => setBox(null)} go="Delete forever" bad submit={async () => !!(await send("/admin/purge", { ids: [box.it.id] }, "Deleted."))}><p>“{box.it.name}” and every version of it are erased from storage. This can't be undone.</p></Box>}
  </>;
}

/** Its own page at /resources, and the Resources tab inside Sales and Marketing (`inside`). */
export default function Resources({ inside }: { inside?: boolean }) {
  const b = useBoot(), q = useGet<Any>("/ws/state"), [file, setFile] = useParam("file"), links = b.kinds.resource, st = q.data;
  return <div className="ws">
    {!inside && <Head title="Resources" />}
    {!!st?.viewing && st.on && <p className="soft small" role="status">These are the files you can open. {st.viewing}'s own access isn't shown.</p>}
    <Load q={q}>{(s) => s.on ? <Files st={s} inside={inside} /> : <div className="list sect"><Empty>{s.reason}</Empty></div>}</Load>
    {links && !st?.on && <section className="sect ws-links"><header><h2>Links</h2></header><KindView kind="resource" /></section>}
    {st?.on && file && <Suspense fallback={null}><Viewer key={file} id={file} email={st.email} close={() => { setFile(""); refresh(); }} /></Suspense>}
  </div>;
}
