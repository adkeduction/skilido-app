// The protected viewer, ported from the Sales Workspace. Its protections (no selection, no right-click, print and save
// shortcuts blocked, a veil when the window loses focus) only discourage. The real controls are on the server:
// what is sent, to whom, and watermarked with whose name. Loaded only when a file is opened.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, Copy, Download, Info, Link2, Maximize, Printer, X, ZoomIn, ZoomOut } from "lucide-react";
import { api, day, type Any } from "./lib.tsx";
import { pdfLib, size } from "./resources.tsx";

let pdfjsP: Promise<any> | null = null;
const pdfjs = () => (pdfjsP ||= import(/* @vite-ignore */ new URL("/vendor/pdfjs/pdf.min.js", location.origin).href).then((m) => { m.GlobalWorkerOptions.workerSrc = new URL("/vendor/pdfjs/pdf.worker.min.js", location.origin).href; return m; }).catch((e) => { pdfjsP = null; throw e; }));
/** Protected bytes: asked for with the person's HQ session, never from a link that works on its own, never cached. */
async function bytes(path: string) {
  const r = await fetch("/api/ws" + path, { cache: "no-store" });
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || "This file couldn't be opened."); }
  return { buf: await r.arrayBuffer(), headers: r.headers };
}
const el = (tag: string, cls = "", text = "") => { const x = document.createElement(tag); x.className = cls; if (text) x.textContent = text; return x; };

function veil(root: HTMLElement, text: string, email: string) {
  const d = el("div", "wsv-veil"), box = el("div"), why = el("span", "", text); why.dataset.why = "1";
  box.append(el("b", "", "Protected document"), why, el("small", "", email)); d.append(box); root.append(d); return d;
}
function overlay(box: HTMLElement, email: string) {
  const o = el("div", "wsv-wm"), t = `SKILIDO CONFIDENTIAL · ${email}`;
  for (let y = -10; y < 110; y += 22) for (let x = -20; x < 110; x += 45) { const s = el("span", "", t); s.style.left = `${x}%`; s.style.top = `${y}%`; o.append(s); }
  box.append(o);
}
/** Deterrents for view-only and confidential files. Returns how to undo them. */
function protect(v: HTMLElement, n: Any, p: Any, email: string, say: (m: string) => void) {
  v.classList.add("protect");
  /* Screenshot shortcuts need modifier keys held first (Cmd+Shift on a Mac, Win+Shift on Windows), so the document is
     blanked the moment they go down. Screenshot tools that take focus blur the window, which blanks it too. */
  let shield: HTMLElement | null = null, shieldT: any = null, lastSig = 0;
  const signal = (kind: string) => api("/ws/signal", { id: n.id, kind }).catch(() => {});
  const raise = (why: string, log: string | null) => { clearTimeout(shieldT); v.classList.add("shield"); v.querySelectorAll("video").forEach((x) => x.pause()); if (!shield) { shield = veil(v, why, email); shield.addEventListener("click", () => lower(50)); } else { const t = shield.querySelector("[data-why]"); if (t) t.textContent = why; } if (log && Date.now() - lastSig > 4000) { lastSig = Date.now(); void signal(log); } };
  const lower = (ms = 900) => { clearTimeout(shieldT); shieldT = setTimeout(() => { if (document.hasFocus() && !document.hidden) { v.classList.remove("shield"); shield?.remove(); shield = null; } }, ms); };
  const stop = (e: Event) => e.preventDefault(), key = (e: KeyboardEvent) => {
    const k = (e.key || "").toLowerCase(), mod = e.ctrlKey || e.metaKey, down = e.type === "keydown";
    if (down && mod && (k === "s" || (k === "p" && !p.print) || (k === "c" && !p.copy) || k === "a")) { e.preventDefault(); if (k !== "a") { void signal(k === "s" ? "save" : k === "p" ? "print" : "copy"); say(k === "p" ? "Printing is turned off for this file." : k === "s" ? "Saving is turned off for this file." : "Copying is turned off for this file."); } }
    if (e.key === "PrintScreen") { e.preventDefault(); raise("Screenshots of protected documents aren't allowed. This attempt was recorded.", "printscreen"); navigator.clipboard?.writeText("Screenshots of Skilido protected documents aren't allowed.").catch(() => {}); lower(2500); return; }
    const held = (e.metaKey || e.key === "Meta" || e.key === "OS") && (e.shiftKey || e.key === "Shift");
    if (down && held) { raise("Hidden while the screenshot keys are held.", ["3", "4", "5", "6", "s"].includes(k) ? "printscreen" : null); if (["3", "4", "5", "6", "s"].includes(k)) e.preventDefault(); return; }
    if (!down && shield && ["meta", "os", "shift"].includes(k)) lower();
    if (down && ((e.ctrlKey && e.shiftKey && ["i", "j", "c"].includes(k)) || (e.metaKey && e.altKey && ["i", "j", "c"].includes(k)) || e.key === "F12")) { e.preventDefault(); void signal("devtools"); }
  };
  const inside = ["contextmenu", "dragstart", "copy", "selectstart"]; inside.forEach((t) => v.addEventListener(t, stop));
  document.addEventListener("keydown", key, true); document.addEventListener("keyup", key, true);
  const beforePrint = () => { if (!document.body.classList.contains("ws-can-print")) { void signal("print"); raise("Printing is turned off for this file.", null); } }, afterPrint = () => lower(300);
  addEventListener("beforeprint", beforePrint); addEventListener("afterprint", afterPrint);
  const hide = () => raise("Hidden while this window isn't in front. Click here to continue.", null), show = () => lower(250);
  const vis = () => (document.hidden ? hide() : show());
  const out = (e: MouseEvent) => { if (p.confidential && !e.relatedTarget && (e.clientY <= 0 || e.clientX <= 0 || e.clientX >= innerWidth || e.clientY >= innerHeight)) raise("Move the pointer back over the document to keep reading.", null); }, over = () => { if (p.confidential && document.hasFocus()) lower(150); };
  document.addEventListener("visibilitychange", vis); addEventListener("blur", hide); addEventListener("focus", show); document.addEventListener("mouseout", out); document.addEventListener("mouseover", over);
  if (!document.hasFocus()) hide();
  return () => { clearTimeout(shieldT); shield?.remove(); v.classList.remove("protect", "shield"); inside.forEach((t) => v.removeEventListener(t, stop)); document.removeEventListener("keydown", key, true); document.removeEventListener("keyup", key, true); removeEventListener("beforeprint", beforePrint); removeEventListener("afterprint", afterPrint); document.removeEventListener("visibilitychange", vis); removeEventListener("blur", hide); removeEventListener("focus", show); document.removeEventListener("mouseout", out); document.removeEventListener("mouseover", over); };
}

