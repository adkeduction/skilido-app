/* Skilido One · learning portal (students, teachers, administrators).
 * Loaded only after a learning account signs in. Every number on screen comes from the learning service:
 * nothing here is hardcoded progress. Routes live under #/p/... so the rest of the site is untouched. */
(() => {
  "use strict";
  const BASE = "https://qpcdaelthbydyldpetrx.supabase.co/functions/v1/learn", TK = "skilido.lt";
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const ic = (id, cls = "ic") => `<svg class="${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
  const store = { get() { try { return localStorage.getItem(TK) || sessionStorage.getItem(TK) || ""; } catch { return ""; } }, set(v, keep) { try { localStorage.setItem(TK, ""); sessionStorage.setItem(TK, ""); if (v) (keep ? localStorage : sessionStorage).setItem(TK, v); } catch {} } };
  let ST = null, root = null, onExit = null, tick = null, toastT = null, bound = false;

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
  const spr = (n) => `<span class="art art-sprite" style="background-position:${(n % 4) * 100 / 3}% ${Math.floor(n / 4) * 100 / 3}%" aria-hidden="true"></span>`;
  const courseArt = (c) => spr(c.id.startsWith("3l") ? 13 : c.id.startsWith("leap") ? [2, 5, 1][(+c.id.slice(-1) - 1) % 3] : [4, 14, 12, 6, 0][(+c.id.slice(-1) - 1) % 5]);
  const allLessons = () => ST.courses.flatMap((c) => c.lessons.map((l) => ({ ...l, course: c })));
  const findLesson = (id) => allLessons().find((l) => l.id === id);
  const STATUS = { upcoming: ["To do", "clock"], draft: ["Draft saved", "file"], overdue: ["Overdue", "clock"], submitted: ["Handed in", "check"], evaluated: ["Checked", "award"] };
  const NAVS = { student: [["home", "Home", "home"], ["learn", "Learn", "book"], ["tasks", "Tasks", "checkbox"], ["live", "Live", "video"], ["growth", "Passport", "idcard"]], teacher: [["home", "Home", "home"], ["learn", "Training", "cap"], ["tasks", "Assignments", "checkbox"], ["live", "Workshops", "video"], ["resources", "Resources", "folder"], ["growth", "Growth", "trend"]], admin: [["home", "Overview", "chart"], ["review", "Review", "checkbox"], ["sessions", "Sessions", "cal"], ["people", "People", "users"]] };

  /* ---------- shell ---------- */
  function shell() {
    const nav = NAVS[ST.me.role], unread = ST.notifications.filter((n) => !n.read).length, link = (cls) => nav.map(([k, l, i]) => `<a class="${cls}" data-nav="${k}" href="#/p/${k}">${ic(i)}<span>${l}</span></a>`).join("");
    root.innerHTML = `<div class="shell pt" data-role="${ST.me.role}">
      <header class="gbar"><div class="gbar-in">
        <a class="g-logo" href="#/p/home" aria-label="Skilido home"><img src="assets/brand/skilido-dark.webp" alt="Skilido" width="104" height="31"></a>
        <nav class="gnav pt-nav" aria-label="Main">${link("gl")}</nav>
        <div class="g-end">
          <button class="ibtn" data-act="bell" aria-label="Notifications${unread ? `, ${unread} new` : ""}">${ic("bell")}${unread ? `<i class="dot"></i>` : ""}</button>
          <div class="me"><button class="me-btn" data-act="menu" aria-haspopup="menu" aria-expanded="false"><span class="av">${esc(ST.me.name.replace(/^(Ms\.|Mr\.|Dr\.)\s*/, "")[0])}</span><span class="me-n"><b>${esc(ST.me.name)}</b><small>${esc(ST.me.role === "student" ? `Grade ${ST.me.grade}` : ST.me.role === "teacher" ? "Teacher" : "Administrator")} · demo</small></span>${ic("down", "ic me-c")}</button>
            <div class="me-menu" role="menu" hidden><div class="me-h"><span class="av av-l">${esc(ST.me.name.replace(/^(Ms\.|Mr\.|Dr\.)\s*/, "")[0])}</span><span><b>${esc(ST.me.name)}</b><small>${esc(ST.me.email)}</small></span></div>
              <p class="me-eco">${ic("shield")}Demo account · ${esc(ST.me.stage)}</p><button role="menuitem" data-act="switch">${ic("users")}Switch demo account</button><button role="menuitem" id="signout" data-act="signout">${ic("logout")}Sign out</button></div></div>
        </div></div></header>
      <main id="screen" class="screen pt-screen" tabindex="-1"></main>
      <nav class="tabbar pt-nav" aria-label="Main">${link("tbl")}</nav>
      <div class="pt-sheet" id="pt-sheet" hidden></div></div>`;
  }
  function setNav(k) { $$(".pt-nav a").forEach((a) => (a.dataset.nav === k ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"))); }

  /* ---------- shared cards ---------- */
  const sugCard = (s) => { const l = s.kind === "lesson" ? findLesson(s.id) : null, x = s.kind === "session" ? ST.sessions.find((y) => y.id === s.id) : null, c = l ? l.course.colour : s.kind === "session" ? "#DB2777" : "#16A34A";
    return `<a class="pt-sug" href="${s.kind === "lesson" ? `#/p/lesson/${s.id}` : s.kind === "session" ? "#/p/live" : "#/p/learn"}" style="--c:${c}"><span class="gi gi-sm">${ic(s.kind === "session" ? "video" : s.kind === "course" ? "rocket" : l && l.state === "started" ? "play" : "book")}</span><span class="pt-sug-t"><small>${s.kind === "session" ? `Workshop · ${fmtDate(x.startsAt)}` : s.mandatory ? "Mandatory" : l ? `${esc(l.course.title)} · ${l.minutes} min` : "Next level"}</small><b>${esc(s.title)}</b><em>${ic("sparkle")}${esc(s.why)}</em></span>${ic("arrow", "ic pt-go")}</a>`; };
  const lessonRow = (l, c) => `<a class="pt-lesson ${l.state}" href="#/p/lesson/${l.id}" style="--c:${c.colour}"><span class="pt-st">${l.state === "done" ? ic("check") : l.state === "started" ? ic("play") : `<i>${l.sort + 1}</i>`}</span><span class="pt-lt"><b>${esc(l.title)}</b><small>${l.state === "done" ? `Completed${l.accuracy != null ? ` · ${Math.round(l.accuracy * 100)}% first-try` : ""}` : l.state === "started" ? `In progress · step ${l.position + 1}` : `${l.minutes} min`}</small></span>${ic("chev", "ic pt-go")}</a>`;
  const courseCard = (c) => `<a class="pt-course" href="#/p/course/${c.id}" style="--c:${c.colour}"><span class="pt-course-top"><span class="pt-art">${courseArt(c)}</span>${c.kind === "mandatory" && c.pct < 100 ? `<span class="pt-tag must">Mandatory</span>` : c.pct === 100 ? `<span class="pt-tag ok">${ic("check")}Completed</span>` : ""}</span><b>${esc(c.title)}</b><small>${esc(c.subtitle)}</small>${bar(c.pct, c.colour)}<em>${c.done} of ${c.total} ${kid() ? "lessons" : "sessions"}</em></a>`;
  const sessCard = (x) => { const st = x.phase;
    return `<article class="pt-sess is-${st}" data-sess="${x.id}"><div class="pt-when"><b>${new Date(x.startsAt).getDate()}</b><small>${new Date(x.startsAt).toLocaleDateString("en-IN", { month: "short" })}</small></div>
      <div class="pt-sess-b"><div class="pt-tags">${st === "live" ? `<span class="pt-tag live"><i></i>Live now</span>` : st === "cancelled" ? `<span class="pt-tag">Cancelled</span>` : st === "past" ? `<span class="pt-tag">${x.attended ? "Attended" : "Ended"}</span>` : `<span class="pt-tag soon" data-count="${x.startsAt}">Starts ${until(x.startsAt)}</span>`}${x.mandatory ? `<span class="pt-tag must">Mandatory</span>` : ""}${x.registered && st !== "past" && st !== "cancelled" ? `<span class="pt-tag ok">${ic("check")}Registered</span>` : ""}</div>
        <b>${esc(x.title)}</b><small>${fmtDate(x.startsAt)} · ${fmtTime(x.startsAt)} · ${x.minutes} min · ${esc(x.host)}</small><p>${esc(x.about)}</p>
        ${x.objectives.length ? `<ul class="pt-obj">${x.objectives.map((o) => `<li>${ic("target")}${esc(o)}</li>`).join("")}</ul>` : ""}
        <div class="pt-actions">${st === "live" ? (x.registered ? `<button class="btn btn-acc btn-sm" data-act="join" data-id="${x.id}" style="--c:#DB2777">${ic("video")}Join now</button>` : `<button class="btn btn-acc btn-sm" data-act="regjoin" data-id="${x.id}" style="--c:#DB2777">${ic("video")}Register and join</button>`) : st === "upcoming" ? (x.registered ? `<button class="btn btn-ghost btn-sm" data-act="unreg" data-id="${x.id}">Cancel my place</button><span class="pt-hint">${ic("bell")}We'll remind you. The room opens 10 minutes before.</span>` : `<button class="btn btn-acc btn-sm" data-act="reg" data-id="${x.id}" style="--c:#2563EB">${ic("plus")}Register</button>`) : ""}
          ${x.recording ? `<a class="btn btn-ghost btn-sm" href="${esc(x.recording)}" target="_blank" rel="noopener">${ic("play")}Watch recording</a>` : ""}${(x.materials || []).map((m) => `<a class="btn btn-ghost btn-sm" href="${esc(m.u)}" target="_blank" rel="noopener">${ic("download")}${esc(m.t)}</a>`).join("")}</div>
        ${x.attended && st !== "upcoming" ? `<div class="pt-rate" role="group" aria-label="Rate this session">${x.rating ? `<span>You rated it</span>` : `<span>How was it?</span>`}${[1, 2, 3, 4, 5].map((n) => `<button data-act="rate" data-id="${x.id}" data-n="${n}" aria-label="${n} star${n > 1 ? "s" : ""}" aria-pressed="${x.rating === n}" class="${x.rating && n <= x.rating ? "on" : ""}">${ic("star")}</button>`).join("")}</div>` : ""}</div></article>`; };
  const taskCard = (a) => { const [label, icn] = STATUS[a.status], late = a.status === "overdue";
    return `<a class="pt-task ${a.status}" href="#/p/task/${a.id}"><span class="gi gi-sm" style="--c:${a.status === "evaluated" ? "#16A34A" : late ? "#DC2626" : a.status === "submitted" ? "#2563EB" : "#F59E0B"}">${ic(icn)}</span><span class="pt-lt"><b>${esc(a.title)}</b><small>${a.status === "evaluated" ? `Score ${a.score} of ${a.maxScore}` : a.status === "submitted" ? `Handed in ${fmtDate(a.submittedAt)} · waiting to be checked` : `Due ${fmtDate(a.dueAt)} · ${until(a.dueAt)}`}</small></span><span class="pt-tag ${a.status === "evaluated" ? "ok" : late ? "must" : a.status === "draft" ? "soon" : ""}">${label}</span></a>`; };

  /* ---------- views ---------- */
  const V = {
    home() {
      if (ST.me.role === "admin") return V.adminHome();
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
    learn() {
      const grp = (title, sub, list) => (list.length ? `<section class="pt-sec">${head(title, sub)}<div class="pt-grid">${list.map(courseCard).join("")}</div></section>` : "");
      const banner = (t, sub, n) => `<section class="pt-banner"><div><h1 tabindex="-1">${t}</h1><p>${sub}</p></div><span class="pt-art xl">${spr(n)}</span></section>`;
      if (kid()) return `${banner("Learn", "Stories, ventures and skills, one small step at a time.", 0)}${grp("Your level", `Made for Grade ${ST.me.grade}.`, ST.courses.filter((c) => c.mine))}${grp("Other levels", "Look back or look ahead.", ST.courses.filter((c) => !c.mine))}`;
      return `${banner("Ayati Academy", "Practical training for your classroom, with certificates.", 4)}${grp("Mandatory", "Required this term.", ST.courses.filter((c) => c.kind === "mandatory" && c.pct < 100))}${grp("Recommended", "Chosen for your goals and classroom.", ST.courses.filter((c) => c.kind !== "mandatory" && c.pct < 100))}${grp("Completed", "Certificates are in Growth.", ST.courses.filter((c) => c.pct === 100))}`;
    },
    course(id) {
      const c = ST.courses.find((x) => x.id === id); if (!c) return empty("book", "Course not found", "It may not be part of your account.", `<a class="btn btn-acc" href="#/p/learn">Back</a>`);
      const units = [...new Set(c.lessons.map((l) => l.unit))];
      return `<a class="pt-back" href="#/p/learn">${ic("back")}${kid() ? "Learn" : "Training"}</a><section class="pt-chead" style="--c:${c.colour}"><span class="pt-art lg">${courseArt(c)}</span><div><h1 tabindex="-1">${esc(c.title)}</h1><p>${esc(c.subtitle)}</p>${bar(c.pct, "#fff")}<small>${c.done} of ${c.total} completed</small></div></section>
        ${units.map((u) => `<section class="pt-sec">${head(esc(u.replace(/\s*\(.*\)$/, "")))}<div class="pt-list">${c.lessons.filter((l) => l.unit === u).map((l) => lessonRow(l, c)).join("")}</div></section>`).join("")}`;
    },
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
    growth() {
      const ls = allLessons(), done = ls.filter((l) => l.state === "done").sort((a, b) => new Date(b.completedAt) - new Date(a.completedAt)), scored = done.filter((l) => l.accuracy != null), acc = scored.length ? Math.round(scored.reduce((a, l) => a + l.accuracy, 0) / scored.length * 100) : null, checked = ST.assignments.filter((a) => a.status === "evaluated"), top = ST.skills.filter((s) => s.lessonsTotal);
      return `<section class="pt-pass"><span class="pt-pass-glow" aria-hidden="true"></span><div class="pt-pass-id"><span class="pt-pass-av">${esc(ST.me.name.replace(/^(Ms\.|Mr\.|Dr\.)\s*/, "")[0])}</span><div><small>${kid() ? "Skill Passport" : "Professional growth"}</small><h1 tabindex="-1">${esc(ST.me.name)}</h1><p>${kid() ? `Grade ${ST.me.grade}` : "Ayati Academy"} · built only from lessons, scores and sessions saved in Skilido</p></div></div>
          <div class="pt-pass-stats"><div><b>${done.length}</b><small>${kid() ? "Lessons" : "Sessions"} completed</small></div><div><b>${acc == null ? "–" : acc + "%"}</b><small>First-try accuracy</small></div><div><b>${ST.sessions.filter((x) => x.attended).length}</b><small>Workshops attended</small></div><div><b>${checked.length}</b><small>${kid() ? "Tasks" : "Assignments"} checked</small></div></div></section>
        <section class="pt-sec">${head(kid() ? "My skills" : "Teaching competencies", "A level rises when you complete lessons that practise it and answer well on the first try.")}
          ${done.length ? `<div class="pt-skills">${top.map((s) => `<div class="pt-skill"><div class="pt-skill-h"><b>${esc(s.name)}</b><span>Level ${s.level} · ${s.label}</span></div>${meter(s.level)}<div class="pt-skill-f"><span>${s.lessonsDone} of ${s.lessonsTotal} lessons</span><span>${s.accuracy == null ? "No scored activities yet" : s.accuracy + "% first-try"}</span></div></div>`).join("")}</div>` : empty("idcard", "Your passport starts with your first lesson", "Skill levels appear here after you complete lessons. Nothing is filled in for you.", `<a class="btn btn-acc" href="#/p/learn" style="--c:#2563EB">Start a lesson</a>`)}</section>
        ${done.length ? `<section class="pt-sec">${head("Skill levels at a glance", "All skills on the same five-level scale.")}<figure class="pt-chart" role="img" aria-label="${top.map((s) => `${s.name} level ${s.level}`).join(", ")}">${top.map((s) => `<div class="pt-crow"><span>${esc(s.name)}</span><div class="pt-ctrack"><i style="--w:${Math.max(4, s.value * 100)}%"></i>${[30, 50, 70, 90].map((t) => `<u style="left:${t}%"></u>`).join("")}</div><b>L${s.level}</b></div>`).join("")}<figcaption>Marks show where Levels 2, 3, 4 and 5 begin.</figcaption></figure></section>` : ""}
        <div class="pt-duo"><section class="pt-sec">${head("Certificates", "")}<div class="pt-list">${ST.certificates.length ? ST.certificates.map((c) => `<div class="pt-cert"><span class="pt-medal">${ic("award")}</span><span class="pt-lt"><b>${esc(c.title)}</b><small>No. ${esc(c.number)} · ${fmtDate(c.issuedAt)}</small></span></div>`).join("") : empty("award", "No certificates yet", `Finish every ${kid() ? "lesson in a level" : "session in a module"} to earn one.`)}</div></section>
          <section class="pt-sec">${head("Learning history", "Most recent first.")}<ol class="pt-tl">${done.length ? done.slice(0, 8).map((l) => `<li><i style="background:${l.course.colour}"></i><b>${esc(l.title)}</b><small>${fmtDate(l.completedAt)} · ${esc(l.course.title)}${l.accuracy != null ? ` · ${Math.round(l.accuracy * 100)}%` : ""}</small></li>`).join("") : `<li class="none">Nothing completed yet.</li>`}</ol></section></div>`;
    },
    /* ----- administrator ----- */
    adminHome() { const t = AD.totals; return `<h1 class="pt-title" tabindex="-1">Overview</h1><div class="pt-kpis">${[["Students", t.students], ["Teachers", t.teachers], ["Lessons completed", t.lessonsCompleted], ["Waiting for review", t.waiting]].map(([l, v]) => `<div><b>${v}</b><small>${l}</small></div>`).join("")}</div>
      <div class="pt-duo"><section class="pt-sec">${head("Waiting for review", "", `<a class="tlink" href="#/p/review">Open ${ic("chev")}</a>`)}<div class="pt-list">${AD.submissions.filter((s) => s.status === "submitted").slice(0, 4).map((s) => `<a class="pt-task" href="#/p/review"><span class="gi gi-sm" style="--c:#2563EB">${ic("file")}</span><span class="pt-lt"><b>${esc(s.title)}</b><small>${esc(s.who)} · ${fmtDate(s.submittedAt)}</small></span>${ic("chev", "ic pt-go")}</a>`).join("") || empty("check", "Nothing waiting", "New hand-ins appear here.")}</div></section>
      <section class="pt-sec">${head("Next sessions", "", `<a class="tlink" href="#/p/sessions">Manage ${ic("chev")}</a>`)}<div class="pt-list">${AD.sessions.filter((x) => x.status === "scheduled" && new Date(x.startsAt) > Date.now()).slice(0, 4).map((x) => `<div class="pt-task"><span class="gi gi-sm" style="--c:#DB2777">${ic("video")}</span><span class="pt-lt"><b>${esc(x.title)}</b><small>${fmtDate(x.startsAt)} · ${x.audience}s · ${x.registered} registered</small></span></div>`).join("") || empty("cal", "None scheduled", "Create one under Sessions.")}</div></section></div>`; },
    review() { const w = AD.submissions.filter((s) => s.status === "submitted"), d = AD.submissions.filter((s) => s.status === "evaluated"); return `<h1 class="pt-title" tabindex="-1">Review</h1><section class="pt-sec">${head(`Waiting <span class="pt-n">${w.length}</span>`)}${w.map((s) => `<form class="pt-doc pt-rev" data-user="${s.userId}" data-asg="${s.assignmentId}"><div class="pt-tags"><span class="pt-tag">${esc(s.who)} · ${s.role}</span><span class="pt-tag">${fmtDate(s.submittedAt)}</span></div><b>${esc(s.title)}</b><div class="pt-answer">${esc(s.body)}</div><div class="pt-rev-f"><label>Score (0 to ${s.maxScore})<input type="number" min="0" max="${s.maxScore}" name="score" required inputmode="numeric"></label><label class="grow">Feedback<input name="feedback" required minlength="5" placeholder="One helpful line"></label><button class="btn btn-acc btn-sm" style="--c:#16A34A">Save</button></div></form>`).join("") || empty("check", "Nothing waiting", "")}</section>
      <section class="pt-sec">${head(`Checked <span class="pt-n">${d.length}</span>`)}<div class="pt-list">${d.map((s) => `<div class="pt-task"><span class="gi gi-sm" style="--c:#16A34A">${ic("award")}</span><span class="pt-lt"><b>${esc(s.title)}</b><small>${esc(s.who)} · ${s.score} of ${s.maxScore} · ${esc(s.feedback)}</small></span></div>`).join("")}</div></section>`; },
    sessions() { return `<h1 class="pt-title" tabindex="-1">Sessions</h1><form class="pt-doc" id="pt-new"><b>Schedule a session</b><div class="pt-form"><label class="grow">Title<input name="title" required minlength="4" maxlength="120"></label><label>For<select name="audience"><option value="teacher">Teachers</option><option value="student">Students</option><option value="all">Everyone</option></select></label><label>Date and time<input type="datetime-local" name="startsAt" required></label><label>Minutes<input type="number" name="minutes" value="45" min="10" max="240" required></label><label class="grow">Host<input name="host" maxlength="80"></label><label class="grow">About<input name="about" maxlength="600"></label><label class="chk"><input type="checkbox" name="mandatory"><span class="box">${ic("check")}</span>Mandatory</label></div><button class="btn btn-acc btn-sm" style="--c:#2563EB">${ic("plus")}Schedule</button></form>
      <section class="pt-sec">${head("All sessions", "Registered and attended counts come from saved records.")}<div class="pt-table"><table><thead><tr><th>Session</th><th>For</th><th>When</th><th>Registered</th><th>Attended</th><th></th></tr></thead><tbody>${AD.sessions.map((x) => `<tr class="${x.status}"><th>${esc(x.title)}${x.mandatory ? ` <span class="pt-tag must">Mandatory</span>` : ""}</th><td>${x.audience}</td><td>${fmtDate(x.startsAt)} ${fmtTime(x.startsAt)}</td><td>${x.registered}</td><td>${x.attended}</td><td>${x.status === "cancelled" ? "Cancelled" : new Date(x.startsAt) > Date.now() ? `<button class="btn btn-ghost btn-sm" data-act="cancel" data-id="${x.id}">Cancel</button>` : "Ended"}</td></tr>`).join("")}</tbody></table></div></section>`; },
    people() { return `<h1 class="pt-title" tabindex="-1">People</h1><div class="pt-table"><table><thead><tr><th>Name</th><th>Role</th><th>Stage</th><th>Started</th><th>Completed</th><th>First-try accuracy</th></tr></thead><tbody>${AD.people.map((p) => `<tr><th>${esc(p.name)}<small>${esc(p.email)}</small></th><td>${p.role}${p.grade ? ` · Grade ${p.grade}` : ""}</td><td>${esc(p.stage)}</td><td>${p.started}</td><td>${p.completed}</td><td>${p.accuracy == null ? "–" : p.accuracy + "%"}</td></tr>`).join("")}</tbody></table></div>`; },
  };
  let AD = null;

  /* ---------- lesson player ---------- */
  let LP = null;
  async function openLesson(id) {
    const sc = $("#screen"); sc.innerHTML = `<div class="pt-load" aria-busy="true"><i></i><i></i><i></i></div>`;
    const r = await api("GET", `/lesson?id=${encodeURIComponent(id)}`); if (!r.ok) { sc.innerHTML = empty("book", "We couldn't open that lesson", esc(r.data.message || ""), `<button class="btn btn-acc" data-act="retry">Try again</button>`); return; }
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
    if (s.t === "reflect") { let tm; $("#lp-ref").addEventListener("input", (e) => { w.text = e.target.value; $("#lp-saved").textContent = "Saving…"; clearTimeout(tm); tm = setTimeout(async () => { const r = await api("POST", "/lesson/save", { lesson: LP.id, step: LP.i, text: w.text, position: LP.i }); if ($("#lp-saved")) $("#lp-saved").textContent = r.ok ? "Saved" : "Not saved. We'll try again when you type."; }, 900); }); }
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
    if (a === "signout" || a === "switch") { await api("POST", "/logout"); return exit(); }
    if (a === "retry") return route();
    if (a === "bell") { const sh = $("#pt-sheet"); sh.hidden = false; sh.innerHTML = `<div class="pt-sheet-in" role="dialog" aria-label="Notifications"><div class="pt-head"><h2>Notifications</h2><button class="ibtn" data-act="closebell" aria-label="Close">${ic("x")}</button></div>${ST.notifications.length ? ST.notifications.map((n) => `<a class="pt-note-row ${n.read ? "" : "new"}" href="#/p/${({ assignments: "tasks", workshops: "live", training: "learn", progress: "growth", learn: "learn", review: "review" })[n.link] || "home"}" data-act="closebell"><i></i><span>${esc(n.body)}<small>${fmtDate(n.at)} · ${fmtTime(n.at)}</small></span></a>`).join("") : empty("bell", "No notifications", "")}</div>`; if (ST.notifications.some((n) => !n.read)) { await api("POST", "/notifications/read"); ST.notifications.forEach((n) => (n.read = true)); const d = $(".ibtn .dot"); if (d) d.remove(); } return; }
    if (a === "closebell") { $("#pt-sheet").hidden = true; return; }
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
    if (a === "prev" || a === "next") { LP.i += a === "next" ? 1 : -1; LP.sel = null; api("POST", "/lesson/save", { lesson: LP.id, position: LP.i }); return drawStep(); }
    if (a === "finish") { el.disabled = true; return finish(); }
  }
  async function loadAdmin(msg) { const r = await api("GET", "/admin/overview"); if (r.ok) AD = r.data; route(); if (msg) toast(msg); }

  /* ---------- routing ---------- */
  async function route() {
    if (!ST) return; const p = location.hash.replace(/^#\/p\/?/, "").split("/").filter(Boolean), view = p[0] || "home", sc = $("#screen"); if (!location.hash.startsWith("#/p")) { history.replaceState(null, "", "#/p/home"); }
    LP = view === "lesson" ? LP : null; $("#pt-sheet").hidden = true; const m = $(".me-menu"); if (m) m.hidden = true;
    setNav(view === "course" || view === "lesson" ? "learn" : view === "task" ? "tasks" : view);
    if (view === "lesson") return openLesson(p[1]);
    if (ST.me.role === "admin" && !AD) { sc.innerHTML = `<div class="pt-load" aria-busy="true"><i></i><i></i><i></i></div>`; const r = await api("GET", "/admin/overview"); if (!r.ok) { sc.innerHTML = empty("shield", "We couldn't load the overview", esc(r.data.message || ""), `<button class="btn btn-acc" data-act="retry">Try again</button>`); return; } AD = r.data; }
    const ok = ST.me.role === "admin" ? ["home", "review", "sessions", "people"] : ["home", "learn", "course", "tasks", "task", "live", "growth", ...(ST.me.role === "teacher" ? ["resources"] : [])];
    sc.innerHTML = `<div class="pt-page">${ok.includes(view) ? V[view](p[1]) : empty("lock", "That page isn't part of your account", "", `<a class="btn btn-acc" href="#/p/home">Home</a>`)}</div>`;
    document.title = `${(NAVS[ST.me.role].find((n) => n[0] === view) || [0, "Skilido"])[1]} · Skilido`; scrollTo({ top: 0, behavior: "instant" }); const h = $("h1", sc); if (h) h.focus({ preventScroll: true });
    const ta = $("#pt-body"); if (ta) { let tm; const len = () => ($("#pt-len").textContent = `${ta.value.trim().length} characters`); len(); ta.addEventListener("input", () => { len(); $("#pt-saved").textContent = "Saving…"; clearTimeout(tm); tm = setTimeout(async () => { const r = await api("POST", "/assignment/draft", { id: ta.dataset.task, body: ta.value }); const a = ST.assignments.find((x) => x.id === ta.dataset.task); if (r.ok && a) { a.body = ta.value; a.savedAt = r.data.savedAt; if (a.status === "upcoming") a.status = "draft"; } if ($("#pt-saved")) $("#pt-saved").textContent = r.ok ? `Saved ${fmtTime(r.data.savedAt)}` : r.status === 409 ? "Already handed in" : "Not saved yet. We'll retry as you type."; }, 1200); }); }
  }
  function bind() {
    addEventListener("hashchange", route); clearInterval(tick);
    tick = setInterval(() => $$("[data-count]").forEach((el) => (el.textContent = `Starts ${until(el.dataset.count)}`)), 30000);
    if (bound) return; bound = true;
    root.addEventListener("click", (e) => { const el = e.target.closest("[data-act]"); if (el && root.contains(el) && el.tagName !== "INPUT") { if (el.tagName !== "A") e.preventDefault(); act(el.dataset.act, el); } else if (!e.target.closest(".me")) { const m = $(".me-menu"); if (m) m.hidden = true; } });
    root.addEventListener("change", (e) => { const el = e.target.closest("input[data-act]"); if (el) act(el.dataset.act, el); });
    root.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.matches(".lp-bucket")) { e.preventDefault(); act("bucket", e.target); } if (e.key === "Escape") { const sh = $("#pt-sheet"); if (sh) sh.hidden = true; } });
    root.addEventListener("submit", async (e) => { e.preventDefault(); const f = e.target, d = Object.fromEntries(new FormData(f));
      if (!ST) return;
      if (f.classList.contains("pt-rev")) { const r = await api("POST", "/admin/evaluate", { user: f.dataset.user, assignment: f.dataset.asg, score: +d.score, feedback: d.feedback }); return r.ok ? loadAdmin("Saved. The learner was notified.") : toast(r.data.message); }
      if (f.id === "pt-new") { const r = await api("POST", "/admin/session", { ...d, minutes: +d.minutes, mandatory: !!d.mandatory, startsAt: new Date(d.startsAt).toISOString() }); return r.ok ? loadAdmin("Session scheduled.") : toast(r.data.message); } });
  }

  window.SkilidoPortal = {
    hasSession: () => !!store.get(),
    accounts: async () => { const r = await api("GET", "/demo/accounts"); return r.ok ? r.data.accounts : null; },
    async login(email, password, keep) { const r = await api("POST", "/login", { email, password, keep }); if (r.ok) { store.set(r.data.token, keep); ST = r.data; } return r; },
    async mount(el, done) { root = el; onExit = done; if (!ST && !(await refresh())) { store.set(""); return false; } shell(); bind(); if (!location.hash.startsWith("#/p")) history.replaceState(null, "", "#/p/home"); await route(); return true; },
  };
})();
