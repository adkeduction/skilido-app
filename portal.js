/* Skilido One · learning portal (students, teachers, administrators).
 * Loaded only after a learning account signs in. Every number on screen comes from the learning service:
 * nothing here is hardcoded progress. Routes live under #/p/... so the rest of the site is untouched. */
(() => {
  "use strict";
  const BASE = (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && (() => { try { return sessionStorage.getItem("skilido.learnmock"); } catch { return null; } })() ? location.origin + "/staging/learn" : "https://qpcdaelthbydyldpetrx.supabase.co/functions/v1/learn")   /* localhost only: staging/learn-mock.mjs */, TK = "skilido.lt";
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const ic = (id, cls = "ic") => `<svg class="${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
  const store = { get() { try { return localStorage.getItem(TK) || sessionStorage.getItem(TK) || ""; } catch { return ""; } }, set(v, keep) { try { localStorage.setItem(TK, ""); sessionStorage.setItem(TK, ""); if (v) (keep ? localStorage : sessionStorage).setItem(TK, v); } catch {} } };
  let EMBED = null, ST = null, root = null, onExit = null, onLeave = null, tick = null, toastT = null, bound = false;

  async function api(method, path, body) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 12000);
    try {
      const r = await fetch(BASE + path, { method, signal: ctl.signal, headers: { ...(method === "POST" ? { "content-type": "application/json" } : {}), ...(store.get() ? { "x-sk-learn": store.get() } : {}) }, body: method === "POST" ? JSON.stringify(body || {}) : undefined });
      const j = await r.json().catch(() => null);
      if (r.status === 401 && j && j.error === "signed_out" && ST) { toast("Your session ended. Please sign in again."); exit(); }
      return { ok: r.ok, status: r.status, data: j || {} };
    } catch { return { ok: false, status: 0, data: { message: navigator.onLine === false ? "You're offline. Your work is safe; try again when you're connected." : "We couldn't reach Skilido. Please try again." } }; }
    finally { clearTimeout(t); }
  }
  function toast(msg) { const t = $("#toast"); if (!t) return; t.textContent = msg; t.hidden = false; t.classList.remove("out"); clearTimeout(toastT); toastT = setTimeout(() => { t.classList.add("out"); setTimeout(() => (t.hidden = true), 220); }, 3600); }
  async function refresh() { const r = await api("GET", "/state"); if (r.ok) ST = r.data; return r.ok; }
  function exit() { store.set(""); ST = null; clearInterval(tick); removeEventListener("hashchange", route); const f = onExit; onExit = null; if (f) f(); }

  /* ---------- small view helpers ---------- */
  const fmtDate = (d) => new Date(d).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
  const fmtTime = (d) => new Date(d).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  const until = (d) => { const ms = new Date(d) - Date.now(), a = Math.abs(ms), m = Math.round(a / 6e4), h = Math.round(a / 36e5), dd = Math.round(a / 864e5), s = a < 36e5 ? `${Math.max(1, m)} min` : a < 2 * 864e5 ? `${h} hours` : `${dd} days`; return ms >= 0 ? `in ${s}` : `${s} ago`; };
  const meter = (v) => `<span class="lvl" role="img" aria-label="Level ${v} of 5">${[1, 2, 3, 4, 5].map((n) => `<i class="${n <= v ? "f" : ""}"></i>`).join("")}</span>`;
  const bar = (pct, c) => `<span class="pt-bar" role="img" aria-label="${pct} percent"><i style="--w:${pct}%;${c ? `background:${c}` : ""}"></i></span>`;
  const empty = (icon, title, text, cta = "") => `<div class="pt-empty">${ic(icon)}<b>${title}</b><p>${text}</p>${cta}</div>`;
  const head = (title, sub = "", more = "") => `<div class="pt-head"><div><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ""}</div>${more}</div>`;
  const kid = () => ST.me.role === "student";
  const smode = () => { try { return ST && ST.me.role === "student" ? JSON.parse(sessionStorage.getItem("skilido.back") || "null") : null; } catch { return null; } };
  let FAM = null;
  const gradeName = (g) => (g === -1 ? "LKG" : g === 0 ? "UKG" : `Grade ${g}`);
  const spr = (n) => `<span class="art art-sprite" style="background-position:${(n % 4) * 100 / 3}% ${Math.floor(n / 4) * 100 / 3}%" aria-hidden="true"></span>`;
  const courseArt = (c) => {
    return spr(c.id.startsWith("3l") ? 13 : c.id.startsWith("leap") ? [2, 5, 1][(+c.id.slice(-1) - 1) % 3] : [4, 14, 12, 6, 0][(+c.id.slice(-1) - 1) % 5]);
  };
  const allLessons = () => ST.courses.flatMap((c) => c.lessons.map((l) => ({ ...l, course: c })));
  const findLesson = (id) => allLessons().find((l) => l.id === id);
  const STATUS = { upcoming: ["To do", "clock"], draft: ["Draft saved", "file"], overdue: ["Overdue", "clock"], submitted: ["Handed in", "check"], evaluated: ["Checked", "award"] };
  /* Tabs follow the Skilido One app: each role gets its own short set. Profile ("me") sits in the header pill for students and teachers. */
  const NAVS = { student: [["home", "Home", "home"], ["learn", "Learn", "book"], ["assess", "Assess", "checkbox"], ["live", "Live", "video"], ["growth", "Passport", "idcard"]], teacher: [["home", "Today", "home"], ["teach", "Teach", "book"], ["classwork", "Classwork", "users"], ["review", "Review", "checkbox"], ["learn", "Academy", "cap"], ["live", "Workshops", "video"], ["growth", "Progress", "trend"]], parent: [["home", "Home", "home"], ["kids", "Children", "users"], ["addchild", "Add child", "plus"], ["me", "Profile", "user"]], admin: [["home", "Overview", "chart"], ["review", "Review", "checkbox"], ["sessions", "Sessions", "cal"], ["people", "People", "users"], ["school", "School", "library"], ["me", "Profile", "user"]] };
  const firstName = () => ST.me.name.replace(/^(Ms\.|Mr\.|Dr\.)\s*/, "").split(" ")[0];
  const initial = () => esc(ST.me.name.replace(/^(Ms\.|Mr\.|Dr\.)\s*/, "")[0] || "S");
  const roleName = () => (ST.me.role === "student" ? gradeName(ST.me.grade) : ST.me.role === "teacher" ? "Teacher" : ST.me.role === "parent" ? "Parent" : "Administrator");

  /* ---------- shell: dark header, greeting, tab bar (the app's layout, sized for the website) ---------- */
  function shell() {
    const nav = NAVS[ST.me.role], unread = ST.notifications.filter((n) => !n.read).length, sm = smode();
    root.innerHTML = `<div class="shell pt px" data-role="${ST.me.role}${sm ? " smode" : ""}">
      <header class="x-top"><div class="x-in">
        <div class="x-hrow"><a class="x-logo" href="${onLeave ? "#/home" : "#/p/home"}" aria-label="${onLeave ? "Back to the Skilido site" : "Skilido home"}"><img src="assets/brand/skilido-light.webp" alt="Skilido" width="104" height="31"></a><span class="x-sp"></span>
          <button class="x-pill" data-act="bell" aria-label="Notifications${unread ? `, ${unread} new` : ""}">${ic("bell")}${unread ? `<span class="x-cnt">${unread}</span>` : ""}</button>
          ${onLeave ? `<a class="x-pill" href="#/home">${ic("back")}Skilido</a>` : ""}${sm ? `<button class="x-pill x-exit" data-act="signout">${ic("logout")}Exit</button>` : `<a class="x-pill x-me" href="#/p/me" data-nav="me"><span class="x-av">${initial()}</span><span class="x-me-n">${esc(firstName())}</span></a>`}</div>
        <div class="x-hello" id="x-hello"></div></div></header>
      <nav class="x-tabs pt-nav" aria-label="Main" style="--n:${nav.length}"><div class="x-tabs-in"><i class="x-ind" aria-hidden="true"></i>${nav.map(([k, l, i]) => `<a data-nav="${k}" href="#/p/${k}">${ic(i)}<span>${l}</span></a>`).join("")}</div></nav>
      <main id="screen" class="screen pt-screen x-screen" tabindex="-1"></main>
      <div class="pt-sheet" id="pt-sheet" hidden></div></div>`;
  }
  function setNav(k) { const links = $$(".x-tabs a"), i = links.findIndex((a) => a.dataset.nav === k); links.forEach((a) => (a.dataset.nav === k ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"))); const t = $(".x-tabs"); if (t) { t.style.setProperty("--ti", Math.max(0, i)); t.classList.toggle("none", i < 0); } const me = $(".x-me"); if (me) me.toggleAttribute("aria-current", k === "me"); }
  function hello() {
    const el = $("#x-hello"); if (!el) return; const L = allLessons(), done = L.filter((l) => l.state === "done").length, pct = L.length ? Math.round(done / L.length * 100) : 0, h = new Date().getHours(), greet = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening", sm = smode();
    const top = (small, big, extra = "") => `<div class="x-t"><small>${small}</small><b>${big}</b></div>${extra}`;
    if (ST.me.role === "student") el.innerHTML = top(`Skilido · ${esc(gradeName(ST.me.grade))}`, `Hi ${esc(firstName())}!`, sm ? `<div class="x-lock">${ic("lock")}Student mode. Only a parent can leave.</div>` : `<div class="x-prog"><span>${done} of ${L.length} lessons</span>${xbar(pct)}<b>${pct}%</b></div>`);
    else if (ST.me.role === "teacher") el.innerHTML = top("Ayati Academy · Teacher", esc(ST.me.name), `<div class="x-prog"><span>Training ${done} of ${L.length} sessions · ${ST.certificates.length} certificate${ST.certificates.length === 1 ? "" : "s"}</span>${xbar(pct)}<b>${pct}%</b></div>`);
    else if (ST.me.role === "parent") el.innerHTML = top(greet, esc(firstName()), `<div class="x-sw">${(FAM || []).map((k) => `<a href="#/p/kids" style="--c:${kidColour(k)}"><span class="x-av">${esc(k.first[0])}</span>${esc(k.first)}</a>`).join("")}<a href="#/p/addchild">${ic("plus")}Add</a></div>`);
    else el.innerHTML = top("Skilido One · Administrator", esc(ST.me.name));
  }

  /* ---------- shared cards ---------- */
  const sugCard = (s) => { const l = s.kind === "lesson" ? findLesson(s.id) : null, x = s.kind === "session" ? ST.sessions.find((y) => y.id === s.id) : null, c = l ? l.course.colour : s.kind === "session" ? "#DB2777" : "#16A34A";
    return `<a class="pt-sug" href="${s.kind === "lesson" ? `#/p/lesson/${s.id}` : s.kind === "session" ? "#/p/live" : "#/p/learn"}" style="--c:${c}"><span class="gi gi-sm">${ic(s.kind === "session" ? "video" : s.kind === "course" ? "rocket" : l && l.state === "started" ? "play" : "book")}</span><span class="pt-sug-t"><small>${s.kind === "session" ? `Workshop · ${fmtDate(x.startsAt)}` : s.mandatory ? "Mandatory" : l ? `${esc(l.course.title)} · ${l.minutes} min` : "Next level"}</small><b>${esc(s.title)}</b><em>${ic("sparkle")}${esc(s.why)}</em></span>${ic("arrow", "ic pt-go")}</a>`; };
  const lessonRow = (l, c) => `<a class="pt-lesson ${l.state}" href="#/p/lesson/${l.id}" style="--c:${c.colour}"><span class="pt-st">${l.state === "done" ? ic("check") : l.state === "started" ? ic("play") : `<i>${l.sort + 1}</i>`}</span><span class="pt-lt"><b>${esc(l.title)}</b><small>${l.state === "done" ? `Completed${l.accuracy != null ? ` · ${Math.round(l.accuracy * 100)}% first-try` : ""}` : l.state === "started" ? `In progress · step ${l.position + 1}` : esc(l.outcome || "").slice(0, 110)}</small></span><span class="pt-meta">${ic("clock")}${l.minutes} min</span>${ic("chev", "ic pt-go")}</a>`;
  const courseCard = (c) => `<a class="pt-course" href="#/p/course/${c.id}" style="--c:${c.colour}"><span class="pt-course-top"><span class="pt-art">${courseArt(c)}</span>${c.kind === "mandatory" && c.pct < 100 ? `<span class="pt-tag must">Mandatory</span>` : c.pct === 100 ? `<span class="pt-tag ok">${ic("check")}Completed</span>` : c.done ? `<span class="pt-tag soon">In progress</span>` : ""}</span><span class="pt-course-txt"><b>${esc(c.title)}</b><small>${esc(c.subtitle)}</small></span><span class="pt-course-foot">${bar(c.pct, c.colour)}<em><span>${c.done} of ${c.total} ${kid() ? "lessons" : "sessions"}</span><span>${c.pct}%</span></em></span></a>`;
  const sessCard = (x) => { const st = x.phase;
    return `<article class="pt-sess is-${st}" data-sess="${x.id}"><div class="pt-when"><b>${new Date(x.startsAt).getDate()}</b><small>${new Date(x.startsAt).toLocaleDateString("en-IN", { month: "short" })}</small></div>
      <div class="pt-sess-b"><div class="pt-tags">${st === "live" ? `<span class="pt-tag live"><i></i>Live now</span>` : st === "cancelled" ? `<span class="pt-tag">Cancelled</span>` : st === "past" ? `<span class="pt-tag">${x.attended ? "Attended" : "Ended"}</span>` : `<span class="pt-tag soon" data-session-countdown="${x.startsAt}">Starts ${until(x.startsAt)}</span>`}${x.mandatory ? `<span class="pt-tag must">Mandatory</span>` : ""}${x.registered && st !== "past" && st !== "cancelled" ? `<span class="pt-tag ok">${ic("check")}Registered</span>` : ""}</div>
        <b>${esc(x.title)}</b><small>${fmtDate(x.startsAt)} · ${fmtTime(x.startsAt)} · ${x.minutes} min · ${esc(x.host)}</small><p>${esc(x.about)}</p>
        ${x.objectives.length ? `<ul class="pt-obj">${x.objectives.map((o) => `<li>${ic("target")}${esc(o)}</li>`).join("")}</ul>` : ""}
        <div class="pt-actions">${st === "live" ? (x.registered ? `<button class="btn btn-acc btn-sm" data-act="join" data-id="${x.id}" style="--c:#DB2777">${ic("video")}Join now</button>` : `<button class="btn btn-acc btn-sm" data-act="regjoin" data-id="${x.id}" style="--c:#DB2777">${ic("video")}Register and join</button>`) : st === "upcoming" ? (x.registered ? `<button class="btn btn-ghost btn-sm" data-act="unreg" data-id="${x.id}">Cancel my place</button><span class="pt-hint">${ic("bell")}We'll remind you. The room opens 10 minutes before.</span>` : `<button class="btn btn-acc btn-sm" data-act="reg" data-id="${x.id}" style="--c:#2563EB">${ic("plus")}Register</button>`) : ""}
          ${x.recording ? `<a class="btn btn-ghost btn-sm" href="${esc(x.recording)}" target="_blank" rel="noopener">${ic("play")}Watch recording</a>` : ""}${(x.materials || []).map((m) => `<a class="btn btn-ghost btn-sm" href="${esc(m.u)}" target="_blank" rel="noopener">${ic("download")}${esc(m.t)}</a>`).join("")}</div>
        ${x.attended && st !== "upcoming" ? `<div class="pt-rate" role="group" aria-label="Rate this session">${x.rating ? `<span>You rated it</span>` : `<span>How was it?</span>`}${[1, 2, 3, 4, 5].map((n) => `<button data-act="rate" data-id="${x.id}" data-n="${n}" aria-label="${n} star${n > 1 ? "s" : ""}" aria-pressed="${x.rating === n}" class="${x.rating && n <= x.rating ? "on" : ""}">${ic("star")}</button>`).join("")}</div>` : ""}</div></article>`; };
  const taskCard = (a) => { const [label, icn] = STATUS[a.status], late = a.status === "overdue";
    return `<a class="pt-task ${a.status}" href="#/p/task/${a.id}"><span class="gi gi-sm" style="--c:${a.status === "evaluated" ? "#16A34A" : late ? "#DC2626" : a.status === "submitted" ? "#2563EB" : "#F59E0B"}">${ic(icn)}</span><span class="pt-lt"><b>${esc(a.title)}</b><small>${a.status === "evaluated" ? `Score ${a.score} of ${a.maxScore}` : a.status === "submitted" ? `Handed in ${fmtDate(a.submittedAt)} · waiting to be checked` : `Due ${fmtDate(a.dueAt)} · ${until(a.dueAt)}`}</small></span><span class="pt-tag ${a.status === "evaluated" ? "ok" : late ? "must" : a.status === "draft" ? "soon" : ""}">${label}</span></a>`; };

  /* ---------- app-style blocks (the Skilido One app's blk / stats / rows / tiles) ---------- */
  const kidColour = (k) => ["#2563EB", "#DB2777", "#16A34A", "#F59E0B", "#7C3AED"][k.first.length % 5];
  const xbar = (pct, c) => `<span class="x-bar" role="img" aria-label="${pct} percent"><i style="--w:${pct}%;${c ? `background:${c}` : ""}"></i></span>`;
  const xbadge = (t, k = "") => `<span class="x-badge ${k}">${t}</span>`;
  const xblk = (h, p = "", more = "", cls = "") => `<section class="x-blk ${cls}"><h3>${h}</h3>${p ? `<p>${p}</p>` : ""}${more}</section>`;
  const xstats = (a) => `<div class="x-st">${a.map(([v, l]) => `<div><b>${v}</b><small>${l}</small></div>`).join("")}</div>`;
  const xrow = (r) => { const tag = r.href ? "a" : r.act ? "button" : "div", at = r.href ? `href="${r.href}"` : r.act ? `type="button" data-act="${r.act}"${r.id ? ` data-id="${r.id}"` : ""}` : "";
    return `<${tag} class="x-row${r.cls ? " " + r.cls : ""}" ${at} style="--c:${r.c || "#4F46E5"}"><span class="x-ic">${r.art || ic(r.ic || "sparkle")}</span><span class="x-t"><b>${r.t}</b>${r.s ? `<small>${r.s}</small>` : ""}${r.bar != null ? xbar(r.bar, r.c) : ""}</span>${r.right || ""}${r.href ? ic("chev", "ic x-go") : ""}</${tag}>`; };
  const xrows = (title, items, more = "", none = null) => `<section class="x-blk x-list">${title ? `<header class="x-h"><h3>${title}</h3>${more}</header>` : ""}<div class="x-rows">${(items.length ? items : none ? [none] : []).map(xrow).join("")}</div></section>`;
  const xhero = (href, art, small, title, sub, cta, c) => `<a class="x-hero" href="${href}" style="--c:${c}"><span class="x-hero-art">${art}</span><span class="x-t"><small>${small}</small><b>${title}</b>${sub ? `<em>${sub}</em>` : ""}</span><span class="x-cta">${ic("play")}${cta}</span></a>`;
  const sugRow = (s) => { const l = s.kind === "lesson" ? findLesson(s.id) : null; return { href: s.kind === "lesson" ? `#/p/lesson/${s.id}` : s.kind === "session" ? "#/p/live" : "#/p/learn", ic: s.kind === "session" ? "video" : l && l.state === "started" ? "play" : "sparkle", c: l ? l.course.colour : s.kind === "session" ? "#DB2777" : "#16A34A", t: esc(s.title), s: `${s.mandatory ? "Mandatory · " : l ? `${esc(l.course.title)} · ${l.minutes} min · ` : ""}${esc(s.why)}` }; };
  const taskRow = (a) => ({ href: `#/p/task/${a.id}`, ic: STATUS[a.status][1], c: a.status === "evaluated" ? "#16A34A" : a.status === "overdue" ? "#DC2626" : a.status === "submitted" ? "#2563EB" : "#F59E0B", t: esc(a.title), s: a.status === "evaluated" ? `Score ${a.score} of ${a.maxScore}` : a.status === "submitted" ? `Handed in ${fmtDate(a.submittedAt)}` : `Due ${fmtDate(a.dueAt)} · ${until(a.dueAt)}`, right: xbadge(STATUS[a.status][0], a.status === "evaluated" ? "ok" : a.status === "overdue" ? "bad" : a.status === "draft" ? "sun" : "") });
  const sessRow = (x) => ({ cls: "x-has-btn", ic: "video", c: "#DB2777", t: esc(x.title), s: `${fmtDate(x.startsAt)} · ${fmtTime(x.startsAt)} · ${esc(x.host)}`, right: x.phase === "live" ? `<a class="x-mini hot" href="#/p/live">Join</a>` : x.registered ? xbadge(`${ic("check")}Registered`, "ok") : `<button class="x-mini" data-act="reg" data-id="${x.id}">Register</button>` });
  const certRows = () => ST.certificates.map((c) => ({ ic: "award", c: "#F59E0B", t: esc(c.title), s: `No. ${esc(c.number)} · issued ${fmtDate(c.issuedAt)}`, right: xbadge("Earned", "ok") }));
  const towardRows = () => ST.courses.filter((c) => c.pct < 100 && (c.mine || c.done || c.kind === "mandatory")).map((c) => ({ href: `#/p/course/${c.id}`, art: courseArt(c), c: c.colour, t: esc(c.title), s: `${c.done} of ${c.total} ${kid() ? "lessons" : "sessions"} · ${c.total - c.done} to go for the certificate`, bar: c.pct }));
  const sr = (t) => `<h1 class="x-sr" tabindex="-1">${t}</h1>`;


  /* ---------- Learn, redesigned (learn.css): students get a playful quest, teachers a calm professional academy ---------- */
  const ART3 = { "3l-1": "x-masks", "3l-2": "x-headph", "3l-3": "x-qbook", "3l-4": "x-mic", "leap-1": "x-lifelab", "leap-2": "x-rocket", "leap-3": "x-fly", "ayati-1": "x-capbook", "ayati-2": "x-micbooks", "ayati-3": "x-bulbbooks", "ayati-4": "x-ayati", "ayati-5": "x-books" };
  const art3 = (c, cls = "") => `<img class="${cls}" src="assets/art/${ART3[c.id] || (c.id.startsWith("3l") ? "x-masks" : c.id.startsWith("leap") ? "x-rocket" : "x-books")}.webp" alt="" decoding="async" loading="lazy">`;
  const ring = (pct, size = 120, stroke = 12, label = "") => { const r = (size - stroke) / 2, C = 2 * Math.PI * r; return `<span class="lx-ring" style="--s:${size}px" role="img" aria-label="${pct} percent${label ? ` ${label}` : ""}"><svg viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="lx-ring-bg" stroke-width="${stroke}"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="lx-ring-fg" stroke-width="${stroke}" stroke-dasharray="${C}" style="--off:${C * (1 - pct / 100)};--full:${C}"/></svg><b>${pct}<i>%</i></b></span>`; };
  const unitName = (u, k) => { const m = /^(Theme \d+|Module \d+|Story cycles):?\s*(?:·\s*)?(.*)$/.exec(String(u).replace(/\s*\(.*\)$/, "")); return m ? [m[1], m[2] || u] : [`Part ${k + 1}`, u]; };
  const streak = () => { const days = new Set(allLessons().filter((l) => l.completedAt).map((l) => new Date(l.completedAt).toDateString())); let n = 0; const d = new Date(); if (!days.has(d.toDateString())) d.setDate(d.getDate() - 1); while (days.has(d.toDateString())) { n++; d.setDate(d.getDate() - 1); } return { n, week: [...Array(7)].map((_, i) => { const x = new Date(); x.setDate(x.getDate() - 6 + i); return [x.toLocaleDateString("en-IN", { weekday: "narrow" }), days.has(x.toDateString()), i === 6]; }) }; };
  const SKC = ["#F26B1D", "#0A84FF", "#16A34A", "#C026D3", "#7C3AED", "#E11D74", "#F59E0B"], SKI = { Communication: "mic", "Critical Thinking": "bulb", Creativity: "sparkle", "Emotional Intelligence": "heart", Collaboration: "users", Leadership: "crown", "Problem-Solving": "target", "Financial Literacy": "chart", Confidence: "star", Assessment: "checkbox" };
  const nextOf = (c) => { const l = c.lessons.find((x) => x.state === "started") || c.lessons.find((x) => x.state === "new"); return l ? { ...l, course: c } : null; };
  /* the winding lesson trail: nodes on a gentle wave, the walked part of the path in the course colour */
  function trail(ls, c) {
    const W = 132, H = 232, mid = 118, amp = 46, pts = ls.map((l, i) => [i * W + W / 2, Math.round(mid + amp * Math.sin(i * 1.05))]);
    const path = (p) => p.map(([x, y], i) => (i ? `C${p[i - 1][0] + W / 2},${p[i - 1][1]} ${x - W / 2},${y} ${x},${y}` : `M${x},${y}`)).join(" ");
    const lastDone = ls.reduce((a, l, i) => (l.state === "done" ? i : a), -1), cur = ls.findIndex((l) => l.state === "started") >= 0 ? ls.findIndex((l) => l.state === "started") : lastDone + 1;
    return `<div class="lq-trail-wrap" tabindex="0" aria-label="Lesson path"><div class="lq-trail" style="width:${ls.length * W}px;height:${H}px;--c:${c.colour}">
      <svg class="lq-path" viewBox="0 0 ${ls.length * W} ${H}" aria-hidden="true"><path d="${path(pts)}" class="lq-path-bg"/>${cur > 0 ? `<path d="${path(pts.slice(0, Math.min(cur, ls.length - 1) + 1))}" class="lq-path-fg" pathLength="1"/>` : ""}</svg>
      ${ls.map((l, i) => { const st = i === cur && l.state !== "done" ? "now" : l.state; return `<a class="lq-node ${st}" href="#/p/lesson/${l.id}" style="left:${pts[i][0]}px;top:${pts[i][1]}px;--i:${i}" aria-label="${esc(l.title)}, ${st === "done" ? "completed" : st === "now" ? "you are here" : "not started"}">
        ${st === "now" ? `<span class="lq-here">${l.state === "started" ? `Step ${l.position + 1}` : "Start here"}</span>` : ""}<span class="lq-dot">${st === "done" ? ic("check") : st === "now" ? ic("play") : `<i>${i + 1}</i>`}</span>${st === "done" && l.accuracy != null && l.accuracy >= 0.9 ? `<span class="lq-star">${ic("star")}</span>` : ""}<span class="lq-lbl">${esc(l.title)}<small>${l.minutes} min</small></span></a>`; }).join("")}
    </div></div>`;
  }
  const LX = {
    quest() {
      const L = allLessons(), mine = ST.courses.filter((c) => c.mine), cur = mine.find((c) => c.pct < 100) || mine[0] || ST.courses[0];
      if (!cur) return empty("book", "No lessons yet", "Your lessons appear here as soon as your class is set up.");
      const resume = L.find((l) => l.state === "started"), nx = resume || nextOf(cur), done = L.filter((l) => l.state === "done").length, sk = streak();
      const due = ST.assignments.filter((a) => ["upcoming", "draft", "overdue"].includes(a.status)), live = ST.sessions.filter((x) => x.phase === "live" || x.phase === "upcoming").slice(0, 2);
      const units = [...new Set(cur.lessons.map((l) => l.unit))], uNow = nx ? nx.unit : units[units.length - 1];
      const worlds = [...ST.courses].sort((a, b) => (b.mine - a.mine) || (b.pct === 100) - (a.pct === 100) || a.sort - b.sort);
      return `<div class="lx lq">
      <section class="lq-hero" style="--c:${cur.colour}">
        <span class="lq-blob b1" aria-hidden="true"></span><span class="lq-blob b2" aria-hidden="true"></span>
        <div class="lq-hero-t">
          <span class="lq-eyebrow">${esc(gradeName(ST.me.grade))} · ${esc(cur.title)}</span>
          <h1 tabindex="-1">${resume ? `Welcome back, ${esc(firstName())}.<br>Your quest is waiting.` : `Hi ${esc(firstName())}!<br>Ready for today’s quest?`}</h1>
          <div class="lq-chips">
            <span class="lq-chip fire">${ic("sparkle")}<b>${sk.n}</b> day streak</span>
            <span class="lq-chip sun">${ic("star")}<b>${done}</b> lessons won</span>
            <span class="lq-chip leaf">${ic("award")}<b>${ST.certificates.length}</b> certificate${ST.certificates.length === 1 ? "" : "s"}</span>
          </div>
          <div class="lq-week" aria-label="Learning days this week">${sk.week.map(([d, on, today]) => `<span class="${on ? "on" : ""}${today ? " today" : ""}"><i>${on ? ic("check") : ""}</i>${d}</span>`).join("")}</div>
        </div>
        ${nx ? `<a class="lq-next" href="#/p/lesson/${nx.id}" style="--c:${nx.course.colour}">
          <span class="lq-next-art">${art3(nx.course, "float")}</span>
          <span class="lq-next-t"><small>${resume ? `Continue · step ${resume.position + 1}` : "Your next lesson"}</small><b>${esc(nx.title)}</b><em>${ic("clock")}${nx.minutes} min · ${esc(unitName(nx.unit, 0)[1])}</em></span>
          <span class="lq-play" aria-hidden="true">${ic("play")}</span><span class="sr">${resume ? "Continue" : "Start"}</span></a>` : ""}
        <div class="lq-level">${ring(cur.pct, 132, 14, `of ${esc(cur.title)}`)}<span><b>${esc(cur.title)}</b><small>${cur.done} of ${cur.total} lessons</small></span></div>
      </section>

      <section class="lq-sec" aria-labelledby="lq-map-h"><header class="lq-h"><div><span class="lq-kick">Quest map</span><h2 id="lq-map-h">${esc(unitName(uNow, units.indexOf(uNow))[1])}</h2></div><a class="lq-more" href="#/p/course/${cur.id}">Whole map ${ic("chev")}</a></header>
        <div class="lq-chapters">${units.map((u, k) => { const ls = cur.lessons.filter((l) => l.unit === u), dn = ls.filter((l) => l.state === "done").length, [n] = unitName(u, k), st = dn === ls.length ? "clear" : u === uNow ? "now" : dn ? "part" : "lock"; return `<span class="lq-chap ${st}" style="--c:${cur.colour}" title="${esc(u)}">${st === "clear" ? ic("check") : st === "lock" ? ic("lock") : ic("play")}${esc(n)}<small>${dn}/${ls.length}</small></span>`; }).join("")}</div>
        <div class="lq-map">${trail(cur.lessons.filter((l) => l.unit === uNow), cur)}</div>
      </section>

      <div class="lq-duo">
        <section class="lq-sec" aria-labelledby="lq-ms-h"><header class="lq-h"><div><span class="lq-kick">Today</span><h2 id="lq-ms-h">Missions</h2></div><a class="lq-more" href="#/p/tasks">All tasks ${ic("chev")}</a></header>
          <div class="lq-missions">${[...live.map((x) => `<a class="lq-mis is-live" href="#/p/live"><span class="lq-mis-i">${ic("video")}</span><span><b>${esc(x.title)}</b><small>${x.phase === "live" ? "Live now · join from here" : `${fmtDate(x.startsAt)} · ${fmtTime(x.startsAt)}`}</small></span>${x.phase === "live" ? `<em class="hot">Join</em>` : `<em>${x.registered ? "Booked" : "Book"}</em>`}</a>`),
            ...due.slice(0, 3).map((a) => `<a class="lq-mis ${a.status}" href="#/p/task/${a.id}"><span class="lq-mis-i">${ic(a.status === "draft" ? "file" : "checkbox")}</span><span><b>${esc(a.title)}</b><small>${a.status === "overdue" ? "Late · hand it in today" : a.status === "draft" ? "Draft saved · finish it" : `Due ${fmtDate(a.dueAt)}`}</small></span><em>+${a.maxScore}</em></a>`)].join("") || `<div class="lq-mis none"><span class="lq-mis-i">${ic("check")}</span><span><b>All missions done</b><small>New tasks and live classes appear here.</small></span></div>`}</div></section>
        <section class="lq-sec" aria-labelledby="lq-pu-h"><header class="lq-h"><div><span class="lq-kick">Power-ups</span><h2 id="lq-pu-h">Skills you’re growing</h2></div><a class="lq-more" href="#/p/growth">Passport ${ic("chev")}</a></header>
          <div class="lq-powers">${ST.skills.slice(0, 6).map((s, i) => `<div class="lq-pow" style="--c:${SKC[i % SKC.length]};--i:${i}"><span class="lq-pow-i">${ic(SKI[s.name] || "star")}</span><b>${esc(s.name)}</b><span class="lq-pips" role="img" aria-label="Level ${s.level} of 5">${[1, 2, 3, 4, 5].map((n) => `<i class="${n <= s.level ? "on" : ""}"></i>`).join("")}</span><small>Level ${s.level} · ${esc(s.label)}</small></div>`).join("") || `<p class="lq-none">Finish a lesson to unlock your first power-up.</p>`}</div></section>
      </div>

      <section class="lq-sec" aria-labelledby="lq-w-h"><header class="lq-h"><div><span class="lq-kick">Worlds</span><h2 id="lq-w-h">Every level, one adventure</h2></div></header>
        <div class="lq-worlds">${worlds.map((c, i) => `<a class="lq-world ${c.pct === 100 ? "won" : c.mine ? "mine" : "far"}" href="#/p/course/${c.id}" style="--c:${c.colour};--i:${i}">
          <span class="lq-world-art">${art3(c)}</span><span class="lq-tag">${c.pct === 100 ? `${ic("check")}Completed` : c.mine ? `${ic("play")}Your level` : c.min_grade > (ST.me.grade ?? 0) ? "Coming next" : "Look back"}</span>
          <b>${esc(c.title)}</b><small>${esc(c.subtitle)}</small><span class="lq-world-f"><span class="lq-bar"><i style="--w:${c.pct}%"></i></span><em>${c.done}/${c.total}</em></span></a>`).join("")}</div></section>
      </div>`;
    },
    academy() {
      const L = allLessons(), done = L.filter((l) => l.state === "done").length, pct = L.length ? Math.round(done / L.length * 100) : 0, resume = L.find((l) => l.state === "started");
      const due = ST.assignments.filter((a) => ["upcoming", "draft", "overdue"].includes(a.status)), ses = ST.sessions.filter((x) => x.phase === "live" || x.phase === "upcoming"), att = ST.sessions.filter((x) => x.attended).length;
      const must = ST.courses.filter((c) => c.kind === "mandatory" && c.pct < 100), nx = resume || (must[0] && nextOf(must[0])) || ST.courses.map(nextOf).find(Boolean);
      const status = (c) => c.pct === 100 ? `<span class="ac-pill ok">${ic("check")}Certified</span>` : c.done ? `<span class="ac-pill run">In progress</span>` : c.kind === "mandatory" ? `<span class="ac-pill must">Required</span>` : `<span class="ac-pill">Not started</span>`;
      return `<div class="lx ac">
      <section class="ac-head"><div class="ac-head-t"><span class="ac-eyebrow">Ayati Academy · Professional development</span><h1 tabindex="-1">${esc(ST.me.name)}</h1><p>${esc([ST.me.stage, ST.me.school].filter(Boolean).join(" · ") || "Teacher")} · training plan for this term</p></div>
        <dl class="ac-kpis">${[[`${pct}%`, "Programme complete", pct], [ST.certificates.length, `of ${ST.courses.length} certificates`], [att, "Workshops attended"], [due.length, "Assignments open", null, due.some((a) => a.status === "overdue") ? "warn" : ""]].map(([v, l, p, cls]) => `<div class="${cls || ""}"><dt>${l}</dt><dd>${v}</dd>${p != null ? `<span class="ac-kbar"><i style="--w:${p}%"></i></span>` : ""}</div>`).join("")}</dl></section>
      ${nx ? `<a class="ac-resume" href="#/p/lesson/${nx.id}"><span class="ac-resume-art">${art3(nx.course)}</span><span class="ac-resume-t"><small>${resume ? `Resume · step ${resume.position + 1}` : nx.course.kind === "mandatory" ? "Required next" : "Recommended next"}</small><b>${esc(nx.title)}</b><em>${esc(nx.course.title)} · ${nx.minutes} min</em></span><span class="ac-btn">${ic("play")}${resume ? "Resume" : "Begin session"}</span></a>` : ""}
      <div class="ac-grid"><div class="ac-main">
        <section class="ac-card" aria-labelledby="ac-p-h"><header class="ac-h"><h2 id="ac-p-h">Programme</h2><span>${ST.courses.length} modules · ${L.length} sessions</span></header>
          <div class="ac-table" role="table" aria-label="Programme modules"><div class="ac-tr ac-th" role="row"><span role="columnheader">Module</span><span role="columnheader">Progress</span><span role="columnheader">Sessions</span><span role="columnheader">Status</span></div>
          ${ST.courses.map((c, i) => `<a class="ac-tr" role="row" href="#/p/course/${c.id}" style="--c:${c.colour}"><span role="cell" class="ac-mod"><span class="ac-n">${String(i + 1).padStart(2, "0")}</span><span><b>${esc(c.title)}</b><small>${esc(c.subtitle)}</small></span></span><span role="cell" class="ac-prog"><span class="ac-bar"><i style="--w:${c.pct}%"></i></span><em>${c.pct}%</em></span><span role="cell" class="ac-num">${c.done}<small>/${c.total}</small></span><span role="cell">${status(c)}</span></a>`).join("")}</div></section>
        <section class="ac-card" aria-labelledby="ac-a-h"><header class="ac-h"><h2 id="ac-a-h">Assignments</h2><a href="#/p/tasks">View all ${ic("chev")}</a></header>
          <div class="ac-list">${ST.assignments.slice(0, 4).map((a) => `<a class="ac-row" href="#/p/task/${a.id}"><span class="ac-ri ${a.status}">${ic(STATUS[a.status][1])}</span><span><b>${esc(a.title)}</b><small>${a.status === "evaluated" ? `Scored ${a.score} of ${a.maxScore}` : a.status === "submitted" ? "Awaiting review" : `Due ${fmtDate(a.dueAt)} · ${until(a.dueAt)}`}</small></span><span class="ac-pill ${a.status === "evaluated" ? "ok" : a.status === "overdue" ? "must" : a.status === "draft" ? "run" : ""}">${STATUS[a.status][0]}</span></a>`).join("") || `<p class="ac-none">No assignments yet.</p>`}</div></section>
      </div><aside class="ac-side">
        <section class="ac-card" aria-labelledby="ac-w-h"><header class="ac-h"><h2 id="ac-w-h">Upcoming workshops</h2><a href="#/p/live">Calendar ${ic("chev")}</a></header>
          <ol class="ac-agenda">${ses.slice(0, 4).map((x) => { const d = new Date(x.startsAt); return `<li class="ph-${x.phase}"><span class="ac-date"><small>${d.toLocaleDateString("en-IN", { month: "short" })}</small><b>${d.getDate()}</b></span><span><b>${esc(x.title)}</b><small>${fmtTime(x.startsAt)} · ${x.minutes} min · ${esc(x.host)}</small>${x.mandatory ? `<em>Mandatory</em>` : ""}</span>${x.phase === "live" ? `<a class="ac-mini hot" href="#/p/live">Join</a>` : x.registered ? `<span class="ac-mini ok">${ic("check")}</span>` : `<button class="ac-mini" data-act="reg" data-id="${x.id}">Register</button>`}</li>`; }).join("") || `<li class="none">Nothing scheduled.</li>`}</ol></section>
        <section class="ac-card" aria-labelledby="ac-c-h"><header class="ac-h"><h2 id="ac-c-h">Certification ladder</h2><a href="#/p/growth">Records ${ic("chev")}</a></header>
          <ol class="ac-ladder">${ST.courses.map((c) => { const cert = ST.certificates.find((x) => x.courseId === c.id); return `<li class="${cert ? "ok" : c.done ? "run" : ""}"><i>${cert ? ic("check") : ""}</i><span><b>${esc(c.title)}</b><small>${cert ? `No. ${esc(cert.number)}` : `${c.total - c.done} session${c.total - c.done === 1 ? "" : "s"} to certificate`}</small></span></li>`; }).join("")}</ol></section>
        <a class="ac-card ac-link" href="#/p/resources">${ic("folder")}<span><b>Teaching resources</b><small>Recordings, handouts and session guides</small></span>${ic("chev")}</a>
      </aside></div></div>`;
    },
    course(id) {
      const c = ST.courses.find((x) => x.id === id); if (!c) return empty("book", "Course not found", "It may not be part of your account.", `<a class="btn btn-acc" href="#/p/learn">Back</a>`);
      const units = [...new Set(c.lessons.map((l) => l.unit))], nx = nextOf(c), mins = c.lessons.reduce((a, l) => a + l.minutes, 0), dur = mins < 90 ? `${mins} min` : `${Math.round(mins / 6) / 10} hrs`;
      if (kid()) return `<div class="lx lq"><a class="lx-back" href="#/p/learn">${ic("back")}Learn</a>
        <section class="lq-hero lq-world-hero" style="--c:${c.colour}"><span class="lq-blob b1" aria-hidden="true"></span><span class="lq-blob b2" aria-hidden="true"></span>
          <div class="lq-hero-t"><span class="lq-eyebrow">${esc(c.subtitle)}</span><h1 tabindex="-1">${esc(c.title)}</h1><div class="lq-chips"><span class="lq-chip sun">${ic("star")}<b>${c.done}</b> of ${c.total} won</span><span class="lq-chip leaf">${ic("clock")}${dur} of adventure</span><span class="lq-chip fire">${ic("layers")}${units.length} chapters</span></div>
          ${nx ? `<a class="lq-go" href="#/p/lesson/${nx.id}">${ic("play")}${nx.state === "started" ? "Continue" : c.done ? "Next lesson" : "Start the adventure"}</a>` : `<span class="lq-go done">${ic("award")}World complete</span>`}</div>
          <span class="lq-world-big">${art3(c, "float")}</span><div class="lq-level">${ring(c.pct, 120, 13)}</div></section>
        ${units.map((u, k) => { const ls = c.lessons.filter((l) => l.unit === u), dn = ls.filter((l) => l.state === "done").length, [n, t] = unitName(u, k); return `<section class="lq-sec lq-unit ${dn === ls.length ? "clear" : ""}" style="--c:${c.colour}"><header class="lq-h"><div><span class="lq-kick">${esc(n)}</span><h2>${esc(t)}</h2></div><span class="lq-count">${dn === ls.length ? `${ic("check")}Cleared` : `${dn} of ${ls.length}`}</span></header><div class="lq-map">${trail(ls, c)}</div></section>`; }).join("")}</div>`;
      return `<div class="lx ac"><a class="lx-back" href="#/p/learn">${ic("back")}Academy</a>
        <section class="ac-head ac-course" style="--c:${c.colour}"><div class="ac-head-t"><span class="ac-eyebrow">${c.kind === "mandatory" ? "Required module" : "Module"} · ${ST.courses.indexOf(c) + 1} of ${ST.courses.length}</span><h1 tabindex="-1">${esc(c.title)}</h1><p>${esc(c.subtitle)}</p></div>
          <dl class="ac-kpis">${[[`${c.pct}%`, "Complete", c.pct], [`${c.done}/${c.total}`, "Sessions"], [dur, "Total time"]].map(([v, l, p]) => `<div><dt>${l}</dt><dd>${v}</dd>${p != null ? `<span class="ac-kbar"><i style="--w:${p}%"></i></span>` : ""}</div>`).join("")}</dl>
          ${nx ? `<a class="ac-btn" href="#/p/lesson/${nx.id}">${ic("play")}${nx.state === "started" ? "Resume" : c.done ? "Next session" : "Begin module"}</a>` : ""}</section>
        ${units.map((u, k) => { const ls = c.lessons.filter((l) => l.unit === u), [n, t] = unitName(u, k); return `<section class="ac-card"><header class="ac-h"><h2><span class="ac-un">${esc(n)}</span>${esc(t)}</h2><span>${ls.filter((l) => l.state === "done").length} of ${ls.length} complete</span></header><div class="ac-list">${ls.map((l, i) => `<a class="ac-row ac-ses ${l.state}" href="#/p/lesson/${l.id}"><span class="ac-ri ${l.state === "done" ? "evaluated" : l.state === "started" ? "draft" : ""}">${l.state === "done" ? ic("check") : l.state === "started" ? ic("play") : `<i>${i + 1}</i>`}</span><span><b>${esc(l.title)}</b><small>${esc(l.outcome || "")}</small></span><span class="ac-meta">${ic("clock")}${l.minutes} min</span>${l.state === "done" ? `<span class="ac-pill ok">${l.accuracy != null ? `${Math.round(l.accuracy * 100)}%` : "Done"}</span>` : l.state === "started" ? `<span class="ac-pill run">Step ${l.position + 1}</span>` : `<span class="ac-pill">Open</span>`}</a>`).join("")}</div></section>`; }).join("")}</div>`;
    },
  };

  /* ---------- school screens (school.js): Assessments, Books, Teach, Classwork, Review ---------- */
  const SX_VIEWS = { student: ["assess", "books"], teacher: ["teach", "classwork", "review"] };
  let sxP = null;
  const sxPulse = () => { if (!ST) return; const u = ST.notifications.filter((x) => !x.read).length; if (!EMBED && $(".x-top")) { const b = $(".x-pill[data-act=bell]"); if (b) b.innerHTML = `${ic("bell")}${u ? `<span class="x-cnt">${u}</span>` : ""}`; } else { const b = $(".ibtn[data-act=bell]"); if (b && u && !b.querySelector(".dot")) b.insertAdjacentHTML("beforeend", '<i class="dot"></i>'); } };
  const sxLoad = () => (sxP ||= new Promise((res, rej) => { if (!document.querySelector("link[data-sx]")) { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "school.css?v=9"; l.dataset.sx = "1"; document.head.appendChild(l); } const sc = document.createElement("script"); sc.src = "school.js?v=9"; sc.onload = () => { window.SkilidoSchool.use({ state: () => ST, refresh, pulse: sxPulse }); res(window.SkilidoSchool); }; sc.onerror = () => { sxP = null; rej(new Error("school")); }; document.head.appendChild(sc); }));
  const sxFill = (el) => { if (el && el.querySelector("[data-sx-view]")) sxLoad().then((X) => X.fill(el)).catch(() => toast("We couldn't load this page. Please check your connection.")); };
  /* Skill Passport (passport.js): loaded on first use, rendered into any [data-spx-student] host */
  let ppP = null;
  const ppLoad = () => (ppP ||= new Promise((res, rej) => { if (!document.querySelector("link[data-pp]")) { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "passport.css?v=9"; l.dataset.pp = "1"; document.head.appendChild(l); } const sc = document.createElement("script"); sc.src = "passport.js?v=7"; sc.onload = () => res(window.SkilidoPassport); sc.onerror = () => { ppP = null; rej(new Error("passport")); }; document.head.appendChild(sc); }));
  const ppFill = (el) => { const h = el && el.querySelector("[data-spx-student]:not([data-pp-on])"); if (h) ppLoad().then((X) => X.mount(h, { api, student: h.dataset.spxStudent, toast })).catch(() => toast("We couldn't load the Skill Passport. Please check your connection.")); };
  const ppHost = (id = "") => `<div class="spx" data-spx-student="${esc(id)}"></div>`;
  const sxHost = (view) => `<div class="sx" data-sx-view="${view}"></div>`;

  /* ---------- views ---------- */
  const V = {
    school: () => sxHost("adminschool"), lab: () => sxHost("lab"), assess: () => sxHost("assess"), books: () => sxHost("books"), teach: () => sxHost("teach"), classwork: () => sxHost("classwork"),
    home() {
      if (ST.me.role === "admin") return V.adminHome();
      if (ST.me.role === "parent") return V.parentHome();
      return kid() ? V.stuHome() : V.teaHome();
    },
    stuHome() {
      const L = allLessons(), done = L.filter((l) => l.state === "done").length, resume = L.find((l) => l.state === "started"), sug = ST.suggestions.find((s) => s.kind === "lesson"), nxt = resume || (sug && findLesson(sug.id)) || L.find((l) => l.state === "new" && l.course.mine);
      const cur = nxt ? nxt.course : ST.courses.find((c) => c.mine), due = ST.assignments.filter((a) => ["upcoming", "draft", "overdue"].includes(a.status)), live = ST.sessions.filter((x) => x.phase === "live" || x.phase === "upcoming").slice(0, 2);
      return `${sr(`Hi ${esc(firstName())}`)}<div class="x-cols"><div class="x-col">
        ${nxt ? xhero(`#/p/lesson/${nxt.id}`, courseArt(nxt.course), resume ? `Continue · step ${resume.position + 1}` : "Your next step", esc(nxt.title), `${esc(nxt.course.title)} · ${nxt.minutes} min`, resume ? "Continue" : "Start", nxt.course.colour) : xblk("All lessons done", "You finished every lesson open to you. New ones appear here.")}
        ${cur ? xblk(esc(cur.title), `${cur.done} of ${cur.total} lessons · ${esc(cur.subtitle)}`, xbar(cur.pct, cur.colour)) : ""}
        ${xstats([[done, "Lessons"], [ST.certificates.length, "Certificates"], [ST.sessions.filter((x) => x.attended).length, "Live joined"]])}
        ${xrows("This week’s jobs", [...due.slice(0, 4).map(taskRow), ...live.map(sessRow)], `<a class="x-more" href="#/p/tasks">All ${ic("chev")}</a>`, { ic: "check", c: "#16A34A", t: "Nothing due this week", s: "New tasks and live sessions appear here." })}
        </div><div class="x-col">
        ${xrows("Suggested for you", ST.suggestions.slice(0, 4).map(sugRow), "", { ic: "sparkle", t: "You’re all caught up", s: "New suggestions appear as you learn." })}
        ${xrows("My courses", ST.courses.filter((c) => c.mine).map((c) => ({ href: `#/p/course/${c.id}`, art: courseArt(c), c: c.colour, t: esc(c.title), s: `${c.done} of ${c.total} lessons`, bar: c.pct })), `<a class="x-more" href="#/p/learn">All ${ic("chev")}</a>`)}
        <div class="x-tiles">${[["users", "My squad"], ["store", "Shop"]].map(([i, t]) => `<div class="x-tile off"><span class="x-ic">${ic(i)}</span><span class="x-t"><b>${t}</b><small>Opens when your school connects FLY</small></span></div>`).join("")}</div>
        </div></div>`;
    },
    teaHome() {
      const L = allLessons(), done = L.filter((l) => l.state === "done").length, resume = L.find((l) => l.state === "started"), sug = ST.suggestions.find((s) => s.kind === "lesson"), nxt = resume || (sug && findLesson(sug.id));
      const due = ST.assignments.filter((a) => ["upcoming", "draft", "overdue"].includes(a.status)), ses = ST.sessions.filter((x) => x.phase === "live" || x.phase === "upcoming").slice(0, 3), must = ST.courses.filter((c) => c.kind === "mandatory" && c.pct < 100), mods = ST.courses.length, cur = nxt ? nxt.course : must[0] || ST.courses.find((c) => c.pct < 100);
      return `${sr("Today")}<div class="x-cols"><div class="x-col">
        ${xstats([[`${L.length ? Math.round(done / L.length * 100) : 0}%`, "Training done"], [ST.certificates.length, "Certificates"], [due.length, "To hand in"]])}
        ${nxt ? xhero(`#/p/lesson/${nxt.id}`, courseArt(nxt.course), resume ? `Continue · step ${resume.position + 1}` : "Next session", esc(nxt.title), `${esc(nxt.course.title)} · ${nxt.minutes} min`, resume ? "Continue" : "Start", nxt.course.colour) : ""}
        ${cur ? xblk(`Ayati Academy ${xbadge(cur.kind === "mandatory" ? "Mandatory" : "Module", cur.kind === "mandatory" ? "bad" : "")}`, `Module ${ST.courses.indexOf(cur) + 1} of ${mods} · ${esc(cur.title)} · ${cur.done} of ${cur.total} sessions`, xbar(cur.pct, cur.colour)) : ""}
        ${xrows("Today", [...due.slice(0, 3).map(taskRow), ...ses.map(sessRow)], `<a class="x-more" href="#/p/tasks">All ${ic("chev")}</a>`, { ic: "check", c: "#16A34A", t: "Nothing waiting today", s: "Assignments and workshops appear here." })}
        </div><div class="x-col">
        ${xrows("Your certificates", certRows(), `<a class="x-more" href="#/p/growth">Progress ${ic("chev")}</a>`, { ic: "award", c: "#F59E0B", t: "No certificates yet", s: "Finish every session in a module to earn one." })}
        ${xrows("Toward your next certificate", towardRows().slice(0, 4), `<a class="x-more" href="#/p/learn">Academy ${ic("chev")}</a>`)}
        ${xrows("Suggested for you", ST.suggestions.slice(0, 3).map(sugRow))}
        </div></div>`;
    },
    me() {
      const sm = smode(), m = ST.me;
      return `${sr("Profile")}<div class="x-cols"><div class="x-col"><section class="x-blk x-id"><span class="x-av xl">${initial()}</span><div><h3>${esc(m.name)}</h3><p>${esc(m.mobile || m.email || "")} · ${esc(roleName())}</p>${m.demo ? xbadge(`${ic("shield")}Demo account`, "sun") : xbadge(`${ic("check")}Verified`, "ok")}</div></section>
        ${xrows("Sign-in and security", [{ ic: "lock", t: kid() ? "4-digit PIN" : "6-digit PIN", s: "Your PIN signs you in. Nobody at Skilido can see it." }, { ic: "shield", t: sm ? "Student mode" : "This device", s: sm ? `Opened by ${esc(sm.name.split(" ")[0])}. Leaving needs their PIN.` : "Signed in here. Signing out also forgets this device." }])}
        ${xrows("Account", [{ ic: "user", t: esc(roleName()), s: m.school ? esc(m.school) : m.stage ? esc(m.stage) : "Skilido One" }, ...(m.guardianName ? [{ ic: "heart", t: "Parent or guardian", s: esc(m.guardianName) }] : []), { ic: "award", t: `${ST.certificates.length} certificate${ST.certificates.length === 1 ? "" : "s"}`, s: "Kept with your account", href: ST.me.role === "student" || ST.me.role === "teacher" ? "#/p/growth" : "" }].map((r) => (r.href ? r : { ...r, href: undefined })))}
        </div><div class="x-col">
        ${xrows("", [...(m.demo && !sm ? [{ act: "switch", ic: "users", t: "Switch demo account", s: "Try another sample family, student or teacher" }] : []), sm ? { act: "signout", ic: "users", t: `Back to ${esc(sm.name.split(" ")[0])}`, s: "Asks for the parent’s PIN" } : { act: "signout", ic: "logout", c: "#C0362C", t: "Sign out", s: "You’ll need your PIN next time" }])}
        </div></div>`;
    },
    old_home() {
      const first = ST.me.name.replace(/^(Ms\.|Mr\.|Dr\.)\s*/, "").split(" ")[0], done = allLessons().filter((l) => l.state === "done").length, resume = allLessons().find((l) => l.state === "started"), mine = ST.courses.filter((c) => c.mine);
      const due = ST.assignments.filter((a) => ["upcoming", "draft", "overdue"].includes(a.status)), live = ST.sessions.find((x) => x.phase === "live"), next = ST.sessions.filter((x) => x.phase === "upcoming")[0], must = ST.courses.filter((c) => c.kind === "mandatory" && c.pct < 100);
      return `<section class="pt-hero"><div class="pt-hero-main"><img class="pt-hero-art" src="assets/generated/${kid() ? "student" : "educators"}-v1.webp" alt="" decoding="async"><p class="pt-hello">${kid() ? "Hi" : "Welcome"}, ${esc(first)}</p><h1 tabindex="-1">${done === 0 ? (kid() ? "Ready for your first lesson?" : "Let's start your training.") : resume ? "Pick up where you left off." : kid() ? "Great work. What's next?" : "Your development this term."}</h1>
          ${resume ? `<a class="btn btn-sun btn-lg" href="#/p/lesson/${resume.id}">${ic("play", "ic ic-solid")}Continue: ${esc(resume.title)}</a>` : ST.suggestions[0] && ST.suggestions[0].kind === "lesson" ? `<a class="btn btn-sun btn-lg" href="#/p/lesson/${ST.suggestions[0].id}">${ic("play", "ic ic-solid")}${done ? "Next lesson" : "Start learning"}</a>` : `<a class="btn btn-sun btn-lg" href="#/p/learn">Browse ${kid() ? "lessons" : "training"}</a>`}</div>
        <div class="pt-hero-stats"><div><b>${done}</b><small>${kid() ? "Lessons" : "Sessions"} completed</small></div><div><b>${ST.certificates.length}</b><small>Certificates</small></div><div><b>${ST.sessions.filter((x) => x.attended).length}</b><small>Workshops attended</small></div></div></section>
      ${live ? `<a class="pt-livebar" href="#/p/live"><span class="pt-tag live"><i></i>Live now</span><b>${esc(live.title)}</b><span class="btn btn-white btn-sm">Open ${ic("arrow")}</span></a>` : ""}
      ${!kid() && must.length ? `<section class="pt-sec">${head("Mandatory this term", "Finish these first.")}<div class="pt-grid">${must.map(courseCard).join("")}</div></section>` : ""}
      <section class="pt-sec">${head("Suggested for you", "Picked from your progress, scores and goals. Each one says why.")}<div class="pt-sugs">${ST.suggestions.length ? ST.suggestions.slice(0, 4).map(sugCard).join("") : empty("sparkle", "You're all caught up", "New suggestions appear as you learn.")}</div></section>
      <div class="pt-duo"><section class="pt-sec">${head(kid() ? "Tasks" : "Assignments", due.length ? `${due.length} to do` : "Nothing waiting", `<a class="tlink" href="#/p/tasks">All ${ic("chev")}</a>`)}<div class="pt-list">${due.length ? due.slice(0, 3).map(taskCard).join("") : empty("check", "Nothing due", "Finished work and feedback are in the full list.")}</div></section>
        <section class="pt-sec">${head(kid() ? "Live sessions" : "Workshops", next ? `Next: ${fmtDate(next.startsAt)}` : "", `<a class="tlink" href="#/p/live">All ${ic("chev")}</a>`)}<div class="pt-list">${next ? `<a class="pt-task" href="#/p/live"><span class="gi gi-sm" style="--c:#DB2777">${ic("video")}</span><span class="pt-lt"><b>${esc(next.title)}</b><small>${fmtDate(next.startsAt)} · ${fmtTime(next.startsAt)} · ${esc(next.host)}</small></span><span class="pt-tag ${next.registered ? "ok" : "soon"}">${next.registered ? "Registered" : `Starts ${until(next.startsAt)}`}</span></a>` : empty("video", "No sessions scheduled", "New sessions appear here when they are announced.")}</div></section></div>
      <section class="pt-sec">${head(kid() ? "My courses" : "My modules", "", `<a class="tlink" href="#/p/learn">All ${ic("chev")}</a>`)}<div class="pt-grid">${mine.slice(0, 4).map(courseCard).join("")}</div></section>`;
    },
    learn() { return kid() ? LX.quest() : LX.academy(); },
    course(id) { return LX.course(id); },
    tasks() {
      const order = ["overdue", "draft", "upcoming", "submitted", "evaluated"], groups = { "To do": ST.assignments.filter((a) => ["overdue", "draft", "upcoming"].includes(a.status)), "Handed in": ST.assignments.filter((a) => a.status === "submitted"), "Checked": ST.assignments.filter((a) => a.status === "evaluated") };
      return `<h1 class="pt-title" tabindex="-1">${kid() ? "Tasks" : "Assignments"}</h1>${Object.entries(groups).map(([t, list]) => `<section class="pt-sec">${head(`${t} <span class="pt-n">${list.length}</span>`)}<div class="pt-list">${list.length ? list.sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status)).map(taskCard).join("") : empty("check", "Nothing here", t === "To do" ? "You're up to date." : "Work appears here after you hand it in.")}</div></section>`).join("")}`;
    },
    task(id) {
      const a = ST.assignments.find((x) => x.id === id); if (!a) return empty("file", "Not found", "", `<a class="btn btn-acc" href="#/p/tasks">Back</a>`);
      const locked = a.status === "submitted", checked = a.status === "evaluated", can = !locked && (!checked || a.allowResubmit);
      return `<a class="pt-back" href="#/p/tasks">${ic("back")}${kid() ? "Tasks" : "Assignments"}</a><section class="pt-doc"><div class="pt-tags"><span class="pt-tag ${checked ? "ok" : a.status === "overdue" ? "must" : "soon"}">${STATUS[a.status][0]}</span><span class="pt-tag">${ic("clock")}Due ${fmtDate(a.dueAt)} · ${until(a.dueAt)}</span>${a.attempts ? `<span class="pt-tag">Attempt ${a.attempts}</span>` : ""}</div>
        <h1 tabindex="-1">${esc(a.title)}</h1><p class="pt-brief">${esc(a.brief)}</p>
        ${checked ? `<div class="pt-fb"><div class="pt-score"><b>${a.score}</b><small>of ${a.maxScore}</small></div><div><b>Feedback</b><p>${esc(a.feedback)}</p></div></div>` : ""}
        ${locked ? `<div class="pt-note">${ic("check")}Handed in ${fmtDate(a.submittedAt)}. You'll get a notification when it is checked.</div><div class="pt-answer">${esc(a.body)}</div>` : ""}
        ${can ? `<label class="pt-lab" for="pt-body">${checked ? "Improve your answer and hand it in again" : "Your answer"}</label><textarea id="pt-body" class="pt-ta" rows="8" data-task="${a.id}" placeholder="Write here. It saves by itself.">${esc(checked ? a.body : a.body)}</textarea>
          <div class="pt-save"><span id="pt-saved">${a.savedAt && !checked ? `Saved ${fmtTime(a.savedAt)}` : "Not saved yet"}</span><span id="pt-len"></span></div><button class="btn btn-primary btn-block" data-act="submit" data-id="${a.id}"><span>${checked ? "Hand in again" : "Hand in"}</span></button>` : checked ? `<div class="pt-answer">${esc(a.body)}</div>` : ""}</section>`;
    },
    live() {
      const g = (t, sub, list) => (list.length ? `<section class="pt-sec">${head(t, sub)}<div class="pt-sesss">${list.map(sessCard).join("")}</div></section>` : "");
      const up = ST.sessions.filter((x) => x.phase === "upcoming"), days = [...Array(7)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return d; });
      return `<h1 class="pt-title" tabindex="-1">${kid() ? "Live sessions" : "Workshops and meetings"}</h1>
        <div class="pt-week" aria-label="The next seven days">${days.map((d) => { const n = ST.sessions.filter((x) => x.phase !== "cancelled" && new Date(x.startsAt).toDateString() === d.toDateString()).length; return `<div class="${n ? "has" : ""}"><small>${d.toLocaleDateString("en-IN", { weekday: "short" })}</small><b>${d.getDate()}</b><i>${n ? `${n} session${n > 1 ? "s" : ""}` : ""}</i></div>`; }).join("")}</div>
        ${g("Live now", "Join from here.", ST.sessions.filter((x) => x.phase === "live"))}${g("Upcoming", "Register to hold your place.", up)}${g("Past sessions", "Recordings and materials.", ST.sessions.filter((x) => x.phase === "past").reverse())}${g("Cancelled", "", ST.sessions.filter((x) => x.phase === "cancelled"))}
        ${ST.sessions.length ? "" : empty("video", "No sessions yet", "They appear here as soon as one is scheduled for you.")}`;
    },
    resources() {
      const past = ST.sessions.filter((x) => x.phase === "past"), arts = allLessons();
      return `<h1 class="pt-title" tabindex="-1">Teaching resources</h1><section class="pt-sec">${head("Workshop recordings and handouts", "From sessions that have ended.")}<div class="pt-list">${past.length ? past.map((x) => `<div class="pt-task"><span class="gi gi-sm" style="--c:#7C3AED">${ic("video")}</span><span class="pt-lt"><b>${esc(x.title)}</b><small>${fmtDate(x.startsAt)} · ${esc(x.host)}</small></span><span class="pt-actions">${x.recording ? `<a class="btn btn-ghost btn-sm" href="${esc(x.recording)}" target="_blank" rel="noopener">${ic("play")}Recording</a>` : ""}${(x.materials || []).map((m) => `<a class="btn btn-ghost btn-sm" href="${esc(m.u)}" target="_blank" rel="noopener">${ic("download")}Handout</a>`).join("")}</span></div>`).join("") : empty("folder", "Nothing yet", "Recordings appear after a workshop ends.")}</div></section>
        <section class="pt-sec">${head("Session guides", "One per training session, for quick review before class.")}<div class="pt-list">${arts.map((l) => `<a class="pt-task" href="#/p/lesson/${l.id}"><span class="gi gi-sm" style="--c:${l.course.colour}">${ic("file")}</span><span class="pt-lt"><b>${esc(l.title)}</b><small>${esc(l.course.title)} · ${l.minutes} min</small></span>${ic("chev", "ic pt-go")}</a>`).join("")}</div></section>`;
    },
    passport(id) { return ppHost(id || ""); },
    growth() {
      if (kid()) return ppHost("");
      const ls = allLessons(), done = ls.filter((l) => l.state === "done").sort((a, b) => new Date(b.completedAt) - new Date(a.completedAt)), scored = done.filter((l) => l.accuracy != null), acc = scored.length ? Math.round(scored.reduce((a, l) => a + l.accuracy, 0) / scored.length * 100) : null, checked = ST.assignments.filter((a) => a.status === "evaluated"), top = ST.skills.filter((s) => s.lessonsTotal || s.evidence);
      return `<section class="pt-pass"><span class="pt-pass-glow" aria-hidden="true"></span><div class="pt-pass-id"><span class="pt-pass-av">${esc(ST.me.name.replace(/^(Ms\.|Mr\.|Dr\.)\s*/, "")[0])}</span><div><small>${kid() ? "Skill Passport" : "Professional growth"}</small><h1 tabindex="-1">${esc(ST.me.name)}</h1><p>${kid() ? gradeName(ST.me.grade) : "Ayati Academy"} · built only from lessons, scores and sessions saved in Skilido</p></div></div>
          <div class="pt-pass-stats"><div><b>${done.length}</b><small>${kid() ? "Lessons" : "Sessions"} completed</small></div><div><b>${acc == null ? "–" : acc + "%"}</b><small>First-try accuracy</small></div><div><b>${ST.sessions.filter((x) => x.attended).length}</b><small>Workshops attended</small></div><div><b>${checked.length}</b><small>${kid() ? "Tasks" : "Assignments"} checked</small></div></div></section>
        <section class="pt-sec">${head(kid() ? "My skills" : "Teaching competencies", "A level rises when you complete lessons that practise it and answer well on the first try.")}
          ${done.length || top.length ? `<div class="pt-skills">${top.map((s) => `<div class="pt-skill"><div class="pt-skill-h"><b>${esc(s.name)}</b><span>Level ${s.level} · ${s.label}</span></div>${meter(s.level)}<div class="pt-skill-f"><span>${s.lessonsTotal ? `${s.lessonsDone} of ${s.lessonsTotal} lessons` : "From marked work"}${s.evidence ? ` · ${s.evidence} verified` : ""}</span><span>${s.accuracy == null ? "No scored activities yet" : s.accuracy + "% first-try"}</span></div></div>`).join("")}</div>` : empty("idcard", "Your passport starts with your first lesson", "Skill levels appear here after you complete lessons. Nothing is filled in for you.", `<a class="btn btn-acc" href="#/p/learn" style="--c:#2563EB">Start a lesson</a>`)}</section>
        ${done.length ? `<section class="pt-sec">${head("Skill levels at a glance", "All skills on the same five-level scale.")}<figure class="pt-chart" role="img" aria-label="${top.map((s) => `${s.name} level ${s.level}`).join(", ")}">${top.map((s) => `<div class="pt-crow"><span>${esc(s.name)}</span><div class="pt-ctrack"><i style="--w:${Math.max(4, s.value * 100)}%"></i>${[30, 50, 70, 90].map((t) => `<u style="left:${t}%"></u>`).join("")}</div><b>L${s.level}</b></div>`).join("")}<figcaption>Marks show where Levels 2, 3, 4 and 5 begin.</figcaption></figure></section>` : ""}
        ${(ST.evidence || []).length ? `<section class="pt-sec">${head("Verified evidence", "From work that was marked. Each item counts once, even after a resubmission.")}<div class="pt-list">${ST.evidence.slice(0, 8).map((e) => `<div class="pt-cert"><span class="pt-medal" style="background:${e.source === "lab" ? "#FFF1C9" : "#E8EEFF"};color:${e.source === "lab" ? "#B45309" : "#1D4ED8"}">${ic(e.source === "lab" ? "bulb" : "checkbox")}</span><span class="pt-lt"><b>${esc(e.title)}</b><small>${fmtDate(e.at)} · ${e.skills.map((k) => `${esc(k.name)} level ${k.level}`).join(" · ")}</small></span></div>`).join("")}</div></section>` : ""}
        <div class="pt-duo"><section class="pt-sec">${head("Certificates", "")}<div class="pt-list">${ST.certificates.length ? ST.certificates.map((c) => `<div class="pt-cert"><span class="pt-medal">${ic("award")}</span><span class="pt-lt"><b>${esc(c.title)}</b><small>No. ${esc(c.number)} · ${fmtDate(c.issuedAt)}</small></span></div>`).join("") : empty("award", "No certificates yet", `Finish every ${kid() ? "lesson in a level" : "session in a module"} to earn one.`)}</div></section>
          <section class="pt-sec">${head("Learning history", "Most recent first.")}<ol class="pt-tl">${done.length ? done.slice(0, 8).map((l) => `<li><i style="background:${l.course.colour}"></i><b>${esc(l.title)}</b><small>${fmtDate(l.completedAt)} · ${esc(l.course.title)}${l.accuracy != null ? ` · ${Math.round(l.accuracy * 100)}%` : ""}</small></li>`).join("") : `<li class="none">Nothing completed yet.</li>`}</ol></section></div>`;
    },
    /* ----- parents ----- */
    parentHome() {
      const kids = FAM || [];
      if (!kids.length) return `${sr("Home")}${xblk("Add your child to begin", "Connect your child with the school slip, or register them directly. Each child gets their own 4-digit PIN.")}<div class="x-tiles"><a class="x-tile hero" href="#/p/addchild"><span class="x-ic">${ic("plus")}</span><span class="x-t"><b>Add a child</b><small>Class code + Student ID, or no school</small></span></a></div>`;
      return `${sr("Home")}<div class="x-cols"><div class="x-col">
        <div class="x-tiles">${kids.map((k) => `<button class="x-tile hero" data-act="smode" data-id="${k.id}" type="button"><span class="x-ic">${ic("lock")}</span><span class="x-t"><b>Hand the device to ${esc(k.first)}</b><small>Opens Student mode with ${esc(k.first)}’s own PIN</small></span></button>`).join("")}</div>
        ${xstats([[kids.length, kids.length === 1 ? "Child" : "Children"], [kids.reduce((a, k) => a + k.lessonsDone, 0), "Lessons done"], [kids.reduce((a, k) => a + k.certificates, 0), "Certificates"]])}
        ${kids.map((k) => { const c = k.courses[0]; return xblk(`${esc(k.first)} this week ${xbadge("Skilido One")}`, c ? `${esc(c.title)} · ${c.done} of ${c.total} lessons` : "No courses for this class yet.", c ? xbar(c.pct, c.colour) : ""); }).join("")}
        </div><div class="x-col">
        ${xrows("Needs you", kids.flatMap((k) => [...(k.tasksDue ? [{ href: "#/p/kids", ic: "checkbox", c: "#F59E0B", t: `${esc(k.first)} has ${k.tasksDue} task${k.tasksDue > 1 ? "s" : ""} to do`, s: "Help them hand it in on time" }] : []), ...(k.next ? [{ href: "#/p/kids", ic: "sparkle", c: kidColour(k), t: `${esc(k.first)}’s next lesson`, s: esc(k.next.title) }] : [])]), "", { ic: "check", c: "#16A34A", t: "Nothing needs you right now", s: "Tasks and next lessons for each child appear here." })}
        <div class="x-tiles"><a class="x-tile" href="#/p/kids"><span class="x-ic">${ic("chart")}</span><span class="x-t"><b>Growth</b><small>Each child, one view</small></span></a><a class="x-tile" href="#/p/addchild"><span class="x-ic">${ic("plus")}</span><span class="x-t"><b>Add a child</b><small>Class code + Student ID</small></span></a><div class="x-tile off"><span class="x-ic">${ic("heart")}</span><span class="x-t"><b>Icons Club</b><small>Connects later</small></span></div><div class="x-tile off"><span class="x-ic">${ic("store")}</span><span class="x-t"><b>FLY Bazaar</b><small>Connects later</small></span></div></div>
        </div></div>`;
    },
    kids() {
      const first = ST.me.name.split(" ")[0], kids = FAM || [], names = kids.map((k) => esc(k.first)), who = names.length > 1 ? names.slice(0, -1).join(", ") + " &amp; " + names[names.length - 1] : names[0] || "your child";
      const tot = (f) => kids.reduce((a, k) => a + (k[f] || 0), 0), TONES = [["#FFF3D6", "#F5A700", "bulb"], ["#E3F7E6", "#16A34A", "leaf"], ["#E4F0FF", "#2563EB", "target"], ["#F1E8FF", "#7C3AED", "star"]];
      const tiles = kids.flatMap((k) => k.courses.map((c) => ({ k, t: c.title, s: `${esc(k.first)} · ${c.done} of ${c.total} lessons` }))).slice(0, 3);
      const kidArt = (k, i) => `<img src="assets/dz/fm-a${i % 2 + 1}.webp?v=1" alt="" loading="lazy">`, kidPic = { Aarav: "fm-k1", Dharshit: "fm-k2" };
      return `<div class="dz-fam"><header class="dz-fh rv"><p>Hi, ${esc(first)} <span aria-hidden="true">👋</span></p><h1 tabindex="-1">${kids.length ? `What ${who} ${kids.length > 1 ? "are" : "is"} learning` : "Add your child to begin"}</h1></header>
        <div class="dz-ftop"><section class="dz-fhero rv"><div><h2>Your family’s learning journey</h2><p>Courses, projects and real-world skills for your children.</p><a class="dz-btn" href="#/home">Explore Learning ${ic("arrow")}</a></div><span class="dz-fhero-art" aria-hidden="true"><img src="assets/dz/fm-hero.webp?v=1" alt="" loading="lazy"></span></section>
          <div class="dz-fstats"><div class="t1 rv"><span><img src="assets/dz/fm-s1.webp?v=1" alt=""></span><b>${kids.length}</b><small>${kids.length === 1 ? "Child" : "Children"}</small></div><div class="t2 rv"><span><img src="assets/dz/fm-s2.webp?v=1" alt=""></span><b>${tot("lessonsDone")}</b><small>Lessons Completed</small></div><div class="t3 rv"><span><img src="assets/dz/fm-s3.webp?v=1" alt=""></span><b>${tot("certificates")}</b><small>Certificates</small></div></div></div>
        <section class="dz-fsec"><header class="dz-fsh"><div><h2>Your Children</h2><p>Track their learning, progress and next activity.</p></div><a class="dz-btn" href="#/p/addchild">${ic("plus")}Add a child</a></header>
        ${kids.length ? `<div class="dz-kids">${kids.map((k, i) => { const c = k.courses[0], pct = c ? Math.round(c.done / Math.max(1, c.total) * 100) : 0; return `<article class="dz-kid rv" style="--c:${["#2563EB", "#DB2777", "#16A34A", "#F59E0B", "#7C3AED"][k.first.length % 5]};--i:${i}"><span class="dz-kid-art" aria-hidden="true">${kidArt(k, i)}</span>
          <header><span class="dz-kid-av">${kidPic[k.first] ? `<img src="assets/dz/${kidPic[k.first]}.webp?v=1" alt="">` : esc(k.first[0])}</span><span class="dz-kid-t"><b>${esc(k.name)}</b><small>${esc([k.gradeName, k.cls].filter(Boolean).join(" · "))}</small>${c ? `<em>${esc(c.title)}</em>` : ""}</span><button class="dz-kid-go" type="button" data-act="smode" data-id="${k.id}" aria-label="Open Student mode for ${esc(k.first)}" title="Open Student mode for ${esc(k.first)}">${ic("chev")}</button></header>
          ${c ? `<div class="dz-kid-p"><span><b>${c.done}</b> / ${c.total} Lessons</span><span>${pct}%</span></div><span class="dz-bar"><i style="--w:${pct}%"></i></span>` : `<p class="pt-hint">No courses for this class yet.</p>`}
          <div class="dz-kid-s"><div><img src="assets/dz/fm-i1.webp?v=1" alt=""><span><b>${k.lessonsDone}</b><small>Lessons</small></span></div><div><img src="assets/dz/fm-i2.webp?v=1" alt=""><span><b>${k.tasksDue}</b><small>Tasks</small></span></div><div><img src="assets/dz/fm-i3.webp?v=1" alt=""><span><b>${k.certificates}</b><small>Certificates</small></span></div></div><a class="dz-kid-pp" href="#/p/passport/${k.id}">${ic("idcard")}<span>Open ${esc(k.first)}'s Skill Passport</span>${ic("chev")}</a></article>`; }).join("")}</div>` : empty("users", "No children yet", "Connect your child with the school slip, or register them directly.", `<a class="btn btn-acc" href="#/p/addchild" style="--c:#2563EB">Add a child</a>`)}</section>
        ${kids.length ? `<section class="dz-fsec"><header class="dz-fsh"><div><h2>Continue Learning</h2></div></header><div class="dz-cont">${[...tiles.map((x) => ({ ...x, act: `data-act="smode" data-id="${x.k.id}"` })), ...kids.slice(0, 2).map((k) => ({ t: `${k.first}'s Skill Passport`, s: "Growth and verified skills", href: `#/p/passport/${k.id}` }))].slice(0, 4).map((x, i) => { const [bg, c, icn] = TONES[i % 4]; return `<${x.href ? `a href="${x.href}"` : `button type="button" ${x.act}`} class="dz-ct rv" style="--bg:${bg};--c:${c};--i:${i}"><span class="dz-ct-i"><img src="assets/dz/fm-c${i % 4 + 1}.webp?v=1" alt=""></span><span class="dz-ct-t"><b>${esc(x.t)}</b><small>${x.s}</small></span><span class="dz-ct-p">${ic("play")}</span></${x.href ? "a" : "button"}>`; }).join("")}</div></section>` : ""}</div>`;
    },
    addchild() {
      const cons = ["I am the parent or guardian of this child.", "My child may use Skilido for learning, stories and team activities.", "I understand teachers supervise what students share.", "Skilido may save my child's lessons, answers and progress.", "I can see my child's activity and withdraw this consent at any time."];
      const consentBox = (id) => `<fieldset class="pt-cons"><legend>Your consent</legend>${cons.map((c, i) => `<label class="chk"><input type="checkbox" name="c${i}" required><span class="box">${ic("check")}</span><span>${c}</span></label>`).join("")}</fieldset>`;
      return `<a class="pt-back" href="#/p/home">${ic("back")}Family</a><h1 class="pt-title" tabindex="-1">Add a child</h1>
        <div class="pt-duo"><form class="pt-doc" id="pt-addslip"><b>From a partner school</b><p class="pt-hint">Use the class code and Student ID on the school slip. Demo slip: SKLDEM and SK1004.</p><div class="pt-form"><label class="grow">Class code<input name="classCode" required maxlength="8" autocapitalize="characters"></label><label class="grow">Student ID<input name="studentId" required maxlength="12" autocapitalize="characters"></label></div>${consentBox("s")}<button class="btn btn-acc" style="--c:#2563EB">${ic("plus")}Connect my child</button></form>
        <form class="pt-doc" id="pt-adddirect"><b>No partner school</b><p class="pt-hint">Your child starts with Learn and the Skill Passport.</p><div class="pt-form"><label class="grow">First name<input name="name" required maxlength="40"></label><label>Class<select name="grade" required><option value="">Choose</option>${[[-1, "LKG"], [0, "UKG"], [1, "Grade 1"], [2, "Grade 2"], [3, "Grade 3"], [4, "Grade 4"], [5, "Grade 5"], [6, "Grade 6"], [7, "Grade 7"], [8, "Grade 8"]].map(([v, t]) => `<option value="${v}">${t}</option>`).join("")}</select></label><label>Child's 4-digit PIN<input name="pin" required inputmode="numeric" pattern="[0-9]{4}" maxlength="4"></label></div>${consentBox("d")}<button class="btn btn-acc" style="--c:#16A34A">${ic("plus")}Add my child</button></form></div>`;
    },
    /* ----- administrator ----- */
    adminHome() { const t = AD.totals; return `<h1 class="pt-title" tabindex="-1">Overview</h1><div class="pt-kpis">${[["Students", t.students], ["Teachers", t.teachers], ["Lessons completed", t.lessonsCompleted], ["Waiting for review", t.waiting]].map(([l, v]) => `<div><b>${v}</b><small>${l}</small></div>`).join("")}</div>
      <div class="pt-duo"><section class="pt-sec">${head("Waiting for review", "", `<a class="tlink" href="#/p/review">Open ${ic("chev")}</a>`)}<div class="pt-list">${AD.submissions.filter((s) => s.status === "submitted").slice(0, 4).map((s) => `<a class="pt-task" href="#/p/review"><span class="gi gi-sm" style="--c:#2563EB">${ic("file")}</span><span class="pt-lt"><b>${esc(s.title)}</b><small>${esc(s.who)} · ${fmtDate(s.submittedAt)}</small></span>${ic("chev", "ic pt-go")}</a>`).join("") || empty("check", "Nothing waiting", "New hand-ins appear here.")}</div></section>
      <section class="pt-sec">${head("Next sessions", "", `<a class="tlink" href="#/p/sessions">Manage ${ic("chev")}</a>`)}<div class="pt-list">${AD.sessions.filter((x) => x.status === "scheduled" && new Date(x.startsAt) > Date.now()).slice(0, 4).map((x) => `<div class="pt-task"><span class="gi gi-sm" style="--c:#DB2777">${ic("video")}</span><span class="pt-lt"><b>${esc(x.title)}</b><small>${fmtDate(x.startsAt)} · ${x.audience}s · ${x.registered} registered</small></span></div>`).join("") || empty("cal", "None scheduled", "Create one under Sessions.")}</div></section></div>`; },
    review() { if (ST.me.role === "teacher") return sxHost("review"); const w = AD.submissions.filter((s) => s.status === "submitted"), d = AD.submissions.filter((s) => s.status === "evaluated"); return `<h1 class="pt-title" tabindex="-1">Review</h1><section class="pt-sec">${head(`Waiting <span class="pt-n">${w.length}</span>`)}${w.map((s) => `<form class="pt-doc pt-rev" data-user="${s.userId}" data-asg="${s.assignmentId}"><div class="pt-tags"><span class="pt-tag">${esc(s.who)} · ${s.role}</span><span class="pt-tag">${fmtDate(s.submittedAt)}</span></div><b>${esc(s.title)}</b><div class="pt-answer">${esc(s.body)}</div><div class="pt-rev-f"><label>Score (0 to ${s.maxScore})<input type="number" min="0" max="${s.maxScore}" name="score" required inputmode="numeric"></label><label class="grow">Feedback<input name="feedback" required minlength="5" placeholder="One helpful line"></label><button class="btn btn-acc btn-sm" style="--c:#16A34A">Save</button></div></form>`).join("") || empty("check", "Nothing waiting", "")}</section>
      <section class="pt-sec">${head(`Checked <span class="pt-n">${d.length}</span>`)}<div class="pt-list">${d.map((s) => `<div class="pt-task"><span class="gi gi-sm" style="--c:#16A34A">${ic("award")}</span><span class="pt-lt"><b>${esc(s.title)}</b><small>${esc(s.who)} · ${s.score} of ${s.maxScore} · ${esc(s.feedback)}</small></span></div>`).join("")}</div></section>`; },
    sessions() { return `<h1 class="pt-title" tabindex="-1">Sessions</h1><form class="pt-doc" id="pt-new"><b>Schedule a session</b><div class="pt-form"><label class="grow">Title<input name="title" required minlength="4" maxlength="120"></label><label>For<select name="audience"><option value="teacher">Teachers</option><option value="student">Students</option><option value="all">Everyone</option></select></label><label>Date and time<input type="datetime-local" name="startsAt" required></label><label>Minutes<input type="number" name="minutes" value="45" min="10" max="240" required></label><label class="grow">Host<input name="host" maxlength="80"></label><label class="grow">About<input name="about" maxlength="600"></label><label class="chk"><input type="checkbox" name="mandatory"><span class="box">${ic("check")}</span>Mandatory</label></div><button class="btn btn-acc btn-sm" style="--c:#2563EB">${ic("plus")}Schedule</button></form>
      <section class="pt-sec">${head("All sessions", "Registered and attended counts come from saved records.")}<div class="pt-table"><table><thead><tr><th>Session</th><th>For</th><th>When</th><th>Registered</th><th>Attended</th><th></th></tr></thead><tbody>${AD.sessions.map((x) => `<tr class="${x.status}"><th>${esc(x.title)}${x.mandatory ? ` <span class="pt-tag must">Mandatory</span>` : ""}</th><td>${x.audience}</td><td>${fmtDate(x.startsAt)} ${fmtTime(x.startsAt)}</td><td>${x.registered}</td><td>${x.attended}</td><td>${x.status === "cancelled" ? "Cancelled" : new Date(x.startsAt) > Date.now() ? `<button class="btn btn-ghost btn-sm" data-act="cancel" data-id="${x.id}">Cancel</button>` : "Ended"}</td></tr>`).join("")}</tbody></table></div></section>`; },
    people() { return `<h1 class="pt-title" tabindex="-1">People</h1><div class="pt-table"><table><thead><tr><th>Name</th><th>Role</th><th>Stage</th><th>Started</th><th>Completed</th><th>First-try accuracy</th></tr></thead><tbody>${AD.people.map((p) => `<tr><th>${esc(p.name)}<small>${esc(p.email)}</small></th><td>${p.role}${p.grade ? ` · Grade ${p.grade}` : ""}</td><td>${esc(p.stage)}</td><td>${p.started}</td><td>${p.completed}</td><td>${p.accuracy == null ? "–" : p.accuracy + "%"}</td></tr>`).join("")}</tbody></table></div>`; },
  };
  let AD = null;

  /* ---------- lesson player ---------- */
  let LP = null;
  async function openLesson(id) {
    const sc = $("#screen"), hash = location.hash; sc.innerHTML = `<div class="pt-load" aria-busy="true"><i></i><i></i><i></i></div>`;
    const r = await api("GET", `/lesson?id=${encodeURIComponent(id)}`);
    if (!sc.isConnected || location.hash !== hash) return;
    if (!r.ok) { sc.innerHTML = `<div class="lesson-error">${empty("book", "We couldn't open that lesson", esc(r.data.message || ""), `<button class="btn btn-acc" data-act="retry" data-id="${esc(id)}">Try again</button>`)}</div>`; return; }
    LP = { ...r.data, i: Math.min(r.data.position, r.data.steps.length - 1), work: {}, fb: {} };
    r.data.steps.forEach((s, i) => { const a = r.data.answers[i]; if (a && a.ok) LP.fb[i] = { ok: true, restored: true }; });
    if (r.data.completedAt) LP.i = 0;
    drawStep();
  }
  const scored = (s) => ["quiz", "sort", "order", "match", "scenario"].includes(s.t);
  function drawStep() {
    const s = LP.steps[LP.i], n = LP.steps.length, fb = LP.fb[LP.i], sc = $("#screen"), w = (LP.work[LP.i] ??= s.t === "sort" ? {} : s.t === "order" ? s.items.map((x) => x.id) : s.t === "match" ? {} : s.t === "reflect" ? { text: (LP.answers[LP.i] || {}).text || "" } : {});
    const body = {
      card: () => `<div class="lp-card"><span class="gi gi-lg" style="--c:${LP.course.colour}">${ic(s.ic || "sparkle")}</span><h2>${esc(s.h)}</h2><p>${esc(s.b)}</p></div>`,
      do: () => `<div class="lp-card"><span class="gi gi-lg" style="--c:#16A34A">${ic("checkbox")}</span><h2>${esc(s.h)}</h2><p>${esc(s.b)}</p><label class="chk lp-did"><input type="checkbox" data-act="did" ${(LP.answers[LP.i] || {}).seen || w.seen ? "checked" : ""}><span class="box">${ic("check")}</span>I did this</label></div>`,
      quiz: () => `<h2 class="lp-q">${esc(s.q)}</h2><div class="lp-opts">${s.o.map((o, k) => `<button class="lp-opt ${fb && fb.pick === k ? (fb.ok ? "ok" : "no") : ""} ${fb && fb.ok && fb.solution === k ? "ok" : ""}" data-act="pick" data-k="${k}" ${fb && fb.ok ? "disabled" : ""}><span>${"ABCD"[k]}</span>${esc(o)}</button>`).join("")}</div>`,
      scenario: () => `<div class="lp-scn">${ic("msg")}<p>${esc(s.q)}</p></div><div class="lp-opts">${s.o.map((o, k) => `<button class="lp-opt ${fb && fb.pick === k ? (fb.ok ? "ok" : "no") : ""}" data-act="pick" data-k="${k}" ${fb && fb.ok ? "disabled" : ""}><span>${"ABCD"[k]}</span>${esc(o)}</button>`).join("")}</div>`,
      sort: () => { const pool = s.items.filter((x) => w[x.id] == null); return `<h2 class="lp-q">${esc(s.q)}</h2><p class="lp-how">Drag each card into a box, or tap a card and then tap a box.</p><div class="lp-pool" data-drop="pool">${pool.map((x) => `<button class="lp-chip ${LP.sel === x.id ? "sel" : ""}" draggable="true" data-act="chip" data-id="${x.id}">${esc(x.text)}</button>`).join("") || `<span class="lp-done-pool">${ic("check")}All placed</span>`}</div><div class="lp-buckets">${s.buckets.map((b, k) => `<div class="lp-bucket" data-drop="${k}" data-act="bucket" data-k="${k}" tabindex="0" role="button" aria-label="${esc(b)} box"><b>${esc(b)}</b>${s.items.filter((x) => w[x.id] === k).map((x) => `<button class="lp-chip in" draggable="true" data-act="chip" data-id="${x.id}">${esc(x.text)}</button>`).join("")}</div>`).join("")}</div>`; },
      order: () => `<h2 class="lp-q">${esc(s.q)}</h2><p class="lp-how">Drag to reorder, or use the arrows.</p><ol class="lp-order">${w.map((id, k) => `<li draggable="true" data-id="${id}" data-k="${k}"><span class="lp-grip">${k + 1}</span><span>${esc(s.items.find((x) => x.id === id).text)}</span><span class="lp-mv"><button data-act="up" data-k="${k}" aria-label="Move up" ${k === 0 ? "disabled" : ""}>${ic("chev")}</button><button data-act="down" data-k="${k}" aria-label="Move down" ${k === w.length - 1 ? "disabled" : ""}>${ic("chev")}</button></span></li>`).join("")}</ol>`,
      match: () => `<h2 class="lp-q">${esc(s.q)}</h2><p class="lp-how">Tap an item on the left, then its match on the right.</p><div class="lp-match"><div>${s.left.map((x, k) => `<button class="lp-m l ${LP.sel === x.id ? "sel" : ""} ${w[x.id] != null ? "p" + (k % 4) : ""}" data-act="ml" data-id="${x.id}">${esc(x.text)}</button>`).join("")}</div><div>${s.right.map((x) => { const owner = s.left.findIndex((l) => w[l.id] === x.id); return `<button class="lp-m r ${owner >= 0 ? "p" + (owner % 4) : ""}" data-act="mr" data-id="${x.id}">${esc(x.text)}</button>`; }).join("")}</div></div>`,
      video: () => `<h2 class="lp-q">${esc(s.h)}</h2><div class="lp-frame">${w.play ? `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(s.yt)}?autoplay=1&rel=0&modestbranding=1" title="${esc(s.h)}" allow="accelerometer; autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>` : `<button class="lp-play" data-act="play" aria-label="Play video: ${esc(s.h)}"><img src="https://i.ytimg.com/vi/${encodeURIComponent(s.yt)}/hqdefault.jpg" alt="" loading="lazy"><span>${ic("play")}</span></button>`}</div><p class="lp-vcap">${esc(s.b)}</p><p class="pt-hint">${ic("shield")}Plays from YouTube inside the lesson. You can continue without watching.</p>`,
      reflect: () => `<h2 class="lp-q">${esc(s.q)}</h2><textarea class="pt-ta" id="lp-ref" rows="5" placeholder="Write a few words. It saves by itself.">${esc(w.text)}</textarea><div class="pt-save"><span id="lp-saved">${w.text ? "Saved" : "Your answer is saved to your account."}</span></div>`,
    }[s.t]();
    const ready = s.t === "sort" ? s.items.every((x) => w[x.id] != null) : s.t === "match" ? s.left.every((x) => w[x.id] != null) : true, last = LP.i === n - 1, okNow = !scored(s) || (fb && fb.ok);
    sc.innerHTML = `<div class="lp" style="--c:${LP.course.colour}"><header class="lp-top"><a class="lp-x" href="#/p/course/${LP.course.id}" aria-label="Close lesson">${ic("x")}</a><div class="lp-prog" role="progressbar" aria-valuemin="1" aria-valuemax="${n}" aria-valuenow="${LP.i + 1}" aria-label="Step ${LP.i + 1} of ${n}">${LP.steps.map((_, k) => `<i class="${k < LP.i ? "d" : k === LP.i ? "c" : ""}"></i>`).join("")}</div><span class="lp-n">${LP.i + 1}/${n}</span></header>
      <p class="lp-crumb">${esc(LP.course.title)} · ${esc(LP.title)}</p><section class="lp-body" id="lp-body" tabindex="-1">${body}
        ${fb && !fb.restored ? `<div class="lp-fb ${fb.ok ? "ok" : "no"}" role="status">${ic(fb.ok ? "check" : "bulb")}<div><b>${fb.ok ? (kid() ? "Yes! That's right." : "Correct.") : "Not quite."}</b><p>${esc(fb.why || "")}</p></div></div>` : fb && fb.restored ? `<div class="lp-fb ok" role="status">${ic("check")}<div><b>Already answered correctly.</b></div></div>` : ""}</section>
      <footer class="lp-foot"><button class="btn btn-ghost" data-act="prev" ${LP.i === 0 ? "disabled" : ""}>${ic("back")}Back</button>
        ${scored(s) && !okNow ? `${fb && !fb.ok && s.t !== "quiz" && s.t !== "scenario" ? `<button class="btn btn-ghost" data-act="show">Show me</button>` : ""}${s.t === "quiz" || s.t === "scenario" ? `<span class="pt-hint">Choose an answer</span>` : `<button class="btn btn-acc" data-act="check" ${ready ? "" : "disabled"}>Check</button>`}` : `<button class="btn btn-acc" data-act="${last ? "finish" : "next"}">${last ? "Finish lesson" : "Continue"}${ic("arrow")}</button>`}</footer></div>`;
    $("#lp-body").focus({ preventScroll: true }); scrollTo({ top: 0, behavior: "instant" });
    if (s.t === "sort" || s.t === "order") bindDrag(s);
    if (s.t === "reflect") {
      let timer, inFlight;
      const lesson = LP.id, step = LP.i, status = $("#lp-saved"), input = $("#lp-ref");
      let saved = w.text;
      w.save = async () => {
        clearTimeout(timer);
        if (inFlight) await inFlight;
        if (w.text === saved) return true;
        const text = w.text;
        inFlight = api("POST", "/lesson/save", { lesson, step, text, position: step });
        const result = await inFlight;
        inFlight = null;
        if (result.ok) saved = text;
        if (status.isConnected && w.text === text) {
          status.textContent = result.ok ? "Saved" : "Couldn’t save. Try again before leaving this step.";
        }
        return result.ok;
      };
      input.addEventListener("input", () => {
        w.text = input.value;
        status.textContent = "Saving…";
        clearTimeout(timer);
        timer = setTimeout(w.save, 500);
      });
    }
  }
  function bindDrag(s) {
    let drag = null; const w = LP.work[LP.i];
    $$("[draggable=true]").forEach((el) => { el.addEventListener("dragstart", (e) => { drag = el.dataset.id; e.dataTransfer.effectAllowed = "move"; try { e.dataTransfer.setData("text/plain", drag); } catch {} el.classList.add("dragging"); }); el.addEventListener("dragend", () => el.classList.remove("dragging")); });
    if (s.t === "sort") $$("[data-drop]").forEach((z) => { z.addEventListener("dragover", (e) => { e.preventDefault(); z.classList.add("over"); }); z.addEventListener("dragleave", () => z.classList.remove("over")); z.addEventListener("drop", (e) => { e.preventDefault(); if (drag == null) return; if (z.dataset.drop === "pool") delete w[+drag]; else w[+drag] = +z.dataset.drop; LP.sel = null; delete LP.fb[LP.i]; drawStep(); }); });
    if (s.t === "order") $$(".lp-order li").forEach((li) => { li.addEventListener("dragover", (e) => { e.preventDefault(); li.classList.add("over"); }); li.addEventListener("dragleave", () => li.classList.remove("over")); li.addEventListener("drop", (e) => { e.preventDefault(); if (drag == null) return; const from = w.indexOf(+drag), to = +li.dataset.k; w.splice(to, 0, w.splice(from, 1)[0]); delete LP.fb[LP.i]; drawStep(); }); });
  }
  async function sendAnswer(answer, pick) { const i = LP.i, r = await api("POST", "/lesson/answer", { lesson: LP.id, step: i, answer }); if (!r.ok) return toast(r.data.message || "Please try again."); LP.fb[i] = { ...r.data, pick }; LP.answers[i] = { ok: r.data.ok }; drawStep(); }
  const answerOf = (s, w) => (s.t === "sort" ? [...s.items].sort((a, b) => a.id - b.id).map((x) => w[x.id]) : s.t === "order" ? [...w] : [...s.left].sort((a, b) => a.id - b.id).map((x) => w[x.id]));
  async function finish() {
    const r = await api("POST", "/lesson/complete", { lesson: LP.id }); if (r.status === 409) { const m = (r.data.missing || [])[0]; if (m != null) { LP.i = m; drawStep(); } return toast("One activity still needs an answer."); } if (!r.ok) return toast(r.data.message || "Please try again.");
    await refresh(); const nxt = ST.suggestions.find((x) => x.kind === "lesson" && x.id !== LP.id), pct = r.data.scored ? Math.round(r.data.correct / r.data.scored * 100) : null, stars = pct == null ? 3 : pct === 100 ? 3 : pct >= 60 ? 2 : 1;
    $("#screen").innerHTML = `<div class="lp lp-end" style="--c:${LP.course.colour}">${reduce || r.data.already ? "" : `<div class="lp-burst" aria-hidden="true">${Array.from({ length: 18 }, (_, k) => `<i style="--a:${k * 20}deg;--d:${60 + (k % 5) * 22}px;--h:${["#FFC72C", "#2563EB", "#16A34A", "#DB2777"][k % 4]}"></i>`).join("")}</div>`}
      <div class="lp-stars" role="img" aria-label="${stars} of 3 stars">${[1, 2, 3].map((k) => `<span class="${k <= stars ? "on" : ""}" style="--k:${k}">${ic("star")}</span>`).join("")}</div><h1 tabindex="-1">${r.data.already ? "Lesson reviewed" : kid() ? "Lesson complete!" : "Session complete"}</h1><p>${esc(LP.title)}</p>
      <div class="pt-kpis">${pct == null ? "" : `<div><b>${r.data.correct}/${r.data.scored}</b><small>Right on the first try</small></div>`}<div><b>${LP.competencies.length}</b><small>Skills practised</small></div></div><p class="lp-skills">${LP.competencies.map((c) => `<span class="pt-tag">${esc(c)}</span>`).join("")}</p>
      ${r.data.certificate ? `<div class="pt-cert big"><span class="pt-medal">${ic("award")}</span><span class="pt-lt"><b>Certificate earned: ${esc(r.data.certificate.title)}</b><small>No. ${esc(r.data.certificate.number)}</small></span></div>` : ""}
      <div class="lp-end-f">${nxt ? `<a class="btn btn-sun btn-lg" href="#/p/lesson/${nxt.id}">Next: ${esc(nxt.title)}${ic("arrow")}</a>` : ""}<a class="btn btn-ghost" href="#/p/course/${LP.course.id}">Back to ${esc(LP.course.title)}</a></div></div>`;
    $("#screen h1").focus({ preventScroll: true });
  }

  /* ---------- actions ---------- */
  async function act(a, el) {
    const id = el.dataset.id, redraw = async (msg) => { await refresh(); route(); if (msg) toast(msg); };
    if (a === "menu") { const m = $(".me-menu"); m.hidden = !m.hidden; el.setAttribute("aria-expanded", !m.hidden); return; }
    if (a === "signout" || a === "switch") { await api("POST", "/logout"); if (!smode() && window.SkilidoDoor) window.SkilidoDoor.clearRemembered(); FAM = null; return exit(); }
    if (a === "smode") { const k = FAM.find((x) => x.id === id); if (!k || !window.SkilidoDoor) return; const me = ST.me, r = await window.SkilidoDoor.pinSheet({ title: `Hi ${k.first}! Your secret PIN?`, sub: "Student mode shows learning only. Leaving it needs the parent's PIN.", len: 4, hint: k.demoPin ? `Sample PIN: ${k.demoPin}` : "", submit: async (pin) => { const x = await api("POST", "/family/student-mode", { child: k.id, pin }); return x.ok ? { ok: true, data: x.data } : { ok: false, message: x.data.message }; } });
      if (!r) return; window.SkilidoDoor.markStudentMode({ contact: me.mobile || me.email, name: me.name, role: "parent" }); store.set(r.data.token, false); ST = r.data; FAM = null; if (EMBED) { toast(`Student mode for ${k.first}. Leaving needs your PIN.`); return EMBED.switched(); } shell(); bind(); history.replaceState(null, "", "#/p/home"); await route(); return toast(`Student mode for ${k.first}. Leaving needs your PIN.`); }
    if (a === "retry") return EMBED && id ? openLesson(id) : route();
    if (a === "bell") { const notifications = ST.notifications || []; const sh = $("#pt-sheet"); sh.hidden = false; sh.innerHTML = `<div class="pt-sheet-in" role="dialog" aria-label="Notifications" aria-modal="true"><div class="pt-head"><h2>Notifications</h2><button class="ibtn" data-act="closebell" aria-label="Close">${ic("x")}</button></div>${notifications.length ? notifications.map((n) => `<a class="pt-note-row ${n.read ? "" : "new"}" href="#/p/${({ assignments: "tasks", workshops: "live", training: "learn", progress: "growth", learn: "learn", review: "review", assess: "assess", lab: "lab", classwork: "classwork" })[n.link] || "home"}" data-act="closebell"><i></i><span>${esc(n.body)}<small>${fmtDate(n.at)} · ${fmtTime(n.at)}</small></span></a>`).join("") : empty("bell", "No notifications", "")}</div>`; $("[data-act=closebell]", sh).focus(); if (notifications.some((n) => !n.read)) { await api("POST", "/notifications/read"); notifications.forEach((n) => (n.read = true)); const d = $(".ibtn .dot"); if (d) d.remove(); } return; }
    if (a === "closebell") {
      $("#pt-sheet").hidden = true;
      $("[data-act=bell]", root)?.focus({ preventScroll: true });
      return;
    }
    if (a === "reg") { el.disabled = true; const r = await api("POST", "/session/register", { id }); return redraw(r.ok ? "You're registered. We'll remind you before it starts." : r.data.message); }
    if (a === "unreg") { el.disabled = true; await api("POST", "/session/unregister", { id }); return redraw("Your place was cancelled."); }
    if (a === "join" || a === "regjoin") { el.disabled = true; if (a === "regjoin") await api("POST", "/session/register", { id }); const r = await api("POST", "/session/join", { id }); if (!r.ok) { el.disabled = false; return toast(r.data.message); } window.open(r.data.joinUrl, "_blank", "noopener"); return redraw("Attendance recorded. The room opened in a new tab."); }
    if (a === "rate") { const r = await api("POST", "/session/feedback", { id, rating: +el.dataset.n }); return redraw(r.ok ? "Thanks for the feedback." : r.data.message); }
    if (a === "submit") { const ta = $("#pt-body"); el.classList.add("busy"); el.disabled = true; const r = await api("POST", "/assignment/submit", { id, body: ta.value }); el.classList.remove("busy"); el.disabled = false; if (!r.ok) return toast(r.data.message); return redraw(r.data.already ? "This was already handed in." : "Handed in. You'll be told when it is checked."); }
    if (a === "cancel") { if (!confirm("Cancel this session? Registered people will be notified.")) return; await api("POST", "/admin/session/cancel", { id }); return loadAdmin("Session cancelled. Registered people were notified."); }
    if (!LP) return; const s = LP.steps[LP.i], w = LP.work[LP.i];
    if (a === "play") { w.play = true; api("POST", "/lesson/save", { lesson: LP.id, position: LP.i }); return drawStep(); }
    if (a === "pick") return sendAnswer(+el.dataset.k, +el.dataset.k);
    if (a === "did") { w.seen = el.checked; if (el.checked) api("POST", "/lesson/save", { lesson: LP.id, step: LP.i, seen: true, position: LP.i }); return; }
    if (a === "chip") { LP.sel = LP.sel === +el.dataset.id ? null : +el.dataset.id; if (el.classList.contains("in")) { delete w[+el.dataset.id]; LP.sel = null; delete LP.fb[LP.i]; } return drawStep(); }
    if (a === "bucket") { if (LP.sel == null) return toast("Tap a card first, then tap a box."); w[LP.sel] = +el.dataset.k; LP.sel = null; delete LP.fb[LP.i]; return drawStep(); }
    if (a === "up" || a === "down") { const k = +el.dataset.k, t = a === "up" ? k - 1 : k + 1; [w[k], w[t]] = [w[t], w[k]]; delete LP.fb[LP.i]; return drawStep(); }
    if (a === "ml") { LP.sel = +el.dataset.id; return drawStep(); }
    if (a === "mr") { if (LP.sel == null) return toast("Tap an item on the left first."); Object.keys(w).forEach((k) => { if (w[k] === +el.dataset.id) delete w[k]; }); w[LP.sel] = +el.dataset.id; LP.sel = null; delete LP.fb[LP.i]; return drawStep(); }
    if (a === "check") return sendAnswer(answerOf(s, w));
    if (a === "show") { const sol = LP.fb[LP.i].solution; if (s.t === "order") LP.work[LP.i] = [...sol]; else s.items ? s.items.forEach((x) => (w[x.id] = sol[x.id])) : s.left.forEach((x) => (w[x.id] = sol[x.id])); return sendAnswer(answerOf(s, LP.work[LP.i])); }
    if (["prev", "next", "finish"].includes(a)) {
      const player = LP;
      el.disabled = true;
      if (w.save && !await w.save()) { el.disabled = false; return; }
      if (LP !== player || !el.isConnected) return;
      if (a === "finish") {
        await finish();
        if (el.isConnected) el.disabled = false;
        return;
      }
      LP.i += a === "next" ? 1 : -1;
      LP.sel = null;
      api("POST", "/lesson/save", { lesson: LP.id, position: LP.i });
      drawStep();
    }
  }
  async function loadAdmin(msg) { const r = await api("GET", "/admin/overview"); if (r.ok) AD = r.data; route(); if (msg) toast(msg); }

  /* ---------- routing ---------- */
  function afterRender(sc) { sxFill(sc); ppFill(sc);
    setTimeout(() => $$(".x-bar i", root).forEach((b) => b.classList.add("go")), 40);
    const ta = $("#pt-body", sc); if (ta) { let tm; const len = () => ($("#pt-len").textContent = `${ta.value.trim().length} characters`); len(); ta.addEventListener("input", () => { len(); $("#pt-saved").textContent = "Saving…"; clearTimeout(tm); tm = setTimeout(async () => { const r = await api("POST", "/assignment/draft", { id: ta.dataset.task, body: ta.value }); const a = ST.assignments.find((x) => x.id === ta.dataset.task); if (r.ok && a) { a.body = ta.value; a.savedAt = r.data.savedAt; if (a.status === "upcoming") a.status = "draft"; } if ($("#pt-saved")) $("#pt-saved").textContent = r.ok ? `Saved ${fmtTime(r.data.savedAt)}` : r.status === 409 ? "Already handed in" : "Not saved yet. We'll retry as you type."; }, 1200); }); }
  }
  async function route() {
    if (EMBED) return EMBED.rerender();
    if (!ST) return;
    if (onLeave && !/^#\/p(\/|$)/.test(location.hash)) { removeEventListener("hashchange", route); clearInterval(tick); LP = null; const f = onLeave; onLeave = null; return f(); }
    const p = location.hash.replace(/^#\/p\/?/, "").split("/").filter(Boolean), view = p[0] || "home", sc = $("#screen"); if (!/^#\/p(\/|$)/.test(location.hash)) { history.replaceState(null, "", "#/p/home"); }
    LP = view === "lesson" ? LP : null; $("#pt-sheet").hidden = true; const m = $(".me-menu"); if (m) m.hidden = true;
    setNav(view === "passport" ? ({ parent: "kids", teacher: "classwork", admin: "people" })[ST.me.role] || "growth" : view === "course" || view === "lesson" || view === "resources" || view === "books" || view === "task" || (view === "tasks" && ST.me.role !== "admin") ? "learn" : view);
    if (view === "lesson") return openLesson(p[1]);
    if (ST.me.role === "parent" && (!FAM || view === "home")) { const r = await api("GET", "/family"); if (r.ok) FAM = r.data.children; else if (!FAM) { sc.innerHTML = empty("users", "We couldn't load your family", esc(r.data.message || ""), `<button class=\"btn btn-acc\" data-act=\"retry\">Try again</button>`); return; } }
    if (ST.me.role === "admin" && !AD) { sc.innerHTML = `<div class="pt-load" aria-busy="true"><i></i><i></i><i></i></div>`; const r = await api("GET", "/admin/overview"); if (!r.ok) { sc.innerHTML = empty("shield", "We couldn't load the overview", esc(r.data.message || ""), `<button class="btn btn-acc" data-act="retry">Try again</button>`); return; } AD = r.data; }
    const ok = ST.me.role === "parent" ? ["home", "kids", "addchild", "me", "passport"] : ST.me.role === "admin" ? ["home", "review", "sessions", "people", "school", "me", "passport"] : ["home", "learn", "course", "tasks", "task", "live", "growth", "me", ...(ST.me.role === "teacher" ? ["passport"] : []), ...(SX_VIEWS[ST.me.role] || []), ...(ST.me.role === "teacher" ? ["resources"] : [])];
    hello();
    sc.innerHTML = `<div class="pt-page x-page" data-view="${view}">${ok.includes(view) ? V[view](p[1]) : empty("lock", "That page isn't part of your account", "", `<a class="btn btn-acc" href="#/p/home">Home</a>`)}</div>`;
    setTimeout(() => $$(".x-bar i", root).forEach((b) => b.classList.add("go")), 40); sxFill(sc); ppFill(sc);
    document.title = `${(NAVS[ST.me.role].find((n) => n[0] === view) || [0, view === "me" ? "Profile" : "Skilido"])[1]} · Skilido`; scrollTo({ top: 0, behavior: "instant" }); const h = $("h1", sc); if (h) h.focus({ preventScroll: true });
    const ta = $("#pt-body"); if (ta) { let tm; const len = () => ($("#pt-len").textContent = `${ta.value.trim().length} characters`); len(); ta.addEventListener("input", () => { len(); $("#pt-saved").textContent = "Saving…"; clearTimeout(tm); tm = setTimeout(async () => { const r = await api("POST", "/assignment/draft", { id: ta.dataset.task, body: ta.value }); const a = ST.assignments.find((x) => x.id === ta.dataset.task); if (r.ok && a) { a.body = ta.value; a.savedAt = r.data.savedAt; if (a.status === "upcoming") a.status = "draft"; } if ($("#pt-saved")) $("#pt-saved").textContent = r.ok ? `Saved ${fmtTime(r.data.savedAt)}` : r.status === 409 ? "Already handed in" : "Not saved yet. We'll retry as you type."; }, 1200); }); }
  }
  const mine = (t) => !EMBED || !!(t && t.closest && t.closest(".pt-embed, .lp, .pt-sheet, .lesson-error, [data-act=bell]"));
  function bind() {
    if (!EMBED) addEventListener("hashchange", route); clearInterval(tick);
    tick = setInterval(() => $$("[data-session-countdown]").forEach((el) => (el.textContent = `Starts ${until(el.dataset.sessionCountdown)}`)), 30000);
    if (bound) return; bound = true;
    document.addEventListener("click", (e) => { if (!mine(e.target)) return; const el = e.target.closest("[data-act]"); if (el && (root.contains(el) || el.closest("#pt-sheet")) && el.tagName !== "INPUT") { if (el.tagName !== "A") e.preventDefault(); act(el.dataset.act, el); } else if (!e.target.closest(".me")) { const m = $(".me-menu"); if (m) m.hidden = true; } });
    root.addEventListener("change", (e) => { if (!mine(e.target)) return; const el = e.target.closest("input[data-act]"); if (el) act(el.dataset.act, el); });
    document.addEventListener("keydown", (e) => { if (!mine(e.target)) return; if ((e.key === "Enter" || e.key === " ") && e.target.matches(".lp-bucket")) { e.preventDefault(); act("bucket", e.target); } if (e.key === "Escape" && $("#pt-sheet")?.hidden === false) act("closebell", e.target); });
    root.addEventListener("submit", async (e) => { if (!mine(e.target)) return; e.preventDefault(); const f = e.target, d = Object.fromEntries(new FormData(f));
      if (!ST) return;
      if (f.id === "pt-addslip" || f.id === "pt-adddirect") { const consent = { version: "skilido-family-2026-11", items: [0, 1, 2, 3, 4].map((i) => !!d["c" + i]) }; const body = f.id === "pt-addslip" ? { consent, link: { classCode: d.classCode, studentId: d.studentId } } : { consent, child: { name: d.name, grade: +d.grade, pin: d.pin } }; const r = await api("POST", "/family/child/add", body); if (!r.ok) return toast(r.data.message || "Please try again."); FAM = r.data.children; if (EMBED) { EMBED.familyChanged(FAM); location.hash = "#/learn/overview"; } else location.hash = "#/p/home"; return toast("Your child is connected."); }
      if (f.classList.contains("pt-rev")) { const r = await api("POST", "/admin/evaluate", { user: f.dataset.user, assignment: f.dataset.asg, score: +d.score, feedback: d.feedback }); return r.ok ? loadAdmin("Saved. The learner was notified.") : toast(r.data.message); }
      if (f.id === "pt-new") { const r = await api("POST", "/admin/session", { ...d, minutes: +d.minutes, mandatory: !!d.mandatory, startsAt: new Date(d.startsAt).toISOString() }); return r.ok ? loadAdmin("Session scheduled.") : toast(r.data.message); } });
  }

  window.SkilidoPortal = {
    hasSession: () => !!store.get(),
    accounts: async () => { const r = await api("GET", "/demo/accounts"); return r.ok ? r.data.accounts : null; },
    async register(body) { const r = await api("POST", "/register", body); if (r.ok) { store.set(r.data.token, false); ST = r.data; } return r; },
    async login(email, password, keep) { const r = await api("POST", "/login", { email, password, keep }); if (r.ok) { store.set(r.data.token, keep); ST = r.data; } return r; },
    async whoami() { if (!store.get()) return null; const r = await api("GET", "/state"); if (!r.ok) return null; ST = r.data; let family = null; if (ST.me.role === "parent") { const f = await api("GET", "/family"); family = f.ok ? f.data.children : []; FAM = family; } return { me: ST.me, family, smode: smode(), certificates: ST.certificates.length }; },
    /* the site's Learn / Ayati Academy pages render these views in their own layout */
    embed(o) { EMBED = o; root = o.root; onExit = o.exit; if (!$("#pt-sheet")) { const d = document.createElement("div"); d.className = "pt-sheet"; d.id = "pt-sheet"; d.hidden = true; document.body.appendChild(d); } bind(); },
    ready: () => !!ST,
    /* read-only progress for the home page's next-step buttons */
    snapshot: () => ST,
    async get(path) { const r = await api("GET", path); return r.ok ? r.data : null; },
    dashboard: () => ({ resume: ST && kid() ? allLessons().find((lesson) => lesson.state === "started") : null }),
    notificationButton: () => `<button class="ibtn" type="button" data-act="bell" aria-label="Notifications">${ic("bell")}${ST?.notifications?.some((note) => !note.read) ? '<i class="dot"></i>' : ""}</button>`,
    role: () => (ST ? ST.me.role : null),
    family: () => FAM,
    /* the phone app hands the device to a child the same way the portal does (child's own PIN, then Student mode) */
    async studentMode(id) { if (!FAM) { const f = await api("GET", "/family"); FAM = f.ok ? f.data.children : []; } return act("smode", { dataset: { id } }); },
    html(view, arg) { if (!ST || !V[view]) return empty("book", "We couldn't load this", "Please refresh the page.", ""); LP = null; return `<div class="pt-embed pt-page" data-view="${view}">${V[view](arg).replace(/<h1 class="pt-title"[^>]*>[\s\S]*?<\/h1>/, "")}</div>`; },
    after(el) { afterRender(el); },
    lesson(id) { return openLesson(id); },
    async refresh() { return refresh(); },
    async logout() { await api("POST", "/logout"); store.set(""); ST = null; FAM = null; },
    async mount(el, done, leave) { root = el; onExit = done; onLeave = leave || null; if (!ST && !(await refresh())) { store.set(""); return false; } shell(); bind(); if (!/^#\/p(\/|$)/.test(location.hash)) history.replaceState(null, "", "#/p/home"); await route(); return true; },
  };
})();
