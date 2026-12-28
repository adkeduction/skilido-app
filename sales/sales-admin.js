/* Skilido Sales Workspace · administrator screens. Loaded by sales.js only after an administrator signs in;
 * the service refuses every /admin route to anyone else, so this file holds no secrets and grants nothing by itself. */
(() => {
  "use strict";
  const SW = window.SW, { api, bytes, esc, ic, toast, size, when, stamp, badge, skel, empty, fail, modal, confirmBox, menu } = SW;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const ROOT = "00000000-0000-4000-8000-000000000001", BOOKS = "00000000-0000-4000-8000-000000000002", PART = 10; let MAXB = 50 * 1048576;
  const LEVEL = { standard: ["ok", "check", "Standard"], restricted: ["ok", "eye", "Standard · view only"], confidential: ["bad", "lock", "Confidential"] };
  const STATUS = { published: ["ok", "Published"], draft: ["", "Draft"], archived: ["warn", "Archived"] };
  const ACCESS = { standard: "Standard", confidential: "Confidential" };
  /* a top-level folder belongs to one department; blank means Sales */
  const DEPTS = [["", "Sales"], ["COMMON", "Everyone"], ["MKT", "Marketing"], ["OPS", "Operations"], ["LND", "Learning and Development"], ["LOGI", "Logistics"], ["TECH", "Technology"], ["FIN", "Finance"], ["HR", "HR"]];
  const deptName = (v) => (DEPTS.find(([k]) => k === (v === "SALES" ? "" : v || "")) || DEPTS[0])[1];
  const isTop = (n) => n.kind === "folder" && (n.parentId === ROOT || (n.system === "books" && !n.parentId));
  const deptField = (id, v) => `<label class="field"><span>Department</span><select id="${id}">${DEPTS.map(([k, l]) => `<option value="${k}" ${k === (v === "SALES" ? "" : v || "") ? "selected" : ""}>${l}</option>`).join("")}</select><small>Who in the company can have this folder. Its access settings still apply.</small></label>`;
  const OFFICE = ["pptx", "ppt", "docx", "doc", "xlsx", "xls", "csv"], ALLOWED = ["pdf", ...OFFICE, "png", "jpg", "jpeg", "webp", "gif", "mp4", "mov", "webm"], BLOCKED = ["exe", "msi", "bat", "cmd", "com", "scr", "ps1", "vbs", "js", "jar", "app", "sh", "command", "html", "htm", "svg", "hta", "dll"];
  const MIME = { pdf: "application/pdf", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", ppt: "application/vnd.ms-powerpoint", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", doc: "application/msword", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", xls: "application/vnd.ms-excel", csv: "text/csv", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm" };
  let TREE = null, USERS = null;
  const loadTree = async () => { const r = await api("GET", "/admin/tree"); if (r.ok) TREE = new Map(r.data.nodes.map((n) => [n.id, n])); return r; };
  let MAIL = null;
  const loadUsers = async () => { const r = await api("GET", "/admin/users"); if (r.ok) { USERS = r.data.items; MAIL = r.data.mail || null; if (r.data.maxUpload) MAXB = r.data.maxUpload; } return USERS || []; };
  const kids = (id) => [...TREE.values()].filter((n) => n.parentId === id);
  const chain = (id) => { const out = []; let n = TREE.get(id), g = 0; while (n && g++ < 64) { out.unshift(n); n = n.parentId ? TREE.get(n.parentId) : null; } return out; };
  const inBooks = (id) => chain(id).some((n) => n.system === "books");
  const levelChip = (n) => { const [c, i, l] = LEVEL[n.level] || LEVEL.standard; return `<span class="chip ${c}">${ic(i)}${l}</span>${n.watermark && n.level !== "confidential" ? ` <span class="chip blue">${ic("shield")}WM</span>` : ""}`; };
  const statusChip = (n) => (n.deleted ? `<span class="chip bad">${ic("trash")}In bin</span>` : `<span class="chip ${STATUS[n.status][0]}">${STATUS[n.status][1]}</span>`);
  const head = (t, p, actions = "") => `<div class="page-h"><div><h1>${t}</h1>${p ? `<p>${p}</p>` : ""}</div><div class="actions">${actions}</div></div>`;

  /* ================= uploads: PDFs are split into 10-page parts in this browser, then everything goes straight to private storage ================= */
  const Q = { items: [], running: 0, el: null };
  function queuePanel() {
    if (!Q.el) { Q.el = document.createElement("section"); Q.el.className = "uploads"; Q.el.setAttribute("aria-label", "Uploads"); document.body.append(Q.el); }
    const done = Q.items.filter((x) => x.state === "done").length, bad = Q.items.filter((x) => x.state === "error").length;
    Q.el.innerHTML = `<header><span>${done} of ${Q.items.length} uploaded${bad ? ` · ${bad} failed` : ""}</span><button data-act="upclose" aria-label="Close">${ic("x")}</button></header>${Q.items.slice().reverse().map((x) => `<div class="up ${x.state}"><b>${esc(x.name)}</b><small>${esc(x.msg || "")}${x.state === "done" && x.id ? ` · <button class="linkbtn" data-upsec="${x.id}">Settings</button>` : ""}</small><span class="bar"><i style="width:${x.pct}%"></i></span></div>`).join("")}`;
    $("[data-act=upclose]", Q.el).addEventListener("click", () => { if (Q.running) return toast("Uploads are still running."); Q.el.remove(); Q.el = null; Q.items = []; });
    Q.el.onclick = async (e) => { const b = e.target.closest("[data-upsec]"); if (!b) return; await loadTree(); permEditor([b.dataset.upsec], () => Q.onDone && Q.onDone()); };
  }
  const put = (u, body, onp) => retry(() => put1(u, body, onp));
  /* big files (videos) go up in parts of u.multipart.partSize, three at a time, each retried; R2 joins them */
  const mpPut = async (u, file, onp, note) => {
    const { url, partSize, parts } = u.multipart, post = (q, body) => fetch(`${url}?${q}`, { method: "POST", body });
    const start = await retry(async () => { const r = await post("a=start"); if (r.status === 403) throw fatal("This upload link expired. Start the upload again."); if (!r.ok) throw new Error(`Storage refused the upload (${r.status}).`); return r.json(); }), id = start.id, q = encodeURIComponent(id);
    const etags = new Array(parts), sent = new Array(parts).fill(0), report = () => onp(sent.reduce((a, b) => a + b, 0)); let done = 0;
    const sendPart = (i) => new Promise((res, rej) => {
      const x = new XMLHttpRequest(); let stall; const arm = () => { clearTimeout(stall); stall = setTimeout(() => { x.abort(); rej(new Error("The connection stalled.")); }, 45000); };
      x.open("PUT", `${url}?a=part&id=${q}&n=${i + 1}`); arm();
      x.upload.onprogress = (e) => { arm(); sent[i] = e.loaded; report(); };
      x.onload = () => { clearTimeout(stall); if (x.status === 403 || x.status === 413 || x.status === 400) return rej(fatal(`Storage refused part ${i + 1} (${x.status}).`)); if (x.status >= 300) return rej(new Error(`Storage refused part ${i + 1} (${x.status}).`)); try { etags[i] = JSON.parse(x.responseText).etag; res(); } catch { rej(new Error("Storage sent an unexpected answer.")); } };
      x.onerror = () => { clearTimeout(stall); rej(new Error("The connection dropped.")); };
      x.send(file.slice(i * partSize, (i + 1) * partSize));
    });
    let next = 0, failed = null;
    const lane = async () => { while (next < parts && !failed) { const i = next++; try { await retry(async () => { sent[i] = 0; return sendPart(i); }, 6); sent[i] = Math.min(partSize, file.size - i * partSize); done++; if (note) note(`Uploading part ${done} of ${parts}`); report(); } catch (e) { failed = e; } } };
    await Promise.all([lane(), lane(), lane()]);
    if (failed) { post(`a=abort&id=${q}`).catch(() => {}); throw failed; }
    await retry(async () => { const r = await post(`a=done&id=${q}`, JSON.stringify({ parts: etags.map((etag, i) => ({ partNumber: i + 1, etag })) })); if (!r.ok) throw (r.status === 400 || r.status === 403 || r.status === 413 ? fatal(`Storage couldn't join the file (${r.status}).`) : new Error(`Storage couldn't finish the file (${r.status}).`)); });
  };
  const online = () => (navigator.onLine === false ? new Promise((r) => { const f = () => { removeEventListener("online", f); r(); }; addEventListener("online", f); setTimeout(f, 60000); }) : Promise.resolve());
  const retry = async (fn, tries = 5) => { for (let t = 0; ; t++) { try { return await fn(t); } catch (e) { if (t >= tries - 1 || e.fatal) throw e; await online(); await new Promise((r) => setTimeout(r, Math.min(15000, 1000 * 2 ** t) + Math.random() * 400)); } } };
  const fatal = (m) => Object.assign(new Error(m), { fatal: true });
  const put1 = (u, body, onp) => new Promise((res, rej) => { const x = new XMLHttpRequest(); x.open(u.method || "PUT", u.url); for (const [k, v] of Object.entries(u.headers || {})) x.setRequestHeader(k, v); x.upload.onprogress = (e) => e.lengthComputable && onp(e.loaded); x.onload = () => (x.status < 300 ? res() : rej(x.status === 403 || x.status === 413 || x.status === 415 ? fatal(`Storage refused the upload (${x.status}).`) : new Error(`Storage refused the upload (${x.status}).`))); x.onerror = () => rej(new Error("The connection dropped.")); x.send(body); });
  async function splitPdf(file) {
    const L = await SW.pdfLib(), src = await L.PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true, updateMetadata: false }), n = src.getPageCount(), parts = [];
    if (src.isEncrypted) throw new Error("This PDF is password-protected. Remove the password and upload it again.");
    for (let i = 0; i < n; i += PART) { const d = await L.PDFDocument.create(); (await d.copyPages(src, [...Array(Math.min(PART, n - i)).keys()].map((k) => i + k))).forEach((p) => d.addPage(p)); const b = await d.save(); if (b.length > MAXB) throw new Error("A 10-page section of this PDF is over 50 MB. Compress the images and try again."); parts.push(b); }
    return { pages: n, parts };
  }
  function enqueue(job) { const it = { ...job, name: job.file.name, pct: 0, state: "wait", msg: "Waiting…" }; Q.items.push(it); queuePanel(); pump(); return it; }
  async function pump() {
    while (Q.running < 2) {
      const it = Q.items.find((x) => x.state === "wait"); if (!it) break; Q.running++; it.state = "run";
      (async () => {
        try {
          const ext = it.file.name.split(".").pop().toLowerCase(); if (BLOCKED.includes(ext) || !/^[a-z0-9]{1,10}$/.test(ext)) throw new Error("Programs and scripts (like .exe, .bat, .js, .html) can't be uploaded.");
          if (ext !== "pdf" && it.file.size > MAXB) throw new Error(`Files must be under ${Math.round(MAXB / 1048576)} MB.`);
          it.msg = ext === "pdf" ? "Preparing pages…" : "Starting…"; queuePanel();
          const sp = ext === "pdf" ? await splitPdf(it.file) : null, pv = it.preview ? await splitPdf(it.preview) : null;
          const s = await api("POST", "/upload/start", { parentId: it.parentId, replaceId: it.replaceId, name: it.file.name, ext, mime: it.file.type || MIME[ext], size: it.file.size, pages: sp?.pages, chunks: sp?.parts.length, preview: pv ? { pages: pv.pages, chunks: pv.parts.length } : null, publish: it.publish, description: it.description || "", category: it.category || "" });
          if (!s.ok) throw new Error(s.data.message || "The upload couldn't start.");
          const bodies = s.data.uploads.map((u) => (u.key === "original" ? it.file : u.key[0] === "c" ? sp.parts[+u.key.slice(1)] : pv.parts[+u.key.slice(1)])), total = bodies.reduce((a, b) => a + (b.size ?? b.length), 0), sent = new Array(bodies.length).fill(0);
          it.msg = `Uploading ${size(total)}…`; queuePanel();
          for (let i = 0; i < bodies.length; i += 3) await Promise.all(s.data.uploads.slice(i, i + 3).map((u, k) => { const prog = (n) => { sent[i + k] = n; it.pct = Math.round(sent.reduce((a, b) => a + b, 0) / total * 95); queuePanel(); }; return u.multipart ? mpPut(u, bodies[i + k], prog, (m) => { it.msg = m; queuePanel(); }) : put(u, bodies[i + k], prog); }));
          it.msg = "Checking the file…"; queuePanel();
          const f = await api("POST", "/upload/finish", { id: s.data.id, version: s.data.version, publish: it.access ? false : it.publish }); if (!f.ok) throw new Error(f.data.message || "The file was refused.");
          let status = f.data.status;
          if (it.access && !it.replaceId) {   // settings first, then publish, so nobody sees it before its settings apply
            it.msg = "Applying its settings…"; queuePanel();
            const pr = await api("POST", "/admin/perm", { ids: [s.data.id], preset: it.access, perm: it.access === "confidential" ? { audience: "selected", users: it.users || [] } : {}, confirmEmpty: true }); if (!pr.ok) throw new Error(pr.data.message || "Its settings couldn't be saved.");
            if (it.publish) { const st = await api("POST", "/admin/status", { ids: [s.data.id], status: "published" }); if (st.ok) status = "published"; }
          }
          it.state = "done"; it.pct = 100; it.msg = it.replaceId ? `Version ${f.data.version} is live` : `${status === "published" ? "Published" : "Saved as draft"} · ${ACCESS[it.access || ""] || "folder's settings"}`; it.id = s.data.id;
        } catch (e) { it.state = "error"; it.msg = e.message || "Upload failed."; it.pct = 100; }
        Q.running--; queuePanel(); pump();
        if (!Q.running && !Q.items.some((x) => x.state === "wait")) { await loadTree(); if (Q.onDone) Q.onDone(); }
      })();
    }
  }
  /* a dropped selection: folders are created as needed; a PowerPoint/Word/Excel file with a PDF of the same name gets that PDF as its viewing copy */
  async function uploadMany(entries, parentId, publish, opts = {}) {
    const acc = new Map(entries.map((e) => [e.file, e.access || ""]));
    const byFolder = new Map(); for (const e of entries) { const dir = e.path.split("/").slice(0, -1).join("/"); (byFolder.get(dir) || byFolder.set(dir, []).get(dir)).push(e.file); }
    const folderId = async (dir) => { let cur = parentId; for (const part of dir.split("/").filter(Boolean)) { await loadTree(); const ex = kids(cur).find((n) => n.kind === "folder" && !n.deleted && n.name.toLowerCase() === part.toLowerCase()); if (ex) { cur = ex.id; continue; } const r = await api("POST", "/admin/folder", { parentId: cur, name: part, publish }); if (!r.ok) throw new Error(r.data.message); cur = r.data.id; } return cur; };
    for (const [dir, files] of byFolder) {
      let pid; try { pid = await folderId(dir); } catch (e) { toast(e.message); continue; }
      const base = (f) => f.name.replace(/\.[^.]+$/, "").toLowerCase(), pdfs = new Map(files.filter((f) => /\.pdf$/i.test(f.name)).map((f) => [base(f), f])), used = new Set();
      for (const f of files) { const ext = f.name.split(".").pop().toLowerCase(); if (OFFICE.includes(ext) && pdfs.has(base(f))) used.add(pdfs.get(base(f))); }
      for (const f of files) { if (used.has(f)) continue; const ext = f.name.split(".").pop().toLowerCase(); enqueue({ file: f, parentId: pid, publish, preview: OFFICE.includes(ext) ? pdfs.get(base(f)) : null, access: acc.get(f) || null, users: opts.users || [] }); }
    }
  }
  async function readDrop(dt) {
    const out = [], walk = (entry, p) => new Promise((res) => { if (entry.isFile) entry.file((f) => { out.push({ file: f, path: p + f.name }); res(); }, res); else if (entry.isDirectory) { const rd = entry.createReader(), all = []; const next = () => rd.readEntries(async (es) => { if (!es.length) { for (const e of all) await walk(e, `${p}${entry.name}/`); return res(); } all.push(...es); next(); }, res); next(); } else res(); });
    const items = [...(dt.items || [])].map((i) => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
    if (items.length) { for (const e of items) await walk(e, ""); } else for (const f of dt.files) out.push({ file: f, path: f.name });
    return out.filter((x) => !x.file.name.startsWith("."));
  }

  /* ================= access editor =================
     One decision first (the access level), the result shown live, the details folded away. */
  const LEVELS = [
    ["inherit", "layers", "Same as folder", ""],
    ["standard", "check", "Standard", "Open, download and print; fine-tune below"],
    ["confidential", "lock", "Confidential", "View only: no download, print or copying, watermarked"],
  ];
  const CAPS = [["view", "eye", "Open"], ["download", "download", "Download"], ["print", "print", "Print"], ["copy", "copy", "Copy text"], ["share", "share", "Share"], ["watermark", "shield", "Watermark"]];
  const FINE = [["download", "Download", "Save the original file"], ["print", "Print", "Print from the viewer"], ["copy", "Copy text", "Select and copy text"], ["share", "Share", "Send to colleagues in the workspace"], ["edit", "Edit", "Upload new versions, edit the description"], ["watermark", "Watermark", "Name, email and time on every page"]];
  const PRESET_P = { standard: { download: true, print: true, copy: true, share: true, edit: false, watermark: false, confidential: false, audience: "all" }, restricted: { download: false, print: false, copy: false, share: false, edit: false, watermark: false, confidential: false, audience: "all" }, confidential: { download: false, print: false, copy: false, share: false, edit: false, watermark: true, confidential: true, audience: "all" } };
  const levelOf = (p) => (p.confidential ? "confidential" : "standard");
  const fmtEnd = (iso) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

  async function permEditor(ids, onSaved) {
    if (!USERS) await loadUsers(); const one = ids.length === 1 ? TREE.get(ids[0]) : null, isRoot = one?.system === "root";
    const info = one ? (await api("GET", `/admin/perm?id=${one.id}`)).data : null, parent = one?.parentId ? TREE.get(one.parentId) : null;
    const team = (USERS || []).filter((u) => u.role === "sales" && u.status !== "disabled");
    const cur = one?.perm || null, base = { view: true, download: true, print: true, copy: true, share: true, edit: false, watermark: false, confidential: false, allowOverride: true, audience: "all", users: [], expires: null };
    const st = { level: cur ? levelOf({ ...base, ...cur }) : isRoot || !one ? "standard" : "inherit", p: { ...base, ...(cur || {}) }, q: "", fine: false };
    if (st.level === "custom") st.fine = true;
    const start = JSON.stringify([st.level, st.p]);
    const d = document.createElement("div"); d.className = "drawer"; d.innerHTML = `<div role="dialog" aria-modal="true" aria-labelledby="ae-t" class="ae"></div>`; document.body.append(d); const box = d.firstChild;
    const eff = () => (st.level === "inherit" ? { ...(info?.inherited || PRESET_P.standard), view: info?.inherited ? info.inherited.view : true, audience: "all" } : st.p);
    const who = () => { const p = eff(); if (st.level === "inherit") return "Everyone the folder allows"; if (p.view === false) return "Hidden from the team"; if (p.audience === "selected") return p.users.length ? `${p.users.length} chosen ${p.users.length === 1 ? "person" : "people"}` : "Administrators only"; return `All ${team.length} sales ${team.length === 1 ? "person" : "people"}`; };
    function draw() {
      const p = st.p, e = eff(), inh = st.level === "inherit", conf = p.confidential && !inh, path = one ? chain(one.id).slice(0, -1).map((x) => (x.system === "root" ? "Resources" : x.name)).join(" / ") : "";
      const picked = team.filter((u) => p.users.includes(u.id)), q = st.q.toLowerCase(), list = team.filter((u) => !q || (u.name + u.email).toLowerCase().includes(q));
      const dirty = JSON.stringify([st.level, st.p]) !== start;
      box.innerHTML = `<header class="ae-h">${one ? badge(one) : `<span class="ae-n">${ids.length}</span>`}<div><h2 id="ae-t">${one ? esc(one.name) : `${ids.length} items`}</h2><p>${one ? esc(path || "Top level") : "The same settings will be applied to each one"}</p></div><button class="btn ghost icon" data-x aria-label="Close">${ic("x")}</button></header>
        <div class="ae-body">
          <section class="ae-sum" aria-live="polite"><div class="ae-who">${ic(e.confidential ? "lock" : "users")}<b>${esc(who())}</b>${e.expires ? `<span class="chip warn">${ic("clock")}until ${fmtEnd(e.expires)}</span>` : ""}</div>
            <ul class="ae-caps">${CAPS.map(([k, i, l]) => { const on = k === "view" ? e.view !== false : !!e[k]; return `<li class="${on ? "y" : "n"}">${ic(i)}<span>${l}</span></li>`; }).join("")}</ul>
            ${info && one ? `<p class="ae-now">Right now ${info.canOpen} of ${info.team} can open it${info.lockedAbove ? " · a folder above has locked its settings" : ""}.</p>` : ""}</section>

          <section><h3>Access level</h3><div class="ae-levels" role="radiogroup" aria-label="Access level">${LEVELS.filter(([k]) => !(k === "inherit" && (isRoot || !one))).map(([k, i, l, sub]) => `<button type="button" role="radio" aria-checked="${st.level === k}" data-lv="${k}">${ic(i)}<span><b>${l}</b><small>${k === "inherit" ? esc(parent ? `${(LEVEL[info?.inherited?.level] || LEVEL.standard)[2]}, from ${parent.system === "root" ? "Resources" : parent.name}` : "From the folder above") : sub}</small></span><i aria-hidden="true"></i></button>`).join("")}${st.level === "custom" ? `<p class="ae-custom">${ic("settings")}Custom mix, set under Fine-tune</p>` : ""}</div></section>

          ${inh ? "" : `<section><h3>Who can open it</h3><div class="seg ae-aud"><button type="button" data-aud="all" aria-pressed="${p.audience !== "selected"}">${ic("users")}Whole sales team</button><button type="button" data-aud="selected" aria-pressed="${p.audience === "selected"}">${ic("user")}Chosen people</button></div>
            ${p.audience === "selected" ? `<div class="ae-people">${picked.length ? `<div class="ae-chips">${picked.map((u) => `<button type="button" class="ae-chip" data-un="${u.id}" aria-label="Remove ${esc(u.name)}"><span class="av">${esc(u.name[0])}</span>${esc(u.name)}${ic("x")}</button>`).join("")}</div>` : `<p class="ae-empty">Nobody chosen yet. Only administrators can open it.</p>`}
              <div class="ae-find">${ic("search")}<input type="search" id="ae-q" placeholder="Find someone" value="${esc(st.q)}" autocomplete="off"><button type="button" class="linkbtn" data-all>${picked.length === team.length ? "Clear" : "Everyone"}</button></div>
              <div class="ae-pick">${list.map((u) => `<button type="button" data-u="${u.id}" aria-pressed="${p.users.includes(u.id)}"><span class="av">${esc(u.name[0])}</span><span><b>${esc(u.name)}</b><small>${esc(u.email)}</small></span>${ic("check")}</button>`).join("") || `<p class="ae-empty">${team.length ? "No match." : "No sales accounts yet."}</p>`}</div></div>` : ""}</section>

          <details class="ae-fine" ${st.fine ? "open" : ""}><summary>${ic("settings")}<span><b>Fine-tune</b><small>Single permissions, an end date, hiding${one?.kind === "file" ? "" : ", locking"}</small></span>${ic("chev")}</summary>
            <div class="ae-grid">${FINE.map(([k, l, sub]) => { const lock = conf; return `<label class="ae-tog${lock ? " lock" : ""}"><input type="checkbox" data-k="${k}" ${p[k] || (conf && k === "watermark") ? "checked" : ""} ${lock ? "disabled" : ""}><span><b>${l}</b><small>${sub}</small></span><i></i></label>`; }).join("")}</div>
            ${conf ? `<p class="ae-note">${ic("lock")}Confidential keeps these off and the watermark on.</p>` : ""}
            <div class="ae-row"><div><b>Access ends</b><small>${p.expires ? `On ${fmtEnd(p.expires)}` : "Never"}</small></div><div class="seg">${[["", "Never"], ["7", "1 week"], ["30", "1 month"], ["90", "3 months"]].map(([v, l]) => `<button type="button" data-end="${v}" aria-pressed="${v === "" ? !p.expires : st.endKey === v && !!p.expires}">${l}</button>`).join("")}</div></div>
            <label class="ae-row"><div><b>Pick a date</b><small>After it, only administrators can open it</small></div><input type="date" id="ae-date" value="${p.expires ? p.expires.slice(0, 10) : ""}"></label>
            <label class="ae-row"><div><b>Hide from the team</b><small>Administrators still see it</small></div><span class="switch"><input type="checkbox" data-k="hide" ${p.view === false ? "checked" : ""}><i></i></span></label>
            ${one?.kind !== "file" ? `<label class="ae-row"><div><b>Lock for everything inside</b><small>Files in this folder can't have their own settings</small></div><span class="switch"><input type="checkbox" data-k="lock" ${p.allowOverride === false ? "checked" : ""}><i></i></span></label>` : ""}
          </details>`}
        </div>
        <footer class="ae-f"><span class="ae-state">${dirty ? `${ic("edit")}Unsaved changes` : "No changes"}</span><button class="btn" data-x>Cancel</button><button class="btn primary" id="ae-save" ${dirty ? "" : "disabled"}>Save</button></footer>`;
      const qi = $("#ae-q", box); if (qi && st.focusQ) { qi.focus(); qi.setSelectionRange(qi.value.length, qi.value.length); st.focusQ = false; }
    }
    const setLevel = (k) => { st.level = k; if (PRESET_P[k]) { const keepUsers = st.p.users; Object.assign(st.p, PRESET_P[k]); st.p.users = keepUsers; if (k !== "confidential" && st.p.audience === "selected" && !keepUsers.length) st.p.audience = "all"; } };
    const relevel = () => { if (st.level !== "inherit") { const l = levelOf(st.p); st.level = l; } };
    draw();
    const close = () => { d.classList.add("out"); setTimeout(() => d.remove(), 160); document.removeEventListener("keydown", onKey); };
    async function save() {
      const p = st.p, inherit = st.level === "inherit", body = { ids, inherit, preset: inherit || st.level === "custom" ? null : st.level, perm: { ...p } };
      if (!inherit && p.audience === "selected" && !p.users.length) { if (!(await confirmBox("Nobody chosen", "Only administrators will be able to open it. Save anyway?", "Save"))) return; body.confirmEmpty = true; }
      const btn = $("#ae-save", box); if (btn) { btn.disabled = true; btn.textContent = "Saving…"; }
      const r = await api("POST", "/admin/perm", body); if (!r.ok) { toast(r.data.message); return draw(); }
      close(); toast(`Saved. ${who()} ${inherit ? "" : "can open it "}from now on.`.replace("  ", " ")); await loadTree(); if (onSaved) onSaved();
    }
    const onKey = (e) => { if (!d.isConnected) return; if (e.key === "Escape") { e.preventDefault(); close(); } if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !$("#ae-save", box)?.disabled) { e.preventDefault(); save(); } };
    document.addEventListener("keydown", onKey);
    d.addEventListener("click", (e) => {
      if (e.target === d || e.target.closest("[data-x]")) return close();
      const lv = e.target.closest("[data-lv]"); if (lv) { setLevel(lv.dataset.lv); return draw(); }
      const au = e.target.closest("[data-aud]"); if (au) { st.p.audience = au.dataset.aud; relevel(); return draw(); }
      const u = e.target.closest("[data-u]"); if (u) { const id = u.dataset.u; st.p.users = st.p.users.includes(id) ? st.p.users.filter((x) => x !== id) : [...st.p.users, id]; return draw(); }
      const un = e.target.closest("[data-un]"); if (un) { st.p.users = st.p.users.filter((x) => x !== un.dataset.un); return draw(); }
      if (e.target.closest("[data-all]")) { st.p.users = st.p.users.length === team.length ? [] : team.map((x) => x.id); return draw(); }
      const en = e.target.closest("[data-end]"); if (en) { st.p.expires = en.dataset.end ? new Date(Date.now() + en.dataset.end * 864e5).toISOString() : null; st.endKey = en.dataset.end; st.fine = true; return draw(); }
      const sm = e.target.closest(".ae-fine summary"); if (sm) { e.preventDefault(); st.fine = !st.fine; return draw(); }
      if (e.target.closest("#ae-save")) return save();
    });
    d.addEventListener("change", (e) => {
      const k = e.target.dataset.k;
      if (e.target.id === "ae-date") { st.endKey = ""; st.p.expires = e.target.value ? new Date(e.target.value + "T23:59:00").toISOString() : null; return draw(); }
      if (!k) return;
      if (k === "hide") st.p.view = !e.target.checked; else if (k === "lock") st.p.allowOverride = !e.target.checked; else st.p[k] = e.target.checked;
      relevel(); draw();
    });
    d.addEventListener("input", (e) => { if (e.target.id === "ae-q") { st.q = e.target.value; st.focusQ = true; draw(); } });
  }

  /* one click from the list: pick a level, with undo. Confidential needs people, so it opens the editor. */
  function quickAccess(btn, n, done) {
    const prev = n.perm || null, isRoot = n.system === "root";
    const set = async (level) => {
            const body = level === "inherit" ? { ids: [n.id], inherit: true } : { ids: [n.id], preset: level, perm: {} };
      const r = await api("POST", "/admin/perm", body); if (!r.ok) return toast(r.data.message);
      await loadTree(); done();
      undoToast(`${n.name}: ${level === "inherit" ? "same as folder" : (LEVEL[level] || [])[2]}.`, async () => { await api("POST", "/admin/perm", prev ? { ids: [n.id], perm: prev, preset: null, confirmEmpty: true } : { ids: [n.id], inherit: true }); await loadTree(); done(); });
    };
    menu(btn, [
      ...LEVELS.filter(([k]) => !(k === "inherit" && isRoot)).map(([k, i, l]) => ({ icon: i, label: `${l}${(n.perm ? n.level === k : k === "inherit") ? "  ✓" : ""}`, run: () => set(k) })),
      "-", { icon: "settings", label: "More settings…", run: () => permEditor([n.id], done) },
    ]);
  }
  function undoToast(text, undo) {
    const t = document.createElement("div"); t.className = "undo"; t.setAttribute("role", "status"); t.innerHTML = `<span>${esc(text)}</span><button type="button">Undo</button>`; document.body.append(t);
    const kill = () => { t.classList.add("out"); setTimeout(() => t.remove(), 180); }, timer = setTimeout(kill, 6000);
    $("button", t).addEventListener("click", async () => { clearTimeout(timer); kill(); await undo(); toast("Undone."); });
  }

  /* ================= files & folders (also used for the Books Library) ================= */
  const F = { folder: ROOT, filter: "live", sel: new Set(), books: false };
  async function filesPage(el, arg, books) {
    if (!USERS) loadUsers();
    F.folder = arg && /^[0-9a-f-]{36}$/.test(arg) ? arg : books ? BOOKS : ROOT; F.sel.clear(); el.innerHTML = skel(5);
    const r = await loadTree(); if (!r.ok) return (el.innerHTML = fail(r.data.message)); if (!TREE.get(F.folder)) F.folder = ROOT; F.books = inBooks(F.folder); drawFiles(el);
    Q.onDone = () => { if ($("#af-list")) drawFiles(el); };
  }
  function drawFiles(el) {
    const path = (F.books ? [TREE.get(ROOT), ...chain(F.folder)] : chain(F.folder)).map((c) => (c.system === "root" ? { ...c, name: "Resources" } : c)), all = kids(F.folder).concat(F.folder === ROOT && F.filter === "live" && TREE.get(BOOKS) ? [TREE.get(BOOKS)] : []);
    const items = (F.filter === "bin" ? [...TREE.values()].filter((n) => n.deleted && !(n.parentId && TREE.get(n.parentId)?.deleted)) : all.filter((n) => !n.deleted && (n.system || (F.filter === "live" ? n.status !== "archived" : F.filter === n.status))))
      .sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, "en", { numeric: true }) : a.kind === "folder" ? -1 : 1));
    el.innerHTML = `${head("Files", F.books ? "Skilido Books open in the book reader. Add a cover and description from each book's details." : "Folders and files the sales team sees. Click the access label of any folder or file to change who can open it and what they can do.", `<button class="btn" data-a="newfolder">${ic("folder-plus")}New folder</button><button class="btn" data-a="upfolder">${ic("upload")}Upload folder</button><button class="btn primary" data-a="upfiles">${ic("upload")}Upload files</button>`)}
      <div class="toolbar"><nav class="crumbs" aria-label="Folder path">${F.filter === "bin" ? `<span>Bin</span>` : path.map((c, i) => (i === path.length - 1 ? `<span>${esc(c.name)}</span>` : `<a href="#/admin/files/${c.id}" data-drop="${c.id}">${esc(c.name)}</a>${ic("chev")}`)).join("")}</nav>
        <div class="seg" role="group" aria-label="Show">${[["live", "Current"], ["draft", "Drafts"], ["archived", "Archived"], ["bin", "Bin"]].map(([k, l]) => `<button data-a="filter" data-v="${k}" aria-pressed="${F.filter === k}">${l}</button>`).join("")}</div></div>
      <div id="af-bulk"></div>
      <div class="rows" id="af-list"><div class="arow head"><input type="checkbox" data-a="selall" aria-label="Select all" ${items.length && items.every((x) => F.sel.has(x.id)) ? "checked" : ""}><span></span><span>Name</span><span class="c">Status</span><span class="c">Access</span><span class="c">Size</span><span class="c">Updated</span><span></span></div>
        ${items.map((n) => `<div class="arow${F.sel.has(n.id) ? " sel" : ""}${n.status === "archived" || n.deleted ? " dim" : ""}" data-id="${n.id}" draggable="${F.filter !== "bin"}" ${n.kind === "folder" ? `data-drop="${n.id}"` : ""}>
          <input type="checkbox" data-a="sel" data-id="${n.id}" ${F.sel.has(n.id) ? "checked" : ""} aria-label="Select ${esc(n.name)}">${badge(n)}<button class="nm" data-a="open" data-id="${n.id}"><b>${esc(n.name)}</b><small>${esc([isTop(n) && n.dept && n.dept !== "SALES" ? deptName(n.dept) : "", n.kind === "folder" ? `${kids(n.id).filter((x) => !x.deleted).length} items` : SW.TYPE_LABEL[n.type], n.pages ? `${n.pages} pages` : "", n.version > 1 ? `v${n.version}` : "", n.hasPreview ? "PDF viewing copy" : "", n.book ? (n.book.cover ? "cover added" : "no cover yet") : "", n.description].filter(Boolean).join(" · "))}</small></button>
          <span class="c">${statusChip(n)}</span><span class="c"><button class="chipbtn" data-a="sec" data-id="${n.id}" title="Change access">${levelChip(n)}${n.perm ? "" : ` <small class="muted">from folder</small>`}</button></span><span class="c">${n.kind === "folder" ? "—" : size(n.size)}</span><span class="c">${when(n.deleted ? n.deletedAt : n.updatedAt)}</span>
          <button class="btn ghost sm icon" data-a="more" data-id="${n.id}" aria-label="Actions for ${esc(n.name)}">${ic("more")}</button></div>`).join("")}
      </div>${items.length ? "" : `<div class="panel" style="margin-top:12px">${F.filter === "bin" ? empty("trash", "The bin is empty", "Deleted items stay here until you delete them permanently.") : empty("upload", "Drop files here", "Drag files or whole folders onto this page, or use Upload. PDFs are prepared for fast, protected viewing. Add a PDF with the same name as a PowerPoint, Word or Excel file and it becomes that file's preview.")}</div>`}`;
    bulkBar(el); bindFiles(el);
  }
  function bulkBar(el) {
    const b = $("#af-bulk", el); if (!F.sel.size) { b.innerHTML = ""; return; }
    b.innerHTML = `<div class="bulk"><b>${F.sel.size} selected</b>${F.filter === "bin" ? `<button class="btn sm" data-a="b-restore">${ic("restore")}Restore</button><button class="btn sm" data-a="b-purge">${ic("trash")}Delete permanently</button>` : `<button class="btn sm" data-a="b-pub">${ic("check")}Publish</button><button class="btn sm" data-a="b-draft">${ic("eye")}Unpublish</button><button class="btn sm" data-a="b-arch">${ic("archive")}Archive</button><button class="btn sm" data-a="b-move">${ic("move")}Move</button><button class="btn sm" data-a="b-perm">${ic("shield")}Access</button><button class="btn sm" data-a="b-del">${ic("trash")}Delete</button>`}<button class="btn sm" data-a="b-clear" style="margin-left:auto">Clear</button></div>`;
  }
  async function act(el, a, ids) {
    const run = async (path, body, msg) => { const r = await api("POST", path, body); if (!r.ok) return toast(r.data.message || "That didn't work."); toast(msg(r.data)); F.sel.clear(); await loadTree(); drawFiles(el); };
    if (a === "b-pub") return run("/admin/status", { ids, status: "published" }, () => "Published. The team can see it now.");
    if (a === "b-draft") return run("/admin/status", { ids, status: "draft" }, () => "Unpublished. Hidden from the team.");
    if (a === "b-arch") return run("/admin/status", { ids, status: "archived" }, () => "Archived. Hidden from the team.");
    if (a === "b-del") { if (await confirmBox("Move to the bin?", `${ids.length} item${ids.length === 1 ? "" : "s"} will be hidden from everyone at once. You can restore from the Bin.`, "Move to bin", true)) return run("/admin/delete", { ids }, () => "Moved to the bin."); return; }
    if (a === "b-restore") return run("/admin/restore", { ids }, () => "Restored.");
    if (a === "b-purge") { if (await confirmBox("Delete permanently?", "The files and every version of them are erased from storage. This can't be undone.", "Delete permanently", true)) return run("/admin/purge", { ids }, (d) => `${d.purged} deleted permanently.`); return; }
    if (a === "b-perm") return permEditor(ids, () => drawFiles(el));
    if (a === "b-move") return moveDialog(ids, (dest) => moveTo(ids, dest, () => { F.sel.clear(); drawFiles(el); }));
  }
  /* moving a folder up to the top level asks whose it is; the service insists on an answer */
  async function moveTo(ids, parentId, done, dept) {
    const r = await api("POST", "/admin/move", { ids, parentId, ...(dept !== undefined ? { dept: dept || "SALES" } : {}) });
    if (!r.ok && r.data.error === "need_dept") { const m = modal(`<div class="head"><h2>Which department?</h2></div>${deptField("mv-d", "")}<div class="foot"><button class="btn" data-close>Cancel</button><button class="btn primary" id="mv-d-go">Move here</button></div>`); $("#mv-d-go", m).addEventListener("click", () => { const v = $("#mv-d", m).value; m.close(); moveTo(ids, parentId, done, v); }); return; }
    if (!r.ok) return toast(r.data.message || "That didn't work."); toast(`${r.data.moved} moved.`); await loadTree(); done();
  }
  function moveDialog(ids, done) {
    const rows = []; const walk = (id, depth) => { const n = TREE.get(id); if (!n || n.deleted || ids.includes(id)) return; rows.push(`<label style="padding-left:${8 + depth * 18}px"><input type="radio" name="mv" value="${id}">${ic("folder")}<span>${esc(n.name)}</span></label>`); kids(id).filter((x) => x.kind === "folder").sort((a, b) => a.name.localeCompare(b.name)).forEach((x) => walk(x.id, depth + 1)); };
    walk(ROOT, 0); walk(BOOKS, 0); const m = modal(`<div class="head"><h2>Move to…</h2><button class="btn ghost icon" data-close aria-label="Close">${ic("x")}</button></div><div class="picklist" style="max-height:340px">${rows.join("")}</div><div class="foot"><button class="btn" data-close>Cancel</button><button class="btn primary" id="mv-go">Move here</button></div>`);
    $("#mv-go", m).addEventListener("click", () => { const v = $("input[name=mv]:checked", m); if (!v) return toast("Choose a folder."); m.close(); done(v.value); });
  }
  function itemMenu(el, btn, n) {
    const items = [{ icon: "eye", label: n.kind === "folder" ? "Open folder" : "Open", run: () => openItem(el, n) }, { icon: "info", label: "Details", run: () => details(el, n) }, { icon: "shield", label: "Access settings", run: () => permEditor([n.id], () => drawFiles(el)) }];
    if (n.deleted) return menu(btn, [{ icon: "restore", label: "Restore", run: () => act(el, "b-restore", [n.id]) }, { icon: "trash", label: "Delete permanently", danger: true, run: () => act(el, "b-purge", [n.id]) }]);
    if (n.system !== "root") items.push({ icon: "edit", label: "Rename", run: () => rename(el, n) });
    if (n.kind === "file") items.push({ icon: "upload", label: "Replace with a new version", run: () => replaceDialog(el, n) });
    if (n.system !== "root") items.push({ icon: "move", label: "Move", run: () => act(el, "b-move", [n.id]) }, "-", n.status === "published" ? { icon: "eye", label: "Unpublish", run: () => act(el, "b-draft", [n.id]) } : { icon: "check", label: "Publish", run: () => act(el, "b-pub", [n.id]) }, { icon: "archive", label: "Archive", run: () => act(el, "b-arch", [n.id]) }, { icon: "trash", label: "Delete", danger: true, run: () => act(el, "b-del", [n.id]) });
    menu(btn, items);
  }
  function openItem(el, n) { if (n.kind === "folder") location.hash = `#/admin/files/${n.id}`; else location.hash = `#/file/${n.id}`; }
  function rename(el, n) { const m = modal(`<div class="head"><h2>Rename</h2></div><input type="text" id="rn" value="${esc(n.name)}" maxlength="140"><div class="foot"><button class="btn" data-close>Cancel</button><button class="btn primary" id="rn-go">Save</button></div>`); const go = async () => { const r = await api("POST", "/admin/rename", { id: n.id, name: $("#rn", m).value }); if (!r.ok) return toast(r.data.message); m.close(); await loadTree(); drawFiles(el); }; $("#rn-go", m).addEventListener("click", go); $("#rn", m).addEventListener("keydown", (e) => e.key === "Enter" && go()); }
  function replaceDialog(el, n) {
    const office = OFFICE.includes(n.ext);
    const m = modal(`<div class="head"><h2>Replace “${esc(n.name)}”</h2><button class="btn ghost icon" data-close aria-label="Close">${ic("x")}</button></div><p class="muted small">The new file becomes the current version straight away. Earlier versions are kept and can be restored from Details.</p>
      <label class="field"><span>New .${esc(n.ext)} file</span><input type="file" id="rp-f" accept=".${esc(n.ext)}"></label>${office ? `<label class="field"><span>PDF viewing copy (recommended)</span><input type="file" id="rp-p" accept=".pdf"><small>Export the file as PDF so the team can read it in the workspace.</small></label>` : ""}
      <div class="foot"><button class="btn" data-close>Cancel</button><button class="btn primary" id="rp-go">Upload new version</button></div>`);
    $("#rp-go", m).addEventListener("click", () => { const f = $("#rp-f", m).files[0]; if (!f) return toast("Choose a file."); if (f.name.split(".").pop().toLowerCase() !== n.ext) return toast(`Choose a .${n.ext} file.`); enqueue({ file: f, replaceId: n.id, preview: office ? $("#rp-p", m).files[0] || null : null }); m.close(); });
  }
  async function details(el, n) {
    const v = n.kind === "file" ? (await api("GET", `/admin/versions?id=${n.id}`)).data : null;
    const d = document.createElement("div"); d.className = "drawer"; d.innerHTML = `<div role="dialog" aria-modal="true" aria-label="Details"><div style="display:flex;justify-content:space-between;align-items:start;gap:12px"><div style="display:flex;gap:12px;align-items:center">${badge(n, "lg")}<div><h2>${esc(n.name)}</h2><p class="muted small">${statusChip(n)} ${levelChip(n)}</p></div></div><button class="btn ghost icon" data-x aria-label="Close">${ic("x")}</button></div>
      <label class="field"><span>Description</span><textarea id="dt-d" maxlength="1000" placeholder="What is this, and when should the team use it?">${esc(n.description)}</textarea></label>
      <label class="field"><span>Category</span><input type="text" id="dt-c" maxlength="60" value="${esc(n.category)}" placeholder="Brochure, Pricing, Case study…"></label>
      ${isTop(n) ? deptField("dt-dept", n.dept) : ""}
      ${n.book ? `<label class="field"><span>Author or series</span><input type="text" id="dt-a" maxlength="80" value="${esc(n.book.author)}"></label><div class="field"><span>Cover image</span><div style="display:flex;gap:10px;align-items:center"><input type="file" id="dt-cv" accept="image/png,image/jpeg,image/webp"><small>${n.book.cover ? "A cover is set." : "No cover yet."}</small></div></div>` : ""}
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" id="dt-save">Save</button><button class="btn" data-sec>${ic("shield")}Access settings</button></div>
      ${v ? `<div><h3 style="margin-bottom:8px">Versions</h3><div class="mini">${v.items.map((x) => `<div>${ic(x.version === v.current ? "check" : "clock")}<span><b>Version ${x.version}${x.version === v.current ? " · current" : ""}</b><small style="display:block">${stamp(x.at)}${x.by ? ` · ${esc(x.by)}` : ""} · ${size(x.size)}${x.preview ? " · viewing copy" : ""}</small></span>${x.version === v.current ? "<span></span>" : `<button class="btn sm" data-ver="${x.version}">Restore</button>`}</div>`).join("")}</div></div>` : ""}
      <div><a href="#/admin/activity/node/${n.id}">${ic("activity")} See who opened this</a></div></div>`;
    document.body.append(d); const box = d.firstChild, close = () => d.remove();
    d.addEventListener("click", async (e) => {
      if (e.target === d || e.target.closest("[data-x]")) return close();
      if (e.target.closest("a")) return close();
      if (e.target.closest("[data-sec]")) { close(); return permEditor([n.id], () => drawFiles(el)); }
      const vb = e.target.closest("[data-ver]"); if (vb) { const r = await api("POST", "/admin/version/restore", { id: n.id, version: +vb.dataset.ver }); if (!r.ok) return toast(r.data.message); toast(`Version ${vb.dataset.ver} is current again.`); close(); await loadTree(); drawFiles(el); return; }
      if (e.target.id === "dt-save") {
        const r = await api("POST", "/admin/meta", { id: n.id, description: $("#dt-d", box).value, category: $("#dt-c", box).value, ...(isTop(n) && $("#dt-dept", box).value !== (n.dept === "SALES" ? "" : n.dept || "") ? { dept: $("#dt-dept", box).value } : {}), ...(n.book ? { book: { author: $("#dt-a", box).value } } : {}) }); if (!r.ok) return toast(r.data.message);
        const cv = $("#dt-cv", box)?.files[0];
        if (cv) { const ext = cv.name.split(".").pop().toLowerCase(), s = await api("POST", "/admin/cover", { id: n.id, ext, size: cv.size }); if (!s.ok) return toast(s.data.message); try { await put(s.data.upload, cv, () => {}); } catch (x) { return toast(x.message); } const f = await api("POST", "/admin/cover", { id: n.id, ext, size: cv.size, finish: true, path: s.data.path }); if (!f.ok) return toast(f.data.message); }
        toast("Saved."); close(); await loadTree(); drawFiles(el);
      }
    });
  }
  function bindFiles(el) {
    const list = $("#af-list", el), get = (id) => TREE.get(id);
    el.onclick = async (e) => {
      const t = e.target.closest("[data-a]"); if (!t) return; const a = t.dataset.a;
      if (a === "sel") { t.checked ? F.sel.add(t.dataset.id) : F.sel.delete(t.dataset.id); t.closest(".arow").classList.toggle("sel", t.checked); return bulkBar(el); }
      if (a === "selall") { const all = $$(".arow[data-id]", el).map((r) => r.dataset.id); if (t.checked) all.forEach((x) => F.sel.add(x)); else F.sel.clear(); return drawFiles(el); }
      if (a === "filter") { F.filter = t.dataset.v; F.sel.clear(); return drawFiles(el); }
      if (a === "open") return openItem(el, get(t.dataset.id));
      if (a === "more") return itemMenu(el, t, get(t.dataset.id));
      if (a === "sec") return quickAccess(t, get(t.dataset.id), () => drawFiles(el));
      if (a === "b-clear") { F.sel.clear(); return drawFiles(el); }
      if (a.startsWith("b-")) return act(el, a, [...F.sel]);
      if (a === "newfolder") { const m = modal(`<div class="head"><h2>New folder in ${esc(TREE.get(F.folder)?.name || "Resources")}</h2></div><label class="field"><span>Name</span><input type="text" id="nf" maxlength="120"></label><label class="field"><span>Description (optional)</span><input type="text" id="nf-d" maxlength="500"></label>${F.folder === ROOT ? deptField("nf-dept", "") : ""}<div class="foot"><button class="btn" data-close>Cancel</button><button class="btn primary" id="nf-go">Create</button></div>`); const go = async () => { const r = await api("POST", "/admin/folder", { parentId: F.filter === "bin" ? F.folder : F.folder, name: $("#nf", m).value, description: $("#nf-d", m).value, ...($("#nf-dept", m)?.value ? { dept: $("#nf-dept", m).value } : {}) }); if (!r.ok) return toast(r.data.message); m.close(); await loadTree(); drawFiles(el); toast("Created. It uses its parent's security settings until you change them."); }; $("#nf-go", m).addEventListener("click", go); $("#nf", m).addEventListener("keydown", (x) => x.key === "Enter" && go()); return; }
      if (a === "upfiles" || a === "upfolder") { const i = document.createElement("input"); i.type = "file"; i.multiple = true; if (a === "upfolder") i.webkitdirectory = true;  i.onchange = () => askPublish([...i.files].map((f) => ({ file: f, path: f.webkitRelativePath || f.name })), F.filter === "bin" ? F.folder : F.folder); i.click(); return; }
    };
    /* drag rows onto folders or the path to move them; drop files from the computer to upload */
    list.addEventListener("dragstart", (e) => { const r = e.target.closest(".arow[data-id]"); if (!r) return; if (!F.sel.has(r.dataset.id)) { F.sel.clear(); F.sel.add(r.dataset.id); } e.dataTransfer.setData("text/x-sw", JSON.stringify([...F.sel])); e.dataTransfer.effectAllowed = "move"; });
    const over = (e) => { const t = e.target.closest("[data-drop]"); $$(".over, .drop", el).forEach((x) => x !== t && x.classList.remove("over", "drop")); if (t) { e.preventDefault(); t.classList.add(t.tagName === "A" ? "drop" : "over"); } };
    el.ondragover = (e) => { if ([...e.dataTransfer.types].includes("Files")) { e.preventDefault(); showDrop(true); } over(e); };
    el.ondragleave = (e) => { if (!e.relatedTarget || !el.contains(e.relatedTarget)) showDrop(false); };
    el.ondrop = async (e) => {
      e.preventDefault(); showDrop(false); const t = e.target.closest("[data-drop]"); $$(".over, .drop", el).forEach((x) => x.classList.remove("over", "drop"));
      const moving = e.dataTransfer.getData("text/x-sw"); if (moving) { const ids = JSON.parse(moving); if (t && !ids.includes(t.dataset.drop)) await moveTo(ids, t.dataset.drop, () => { F.sel.clear(); drawFiles(el); }); return; }
      if (e.dataTransfer.files.length) askPublish(await readDrop(e.dataTransfer), t ? t.dataset.drop : F.filter === "bin" ? F.folder : F.folder);
    };
  }
  let dropEl = null; function showDrop(on) { if (on && !dropEl) { dropEl = document.createElement("div"); dropEl.className = "dropzone"; dropEl.innerHTML = `<div>${ic("upload")} Drop to upload</div>`; document.body.append(dropEl); } if (!on && dropEl) { dropEl.remove(); dropEl = null; } }
  function folderOptions(sel) {
    const out = []; const walk = (id, depth) => { const n = TREE.get(id); if (!n || n.deleted || n.kind !== "folder") return; out.push(`<option value="${id}" ${id === sel ? "selected" : ""}>${"   ".repeat(depth)}${esc(n.system === "root" ? "Resources (top level)" : n.name)}</option>`); kids(id).filter((x) => x.kind === "folder" && !x.deleted).sort((x, y) => x.name.localeCompare(y.name)).forEach((x) => walk(x.id, depth + 1)); };
    walk(ROOT, 0); walk(BOOKS, 1); return out.join("");
  }
  async function askPublish(entries, parentId) {
    if (!entries.length) return; if (!USERS) await loadUsers();
    const n = entries.length, folders = new Set(entries.map((x) => x.path.split("/").slice(0, -1).join("/")).filter(Boolean)).size, team = (USERS || []).filter((u) => u.role === "sales" && u.status !== "disabled");
    const sel = (v = "") => `<option value="" ${v === "" ? "selected" : ""}>Folder's settings</option>${Object.entries(ACCESS).map(([k, l]) => `<option value="${k}" ${v === k ? "selected" : ""}>${l}</option>`).join("")}`;
    const m = modal(`<div class="head"><h2>Upload ${n} file${n === 1 ? "" : "s"}</h2><button class="btn ghost icon" data-close aria-label="Close">${ic("x")}</button></div>
      <label class="field"><span>Put ${n === 1 ? "it" : "them"} in</span><select id="ap-to">${folderOptions(parentId)}<option value="__new">+ New folder…</option></select></label>
      <div class="field" id="ap-newbox" hidden><span>New folder name</span><input type="text" id="ap-new" maxlength="120" placeholder="For example: Price lists 2027"><small style="margin-top:6px">Create it inside</small><select id="ap-in">${folderOptions(parentId)}</select></div>
      ${folders ? `<p class="muted small">The ${folders} folder${folders === 1 ? "" : "s"} you chose will be kept inside it.</p>` : ""}
      <div class="field"><span style="display:flex;justify-content:space-between;align-items:center;gap:10px">Who can open what <select id="ap-all" style="width:180px;min-height:34px;height:34px;padding:0 8px;font-size:13px" aria-label="Set all files to">${sel()}</select></span>
        <div class="uplist">${entries.slice(0, 200).map((x, i) => `<div><span>${esc(x.path)}</span><small>${size(x.file.size)}</small><select data-i="${i}">${sel()}</select></div>`).join("")}${n > 200 ? `<p class="muted small">…and ${n - 200} more, which follow the setting at the top.</p>` : ""}</div>
        <small>Standard: view and download. View only: no download, print or copying. Confidential: view only, watermarked, only the people you choose.</small></div>
      <div class="field" id="ap-who" hidden><span>Who can open the confidential files</span><div class="picklist" style="max-height:160px">${team.map((u) => `<label><input type="checkbox" value="${u.id}"><span>${esc(u.name)}</span><small>${esc(u.email)}</small></label>`).join("") || `<p class="muted small" style="padding:8px">No sales team members yet. Only administrators will be able to open them.</p>`}</div></div>
      <div class="prow" style="border:0"><div><b>Publish straight away</b><small>Off: saved as drafts that only administrators see</small></div><label class="switch"><input type="checkbox" id="ap-pub" checked><i></i></label></div>
      <div class="foot"><button class="btn" data-close>Cancel</button><button class="btn primary" id="ap-go">${ic("upload")}Upload</button></div>`, { wide: true });
    const sync = () => { $("#ap-newbox", m).hidden = $("#ap-to", m).value !== "__new"; $("#ap-who", m).hidden = !$$(".uplist select", m).some((x) => x.value === "confidential") && $("#ap-all", m).value !== "confidential"; };
    m.addEventListener("change", (e) => { if (e.target.id === "ap-all") $$(".uplist select", m).forEach((x) => (x.value = e.target.value)); sync(); });
    $("#ap-go", m).addEventListener("click", async () => {
      let dest = $("#ap-to", m).value;
      if (dest === "__new") { const name = $("#ap-new", m).value.trim(); if (!name) return toast("Name the new folder."); const r = await api("POST", "/admin/folder", { parentId: $("#ap-in", m).value, name, publish: $("#ap-pub", m).checked }); if (!r.ok) return toast(r.data.message); dest = r.data.id; await loadTree(); }
      const all = $("#ap-all", m).value; entries.forEach((x, i) => { const s2 = $(`.uplist select[data-i="${i}"]`, m); x.access = (s2 ? s2.value : all) || null; });
      const users = $$("#ap-who input:checked", m).map((x) => x.value), pub = $("#ap-pub", m).checked; m.close();
      if (dest !== F.folder && $("#af-list")) { location.hash = `#/admin/files/${dest}`; }
      uploadMany(entries, dest, pub, { users });
    });
  }

  /* ================= dashboard ================= */
  async function activity(el, arg) {
    el.innerHTML = skel(5); const r = await api("GET", "/admin/dashboard"); if (!r.ok) return (el.innerHTML = fail(r.data.message)); const d = r.data, t = d.totals;
    el.innerHTML = `${head("Activity", "Everything that happens in the workspace: sign-ins, files opened, downloads, prints, shares, refusals and admin changes.")}
      <div class="kpis">${[["Sales team", t.team, `${t.active} active · ${t.inactive} inactive`], ["Files", t.files, `${t.folders} folders`], ["Storage used", size(t.storage) || "0 KB", "of the private library"], ["Views today", t.viewsToday, `${t.loginsToday} sign-ins`], ["Failed or refused", t.failedToday, "last 24 hours"]].map(([l, v, s]) => `<div class="kpi"><small>${l}</small><b>${v}</b><em>${s}</em></div>`).join("")}</div>
      ${d.resets.length || d.pending.length ? `<div class="sec" style="display:grid;gap:8px">${d.resets.map((u) => `<div class="notice warn">${ic("key")}<span><b>${esc(u.name)}</b> (${esc(u.email)}) asked for a password reset ${when(u.at)}. <a href="#/admin/team">Send them a reset link</a></span></div>`).join("")}${d.pending.map((u) => `<div class="notice">${ic("user")}<span><b>${esc(u.name)}</b> set their password and is waiting for approval. <a href="#/admin/team">Review</a></span></div>`).join("")}</div>` : ""}
      <div class="two sec"><div class="panel"><div class="sec-h"><h2>Security alerts</h2></div>${d.alerts.length ? `<div class="alerts">${d.alerts.map((a) => `<div class="alert ${a.level}">${ic("alert")}<span><b>${esc(a.who)}</b> · ${esc(a.what)}${a.userId ? ` · <a href="#/admin/activity/user/${a.userId}">See activity</a>` : ""}</span></div>`).join("")}</div>` : `<p class="muted">No unusual activity in the last 24 hours.</p>`}</div>
        <div class="panel"><div class="sec-h"><h2>Most viewed (30 days)</h2></div>${d.popular.length ? `<div class="mini">${d.popular.map((x) => `<a href="#/file/${x.id}" style="color:inherit">${badge(x)}<b>${esc(x.name)}</b><small>${x.views} views</small></a>`).join("")}</div>` : `<p class="muted">No views yet.</p>`}</div></div>
      <div class="sec" id="act-log"></div>`;
    await logs($("#act-log", el), arg);
  }
  const EV = { "auth.login": ["logout", "signed in"], "auth.logout": ["logout", "signed out"], "auth.fail": ["alert", "failed sign-in"], view: ["eye", "opened"], "view.part": ["eye", "read pages of"], download: ["download", "downloaded"], print: ["print", "printed"], share: ["share", "shared"], denied: ["lock", "was refused"], capture: ["alert", "tried to capture"], "admin.perm": ["shield", "changed security of"], "admin.upload": ["upload", "uploaded"], "file.version": ["upload", "uploaded a new version of"], "admin.status": ["check", "changed status of"], "admin.delete": ["trash", "deleted"], "admin.purge": ["trash", "permanently deleted"], "admin.move": ["move", "moved"], "admin.rename": ["edit", "renamed"], "admin.folder.create": ["folder", "created folder"], "admin.user.create": ["user", "created an account"], "admin.user.deactivate": ["user", "deactivated an account"], "admin.user.activate": ["user", "activated an account"], "admin.user.reset": ["key", "reset a password"], "admin.user.invite": ["key", "sent an invitation"], "admin.user.revoke": ["logout", "signed someone out"], "admin.settings": ["settings", "changed settings"], "admin.announcement": ["mega", "published"], "auth.reset.request": ["key", "asked for a password reset"], "auth.password": ["key", "changed their password"], "upload.rejected": ["alert", "had an upload refused"] };
  const evRow = (e) => { const [i, verb] = EV[e.type] || ["activity", e.type]; return `<div>${ic(i)}<span><b>${esc(e.user || "—")}</b> ${verb} ${e.node ? `<b>${esc(e.node)}</b>` : e.detail?.email && e.type.startsWith("admin.user") ? esc(e.detail.email) : ""}${e.detail?.kind ? ` (${esc(e.detail.kind)})` : ""}</span><small>${when(e.at)}</small></div>`; };

  /* ================= sales team ================= */
  const teamTabs = (on) => `<div class="seg" role="group" aria-label="Show" style="margin-bottom:16px"><a class="segbtn" href="#/admin/team" aria-pressed="${on === "people"}">People</a><a class="segbtn" href="#/admin/team/announcements" aria-pressed="${on === "ann"}">Announcements</a></div>`;
  async function team(el) {
    el.innerHTML = skel(4); const users = await loadUsers(); if (!USERS) return (el.innerHTML = fail());
    const st = { active: ["ok", "Active"], invited: ["blue", "Invited"], pending: ["warn", "Awaiting approval"], disabled: ["bad", "Deactivated"] };
    el.innerHTML = `${head("Team", "Only people with an @skilido.com email can have an account. There is no public sign-up.", `<button class="btn primary" data-t="add">${ic("plus")}Add employee</button>`)}${teamTabs("people")}
      <div class="panel flush tscroll"><table class="table"><thead><tr><th>Employee</th><th>Role</th><th>Status</th><th>Last sign-in</th><th>Sessions</th><th></th></tr></thead><tbody>${users.map((u) => `<tr><td><b>${esc(u.name)}</b><small>${esc(u.email)}</small>${u.resetRequested ? `<span class="chip warn" style="margin-top:4px">${ic("key")}Reset requested</span>` : ""}${u.mustChange ? `<span class="chip" style="margin-top:4px">Temporary password</span>` : ""}</td><td>${u.role === "admin" ? "Administrator" : "Sales"}</td><td><span class="chip ${st[u.status][0]}">${st[u.status][1]}</span></td><td>${u.lastLogin ? when(u.lastLogin) : "—"}</td><td>${u.sessions || "—"}</td><td style="text-align:right">${u.status === "pending" ? `<button class="btn sm primary" data-t="approve" data-id="${u.id}">Approve</button> ` : ""}<button class="btn ghost sm icon" data-t="more" data-id="${u.id}" aria-label="Actions for ${esc(u.name)}">${ic("more")}</button></td></tr>`).join("")}</tbody></table></div>
      <p class="muted small" style="margin-top:12px">${ic("info")} ${MAIL ? "Invitations and password resets are emailed automatically." : "No email service is connected yet, so invitation and reset links are shown here for you to send."} Each link works once; invitations expire after 7 days and reset links after 24 hours.</p>`;
    el.onclick = async (e) => {
      const t = e.target.closest("[data-t]"); if (!t) return; const u = users.find((x) => x.id === t.dataset.id), me = SW.me();
      if (t.dataset.t === "add") return addUser(el);
      if (t.dataset.t === "approve") { const r = await api("POST", "/admin/user/approve", { id: u.id }); if (!r.ok) return toast(r.data.message); toast(`${u.name} can now sign in.`); return team(el); }
      if (t.dataset.t !== "more") return;
      const upd = async (patch, msg) => { const r = await api("POST", "/admin/user/update", { id: u.id, ...patch }); if (!r.ok) return toast(r.data.message); toast(msg); team(el); };
      menu(t, [
        { icon: "link", label: u.status === "invited" || !u.lastLogin && u.status !== "active" ? "New invitation link" : "Password reset link", run: () => linkFor(el, u) },
        { icon: "key", label: "Set a temporary password", run: () => tempPass(el, u) },
        { icon: "activity", label: "View activity", run: () => (location.hash = `#/admin/activity/user/${u.id}`) },
        "-",
        ...(u.id === me.id ? [] : [u.role === "admin" ? { icon: "user", label: "Make sales team member", run: () => upd({ role: "sales" }, "Role changed.") } : { icon: "shield", label: "Make administrator", run: async () => (await confirmBox("Make administrator?", `${esc(u.name)} will be able to see and change everything, including confidential files and other accounts.`, "Make administrator")) && upd({ role: "admin" }, "Role changed.") },
          { icon: "logout", label: "Sign out everywhere", run: async () => { const r = await api("POST", "/admin/user/revoke", { id: u.id }); toast(r.ok ? "Signed out on every device." : r.data.message); team(el); } },
          u.status === "disabled" ? { icon: "check", label: "Reactivate", run: () => upd({ status: "active" }, "Reactivated.") } : { icon: "x", label: "Deactivate now", danger: true, run: async () => (await confirmBox(`Deactivate ${esc(u.name)}?`, "Their access ends immediately on every device, including documents they have open. You can reactivate them later.", "Deactivate", true)) && upd({ status: "disabled" }, "Deactivated. Access has ended.") }]),
      ]);
    };
  }
  /* after an invitation or reset: say whether the email went out, and always offer the link as a fallback */
  function showLink(title, who, link, email = "") {
    const url = esc(new URL(link.url, location.href).href), sent = !!link.emailed;
    modal(`<div class="head"><h2>${title}</h2><button class="btn ghost icon" data-close aria-label="Close">${ic("x")}</button></div>
      ${sent ? `<div class="notice ok-n">${ic("mail")}<span><b>Email sent to ${esc(email || who)}.</b> They'll get a link to ${link.kind === "reset" ? "choose a new password" : "set their password"}. It works once and expires ${stamp(link.expires)}.</span></div>` : `${link.mailError ? `<div class="notice warn">${ic("alert")}<span>${esc(link.mailError)}</span></div>` : ""}<p class="muted">Send this link to <b>${esc(who)}</b> privately (for example on WhatsApp or work email). It works once and expires ${stamp(link.expires)}.</p>`}
      <details class="lk-more" ${sent ? "" : "open"}><summary>${sent ? "Copy the link instead" : "Link"}</summary><div class="linkbox"><input type="text" readonly value="${url}" id="lk"><button class="btn primary" id="lk-c">${ic("copy")}Copy</button></div></details><div class="foot"><button class="btn primary" data-close>Done</button></div>`);
    $("#lk-c").addEventListener("click", async () => { try { await navigator.clipboard.writeText($("#lk").value); toast("Link copied."); } catch { $("#lk").select(); } });
  }
  async function linkFor(el, u) { const r = await api("POST", "/admin/user/link", { id: u.id }); if (!r.ok) return toast(r.data.message); showLink(r.data.emailed ? (r.data.kind === "invite" ? "Invitation sent" : "Reset link sent") : r.data.kind === "invite" ? "Invitation link" : "Password reset link", u.name, r.data, u.email); team(el); }
  function tempPass(el, u) { const m = modal(`<div class="head"><h2>Temporary password for ${esc(u.name)}</h2></div><p class="muted small">They'll be asked to choose their own password the first time they sign in. Their current sessions end now.</p><label class="field"><span>Temporary password</span><input type="text" id="tp" minlength="10" autocomplete="off"><small>At least 10 characters, with letters and a number.</small></label><div class="foot"><button class="btn" data-close>Cancel</button><button class="btn primary" id="tp-go">Set password</button></div>`); $("#tp-go", m).addEventListener("click", async () => { const r = await api("POST", "/admin/user/link", { id: u.id, tempPassword: $("#tp", m).value }); if (!r.ok) return toast(r.data.message); m.close(); toast("Temporary password set. Share it with them privately."); team(el); }); }
  function addUser(el) {
    const m = modal(`<div class="head"><h2>Add employee</h2><button class="btn ghost icon" data-close aria-label="Close">${ic("x")}</button></div><label class="field"><span>Full name</span><input type="text" id="au-n" maxlength="80"></label><label class="field"><span>Work email</span><input type="email" id="au-e" placeholder="name@skilido.com"></label>
      <div class="field"><span>Role</span><div class="seg"><button type="button" data-r="sales" aria-pressed="true">Sales team</button><button type="button" data-r="admin" aria-pressed="false">Administrator</button></div></div>
      <div class="field"><span>How will they get in?</span><div class="seg"><button type="button" data-h="link" aria-pressed="true">Invitation link</button><button type="button" data-h="temp" aria-pressed="false">Temporary password</button></div><input type="text" id="au-t" placeholder="Temporary password" hidden autocomplete="off"><small id="au-hint">We'll email them a one-time link to set their own password.</small></div>
      <div class="foot"><button class="btn" data-close>Cancel</button><button class="btn primary" id="au-go">Create and send invite</button></div>`);
    let role = "sales", how = "link";
    m.addEventListener("click", (e) => { const r = e.target.closest("[data-r]"), h = e.target.closest("[data-h]"); if (r) { role = r.dataset.r; $$("[data-r]", m).forEach((b) => b.setAttribute("aria-pressed", b === r)); } if (h) { how = h.dataset.h; $$("[data-h]", m).forEach((b) => b.setAttribute("aria-pressed", b === h)); $("#au-t", m).hidden = how !== "temp"; $("#au-hint", m).textContent = how === "temp" ? "They must change it the first time they sign in." : "We'll email them a one-time link to set their own password."; } });
    $("#au-go", m).addEventListener("click", async (ev) => { const b = ev.currentTarget; if (b.disabled) return; const email = $("#au-e", m).value.trim().toLowerCase(); if (!/@skilido\.com$/.test(email)) return toast("Use an @skilido.com email address."); b.disabled = true; b.textContent = how === "temp" ? "Creating…" : "Sending invite…"; const r = await api("POST", "/admin/user", { name: $("#au-n", m).value, email, role, tempPassword: how === "temp" ? $("#au-t", m).value : "" }); b.disabled = false; b.textContent = "Create and send invite"; if (!r.ok) return toast(r.data.message); m.close(); if (r.data.invite) showLink(r.data.emailed ? "Invitation sent" : "Account created", $("#au-n", m).value || email, { ...r.data.invite, emailed: r.data.emailed, mailError: r.data.mailError }, email); else toast("Account created with a temporary password."); team(el); });
  }

  /* ================= announcements ================= */
  async function announcements(el) {
    el.innerHTML = skel(3); const r = await api("GET", "/admin/announcements"); if (!r.ok) return (el.innerHTML = fail(r.data.message));
    el.innerHTML = `${head("Team", "News for the sales team. Published announcements show at the top of their Resources page.", `<button class="btn primary" data-n="new">${ic("plus")}New announcement</button>`)}${teamTabs("ann")}
      <div class="ann">${r.data.items.map((a) => `<article class="ann-item${a.pinned ? " pinned" : ""}">${ic("mega")}<div><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b>${esc(a.title)}</b><span class="chip ${a.status === "published" ? "ok" : ""}">${a.status === "published" ? "Published" : "Draft"}</span>${a.pinned ? `<span class="chip">Pinned</span>` : ""}</div><p>${esc(a.body)}</p><small>${when(a.at)}${a.node ? ` · links to ${esc(a.node.name)}` : ""}</small><div style="display:flex;gap:8px;margin-top:10px"><button class="btn sm" data-n="edit" data-id="${a.id}">${ic("edit")}Edit</button><button class="btn sm danger" data-n="del" data-id="${a.id}">${ic("trash")}Delete</button></div></div></article>`).join("") || `<div class="panel">${empty("mega", "No announcements yet", "Tell the team about new brochures, price changes or campaigns.")}</div>`}</div>`;
    el.onclick = async (e) => { const t = e.target.closest("[data-n]"); if (!t) return; const a = r.data.items.find((x) => x.id === t.dataset.id);
      if (t.dataset.n === "del") { if (await confirmBox("Delete this announcement?", "It disappears for everyone.", "Delete", true)) { await api("POST", "/admin/announcement/delete", { id: a.id }); announcements(el); } return; }
      annEditor(a, () => announcements(el)); };
  }
  function annEditor(a, done) {
    let link = a?.node || null;
    const m = modal(`<div class="head"><h2>${a ? "Edit" : "New"} announcement</h2><button class="btn ghost icon" data-close aria-label="Close">${ic("x")}</button></div><label class="field"><span>Title</span><input type="text" id="an-t" maxlength="140" value="${esc(a?.title || "")}"></label><label class="field"><span>Message</span><textarea id="an-b" maxlength="3000">${esc(a?.body || "")}</textarea></label>
      <div class="field"><span>Link to a resource (optional)</span><input type="search" id="an-q" placeholder="Search files"><div id="an-r" class="picklist" hidden></div><small id="an-l">${link ? `Linked: ${esc(link.name)}` : "No link"}</small></div>
      <div class="prow" style="border:0"><div><b>Pin to the top</b></div><label class="switch"><input type="checkbox" id="an-p" ${a?.pinned ? "checked" : ""}><i></i></label></div>
      <div class="foot"><button class="btn" id="an-d">Save draft</button><button class="btn primary" id="an-go">Publish</button></div>`, { wide: true });
    let qt; $("#an-q", m).addEventListener("input", (e) => { clearTimeout(qt); qt = setTimeout(async () => { const q = e.target.value.trim(), box = $("#an-r", m); if (q.length < 2) return (box.hidden = true); const r = await api("GET", `/search?q=${encodeURIComponent(q)}`); box.hidden = false; box.innerHTML = (r.data.items || []).filter((x) => x.kind === "file").slice(0, 8).map((x) => `<label data-pick="${x.id}" data-name="${esc(x.name)}">${ic("file")}<span>${esc(x.name)}</span></label>`).join("") || `<p class="muted small" style="padding:8px">Nothing found.</p>`; }, 250); });
    $("#an-r", m).addEventListener("click", (e) => { const p = e.target.closest("[data-pick]"); if (!p) return; link = { id: p.dataset.pick, name: p.dataset.name }; $("#an-l", m).textContent = `Linked: ${link.name}`; $("#an-r", m).hidden = true; });
    const save = async (publish) => { const r = await api("POST", "/admin/announcement", { id: a?.id, title: $("#an-t", m).value, body: $("#an-b", m).value, nodeId: link?.id || null, pinned: $("#an-p", m).checked, publish }); if (!r.ok) return toast(r.data.message); m.close(); toast(publish ? "Published to the team." : "Saved as a draft."); done(); };
    $("#an-go", m).addEventListener("click", () => save(true)); $("#an-d", m).addEventListener("click", () => save(false));
  }

  /* ================= security & permissions ================= */
  async function security(el) {
    el.innerHTML = skel(2); const r = await loadTree(); if (!r.ok) return (el.innerHTML = fail(r.data.message)); if (!USERS) await loadUsers();
    const own = [...TREE.values()].filter((n) => n.perm && !n.deleted).sort((a, b) => chain(a.id).map((x) => x.name).join("/").localeCompare(chain(b.id).map((x) => x.name).join("/")));
    el.innerHTML = `<div class="sec-h"><div><h2>Access rules</h2><p class="muted small">Folders and files with their own settings. Everything else follows the folder above it.</p></div></div>
      <div class="kpis"><div class="kpi"><small>Standard</small><b>${own.filter((n) => n.level === "standard").length}</b><em>view and download as allowed</em></div><div class="kpi"><small>View only</small><b>${own.filter((n) => n.level === "restricted").length}</b><em>view only</em></div><div class="kpi"><small>Confidential</small><b>${own.filter((n) => n.level === "confidential").length}</b><em>chosen people, watermarked</em></div><div class="kpi"><small>With an end date</small><b>${own.filter((n) => n.perm.expires).length}</b><em>access expires</em></div></div>
      <div class="panel flush tscroll sec"><table class="table"><thead><tr><th>Folder or file</th><th>Level</th><th>Who</th><th>Ends</th><th>Overrides inside</th><th></th></tr></thead><tbody>${own.map((n) => `<tr><td><div style="display:flex;gap:10px;align-items:center">${badge(n)}<div><b>${esc(n.name)}</b><small>${esc(chain(n.id).slice(0, -1).map((x) => x.name).join(" / ") || "Top level")}</small></div></div></td><td>${levelChip(n)}</td><td>${n.perm.audience === "selected" ? `${n.perm.users.length} selected` : "All employees"}</td><td>${n.perm.expires ? stamp(n.perm.expires) : "—"}</td><td>${n.kind === "folder" ? (n.perm.allowOverride === false ? `<span class="chip warn">${ic("lock")}Locked</span>` : "Allowed") : "—"}</td><td><button class="btn sm" data-sec="${n.id}">${ic("shield")}Edit</button></td></tr>`).join("")}</tbody></table></div>
      <div class="two sec"><div class="panel"><h2 style="margin-bottom:10px">How the rules work</h2><ul class="small" style="margin:0;padding-left:18px;display:grid;gap:6px;color:var(--ink-2)">
        <li>A file follows its folder unless it has its own settings. A folder with overrides turned off applies to everything inside it.</li><li>Hiding, “selected employees” and end dates are combined: if a folder is hidden from someone, everything inside it is too.</li>
        <li>Confidential always means view-only with a personal watermark, and every page opened is recorded.</li><li>Every rule is checked on the server for each request, so changes apply at once, including to documents already open.</li></ul></div>
      <div class="panel"><h2 style="margin-bottom:10px">What protection can and can't do</h2><ul class="small" style="margin:0;padding-left:18px;display:grid;gap:6px;color:var(--ink-2)">
        <li>Files are in private storage. Nobody gets a permanent or public link; viewers get the pages through the workspace after a permission check.</li><li>Watermarked PDFs are stamped with the person's name, email and time on the server, so any copy can be traced back.</li>
        <li>Download, print, copy and share are refused by the server when turned off, and the viewer blocks the usual shortcuts and right-click.</li>
        <li>No website can fully stop screenshots, screen recordings or a phone camera. The watermark, the activity log and the alerts are what discourage and trace leaks. Videos play from a short-lived link that could be copied while it lasts.</li></ul></div></div>`;
    el.onclick = (e) => { const b = e.target.closest("[data-sec]"); if (b) permEditor([b.dataset.sec], () => security(el)); };
  }

  /* ================= activity logs ================= */
  const L = { type: "", user: "", node: "", from: "", to: "", offset: 0 };
  async function logs(el, arg) {
    const [k, id] = (arg || "").split("/"); if (k === "user") { Object.assign(L, { user: id, node: "", offset: 0 }); } else if (k === "node") { Object.assign(L, { node: id, user: "", offset: 0 }); }
    if (!USERS) await loadUsers(); if (!TREE) await loadTree(); el.innerHTML = skel(4); const qs = () => new URLSearchParams(Object.entries({ type: L.type, user: L.user, node: L.node, from: L.from ? new Date(L.from).toISOString() : "", to: L.to ? new Date(L.to + "T23:59:59").toISOString() : "", offset: L.offset, limit: 50 }).filter(([, v]) => v !== "" && v != null)).toString();
    const r = await api("GET", `/admin/events?${qs()}`); if (!r.ok) return (el.innerHTML = fail(r.data.message)); const d = r.data;
    el.innerHTML = `<div class="sec-h"><h2>All activity</h2><button class="btn sm" data-l="csv">${ic("download")}Export CSV</button></div>
      <div class="panel" style="display:flex;gap:10px;flex-wrap:wrap;align-items:end;margin-bottom:14px">
        <label class="field" style="min-width:170px"><span>Show</span><select id="lg-t">${[["", "Everything"], ["access", "Document access"], ["download", "Downloads"], ["auth", "Sign-ins"], ["denied", "Failed and refused"], ["admin", "Admin changes"], ["admin.perm", "Permission changes"]].map(([v, l]) => `<option value="${v}" ${L.type === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <label class="field" style="min-width:200px"><span>Employee</span><select id="lg-u"><option value="">Everyone</option>${USERS.map((u) => `<option value="${u.id}" ${L.user === u.id ? "selected" : ""}>${esc(u.name)}</option>`).join("")}</select></label>
        <label class="field"><span>From</span><input type="date" id="lg-f" value="${L.from}"></label><label class="field"><span>To</span><input type="date" id="lg-to" value="${L.to}"></label>
        ${L.node ? `<span class="chip blue" style="height:32px">${ic("file")}${esc(TREE?.get(L.node)?.name || "One file")} <button data-l="clearnode" aria-label="Clear file filter">${ic("x")}</button></span>` : ""}</div>
      <div class="panel flush tscroll"><table class="table"><thead><tr><th>When</th><th>Who</th><th>What</th><th>Item</th><th>Network</th></tr></thead><tbody>${d.items.map((e) => { const [i, verb] = EV[e.type] || ["activity", e.type]; return `<tr><td style="white-space:nowrap">${stamp(e.at)}</td><td>${esc(e.user || "—")}</td><td><span style="display:inline-flex;gap:6px;align-items:center">${ic(i)}${esc(verb)}</span>${e.detail?.reason ? `<small>${esc(e.detail.reason)}</small>` : ""}${e.detail?.kind ? `<small>${esc(e.detail.kind)}</small>` : ""}${e.detail?.what ? `<small>${esc(e.detail.what)}</small>` : ""}${e.detail?.preset ? `<small>now ${esc(e.detail.preset)}</small>` : ""}</td><td>${esc(e.node || e.detail?.email || "")}</td><td><small>${esc(e.ip || "")}</small></td></tr>`; }).join("") || `<tr><td colspan="5">${empty("activity", "Nothing matches", "Try a wider date range or another filter.")}</td></tr>`}</tbody></table></div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px"><span class="muted small">${d.total ? `${d.offset + 1}–${Math.min(d.offset + 50, d.total)} of ${d.total}` : ""}</span><div style="display:flex;gap:8px"><button class="btn sm" data-l="prev" ${d.offset ? "" : "disabled"}>Newer</button><button class="btn sm" data-l="next" ${d.offset + 50 < d.total ? "" : "disabled"}>Older</button></div></div>`;
    el.onchange = (e) => { const map = { "lg-t": "type", "lg-u": "user", "lg-f": "from", "lg-to": "to" }; if (map[e.target.id]) { L[map[e.target.id]] = e.target.value; L.offset = 0; logs(el); } };
    el.onclick = async (e) => { const b = e.target.closest("[data-l]"); if (!b) return; const a = b.dataset.l;
      if (a === "prev") { L.offset = Math.max(0, L.offset - 50); return logs(el); } if (a === "next") { L.offset += 50; return logs(el); } if (a === "clearnode") { L.node = ""; return logs(el); }
      if (a === "csv") { const x = await api("GET", `/admin/events?${qs().replace(/offset=\d+/, "offset=0").replace(/limit=\d+/, "limit=500")}`); const rows = [["time", "who", "event", "item", "network", "detail"], ...x.data.items.map((e) => [e.at, e.user, e.type, e.node, e.ip, JSON.stringify(e.detail)])]; const csv = rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n"), url = URL.createObjectURL(new Blob([csv], { type: "text/csv" })), a2 = document.createElement("a"); a2.href = url; a2.download = `skilido-sales-activity-${new Date().toISOString().slice(0, 10)}.csv`; a2.click(); setTimeout(() => URL.revokeObjectURL(url), 10000); toast(`Exported ${x.data.items.length} rows.`); } };
  }

  /* ================= settings ================= */
  async function settings(el) {
    el.innerHTML = skel(3); const r = await api("GET", "/admin/settings"); if (!r.ok) return (el.innerHTML = fail(r.data.message)); const s = r.data, w = s.watermark, L2 = [["confidential", "SKILIDO CONFIDENTIAL"], ["internal", "FOR INTERNAL USE ONLY"], ["name", "Employee name"], ["email", "Employee email address"], ["datetime", "Date and time of access"]];
    el.innerHTML = `${head("Settings", "Watermark, sign-in rules and an overview of who can open what.")}
      <div class="two"><div class="panel" style="display:grid;gap:14px;align-content:start"><h2>Watermark</h2><p class="muted small">Used wherever a folder or file has the watermark turned on, and always for confidential content. Stamped into each page on the server.</p>
        <div class="field"><span>What it says</span>${L2.map(([k, l]) => `<label style="display:flex;gap:10px;align-items:center"><input type="checkbox" data-wl="${k}" ${w.lines.includes(k) ? "checked" : ""}>${l}</label>`).join("")}<label style="display:flex;gap:10px;align-items:center"><input type="checkbox" id="w-logo" ${w.logo ? "checked" : ""}>Skilido logo</label><label style="display:flex;gap:10px;align-items:center"><input type="checkbox" id="w-foot" ${w.footer !== false ? "checked" : ""}>Name, email and time along the bottom of every page</label></div>
        <label class="field"><span>Strength: <b id="w-ov">${Math.round(w.opacity * 100)}%</b></span><input type="range" id="w-op" min="5" max="40" value="${Math.round(w.opacity * 100)}"></label>
        <div class="field"><span>Size</span><div class="seg">${["small", "medium", "large"].map((k) => `<button type="button" data-ws="${k}" aria-pressed="${w.size === k}">${k[0].toUpperCase() + k.slice(1)}</button>`).join("")}</div></div>
        <div class="field"><span>Layout</span><div class="seg">${[["tiled", "Repeated"], ["diagonal", "Diagonal"], ["center", "Centre"]].map(([k, l]) => `<button type="button" data-wy="${k}" aria-pressed="${w.layout === k}">${l}</button>`).join("")}</div></div>
        <h2 style="margin-top:8px">Sign-in sessions</h2><div style="display:grid;grid-template-columns:1fr 1fr;gap:12px"><label class="field"><span>Signed out after (hours)</span><input type="number" id="s-h" min="1" max="24" value="${s.session.hours}"></label><label class="field"><span>Idle time-out (minutes)</span><input type="number" id="s-i" min="5" max="240" value="${s.session.idleMinutes}"></label></div>
        <div class="prow" style="border:0"><div><b>Approve new accounts</b><small>After someone sets their password from an invitation, an administrator approves them first</small></div><label class="switch"><input type="checkbox" id="s-ap" ${s.accounts.requireApproval ? "checked" : ""}><i></i></label></div>
        <div><button class="btn primary" id="st-save">Save settings</button></div></div>
        <div class="panel" style="display:grid;gap:10px;align-content:start"><div class="sec-h" style="margin:0"><h2>Preview</h2><button class="btn sm" id="w-prev">${ic("eye")}Refresh</button></div><p class="muted small">Save first, then refresh: this is the server's own stamp, shown with your details.</p><div class="wmprev" id="w-box">${skel(1)}</div></div></div>`;
    const st = { size: w.size, layout: w.layout };
    el.onclick = async (e) => { const sz = e.target.closest("[data-ws]"), ly = e.target.closest("[data-wy]"); if (sz) { st.size = sz.dataset.ws; $$("[data-ws]", el).forEach((b) => b.setAttribute("aria-pressed", b === sz)); } if (ly) { st.layout = ly.dataset.wy; $$("[data-wy]", el).forEach((b) => b.setAttribute("aria-pressed", b === ly)); }
      if (e.target.closest("#w-prev")) preview();
      if (e.target.closest("#st-save")) { const body = { watermark: { lines: $$("[data-wl]:checked", el).map((x) => x.dataset.wl), logo: $("#w-logo", el).checked, footer: $("#w-foot", el).checked, opacity: +$("#w-op", el).value / 100, size: st.size, layout: st.layout }, session: { hours: +$("#s-h", el).value, idleMinutes: +$("#s-i", el).value }, accounts: { requireApproval: $("#s-ap", el).checked } }; const x = await api("POST", "/admin/settings", body); if (!x.ok) return toast(x.data.message); toast("Settings saved."); preview(); } };
    $("#w-op", el).addEventListener("input", (e) => ($("#w-ov", el).textContent = `${e.target.value}%`));
    async function preview() { const box = $("#w-box", el); box.innerHTML = skel(1); try { const lib = await SW.pdfjs(), { buf } = await bytes("/admin/wm-sample"), doc = await lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise, pg = await doc.getPage(1), vp = pg.getViewport({ scale: 1.1 }), c = document.createElement("canvas"); c.width = vp.width; c.height = vp.height; await pg.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise; box.replaceChildren(c); doc.destroy(); } catch (e) { box.innerHTML = `<p class="muted">${esc(e.message || "The preview couldn't load.")}</p>`; } }
    preview();
    const box = document.createElement("div"); box.className = "sec"; el.append(box); await security(box);
  }

  window.SWAdmin = {
    async route(arg, el) {
      let [k, ...rest] = arg.split("/"), a = rest.join("/");
      if (k === "books") { k = "files"; a = a || BOOKS; } if (k === "logs" || k === "dashboard" || !k) k = "activity"; if (k === "announcements") { k = "team"; a = "announcements"; } if (k === "security") k = "settings";
      document.title = `${{ files: "Files", team: "Team", activity: "Activity", settings: "Settings" }[k] || "Admin"} · Skilido Sales Workspace`;
      el.onclick = null; el.onchange = null; el.ondragover = null; el.ondrop = null; el.ondragleave = null;
      if (k === "files") return filesPage(el, a, false);
      if (k === "team") return a === "announcements" ? announcements(el) : team(el);
      if (k === "settings") return settings(el);
      return activity(el, a);
    },
  };
})();