/** PDFs arrive as 10-page parts (watermarked on the server when required). Pages are drawn only as they come into view. */
async function pdfView(body: HTMLElement, { id, src, parts, book, onPage }: { id: string; src: string; parts: number; book: boolean; onPage: (page: number, total: number) => void }) {
  const lib = await pdfjs(), docs = new Map<number, Promise<any>>(), PP = 10; let total = 0;
  const part = (k: number) => { if (!docs.has(k)) { const d = bytes(`/pdf?id=${id}&src=${src}&part=${k}`).then(({ buf, headers }) => { if (k === 0) total = +(headers.get("x-sw-pages") || 0) || total; return lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, disableAutoFetch: true }).promise; }); docs.set(k, d); d.catch(() => docs.delete(k)); } return docs.get(k)!; };
  const d0 = await part(0), p1 = await d0.getPage(1), base = p1.getViewport({ scale: 1 }), ratio = base.height / base.width; total = total || d0.numPages;
  const S = { zoom: 1, cur: 1, total, rendered: new Map<number, HTMLElement>() }, dpr = Math.min(2, devicePixelRatio || 1);
  const pageAt = async (i: number) => { const d = await part(Math.floor((i - 1) / PP)); return d.getPage(((i - 1) % PP) + 1); };
  async function draw(box: HTMLElement, i: number) {
    if (box.dataset.done === String(S.zoom)) return; box.dataset.done = String(S.zoom); box.classList.add("wait");
    const k = Math.floor((i - 1) / PP); if ((i - 1) % PP >= 4 && (k + 1) * PP < S.total && k + 1 < parts) void part(k + 1).catch(() => {});   // read ahead
    try { const pg = await pageAt(i), w = box.clientWidth, vp = pg.getViewport({ scale: (w / pg.getViewport({ scale: 1 }).width) * dpr }), c = document.createElement("canvas"); c.width = Math.floor(vp.width); c.height = Math.floor(vp.height); await pg.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise; box.querySelector("canvas")?.remove(); box.prepend(c); S.rendered.set(i, box); }
    catch { box.dataset.done = ""; } finally { box.classList.remove("wait"); }
    if (S.rendered.size > 24) for (const [n, b] of S.rendered) if (Math.abs(n - S.cur) > 10) { b.querySelector("canvas")?.remove(); b.dataset.done = ""; S.rendered.delete(n); }
  }
  let io: IntersectionObserver | null = null, track: IntersectionObserver | null = null, width = 0;
  const unwatch = () => { io?.disconnect(); track?.disconnect(); };
  const two = () => body.clientWidth > 900;
  function layoutScroll() {
    unwatch(); width = body.clientWidth; const W = Math.min(width - 24, 980) * S.zoom; body.textContent = ""; S.rendered.clear();
    io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) void draw(e.target as HTMLElement, +(e.target as HTMLElement).dataset.i!); }, { root: body, rootMargin: "800px 0px" });
    // a page counts as the current one once it crosses the upper middle of the screen, however tall it is when zoomed
    track = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { S.cur = +(e.target as HTMLElement).dataset.i!; onPage(S.cur, S.total); } }, { root: body, rootMargin: "-35% 0px -60% 0px" });
    for (let i = 1; i <= S.total; i++) { const b = el("div", "wsv-page wait"); b.dataset.i = String(i); b.style.width = `${W}px`; b.style.height = `${W * ratio}px`; b.append(el("span", "n", String(i))); body.append(b); io.observe(b); track.observe(b); }
    onPage(S.cur, S.total);
  }
  function layoutBook() {
    width = body.clientWidth; const H = (body.clientHeight - 40) * S.zoom, w = Math.max(120, Math.min(H / ratio, (body.clientWidth - (two() ? 140 : 24)) / (two() ? 2 : 1))), h = w * ratio, first = two() ? (S.cur === 1 ? 1 : S.cur % 2 ? S.cur - 1 : S.cur) : S.cur;
    const pages = two() ? (first === 1 ? [1] : [first, first + 1].filter((x) => x <= S.total)) : [first];
    body.textContent = ""; const sp = el("div", "wsv-spread"); body.append(sp);
    for (const i of pages) { const b = el("div", "wsv-page wait"); b.dataset.i = String(i); b.style.width = `${w}px`; b.style.height = `${h}px`; sp.append(b); void draw(b, i); }
    S.cur = first; onPage(first, S.total);
    if (pages[pages.length - 1] < S.total) pageAt(pages[pages.length - 1] + 1).catch(() => {});
  }
  const layout = () => (book ? layoutBook() : layoutScroll());
  const go = (i: number) => { i = Math.max(1, Math.min(S.total, Math.round(i))); S.cur = i; if (book) return layoutBook(); body.querySelector(`.wsv-page[data-i="${i}"]`)?.scrollIntoView({ block: "start" }); };
  const next = () => go(S.cur + (two() ? (S.cur === 1 ? 1 : 2) : 1)), prev = () => go(S.cur - (two() ? 2 : 1));
  const key = (e: KeyboardEvent) => { if (!book || (e.target as Element).closest?.("input, textarea")) return; if (["ArrowRight", "PageDown"].includes(e.key)) { e.preventDefault(); next(); } if (["ArrowLeft", "PageUp"].includes(e.key)) { e.preventDefault(); prev(); } };
  let rt: any; const relayout = () => { clearTimeout(rt); rt = setTimeout(() => { if (!book && body.clientWidth === width) return; const keep = S.cur; layout(); if (!book) go(keep); }, 120); };   // a phone's address bar changes the height only
  let x0: number | null = null; const down = (e: PointerEvent) => (x0 = e.clientX), up = (e: PointerEvent) => { if (book && x0 != null && Math.abs(e.clientX - x0) > 60) (e.clientX < x0 ? next : prev)(); x0 = null; };
  document.addEventListener("keydown", key); addEventListener("resize", relayout); document.addEventListener("fullscreenchange", relayout); body.addEventListener("pointerdown", down); body.addEventListener("pointerup", up);
  layout();
  return {
    S, go, next, prev,
    zoom(f: number) { S.zoom = Math.max(0.5, Math.min(3, +(S.zoom * f).toFixed(2))); const keep = S.cur; layout(); if (!book) setTimeout(() => go(keep), 30); },
    async text() { const pg = await pageAt(S.cur), t = await pg.getTextContent(); return t.items.map((x: Any) => x.str + (x.hasEOL ? "\n" : " ")).join(""); },
    async images(max = 200, scale = 1.6) { const out: string[] = []; for (let i = 1; i <= Math.min(S.total, max); i++) { const pg = await pageAt(i), vp = pg.getViewport({ scale }), c = document.createElement("canvas"); c.width = vp.width; c.height = vp.height; await pg.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise; out.push(c.toDataURL("image/jpeg", 0.88)); } return out; },
    destroy() { clearTimeout(rt); unwatch(); document.removeEventListener("keydown", key); removeEventListener("resize", relayout); document.removeEventListener("fullscreenchange", relayout); body.removeEventListener("pointerdown", down); body.removeEventListener("pointerup", up); body.textContent = ""; for (const p of docs.values()) p.then((d) => d.destroy()).catch(() => {}); docs.clear(); },
  };
}

