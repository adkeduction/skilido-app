/* Skilido One · phone portals for teachers and administrators, in the Skilido One Demo artifact's portal design
 * (top card, sliding bottom tabs, blocks, rows, sheets). Every number comes from the learning service
 * (supabase/functions/learn): nothing on these screens is sample data.
 *   window.SkilidoMobilePortal.mount(hostEl, { signOut(), openLesson(id) }) -> Promise<boolean>
 *   window.SkilidoMobilePortal.unmount()
 * The host element becomes full screen; the portal renders in its own shadow root. */
(() => {
  "use strict";
  const BASE = (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && (() => { try { return sessionStorage.getItem("skilido.learnmock"); } catch { return null; } })() ? location.origin + "/staging/learn" : "https://qpcdaelthbydyldpetrx.supabase.co/functions/v1/learn")   /* localhost only: staging/learn-mock.mjs */, TK = "skilido.lt";
  const V = (/\?v=[\w.]+$/.exec((document.currentScript && document.currentScript.src) || "") || ["?v=dev"])[0];
  const CSS_URL = (() => { try { return new URL("m-portal.css" + V, document.currentScript.src).href; } catch { return "m/m-portal.css" + V; } })();
  const RM = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const P = Object.assign({back:"M15 5l-7 7 7 7",phone:"M8 3h8a2 2 0 012 2v14a2 2 0 01-2 2H8a2 2 0 01-2-2V5a2 2 0 012-2zM11 18h2",mail:"M3 6h18v12H3zM3 7l9 6 9-6",user:"M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 4-6 8-6s8 2 8 6",shield:"M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4",check:"M5 12.5l4.5 4.5L19 7.5",lock:"M6 11h12v9H6zM9 11V8a3 3 0 016 0v3",book:"M4 5h7a3 3 0 013 3v12a3 3 0 00-3-3H4zM20 5h-3a3 3 0 00-3 3",rocket:"M12 3c4 2 6 6 6 10l-3 3H9l-3-3c0-4 2-8 6-10zM9 16l-2 5 5-2 5 2-2-5M12 9v2",users:"M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5M17 4.5a3.5 3.5 0 010 6.5M22 20c0-2.5-1.5-4.3-4-5",bag:"M5 8h14l-1 12H6zM9 8V6a3 3 0 016 0v2",star:"M12 3l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 16.9 6.6 19.8l1.1-6.1L3.2 9.4l6.1-.8z",cal:"M4 6h16v14H4zM4 10h16M8 3v5M16 3v5",card:"M3 6h18v12H3zM3 10h18M7 15h4",school:"M3 10l9-5 9 5-9 5zM7 12.5V17c2.5 2 7.500 2 10 0v-4.5M21 10v6",bell:"M6 17V11a6 6 0 0112 0v6l2 2H4zM10 21h4",chat:"M4 5h16v11H9l-5 4z",chart:"M4 20V10M10 20V4M16 20v-7M21 20H3",scan:"M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3M4 12h16",tag:"M3 12V4h8l10 10-8 8zM7.500 8h.01",home:"M4 11l8-7 8 7v9h-5v-6H9v6H4z",heart:"M12 20s-8-5-8-11a4.500 4.500 0 018-3 4.500 4.500 0 018 3c0 6-8 11-8 11z",plus:"M12 5v14M5 12h14",swap:"M7 7h13l-3-3M17 17H4l3 3",out:"M10 4H5v16h5M14 8l4 4-4 4M18 12H9",clock:"M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2",doc:"M6 3h9l4 4v14H6zM14 3v5h5M9 13h6M9 17h6",x:"M6 6l12 12M18 6L6 18",del:"M8 5h12v14H8l-6-7zM12 9.500l5 5M17 9.500l-5 5",spark:"M12 3v6M12 15v6M3 12h6M15 12h6",info:"M12 21a9 9 0 100-18 9 9 0 000 18zM12 11v6M12 7.500h.01",face:"M4 8V6a2 2 0 012-2h2M16 4h2a2 2 0 012 2v2M20 16v2a2 2 0 01-2 2h-2M8 20H6a2 2 0 01-2-2v-2M9 9.500v1.500M15 9.500v1.500M12 9.500v3.500h-1M9 16c2 1.500 4 1.500 6 0",finger:"M7 19c-1-2-1.500-4-1.500-7a6.500 6.500 0 0113 0M9.500 20c-.7-2-1-4.500-1-8a3.500 3.500 0 017 0c0 2 .2 4 .8 6M12 12c0 3 .3 6 1.200 8.500M18.500 15.500c.1 1.500 0 3-.3 4.500",gift:"M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7c-3 0-4.500-4-1.500-4 1.500 0 1.500 4 1.500 4zM12 7c3 0 4.500-4 1.500-4-1.500 0-1.500 4-1.500 4z"}, {
    chev: "M9 6l6 6-6 6", play: "M8 5.5v13l10-6.5z", ext: "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5",
    video: "M3 7h12v10H3zM15 10l6-3v10l-6-3", trophy: "M8 4h8v5a4 4 0 01-8 0zM8 6H4c0 3 2 5 4 5M16 6h4c0 3-2 5-4 5M12 13v4M8 20h8M10 17h4v3h-4z" });
  const ic = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${(P[n] || P.info).replace(/\.500/g, ".5").replace(/\.200/g, ".2")}"/></svg>`;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const token = () => { try { return localStorage.getItem(TK) || sessionStorage.getItem(TK) || ""; } catch { return ""; } };
  const first = (n) => String(n || "").replace(/^(Ms\.|Mr\.|Mrs\.|Dr\.)\s*/, "").split(/\s+/)[0] || "";
  const fmtDay = (d) => new Date(d).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
  const fmtTime = (d) => new Date(d).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  const when = (d) => `${fmtDay(d)} · ${fmtTime(d)}`;

  let host = null, SR = null, CTX = null, ST = null, AD = null, role = null, tab = "home", skew = 0, timer = null, saveT = null, busy = false;
  const $ = (s) => SR.querySelector(s), $$ = (s) => [...SR.querySelectorAll(s)];
  const now = () => Date.now() + skew;

  async function api(method, path, body) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 12000);
    try {
      const r = await fetch(BASE + path, { method, signal: ctl.signal, headers: { ...(method === "POST" ? { "content-type": "application/json" } : {}), ...(token() ? { "x-sk-learn": token() } : {}) }, body: method === "POST" ? JSON.stringify(body || {}) : undefined });
      const j = await r.json().catch(() => null);
      if (r.status === 401) { toast("Your session ended. Please sign in again."); setTimeout(() => CTX && CTX.signOut && CTX.signOut(), 900); }
      return { ok: r.ok, status: r.status, data: j || {} };
    } catch { return { ok: false, status: 0, data: { message: navigator.onLine === false ? "You're offline. Your work is safe; try again when you're connected." : "We couldn't reach Skilido. Please try again." } }; }
    finally { clearTimeout(t); }
  }
  async function load() {
    const r = await api("GET", "/state"); if (!r.ok) return r;
    ST = r.data; role = ST.me.role; if (ST.serverTime) skew = new Date(ST.serverTime).getTime() - Date.now();
    if (role === "admin") { const a = await api("GET", "/admin/overview"); if (!a.ok) return a; AD = a.data; }
    return r;
  }

  /* ---------- the artifact's building blocks ---------- */
  const top = (small, big, right, extra) => `<div class="ptop"><div class="prow"><div class="t"><small>${small}</small><b>${big}</b></div>${right || ""}</div>${extra || ""}</div>`;
  const blk = (h, p, more, attrs = "") => `<div class="blk"${attrs}><h4>${h}</h4>${p ? `<p>${p}</p>` : ""}${more || ""}</div>`;
  const stats = (a) => `<div class="st">${a.map((x) => `<div><b>${x[0]}</b><small>${x[1]}</small></div>`).join("")}</div>`;
  // row: [icon, title, sub, right html, action, value, icon tone]
  const rows = (title, a, empty) => `<div class="blk">${title ? `<h4 style="margin-bottom:8px">${title}</h4>` : ""}<div class="rows">${a.length ? a.map((x) => {
    // tappable rows are role="button" divs, so a row can hold its own small action button
    const at = x[4] ? ` role="button" tabindex="0" data-a="${x[4]}" data-v="${esc(x[5] ?? "")}"` : "";
    return `<div class="row"${at}><span class="ic ${x[6] || ""}">${ic(x[0])}</span><span class="t"><b>${x[1]}</b>${x[2] ? `<small>${x[2]}</small>` : ""}</span>${x[3] || (x[4] ? `<span class="chev">${ic("chev")}</span>` : "")}</div>`; }).join("") : `<div class="empty">${empty || "Nothing here yet."}</div>`}</div></div>`;
  const tiles = (a) => `<div class="tl">${a.map((x) => `<button class="tile${x[4] ? " hero" : ""}" data-a="${x[3]}" data-v="${esc(x[5] ?? "")}"><span class="ic">${ic(x[0])}</span><span><b>${x[1]}</b><small>${x[2]}</small></span></button>`).join("")}</div>`;
  const bar = (pct) => `<div class="bar"><i data-w="${Math.max(0, Math.min(100, pct))}"></i></div>`;
  const badge = (t, k = "") => `<span class="badge ${k}" style="margin:0">${t}</span>`;
  const mini = (label, a, v, k = "") => `<button class="mini ${k}" data-a="${a}" data-v="${esc(v ?? "")}">${label}</button>`;
  const empty = (b, p) => `<div class="blk"><div class="empty"><b>${b}</b>${p}</div></div>`;

  /* ---------- derived facts ---------- */
  const courses = () => ST.courses.filter((c) => c.mine || c.done > 0);
  const lessonsAll = () => courses().flatMap((c) => c.lessons.map((l) => ({ ...l, course: c })));
  const phase = (x) => { if (x.status === "cancelled") return "cancelled"; const s = new Date(x.startsAt).getTime(), e = s + x.minutes * 60e3, n = now(); return n > e ? "past" : n >= s - 10 * 60e3 ? "live" : "upcoming"; };
  const until = (d) => { const m = Math.round((new Date(d).getTime() - now()) / 6e4); if (m <= 0) return "now"; if (m < 60) return `in ${m} min`; const h = Math.round(m / 60); if (h < 36) return `in ${h} h`; return `in ${Math.round(h / 24)} days`; };
  const unread = () => (ST.notifications || []).filter((n) => !n.read).length;
  const ASG = { upcoming: ["To do", "doc", ""], draft: ["Draft saved", "doc", "sun"], overdue: ["Overdue", "clock", "bad"], submitted: ["Handed in", "check", ""], evaluated: ["Checked", "star", "ok"] };

  /* ---------- teacher ---------- */
  const T = {
    name: "Teacher", world: "teacher",
    tabs: [["home", "Today", "home"], ["train", "Training", "book"], ["asg", "Assignments", "doc"], ["ws", "Workshops", "cal"], ["me", "Profile", "user"]],
    top() {
      const n = unread();
      return top(esc(ST.me.school || "Ayati Academy"), esc(ST.me.name), n ? `<button class="pill" data-a="notes" aria-label="${n} new notifications">${ic("bell")}${n}</button>` : `<span class="pill">Teacher</span>`);
    },
    body(t) {
      const cs = courses(), all = lessonsAll(), done = all.filter((l) => l.state === "done").length, pct = all.length ? Math.round(done / all.length * 100) : 0;
      const asg = ST.assignments, sess = ST.sessions.map((x) => ({ ...x, ph: phase(x) }));
      if (t === "home") {
        const resume = all.find((l) => l.state === "started"), sug = (ST.suggestions || []).find((s) => s.kind === "lesson");
        const next = resume ? { id: resume.id, title: resume.title, why: `You stopped at step ${(resume.position || 0) + 1}. Pick up where you left off.` } : sug ? { id: sug.id, title: sug.title, why: sug.why } : null;
        const todo = asg.filter((a) => ["upcoming", "draft", "overdue"].includes(a.status));
        const mand = cs.filter((c) => c.kind === "mandatory" && c.pct < 100);
        const ws = sess.filter((x) => x.ph === "live" || (x.ph === "upcoming" && x.registered))[0] || sess.find((x) => x.ph === "upcoming");
        const needs = [
          ...todo.slice(0, 3).map((a) => ["doc", esc(a.title), `${ASG[a.status][0]} · due ${fmtDay(a.dueAt)}`, mini(a.status === "draft" ? "Continue" : "Open", "asg", a.id), "asg", a.id, ASG[a.status][2]]),
          ...mand.slice(0, 2).map((c) => ["shield", esc(c.title), `Mandatory · ${c.done} of ${c.total} sessions done`, mini("Open", "course", c.id), "course", c.id, "sun"]),
          ...sess.filter((x) => x.ph === "past" && x.attended && !x.rating).slice(0, 1).map((x) => ["star", `Rate “${esc(x.title)}”`, "Your feedback shapes the next workshop", mini("Rate", "rate", x.id), "rate", x.id]),
        ];
        return [
          stats([[pct + "%", "Training done"], [todo.length, "To hand in"], [ST.certificates.length, "Certificates"]]),
          next ? tiles([["play", "Continue: " + esc(next.title), esc(next.why), "lesson", 1, next.id]]) : blk("All caught up", "Every lesson in your training plan is complete."),
          rows("My classroom", [["doc", "Review", ST.school && ST.school.toReview ? `${ST.school.toReview} waiting for you` : "Nothing waiting", mini(ST.school && ST.school.toReview ? "Mark" : "Open", "school", "review"), "school", "review", ST.school && ST.school.toReview ? "sun" : ""], ["users", "Classwork", "Assign work and track who has handed in", mini("Open", "school", "classwork"), "school", "classwork"], ["book", "Teach", "Lesson plans, digital books and resources", mini("Open", "school", "teach"), "school", "teach"]]),
          rows("Needs you " + badge("Skilido One", "gr"), needs, "Nothing needs you right now."),
          ws ? rows("Next workshop", [["cal", esc(ws.title), `${when(ws.startsAt)} · ${ws.minutes} min${ws.host ? " · " + esc(ws.host) : ""}`, wsBtn(ws), "ws", ws.id, ws.ph === "live" ? "live" : ""]]) : "",
        ].filter(Boolean);
      }
      if (t === "train") {
        const grp = (title, list, none) => list.length ? rows(title, list.map((c) => ["book", esc(c.title), `${c.done} of ${c.total} sessions · ${c.pct}%`, c.pct === 100 ? badge(ic("check") + "Done") : `<span class="badge ${c.kind === "mandatory" ? "sun" : "gr"}" style="margin:0">${c.kind === "mandatory" ? "Mandatory" : "Recommended"}</span>`, "course", c.id, c.pct === 100 ? "ok" : c.kind === "mandatory" ? "sun" : ""])) : (none ? empty(none[0], none[1]) : "");
        return [
          blk("Teacher Training " + badge("Ayati Academy", "gr"), `${done} of ${all.length} sessions complete across ${cs.length} modules`, bar(pct)),
          grp("Mandatory", cs.filter((c) => c.kind === "mandatory" && c.pct < 100)),
          grp("Recommended", cs.filter((c) => c.kind !== "mandatory" && c.pct < 100)),
          grp("Completed", cs.filter((c) => c.pct === 100), ["No module completed yet", "Finish every session in a module to earn its certificate."]),
        ].filter(Boolean);
      }
      if (t === "asg") {
        if (!asg.length) return [empty("No assignments yet", "When your trainers set an assignment it appears here.")];
        const row = (a) => ["doc", esc(a.title), a.status === "evaluated" ? `Score ${a.score} of ${a.maxScore}` : a.status === "submitted" ? `Handed in ${fmtDay(a.submittedAt)}` : `Due ${fmtDay(a.dueAt)}${a.status === "draft" ? " · draft saved" : ""}`, badge(ASG[a.status][0], ASG[a.status][2] || "gr"), "asg", a.id, ASG[a.status][2]];
        return [
          stats([[asg.filter((a) => ["upcoming", "draft", "overdue"].includes(a.status)).length, "To do"], [asg.filter((a) => a.status === "submitted").length, "Waiting"], [asg.filter((a) => a.status === "evaluated").length, "Checked"]]),
          rows("To do", asg.filter((a) => ["upcoming", "draft", "overdue"].includes(a.status)).map(row), "Nothing to hand in."),
          rows("Handed in", asg.filter((a) => a.status === "submitted").map(row), "Nothing waiting to be checked."),
          rows("Checked", asg.filter((a) => a.status === "evaluated").map(row), "No scores yet."),
        ];
      }
      if (t === "ws") {
        if (!sess.length) return [empty("No workshops scheduled", "New live workshops appear here as soon as they are announced.")];
        const row = (x) => ["cal", esc(x.title), `${when(x.startsAt)} · ${x.minutes} min${x.mandatory ? " · mandatory" : ""}`, wsBtn(x), "ws", x.id, x.ph === "live" ? "live" : x.registered ? "ok" : ""];
        return [
          rows("Live and upcoming", sess.filter((x) => x.ph === "live" || x.ph === "upcoming").map(row), "No upcoming workshops."),
          rows("Past", sess.filter((x) => x.ph === "past").reverse().map((x) => ["cal", esc(x.title), `${fmtDay(x.startsAt)} · ${x.attended ? "attended" + (x.rating ? ` · rated ${x.rating}/5` : "") : "missed"}`, x.attended && !x.rating ? mini("Rate", "rate", x.id) : x.recording ? mini("Recording", "ws", x.id, "ghost") : "", "ws", x.id, x.attended ? "ok" : ""]), "No past workshops."),
          ...(sess.some((x) => x.ph === "cancelled") ? [rows("Cancelled", sess.filter((x) => x.ph === "cancelled").map((x) => ["x", esc(x.title), fmtDay(x.startsAt), badge("Cancelled", "gr"), null, null, "bad"]))] : []),
        ];
      }
      return profile([
        rows("Certificates", ST.certificates.map((c) => ["trophy", esc(c.title || "Certificate"), `No. ${esc(c.number)} · issued ${fmtDay(c.issuedAt)}`, "", "cert", c.number, "sun"]), "Finish a module to earn its certificate."),
      ]);
    },
  };
  function wsBtn(x) {
    const ph = x.ph || phase(x);
    if (ph === "cancelled") return badge("Cancelled", "gr");
    if (ph === "past") return x.attended ? badge("Attended") : badge("Ended", "gr");
    if (ph === "live") return x.registered ? mini("Join", "join", x.id) : mini("Register", "reg", x.id);
    return x.registered ? `<span class="badge" style="margin:0">${ic("check")}Registered</span>` : mini("Register", "reg", x.id);
  }

  /* ---------- administrator ---------- */
  const A = {
    name: "Administrator", world: "admin",
    tabs: [["home", "Overview", "chart"], ["rev", "Reviews", "doc"], ["ses", "Sessions", "cal"], ["ppl", "People", "users"], ["me", "Profile", "user"]],
    seg: "student",
    top() { return top("Skilido One", esc(ST.me.name), `<span class="pill">Admin</span>`); },
    body(t) {
      const d = AD, waiting = d.submissions.filter((s) => s.status === "submitted"), sess = d.sessions.map((x) => ({ ...x, ph: phase(x) }));
      if (t === "home") {
        const nextS = sess.filter((x) => x.ph === "upcoming" || x.ph === "live");
        return [
          stats([[d.totals.students, "Students"], [d.totals.teachers, "Teachers"], [d.totals.waiting, "To review"]]),
          blk("Learning " + badge("Skilido One", "gr"), `${d.totals.lessonsCompleted} lessons completed across ${d.totals.lessons} published lessons`),
          rows("Needs you", [
            ["doc", "Hand-ins waiting for a score", waiting.length ? `${waiting.length} to review, oldest ${fmtDay(waiting[waiting.length - 1].submittedAt)}` : "All hand-ins are scored", waiting.length ? mini("Review", "tab", "rev") : badge("Done"), "tab", "rev", waiting.length ? "sun" : "ok"],
            ["cal", "Upcoming sessions", nextS.length ? `Next: ${esc(nextS[0].title)} · ${when(nextS[0].startsAt)}` : "Nothing scheduled", mini("Open", "tab", "ses"), "tab", "ses"],
          ]),
          tiles([["plus", "Schedule a session", "Students, teachers or both", "newSes", 1]]),
        ];
      }
      if (t === "rev") {
        const row = (s) => ["doc", esc(s.title), `${esc(s.who)} · ${s.role} · ${fmtDay(s.submittedAt)}`, s.status === "evaluated" ? badge(`${s.score}/${s.maxScore}`) : mini("Score", "score", s.userId + "|" + s.assignmentId), "score", s.userId + "|" + s.assignmentId, s.status === "evaluated" ? "ok" : "sun"];
        return [
          rows("Waiting for a score", waiting.map(row), "Nothing is waiting. New hand-ins appear here."),
          rows("Scored", d.submissions.filter((s) => s.status === "evaluated").slice(0, 25).map(row), "Nothing scored yet."),
        ];
      }
      if (t === "ses") {
        const row = (x) => ["cal", esc(x.title), `${when(x.startsAt)} · ${x.audience === "all" ? "everyone" : x.audience + "s"} · ${x.registered} registered${x.ph === "past" ? `, ${x.attended} attended` : ""}`, x.ph === "cancelled" ? badge("Cancelled", "gr") : x.ph === "live" ? badge("Live", "live") : x.ph === "past" ? badge("Ended", "gr") : "", "ses", x.id, x.ph === "live" ? "live" : ""];
        return [
          tiles([["plus", "Schedule a session", "Students, teachers or both", "newSes", 1]]),
          rows("Upcoming", sess.filter((x) => x.ph === "upcoming" || x.ph === "live").map(row), "No upcoming sessions."),
          rows("Past", sess.filter((x) => x.ph === "past").reverse().slice(0, 15).map(row), "No past sessions."),
          ...(sess.some((x) => x.ph === "cancelled") ? [rows("Cancelled", sess.filter((x) => x.ph === "cancelled").map(row))] : []),
        ];
      }
      if (t === "ppl") {
        const list = d.people.filter((p) => p.role === A.seg).sort((a, b) => b.completed - a.completed || a.name.localeCompare(b.name));
        return [
          `<div class="seg" role="group" aria-label="Who">${[["student", "Students"], ["teacher", "Teachers"], ["parent", "Parents"]].map(([k, l]) => `<button data-a="seg" data-v="${k}" aria-pressed="${A.seg === k}">${l}</button>`).join("")}</div>`,
          rows(`${list.length} ${A.seg}${list.length === 1 ? "" : "s"}`, list.map((p) => ["user", esc(p.name), p.role === "parent" ? esc(p.email || "Parent account") : `${p.completed} lessons done${p.started > p.completed ? `, ${p.started - p.completed} in progress` : ""}${p.accuracy != null ? ` · ${p.accuracy}% first-try` : ""}${p.grade != null ? ` · ${p.grade === -1 ? "LKG" : p.grade === 0 ? "UKG" : "Grade " + p.grade}` : ""}`, p.stage ? badge(esc(p.stage), "gr") : ""]), "No one here yet."),
        ];
      }
      return profile([]);
    },
  };

  function profile(extra) {
    const me = ST.me, notes = ST.notifications || [];
    return [
      blk(esc(me.name), esc([me.email, me.mobile].filter(Boolean).join(" · ") || (role === "admin" ? "Skilido administrator" : "Teacher"))),
      ...extra,
      rows("Notifications" + (unread() ? " " + badge(unread() + " new", "sun") : ""), notes.slice(0, 6).map((n) => ["bell", esc(n.body), new Date(n.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" }), n.read ? "" : badge("New", "sun"), null, null, n.read ? "" : "sun"]), "No notifications."),
      ...(unread() ? [tiles([["check", "Mark all as read", `${unread()} unread`, "readAll"]])] : []),
      rows("", [["out", "Sign out", "You'll sign in again next time", "", "signOut", "", "bad"]]),
    ];
  }

  /* ---------- screen, tabs, sheets ---------- */
  const portal = () => (role === "admin" ? A : T);
  function frame() {
    const p = portal();
    $(".app").dataset.w = p.world;
    $("#scr").innerHTML = p.top() + `<div class="pb" id="pb"></div><div class="tabs" role="tablist"><i id="tind" style="width:calc((100% - 16px)/${p.tabs.length})"></i>${p.tabs.map((t) => `<button role="tab" data-a="tab" data-v="${t[0]}" aria-selected="${tab === t[0]}">${ic(t[2])}${t[1]}</button>`).join("")}</div>`;
    draw(false);
  }
  function draw(keep) {
    const p = portal(), i = Math.max(0, p.tabs.findIndex((t) => t[0] === tab)), pb = $("#pb"), y = pb.scrollTop;
    $("#tind").style.transform = `translateX(${i * 100}%)`;
    $$(".tabs button").forEach((b) => b.setAttribute("aria-selected", b.dataset.v === tab));
    const top = $(".ptop"); if (top) top.outerHTML = p.top();
    pb.innerHTML = p.body(tab).map((h, j) => keep ? h : h.replace(/^<(\w+) class="/, `<$1 style="--i:${j}" class="rise `)).join("");
    pb.scrollTop = keep ? y : 0;
    const fill = () => $$(".bar i").forEach((b) => (b.style.width = b.dataset.w + "%"));
    keep ? fill() : setTimeout(fill, 60);
  }
  let toastT;
  function toast(m) { if (!SR) return; const t = $("#toast"); t.textContent = m; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 2600); }
  function sheet(html) { $("#sheet").innerHTML = html; $("#sheet").classList.add("on"); $("#dim").classList.add("on"); setTimeout(() => $("#sheet .x")?.focus(), 60); }
  function closeSheet() { clearTimeout(saveT); $("#sheet").classList.remove("on"); $("#dim").classList.remove("on"); }
  const shHead = (title, sub) => `<div class="sh-h"><h3>${title}</h3><button class="x" data-a="close" aria-label="Close">${ic("x")}</button></div>${sub ? `<p class="s">${sub}</p>` : ""}`;
  async function refresh(msg) { const r = await load(); if (SR) draw(true); if (msg) toast(msg); return r; }

  /* ---------- sheets for each thing you can open ---------- */
  function courseSheet(id) {
    const c = courses().find((x) => x.id === id); if (!c) return;
    const icon = (l) => (l.state === "done" ? ["check", "ok"] : l.state === "started" ? ["clock", "sun"] : ["book", ""]);
    sheet(shHead(esc(c.title), `${c.kind === "mandatory" ? "Mandatory" : "Recommended"} · ${c.done} of ${c.total} sessions · ${c.pct}%`) + bar(c.pct) +
      `<div class="rows" style="margin-top:10px">${c.lessons.map((l) => `<button class="row" data-a="lesson" data-v="${esc(l.id)}"><span class="ic ${icon(l)[1]}">${ic(icon(l)[0])}</span><span class="t"><b>${esc(l.title)}</b><small>${l.state === "done" ? "Done" + (l.accuracy != null ? ` · ${Math.round(l.accuracy * 100)}% first try` : "") : l.state === "started" ? `Step ${(l.position || 0) + 1} · continue` : `${l.minutes ? l.minutes + " min" : "Not started"}`}</small></span><span class="chev">${ic("chev")}</span></button>`).join("")}</div>`);
    setTimeout(() => $$("#sheet .bar i").forEach((b) => (b.style.width = b.dataset.w + "%")), 60);
  }
  function asgSheet(id) {
    const a = ST.assignments.find((x) => x.id === id); if (!a) return;
    const open = ["upcoming", "draft", "overdue"].includes(a.status) || (a.status === "evaluated" && a.allowResubmit && a.reopen);
    const head = shHead(esc(a.title), `${ASG[a.status][0]} · due ${when(a.dueAt)} · out of ${a.maxScore}`);
    const brief = a.brief ? `<div class="box">${esc(a.brief)}</div>` : "";
    if (open) {
      sheet(head + brief + `<textarea class="ta" id="ab" placeholder="Write your answer here. It saves as you type." aria-label="Your answer">${esc(a.body || "")}</textarea><p class="saved" id="as">${a.savedAt ? "Draft saved " + fmtTime(a.savedAt) : ""}</p><div class="act"><button class="pbtn" data-a="submit" data-v="${esc(a.id)}">${ic("check")}Hand it in</button></div>`);
      $("#ab").addEventListener("input", () => { $("#as").textContent = "Saving…"; clearTimeout(saveT); saveT = setTimeout(() => saveDraft(a.id), 900); });
      return;
    }
    const fb = a.status === "evaluated" ? `<div class="kv"><span>Score</span><b>${a.score} of ${a.maxScore}</b></div>${a.feedback ? `<div class="box fb">${esc(a.feedback)}</div>` : ""}` : `<p class="s" style="margin-top:12px">Handed in ${when(a.submittedAt)}. You'll get a notification when it's checked.</p>`;
    sheet(head + brief + fb + `<div class="box">${esc(a.body)}</div>` + (a.status === "evaluated" && a.allowResubmit ? `<div class="act"><button class="pbtn line" data-a="reopen" data-v="${esc(a.id)}">Improve and hand in again</button></div>` : ""));
  }
  async function saveDraft(id) {
    const ta = $("#ab"); if (!ta) return; const r = await api("POST", "/assignment/draft", { id, body: ta.value });
    const s = $("#as"); if (s) s.textContent = r.ok ? "Draft saved " + fmtTime(r.data.savedAt || new Date()) : r.data.message || "Couldn't save. Your text is still here; try again.";
    const a = ST.assignments.find((x) => x.id === id); if (r.ok && a) { a.body = ta.value; a.savedAt = r.data.savedAt; if (a.status === "upcoming") a.status = "draft"; }
  }
  function wsSheet(id) {
    const x = ST.sessions.find((s) => s.id === id); if (!x) return; const ph = phase(x);
    const obj = (x.objectives || []).length ? `<div class="rows" style="margin-top:8px">${x.objectives.map((o) => `<div class="row"><span class="ic ok">${ic("check")}</span><span class="t"><b style="font-weight:600">${esc(o)}</b></span></div>`).join("")}</div>` : "";
    const mats = (x.materials || []).map((m) => `<a class="pbtn line" href="${esc(m.url || m)}" target="_blank" rel="noopener">${ic("doc")}${esc(m.title || "Handout")}</a>`).join("");
    const act = ph === "live" ? (x.registered ? `<button class="pbtn sun" data-a="join" data-v="${esc(x.id)}">${ic("video")}Join now</button>` : `<button class="pbtn" data-a="reg" data-v="${esc(x.id)}">Register and join</button>`)
      : ph === "upcoming" ? (x.registered ? `<p class="s">You're registered. The room opens 10 minutes before the start (${until(x.startsAt)}).</p><button class="pbtn line" data-a="unreg" data-v="${esc(x.id)}">Cancel my registration</button>` : `<button class="pbtn" data-a="reg" data-v="${esc(x.id)}">${ic("check")}Register</button>`)
      : ph === "past" ? `${x.recording ? `<a class="pbtn line" href="${esc(x.recording)}" target="_blank" rel="noopener">${ic("play")}Watch the recording</a>` : ""}${x.attended && !x.rating ? `<button class="pbtn sun" data-a="rate" data-v="${esc(x.id)}">${ic("star")}Rate this workshop</button>` : ""}${x.rating ? `<p class="s">You rated it ${x.rating} of 5. Thank you.</p>` : ""}` : `<p class="s">This workshop was cancelled.</p>`;
    sheet(shHead(esc(x.title), `${when(x.startsAt)} · ${x.minutes} min${x.host ? " · " + esc(x.host) : ""}${x.mandatory ? " · mandatory" : ""}`) + (x.about ? `<div class="box">${esc(x.about)}</div>` : "") + obj + `<div class="act">${act}${mats}</div>`);
  }
  function rateSheet(id) {
    const x = ST.sessions.find((s) => s.id === id); if (!x) return;
    sheet(shHead("How was it?", esc(x.title)) + `<div class="stars" role="radiogroup" aria-label="Rating">${[1, 2, 3, 4, 5].map((n) => `<button role="radio" aria-checked="false" aria-pressed="false" data-a="star" data-v="${n}" aria-label="${n} star${n > 1 ? "s" : ""}">${ic("star")}</button>`).join("")}</div><textarea class="ta" id="rc" style="min-height:90px" placeholder="What worked, what could be better? (optional)" aria-label="Comment"></textarea><div class="act"><button class="pbtn" data-a="sendRate" data-v="${esc(id)}" disabled>Send feedback</button></div>`);
  }
  function scoreSheet(key) {
    const [u, aid] = key.split("|"), s = AD.submissions.find((x) => x.userId === u && x.assignmentId === aid); if (!s) return;
    sheet(shHead(esc(s.title), `${esc(s.who)} · ${s.role} · handed in ${when(s.submittedAt)}`) + `<div class="box">${esc(s.body)}</div>
      <label class="fld"><span>Score (0 to ${s.maxScore})</span><div class="inp"><input id="sc" type="number" inputmode="numeric" min="0" max="${s.maxScore}" step="1" value="${s.score ?? ""}" aria-label="Score"></div></label>
      <label class="fld"><span>Feedback</span></label><textarea class="ta" id="sf" style="min-height:110px;margin-top:0" placeholder="One or two lines the person will read" aria-label="Feedback">${esc(s.feedback || "")}</textarea>
      <p class="saved" id="se"></p><div class="act"><button class="pbtn" data-a="sendScore" data-v="${esc(key)}">${ic("check")}${s.status === "evaluated" ? "Update score" : "Save score"}</button></div>`);
  }
  function sesSheet(id) {
    const x = AD.sessions.find((s) => s.id === id); if (!x) return; const ph = phase(x);
    sheet(shHead(esc(x.title), `${when(x.startsAt)} · ${x.minutes} min · ${x.audience === "all" ? "everyone" : x.audience + "s"}`) +
      `<div class="kv"><span>Host</span><b>${esc(x.host || "—")}</b></div><div class="kv"><span>Registered</span><b>${x.registered}</b></div><div class="kv"><span>Attended</span><b>${x.attended}</b></div><div class="kv"><span>Status</span><b>${ph === "cancelled" ? "Cancelled" : ph === "past" ? "Ended" : ph === "live" ? "Live now" : "Scheduled"}${x.mandatory ? " · mandatory" : ""}</b></div>` +
      (x.about ? `<div class="box">${esc(x.about)}</div>` : "") +
      (ph === "upcoming" || ph === "live" ? `<div class="act"><button class="pbtn line" data-a="cancelSes" data-v="${esc(x.id)}" style="color:var(--bad)">${ic("x")}Cancel this session</button><p class="s">Everyone registered gets a notification. This can't be undone.</p></div>` : ""));
  }
  function newSesSheet() {
    const d = new Date(now() + 86400e3); d.setMinutes(0, 0, 0); d.setHours(17);
    const local = new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
    sheet(shHead("Schedule a session", "It appears for the people you choose, with registration and a join window.") + `
      <label class="fld"><span>Title</span><div class="inp"><input id="nt" maxlength="120" placeholder="e.g. Coaching shy speakers" aria-label="Title"></div></label>
      <label class="fld"><span>For</span><div class="inp"><select id="na" aria-label="Audience"><option value="teacher">Teachers</option><option value="student">Students</option><option value="all">Everyone</option></select></div></label>
      <label class="fld"><span>Starts</span><div class="inp"><input id="nd" type="datetime-local" value="${local}" aria-label="Start date and time"></div></label>
      <label class="fld"><span>Length in minutes</span><div class="inp"><input id="nm" type="number" min="10" max="240" step="5" value="45" aria-label="Length in minutes"></div></label>
      <label class="fld"><span>Host</span><div class="inp"><input id="nh" maxlength="80" value="${esc(ST.me.name)}" aria-label="Host"></div></label>
      <label class="fld"><span>About (optional)</span></label><textarea class="ta" id="nb" style="min-height:80px;margin-top:0" aria-label="About"></textarea>
      <label class="chk2"><input type="checkbox" id="nx">Mandatory</label>
      <p class="saved" id="ne"></p><div class="act"><button class="pbtn" data-a="sendSes">${ic("cal")}Schedule</button></div>`);
  }
  function notesSheet() {
    const notes = ST.notifications || [];
    sheet(shHead("Notifications", unread() ? `${unread()} new` : "You're up to date") + `<div class="rows" style="margin-top:6px">${notes.length ? notes.map((n) => `<div class="row"><span class="ic ${n.read ? "" : "sun"}">${ic("bell")}</span><span class="t"><b style="font-weight:${n.read ? 600 : 700}">${esc(n.body)}</b><small>${new Date(n.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</small></span></div>`).join("") : `<div class="empty">No notifications.</div>`}</div>${unread() ? `<div class="act"><button class="pbtn line" data-a="readAll">Mark all as read</button></div>` : ""}`);
  }

  /* ---------- actions ---------- */
  const ACT = {
    school(v) { if (window.SkilidoSchoolOpen) window.SkilidoSchoolOpen(v, { review: "Review", classwork: "Classwork", teach: "Teach" }[v] || ""); },
    tab(v) { if (tab === v) { $("#pb").scrollTo({ top: 0, behavior: RM() ? "auto" : "smooth" }); return; } tab = v; draw(false); },
    close() { closeSheet(); },
    notes() { notesSheet(); },
    course(v) { courseSheet(v); },
    lesson(v) { closeSheet(); if (CTX && CTX.openLesson) CTX.openLesson(v); else toast("Lessons open in the full site for now."); },
    asg(v) { asgSheet(v); },
    reopen(v) { const a = ST.assignments.find((x) => x.id === v); if (a) { a.reopen = true; asgSheet(v); } },
    async submit(v, b) {
      const ta = $("#ab"); if (!ta) return; clearTimeout(saveT); if (ta.value.trim().length < 20) return toast("Write a little more before handing it in (at least 20 characters).");
      b.disabled = true; const r = await api("POST", "/assignment/submit", { id: v, body: ta.value }); b.disabled = false;
      if (!r.ok) return toast(r.data.message || "Couldn't hand it in. Please try again.");
      closeSheet(); await refresh(r.data.late ? "Handed in (after the due date)." : "Handed in. You'll be told when it's checked.");
    },
    ws(v) { wsSheet(v); },
    async reg(v, b) { b.disabled = true; const r = await api("POST", "/session/register", { id: v }); b.disabled = false; if (!r.ok) return toast(r.data.message || "Couldn't register."); closeSheet(); await refresh("Registered. We'll remind you before it starts."); },
    async unreg(v, b) { b.disabled = true; const r = await api("POST", "/session/unregister", { id: v }); b.disabled = false; if (!r.ok) return toast(r.data.message || "Couldn't cancel."); closeSheet(); await refresh("Registration cancelled."); },
    async join(v, b) {
      const w = window.open("", "_blank"); b.disabled = true; const r = await api("POST", "/session/join", { id: v }); b.disabled = false;
      if (!r.ok || !r.data.joinUrl) { if (w) w.close(); return toast(r.data.message || "Couldn't open the room."); }
      if (w) { w.opener = null; w.location.href = r.data.joinUrl; } else location.href = r.data.joinUrl;
      closeSheet(); refresh("Attendance recorded. Enjoy the workshop.");
    },
    rate(v) { rateSheet(v); },
    star(v) { $$(".stars button").forEach((b) => { const on = +b.dataset.v <= +v; b.setAttribute("aria-pressed", on); b.setAttribute("aria-checked", +b.dataset.v === +v); }); $('[data-a="sendRate"]').disabled = false; $('[data-a="sendRate"]').dataset.r = v; },
    async sendRate(v, b) { b.disabled = true; const r = await api("POST", "/session/feedback", { id: v, rating: +b.dataset.r, comment: $("#rc").value }); b.disabled = false; if (!r.ok) return toast(r.data.message || "Couldn't send feedback."); closeSheet(); await refresh("Thanks for the feedback."); },
    cert(v) { const c = ST.certificates.find((x) => x.number === v); if (c) sheet(shHead(esc(c.title || "Certificate"), "Ayati Academy · Teacher Training") + `<div class="kv"><span>Certificate number</span><b>${esc(c.number)}</b></div><div class="kv"><span>Issued</span><b>${fmtDay(c.issuedAt)}</b></div><div class="kv"><span>Awarded to</span><b>${esc(ST.me.name)}</b></div>`); },
    async readAll(v, b) { if (b) b.disabled = true; const r = await api("POST", "/notifications/read"); if (!r.ok) { if (b) b.disabled = false; return toast(r.data.message || "Couldn't update notifications."); } closeSheet(); await refresh("All notifications marked as read."); },
    signOut() { if (CTX && CTX.signOut) CTX.signOut(); },
    // administrator
    seg(v) { A.seg = v; draw(true); },
    score(v) { scoreSheet(v); },
    async sendScore(v, b) {
      const [u, aid] = v.split("|"), score = $("#sc").value, fb = $("#sf").value.trim(), e = $("#se");
      if (score === "" || !Number.isInteger(+score)) { e.textContent = "Enter a whole-number score."; return; }
      if (fb.length < 5) { e.textContent = "Write a line of feedback."; return; }
      b.disabled = true; const r = await api("POST", "/admin/evaluate", { user: u, assignment: aid, score: +score, feedback: fb }); b.disabled = false;
      if (!r.ok) { e.textContent = r.data.message || "Couldn't save the score."; return; }
      closeSheet(); await refresh("Score saved. They've been notified.");
    },
    ses(v) { sesSheet(v); },
    newSes() { newSesSheet(); },
    async sendSes(v, b) {
      const e = $("#ne"), when = new Date($("#nd").value);
      const body = { title: $("#nt").value.trim(), audience: $("#na").value, startsAt: isNaN(when) ? "" : when.toISOString(), minutes: +$("#nm").value, host: $("#nh").value.trim(), about: $("#nb").value.trim(), mandatory: $("#nx").checked };
      if (body.title.length < 4) { e.textContent = "Give the session a title."; return; }
      if (!body.startsAt) { e.textContent = "Choose a date and time."; return; }
      if (new Date(body.startsAt).getTime() < now()) { e.textContent = "Choose a time in the future."; return; }
      b.disabled = true; const r = await api("POST", "/admin/session", body); b.disabled = false;
      if (!r.ok) { e.textContent = r.data.message || "Couldn't schedule it."; return; }
      closeSheet(); tab = "ses"; await refresh("Session scheduled."); draw(false);
    },
    async cancelSes(v, b) {
      if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.innerHTML = ic("x") + "Tap again to cancel it"; return; }
      b.disabled = true; const r = await api("POST", "/admin/session/cancel", { id: v }); b.disabled = false;
      if (!r.ok) return toast(r.data.message || "Couldn't cancel it."); closeSheet(); await refresh("Session cancelled. Registered people were notified.");
    },
    async retry() { await start(); },
  };

  function bind() {
    SR.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-a]"); if (!b || b.disabled) return;
      const f = ACT[b.dataset.a]; if (!f) return; e.preventDefault();
      if (busy && b.dataset.a !== "close") return; busy = true;
      try { await f(b.dataset.v, b); } finally { busy = false; }
    });
    SR.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && $("#sheet").classList.contains("on")) return closeSheet();
      const r = e.target.closest && e.target.closest('[role="button"][data-a]');
      if (r && e.target === r && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); r.click(); }
    });
  }

  async function start() {
    $("#scr").innerHTML = `<div class="pb"><div class="load" aria-busy="true" aria-label="Loading"><i></i><i></i><i></i></div></div>`;
    const r = await load(); if (!SR) return false;
    if (!r.ok) { $("#scr").innerHTML = `<div class="pb"><div class="err"><b>We couldn't load your portal</b><p>${esc(r.data.message || "Please try again.")}</p><button class="pbtn" data-a="retry">Try again</button></div></div>`; return r.status !== 401 && r.status !== 403; }
    if (role !== "teacher" && role !== "admin") { $("#scr").innerHTML = `<div class="pb"><div class="err"><b>This view is for teachers and administrators</b></div></div>`; return false; }
    frame();
    clearInterval(timer); timer = setInterval(() => { if (SR && !$("#sheet").classList.contains("on") && ["home", "ws", "ses"].includes(tab)) draw(true); }, 30000);
    return true;
  }

  async function mount(hostEl, ctx) {
    unmount(); CTX = ctx || {}; tab = "home";
    let css = "";
    try { const r = await fetch(CSS_URL); if (!r.ok) throw 0; css = await r.text(); } catch { return false; }
    host = hostEl; SR = host.shadowRoot || host.attachShadow({ mode: "open" });
    SR.innerHTML = `<style>${css}</style><div class="app" data-w="teacher"><section class="scr" id="scr"></section><div class="dim" id="dim" data-a="close"></div><div class="sheet" id="sheet" role="dialog" aria-modal="true" aria-label="Details"></div><div class="toast" id="toast" role="status" aria-live="polite"></div></div>`;
    bind();
    return start();
  }
  function unmount() { clearInterval(timer); clearTimeout(saveT); if (SR) SR.innerHTML = ""; SR = null; host = null; ST = null; AD = null; role = null; }

  window.SkilidoMobilePortal = { mount, unmount, refresh: () => refresh() };
})();
