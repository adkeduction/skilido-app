/* Skilido Sales Workspace · sign-in, the sales team's workspace and the protected viewer.
 * Administrators also get sales-admin.js, loaded only after an admin signs in.
 * Nothing here decides access: every list, page and byte comes from the sales service after its own permission check.
 * The viewer's protections (no selection, no right-click, print and save shortcuts blocked, a veil when the window loses
 * focus) are deterrents. The real controls are on the server: what is sent, to whom, watermarked with whose name. */
(() => {
  "use strict";
  const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const API = LOCAL ? location.origin + "/staging/sales" : "https://qpcdaelthbydyldpetrx.supabase.co/functions/v1/sales", TK = "sw.t";
  const tok = { get() { try { return sessionStorage.getItem(TK) || ""; } catch { return ""; } }, set(v) { try { v ? sessionStorage.setItem(TK, v) : sessionStorage.removeItem(TK); } catch {} } };
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const ic = (id, cls = "ic") => `<svg class="${cls}" aria-hidden="true"><use href="#s-${id}"/></svg>`;
  const app = $("#app");
  let ME = null, shellOn = false, viewer = null, toastT = null, lastPage = "#/files"; const ROOT = "00000000-0000-4000-8000-000000000001";

  /* ---------- talking to the service ---------- */
  async function api(method, path, body) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 30000);
    try {
      const r = await fetch(API + path, { method, signal: ctl.signal, cache: "no-store", credentials: "omit", headers: { ...(method === "POST" ? { "content-type": "application/json" } : {}), ...(tok.get() ? { "x-sw-token": tok.get() } : {}) }, body: method === "POST" ? JSON.stringify(body || {}) : undefined });
      const data = (await r.json().catch(() => null)) || {};
      if (r.status === 401 && data.error === "signed_out" && tok.get()) { signOut("Your session has ended. Please sign in again."); }
      if (r.status === 403 && data.error === "must_change" && ME) { ME.mustChange = true; render(); }
      return { ok: r.ok, status: r.status, data };
    } catch { return { ok: false, status: 0, data: { message: navigator.onLine === false ? "You're offline. Check your connection." : "We couldn't reach the workspace. Please try again." } }; }
    finally { clearTimeout(t); }
  }
  /* protected bytes: sent with the session header, never from a link that works on its own, never cached */
  async function bytes(path) {
    const r = await fetch(API + path, { cache: "no-store", credentials: "omit", headers: { "x-sw-token": tok.get() } });
    if (r.status === 401) { signOut("Your session has ended. Please sign in again."); throw new Error("signed_out"); }
    if (!r.ok) { const j = await r.json().catch(() => ({})); const e = new Error(j.message || "This file couldn't be opened."); e.status = r.status; throw e; }
    return { buf: await r.arrayBuffer(), headers: r.headers };
  }
  function toast(m) { const t = $("#toast"); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 3800); }

  /* ---------- small formatters ---------- */
  const size = (n) => (!n ? "" : n > 1073741824 ? `${(n / 1073741824).toFixed(1)} GB` : n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
  const when = (d) => { if (!d) return ""; const ms = Date.now() - new Date(d), m = Math.round(ms / 60000); if (m < 1) return "just now"; if (m < 60) return `${m} min ago`; const h = Math.round(m / 60); if (h < 24) return `${h} h ago`; const dd = Math.round(h / 24); if (dd < 7) return `${dd} day${dd === 1 ? "" : "s"} ago`; return new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: new Date(d).getFullYear() === new Date().getFullYear() ? undefined : "numeric" }); };
  const stamp = (d) => (d ? new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "");
  const TYPE_LABEL = { pdf: "PDF", office: "Office", image: "Image", video: "Video", folder: "Folder", other: "File" };
  function badge(it, cls = "") {
    if (it.kind === "folder" || it.type === "folder") return `<span class="ft folder ${cls}">${ic("folder")}</span>`;
    const ext = (it.ext || "").toLowerCase(), k = it.type === "image" ? "image" : it.type === "video" ? "video" : ["pdf", "ppt", "pptx", "doc", "docx", "xls", "xlsx", "csv"].includes(ext) ? ext : "other";
    return `<span class="ft ${k} ${cls}">${it.type === "image" ? ic("image") : it.type === "video" ? ic("play") : esc((ext || "file").slice(0, 4))}</span>`;
  }
  function permChips(p, opts = {}) {
    if (!p) return ""; const out = [];
    if (p.confidential) out.push(`<span class="chip bad">${ic("lock")}Confidential</span>`);
    else if (p.level === "restricted") out.push(`<span class="chip warn">${ic("eye")}View only</span>`);
    if (p.watermark && !p.confidential && opts.wm !== false) out.push(`<span class="chip blue">${ic("shield")}Watermarked</span>`);
    if (p.expires) out.push(`<span class="chip">${ic("clock")}Until ${new Date(p.expires).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>`);
    return out.join("");
  }
  const skel = (n = 4) => `<div class="skel">${"<i></i>".repeat(n)}</div>`;
  const empty = (icon, title, text, more = "") => `<div class="empty">${ic(icon)}<b>${title}</b><p>${text}</p>${more}</div>`;
  const fail = (m) => empty("alert", "This didn't load", esc(m || "Please try again."), `<button class="btn" data-act="reload">Try again</button>`);

  /* ---------- dialogs, menus ---------- */
  function modal(html, { wide = false, onClose } = {}) {
    const m = document.createElement("div"); m.className = `modal${wide ? " wide" : ""}`; m.setAttribute("role", "dialog"); m.setAttribute("aria-modal", "true"); m.innerHTML = `<div>${html}</div>`;
    const close = () => { m.remove(); document.removeEventListener("keydown", key); if (onClose) onClose(); };
    const key = (e) => { if (e.key === "Escape") close(); };
    m.addEventListener("click", (e) => { if (e.target === m || e.target.closest("[data-close]")) close(); }); document.addEventListener("keydown", key);
    document.body.appendChild(m); setTimeout(() => { const f = $("input, select, textarea, button:not([data-close])", m); if (f) f.focus(); }, 30); m.close = close; return m;
  }
  function confirmBox(title, text, okLabel = "Confirm", danger = false) { return new Promise((res) => { const m = modal(`<div class="head"><h2>${title}</h2></div><p class="muted">${text}</p><div class="foot"><button class="btn" data-close>Cancel</button><button class="btn ${danger ? "danger solid" : "primary"}" data-ok>${okLabel}</button></div>`, { onClose: () => res(false) }); $("[data-ok]", m).addEventListener("click", () => { res(true); m.remove(); }); }); }
  function menu(anchor, items) {
    $$(".menu").forEach((x) => x.remove()); const m = document.createElement("div"); m.className = "menu"; m.setAttribute("role", "menu");
    m.innerHTML = items.map((it, i) => (it === "-" ? "<hr>" : `<button role="menuitem" data-i="${i}" class="${it.danger ? "danger" : ""}">${ic(it.icon || "chev")}${esc(it.label)}</button>`)).join("");
    document.body.appendChild(m); const r = anchor.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
    m.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.right - w))}px`; m.style.top = `${r.bottom + 6 + h > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6}px`;
    const close = () => { m.remove(); document.removeEventListener("click", out, true); }, out = (e) => { if (!m.contains(e.target)) close(); };
    m.addEventListener("click", (e) => { const b = e.target.closest("button[data-i]"); if (!b) return; close(); items[+b.dataset.i].run(); });
    setTimeout(() => document.addEventListener("click", out, true), 0); const f = $("button", m); if (f) f.focus();
  }

  /* ================= sign-in, invitation, reset ================= */
  const authSide = `<aside class="auth-side"><span class="auth-arc a1" aria-hidden="true"></span><span class="auth-arc a2" aria-hidden="true"></span><span class="auth-glow" aria-hidden="true"></span><div class="auth-side-in"><img src="/assets/brand/skilido-light.webp" alt="Skilido" width="150" height="46"><div class="auth-copy"><h1>Sales Workspace</h1><p>Secure decks, brochures, pricing, and books in one place.</p></div>
    <ul class="auth-points"><li><span class="tile">${ic("lock")}</span>Skilido employees only</li><li><span class="tile">${ic("shield")}</span>Protected files are watermarked</li><li><span class="tile">${ic("activity")}</span>Access is monitored</li></ul></div></aside>`;
  const pwField = (id, label, auto, hint = "") => `<label class="field"><span>${label}</span><div class="pw"><input id="${id}" type="password" autocomplete="${auto}" required minlength="${auto === "new-password" ? 10 : 1}" maxlength="128"><button type="button" data-act="peek" aria-label="Show password">Show</button></div>${hint ? `<small>${hint}</small>` : ""}</label>`;
  function authPage(inner) { shellOn = false; app.innerHTML = `<div class="auth">${authSide}<main class="auth-main"><div class="auth-card">${inner}</div></main></div>`; const f = $("input", app); if (f) f.focus(); }
  function loginView(msg = "", kind = "bad") {
    authPage(`<div><h2>Sign in</h2><p class="lead">Use your Skilido work email.</p></div>${msg ? `<div class="auth-msg ${kind}">${esc(msg)}</div>` : ""}
      <form id="f-login" novalidate><label class="field"><span>Work email</span><input id="l-email" type="email" autocomplete="username" placeholder="name@skilido.com" required></label>${pwField("l-pass", "Password", "current-password")}
      <button class="btn primary" type="submit">Sign in</button></form><a class="auth-link" href="#/forgot">Forgot password?</a><p class="auth-foot">${ic("info")}Account access is managed by your administrator.</p>`);
    $("#f-login").addEventListener("submit", async (e) => { e.preventDefault(); const b = $("button[type=submit]", e.target), email = $("#l-email").value.trim().toLowerCase();
      if (!/@skilido\.com$/.test(email)) return loginView("Use your @skilido.com work email.");
      b.disabled = true; b.textContent = "Signing in…"; const r = await api("POST", "/auth/login", { email, password: $("#l-pass").value }); b.disabled = false; b.textContent = "Sign in";
      if (!r.ok) { loginView(r.data.message || "That didn't work. Please try again."); $("#l-email").value = email; return; }
      tok.set(r.data.token); ME = r.data.me; location.hash = ME.role === "admin" ? "#/admin" : "#/files"; render(); });
  }
  function forgotView() {
    authPage(`<div><h2>Forgot your password?</h2><p class="lead">Enter your work email. Your administrator will be asked to send you a reset link.</p></div><form id="f-forgot"><label class="field"><span>Work email</span><input id="fg-email" type="email" placeholder="name@skilido.com" required></label><button class="btn primary" type="submit">Request a reset link</button></form><a class="auth-link" href="#/login">Back to sign in</a>`);
    $("#f-forgot").addEventListener("submit", async (e) => { e.preventDefault(); const r = await api("POST", "/auth/forgot", { email: $("#fg-email").value }); if (!r.ok) return toast(r.data.message || "Please try again."); authPage(`<div><h2>Request sent</h2><p class="lead">If that email has an account, your Skilido administrator will send you a reset link. Links work once and expire after 24 hours.</p></div><a class="btn" href="#/login">Back to sign in</a>`); });
  }
  async function linkView(token, mode) {
    authPage(skel(2)); const r = await api("POST", "/auth/link", { token });
    if (!r.ok) return authPage(`<div><h2>This link doesn't work</h2><p class="lead">${esc(r.data.message || "It may have expired or been used already.")}</p></div><a class="btn" href="#/login">Go to sign in</a>`);
    const invite = r.data.kind === "invite";
    authPage(`<div><h2>${invite ? `Welcome, ${esc(r.data.name.split(" ")[0])}` : "Choose a new password"}</h2><p class="lead">${invite ? "Create a password for your Sales Workspace account." : "Set a new password for your account."}</p></div><div class="auth-email">${ic("mail")}<span>${esc(r.data.email)}</span></div>
      <form id="f-set">${pwField("s-p1", "New password", "new-password", "At least 10 characters, with letters and a number.")}${pwField("s-p2", "Confirm password", "new-password")}<div class="auth-msg bad" id="s-msg" hidden></div><button class="btn primary" type="submit">${invite ? "Create password" : "Save new password"}</button></form>`);
    $("#f-set").addEventListener("submit", async (e) => { e.preventDefault(); const a = $("#s-p1").value, b = $("#s-p2").value, m = $("#s-msg"); m.hidden = true;
      if (a !== b) { m.textContent = "The two passwords don't match."; m.hidden = false; return; }
      const x = await api("POST", "/auth/set-password", { token, password: a }); if (!x.ok) { m.textContent = x.data.message || "Please try again."; m.hidden = false; return; }
      history.replaceState(null, "", location.pathname + "#/"); if (x.data.pending) return authPage(`<div><h2>Password saved</h2><p class="lead">Your account is waiting for an administrator to approve it. You can sign in once it's approved.</p></div><a class="btn" href="#/login">Go to sign in</a>`);
      tok.set(x.data.token); ME = x.data.me; render(); });
  }
  function changeView() {
    authPage(`<div><h2>Set your own password</h2><p class="lead">You signed in with a temporary password. Choose a new one to continue.</p></div><form id="f-ch">${pwField("c-cur", "Temporary password", "current-password")}${pwField("c-p1", "New password", "new-password", "At least 10 characters, with letters and a number.")}<div class="auth-msg bad" id="c-msg" hidden></div><button class="btn primary" type="submit">Save and continue</button></form><button class="btn ghost" data-act="signout">Sign out</button>`);
    $("#f-ch").addEventListener("submit", async (e) => { e.preventDefault(); const m = $("#c-msg"), r = await api("POST", "/auth/password", { current: $("#c-cur").value, password: $("#c-p1").value }); if (!r.ok) { m.textContent = r.data.message; m.hidden = false; return; } ME.mustChange = false; toast("Password saved."); render(); });
  }
  async function signOut(msg) {
    if (tok.get() && !msg) await api("POST", "/auth/logout"); tok.set(""); ME = null; closeViewer(true); $$(".modal, .drawer, .menu").forEach((x) => x.remove());
    history.replaceState(null, "", location.pathname + "#/login"); loginView(msg || "You're signed out.", msg ? "info" : "ok");
  }

  /* ================= the workspace shell ================= */
  /* the team has one place: Resources. Administrators get four tabs. */
  const TEAM_NAV = [["files", "Resources", "folder"]];
  const ADMIN_NAV = [["admin/files", "Files", "folder"], ["admin/team", "Team", "users"], ["admin/activity", "Activity", "activity"], ["admin/settings", "Settings", "settings"]];
  function shell() {
    const isAdmin = ME.role === "admin", nav = (list) => list.map(([k, l, i]) => `<a href="#/${k}" data-nav="${k}">${ic(i)}<span>${l}</span></a>`).join("");
    const top = `<form class="search" id="f-search" role="search">${ic("search")}<input type="search" id="q" placeholder="Search files and folders" aria-label="Search" autocomplete="off"></form><span class="grow"></span>
        <button class="btn ghost icon bell" data-act="notices" aria-label="Notifications">${ic("bell")}<i id="bell-dot" hidden></i></button>`;
    if (!isAdmin) {
      app.innerHTML = `<div class="shell solo" id="shell"><div class="main"><header class="top" id="top"><a class="brand" href="#/files"><img src="/assets/brand/skilido-dark.webp" alt="Skilido" width="96" height="29"><span>Sales<br>Workspace</span></a>${top}
        <button class="btn ghost av-btn" data-act="account" aria-label="Your account"><span class="av">${esc(ME.name.trim()[0] || "S")}</span></button></header>
        <main class="page" id="page" tabindex="-1"></main></div></div>`;
    } else {
      app.innerHTML = `<div class="shell" id="shell"><aside class="side" aria-label="Admin"><div class="brand"><img src="/assets/brand/skilido-dark.webp" alt="Skilido" width="96" height="29"><span>Sales<br>Workspace</span></div>
        <nav class="nav">${nav(ADMIN_NAV)}</nav>
        <div class="side-foot"><span class="av">${esc(ME.name.trim()[0] || "S")}</span><div><b>${esc(ME.name)}</b><small>${esc(ME.email)}</small></div><button class="btn ghost sm icon" data-act="account" aria-label="Your account" title="Your account">${ic("more")}</button></div></aside>
        <div class="scrim" data-act="menu"></div>
        <div class="main"><header class="top" id="top"><button class="btn ghost icon menu-btn" data-act="menu" aria-label="Menu">${ic("menu")}</button>${top}</header>
          <main class="page" id="page" tabindex="-1"></main></div></div>`;
    }
    shellOn = true;
    $("#f-search").addEventListener("submit", (e) => { e.preventDefault(); const q = $("#q").value.trim(); if (q.length >= 2) location.hash = `#/search/${encodeURIComponent(q)}`; });
    addEventListener("scroll", () => { const t = $("#top"); if (t) t.classList.toggle("scrolled", scrollY > 4); }, { passive: true });
    refreshBadges();
  }
  async function refreshBadges() {
    const r = await api("GET", "/home"); if (!r.ok) return; const c = r.data.counts, set = (id, n) => { const el = $(id); if (el) { el.hidden = !n; el.textContent = n > 99 ? "99+" : n; } };
    const d = $("#bell-dot"); if (d) d.hidden = !(c.notices || c.newAnnouncements); return r.data;
  }
  function setNav(k) { $$(".nav a").forEach((a) => (a.dataset.nav === k ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"))); const s = $("#shell"); if (s) s.classList.remove("open"); }

  /* ---------- tiles and rows ---------- */
  const meta = (it) => [it.type === "folder" ? `${it.children ?? 0} item${it.children === 1 ? "" : "s"}` : TYPE_LABEL[it.type] || "", it.pages ? `${it.pages} pages` : "", it.type !== "folder" ? size(it.size) : ""].filter(Boolean).join(" · ");
  const href = (it) => (it.kind === "folder" ? `#/files/${it.id}` : `#/file/${it.id}`);
  function tile(it) {
    if (it.kind === "folder") return `<a class="tile folder" href="${href(it)}">${badge(it)}<div><b>${esc(it.name)}</b><small>${esc(meta(it))}</small>${permChips(it.perm) ? `<div class="tags" style="margin-top:6px">${permChips(it.perm)}</div>` : ""}</div></a>`;
    return `<div class="tile"><a href="${href(it)}" style="display:contents;color:inherit">${badge(it, "lg")}<b>${esc(it.name)}</b></a><small>${esc(meta(it))}${it.path ? ` · ${esc(it.path)}` : ""}</small><div class="tags">${it.isNew ? `<span class="chip new">New</span>` : ""}${permChips(it.perm)}</div></div>`;
  }
  function rowsHTML(items, { head = true } = {}) {
    if (!items.length) return "";
    return `<div class="rows" role="list">${head ? `<div class="row head" role="presentation"><span></span><span>Name</span><span class="c">Access</span><span class="c">Size</span><span class="c">Updated</span><span></span></div>` : ""}${items.map((it) => `<div class="row" role="listitem"><a href="${href(it)}" style="display:contents;color:inherit">${badge(it)}<span><b>${esc(it.name)}</b><small>${esc(it.path || meta(it))}${it.viewedAt ? ` · viewed ${when(it.viewedAt)}` : ""}</small></span></a><span class="c">${permChips(it.perm) || `<span class="chip ok">${ic("check")}Standard</span>`}${it.isNew ? ` <span class="chip new">New</span>` : ""}</span><span class="c">${it.kind === "folder" ? "—" : size(it.size)}</span><span class="c">${when(it.publishedAt || it.updatedAt)}</span><span></span></div>`).join("")}</div>`;
  }
  const viewMode = () => { try { return localStorage.getItem("sw.view") || "grid"; } catch { return "grid"; } };
  function itemsHTML(items) { const folders = items.filter((i) => i.kind === "folder"), books = items.filter((i) => i.kind === "file" && i.book), files = items.filter((i) => i.kind === "file" && !i.book); if (viewMode() === "list") return rowsHTML(items); return `${folders.length ? `<div class="grid" style="margin-bottom:${files.length || books.length ? 18 : 0}px">${folders.map(tile).join("")}</div>` : ""}${books.length ? `<div class="shelf" style="margin-bottom:${files.length ? 18 : 0}px">${books.map(bookHTML).join("")}</div>` : ""}${files.length ? `<div class="grid">${files.map(tile).join("")}</div>` : ""}`; }
  const viewToggle = () => `<div class="seg" role="group" aria-label="View"><button data-act="view" data-v="grid" aria-pressed="${viewMode() === "grid"}">${ic("grid")}<span class="sr">Grid</span></button><button data-act="view" data-v="list" aria-pressed="${viewMode() === "list"}">${ic("list")}<span class="sr">List</span></button></div>`;

  /* ================= team pages ================= */
  const P = {
    async files(el, id) {
      el.innerHTML = skel(4); const atTop = !id || id === ROOT;
      const [r, an] = await Promise.all([api("GET", `/folder${id ? `?id=${encodeURIComponent(id)}` : ""}`), atTop ? api("GET", "/announcements") : null]); if (!r.ok) return (el.innerHTML = fail(r.data.message)); const d = r.data;
      const crumbs = d.crumbs[0] && d.crumbs[0].id !== ROOT ? [{ id: ROOT, name: "Resources" }, ...d.crumbs] : d.crumbs.map((c) => (c.id === ROOT ? { ...c, name: "Resources" } : c));
      const news = an && an.ok ? an.data.items.filter((x) => x.isNew || x.pinned).slice(0, 2) : [];
      const first = ME.name.split(" ")[0];
      el.innerHTML = `<div class="page-h"><div><h1>${atTop ? `Hi ${esc(first)}` : esc(d.folder.name)}</h1><p>${atTop ? "Everything the Skilido team has shared with you. Open a folder to find files." : esc(d.folder.description || "")}</p></div><div class="actions">${atTop ? "" : permChips(d.folder.perm)}</div></div>
        ${news.length ? `<div class="ann" style="margin-bottom:16px">${news.map(annHTML).join("")}</div>` : ""}
        <div class="toolbar"><nav class="crumbs" aria-label="Folder path">${crumbs.map((c, i) => (i === crumbs.length - 1 ? `<span>${esc(c.name)}</span>` : `<a href="#/files/${c.id}">${esc(c.name)}</a>${ic("chev")}`)).join("")}</nav>${viewToggle()}</div>
        ${d.items.length ? itemsHTML(d.items) : `<div class="panel">${empty("folder", "This folder is empty", "Files appear here when an administrator publishes them.")}</div>`}`;
      paintCovers(el);
      if (news.some((x) => x.isNew)) setTimeout(() => api("POST", "/seen").then(refreshBadges), 5000);
    },
    async profile(el) {
      el.innerHTML = skel(2); const [m, n] = await Promise.all([api("GET", "/me"), api("GET", "/notices")]); if (!m.ok) return (el.innerHTML = fail(m.data.message)); const u = m.data.me;
      el.innerHTML = `<div class="page-h"><div><h1>Your account</h1></div></div><div class="two"><div class="panel" style="display:grid;gap:16px;align-content:start">
          <div style="display:flex;gap:14px;align-items:center"><span class="av" style="width:52px;height:52px;font-size:20px">${esc(u.name[0])}</span><div><h2>${esc(u.name)}</h2><p class="muted">${esc(u.email)} · ${u.role === "admin" ? "Administrator" : "Sales team"}</p></div></div>
          <p class="small muted">Signed in for up to ${m.data.session.hours} hours. You're signed out after ${m.data.session.idleMinutes} minutes without activity, and when you close this tab.</p>
          <form id="f-pw" style="display:grid;gap:12px"><h3>Change password</h3>${pwField("p-cur", "Current password", "current-password")}${pwField("p-new", "New password", "new-password", "At least 10 characters, with letters and a number.")}<div><button class="btn primary" type="submit">Save new password</button></div></form>
          <div><button class="btn" data-act="signout">${ic("logout")}Sign out</button></div></div>
        <div class="panel"><h2 style="margin-bottom:10px">Notifications</h2>${(n.data.items || []).length ? `<div class="mini">${n.data.items.map((x) => `<div>${ic(x.nodeId ? "share" : "bell")}<span>${esc(x.body)}${x.nodeId ? ` <a href="#/file/${x.nodeId}">Open</a>` : ""}</span><small>${when(x.at)}</small></div>`).join("")}</div>` : `<p class="muted">Nothing yet.</p>`}</div></div>`;
      $("#f-pw").addEventListener("submit", async (e) => { e.preventDefault(); const r = await api("POST", "/auth/password", { current: $("#p-cur").value, password: $("#p-new").value }); if (!r.ok) return toast(r.data.message); e.target.reset(); toast("Password changed. Other sessions were signed out."); });
    },
    async search(el, q) {
      q = decodeURIComponent(q || ""); $("#q").value = q; el.innerHTML = skel(3); const r = await api("GET", `/search?q=${encodeURIComponent(q)}`); if (!r.ok) return (el.innerHTML = fail(r.data.message));
      el.innerHTML = `<div class="page-h"><div><h1>Search</h1><p>${r.data.total} result${r.data.total === 1 ? "" : "s"} for “${esc(q)}” in what you can access.</p></div></div>${rowsHTML(r.data.items) || `<div class="panel">${empty("search", "Nothing found", "Try a different word, or check the spelling.")}</div>`}`;
    },
  };
  const annHTML = (a) => `<article class="ann-item${a.pinned ? " pinned" : ""}">${ic("mega")}<div><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b>${esc(a.title)}</b>${a.isNew ? `<span class="chip new">New</span>` : ""}${a.pinned ? `<span class="chip">Pinned</span>` : ""}</div><p>${esc(a.body)}</p><small>${when(a.at)}${(a.node || a.nodeId) ? ` · <a href="#/file/${(a.node && a.node.id) || a.nodeId}">Open ${esc(a.node ? a.node.name : "the resource")}</a>` : ""}</small></div></article>`;
  const bookHTML = (b) => `<a class="book" href="#/file/${b.id}"><span class="cover" data-cover="${b.book && b.book.cover ? b.id : ""}"><span class="t"><small>SKILIDO</small><b>${esc(b.name.replace(/\.pdf$/i, ""))}</b></span></span><b>${esc(b.name.replace(/\.pdf$/i, ""))}</b><small>${esc([b.book && b.book.author, b.pages ? `${b.pages} pages` : ""].filter(Boolean).join(" · "))}</small></a>`;
  /* covers come through the service too: drawn onto a canvas, never as a link */
  function paintCovers(root) { $$("[data-cover]", root).forEach(async (el) => { const id = el.dataset.cover; if (!id) return; try { const { buf, headers } = await bytes(`/cover?id=${id}`), bmp = await createImageBitmap(new Blob([buf], { type: headers.get("content-type") || "image/jpeg" })), c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height; c.getContext("2d").drawImage(bmp, 0, 0); el.replaceChildren(c); } catch {} }); }

  /* ================= the protected viewer ================= */
  let pdfjsP = null;
  const pdfjs = () => (pdfjsP ||= import(new URL("/assets/vendor/pdfjs/pdf.min.js", location.origin).href).then((m) => { m.GlobalWorkerOptions.workerSrc = new URL("/assets/vendor/pdfjs/pdf.worker.min.js", location.origin).href; return m; }));
  let pdfLibP = null;
  const pdfLib = () => (pdfLibP ||= new Promise((res, rej) => { if (window.PDFLib) return res(window.PDFLib); const s = document.createElement("script"); s.src = "/assets/vendor/pdf-lib/pdf-lib.min.js"; s.onload = () => res(window.PDFLib); s.onerror = () => { pdfLibP = null; rej(new Error("pdf-lib")); }; document.head.appendChild(s); }));
  const signal = (id, kind) => api("POST", "/signal", { id, kind });

  async function openViewer(id) {
    closeViewer(true); const v = document.createElement("div"); v.className = "viewer"; v.setAttribute("role", "dialog"); v.setAttribute("aria-modal", "true"); v.setAttribute("aria-label", "Document viewer");
    v.innerHTML = `<header class="vbar"><button class="btn icon" data-act="vclose" aria-label="Close">${ic("x")}</button><div class="t"><span id="v-badge"></span><div style="min-width:0"><b id="v-name">Opening…</b><small id="v-sub"></small></div></div><div id="v-tools" style="display:flex;gap:8px;align-items:center"></div></header><div class="vbody" id="v-body">${skel(1)}</div>`;
    document.body.appendChild(v); document.documentElement.style.overflow = "hidden"; viewer = { el: v, id, cleanup: [] };
    const r = await api("GET", `/node?id=${encodeURIComponent(id)}`);
    if (!r.ok || !viewer || viewer.el !== v) { if (viewer && viewer.el === v) { $("#v-name", v).textContent = "Not available"; $("#v-body", v).innerHTML = `<div class="vmsg">${ic("lock")}<b>You can't open this</b><p>${esc(r.data.message || "It may have been moved, unpublished or restricted.")}</p></div>`; } return; }
    const d = r.data, n = d.node, p = n.perm, protectedMode = !p.copy || p.confidential, isBook = !!n.book; viewer.node = n; viewer.d = d;
    v.classList.toggle("book-mode", isBook); $("#v-badge", v).innerHTML = badge(n); $("#v-name", v).textContent = n.name; $("#v-sub", v).innerHTML = [TYPE_LABEL[n.type], n.pages ? `${n.pages} pages` : "", size(n.size)].filter(Boolean).join(" · ") + (p.confidential ? " · Confidential" : !p.download ? " · View only" : "");
    const tools = [];
    if (n.type === "pdf" || d.previewParts) tools.push(`<span class="pg"><input id="v-pg" type="number" min="1" value="1" aria-label="Page"><span id="v-pgn"></span></span>`, `<button class="btn icon" data-act="vzout" aria-label="Zoom out">${ic("zout")}</button><button class="btn icon" data-act="vzin" aria-label="Zoom in">${ic("zin")}</button>`);
    tools.push(`<button class="btn icon" data-act="vfull" aria-label="Full screen">${ic("full")}</button>`);
    if (p.copy && (n.type === "pdf" || d.previewParts)) tools.push(`<button class="btn icon" data-act="vcopy" aria-label="Copy this page's text" title="Copy this page's text">${ic("copy")}</button>`);
    if (p.share) tools.push(`<button class="btn icon" data-act="vshare" aria-label="Share" title="Share with a colleague">${ic("share")}</button>`);
    if (p.print && (n.type === "pdf" || d.previewParts || n.type === "image")) tools.push(`<button class="btn icon" data-act="vprint" aria-label="Print" title="Print">${ic("print")}</button>`);
    if (p.download) tools.push(`<button class="btn sun" data-act="vdl">${ic("download")}<span class="lbl">Download</span></button>`);
    tools.push(`<button class="btn icon" data-act="vinfo" aria-label="Details">${ic("info")}</button>`);
    $("#v-tools", v).innerHTML = tools.join("");
    if (protectedMode) protect(v, n, p);
    const body = $("#v-body", v);
    try {
      if (n.type === "pdf" || d.previewParts) viewer.pdf = await pdfView(body, { id: n.id, src: n.type === "pdf" ? "main" : "preview", parts: n.type === "pdf" ? d.parts : d.previewParts, book: isBook });
      else if (n.type === "image") { const { buf } = await bytes(`/media?id=${n.id}`), bmp = await createImageBitmap(new Blob([buf])), c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height; c.getContext("2d").drawImage(bmp, 0, 0); body.innerHTML = `<div class="vmedia"></div>`; $(".vmedia", body).append(c); if (p.watermark) overlay($(".vmedia", body)); }
      else if (n.type === "video") { const m = await api("GET", `/media?id=${n.id}`); if (!m.ok) throw new Error(m.data.message); body.innerHTML = `<div class="vmedia"><video controls playsinline preload="metadata" ${p.download ? "" : 'controlslist="nodownload noplaybackrate" disablepictureinpicture disableremoteplayback'}></video></div>`; const vid = $("video", body); vid.src = m.data.url; if (!p.download) vid.addEventListener("contextmenu", (e) => e.preventDefault()); if (p.watermark) overlay($(".vmedia", body)); }
      else body.innerHTML = `<div class="vmsg">${badge(n, "lg")}<b>No preview for this file yet</b><p>${p.download ? "Download it to open it in PowerPoint, Word or Excel." : "Ask an administrator to add a PDF viewing copy so it can be read here."}</p>${p.download ? `<button class="btn sun" data-act="vdl">${ic("download")}Download</button>` : ""}</div>`;
    } catch (e) { if (e.message !== "signed_out") body.innerHTML = `<div class="vmsg">${ic("alert")}<b>This file couldn't be opened</b><p>${esc(e.message || "Please try again.")}</p></div>`; }
    /* end protected viewing as soon as the session or access ends */
    const iv = setInterval(async () => { if (!viewer || viewer.el !== v) return clearInterval(iv); const x = await api("GET", `/node?id=${n.id}`); if (!x.ok && viewer && viewer.el === v) { $("#v-body", v).innerHTML = `<div class="vmsg">${ic("lock")}<b>Access ended</b><p>${esc(x.data.message || "This file is no longer available to you.")}</p></div>`; } }, 60000);
    viewer.cleanup.push(() => clearInterval(iv));
  }
  function closeViewer(silent) {
    if (!viewer) return; viewer.cleanup.forEach((f) => { try { f(); } catch {} }); if (viewer.pdf) viewer.pdf.destroy(); viewer.el.remove(); viewer = null; document.documentElement.style.overflow = "";
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); $("#print-area")?.remove(); document.body.classList.remove("can-print");
    if (!silent) { if (/^#\/file\//.test(location.hash)) history.replaceState(null, "", location.pathname + lastPage); if (!shellOn && ME) render(); }
  }
  /* deterrents for view-only and confidential content (see the note at the top of this file) */
  function protect(v, n, p) {
    v.classList.add("protect");
    /* Screenshot shortcuts need modifier keys held first (Cmd+Shift on a Mac, Win+Shift on Windows), so the document is
       blanked the moment they go down, before the number or S key completes the shortcut. Screenshot tools that take
       focus (Snipping Tool, the macOS screenshot bar, recorders' pickers) blur the window, which blanks it too. */
    let shield = null, shieldT = null, lastSig = 0;
    const raise = (why, log) => { clearTimeout(shieldT); v.classList.add("shield"); v.querySelectorAll("video").forEach((x) => x.pause()); if (!shield) shield = veil(v, why, true); else { const t = shield.querySelector("[data-why]"); if (t) t.textContent = why; } if (log && Date.now() - lastSig > 4000) { lastSig = Date.now(); signal(n.id, log); } };
    const lower = (ms = 900) => { clearTimeout(shieldT); shieldT = setTimeout(() => { if (document.hasFocus() && !document.hidden) { v.classList.remove("shield"); if (shield) { shield.remove(); shield = null; } } }, ms); };
    const stop = (e) => e.preventDefault(), key = (e) => {
      const k = (e.key || "").toLowerCase(), mod = e.ctrlKey || e.metaKey, down = e.type === "keydown";
      if (down && mod && (k === "s" || (k === "p" && !p.print) || (k === "c" && !p.copy) || k === "a")) { e.preventDefault(); if (k !== "a") signal(n.id, k === "s" ? "save" : k === "p" ? "print" : "copy"); toast(k === "p" ? "Printing is turned off for this file." : k === "s" ? "Saving is turned off for this file." : "Copying is turned off for this file."); }
      if (e.key === "PrintScreen") { e.preventDefault(); raise("Screenshots of protected documents aren't allowed. This attempt was recorded.", "printscreen"); navigator.clipboard?.writeText("Screenshots of Skilido protected documents aren't allowed.").catch(() => {}); lower(2500); return; }
      const held = (e.metaKey || e.key === "Meta" || e.key === "OS") && (e.shiftKey || e.key === "Shift");
      if (down && held) { raise("Hidden while the screenshot keys are held.", ["3", "4", "5", "6", "s"].includes(k) ? "printscreen" : null); if (["3", "4", "5", "6", "s"].includes(k)) e.preventDefault(); return; }
      if (!down && shield && ["meta", "os", "shift"].includes(k)) lower();
      if (down && ((e.ctrlKey && e.shiftKey && ["i", "j", "c"].includes(k)) || (e.metaKey && e.altKey && ["i", "j", "c"].includes(k)) || e.key === "F12")) { e.preventDefault(); signal(n.id, "devtools"); }
    };
    v.addEventListener("contextmenu", stop); v.addEventListener("dragstart", stop); v.addEventListener("copy", stop); v.addEventListener("selectstart", stop);
    document.addEventListener("keydown", key, true); document.addEventListener("keyup", key, true);
    const beforePrint = () => { if (!document.body.classList.contains("can-print")) { signal(n.id, "print"); raise("Printing is turned off for this file.", null); } }, afterPrint = () => lower(300);
    addEventListener("beforeprint", beforePrint); addEventListener("afterprint", afterPrint);
    const hide = () => raise("Hidden while this window isn't in front. Click here to continue.", null), show = () => lower(250);
    const vis = () => (document.hidden ? hide() : show());
    const leave = (e) => { if (p.confidential && !e.relatedTarget && (e.clientY <= 0 || e.clientX <= 0 || e.clientX >= innerWidth || e.clientY >= innerHeight)) raise("Move the pointer back over the document to keep reading.", null); }, enter = () => { if (p.confidential && document.hasFocus()) lower(150); };
    document.addEventListener("visibilitychange", vis); addEventListener("blur", hide); addEventListener("focus", show); document.addEventListener("mouseout", leave); document.addEventListener("mouseover", enter);
    if (!document.hasFocus()) hide();
    viewer.cleanup.push(() => { clearTimeout(shieldT); document.removeEventListener("keydown", key, true); document.removeEventListener("keyup", key, true); removeEventListener("beforeprint", beforePrint); removeEventListener("afterprint", afterPrint); document.removeEventListener("visibilitychange", vis); removeEventListener("blur", hide); removeEventListener("focus", show); document.removeEventListener("mouseout", leave); document.removeEventListener("mouseover", enter); });
  }
  function veil(v, text, stay) { const d = document.createElement("div"); d.className = "veil"; d.innerHTML = `<div><b>Protected document</b><span data-why>${esc(text)}</span><br><small style="opacity:.7">${esc(ME.email)}</small></div>`; v.append(d); if (!stay) setTimeout(() => d.remove(), 1600); return d; }
  function overlay(box) { const o = document.createElement("div"); o.className = "wm-overlay"; const t = `SKILIDO CONFIDENTIAL · ${ME.email}`; let h = ""; for (let y = -10; y < 110; y += 22) for (let x = -20; x < 110; x += 45) h += `<span style="left:${x}%;top:${y}%">${esc(t)}</span>`; o.innerHTML = h; box.append(o); }

  /* PDFs arrive as 10-page parts (watermarked on the server when required). Pages render only when they come into view. */
  async function pdfView(body, { id, src, parts, book }) {
    const lib = await pdfjs(), docs = new Map(), PP = 10;
    const part = (k) => { if (!docs.has(k)) docs.set(k, bytes(`/pdf?id=${id}&src=${src}&part=${k}`).then(({ buf, headers }) => { if (k === 0) total = +headers.get("x-sw-pages") || total; return lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, disableAutoFetch: true }).promise; })); return docs.get(k); };
    let total = 0; const d0 = await part(0), p1 = await d0.getPage(1), base = p1.getViewport({ scale: 1 }), ratio = base.height / base.width; total = total || d0.numPages;
    const S = { zoom: 1, cur: 1, total, rendered: new Map() }, dpr = Math.min(2, devicePixelRatio || 1);
    const pageAt = async (i) => { const d = await part(Math.floor((i - 1) / PP)); return d.getPage(((i - 1) % PP) + 1); };
    async function draw(box, i) {
      if (box.dataset.done === String(S.zoom)) return; box.dataset.done = String(S.zoom); box.classList.add("wait");
      try { const pg = await pageAt(i), w = box.clientWidth, vp = pg.getViewport({ scale: (w / pg.getViewport({ scale: 1 }).width) * dpr }), c = document.createElement("canvas"); c.width = Math.floor(vp.width); c.height = Math.floor(vp.height); await pg.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise; box.querySelector("canvas")?.remove(); box.prepend(c); S.rendered.set(i, box); }
      catch (e) { if (e.message !== "signed_out") box.dataset.done = ""; } finally { box.classList.remove("wait"); }
      if (S.rendered.size > 24) for (const [k, b] of S.rendered) if (Math.abs(k - S.cur) > 10) { b.querySelector("canvas")?.remove(); b.dataset.done = ""; S.rendered.delete(k); }
    }
    const pgIn = $("#v-pg"), pgN = $("#v-pgn"); if (pgN) pgN.textContent = `of ${S.total}`; if (pgIn) pgIn.max = S.total;
    let io = null;
    function layoutScroll() {
      const W = Math.min(body.clientWidth - 32, 980) * S.zoom; body.innerHTML = ""; S.rendered.clear();
      io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) draw(e.target, +e.target.dataset.i); }, { root: body, rootMargin: "800px 0px" });
      const track = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting && e.intersectionRatio > 0.4) { S.cur = +e.target.dataset.i; if (pgIn && document.activeElement !== pgIn) pgIn.value = S.cur; } }, { root: body, threshold: [0.4] });
      for (let i = 1; i <= S.total; i++) { const b = document.createElement("div"); b.className = "vpage wait"; b.dataset.i = i; b.style.width = `${W}px`; b.style.height = `${W * ratio}px`; b.innerHTML = `<span class="n">${i}</span>`; body.append(b); io.observe(b); track.observe(b); }
      viewer.cleanup.push(() => { io.disconnect(); track.disconnect(); });
    }
    function layoutBook() {
      const two = body.clientWidth > 900, H = (body.clientHeight - 40) * S.zoom, w = Math.min(H / ratio, (body.clientWidth - 140) / (two ? 2 : 1)), h = w * ratio, first = two ? (S.cur === 1 ? 1 : S.cur % 2 ? S.cur - 1 : S.cur) : S.cur;
      const pages = two ? (first === 1 ? [1] : [first, first + 1].filter((x) => x <= S.total)) : [first];
      body.innerHTML = `<button class="vnav l" data-act="vprev" aria-label="Previous page" ${first <= 1 ? "disabled" : ""}>${ic("back")}</button><div class="spread"></div><button class="vnav r" data-act="vnext" aria-label="Next page" ${pages[pages.length - 1] >= S.total ? "disabled" : ""}>${ic("chev")}</button>`;
      const sp = $(".spread", body); for (const i of pages) { const b = document.createElement("div"); b.className = "vpage wait"; b.dataset.i = i; b.style.width = `${w}px`; b.style.height = `${h}px`; sp.append(b); draw(b, i); }
      S.cur = first; if (pgIn) pgIn.value = first; S.step = pages.length === 2 || first === 1 ? (first === 1 ? 1 : 2) : 1;
      if (pages[pages.length - 1] < S.total) pageAt(pages[pages.length - 1] + 1).catch(() => {});   // fetch ahead
    }
    const layout = () => (book ? layoutBook() : layoutScroll());
    const api_ = {
      go(i) { i = Math.max(1, Math.min(S.total, i)); S.cur = i; if (book) return layoutBook(); const b = $(`.vpage[data-i="${i}"]`, body); if (b) b.scrollIntoView({ block: "start" }); },
      next() { api_.go(S.cur + (body.clientWidth > 900 ? (S.cur === 1 ? 1 : 2) : 1)); }, prev() { api_.go(S.cur - (body.clientWidth > 900 ? 2 : 1)); },
      zoom(f) { S.zoom = Math.max(0.5, Math.min(3, +(S.zoom * f).toFixed(2))); const keep = S.cur; layout(); if (!book) setTimeout(() => api_.go(keep), 30); },
      async text() { const pg = await pageAt(S.cur), t = await pg.getTextContent(); return t.items.map((x) => x.str + (x.hasEOL ? "\n" : " ")).join(""); },
      async images(max = 200, scale = 1.6) { const out = []; for (let i = 1; i <= Math.min(S.total, max); i++) { const pg = await pageAt(i), vp = pg.getViewport({ scale }), c = document.createElement("canvas"); c.width = vp.width; c.height = vp.height; await pg.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise; out.push(c.toDataURL("image/jpeg", 0.88)); } return out; },
      destroy() { for (const p of docs.values()) p.then((d) => d.destroy()).catch(() => {}); docs.clear(); },
      S,
    };
    if (pgIn) pgIn.addEventListener("change", () => api_.go(+pgIn.value || 1));
    const key = (e) => { if (!viewer || e.target.closest?.("input, textarea")) return; if (["ArrowRight", "PageDown"].includes(e.key) && book) { e.preventDefault(); api_.next(); } if (["ArrowLeft", "PageUp"].includes(e.key) && book) { e.preventDefault(); api_.prev(); } };
    document.addEventListener("keydown", key); let rt; const rs = () => { clearTimeout(rt); rt = setTimeout(layout, 120); }; addEventListener("resize", rs); document.addEventListener("fullscreenchange", rs);
    viewer.cleanup.push(() => { document.removeEventListener("keydown", key); removeEventListener("resize", rs); document.removeEventListener("fullscreenchange", rs); });
    let x0 = null; body.addEventListener("pointerdown", (e) => (x0 = e.clientX)); body.addEventListener("pointerup", (e) => { if (book && x0 != null && Math.abs(e.clientX - x0) > 60) (e.clientX < x0 ? api_.next : api_.prev)(); x0 = null; });
    layout(); return api_;
  }

  async function download(n) {
    const r = await api("POST", "/download", { id: n.id }); if (!r.ok) return toast(r.data.message || "Downloading isn't allowed for this file.");
    if (r.data.mode === "url") { const a = document.createElement("a"); a.href = r.data.url; a.download = r.data.name; a.rel = "noopener"; document.body.append(a); a.click(); a.remove(); return toast("Download started."); }
    toast("Preparing your personalised copy…");
    try { const L = await pdfLib(), out = await L.PDFDocument.create(); for (let k = 0; k < r.data.parts; k++) { const { buf } = await bytes(`/pdf?id=${n.id}&part=${k}&dl=1`), src = await L.PDFDocument.load(buf, { updateMetadata: false }); (await out.copyPages(src, src.getPageIndices())).forEach((pg) => out.addPage(pg)); }
      const url = URL.createObjectURL(new Blob([await out.save()], { type: "application/pdf" })), a = document.createElement("a"); a.href = url; a.download = r.data.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000); toast("Downloaded. This copy carries your name."); }
    catch { toast("The download couldn't be prepared. Please try again."); }
  }
  async function printDoc(n) {
    const r = await api("POST", "/print", { id: n.id }); if (!r.ok) return toast(r.data.message || "Printing isn't allowed for this file.");
    toast("Preparing pages for printing…"); let imgs = [];
    if (viewer.pdf) { if (viewer.pdf.S.total > 200) toast("Only the first 200 pages will print."); imgs = await viewer.pdf.images(200); } else { const c = $(".vmedia canvas", viewer.el); if (c) imgs = [c.toDataURL("image/jpeg", 0.9)]; }
    $("#print-area")?.remove(); const area = document.createElement("div"); area.id = "print-area"; area.innerHTML = imgs.map((s) => `<img src="${s}" alt="">`).join(""); document.body.append(area); document.body.classList.add("can-print");
    const done = () => { document.body.classList.remove("can-print"); area.remove(); removeEventListener("afterprint", done); }; addEventListener("afterprint", done); setTimeout(() => print(), 120);
  }
  async function shareDialog(n) {
    const r = await api("GET", "/colleagues"), people = r.ok ? r.data.items : [];
    const m = modal(`<div class="head"><h2>Share “${esc(n.name)}”</h2><button class="btn ghost icon" data-close aria-label="Close">${ic("x")}</button></div><p class="muted small">Colleagues get a notification with a link inside the workspace. They can open it only if they have access. There are no public links.</p>
      <input type="search" id="sh-q" placeholder="Search colleagues"><div class="picklist" id="sh-list">${people.map((u) => `<label><input type="checkbox" value="${u.id}"><span>${esc(u.name)}</span><small>${esc(u.email)}</small></label>`).join("") || `<p class="muted small" style="padding:8px">No colleagues yet.</p>`}</div>
      <label class="field"><span>Note (optional)</span><input type="text" id="sh-note" maxlength="200" placeholder="For the Hyderabad pitch on Friday"></label><div class="foot"><button class="btn" data-act="copylink" data-id="${n.id}">${ic("link")}Copy workspace link</button><button class="btn primary" id="sh-go">Send</button></div>`);
    $("#sh-q", m).addEventListener("input", (e) => { const q = e.target.value.toLowerCase(); $$("#sh-list label", m).forEach((l) => (l.hidden = !l.textContent.toLowerCase().includes(q))); });
    $("#sh-go", m).addEventListener("click", async () => { const ids = $$("#sh-list input:checked", m).map((x) => x.value); if (!ids.length) return toast("Choose at least one colleague."); const x = await api("POST", "/share", { id: n.id, userIds: ids, note: $("#sh-note", m).value }); if (!x.ok) return toast(x.data.message); m.close(); toast(`Shared with ${x.data.sent}${x.data.skipped ? `. ${x.data.skipped} couldn't receive it because they don't have access` : ""}.`); });
  }
  function infoPanel() {
    const ex = $(".vinfo", viewer.el); if (ex) return ex.remove(); const n = viewer.node, p = n.perm, y = (ok, t) => `<div class="${ok ? "y" : "n"}">${ic(ok ? "check" : "x")}${t}</div>`;
    const d = document.createElement("aside"); d.className = "vinfo"; d.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><h2>Details</h2><button class="btn ghost sm icon" data-act="vinfo" aria-label="Close details">${ic("x")}</button></div>
      ${n.description ? `<p>${esc(n.description)}</p>` : ""}<dl><dt>Type</dt><dd>${esc(TYPE_LABEL[n.type])}${n.ext ? ` (.${esc(n.ext)})` : ""}</dd>${n.size ? `<dt>Size</dt><dd>${size(n.size)}</dd>` : ""}${n.pages ? `<dt>Pages</dt><dd>${n.pages}</dd>` : ""}${n.category ? `<dt>Category</dt><dd>${esc(n.category)}</dd>` : ""}<dt>Updated</dt><dd>${stamp(n.updatedAt)}</dd><dt>Version</dt><dd>${n.version}</dd><dt>Location</dt><dd>${viewer.d.crumbs.slice(0, -1).map((c) => esc(c.name)).join(" / ")}</dd></dl>
      <div><h3 style="margin-bottom:8px">What you can do</h3><div class="perm-list">${y(true, "View")}${y(p.download, "Download")}${y(p.print, "Print")}${y(p.copy, "Copy text")}${y(p.share, "Share")}</div></div>
      ${p.watermark ? `<div class="notice">${ic("shield")}<span>This document is watermarked with your name and email.</span></div>` : ""}${p.confidential ? `<div class="notice bad">${ic("lock")}<span>Confidential. Each page you open is recorded.</span></div>` : ""}${p.expires ? `<div class="notice warn">${ic("clock")}<span>Available until ${stamp(p.expires)}.</span></div>` : ""}
      ${p.edit ? `<button class="btn" data-act="vedit">${ic("edit")}Edit description</button>` : ""}`;
    viewer.el.append(d);
  }

  /* ================= routing ================= */
  let adminP = null;
  const loadAdmin = () => (adminP ||= new Promise((res, rej) => { if (window.SWAdmin) return res(window.SWAdmin); const s = document.createElement("script"); s.src = "/sales/sales-admin.js?v=5"; s.onload = () => res(window.SWAdmin); s.onerror = () => { adminP = null; rej(new Error("admin")); }; document.head.appendChild(s); }));
  async function render() {
    const h = location.hash.replace(/^#\/?/, ""), [r, ...rest] = h.split("/"), arg = rest.join("/");
    if (r === "welcome" || r === "reset") { if (tok.get()) { await api("POST", "/auth/logout"); tok.set(""); ME = null; } return linkView(arg, r); }
    if (!tok.get()) { return r === "forgot" ? forgotView() : loginView(); }
    if (!ME) { const m = await api("GET", "/me"); if (!m.ok) { tok.set(""); return loginView(m.status === 401 ? "Your session has ended. Please sign in again." : m.data.message, "info"); } ME = m.data.me; }
    if (ME.mustChange) return changeView();
    if (!shellOn) shell();
    if (r === "file") { if (!$("#page").firstChild) { await go(ME.role === "admin" ? "admin" : "files", ""); } return openViewer(arg); }
    closeViewer(true); lastPage = location.hash || "#/files"; await go(r || (ME.role === "admin" ? "admin" : "files"), arg);
  }
  async function go(r, arg) {
    const page = $("#page"); scrollTo(0, 0);
    if (r === "admin") { if (ME.role !== "admin") { location.hash = "#/files"; return; } const k = { "": "activity", dashboard: "activity", logs: "activity", books: "files", announcements: "team", security: "settings" }[arg.split("/")[0]] ?? arg.split("/")[0]; setNav(`admin/${k}`); page.innerHTML = skel(4); try { const A = await loadAdmin(); await A.route(arg || "dashboard", page); } catch (e) { console.error(e); page.innerHTML = fail("The admin tools didn't load."); } return; }
    if (!["files", "search", "profile"].includes(r)) r = "files";   // older links (home, books, recent…) all land in Resources
    const fn = P[r]; setNav(r === "files" ? "files" : ""); document.title = `${{ files: "Resources", search: "Search", profile: "Your account" }[r]} · Skilido Sales Workspace`;
    await fn(page, arg); page.focus({ preventScroll: true });
  }
  addEventListener("hashchange", render);

  /* ---------- clicks ---------- */
  document.addEventListener("click", async (e) => {
    const el = e.target.closest("[data-act]"); if (!el) return; const a = el.dataset.act;
    if (a === "peek") { const i = el.previousElementSibling; i.type = i.type === "password" ? "text" : "password"; el.textContent = i.type === "password" ? "Show" : "Hide"; return; }
    if (a === "signout") return signOut();
    if (a === "menu") return $("#shell")?.classList.toggle("open");
    if (a === "account") return menu(el, [{ icon: "user", label: `${ME.name} · ${ME.email}`, run: () => (location.hash = "#/profile") }, { icon: "key", label: "Change password", run: () => (location.hash = "#/profile") }, "-", { icon: "logout", label: "Sign out", run: () => signOut() }]);
    if (a === "reload") return render();
    if (a === "view") { try { localStorage.setItem("sw.view", el.dataset.v); } catch {} return render(); }
    if (a === "fav") { e.preventDefault(); const on = el.getAttribute("aria-pressed") !== "true", r = await api("POST", "/fav", { id: el.dataset.id, on }); if (!r.ok) return toast(r.data.message); el.setAttribute("aria-pressed", on); el.classList.toggle("on", on); el.style.color = on ? (viewer ? "#FFC72C" : "#E3A200") : ""; if (viewer && viewer.node) viewer.node.fav = on; return toast(on ? "Added to favourites." : "Removed from favourites."); }
    if (a === "notices") { const r = await api("GET", "/notices"), items = r.ok ? r.data.items : []; menu(el, [...items.slice(0, 8).map((x) => ({ icon: x.nodeId ? "share" : "bell", label: `${x.read ? "" : "• "}${x.body}`, run: () => x.nodeId && (location.hash = `#/file/${x.nodeId}`) })), ...(items.length ? ["-", { icon: "check", label: "Mark all as read", run: () => api("POST", "/seen").then(refreshBadges) }] : [{ icon: "bell", label: "No notifications yet", run: () => {} }])]); return; }
    if (a === "copylink") { const url = `${location.origin}${location.pathname}#/file/${el.dataset.id}`; try { await navigator.clipboard.writeText(url); toast("Workspace link copied. It only opens for people with access."); } catch { toast(url); } return; }
    if (!viewer) return;
    const n = viewer.node;
    if (a === "vclose") return closeViewer();
    if (a === "vfull") { if (document.fullscreenElement) document.exitFullscreen(); else viewer.el.requestFullscreen?.().catch(() => toast("Full screen isn't available here.")); return; }
    if (a === "vzin" && viewer.pdf) return viewer.pdf.zoom(1.2); if (a === "vzout" && viewer.pdf) return viewer.pdf.zoom(1 / 1.2);
    if (a === "vnext" && viewer.pdf) return viewer.pdf.next(); if (a === "vprev" && viewer.pdf) return viewer.pdf.prev();
    if (a === "vdl") return download(n); if (a === "vprint") return printDoc(n); if (a === "vshare") return shareDialog(n); if (a === "vinfo") return infoPanel();
    if (a === "vcopy" && viewer.pdf) { try { await navigator.clipboard.writeText(await viewer.pdf.text()); toast("This page's text was copied."); } catch { toast("Copying didn't work in this browser."); } return; }
    if (a === "vedit") { const m = modal(`<div class="head"><h2>Edit description</h2></div><textarea id="ed-d" maxlength="1000">${esc(n.description)}</textarea><div class="foot"><button class="btn" data-close>Cancel</button><button class="btn primary" id="ed-s">Save</button></div>`); $("#ed-s", m).addEventListener("click", async () => { const r = await api("POST", "/describe", { id: n.id, description: $("#ed-d", m).value }); if (!r.ok) return toast(r.data.message); n.description = $("#ed-d", m).value; m.close(); infoPanel(); infoPanel(); toast("Saved."); }); }
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && viewer && !$(".modal") && !document.fullscreenElement) closeViewer(); });

  window.SW = { api, bytes, esc, ic, toast, size, when, stamp, badge, permChips, skel, empty, fail, modal, confirmBox, menu, pdfLib, pdfjs, me: () => ME, API, TYPE_LABEL, render, refreshBadges };
  render();
})();