const saveAs = (href: string, name: string) => { const a = document.createElement("a"); a.href = href; a.download = name; a.rel = "noopener"; document.body.append(a); a.click(); a.remove(); };

export default function Viewer({ id, email, close }: { id: string; email: string; close: () => void }) {
  const [d, setD] = useState<Any | null>(null), [err, setErr] = useState<[string, string] | null>(null), [info, setInfo] = useState(false), [note, setNote] = useState(""), [pos, setPos] = useState<[number, number]>([1, 0]);
  const dlg = useRef<HTMLDialogElement>(null), root = useRef<HTMLDivElement>(null), body = useRef<HTMLDivElement>(null), pdf = useRef<Awaited<ReturnType<typeof pdfView>> | null>(null), timer = useRef<any>(null), field = useRef<HTMLInputElement>(null);
  const say = (m: string) => { setNote(m); clearTimeout(timer.current); timer.current = setTimeout(() => setNote(""), 3800); };
  const n = d?.node, p = n?.perm, paged = !!d && (n.type === "pdf" || !!d.previewParts);

  useEffect(() => {
    if (!dlg.current!.open) dlg.current!.showModal(); document.body.classList.add("ws-view");
    let dead = false; api(`/ws/node?id=${encodeURIComponent(id)}`).then((x) => !dead && setD(x)).catch((e) => !dead && setErr(["You can't open this", e.message]));
    return () => { dead = true; clearTimeout(timer.current); document.body.classList.remove("ws-view", "ws-can-print", "ws-no-print"); document.getElementById("ws-print")?.remove(); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); };
  }, [id]);

  useEffect(() => {
    if (!d || err) return;
    let dead = false; const box = body.current!, v = root.current!, undo: (() => void)[] = [];
    if (!p.print) document.body.classList.add("ws-no-print");
    if (!p.copy || p.confidential) undo.push(protect(v, n, p, email, say));
    void (async () => {
      try {
        if (paged) {
          const view = await pdfView(box, { id: n.id, src: n.type === "pdf" ? "main" : "preview", parts: n.type === "pdf" ? d.parts : d.previewParts, book: !!n.book, onPage: (i, total) => { setPos([i, total]); if (field.current && document.activeElement !== field.current) field.current.value = String(i); } });
          if (dead) return view.destroy(); pdf.current = view; undo.push(() => { view.destroy(); pdf.current = null; });
        } else if (n.type === "image") {
          const { buf, headers } = await bytes(`/media?id=${n.id}`), bmp = await createImageBitmap(new Blob([buf], { type: headers.get("content-type") || "image/jpeg" })), c = document.createElement("canvas"), m = el("div", "wsv-media");
          if (dead) return; c.width = bmp.width; c.height = bmp.height; c.getContext("2d")!.drawImage(bmp, 0, 0); m.append(c); if (p.watermark) overlay(m, email); box.append(m);
        } else if (n.type === "video") {
          const r = await api(`/ws/media?id=${n.id}`); if (dead) return;
          const m = el("div", "wsv-media"), vid = document.createElement("video"); vid.controls = true; vid.playsInline = true; vid.preload = "metadata";
          if (!p.download) { vid.setAttribute("controlslist", "nodownload noplaybackrate"); vid.setAttribute("disablepictureinpicture", ""); vid.setAttribute("disableremoteplayback", ""); vid.addEventListener("contextmenu", (e) => e.preventDefault()); }
          vid.src = r.url; m.append(vid); if (p.watermark) overlay(m, email); box.append(m); undo.push(() => { vid.removeAttribute("src"); vid.load(); });
        }
      } catch (e: any) { if (!dead) setErr(["This file couldn't be opened", e.message || "Please try again."]); }
    })();
    // end protected viewing as soon as the session or the access ends
    const iv = setInterval(() => void api(`/ws/node?id=${n.id}`).catch((e) => { if (!dead && e.status >= 400 && e.status < 500) setErr(["Access ended", e.message]); }), 60_000);
    return () => { dead = true; clearInterval(iv); undo.forEach((f) => f()); box.textContent = ""; };
  }, [d, !!err]);

  async function download() {
    try {
      const r = await api("/ws/download", { id: n.id });
      if (r.mode === "url") { saveAs(r.url, r.name); return say("Download started."); }
      say("Preparing your personalised copy…");
      const L = await pdfLib(), out = await L.PDFDocument.create(), got: ArrayBuffer[] = [];
      for (let k = 0; k < r.parts; k += 4) got.push(...(await Promise.all([...Array(Math.min(4, r.parts - k))].map((_, j) => bytes(`/pdf?id=${n.id}&part=${k + j}&dl=1`).then((x) => x.buf)))));
      for (const buf of got) { const src = await L.PDFDocument.load(buf, { updateMetadata: false }); (await out.copyPages(src, src.getPageIndices())).forEach((pg: any) => out.addPage(pg)); }
      const url = URL.createObjectURL(new Blob([await out.save()], { type: "application/pdf" })); saveAs(url, r.name); setTimeout(() => URL.revokeObjectURL(url), 30_000); say("Downloaded. This copy carries your name.");
    } catch (e: any) { say(e.message || "The download couldn't be prepared. Please try again."); }
  }
  async function print() {
    try {
      await api("/ws/print", { id: n.id }); say("Preparing pages for printing…");
      let imgs: string[] = [];
      if (pdf.current) { if (pdf.current.S.total > 200) say("Only the first 200 pages will print."); imgs = await pdf.current.images(200); }
      else { const c = body.current!.querySelector("canvas"); if (c) imgs = [c.toDataURL("image/jpeg", 0.9)]; }
      document.getElementById("ws-print")?.remove(); const area = el("div"); area.id = "ws-print";
      area.append(...imgs.map((s) => { const i = document.createElement("img"); i.alt = ""; i.src = s; return i; })); document.body.append(area); document.body.classList.add("ws-can-print");
      const done = () => { document.body.classList.remove("ws-can-print"); area.remove(); removeEventListener("afterprint", done); }; addEventListener("afterprint", done); setTimeout(() => window.print(), 120);
    } catch (e: any) { say(e.message); }
  }
  const full = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void Promise.resolve().then(() => root.current!.requestFullscreen()).catch(() => say("Full screen isn't available here.")); };
  const copyText = async () => { try { await navigator.clipboard.writeText(await pdf.current!.text()); say("This page's text was copied."); } catch { say("Copying didn't work in this browser."); } };
  const copyLink = async () => { const url = `${location.origin}/resources?file=${n.id}`; try { await navigator.clipboard.writeText(url); say("Link copied. It only opens for people with access."); } catch { say(url); } };
  const B = (label: string, I: any, run: () => void, cls = "") => <button type="button" className={"wsv-b " + cls} aria-label={label} title={label} onClick={run}><I aria-hidden /></button>;
  const goTyped = (t: string) => { const i = +t; if (i && i !== pos[0]) pdf.current?.go(i); };

  return createPortal(<dialog ref={dlg} className="wsv-dlg" aria-label={n?.name || "Document viewer"} onCancel={(e) => { e.preventDefault(); if (info) setInfo(false); else close(); }} onKeyDown={(e) => e.key !== "Escape" && e.stopPropagation()}>
    <div ref={root} className="wsv">
      <header className="wsv-bar">{B("Close", X, close)}<div className="wsv-title"><b>{n?.name || (err ? "Not available" : "Opening…")}</b>{n && <small>{[n.pages ? `${n.pages} pages` : "", size(n.size), p.confidential ? "Confidential" : !p.download ? "View only" : ""].filter(Boolean).join(" · ")}</small>}</div>
        {n && !err && <div className="wsv-tools">
          {paged && <><span className="wsv-pg"><input ref={field} type="number" min={1} max={pos[1] || 1} defaultValue={1} aria-label="Page" onKeyDown={(e) => e.key === "Enter" && goTyped(e.currentTarget.value)} onBlur={(e) => goTyped(e.currentTarget.value)} />of {pos[1] || "…"}</span>
            {n.book && <>{B("Previous page", ChevronLeft, () => pdf.current?.prev())}{B("Next page", ChevronRight, () => pdf.current?.next())}</>}
            {B("Zoom out", ZoomOut, () => pdf.current?.zoom(1 / 1.2))}{B("Zoom in", ZoomIn, () => pdf.current?.zoom(1.2))}</>}
          {B("Full screen", Maximize, full)}
          {p.copy && paged && B("Copy this page's text", Copy, copyText)}
          {p.share && B("Copy a link to share", Link2, copyLink)}
          {p.print && (paged || n.type === "image") && B("Print", Printer, print)}
          {p.download && B("Download", Download, download, "go")}
          <button type="button" className="wsv-b" aria-label="Details" title="Details" aria-expanded={info} onClick={() => setInfo(!info)}><Info aria-hidden /></button>
        </div>}
      </header>
      <div className="wsv-main">
        <div ref={body} className={"wsv-body" + (n?.book ? " book" : "")} hidden={!!err} tabIndex={0} />
        {err ? <div className="wsv-msg" role="alert"><b>{err[0]}</b><p>{err[1]}</p></div> : !d ? <div className="wsv-msg"><p>Opening…</p></div> : !paged && !["image", "video"].includes(n.type) && <div className="wsv-msg"><b>No preview for this file yet</b><p>{p.download ? "Download it to open it in PowerPoint, Word or Excel." : "Ask an administrator to add a PDF viewing copy so it can be read here."}</p></div>}
        {info && n && <aside className="wsv-info"><h2>Details</h2>{n.description && <p>{n.description}</p>}<dl><dt>Updated</dt><dd>{day(n.updatedAt, true)}</dd><dt>Version</dt><dd>{n.version}</dd>{n.category && <><dt>Category</dt><dd>{n.category}</dd></>}<dt>Folder</dt><dd>{d!.crumbs.slice(0, -1).map((c: Any) => c.name).join(" / ")}</dd><dt>You can</dt><dd>{["View", p.download && "Download", p.print && "Print", p.copy && "Copy text", p.share && "Share"].filter(Boolean).join(", ")}</dd></dl>
          {p.watermark && <p>This document is watermarked with your name and email.</p>}{p.confidential && <p>Confidential. Each page you open is recorded.</p>}{p.expires && <p>Available until {new Date(p.expires).toLocaleString("en-IN")}.</p>}{(!p.copy || p.confidential) && <p>HQ discourages screenshots and records attempts. It can't block every one.</p>}</aside>}
      </div>
      <p className="wsv-note" role="status">{note}</p>
    </div>
  </dialog>, document.body);
}
