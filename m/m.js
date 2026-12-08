/* Skilido One · mobile app loader.
 * Phones (up to 767px wide) get the app from the Skilido One Demo artifact; laptops keep the desktop site.
 * The app runs inside a shadow root so its design can't collide with the desktop stylesheets.
 * app.js calls SkilidoMobile.mount(ctx) after a real sign-in. ctx carries who is signed in and the actions
 * that need the real backend (sign out, Student mode, add a child, open a lesson). */
(() => {
  "use strict";
  const V = (/\?v=[\w.]+$/.exec((document.currentScript && document.currentScript.src) || "") || ["?v=dev"])[0];   // same version as the m.js tag in index.html
  const MQ = matchMedia("(max-width: 767px)");
  const FONTS = "https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&family=Nunito:wght@600;700;800&family=Bricolage+Grotesque:wght@600;700;800&display=swap";
  let host = null, app = null, key = "", coreP = null, cssP = null, polishP = null, spritesP = null;

  const load = (src) => new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error(src)); document.head.appendChild(s); });
  const text = (url) => fetch(url).then((r) => { if (!r.ok) throw new Error(url); return r.text(); });
  function headOnce(id, el) { if (!document.getElementById(id)) { el.id = id; document.head.appendChild(el); } }
  const link = (href) => Object.assign(document.createElement("link"), { rel: "stylesheet", href });
  function prefetch() {
    coreP ||= load("m/m-core.js" + V).catch((e) => { coreP = null; throw e; });
    cssP ||= text("m/m.css" + V).catch((e) => { cssP = null; throw e; });
    polishP ||= text("m/m-polish.css" + V).catch((e) => { polishP = null; throw e; });
    spritesP ||= text("m/sprites.svg" + V).catch((e) => { spritesP = null; throw e; });
    return Promise.all([coreP, cssP, spritesP, polishP]);
  }

  const mods = {};
  const need = (name, global) => (window[global] ? Promise.resolve(window[global]) : (mods[name] ||= load(`m/${name}.js${V}`).then(() => window[global]).catch((e) => { delete mods[name]; throw e; })));
  const overlay = () => { const el = document.createElement("div"); el.className = "m-layer"; el.style.cssText = "position:fixed;inset:0;z-index:60"; document.body.appendChild(el); return el; };

  /* a lesson opens full screen over whichever phone view is showing, in the app's design */
  async function openLesson(id, after, fallback) {
    try { const Ls = await need("m-lesson", "SkilidoMobileLesson"); Ls.open(document.body, id, { onClose: (r) => { if (after) after(r); } }); }
    catch { if (fallback) fallback(id); else location.hash = "#/p/lesson/" + encodeURIComponent(id); }
  }

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const first = (n) => String(n || "").replace(/^(Ms\.|Mr\.|Mrs\.|Dr\.)\s*/, "").trim().split(/\s+/)[0] || "";

  /* who is signed in, in the words the app uses (K) */
  function account(ctx) {
    const kids = (ctx.children || []).map((c) => ({ id: c.id, name: c.name, first: first(c.name), cls: c.grade || c.cls || "", school: c.school || "" }));   // the phone shows the grade; the laptop keeps its class label
    const kid = ctx.role === "student" ? { id: "me", name: ctx.name, first: first(ctx.name), cls: (kids[0] && kids[0].cls) || "", school: (kids[0] && kids[0].school) || "" } : kids[ctx.child || 0] || { name: "Your child", first: "your child", cls: "", school: "" };
    const grade = (/^(LKG|UKG|Grade \d+)/.exec(kid.cls) || [kid.cls || ""])[0];
    const school = kid.school || "your school";
    return {
      demo: !!ctx.demo, role: ctx.role, kids, kid,
      pn: esc(ctx.role === "student" ? ctx.parentName || "Your parent" : ctx.name), p: esc(first(ctx.role === "student" ? ctx.parentName || "Parent" : ctx.name)),
      cn: esc(kid.name), c: esc(kid.first), grade: esc(grade || "Your class"), school: esc(school.split(",")[0]), sch: esc(school),
      par: esc(ctx.parentName ? first(ctx.parentName) : "your parent"), teacher: esc(ctx.teacher || "your teacher"),
      // the artifact's photo of the sample child stays only for the sample family; everyone else gets their initial
      avatar: ctx.demo ? null : initialAvatar(kid.first || "S"),
    };
  }
  function initialAvatar(n) {
    const hue = [...n].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 360;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="hsl(${hue} 85% 72%)"/><stop offset="1" stop-color="hsl(${(hue + 40) % 360} 70% 52%)"/></linearGradient></defs><rect width="64" height="64" fill="url(#g)"/><text x="32" y="42" font-family="Plus Jakarta Sans,Arial,sans-serif" font-size="28" font-weight="800" text-anchor="middle" fill="#fff">${esc(n[0].toUpperCase())}</text></svg>`;
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  /* ---------- real data: the Skilido One learn service (same token and headers as portal.js) ---------- */
  const LEARN = (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && (() => { try { return sessionStorage.getItem("skilido.learnmock"); } catch { return null; } })() ? location.origin + "/staging/learn" : "https://qpcdaelthbydyldpetrx.supabase.co/functions/v1/learn")   /* localhost only: staging/learn-mock.mjs */;
  const token = () => { try { return localStorage.getItem("skilido.lt") || sessionStorage.getItem("skilido.lt") || ""; } catch { return ""; } };
  async function api(method, path, body) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 15000);
    try {
      const r = await fetch(LEARN + path, { method, signal: ctl.signal, headers: { ...(body ? { "content-type": "application/json" } : {}), "x-sk-learn": token() }, body: body ? JSON.stringify(body) : undefined });
      return { ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) };
    } catch { return { ok: false, status: 0, data: { message: navigator.onLine === false ? "You're offline. Check your connection and try again." : "We couldn't reach Skilido. Please try again." } }; }
    finally { clearTimeout(t); }
  }
  const byTime = (a, b) => new Date(a.startsAt) - new Date(b.startsAt);
  /* one shape for students and parents (a parent sees the picked child's learning) */
  async function loadLearn(ctx) {
    if (ctx.demo || ctx.introOnly || !token()) return null;
    const st = await api("GET", "/state"); if (!st.ok) return null;
    const s = st.data, role = s.me.role;
    const sessions = (s.sessions || []).filter((x) => x.phase === "live" || x.phase === "upcoming").sort(byTime);
    const base = { role, sessions, past: (s.sessions || []).filter((x) => x.phase === "past"), notes: s.notifications || [], at: s.serverTime };
    if (role === "parent") {
      const f = await api("GET", "/family"), kids = f.ok ? f.data.children || [] : [], k = kids[ctx.child || 0];
      if (!k) return { ...base, empty: true, courses: [], skills: [], tasks: [], certs: [], lessonsDone: 0, tasksDue: 0 };
      const courses = (k.courses || []).map((c, i) => ({ id: "c" + i, title: c.title, pct: c.pct, colour: c.colour, done: c.done, total: c.total, lessons: null }));
      const main = courses.find((c) => c.pct < 100) || courses[0];
      return { ...base, kid: k.id, courses, skills: k.skills || [], tasks: [], certs: Array.from({ length: k.certificates || 0 }), lessonsDone: k.lessonsDone || 0, tasksDue: k.tasksDue || 0, lastActive: k.lastActive,
        next: k.next ? { id: k.next.id, kind: k.next.kind, title: k.next.title, why: k.next.why, course: main ? main.title : "", pct: main ? main.pct : 0 } : null };
    }
    const g = s.me.grade;
    const courses = (s.courses || []).filter((c) => c.mine || c.done || c.pct > 0 || c.kind === "mandatory" || g == null || (g >= c.min_grade && g <= c.max_grade))
      .map((c) => ({ id: c.id, title: c.title, subtitle: c.subtitle, kind: c.kind, pct: c.pct, colour: c.colour, done: c.done, total: c.total, lessons: (c.lessons || []).map((l) => ({ id: l.id, title: l.title, unit: l.unit, minutes: l.minutes, state: l.state, accuracy: l.accuracy })) }));
    const lessonOf = (id) => { for (const c of courses) { const l = c.lessons.find((x) => x.id === id); if (l) return [l, c]; } return [null, null]; };
    const sug = (s.suggestions || []).find((x) => x.kind === "lesson"), started = courses.flatMap((c) => c.lessons.filter((l) => l.state === "started").map((l) => [l, c]));
    const [nl, nc] = started[0] || (sug ? lessonOf(sug.id) : [null, null]);
    return { ...base, courses, skills: s.skills || [], tasks: s.assignments || [], certs: s.certificates || [], suggestions: s.suggestions || [],
      lessonsDone: courses.reduce((a, c) => a + c.done, 0), tasksDue: (s.assignments || []).filter((a) => ["upcoming", "draft", "overdue"].includes(a.status)).length,
      next: nl ? { id: nl.id, kind: "lesson", title: nl.title, why: nl.state === "started" ? "Pick up where you left off" : (sug && sug.why) || "Next lesson", course: nc.title, pct: nc.pct, colour: nc.colour } : null };
  }

  /* the sign-in simulator in the artifact is replaced by the site's real flows */
  function bridge(ctx) {
    return {
      handOver: () => ctx.studentMode && ctx.studentMode(),
      parentCheck: () => ctx.signOut && ctx.signOut(),     // leaving Student mode asks for the parent's PIN at the door
      addChild: () => ctx.addChild && ctx.addChild(),
      role: () => {},
      signOut: () => ctx.signOut && ctx.signOut(),
      extraRows: () => "",
    };
  }

  async function mount(ctx) {
    const k = JSON.stringify([ctx.role, ctx.name, ctx.child || 0, (ctx.children || []).map((c) => c.id), !!ctx.smode]);
    if (host && key === k) return true;
    unmount();
    headOnce("m-fonts", link(FONTS));
    headOnce("m-props", link("m/m-props.css" + V));
    let css, sprites, polish;
    try { [, css, sprites, polish] = await prefetch(); } catch { return false; }
    key = k;
    host = document.createElement("div"); host.id = "m-host";
    const SR = host.attachShadow({ mode: "open" });
    SR.innerHTML = `<style>${css}</style><style>${polish}</style>${sprites}
      <div class="phone"><div class="app" id="app" data-v="foryou">
        <div class="sbar" id="sbar"></div>
        <div class="scr" id="root"></div>
        <div class="mini" id="mini"></div>
        <button class="cartbar" id="cartbar" data-a="push" data-v="cart"></button>
        <nav class="dock" id="dock" aria-label="App tabs"></nav>
        <div id="stack"></div>
        <div class="scrim" id="scrim" data-a="closeSheet"></div>
        <div class="sheet" id="sheet" role="dialog" aria-modal="true" aria-label="Details"></div>
        <div class="toast" id="toast" role="status" aria-live="polite"></div>
        <div class="intro" id="intro" hidden></div>
        <div class="homebar"></div>
      </div></div>`;
    document.body.appendChild(host);
    document.documentElement.classList.add("m-on");
    const K = account(ctx);
    const hub = () => need("m-hub", "SkilidoHub").then((H) => H.load(ctx)).catch(() => null);
    const [learnData, hubData] = await Promise.all([loadLearn(ctx).catch(() => null), ctx.demo || ctx.introOnly ? null : hub()]);
    const D = { learn: learnData, hub: hubData };
    ctx.hubAct = async (type, payload) => { try { const H = await need("m-hub", "SkilidoHub"); return await H.act(type, payload); } catch { return { ok: false, message: "We couldn't reach Skilido. Please try again." }; } };
    // a lesson opens full screen over the app, in the app's design; closing refreshes progress
    ctx.openLesson = (id) => openLesson(id, () => ctx.refresh(), ctx.siteLesson);
    // the app's own calls: read/write the learn service, then refresh the data in place and repaint
    ctx.api = api;
    ctx.refresh = async () => { const [l, h] = await Promise.all([loadLearn(ctx).catch(() => null), hub()]); if (l) D.learn = l; if (h) D.hub = h; if (app) { app.redraw(); app.chrome(); } return !!l; };
    app = window.__skilidoMobileCore(SR, K, D, bridge(ctx), ctx);
    app.setPersona(ctx.role === "student" ? "student" : "parent");
    return true;
  }
  function unmount() {
    if (!host) return;
    host.remove(); host = null; app = null; key = "";
    document.documentElement.classList.remove("m-on");
  }

  /* the artifact's hand-over between layers (.intro.out): the top layer fades and grows away while the next one is already underneath */
  const RMq = matchMedia("(prefers-reduced-motion: reduce)");
  function fadeAway(el, z = 80) {
    if (!el || !el.isConnected) return Promise.resolve();
    if (RMq.matches || !el.animate) { el.remove(); return Promise.resolve(); }
    el.style.zIndex = z; el.style.pointerEvents = "none";
    const a = el.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(1.04)" }], { duration: 400, easing: "cubic-bezier(.23,1,.32,1)", fill: "forwards" });
    return a.finished.catch(() => {}).then(() => el.remove());
  }
  const until = (test, ms) => new Promise((res) => { const t0 = Date.now(); (function tick() { if (test() || Date.now() - t0 > ms) return res(); requestAnimationFrame(tick); })(); });

  /* first visit on a phone: the artifact's splash and three welcome screens, then the real sign-in */
  async function intro(done) {
    let seen = false; try { seen = localStorage.getItem("skilido.m.intro") === "1"; } catch {}
    if (!MQ.matches) return done();
    need("m-signin", "SkilidoMobileSignIn").catch(() => {});   // ready before the welcome screens end
    try { await mount({ role: "parent", name: "", children: [], demo: true, introOnly: true, signIn: async () => {
      try { localStorage.setItem("skilido.m.intro", "1"); } catch {}
      const el = host; host = null; app = null; key = "";   // keep the welcome layer on top while sign-in mounts underneath
      done();
      await until(() => window.SkilidoMobileSignIn?.mounted?.(), 1500);
      fadeAway(el, 90).then(() => { if (!host) document.documentElement.classList.remove("m-on"); });
    } }); }
    catch { return done(); }
    if (!app) return done();
    app.showSplash();
    // returning visitors: the hero splash and Skilido animation every time, then straight to sign-in (the three welcome screens show once)
    if (seen) { let gone = false; const go = () => { if (gone || !app) return; gone = true; finish(); };
      const finish = async () => { const el = host; host = null; app = null; key = ""; done(); await until(() => window.SkilidoMobileSignIn?.mounted?.(), 1500); fadeAway(el, 90).then(() => { if (!host) document.documentElement.classList.remove("m-on"); }); };
      setTimeout(go, matchMedia("(prefers-reduced-motion: reduce)").matches ? 1400 : 6700); }
  }

  // crossing the phone/laptop line swaps the whole interface; the simplest correct thing is a fresh start
  MQ.addEventListener("change", () => { if (host || document.querySelector("#m-signin-host, #m-portal-host, #m-lesson") || document.documentElement.classList.contains("m-on")) location.reload(); else if (window.SkilidoMobile.onChange) window.SkilidoMobile.onChange(); });
  if (MQ.matches) setTimeout(() => prefetch().catch(() => {}), 0);

  /* Assessments, Books and the teacher screens (school.js) open above the phone app as full-screen layers */
  let schoolP = null;
  window.SkilidoSchoolOpen = (view, title) => { schoolP ||= new Promise((res, rej) => { if (window.SkilidoSchool) return res(window.SkilidoSchool); if (!document.querySelector("link[data-sx]")) { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "school.css?v=9"; l.dataset.sx = "1"; document.head.appendChild(l); } const s = document.createElement("script"); s.src = "school.js?v=10"; s.onload = () => res(window.SkilidoSchool); s.onerror = () => { schoolP = null; rej(new Error("school")); }; document.head.appendChild(s); }); return view ? schoolP.then((X) => X.screen(view, title)).catch(() => {}) : schoolP; };
  /* the Skill Passport (passport.js) opens the same way, in a full-screen layer, on the account's real data */
  let ppP = null;
  window.SkilidoPassportOpen = (student, title) => {
    ppP ||= new Promise((res, rej) => { if (window.SkilidoPassport) return res(); if (!document.querySelector("link[data-pp]")) { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "passport.css?v=9"; l.dataset.pp = "1"; document.head.appendChild(l); } const s = document.createElement("script"); s.src = "passport.js?v=7"; s.onload = res; s.onerror = () => { ppP = null; rej(new Error("passport")); }; document.head.appendChild(s); });
    return Promise.all([ppP, window.SkilidoSchoolOpen(null)]).then(() => {
      const X = window.SkilidoSchool; if (!X) return;
      X._.LAYERS._pp = async (L) => { L.title(title || "Skill Passport"); L.body.innerHTML = `<div class="sx-ws wide"><div class="spx" data-spx-student="${String(L.arg || "").replace(/[^\w-]/g, "")}"></div></div>`; window.SkilidoPassport.mount(L.body.querySelector(".spx"), { api, student: L.arg || "", toast: X._.toast }); };
      X.open("_pp", student || "");
    }).catch(() => {});
  };
  window.SkilidoMobile = { wanted: () => MQ.matches, mount, unmount, intro, mounted: () => !!host, app: () => app, load: need, openLesson: (id, after) => openLesson(id, after || (() => window.SkilidoMobilePortal?.refresh?.())), fadeAway };
})();
