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
  function toast(m) { const t = $("#toast"); t.textContent = m; t.hidden = false; t.classList.remove("out", "in"); void t.offsetWidth; t.classList.add("in"); clearTimeout(toastT); toastT = setTimeout(() => { t.classList.add("out"); toastT = setTimeout(() => (t.hidden = true), 200); }, 3800); }
  /* leave animations: play the closing motion, then remove (instant when the user prefers less motion) */
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  function leave(el, ms = 180) { if (!el || el.dataset.leaving) return; el.dataset.leaving = "1"; if (calm()) return el.remove(); el.classList.add("out"); setTimeout(() => el.remove(), ms); }
  /* new page content rises in, a few blocks at a time */
  function enter(page) { if (calm()) return; [...page.children].forEach((c, i) => { c.style.animationDelay = `${Math.min(i, 5) * 45}ms`; c.classList.add("enter"); }); $$(".tile, .book, .row:not(.head)", page).slice(0, 18).forEach((c, i) => { c.style.animationDelay = `${80 + i * 28}ms`; c.classList.add("enter"); }); }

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
    const close = () => { if (m.dataset.leaving) return; leave(m); document.removeEventListener("keydown", key); if (onClose) onClose(); };
    const key = (e) => { if (e.key === "Escape") close(); };
    m.addEventListener("click", (e) => { if (e.target === m || e.target.closest("[data-close]")) close(); }); document.addEventListener("keydown", key);
    document.body.appendChild(m); setTimeout(() => { const f = $("input, select, textarea, button:not([data-close])", m); if (f) f.focus(); }, 30); m.close = close; return m;
  }
  function confirmBox(title, text, okLabel = "Confirm", danger = false) { return new Promise((res) => { const m = modal(`<div class="head"><h2>${title}</h2></div><p class="muted">${text}</p><div class="foot"><button class="btn" data-close>Cancel</button><button class="btn ${danger ? "danger solid" : "primary"}" data-ok>${okLabel}</button></div>`, { onClose: () => res(false) }); $("[data-ok]", m).addEventListener("click", () => { res(true); m.close(); }); }); }
  function menu(anchor, items) {
    $$(".menu").forEach((x) => x.remove()); const m = document.createElement("div"); m.className = "menu"; m.setAttribute("role", "menu");
    m.innerHTML = items.map((it, i) => (it === "-" ? "<hr>" : `<button role="menuitem" data-i="${i}" class="${it.danger ? "danger" : ""}">${ic(it.icon || "chev")}${esc(it.label)}</button>`)).join("");
    document.body.appendChild(m); const r = anchor.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
    m.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.right - w))}px`; m.style.top = `${r.bottom + 6 + h > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6}px`;
    const close = () => { leave(m, 140); document.removeEventListener("click", out, true); document.removeEventListener("keydown", esc_, true); }, out = (e) => { if (!m.contains(e.target)) close(); }, esc_ = (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); anchor.focus(); } };
    m.style.transformOrigin = `${r.right - w > 8 ? "right" : "left"} ${r.bottom + 6 + h > innerHeight ? "bottom" : "top"}`; document.addEventListener("keydown", esc_, true);
    m.addEventListener("click", (e) => { const b = e.target.closest("button[data-i]"); if (!b) return; close(); items[+b.dataset.i].run(); });
    setTimeout(() => document.addEventListener("click", out, true), 0); const f = $("button", m); if (f) f.focus();
  }

  /* ================= sign-in, invitation, reset ================= */
  /* the folder of sales files, drawn in SVG so it stays sharp at any size */
  const ART = `<svg class="auth-art" viewBox="0 0 440 330" aria-hidden="true" focusable="false"><defs>
    <linearGradient id="fa-back" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4C7BFF"/><stop offset="1" stop-color="#1D3CC4"/></linearGradient>
    <linearGradient id="fa-front" x1="0" y1="0" x2=".35" y2="1"><stop offset="0" stop-color="#6E9BFF" stop-opacity=".97"/><stop offset=".55" stop-color="#2F5BF0" stop-opacity=".96"/><stop offset="1" stop-color="#1A37C2"/></linearGradient>
    <linearGradient id="fa-lock" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#B6ECFF"/><stop offset="1" stop-color="#3A8CF5"/></linearGradient>
    <linearGradient id="fa-sheet" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F4F7FF"/><stop offset="1" stop-color="#D8E1FB"/></linearGradient>
    <radialGradient id="fa-glow"><stop offset="0" stop-color="#5B8CFF" stop-opacity=".85"/><stop offset="1" stop-color="#5B8CFF" stop-opacity="0"/></radialGradient>
    <filter id="fa-sh" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="6" stdDeviation="7" flood-color="#061046" flood-opacity=".35"/></filter></defs>
    <ellipse cx="220" cy="306" rx="190" ry="20" fill="url(#fa-glow)"/>
    <path d="M58 98q0-18 18-18h92q8 0 13 6l12 14h172q18 0 18 18v168q0 18-18 18H76q-18 0-18-18z" fill="url(#fa-back)"/>
    <rect x="130" y="22" width="210" height="160" rx="14" fill="url(#fa-sheet)" transform="rotate(5 235 102)" opacity=".9"/>
    <g filter="url(#fa-sh)">
      <g class="doc d1" transform="rotate(-13 120 112)"><rect x="80" y="56" width="82" height="108" rx="11" fill="#fff"/><rect x="92" y="76" width="46" height="30" rx="7" fill="#E5484D"/><text x="115" y="96" text-anchor="middle" font-family="Plus Jakarta Sans,Inter,sans-serif" font-size="14" font-weight="800" fill="#fff">PDF</text><rect x="92" y="118" width="56" height="5" rx="2.5" fill="#E3E8F5"/><rect x="92" y="130" width="40" height="5" rx="2.5" fill="#E3E8F5"/></g>
      <g class="doc d2" transform="rotate(-4 192 100)"><rect x="150" y="46" width="82" height="108" rx="11" fill="#fff"/><rect x="164" y="66" width="38" height="38" rx="9" fill="#F07A1A"/><text x="183" y="92" text-anchor="middle" font-family="Plus Jakarta Sans,Inter,sans-serif" font-size="20" font-weight="800" fill="#fff">P</text><rect x="164" y="116" width="54" height="5" rx="2.5" fill="#E3E8F5"/><rect x="164" y="128" width="38" height="5" rx="2.5" fill="#E3E8F5"/></g>
      <g class="doc d3" transform="rotate(5 262 104)"><rect x="220" y="50" width="82" height="108" rx="11" fill="#fff"/><rect x="234" y="70" width="38" height="38" rx="9" fill="#1F9D55"/><text x="253" y="96" text-anchor="middle" font-family="Plus Jakarta Sans,Inter,sans-serif" font-size="20" font-weight="800" fill="#fff">X</text><rect x="234" y="120" width="54" height="5" rx="2.5" fill="#E3E8F5"/><rect x="234" y="132" width="38" height="5" rx="2.5" fill="#E3E8F5"/></g>
      <g class="doc d4" transform="rotate(13 330 118)"><rect x="290" y="66" width="80" height="104" rx="11" fill="#fff"/><rect x="304" y="86" width="38" height="38" rx="9" fill="#6D4AE8"/><path d="M318 96v18l14-9z" fill="#fff"/><rect x="304" y="134" width="50" height="5" rx="2.5" fill="#E3E8F5"/></g>
    </g>
    <path d="M44 150q-2-16 14-16h324q16 0 14 16l-14 130q-2 16-18 16H76q-16 0-18-16z" fill="url(#fa-front)"/>
    <path d="M58 134h324q16 0 14 16" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="2"/>
    <image href="/assets/brand/skilido-light.webp" x="140" y="196" width="160" height="48"/>
    <g class="lock" filter="url(#fa-sh)"><rect x="326" y="236" width="70" height="70" rx="18" fill="url(#fa-lock)"/><rect x="326.5" y="236.5" width="69" height="69" rx="17.5" fill="none" stroke="#fff" stroke-opacity=".6"/><path d="M350 266v-7a11 11 0 0 1 22 0v7" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/><rect x="344" y="264" width="34" height="27" rx="6" fill="#fff"/><circle cx="361" cy="276" r="3.6" fill="#2F6FE0"/><rect x="359.5" y="277" width="3" height="7" rx="1.5" fill="#2F6FE0"/></g></svg>`;
  const authSide = `<aside class="auth-side"><span class="auth-arc a1" aria-hidden="true"></span><span class="auth-arc a2" aria-hidden="true"></span><div class="auth-side-in"><img class="auth-logo" src="/assets/brand/skilido-light.webp" alt="Skilido" width="150" height="46"><div class="auth-copy"><h1>Sales <span>Workspace</span></h1><p>Your central space for sales resources, books, decks, pricing, and more.</p></div>${ART}</div></aside>`;
  const inField = (id, label, icon, type, auto, ph, extra = "") => `<label class="field" for="${id}"><span>${label}</span><div class="inp">${ic(icon)}<input id="${id}" type="${type}" autocomplete="${auto}" placeholder="${ph}" required ${extra}></div></label>`;
  const pwField = (id, label, auto, hint = "", ph = "Enter your password") => `<label class="field" for="${id}"><span>${label}</span><div class="inp pw">${ic("lock")}<input id="${id}" type="password" autocomplete="${auto}" placeholder="${ph}" required minlength="${auto === "new-password" ? 10 : 1}" maxlength="128"><button type="button" data-act="peek" aria-label="Show password" aria-pressed="false">Show</button></div>${hint ? `<small>${hint}</small>` : ""}</label>`;
  const arrow = `<svg class="ic" aria-hidden="true" viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`;
  /* the side panel stays put between sign-in screens; only the card changes, with a short fade */
  function authPage(inner) {
    const fresh = !$(".auth", app); shellOn = false;
    if (fresh) app.innerHTML = `<div class="auth">${authSide}<main class="auth-main"><div class="auth-card"></div></main></div>`;
    const card = $(".auth-card", app); card.innerHTML = inner; card.classList.remove("in"); void card.offsetWidth; card.classList.add("in");
    const f = $("input", card); if (f) f.focus({ preventScroll: true });
  }
  const busy = (b, on, label) => { b.disabled = on; b.classList.toggle("busy", on); if (label) b.querySelector(".lbl").textContent = label; };
  function loginView(msg = "", kind = "bad") {
    authPage(`<div class="auth-h"><h2>Sign in</h2><p class="lead">Use your Skilido work email to access Sales Workspace.</p></div>${msg ? `<div class="auth-msg ${kind}" role="alert">${esc(msg)}</div>` : ""}
      <form id="f-login" novalidate>${inField("l-email", "Work email", "mail", "email", "username", "name@skilido.com")}${pwField("l-pass", "Password", "current-password")}
      <button class="btn primary go" type="submit"><span class="lbl">Sign in</span>${arrow}</button></form><a class="auth-link" href="#/forgot">Forgot password?</a>`);
    $("#f-login").addEventListener("submit", async (e) => { e.preventDefault(); const b = $("button[type=submit]", e.target), email = $("#l-email").value.trim().toLowerCase(), pass = $("#l-pass").value;
      if (!/@skilido\.com$/.test(email)) { loginView("Use your @skilido.com work email."); $("#l-email").value = email; return; }
      if (!pass) { loginView("Enter your password."); $("#l-email").value = email; $("#l-pass").focus(); return; }
      busy(b, true, "Signing in…"); const r = await api("POST", "/auth/login", { email, password: pass }); busy(b, false, "Sign in");
      if (!r.ok) { loginView(r.data.message || "That didn't work. Please try again."); $("#l-email").value = email; $("#l-pass").focus(); return; }
      tok.set(r.data.token); ME = r.data.me; location.hash = ME.role === "admin" ? "#/admin" : "#/files"; render(); });
  }
  function forgotView() {
    authPage(`<div class="auth-h"><h2>Forgot your password?</h2><p class="lead">Enter your work email and we'll help you set a new one.</p></div><form id="f-forgot" novalidate>${inField("fg-email", "Work email", "mail", "email", "username", "name@skilido.com")}<button class="btn primary go" type="submit"><span class="lbl">Send reset link</span>${arrow}</button></form><a class="auth-link" href="#/login">Back to sign in</a>`);
    $("#f-forgot").addEventListener("submit", async (e) => { e.preventDefault(); const email = $("#fg-email").value.trim().toLowerCase(); if (!/@skilido\.com$/.test(email)) return toast("Use your @skilido.com work email.");
      const b = $("button[type=submit]", e.target); busy(b, true, "Sending…"); const r = await api("POST", "/auth/forgot", { email }); busy(b, false, "Send reset link"); if (!r.ok) return toast(r.data.message || "Please try again.");
      authPage(`<div class="auth-done">${ic("mail")}</div><div class="auth-h"><h2>Check your inbox</h2><p class="lead">${r.data.email ? `If <b>${esc(email)}</b> has an account, a reset link is on its way. It works once and expires after 24 hours.` : "If that email has an account, your Skilido administrator will send you a reset link. Links work once and expire after 24 hours."}</p></div><a class="btn" href="#/login">Back to sign in</a>`); });
  }
  /* a new password: one quiet hint line that turns green when the password meets the server's rules */
  const pwOk = (a) => a.length >= 10 && /[a-z]/i.test(a) && /\d/.test(a);
  const hintHTML = `<p class="pw-hint" id="pw-hint">At least 10 characters, with letters and a number.</p>`;
  function watchPw(i1, i2) { const h = $("#pw-hint"), up = () => { const good = pwOk(i1.value), same = !!i2.value && i1.value === i2.value; h.classList.toggle("ok", good && same); h.textContent = !good ? "At least 10 characters, with letters and a number." : !i2.value ? "Now type it again to confirm." : same ? "Looks good." : "The two passwords don't match yet."; }; i1.addEventListener("input", up); i2.addEventListener("input", up); return () => pwOk(i1.value) && i1.value === i2.value; }
  async function linkView(token, mode) {
    authPage(`<div class="auth-h"><h2>${mode === "welcome" ? "Set your password" : "Reset your password"}</h2><p class="lead">Checking your link…</p></div>${skel(2)}`); const r = await api("POST", "/auth/link", { token });
    if (!r.ok) return authPage(`<div class="auth-h"><h2>This link has expired</h2><p class="lead">${esc(r.data.message || "It may have been used already.")}</p></div><a class="btn" href="#/login">Go to sign in</a>`);
    const invite = r.data.kind === "invite", label = invite ? "Set password" : "Reset password";
    authPage(`<div class="auth-h"><h2>${invite ? "Set your password" : "Reset your password"}</h2><p class="lead">For <b>${esc(r.data.email)}</b></p></div>
      <form id="f-set" novalidate>${pwField("s-p1", "New password", "new-password", "", "Create a password")}${pwField("s-p2", "Confirm password", "new-password", "", "Type it again")}${hintHTML}<div class="auth-msg bad" id="s-msg" role="alert" hidden></div><button class="btn primary go" type="submit"><span class="lbl">${label}</span>${arrow}</button></form><a class="auth-link" href="#/login">Back to sign in</a>`);
    const ok = watchPw($("#s-p1"), $("#s-p2"));
    $("#f-set").addEventListener("submit", async (e) => { e.preventDefault(); const a = $("#s-p1").value, m = $("#s-msg"), b = $("button[type=submit]", e.target); m.hidden = true;
      if (!ok()) { m.textContent = a !== $("#s-p2").value && pwOk(a) ? "The two passwords don't match." : "Use at least 10 characters, with letters and a number."; m.hidden = false; return; }
      busy(b, true, "Saving…"); const x = await api("POST", "/auth/set-password", { token, password: a }); busy(b, false, label); if (!x.ok) { m.textContent = x.data.message || "Please try again."; m.hidden = false; return; }
      history.replaceState(null, "", location.pathname + "#/"); if (x.data.pending) return authPage(`<div class="auth-h"><h2>Password saved</h2><p class="lead">An administrator needs to approve your account before you can sign in.</p></div><a class="btn" href="#/login">Go to sign in</a>`);
      tok.set(x.data.token); ME = x.data.me; toast("Password saved."); render(); });
  }
  function changeView() {
    authPage(`<div class="auth-h"><h2>Set your password</h2><p class="lead">Replace the temporary password you were given.</p></div><form id="f-ch" novalidate>${pwField("c-cur", "Temporary password", "current-password", "", "Temporary password")}${pwField("c-p1", "New password", "new-password", "", "Create a password")}${pwField("c-p2", "Confirm password", "new-password", "", "Type it again")}${hintHTML}<div class="auth-msg bad" id="c-msg" role="alert" hidden></div><button class="btn primary go" type="submit"><span class="lbl">Set password</span>${arrow}</button></form><button class="auth-link" data-act="signout">Sign out</button>`);
    const ok = watchPw($("#c-p1"), $("#c-p2"));
    $("#f-ch").addEventListener("submit", async (e) => { e.preventDefault(); const m = $("#c-msg"); m.hidden = true; if (!ok()) { m.textContent = "Use at least 10 characters, with letters and a number, typed the same twice."; m.hidden = false; return; } const b = $("button[type=submit]", e.target); busy(b, true, "Saving…"); const r = await api("POST", "/auth/password", { current: $("#c-cur").value, password: $("#c-p1").value }); busy(b, false, "Set password"); if (!r.ok) { m.textContent = r.data.message; m.hidden = false; return; } ME.mustChange = false; toast("Password saved."); render(); });
  }
  async function signOut(msg) {
    if (tok.get() && !msg) await api("POST", "/auth/logout"); tok.set(""); ME = null; closeViewer(true); $$(".modal, .drawer, .menu").forEach((x) => x.remove());
    history.replaceState(null, "", location.pathname + "#/login"); loginView(msg || "You're signed out.", msg ? "info" : "ok");
  }

  /* ================= the workspace shell ================= */
  /* the team has one place: Resources. Administrators get four tabs. */
  const TEAM_NAV = [["files", "Home", "home"], ["favs", "Favourites", "star"]];
  const ADMIN_NAV = [["admin/files", "Files", "folder"], ["admin/team", "Team", "users"], ["admin/activity", "Activity", "activity"], ["admin/settings", "Settings", "settings"]];
  function shell() {
    const isAdmin = ME.role === "admin", nav = (list) => list.map(([k, l, i]) => `<a href="#/${k}" data-nav="${k}">${ic(i)}<span>${l}</span></a>`).join("");
    const top = `<form class="search" id="f-search" role="search">${ic("search")}<input type="search" id="q" placeholder="Search files and folders" aria-label="Search" autocomplete="off"></form><span class="grow"></span>
        <button class="btn ghost icon bell" data-act="notices" aria-label="Notifications">${ic("bell")}<i id="bell-dot" hidden></i></button>`;
    if (!isAdmin) {
      /* the sales team: a slim two-tab rail (Home, Favourites), the top bar, and the page */
      app.innerHTML = `<div class="shell solo" id="shell"><header class="top" id="top"><a class="brand" href="#/files"><img src="/assets/brand/skilido-dark.webp" alt="Skilido" width="96" height="29"><span>Sales<br>Workspace</span></a>${top}
          <button class="av-btn" data-act="account" aria-label="Your account" aria-haspopup="menu"><span class="av">${esc(ME.name.trim()[0] || "S")}</span></button></header>
        <nav class="rail" aria-label="Workspace">${TEAM_NAV.map(([k, l, i]) => `<a href="#/${k}" data-nav="${k}" title="${l}">${ic(i)}<span>${l}</span></a>`).join("")}</nav>
        <main class="page" id="page" tabindex="-1"></main></div>`;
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
  function setNav(k) { $$(".rail a").forEach((a) => (a.dataset.nav === k ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"))); $$(".nav a").forEach((a) => (a.dataset.nav === k ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"))); const s = $("#shell"); if (s) s.classList.remove("open"); }

  /* ---------- tiles and rows ---------- */
  const meta = (it) => [it.type === "folder" ? `${it.children ?? 0} item${it.children === 1 ? "" : "s"}` : TYPE_LABEL[it.type] || "", it.pages ? `${it.pages} pages` : "", it.type !== "folder" ? size(it.size) : ""].filter(Boolean).join(" · ");
  const href = (it) => (it.kind === "folder" ? `#/files/${it.id}` : `#/file/${it.id}`);
  function tile(it) {
    const tags = `${it.kind === "file" && it.isNew ? `<span class="chip new">New</span>` : ""}${permChips(it.perm)}`;
    const sub = [meta(it), it.kind === "file" ? it.path : ""].filter(Boolean).map(esc).join(" · ").replace(/ · /g, '<span class="dot">·</span>');
    /* one card for folders and files: icon, name and details in a row, access chips under the name, a menu at the top right */
    return `<article class="tile ${it.kind}" data-id="${it.id}"><a class="tile-link" href="${href(it)}" aria-label="Open ${esc(it.name)}"></a>${badge(it)}<div class="tile-t"><b>${esc(it.name)}</b><small>${sub}</small>${tags ? `<div class="tags">${tags}</div>` : ""}</div><button class="tile-more" data-act="more" data-id="${it.id}" aria-label="More options for ${esc(it.name)}" aria-haspopup="menu">${ic("dots")}</button></article>`;
  }
  function rowsHTML(items, { head = true } = {}) {
    if (!items.length) return "";
    return `<div class="rows" role="list">${head ? `<div class="row head" role="presentation"><span></span><span>Name</span><span class="c">Access</span><span class="c">Size</span><span class="c">Updated</span><span></span></div>` : ""}${items.map((it) => `<div class="row" role="listitem"><a href="${href(it)}" style="display:contents;color:inherit">${badge(it)}<span><b>${esc(it.name)}</b><small>${esc(it.path || meta(it))}${it.viewedAt ? ` · viewed ${when(it.viewedAt)}` : ""}</small></span></a><span class="c">${permChips(it.perm) || `<span class="chip ok">${ic("check")}Standard</span>`}${it.isNew ? ` <span class="chip new">New</span>` : ""}</span><span class="c">${it.kind === "folder" ? "—" : size(it.size)}</span><span class="c">${when(it.publishedAt || it.updatedAt)}</span><span></span></div>`).join("")}</div>`;
  }
  const viewMode = () => { try { return localStorage.getItem("sw.view") || "grid"; } catch { return "grid"; } };
  const CARDS = new Map();
  function itemsHTML(items) { items.forEach((x) => CARDS.set(x.id, x)); const folders = items.filter((i) => i.kind === "folder"), books = items.filter((i) => i.kind === "file" && i.book), files = items.filter((i) => i.kind === "file" && !i.book); if (viewMode() === "list") return rowsHTML(items); return !books.length ? `<div class="grid">${[...folders, ...files].map(tile).join("")}</div>` : `${folders.length ? `<div class="grid" style="margin-bottom:${files.length || books.length ? 18 : 0}px">${folders.map(tile).join("")}</div>` : ""}${books.length ? `<div class="shelf" style="margin-bottom:${files.length ? 18 : 0}px">${books.map(bookHTML).join("")}</div>` : ""}${files.length ? `<div class="grid">${files.map(tile).join("")}</div>` : ""}`; }
  const viewToggle = () => `<div class="seg" role="group" aria-label="View"><button data-act="view" data-v="grid" aria-pressed="${viewMode() === "grid"}">${ic("grid")}<span class="sr">Grid</span></button><button data-act="view" data-v="list" aria-pressed="${viewMode() === "list"}">${ic("list")}<span class="sr">List</span></button></div>`;

  /* ================= team pages ================= */
  const P = {
    async files(el, id) {
      el.innerHTML = skel(4); const atTop = !id || id === ROOT;
      const [r, an] = await Promise.all([api("GET", `/folder${id ? `?id=${encodeURIComponent(id)}` : ""}`), atTop ? api("GET", "/announcements") : null]); if (!r.ok) return (el.innerHTML = fail(r.data.message)); const d = r.data;
      const crumbs = d.crumbs[0] && d.crumbs[0].id !== ROOT ? [{ id: ROOT, name: "Resources" }, ...d.crumbs] : d.crumbs.map((c) => (c.id === ROOT ? { ...c, name: "Resources" } : c));
      const news = an && an.ok ? an.data.items.filter((x) => x.isNew || x.pinned).slice(0, 2) : [];
      const first = ME.name.split(" ")[0], n = d.items.length;
      el.innerHTML = `${atTop ? `<section class="hello"><h1>Hi ${esc(first)}</h1><p>Everything the Skilido team has shared <em>with you</em>. Open a folder to find sales decks, brochures, pricing, and books.</p></section>` : `<nav class="crumbs" aria-label="Folder path">${crumbs.map((c, i) => (i === crumbs.length - 1 ? `<span aria-current="page">${esc(c.name)}</span>` : `<a href="#/files${c.id === ROOT ? "" : "/" + c.id}">${i === 0 ? ic("back") : ""}${esc(c.name)}</a>${ic("chev")}`)).join("")}</nav>`}
        ${news.length ? `<div class="ann">${news.map(annHTML).join("")}</div>` : ""}
        <section class="res"><div class="res-h"><span class="res-ic">${ic(atTop ? "layers" : "folder")}</span><div class="res-t"><h2>${atTop ? "Resources" : esc(d.folder.name)}</h2><p>${atTop ? "Shared sales files and folders for your day-to-day work." : esc(d.folder.description || `${n} item${n === 1 ? "" : "s"}`)}</p></div>${atTop ? "" : `<div class="tags">${permChips(d.folder.perm)}</div>`}${viewToggle()}</div>
        ${n ? itemsHTML(d.items) : `<div class="panel">${empty("folder", "This folder is empty", "Files appear here when an administrator publishes them.")}</div>`}</section>`;
      paintCovers(el);
      if (news.some((x) => x.isNew)) setTimeout(() => api("POST", "/seen").then(refreshBadges), 5000);
    },
    async favs(el) {
      el.innerHTML = skel(3); const r = await api("GET", "/favourites"); if (!r.ok) return (el.innerHTML = fail(r.data.message)); const items = r.data.items;
      el.innerHTML = `<section class="res"><div class="res-h"><span class="res-ic star">${ic("star")}</span><div class="res-t"><h2>Favourites</h2><p>${items.length ? `${items.length} saved for quick access.` : "Files and folders you star appear here."}</p></div>${items.length ? viewToggle() : ""}</div>
        ${items.length ? itemsHTML(items) : `<div class="panel">${empty("star", "No favourites yet", "Open the ••• menu on any file or folder and choose “Add to favourites”.", `<a class="btn" href="#/files">Browse Resources</a>`)}</div>`}</section>`;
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
    if (!viewer) return; viewer.cleanup.forEach((f) => { try { f(); } catch {} }); if (viewer.pdf) viewer.pdf.destroy(); if (silent) viewer.el.remove(); else leave(viewer.el, 200); viewer = null; document.documentElement.style.overflow = "";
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
  const loadAdmin = () => (adminP ||= new Promise((res, rej) => { if (window.SWAdmin) return res(window.SWAdmin); const s = document.createElement("script"); s.src = "/sales/sales-admin.js?v=7"; s.onload = () => res(window.SWAdmin); s.onerror = () => { adminP = null; rej(new Error("admin")); }; document.head.appendChild(s); }));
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
    if (!["files", "search", "profile", "favs"].includes(r)) r = "files";   // older links (home, books, recent…) all land in Resources
    if (r !== "search" && $("#q")) $("#q").value = "";
    const fn = P[r]; setNav(r === "files" || r === "favs" ? r : ""); document.title = `${{ files: "Resources", search: "Search", profile: "Your account", favs: "Favourites" }[r]} · Skilido Sales Workspace`;
    await fn(page, arg); enter(page); page.focus({ preventScroll: true });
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
    if (a === "more") { e.preventDefault(); const it = CARDS.get(el.dataset.id); if (!it) return; const url = `${location.origin}${location.pathname}${href(it)}`;
      return menu(el, [{ icon: it.kind === "folder" ? "folder" : "eye", label: it.kind === "folder" ? "Open folder" : "Open", run: () => (location.hash = href(it)) },
        { icon: "star", label: it.fav ? "Remove from favourites" : "Add to favourites", run: async () => { const r = await api("POST", "/fav", { id: it.id, on: !it.fav }); if (!r.ok) return toast(r.data.message); it.fav = !it.fav; toast(it.fav ? "Added to favourites." : "Removed from favourites."); if (/^#\/favs/.test(location.hash)) render(); } },
        { icon: "link", label: "Copy workspace link", run: async () => { try { await navigator.clipboard.writeText(url); toast("Link copied. It only opens for people with access."); } catch { toast(url); } } }]); }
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
