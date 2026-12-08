/* Skilido One · school screens: Life Lab, Assessments and Books for students; the page-turning book reader.
 * Teacher screens (Teach, Classwork, Review, Classroom mode) are in school-teach.js and load only for teachers.
 * Self-contained: list screens mount into any element marked data-sx-view; detail screens open as a full-screen layer
 * on top of whatever is showing (the laptop site, the learning portal or the phone app). All data comes from the
 * learning service; nothing here is sample content. */
(() => {
  "use strict";
  if (window.SkilidoSchool) return;
  const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && (() => { try { return sessionStorage.getItem("skilido.learnmock"); } catch { return null; } })();
  const BASE = LOCAL ? location.origin + "/staging/learn" : "https://qpcdaelthbydyldpetrx.supabase.co/functions/v1/learn", TK = "skilido.lt";
  const token = () => { try { return localStorage.getItem(TK) || sessionStorage.getItem(TK) || ""; } catch { return ""; } };
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const ic = (id, cls = "ic") => `<svg class="${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
  let KIT = null, ME = null, toastT = null;

  async function api(method, path, body, ms = 15000) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
    try {
      const r = await fetch(BASE + path, { method, signal: ctl.signal, headers: { ...(method === "POST" ? { "content-type": "application/json" } : {}), ...(token() ? { "x-sk-learn": token() } : {}) }, body: method === "POST" ? JSON.stringify(body || {}) : undefined });
      return { ok: r.ok, status: r.status, data: (await r.json().catch(() => null)) || {} };
    } catch { return { ok: false, status: 0, data: { message: navigator.onLine === false ? "You're offline. Your work is safe on this page; try again when you're connected." : "We couldn't reach Skilido. Please try again." } }; }
    finally { clearTimeout(t); }
  }
  function toast(msg) { const t = $("#toast"); if (!t) return; t.textContent = msg; t.hidden = false; t.classList.remove("out"); clearTimeout(toastT); toastT = setTimeout(() => { t.classList.add("out"); setTimeout(() => (t.hidden = true), 220); }, 3600); }
  async function me(force) { if (KIT && KIT.state() && !force) return (ME = KIT.state()); if (ME && !force) return ME; if (KIT && force) { await KIT.refresh(); return (ME = KIT.state()); } const r = await api("GET", "/state"); return (ME = r.ok ? r.data : ME); }

  /* ---------- small view helpers ---------- */
  const day = (d) => new Date(d).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
  const time = (d) => new Date(d).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  const until = (d) => { const ms = new Date(d) - Date.now(), a = Math.abs(ms), s = a < 36e5 ? `${Math.max(1, Math.round(a / 6e4))} min` : a < 2 * 864e5 ? `${Math.round(a / 36e5)} hours` : `${Math.round(a / 864e5)} days`; return ms >= 0 ? `${s} left` : `${s} late`; };
  const size = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
  const skel = (n = 3) => `<div class="sx-skel" aria-busy="true" aria-label="Loading">${"<i></i>".repeat(n)}</div>`;
  const empty = (icon, title, text, more = "") => `<div class="sx-empty">${ic(icon)}<b>${title}</b><p>${text}</p>${more}</div>`;
  const fail = (msg) => empty("shield", "We couldn't load this", esc(msg || "Please try again."), `<button class="sx-btn" data-sx-act="retry">Try again</button>`);
  const art = (name, cls = "") => `<img class="${cls}" src="assets/art/${esc(name || "x-lifelab")}.webp" alt="" decoding="async" loading="lazy" data-sx-img>`;
  const dots = (n, of = 3) => `<span class="sx-diff" role="img" aria-label="Difficulty ${n} of ${of}">${[...Array(of)].map((_, i) => `<i class="${i < n ? "on" : ""}"></i>`).join("")}</span>`;
  const ring = (pct, label = "") => { const r = 52, C = 2 * Math.PI * r; return `<span class="sx-ring" role="img" aria-label="${pct} percent ${label}"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="${r}" class="bg"/><circle cx="60" cy="60" r="${r}" class="fg" stroke-dasharray="${C}" style="--off:${C * (1 - pct / 100)};--full:${C}"/></svg><b>${pct}<i>%</i></b></span>`; };
  const KIND = { "real-world": ["Real-world problem", "leaf"], "case-study": ["Company case study", "library"], business: ["Business challenge", "store"], everyday: ["Everyday life", "home"] };
  const LAB = { open: ["Open", ""], joined: ["Started", "run"], draft: ["In progress", "run"], overdue: ["Past deadline", "bad"], reviewed: ["Checked · with teacher", "wait"], approved: ["Approved", "ok"], resubmit: ["Improve and resubmit", "warn"] };
  const WORK = { todo: ["To do", ""], draft: ["Draft saved", "run"], overdue: ["Overdue", "bad"], submitted: ["Handed in", "wait"], evaluated: ["Marked", "ok"], resubmit: ["Improve and hand in again", "warn"] };
  const WKIND = { activity: ["Activity", "sparkle"], homework: ["Homework", "home"], assessment: ["Assessment", "checkbox"] };
  const pill = (t, k = "") => `<span class="sx-pill ${k}">${t}</span>`;
  const fileChip = (f, del) => `<span class="sx-file" data-id="${esc(f.id)}">${ic(f.kind === "image" ? "image" : f.kind === "video" ? "video" : "file")}<span><b>${esc(f.name)}</b><small>${size(f.size)}</small></span>${f.url ? `<a href="${esc(f.url)}" target="_blank" rel="noopener" aria-label="Open ${esc(f.name)}">${ic("ext")}</a>` : ""}${del ? `<button type="button" data-sx-act="unfile" data-id="${esc(f.id)}" aria-label="Remove ${esc(f.name)}">${ic("x")}</button>` : ""}</span>`;
  const preview = (f) => f.kind === "image" ? `<a class="sx-prev img" href="${esc(f.url)}" target="_blank" rel="noopener"><img src="${esc(f.url)}" alt="${esc(f.name)}" loading="lazy"></a>` : f.kind === "video" ? `<div class="sx-prev vid"><video src="${esc(f.url)}" controls preload="metadata"></video></div>` : f.kind === "pdf" ? `<div class="sx-prev pdf"><iframe src="${esc(f.url)}" title="${esc(f.name)}" loading="lazy"></iframe>${fileChip(f)}</div>` : fileChip(f);

  /* ---------- uploads: straight to private storage with a one-time link ---------- */
  const MIME = { image: "image/png,image/jpeg,image/webp,image/gif", pdf: "application/pdf", doc: ".doc,.docx,.ppt,.pptx,.txt,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/plain", video: "video/mp4,video/webm,video/quicktime" };
  function pick(kinds) { return new Promise((res) => { const i = document.createElement("input"); i.type = "file"; i.multiple = true; i.accept = kinds.map((k) => MIME[k]).filter(Boolean).join(","); i.onchange = () => res([...i.files]); i.oncancel = () => res([]); i.click(); }); }
  async function upload(file) {
    const s = await api("POST", "/file/sign", { name: file.name, mime: file.type || "application/octet-stream", size: file.size }); if (!s.ok) { toast(s.data.message || "That file couldn't be added."); return null; }
    try { const u = s.data.upload, r = await fetch(u.url, { method: u.method, headers: u.headers, body: file }); if (!r.ok) throw 0; } catch { toast(`"${file.name}" didn't upload. Check your connection and try again.`); return null; }
    return { id: s.data.id, name: s.data.name, kind: s.data.kind, size: s.data.size, url: URL.createObjectURL(file) };
  }

  /* ---------- hosts (list screens) and layers (detail screens) ---------- */
  const VIEWS = {}, LAYERS = {}, ACT = {}, stack = [];
  async function paint(host) { const v = VIEWS[host.dataset.sxView]; if (!v) return; host.classList.add("sx"); if (!host.firstChild) host.innerHTML = skel(); try { await v(host); } catch (e) { console.error(e); host.innerHTML = fail(); } }
  const repaint = () => $$("[data-sx-view]").forEach(paint);
  function fill(root = document) { $$("[data-sx-view]", root).forEach((h) => { if (!h.dataset.sxOn) { h.dataset.sxOn = "1"; paint(h); } }); pulseOn(); }
  async function open(name, arg, opts = {}) {
    const el = document.createElement("div"); el.className = `sx sx-layer sx-l-${name}${opts.full ? " sx-full" : ""}`; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true");
    el.innerHTML = `<header class="sx-lhead"><button class="sx-back" data-sx-act="close" aria-label="Back">${ic("back")}<span>Back</span></button><b class="sx-ltitle"></b><span class="sx-lsave" aria-live="polite"></span></header><div class="sx-lbody">${skel(4)}</div>`;
    document.body.appendChild(el); document.documentElement.classList.add("sx-lock"); const L = { name, arg, el, body: $(".sx-lbody", el), title: (t) => ($(".sx-ltitle", el).textContent = t), saved: (t) => ($(".sx-lsave", el).textContent = t), opener: document.activeElement };
    stack.push(L); try { history.pushState({ sx: stack.length }, ""); } catch {}
    requestAnimationFrame(() => el.classList.add("in")); $(".sx-back", el).focus({ preventScroll: true });
    try { await LAYERS[name](L); } catch (e) { console.error(e); L.body.innerHTML = fail(); }
    return L;
  }
  function shut() { const L = stack.pop(); if (!L) return; if (L.onClose) L.onClose(); L.el.classList.remove("in"); setTimeout(() => L.el.remove(), reduce.matches ? 0 : 220); if (!stack.length) document.documentElement.classList.remove("sx-lock"); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); if (L.opener && L.opener.focus) try { L.opener.focus({ preventScroll: true }); } catch {} repaint(); }
  const close = () => { if (history.state && history.state.sx) history.back(); else shut(); };
  addEventListener("popstate", () => { if (stack.length && !(history.state && history.state.sx >= stack.length)) shut(); });
  const top = () => stack[stack.length - 1];
  document.addEventListener("click", (e) => { const el = e.target.closest("[data-sx-act]"); if (!el || !el.closest(".sx")) return; const f = ACT[el.dataset.sxAct]; if (f) { if (el.tagName !== "A" || el.getAttribute("href") === "#") e.preventDefault(); f(el, e); } });
  document.addEventListener("keydown", (e) => { const L = top(); if (!L) return; if (e.key === "Escape") { e.preventDefault(); close(); } else if (L.onKey) L.onKey(e); });
  document.addEventListener("error", (e) => { const t = e.target; if (t && t.matches && t.matches("img[data-sx-img]")) t.style.visibility = "hidden"; }, true);
  ACT.close = close; ACT.retry = (el) => { const h = el.closest("[data-sx-view]"); if (h) { h.innerHTML = ""; paint(h); } else { const L = top(); if (L) { L.body.innerHTML = skel(4); LAYERS[L.name](L); } } };
  ACT.open = (el) => open(el.dataset.layer, el.dataset.id, { full: el.dataset.full === "1" });

  /* live updates: a light poll; list screens repaint when something changed for this person */
  let pulseT = null, sig = null;
  function pulseOn() { if (pulseT) return; pulseT = setInterval(async () => { if (document.hidden || !token() || (!$("[data-sx-view]") && !stack.length)) return; const r = await api("GET", "/pulse"); if (!r.ok) return; if (sig != null && r.data.sig !== sig) { await me(true); if (!stack.length) repaint(); if (KIT && KIT.pulse) KIT.pulse(r.data); } sig = r.data.sig; }, 20000); }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && $("[data-sx-view]") && !stack.length) repaint(); });

  /* ================= Life Lab: the challenge board ================= */
  const labCard = (c) => { const [k, ki] = KIND[c.kind] || KIND.everyday, [st, sk] = LAB[c.status] || LAB.open, mine = c.status !== "open";
    return `<button class="sx-ch ${mine ? "mine" : ""} st-${c.status}" data-sx-act="open" data-layer="challenge" data-id="${esc(c.id)}" style="--c:${esc(c.colour)}">
      <span class="sx-ch-art">${art(c.art)}<span class="sx-ch-kind">${ic(ki)}${k}</span></span>
      <span class="sx-ch-b"><b>${esc(c.title)}</b><small>${esc(c.tagline)}</small>
        <span class="sx-ch-meta"><span>${dots(c.difficulty)}${["Starter", "Stretch", "Expert"][c.difficulty - 1]}</span><span>${ic("clock")}${c.days} days</span><span>${ic("star")}${c.stars}</span></span>
        ${mine ? `<span class="sx-ch-foot">${pill(c.status === "approved" ? `${ic("check")}${c.score}% · ${c.earned} stars` : st, sk)}${c.dueAt && !["approved", "reviewed"].includes(c.status) ? `<em class="${new Date(c.dueAt) < new Date() ? "late" : ""}">${ic("cal")}${day(c.dueAt)} · ${until(c.dueAt)}</em>` : ""}</span>` : `<span class="sx-ch-foot"><span class="sx-ch-go">Take the challenge ${ic("arrow")}</span></span>`}</span></button>`; };
  VIEWS.lab = async (host) => {
    const r = await api("GET", "/lab"); if (!r.ok) return (host.innerHTML = fail(r.data.message)); const d = r.data, u = (await me()) || { me: {} };
    const mine = d.challenges.filter((c) => c.status !== "open"), open_ = d.challenges.filter((c) => c.status === "open"), act = mine.filter((c) => c.status !== "approved"), done = mine.filter((c) => c.status === "approved");
    const f = host.dataset.kind || "all", shown = open_.filter((c) => f === "all" || c.kind === f), kinds = [...new Set(open_.map((c) => c.kind))], goal = d.next ? Math.min(100, Math.round(d.stars / d.next.at * 100)) : 100;
    host.innerHTML = `<section class="sx-hero lab"><div class="sx-hero-t"><span class="sx-eyebrow">Life Lab · real problems, your solutions</span><h1 tabindex="-1">${esc((u.me.name || "").split(" ")[0] || "Your")}${u.me.name ? "’s" : ""} challenge board</h1>
        <p>Pick a real problem. Find out, think, try it, and send your solution. Skilido checks it and your teacher confirms it.</p>
        <div class="sx-stats"><div><b>${d.stars}</b><small>stars earned</small></div><div><b>${act.length}</b><small>in progress</small></div><div><b>${done.length}</b><small>approved</small></div></div></div>
      <div class="sx-tier"><span class="sx-tier-art">${art("x-lifelab", "float")}</span><b>${esc(d.tier)}</b>${d.next ? `<span class="sx-bar"><i style="--w:${goal}%"></i></span><small>${d.next.at - d.stars} stars to ${esc(d.next.name)}</small>` : `<small>Top level reached</small>`}</div></section>
      ${mine.length ? `<section class="sx-sec"><header class="sx-h"><div><span class="sx-kick">Your bucket list</span><h2>My challenges</h2></div><span class="sx-count">${act.length} to finish</span></header>
        <ol class="sx-bucket">${[...act, ...done].map((c) => { const [st, sk] = LAB[c.status]; const step = c.status === "approved" ? 4 : c.status === "reviewed" ? 3 : c.status === "joined" ? 1 : 2;
          return `<li><button class="sx-bk st-${c.status}" data-sx-act="open" data-layer="challenge" data-id="${esc(c.id)}" style="--c:${esc(c.colour)}"><span class="sx-bk-art">${art(c.art)}</span><span class="sx-bk-t"><b>${esc(c.title)}</b><small>${(KIND[c.kind] || [""])[0]} · ${["Starter", "Stretch", "Expert"][c.difficulty - 1]} · ${c.stars} stars</small>
            <span class="sx-steps" role="img" aria-label="Step ${step} of 4">${["Started", "Working", "Checked", "Approved"].map((s, i) => `<i class="${i < step ? "on" : ""}"><em>${s}</em></i>`).join("")}</span></span>
            <span class="sx-bk-r">${pill(c.status === "approved" ? `${ic("check")}${c.score}%` : st, sk)}${c.dueAt && c.status !== "approved" ? `<small class="${new Date(c.dueAt) < new Date() && c.status !== "reviewed" ? "late" : ""}">${c.status === "reviewed" ? `Sent ${day(c.submittedAt)}` : `Due ${day(c.dueAt)} · ${until(c.dueAt)}`}</small>` : c.status === "approved" ? `<small>+${c.earned} stars</small>` : ""}</span>${ic("chev", "ic go")}</button></li>`; }).join("")}</ol></section>` : ""}
      <section class="sx-sec"><header class="sx-h"><div><span class="sx-kick">For your class level</span><h2>Open challenges</h2></div>
        ${kinds.length > 1 ? `<div class="sx-chips" role="tablist" aria-label="Kind of challenge">${[["all", "All"], ...kinds.map((k) => [k, KIND[k][0]])].map(([k, l]) => `<button role="tab" aria-selected="${f === k}" data-sx-act="labkind" data-kind="${k}">${l}</button>`).join("")}</div>` : ""}</header>
        <div class="sx-grid ch">${shown.map(labCard).join("") || empty("check", "You've taken every challenge here", "New challenges are added through the year.")}</div></section>`;
  };
  ACT.labkind = (el) => { const h = el.closest("[data-sx-view]"); h.dataset.kind = el.dataset.kind; paint(h); };

  /* ---------- the challenge workspace: brief → find out → ideas → solution → result ---------- */
  const STEPS = [["Brief", "bulb"], ["Find out", "search"], ["Ideas", "sparkle"], ["Solution", "target"], ["Result", "award"]];
  LAYERS.challenge = async (L) => {
    const r = await api("GET", `/lab/challenge?id=${encodeURIComponent(L.arg)}`); if (!r.ok) return (L.body.innerHTML = fail(r.data.message));
    const c = r.data.challenge, e = r.data.entry; L.title("Life Lab"); L.c = c; L.e = e; L.hasTeacher = r.data.hasTeacher;
    L.w = { answers: c.questions.map((_, i) => e?.notes?.answers?.[i] || ""), done: c.activities.map((_, i) => !!e?.notes?.done?.[i]), ideas: [0, 1, 2].map((i) => e?.notes?.ideas?.[i] || ""), solution: e?.solution || "", files: e?.files || [] };
    L.step = !e ? 0 : ["reviewed", "approved"].includes(e.status) ? 4 : e.status === "resubmit" ? 4 : L.w.solution ? 3 : L.w.answers.some(Boolean) ? 1 : 0;
    L.el.style.setProperty("--c", c.colour); drawCh(L);
  };
  const locked = (L) => L.e && L.e.status === "reviewed";
  function drawCh(L) {
    const c = L.c, e = L.e, w = L.w, s = L.step, [k, ki] = KIND[c.kind] || KIND.everyday, canEdit = e && !locked(L), max = e ? (e.ai ? 4 : 3) : 0;
    const nav = `<nav class="sx-stepper" aria-label="Challenge steps">${STEPS.map(([n, i], x) => `<button data-sx-act="chstep" data-n="${x}" ${x > max ? "disabled" : ""} aria-current="${x === s ? "step" : "false"}" class="${x < s ? "past" : ""}"><span>${x < s ? ic("check") : ic(i)}</span>${n}</button>`).join("")}</nav>`;
    let body = "";
    if (s === 0) body = `<section class="sx-brief"><div class="sx-brief-art">${art(c.art, "float")}</div><div><span class="sx-kick">${ic(ki)}${k}</span><h1 tabindex="-1">${esc(c.title)}</h1><p class="sx-lead">${esc(c.scenario)}</p>
        <div class="sx-facts"><span>${dots(c.difficulty)}${["Starter", "Stretch", "Expert"][c.difficulty - 1]}</span><span>${ic("clock")}About ${c.days} days</span><span>${ic("star")}Up to ${c.stars} stars</span>${c.skills.map((x) => `<span>${ic("idcard")}${esc(x)}</span>`).join("")}</div>
        ${e && e.dueAt && e.status !== "approved" ? `<p class="sx-due ${new Date(e.dueAt) < new Date() ? "late" : ""}">${ic("cal")}Your deadline: <b>${day(e.dueAt)}</b> · ${until(e.dueAt)}</p>` : ""}</div></section>
      <div class="sx-two"><section class="sx-card"><h2>What you will learn</h2><ul class="sx-ticks">${c.outcomes.map((o) => `<li>${ic("check")}${esc(o)}</li>`).join("")}</ul></section>
        <section class="sx-card"><h2>How your work is checked</h2><ul class="sx-crit">${c.criteria.map((x) => `<li><b>${esc(x.name)}</b><span>${esc(x.ask)}</span></li>`).join("")}</ul><p class="sx-note">${ic("sparkle")}There is more than one right answer. A different idea that is well reasoned and can really be done scores just as well.</p></section></div>
      <div class="sx-next">${e ? `<button class="sx-btn sun" data-sx-act="chstep" data-n="1">${e.ai ? "See my work" : "Start finding out"} ${ic("arrow")}</button>` : `<button class="sx-btn sun" data-sx-act="chjoin">${ic("plus")}Take this challenge</button><small>It goes on your bucket list with a ${c.days}-day deadline.</small>`}</div>`;
    else if (s === 1) body = `<section class="sx-card"><span class="sx-kick">Step 1 · Find out</span><h1 tabindex="-1">Be a detective first</h1><p class="sx-lead">Good solutions start with finding out. Look, ask and count before you decide.</p>
        <div class="sx-qs">${c.questions.map((q, i) => `<label class="sx-q"><span><i>${i + 1}</i><b>${esc(q.q)}</b></span>${q.hint ? `<small>${ic("bulb")}${esc(q.hint)}</small>` : ""}<textarea rows="3" maxlength="600" data-sx-in="answer" data-i="${i}" placeholder="What did you find out?" ${canEdit ? "" : "readonly"}>${esc(w.answers[i])}</textarea></label>`).join("")}</div></section>
      <section class="sx-card"><h2>Try these</h2><p class="sx-lead">Tick each one when you have done it.</p><div class="sx-acts">${c.activities.map((a, i) => `<label class="sx-act"><input type="checkbox" data-sx-in="done" data-i="${i}" ${w.done[i] ? "checked" : ""} ${canEdit ? "" : "disabled"}><span class="box">${ic("check")}</span><span><b>${esc(a.t)}</b><small>${esc(a.how)}</small></span></label>`).join("")}</div></section>
      <div class="sx-next"><button class="sx-btn ghost" data-sx-act="chstep" data-n="0">${ic("back")}Brief</button><button class="sx-btn sun" data-sx-act="chstep" data-n="2">Next: ideas ${ic("arrow")}</button></div>`;
    else if (s === 2) body = `<section class="sx-card"><span class="sx-kick">Step 2 · Ideas</span><h1 tabindex="-1">Think of three ideas</h1><p class="sx-lead">Write three different ways to solve it. Wild ideas are welcome. You will choose the best one next.</p>
        <div class="sx-ideas">${[0, 1, 2].map((i) => `<label class="sx-idea"><span>${i + 1}</span><input type="text" maxlength="200" data-sx-in="idea" data-i="${i}" value="${esc(w.ideas[i])}" placeholder="${["My first idea", "A different idea", "A wild idea"][i]}" ${canEdit ? "" : "readonly"}></label>`).join("")}</div>
        <p class="sx-note">${ic("bulb")}Ask yourself: which idea fixes the real cause? Which one could you really do?</p></section>
      <div class="sx-next"><button class="sx-btn ghost" data-sx-act="chstep" data-n="1">${ic("back")}Find out</button><button class="sx-btn sun" data-sx-act="chstep" data-n="3">Next: my solution ${ic("arrow")}</button></div>`;
    else if (s === 3) body = `<section class="sx-card"><span class="sx-kick">Step 3 · Solution</span><h1 tabindex="-1">Write your solution</h1><p class="sx-lead">Say what the real problem is, what you would do, why it would work and what it needs. Add what happened if you tried it.</p>
        ${e && e.status === "resubmit" && e.teacher ? `<div class="sx-teach warn">${ic("msg")}<div><b>${esc(e.teacher.name)} asked you to improve this</b><p>${esc(e.teacher.feedback)}</p></div></div>` : ""}
        <textarea class="sx-sol" rows="10" maxlength="6000" data-sx-in="solution" placeholder="The real problem is… My solution is… It will work because… It needs…" ${canEdit ? "" : "readonly"}>${esc(w.solution)}</textarea>
        <div class="sx-solfoot"><span id="sx-words"></span><span>${canEdit ? "Saved as you type" : ""}</span></div>
        <h2>Add evidence <small>optional</small></h2><p class="sx-lead">A photo of your notes, a drawing, a short video, or a document.</p>
        <div class="sx-files" id="sx-files">${w.files.map((f) => fileChip(f, canEdit)).join("")}</div>
        ${canEdit ? `<button class="sx-btn ghost" data-sx-act="chfile">${ic("plus")}Add a photo, PDF, document or video</button>` : ""}</section>
      <div class="sx-next"><button class="sx-btn ghost" data-sx-act="chstep" data-n="2">${ic("back")}Ideas</button>${canEdit ? `<button class="sx-btn sun" data-sx-act="chsubmit">${ic("check")}${e.attempts ? "Submit again" : "Submit my solution"}</button>` : `<button class="sx-btn sun" data-sx-act="chstep" data-n="4">See the result ${ic("arrow")}</button>`}</div>`;
    else body = resultHTML(L);
    L.body.innerHTML = `<div class="sx-ws">${e ? nav : ""}${body}</div>`; L.body.scrollTop = 0; words(L); const h = $("h1", L.body); if (h) h.focus({ preventScroll: true });
  }
  function resultHTML(L) {
    const c = L.c, e = L.e, ai = e.ai; if (!ai) return empty("clock", "Not submitted yet", "Write your solution and submit it to see your result.", `<button class="sx-btn sun" data-sx-act="chstep" data-n="3">Go to my solution</button>`);
    const st = e.status, over = e.teacher && e.teacher.criteria, crit = over || ai.criteria, stars = Math.round(c.stars * e.score / 100);
    const tl = [["Submitted", e.submittedAt, true], [ai.engine === "ai" ? "Checked by Skilido AI" : "Checked against the rubric", e.submittedAt, true], [L.hasTeacher ? "Teacher review" : "Confirmed", e.reviewedAt, st === "approved" || st === "resubmit"], ["On your Skill Passport", e.reviewedAt, st === "approved"]];
    return `<section class="sx-result st-${st}"><div class="sx-result-score">${ring(e.score)}<span>${st === "approved" ? `${ic("star")}<b>${stars} stars</b> earned` : st === "resubmit" ? "Improve and submit again" : "Waiting for your teacher"}</span></div>
        <div><span class="sx-kick">${st === "approved" ? "Approved" : st === "resubmit" ? "Sent back to improve" : "Checked"} · attempt ${e.attempts}</span><h1 tabindex="-1">${st === "approved" ? "Well done!" : st === "resubmit" ? "Nearly there" : "Your solution is in"}</h1><p class="sx-lead">${esc(ai.feedback)}</p>
          ${ai.alt ? `<p class="sx-note ok">${ic("sparkle")}Your idea is different from the usual one, and it counts.</p>` : ""}
          <ol class="sx-tl">${tl.map(([t, at, on]) => `<li class="${on ? "on" : ""}"><i>${on ? ic("check") : ""}</i><span><b>${t}</b>${on && at ? `<small>${day(at)} · ${time(at)}</small>` : ""}</span></li>`).join("")}</ol></div></section>
      ${e.teacher && e.teacher.feedback ? `<div class="sx-teach ${st === "resubmit" ? "warn" : ""}">${ic("msg")}<div><b>${esc(e.teacher.name)}${over ? " adjusted the marks" : ""}</b><p>${esc(e.teacher.feedback)}</p></div></div>` : ""}
      <div class="sx-two"><section class="sx-card"><h2>How you did</h2><ul class="sx-scores">${c.criteria.map((k) => { const x = crit.find((y) => y.id === k.id) || { score: 0 }, note = (ai.criteria.find((y) => y.id === k.id) || {}).note;
          return `<li><div><b>${esc(k.name)}</b><em>${esc(c.levels[x.score])}</em></div><span class="sx-seg" role="img" aria-label="${x.score} of 4">${[1, 2, 3, 4].map((n) => `<i class="${n <= x.score ? "on" : ""}"></i>`).join("")}</span>${note ? `<small>${esc(note)}</small>` : ""}</li>`; }).join("")}</ul></section>
        <div class="sx-stack">${ai.strengths.length ? `<section class="sx-card good"><h2>${ic("star")}What went well</h2><ul class="sx-ticks">${ai.strengths.map((x) => `<li>${ic("check")}${esc(x)}</li>`).join("")}</ul></section>` : ""}
          ${ai.improve.length ? `<section class="sx-card grow"><h2>${ic("trend")}To make it even better</h2><ul class="sx-ticks">${ai.improve.map((x) => `<li>${ic("arrow")}${esc(x)}</li>`).join("")}</ul></section>` : ""}
          ${st === "approved" ? `<section class="sx-card pass"><h2>${ic("idcard")}Added to your Skill Passport</h2><div class="sx-tags">${c.skills.map((x) => `<span>${esc(x)}</span>`).join("")}</div></section>` : ""}</div></div>
      <div class="sx-next"><button class="sx-btn ghost" data-sx-act="chstep" data-n="3">${ic("file")}My solution</button>${st !== "reviewed" ? `<button class="sx-btn ${st === "resubmit" ? "sun" : "ghost"}" data-sx-act="chstep" data-n="3">${ic("trend")}Improve and submit again</button>` : ""}<button class="sx-btn ${st === "approved" ? "sun" : "ghost"}" data-sx-act="close">Back to my board</button></div>`;
  }
  const words = (L) => { const el = $("#sx-words", L.body); if (el) { const n = (L.w.solution.trim().match(/\S+/g) || []).length; el.textContent = `${n} word${n === 1 ? "" : "s"}`; } };
  const payload = (L) => ({ id: L.c.id, notes: { answers: L.w.answers, done: L.w.done, ideas: L.w.ideas }, solution: L.w.solution, files: L.w.files.map((f) => f.id) });
  function autosave(L, path, body) { clearTimeout(L.saveT); L.saved("Saving…"); L.dirty = true; L.saveT = setTimeout(async () => { const r = await api("POST", path, body()); L.dirty = !r.ok; L.saved(r.ok ? `Saved ${time(r.data.savedAt)}` : r.status === 409 ? "" : "Not saved yet. We'll keep trying."); }, 1100); }
  document.addEventListener("input", (e) => { const el = e.target.closest("[data-sx-in]"); if (!el || !el.closest(".sx-layer")) return; const L = top(); if (!L) return; const k = el.dataset.sxIn, i = +el.dataset.i;
    if (L.name === "challenge") { if (k === "answer") L.w.answers[i] = el.value; else if (k === "idea") L.w.ideas[i] = el.value; else if (k === "done") L.w.done[i] = el.checked; else if (k === "solution") { L.w.solution = el.value; words(L); } else return; if (L.e && !locked(L)) autosave(L, "/lab/save", () => payload(L)); }
    else if (L.onInput) L.onInput(k, el, i); });
  ACT.chstep = (el) => { const L = top(); L.step = +el.dataset.n; drawCh(L); };
  ACT.chjoin = async (el) => { const L = top(); el.disabled = true; const r = await api("POST", "/lab/join", { id: L.c.id }); if (!r.ok) { el.disabled = false; return toast(r.data.message || "Please try again."); } const d = await api("GET", `/lab/challenge?id=${encodeURIComponent(L.c.id)}`); L.e = d.data.entry; L.step = 1; drawCh(L); toast("It's on your bucket list."); };
  ACT.chfile = async (el) => { const L = top(); if (L.w.files.length >= 6) return toast("You can add up to six files."); const fs = await pick(["image", "pdf", "doc", "video"]); if (!fs.length) return; el.disabled = true; el.classList.add("busy");
    for (const f of fs.slice(0, 6 - L.w.files.length)) { const u = await upload(f); if (u) L.w.files.push(u); } el.disabled = false; el.classList.remove("busy"); $("#sx-files", L.body).innerHTML = L.w.files.map((f) => fileChip(f, true)).join(""); autosave(L, "/lab/save", () => payload(L)); };
  ACT.unfile = (el) => { const L = top(); if (L.name === "challenge") { L.w.files = L.w.files.filter((f) => f.id !== el.dataset.id); el.closest(".sx-file").remove(); autosave(L, "/lab/save", () => payload(L)); } else if (L.onUnfile) L.onUnfile(el.dataset.id, el); };
  ACT.chsubmit = async (el) => { const L = top(); clearTimeout(L.saveT); el.disabled = true; el.classList.add("busy"); const old = el.innerHTML; el.innerHTML = `${ic("sparkle")}Checking your work…`;
    const r = await api("POST", "/lab/submit", payload(L), 70000); el.disabled = false; el.classList.remove("busy"); el.innerHTML = old; if (!r.ok) return toast(r.data.message || "Please try again.");
    L.e = r.data.entry; L.dirty = false; L.saved(""); L.step = 4; drawCh(L); me(true); };

  /* ================= Assessments: work a teacher assigned ================= */
  const workCard = (a) => { const [st, sk] = WORK[a.status], [kn, ki] = WKIND[a.kind] || WKIND.activity, c = a.kind === "assessment" ? "#7C3AED" : a.kind === "homework" ? "#F26B1D" : "#2563EB";
    return `<button class="sx-wk st-${a.status}" data-sx-act="open" data-layer="work" data-id="${esc(a.id)}" style="--c:${c}"><span class="sx-wk-i">${ic(ki)}</span><span class="sx-wk-t"><small>${kn}${a.teacher ? ` · ${esc(a.teacher)}` : ""}</small><b>${esc(a.title)}</b>
      <em class="${a.status === "overdue" ? "late" : ""}">${a.status === "evaluated" ? `${ic("award")}${a.score} of ${a.maxScore}` : a.status === "submitted" ? `${ic("check")}Handed in ${day(a.submittedAt)}${a.late ? " · late" : ""}` : `${ic("cal")}Due ${day(a.dueAt)}, ${time(a.dueAt)} · ${until(a.dueAt)}`}</em></span>${pill(st, sk)}${ic("chev", "ic go")}</button>`; };
  VIEWS.assess = async (host) => {
    const r = await api("GET", "/work"); if (!r.ok) return (host.innerHTML = fail(r.data.message)); const all = r.data.items, f = host.dataset.tab || "todo";
    const G = { todo: all.filter((a) => ["todo", "draft", "overdue", "resubmit"].includes(a.status)), sent: all.filter((a) => a.status === "submitted"), marked: all.filter((a) => a.status === "evaluated") }, list = G[f];
    const none = { todo: ["check", "Nothing to do right now", "New activities from your teacher appear here."], sent: ["clock", "Nothing waiting to be marked", "Work you hand in waits here until your teacher marks it."], marked: ["award", "No marked work yet", "Your marks and feedback appear here."] }[f];
    host.innerHTML = `<section class="sx-hero assess"><div class="sx-hero-t"><span class="sx-eyebrow">Assessments · from your teacher</span><h1 tabindex="-1">My assessments</h1><p>Activities, homework and assessments your teacher set. Hand in here and get your marks and feedback here.</p></div>
        <div class="sx-stats light"><div class="${G.todo.some((a) => a.status === "overdue") ? "bad" : ""}"><b>${G.todo.length}</b><small>to do</small></div><div><b>${G.sent.length}</b><small>handed in</small></div><div><b>${G.marked.length}</b><small>marked</small></div></div></section>
      <div class="sx-tabs" role="tablist">${[["todo", "To do", G.todo.length], ["sent", "Handed in", G.sent.length], ["marked", "Marked", G.marked.length]].map(([k, l, n]) => `<button role="tab" aria-selected="${f === k}" data-sx-act="tab" data-tab="${k}">${l}<i>${n}</i></button>`).join("")}</div>
      <div class="sx-list">${list.map(workCard).join("") || empty(...none)}</div>`;
  };
  ACT.tab = (el) => { const h = el.closest("[data-sx-view]"); h.dataset.tab = el.dataset.tab; paint(h); };
  const FORMAT = { text: "Typed answer", image: "Photo", pdf: "PDF", doc: "Document", video: "Video" };
  LAYERS.work = async (L) => {
    const r = await api("GET", `/work/item?id=${encodeURIComponent(L.arg)}`); if (!r.ok) return (L.body.innerHTML = fail(r.data.message));
    const a = r.data.activity, w = r.data.work; L.a = a; L.title(WKIND[a.kind][0]); L.w = { body: w?.body || "", files: w?.files || [] };
    const edit = ["todo", "draft", "overdue", "resubmit"].includes(a.status) || (a.status === "evaluated" && a.allowResubmit && L.again), kinds = a.accepts.filter((k) => k !== "text"), [st, sk] = WORK[a.status];
    const save = () => ({ id: a.id, body: L.w.body, files: L.w.files.map((f) => f.id) });
    L.onInput = (k, el) => { if (k === "body") { L.w.body = el.value; autosave(L, "/work/save", save); } };
    L.onUnfile = (id, el) => { L.w.files = L.w.files.filter((f) => f.id !== id); el.closest(".sx-file").remove(); autosave(L, "/work/save", save); };
    L.save = save;
    L.body.innerHTML = `<div class="sx-ws"><section class="sx-card sx-task"><div class="sx-task-h"><span class="sx-kick">${ic(WKIND[a.kind][1])}${WKIND[a.kind][0]}${a.teacher ? ` · set by ${esc(a.teacher)}` : ""}</span>${pill(st, sk)}</div><h1 tabindex="-1">${esc(a.title)}</h1>
        <div class="sx-facts"><span class="${a.status === "overdue" ? "late" : ""}">${ic("cal")}Due ${day(a.dueAt)}, ${time(a.dueAt)}</span><span>${ic("award")}${a.maxScore} marks</span>${a.skills.map((x) => `<span>${ic("idcard")}${esc(x)}</span>`).join("")}</div>
        <h2>Instructions</h2><p class="sx-lead pre">${esc(a.instructions)}</p>
        <h2>Hand in as</h2><div class="sx-tags">${a.accepts.map((k) => `<span>${FORMAT[k]}</span>`).join("")}</div>
        ${a.lesson ? `<a class="sx-link" href="#/p/lesson/${esc(a.lesson.id)}" data-sx-act="close">${ic("book")}Linked lesson: ${esc(a.lesson.title)}${ic("chev")}</a>` : ""}</section>
      ${a.status === "evaluated" && w ? `<section class="sx-result st-approved"><div class="sx-result-score">${ring(Math.round(w.score / a.maxScore * 100))}<span><b>${w.score}</b> of ${a.maxScore}</span></div><div><span class="sx-kick">Marked ${day(w.evaluatedAt)}</span><h2>Your teacher's feedback</h2><p class="sx-lead">${esc(w.feedback || "")}</p>
          ${w.rubric && Object.keys(w.rubric).length ? `<ul class="sx-scores">${a.rubric.filter((k) => w.rubric[k.id] != null).map((k) => `<li><div><b>${esc(k.name)}</b></div><span class="sx-seg" role="img" aria-label="${w.rubric[k.id]} of 4">${[1, 2, 3, 4].map((n) => `<i class="${n <= w.rubric[k.id] ? "on" : ""}"></i>`).join("")}</span></li>`).join("")}</ul>` : ""}
          ${w.skills && Object.keys(w.skills).length ? `<p class="sx-note ok">${ic("idcard")}Added to your Skill Passport: ${Object.entries(w.skills).map(([k, v]) => `${esc(k)} level ${v}`).join(", ")}</p>` : ""}</div></section>` : ""}
      ${a.status === "resubmit" && w?.feedback ? `<div class="sx-teach warn">${ic("msg")}<div><b>${esc(a.teacher || "Your teacher")} asked you to improve this</b><p>${esc(w.feedback)}</p></div></div>` : ""}
      <section class="sx-card"><h2>${edit ? "Your work" : "What you handed in"}</h2>
        ${a.accepts.includes("text") || L.w.body ? `<textarea class="sx-sol" rows="8" maxlength="6000" data-sx-in="body" placeholder="Write your answer here." ${edit ? "" : "readonly"}>${esc(L.w.body)}</textarea>` : ""}
        <div class="sx-files" id="sx-files">${L.w.files.map((f) => fileChip(f, edit)).join("")}</div>
        ${edit && kinds.length ? `<button class="sx-btn ghost" data-sx-act="wkfile">${ic("plus")}Add ${kinds.map((k) => FORMAT[k].toLowerCase()).join(", ")}</button>` : ""}
        ${w?.submittedAt && !edit ? `<p class="sx-note">${ic("check")}Handed in ${day(w.submittedAt)}, ${time(w.submittedAt)}${a.late ? " (after the deadline)" : ""}. Attempt ${w.attempts}.</p>` : ""}</section>
      <div class="sx-next">${edit ? `<button class="sx-btn sun" data-sx-act="wksubmit">${ic("check")}${a.attempts ? "Hand in again" : "Hand in"}</button>` : a.status === "evaluated" && a.allowResubmit ? `<button class="sx-btn ghost" data-sx-act="wkagain">${ic("trend")}Improve and hand in again</button>` : ""}<button class="sx-btn ghost" data-sx-act="close">Back</button></div></div>`;
    $("h1", L.body).focus({ preventScroll: true });
  };
  ACT.wkagain = () => { const L = top(); L.again = true; LAYERS.work(L); };
  ACT.wkfile = async (el) => { const L = top(); if (L.w.files.length >= 6) return toast("You can add up to six files."); const fs = await pick(L.a.accepts.filter((k) => k !== "text")); if (!fs.length) return; el.disabled = true; el.classList.add("busy");
    for (const f of fs.slice(0, 6 - L.w.files.length)) { const u = await upload(f); if (u) L.w.files.push(u); } el.disabled = false; el.classList.remove("busy"); $("#sx-files", L.body).innerHTML = L.w.files.map((f) => fileChip(f, true)).join(""); autosave(L, "/work/save", L.save); };
  ACT.wksubmit = async (el) => { const L = top(); clearTimeout(L.saveT); el.disabled = true; const r = await api("POST", "/work/submit", L.save()); el.disabled = false; if (!r.ok) return toast(r.data.message || "Please try again."); L.again = false; L.saved(""); toast(r.data.late ? "Handed in, after the deadline. Your teacher has been told." : "Handed in. Your teacher has been told."); await LAYERS.work(L); me(true); };

  /* ================= Books: a page-turning reader (students read, teachers present) ================= */
  /* books that ship with the site (too big for a class upload): first on every shelf, cover = the book's own first page */
  const SHELF = [{ id: "site:leap-l2", title: "LEAP Student Handbook", subtitle: "Level 2", colour: "#F26B1D", programme: "LEAP", pdf: "assets/books/leap-level-2.pdf?v=1", cover: "assets/books/leap-level-2-cover.webp?v=2" }];
  VIEWS.books = async (host) => {
    const teacher = host.dataset.teacher === "1", r = await api("GET", teacher ? "/teach/library" : "/books"); if (!r.ok) return (host.innerHTML = fail(r.data.message));
    const books = [...SHELF, ...(teacher ? [...r.data.courses, ...(r.data.pdfBooks || [])] : r.data.books).filter((x) => !/^(LEAP Level 2|3L Level 3)$/i.test(String(x.title || "").trim()))];   // the handbook replaces the generated LEAP Level 2 book
    host.innerHTML = `${teacher ? "" : `<section class="sx-hero books"><div class="sx-hero-t"><span class="sx-eyebrow">My books</span><h1 tabindex="-1">Read your Skilido books</h1><p>Turn the pages of your 3L and LEAP books, and any book your teacher adds, just like in class.</p></div></section>`}
      <div class="sx-shelf">${books.map((b) => shelfBook(b, teacher)).join("") || empty("book", "No books yet", "Books for your class appear here.")}</div>`;
  };
  const shelfBook = (b, teacher) => `<button class="sx-bookc" data-sx-act="open" data-layer="book" data-full="1" data-id="${teacher ? "t:" : ""}${esc(b.id)}" style="--c:${esc(b.colour)}">${b.cover ? `<span class="sx-cover img"><img src="${esc(b.cover)}" alt="${esc(b.title)} cover" loading="lazy"><i></i></span>` : `<span class="sx-cover${b.pdf ? " pdf" : ""}"><i></i><small>${esc(b.programme)}</small><b>${esc(b.title)}</b><em>${esc(b.subtitle || b.grades || "")}</em></span>`}<span class="sx-bookc-t"><b>${esc(b.title)}</b><small>${teacher && b.lessons ? `${b.lessons.length} sessions · ${esc(b.grades)}` : esc(b.subtitle || "")}</small><span>${ic("book")}Open book</span></span></button>`;
  const yt = (id, title) => `<div class="sx-yt"><iframe src="https://www.youtube-nocookie.com/embed/${esc(id)}?rel=0&modestbranding=1" title="${esc(title || "Video")}" allow="accelerometer; encrypted-media; picture-in-picture; fullscreen" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
  function pageHTML(p, n, book) {
    if (!p) return `<div class="sx-pg blank"></div>`;
    const foot = `<footer><span>${esc(book.title)}</span><span>${n}</span></footer>`;
    if (p.t === "cover") return `<div class="sx-pg cover"><small>${esc(book.programme)} · Skilido</small><h2>${esc(p.h)}</h2><p>${esc(p.b)}</p><span class="sx-pg-art">${art(book.programme === "3L" ? "x-masks" : "x-rocket")}</span><em>${p.n} sessions</em></div>`;
    if (p.t === "back") return `<div class="sx-pg cover back"><h2>${esc(p.h)}</h2><p>${esc(p.b)}</p></div>`;
    if (p.t === "contents") return `<div class="sx-pg"><h3>${esc(p.h)}</h3><div class="sx-toc">${p.items.map((u) => `<div><b>${esc(u.unit)}</b><ol>${u.lessons.map((l) => `<li>${esc(l)}</li>`).join("")}</ol></div>`).join("")}</div>${foot}</div>`;
    if (p.t === "chapter") return `<div class="sx-pg chapter"><span class="sx-pg-n">${p.n}</span><small>${esc(p.unit)}</small><h2>${esc(p.h)}</h2><p>${esc(p.b)}</p><div class="sx-tags">${p.skills.map((s) => `<span>${esc(s)}</span>`).join("")}</div>${foot}</div>`;
    const head = { story: ["Read", "book"], try: ["Try it", "sparkle"], think: ["Think and write", "msg"], watch: ["Watch", "play"], ask: ["What do you think?", "bulb"], activity: ["Activity", "target"] }[p.t] || ["Read", "book"];
    return `<div class="sx-pg t-${p.t}"><span class="sx-pg-k">${ic(head[1])}${head[0]}</span><h3>${esc(p.h)}</h3>${p.b ? `<p>${esc(p.b)}</p>` : ""}
      ${p.t === "watch" && p.yt ? yt(p.yt, p.h) : ""}${p.t === "think" ? `<div class="sx-lines"><i></i><i></i><i></i><i></i></div>` : ""}
      ${p.o ? `<ul class="sx-opts ${p.t}">${p.o.map((o, i) => `<li><i>${p.t === "ask" ? "ABCDEF"[i] : ""}</i>${esc(o)}</li>`).join("")}</ul>` : ""}${p.k ? `<div class="sx-tags">${p.k.map((s) => `<span>${esc(s)}</span>`).join("")}</div>` : ""}${foot}</div>`;
  }
  /* PDF.js (vendored, loaded only when a PDF book is opened) turns each PDF page into a book page */
  let pdfP = null;
  const pdfjs = () => (pdfP ||= import(new URL("assets/vendor/pdfjs/pdf.min.js", document.baseURI).href).then((m) => { m.GlobalWorkerOptions.workerSrc = new URL("assets/vendor/pdfjs/pdf.worker.min.js", document.baseURI).href; return m; }).catch((e) => { pdfP = null; throw e; }));
  LAYERS.book = async (L) => {
    const teacher = String(L.arg).startsWith("t:"), id = String(L.arg).replace(/^t:/, ""), own = SHELF.find((x) => x.id === id), r = own ? { ok: true, data: own } : await api("GET", `${teacher ? "/teach/book" : "/book"}?id=${encodeURIComponent(id)}`); if (!r.ok) return (L.body.innerHTML = fail(r.data.message));
    const b = r.data; L.book = b; L.title(b.title); L.el.style.setProperty("--c", b.colour); L.ratio = 0.75; L.busy = false; L.next = 0;
    if (b.pdf) {
      L.body.innerHTML = `<div class="sx-reader"><div class="sx-bkload"><i></i><b>Opening the book…</b></div></div>`;
      try { const lib = await pdfjs(); L.doc = await lib.getDocument({ url: new URL(b.pdf, document.baseURI).href }).promise; const p1 = await L.doc.getPage(1), v = p1.getViewport({ scale: 1 }); L.ratio = v.width / v.height; L.n = L.doc.numPages; }
      catch (e) { console.error(e); return (L.body.innerHTML = fail("This PDF couldn't be opened as a book. Please try again, or ask your teacher to upload it again.")); }
    } else L.n = b.pages.length;
    let saved = 0; try { saved = +localStorage.getItem(`skilido.book.${b.id}`) || 0; } catch {}
    L.page = Math.min(saved, L.n - 1);
    L.body.innerHTML = `<div class="sx-reader"><div class="sx-stage" id="sx-stage"><button class="sx-turn prev" data-sx-act="bkprev" aria-label="Previous page">${ic("chev")}</button>
        <div class="sx-bookbox" id="sx-bookbox"><div class="sx-book" id="sx-book"><div class="sx-side l" id="sx-sl"></div><div class="sx-side r" id="sx-sr"></div><div class="sx-flip" id="sx-flip" hidden><div class="sx-face f"></div><div class="sx-face b"></div></div></div></div>
        <button class="sx-turn next" data-sx-act="bknext" aria-label="Next page">${ic("chev")}</button></div>
      <div class="sx-rbar">${b.pdf ? `<span class="sx-rtag">${ic("file")}PDF book</span>` : `<button class="sx-rbtn" data-sx-act="bktoc">${ic("layers")}<span>Chapters</span></button>`}<input type="range" min="0" max="${L.n - 1}" value="${L.page}" aria-label="Page" id="sx-scrub"><span id="sx-pgn" aria-live="polite"></span><button class="sx-rbtn" data-sx-act="fullscreen">${ic("ext")}<span>Full screen</span></button></div>
      ${b.pdf ? "" : `<div class="sx-tocp" id="sx-tocp" hidden><div><h3>Chapters</h3>${b.pages.map((p, i) => (p.t === "chapter" ? `<button data-sx-act="bkgo" data-i="${i}"><i>${p.n}</i><span><b>${esc(p.h)}</b><small>${esc(p.unit)}</small></span></button>` : "")).join("")}</div></div>`}</div>`;
    const scrub = $("#sx-scrub", L.body); scrub.addEventListener("change", () => bookGo(L, +scrub.value));
    L.onKey = (e) => { if (["ArrowRight", "PageDown", " "].includes(e.key)) { e.preventDefault(); bookTurn(L, 1); } else if (["ArrowLeft", "PageUp"].includes(e.key)) { e.preventDefault(); bookTurn(L, -1); } else if (e.key === "Home") bookGo(L, 0); else if (e.key === "End") bookGo(L, L.n - 1); };
    let rt = null; const rs = () => { clearTimeout(rt); rt = setTimeout(() => bookLayout(L), 80); }; addEventListener("resize", rs); document.addEventListener("fullscreenchange", rs);
    L.onClose = () => { removeEventListener("resize", rs); document.removeEventListener("fullscreenchange", rs); if (L.doc) L.doc.destroy().catch(() => {}); };
    /* swipe, or tap the left or right page, to turn */
    let x0 = null; const box = $("#sx-bookbox", L.body);
    box.addEventListener("pointerdown", (e) => { x0 = e.target.closest("iframe, a, button") ? null : e.clientX; });
    box.addEventListener("pointerup", (e) => { if (x0 == null) return; const dx = e.clientX - x0, r = box.getBoundingClientRect(); x0 = null; if (Math.abs(dx) > 40) bookTurn(L, dx < 0 ? 1 : -1); else if (Math.abs(dx) < 6 && !getSelection().toString()) bookTurn(L, e.clientX > r.left + r.width / 2 ? 1 : -1); });
    bookLayout(L);
  };
  /* Two pages side by side on wide screens, one page on phones. The cover (page 0) sits alone on the right. */
  const bookTwo = (L) => L.two;
  const spreadOf = (L, p) => (L.two ? (p === 0 ? [null, 0] : p % 2 ? [p, p + 1 < L.n ? p + 1 : null] : [p - 1, p]) : [p]);
  const leadOf = (L, p) => (L.two && p > 0 && p % 2 === 0 ? p - 1 : p);
  function bookLayout(L) {
    const stage = $("#sx-stage", L.body), box = $("#sx-bookbox", L.body); if (!stage) return; const r = box.getBoundingClientRect(), W = r.width, H = r.height;
    L.two = W >= 720 && W > H * 1.1; const n = L.two ? 2 : 1; let pw = Math.min(W / n, H * L.ratio); pw = Math.max(120, Math.floor(pw)); const ph = Math.floor(pw / L.ratio);
    const bk = $("#sx-book", L.body); bk.style.width = `${pw * n}px`; bk.style.height = `${ph}px`; bk.style.setProperty("--pw", `${pw}px`); L.pw = pw; L.ph = ph; bk.classList.toggle("two", L.two); bk.classList.toggle("one", !L.two);
    L.page = leadOf(L, L.page); bookDraw(L);
  }
  function pageNode(L, i) {
    const el = document.createElement("div"); el.className = "sx-pgbox"; if (i == null || i < 0 || i >= L.n) { el.classList.add("blank"); return el; }
    if (!L.doc) { el.innerHTML = pageHTML(L.book.pages[i], i + 1, L.book); return el; }
    const cv = document.createElement("canvas"); cv.className = "sx-pdfpg"; cv.setAttribute("role", "img"); cv.setAttribute("aria-label", `Page ${i + 1}`); el.appendChild(cv); el.classList.add("pdf", "wait");
    L.doc.getPage(i + 1).then((pg) => { const base = pg.getViewport({ scale: 1 }), dpr = Math.min(2, devicePixelRatio || 1), sc = Math.min(L.pw / base.width, L.ph / base.height) * dpr, v = pg.getViewport({ scale: sc }); cv.width = Math.floor(v.width); cv.height = Math.floor(v.height); return pg.render({ canvasContext: cv.getContext("2d"), viewport: v }).promise; }).then(() => el.classList.remove("wait")).catch(() => { el.classList.remove("wait"); });
    return el;
  }
  const put = (side, node) => { side.replaceChildren(node); side.classList.toggle("blank", node.classList.contains("blank")); };
  function bookDraw(L) {
    const [a, b] = spreadOf(L, L.page), sl = $("#sx-sl", L.body), sr = $("#sx-sr", L.body);
    if (L.two) { put(sl, pageNode(L, a)); put(sr, pageNode(L, b)); } else { put(sr, pageNode(L, a)); sl.replaceChildren(); }
    bookChrome(L);
  }
  function bookChrome(L) {
    const [a, b] = spreadOf(L, L.page), bk = $("#sx-book", L.body), last = L.two ? (b ?? a) : a;
    bk.classList.toggle("closed", L.two && L.page === 0); bk.classList.toggle("ended", L.two && b == null && L.page > 0);
    $("#sx-scrub", L.body).value = L.page; $("#sx-pgn", L.body).textContent = L.two && a != null && b != null ? `${a + 1}–${b + 1} of ${L.n}` : `${(L.two ? (b ?? a) : a) + 1} of ${L.n}`;
    $(".sx-turn.prev", L.body).disabled = L.page === 0; $(".sx-turn.next", L.body).disabled = last >= L.n - 1;
    try { localStorage.setItem(`skilido.book.${L.book.id}`, String(L.page)); } catch {}
  }
  const stepOf = (L, dir) => { if (!L.two) return L.page + dir; if (dir > 0) return L.page === 0 ? 1 : L.page + 2; return L.page <= 1 ? 0 : L.page - 2; };
  async function bookTurn(L, dir) {
    if (!L || !L.book) return; if (L.busy) { L.next = dir; return; }
    const to = stepOf(L, dir); if (to < 0 || to >= L.n || to === L.page) return;
    const sl = $("#sx-sl", L.body), sr = $("#sx-sr", L.body), flip = $("#sx-flip", L.body), f = $(".f", flip), bck = $(".b", flip), bk = $("#sx-book", L.body);
    if (reduce.matches || !flip.animate) { L.page = to; return bookDraw(L); }
    L.busy = true; const [ca, cb] = spreadOf(L, L.page), [ta, tb] = spreadOf(L, to), ease = "cubic-bezier(.33,.02,.2,1)", ms = L.two ? 720 : 520;
    flip.className = `sx-flip ${L.two ? (dir > 0 ? "right" : "left") : "one"}`; flip.hidden = false;
    let anim;
    if (L.two) {
      if (dir > 0) { f.replaceChildren(pageNode(L, cb)); bck.replaceChildren(pageNode(L, ta)); put(sr, pageNode(L, tb)); anim = flip.animate([{ transform: "rotateY(0deg)" }, { transform: "rotateY(-180deg)" }], { duration: ms, easing: ease }); }
      else { f.replaceChildren(pageNode(L, ca)); bck.replaceChildren(pageNode(L, tb)); put(sl, pageNode(L, ta)); anim = flip.animate([{ transform: "rotateY(0deg)" }, { transform: "rotateY(180deg)" }], { duration: ms, easing: ease }); }
      /* the cover opens from the middle of the screen and the open book settles back to centre */
      const shift = (p) => (p === 0 ? "translateX(-25%)" : spreadOf(L, p)[1] == null ? "translateX(25%)" : "translateX(0)"); if (shift(L.page) !== shift(to)) bk.animate([{ transform: shift(L.page) }, { transform: shift(to) }], { duration: ms, easing: ease });
      bk.classList.remove("closed", "ended"); bk.classList.add("turning");
    } else if (dir > 0) { f.replaceChildren(pageNode(L, ca)); bck.replaceChildren(); put(sr, pageNode(L, ta)); anim = flip.animate([{ transform: "rotateY(0deg)", opacity: 1 }, { transform: "rotateY(-100deg)", opacity: 1, offset: .85 }, { transform: "rotateY(-110deg)", opacity: 0 }], { duration: ms, easing: ease }); }
    else { f.replaceChildren(pageNode(L, ta)); bck.replaceChildren(); anim = flip.animate([{ transform: "rotateY(-110deg)", opacity: 0 }, { transform: "rotateY(-100deg)", opacity: 1, offset: .15 }, { transform: "rotateY(0deg)", opacity: 1 }], { duration: ms, easing: ease }); }
    try { await anim.finished; } catch {}
    L.page = to; bk.classList.remove("turning"); bookDraw(L); flip.hidden = true; f.replaceChildren(); bck.replaceChildren(); L.busy = false;
    if (L.next) { const d = L.next; L.next = 0; bookTurn(L, d); }
  }
  function bookGo(L, p) { p = leadOf(L, Math.max(0, Math.min(L.n - 1, p))); if (p === L.page || L.busy) return; if (Math.abs(p - L.page) <= 2) return bookTurn(L, p > L.page ? 1 : -1); L.page = p; bookDraw(L); const bk = $("#sx-book", L.body); if (!reduce.matches && bk.animate) bk.animate([{ opacity: .35 }, { opacity: 1 }], { duration: 260, easing: "ease-out" }); }
  ACT.bknext = () => bookTurn(top(), 1);
  ACT.bkprev = () => bookTurn(top(), -1);
  ACT.bktoc = () => { const p = $("#sx-tocp", top().body); if (p) p.hidden = !p.hidden; };
  ACT.bkgo = (el) => { const L = top(); $("#sx-tocp", L.body).hidden = true; bookGo(L, +el.dataset.i); };
  ACT.fullscreen = () => { const el = top().el; if (document.fullscreenElement) document.exitFullscreen(); else if (el.requestFullscreen) el.requestFullscreen().catch(() => toast("Full screen isn't available here.")); else toast("Full screen isn't available on this device."); };

  /* teacher screens live in their own file, fetched the first time a teacher view mounts */
  let teachP = null;
  const teach = () => (teachP ||= new Promise((res, rej) => { const s = document.createElement("script"); s.src = "school-teach.js?v=8"; s.onload = res; s.onerror = () => { teachP = null; rej(); }; document.head.appendChild(s); }));
  for (const v of ["teach", "classwork", "review", "adminschool"]) VIEWS[v] = async (host) => { try { await teach(); } catch { return (host.innerHTML = fail("Please check your connection.")); } return VIEWS[v](host); };

  window.SkilidoSchool = {
    use(kit) { KIT = kit; ME = kit.state(); }, fill, open, close, repaint,
    host: (view, attrs = "") => `<div class="sx" data-sx-view="${view}" ${attrs}></div>`,
    /* the phone app and other shells open a list screen as a full layer */
    screen(view, title) { LAYERS._screen = async (L) => { L.title(title || ""); L.body.innerHTML = `<div class="sx-ws wide"><div class="sx" data-sx-view="${view}"></div></div>`; fill(L.body); }; return open("_screen", view); },
    _: { api, toast, me, esc, ic, $, $$, day, time, until, size, skel, empty, fail, art, ring, pill, dots, preview, fileChip, yt, pick, upload, VIEWS, LAYERS, ACT, top, open, close, paint, repaint, reduce, KIND, WORK, WKIND, LAB, FORMAT, shelfBook },
  };
})();
