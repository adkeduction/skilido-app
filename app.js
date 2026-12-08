/* Skilido One · demo build
 * Flow: every visit starts at the Skilido sign-in. After sign-in, the dashboard opens.
 * Products inside Skilido (designed demo pages): Learn (3L ecosystem), Ayati Academy, Skill Passport, LifeLab.
 * Platforms open their own landing pages directly, no role screens (checked live on 2026-11-21):
 *   FLY https://fly.skilido.com/ · FLY Bazaar https://fly.skilido.com/bazaar
 *   Spotlight https://spotlight.skilido.com/ · Icons Family Club https://club.skilido.com/
 * Demo sign-in only: credentials are checked in the browser and nothing is sent anywhere.
 */
(() => {
  "use strict";
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const root = document.getElementById("root");
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const ic = (id, cls = "ic") => `<svg class="${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;

  /* ================= demo account ================= */
  const KEY = "skilido.one";
  const DEMO_LOGIN = { id: "demo@skilido.com", phone: "9848012345", pw: "Skilido@2026" };
  const DEMO = { id: "sample family", name: "Neha", full: "Neha Sharma", child: "Dharshit", ctx: "Dharshit · Grade 6 · Accord School" };

  /* ================= products and platforms ================= */
  const PRODUCTS = {
    learn: { name: "Learn", sub: "The 3L learning ecosystem", icon: "book", c: "#0A84FF", d: "#0040A8", t: "#EAF4FF",
      tabs: [["overview", "Overview", "grid"], ["stories", "Stories", "mask"], ["leap", "LEAP", "rocket"], ["assess", "Assessments", "checkbox"], ["home", "Home tasks", "home"]] },
    ayati: { name: "Ayati Academy", sub: "Training and certification", icon: "cap", c: "#7C3AED", d: "#43108F", t: "#F3EDFF",
      tabs: [["overview", "Overview", "grid"], ["programs", "Courses", "award"], ["modules", "Modules", "book"], ["live", "Live", "video"], ["certificates", "Certificates", "idcard"]] },
    passport: { name: "Skill Passport", sub: "Verified growth for life", icon: "idcard", c: "#2563EB", d: "#1E3A8A", t: "#EAF1FF",
      tabs: [["overview", "Overview", "grid"], ["skills", "My skills", "chart"], ["timeline", "Evidence", "video"], ["journey", "Growth journey", "trend"], ["recs", "Recommendations", "bulb"], ["badges", "Badges", "award"]] },
    lifelab: { name: "LifeLab", sub: "Real problems, solved by children", icon: "bulb", c: "#F59E0B", d: "#A15C00", t: "#FFF6E3",
      tabs: [["challenges", "My challenges", "bulb"], ["open", "Open", "search"], ["post", "Post", "plus"]] },
  };
  const PLATFORMS = {
    fly: { name: "FLY", sub: "Venture Lab for young founders", icon: "rocket", c: "#F04E23", d: "#9A2A0C", url: "https://fly.skilido.com/" },
    bazaar: { name: "FLY Bazaar", sub: "Products made by kids", icon: "store", c: "#F59E0B", d: "#8A5200", url: "https://fly.skilido.com/bazaar" },
    spotlight: { name: "Spotlight", sub: "The national talent stage", icon: "mic", c: "#C026D3", d: "#6B0F78", url: "https://spotlight.skilido.com/" },
    club: { name: "Family Club", sub: "Icons Family Club", icon: "users", c: "#4F46E5", d: "#27238A", url: "https://club.skilido.com/" },
  };
  const P_ORDER = ["learn", "ayati", "passport"];
  const X_ORDER = ["fly", "bazaar", "spotlight", "club"];
  const CAT_OF = { learn: ["learning"], ayati: ["learning", "skills"], passport: ["skills"], lifelab: ["learning", "events"],
    fly: ["platforms"], bazaar: ["platforms"], spotlight: ["platforms", "events"], club: ["platforms", "events"], upcoming: ["events"] };
  const CATS = [["all", "All"], ["learning", "Learning"], ["skills", "Skills"], ["platforms", "Platforms"], ["events", "Events"]];
  const SKILLS = [["Communication", 3, 2], ["Confidence", 4, 3], ["Critical Thinking", 3, null], ["Problem-Solving", 2, null]];
  const INDEX = [
    ["The Clever Crow", "Learn · 3L story 6", "#/learn/stories"], ["The 3L method", "Learn · Listen, Understand, Become, Speak, Reflect", "#/learn/overview"],
    ["StoryBox tools", "Learn · 10 hands-on tools", "#/learn/overview"], ["Picking the best problem", "Learn · LEAP lesson", "#/learn/leap"],
    ["Rehearse together", "Learn · at home", "#/learn/home"], ["Self-assessment quizzes", "Learn · Assessments", "#/learn/assess"], ["Practice activities", "Learn · Assessments", "#/learn/assess"], ["Skill Champion certification", "Ayati Academy · 3 of 5 modules", "#/ayati/overview"],
    ["3L Facilitation", "Ayati Academy · track", "#/ayati/programs"], ["Assessing with the rubric", "Ayati Academy · module 4", "#/ayati/modules"],
    ["Coaching shy speakers in class", "Ayati Academy · teacher workshop, today 7 PM", "#/ayati/live"], ["Certificates", "Ayati Academy", "#/ayati/certificates"],
    ["Confidence", "Skill Passport · Level 4", "#/passport/skills"], ["Badges", "Skill Passport", "#/passport/badges"],
   
    ["FLY", "Opens fly.skilido.com", "ext:fly"], ["FLY Bazaar", "Opens fly.skilido.com/bazaar", "ext:bazaar"],
    ["Spotlight", "Opens spotlight.skilido.com", "ext:spotlight"], ["Family Club", "Opens club.skilido.com", "ext:club"],
  ];
  /* What each signed-in role sees (from the Skilido One app). Pages outside the list redirect; the learning service also refuses other roles' data. */
  const ROLE = {
    parent: { home: "#/home", nav: ["home", "learn", "bazaar", "club"], pages: ["home", "learn", "passport", "p"], hide: ["fly", "ayati", "lifelab"] },   // Growth (learn) holds Learn + Skill Passport + Icons Club; My School lives in the Club   // parents shop FLY Bazaar; FLY itself is the child's
    student: { home: "#/home", nav: ["home", "learn", "fly", "passport"], pages: ["home", "learn", "passport", "p"], hide: ["ayati", "club", "lifelab"] },   // Icons Family Club is the parent's membership
    teacher: { home: "#/ayati", nav: ["ayati"], pages: ["ayati", "p"], hide: ["fly", "bazaar", "club", "learn", "passport", "lifelab", "spotlight"] },
  };
  /* Learn (students, parents) and Ayati Academy (teachers) show the account's real learning, in sections chosen for each role. */
  const LTABS = {
    student: { learn: [["overview", "My courses", "book"], ["assess", "Assessments", "checkbox"], ["books", "Books", "library"], ["tasks", "Tasks", "file"], ["live", "Live sessions", "video"]], passport: [["progress", "My progress", "trend"]] },
    parent: { learn: [["overview", "My children", "users"], ["add", "Add a child", "plus"]] },
    teacher: { ayati: [["overview", "My training", "cap"], ["teach", "Classroom", "book"], ["classwork", "My students", "users"]] },
  };
  /* Sections inside a tab: a short row of chips under the tab bar. Teachers get three tabs; the rest lives here. */
  const SUBS = { teacher: { ayati: {
    overview: [["overview", "Training", "cap"], ["tasks", "Assignments", "file"], ["live", "Workshops", "video"], ["resources", "Resources", "folder"], ["progress", "Certificates", "award"]],
    classwork: [["classwork", "Assign and track", "users"], ["review", "Mark work", "checkbox"]] } } };
  const subsOf = (k) => { if (!ME) return null; if (k === "learn" && isParent()) return { learning: [["learning", "Learning", "book"], ["passport", "Skill Passport", "idcard"]], club: [["club", "Icons Club", "users"], ...(ME.learn ? [["add", "Add a child", "plus"]] : [])] }; return (ME.learn && SUBS[ME.role] && SUBS[ME.role][k]) || null; };
  const topTab = (k, tab) => { const S2 = subsOf(k); if (S2) for (const t in S2) if (S2[t].some((x) => x[0] === tab)) return t; return tab; };
  const subNav = (k, tab) => { const S2 = subsOf(k), list = S2 && S2[topTab(k, tab)]; return list ? `<nav class="subnav" aria-label="Sections">${list.map(([t, l, i]) => `<a href="#/${k}/${t}" ${t === tab ? 'aria-current="page"' : ""}>${ic(i)}<span>${l}</span></a>`).join("")}</nav>` : ""; };
  const isParent = () => !!ME && (!ME.learn || ME.role === "parent");
  const GROWTH_TABS = [["overview", "Overview", "trend"], ["learning", "Learning", "book"], ["club", "Family", "users"]];   // three tabs; Skill Passport sits with Learning, Add a child with Family
  const realPane = (k) => !!(ME && ME.learn && LTABS[ME.role] && LTABS[ME.role][k]) && !(k === "learn" && isParent());
  const tabsOf = (k) => (k === "learn" && isParent() ? GROWTH_TABS : realPane(k) ? LTABS[ME.role][k] : PRODUCTS[k].tabs);
  const PORTAL_TABS = { kids: ["Children", "users", "#/p/kids"], lessons: ["My lessons", "play", "#/p/learn"], training: ["My training", "award", "#/p/learn"], assign: ["Assignments", "checkbox", "#/p/tasks"] };
  const roleOf = () => (ME && ME.learn && ROLE[ME.role]) || null;
  const NAV = [["home", "Home", "home"], ["learn", "Learn", "book"], ["ayati", "Ayati", "cap"], ["passport", "Passport", "idcard"]];

  document.fonts?.ready.then(() => {
    if (cur.view && cur.view !== "login") { setNav(navKey(cur), false); if (cur.view === "product") setTabs(cur.tab, false); }
  });

  /* ================= session ================= */
  let S = null;   // set only after the identity service confirms the session
  let cur = { view: null };
  const done = new Set();   // home activities marked done (demo state)

  /* ================= transitions (View Transitions API, progressive) ================= */
  const canVT = () => !!document.startViewTransition && !reduce.matches && !document.hidden;
  function vt(update, dir) {
    if (!canVT()) { update(); return Promise.resolve(); }
    document.documentElement.dataset.dir = dir || "fade";
    let ran = false;
    const once = () => { if (ran) return; ran = true; update(); };
    setTimeout(once, 600);   // background tabs may not paint; never leave the screen stuck
    const t = document.startViewTransition(once);
    t.ready.catch(() => {}); t.updateCallbackDone.catch(() => {});
    return t.finished.catch(() => {}).finally(() => { delete document.documentElement.dataset.dir; });
  }
  const clearNames = () => $$("[style*='view-transition-name']").forEach((e) => (e.style.viewTransitionName = ""));

  /* ================= router ================= */
  function parse() {
    if (!S) return { view: "login" };
    const p = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
    if (p[0] === "p" && ME && ME.learn && ME.role !== "admin") { const base = ME.role === "teacher" ? "ayati" : "learn", v = p[1] || "home";
      if (v === "lesson" && p[2]) return { view: "lesson", p: base, id: decodeURIComponent(p[2]) };
      if ((v === "course" || v === "task") && p[2]) return { view: "product", p: base, tab: v === "task" ? "tasks" : "overview", study: v, id: decodeURIComponent(p[2]) };
      const SXR = { lab: ["passport", "progress"], assess: ["learn", "assess"], books: ["learn", "books"], teach: ["ayati", "teach"], classwork: ["ayati", "classwork"], review: ["ayati", "review"] }[v];
      if (SXR && LTABS[ME.role] && LTABS[ME.role][SXR[0]]) return { view: "product", p: SXR[0], tab: SXR[1] };
      if (v === "growth" && ME.role === "student") return { view: "product", p: "passport", tab: "progress" };
      if (v === "passport") {   // one student's Skill Passport: parents open it inside Growth for that child, teachers inside My students
        const sid = decodeURIComponent(p[2] || "");
        if (ME.role === "student" || !sid) return { view: "product", p: ME.role === "student" ? "passport" : base, tab: ME.role === "student" ? "progress" : "overview" };
        if (ME.role === "parent") { const i = ME.person.children.findIndex((c) => c.id === sid); if (i >= 0) childIx = i; return { view: "product", p: "learn", tab: "passport" }; }
        return { view: "product", p: base, tab: "classwork", study: "passport", id: sid }; }
      return { view: "product", p: base, tab: { home: "overview", learn: "overview", kids: "overview", tasks: "tasks", live: "live", growth: "progress", resources: "resources", addchild: "add" }[v] || "overview" }; }
    if (p[0] === "lifelab") { setTimeout(() => { history.replaceState(null, "", "#/home"); render(); }, 0); return { view: "none" }; }   // Life Lab is retired
    const R = roleOf(), want = p[0] || "home";
    if (R && !R.pages.includes(want)) { if (want !== "home" || R.home !== "#/home") { const h = R.home; setTimeout(() => { history.replaceState(null, "", h); render(); if (want !== "home") toast("That page isn't part of your account."); }, 0); return { view: "none" }; } }
    if (isParent() && (p[0] === "school" || p[0] === "passport")) { const to = p[0] === "school" ? "#/home" : "#/learn/passport"; setTimeout(() => { history.replaceState(null, "", to); render(); }, 0); return { view: "none" }; }   // parents: Skill Passport is inside Growth; My School is in Icons Club
    if (p[0] === "school") return can("mySchool") ? { view: "school" } : { view: "home", denied: true };
    if (PRODUCTS[p[0]]) { const S2 = subsOf(p[0]), tabs = [...tabsOf(p[0]).map((t) => t[0]), ...(S2 ? Object.values(S2).flat().map((t) => t[0]) : [])]; return { view: "product", p: p[0], tab: tabs.includes(p[1]) ? p[1] : tabs[0] }; }
    return { view: "home" };
  }
  /* ================= phones: the Skilido One app (m/m.js) for parents and students ================= */
  // Teachers and administrators keep their portals; a few pages that have no app screen yet still open in the site.
  let introShown = false, siteFallback = false, signinFallback = false;
  const SITE_ONLY = /^#\/(learn\/add|p\/lesson\/|p\/addchild)/;   // pages a phone opens in the site only if its app screen fails to load
  const mobileFamily = () => !!(!siteFallback && window.SkilidoMobile?.wanted() && S && ME && !SITE_ONLY.test(location.hash) && ["parent", "student"].includes(ME.learn ? ME.role : "parent"));
  // teachers and administrators on phones: the artifact's portal screens (m/m-portal.js) on their real data
  const mobileStaff = () => !!(window.SkilidoMobile?.wanted() && ME?.learn && ["teacher", "admin"].includes(ME.role) && !SITE_ONLY.test(location.hash));
  let staffHost = null;
  async function mountStaff() {
    if (staffHost) return true;
    cur = { view: "mobile" }; root.innerHTML = "";
    try {
      const Pm = await window.SkilidoMobile.load("m-portal", "SkilidoMobilePortal");
      staffHost = document.body.appendChild(Object.assign(document.createElement("div"), { id: "m-portal-host" }));
      const ok = await Pm.mount(staffHost, { signOut: () => { unmountStaff(); signOut(); }, openLesson: (id) => window.SkilidoMobile.openLesson ? window.SkilidoMobile.openLesson(id) : go("#/p/lesson/" + encodeURIComponent(id)) });
      if (!ok) { unmountStaff(); siteFallback = true; cur = { view: null }; render(true); }
      settleSignin();
      return ok;
    } catch { unmountStaff(); siteFallback = true; cur = { view: null }; toast("We couldn't open the app view, so the full site is shown."); render(true); return false; }
  }
  // after a phone sign-in the sign-in layer waits on top; once the next view is ready it fades away as in the artifact
  function settleSignin(fade = true) {
    const h = document.getElementById("m-signin-host"); if (!h) return;
    const gone = () => { try { window.SkilidoMobileSignIn?.unmount(); } catch {} h.remove(); };
    if (fade && h.parentNode === document.body && window.SkilidoMobile?.fadeAway) window.SkilidoMobile.fadeAway(h, 70).then(gone); else gone();
  }
  function unmountStaff() { if (!staffHost) return; try { window.SkilidoMobilePortal?.unmount(); } catch {} staffHost.remove(); staffHost = null; }
  function mountMobile() {
    const p = ME.person, student = ME.learn && ME.role === "student";
    cur = { view: "mobile" }; root.innerHTML = "";
    window.SkilidoMobile.mount({
      role: student ? "student" : "parent", name: p.name, children: p.children, child: childIx, smode: !!ME.smode,
      demo: !!ME.demo && !ME.learn, teacher: p.teacher || "",
      signOut: () => signOut(),
      studentMode: async () => { const k = p.children[childIx]; if (!k || !ME.learn) return toast("Student mode opens once your child's account is connected."); try { const P = await loadPortal(); await P.studentMode(k.id); } catch { toast("We couldn't open Student mode. Please try again."); } },
      addChild: async () => {
        try { const Si = await window.SkilidoMobile.load("m-signin", "SkilidoMobileSignIn"), h = document.body.appendChild(Object.assign(document.createElement("div"), { className: "m-layer" }));
          Si.mount(h, { mode: "addchild", toast, onCancel: () => { Si.unmount(); h.remove(); },
            onDone: ({ children }) => { Si.unmount(); h.remove(); ME.person.children = children.map((k) => ({ id: k.id, name: k.name, kind: "fly", cls: k.cls || k.gradeName || "", grade: k.gradeName || "", school: k.school || "Skilido" })); adopt(ME); window.SkilidoMobile.unmount(); mountMobile(); toast("Child added"); } }); }
        catch { go("#/learn/add"); }
      },
      siteLesson: (id) => go("#/p/lesson/" + encodeURIComponent(id)),
      pickChild: (i) => { if (i === childIx || !p.children[i]) return; childIx = i; adopt(ME); mountMobile(); },
    }).then((ok) => { settleSignin(); if (!ok) { cur = { view: null }; toast("We couldn't open the app view, so the full site is shown."); window.SkilidoMobile.unmount(); siteFallback = true; render(true); } });
  }
  const navKey = (c) => (c.view === "product" || c.view === "lesson" ? c.p : c.view);
  const go = (h) => { if (location.hash !== h) location.hash = h; else render(); };
  addEventListener("hashchange", () => render());

  function render(first = false) {
    if (inPortal) return;
    // #/x/<world>: FLY, FLY Bazaar, Icons Club or Spotlight, running in place (eco.js). Any other route closes the layer.
    const xw = S && window.SkilidoEco ? /^#\/x\/([a-z]+)/.exec(location.hash) : null;
    if (xw) {
      ecoUser();
      if ($(".shell") || window.SkilidoMobile?.mounted()) { if (!window.SkilidoEco.route()) history.replaceState(null, "", (roleOf() || { home: "#/home" }).home); return; }
      history.replaceState(null, "", (roleOf() || { home: "#/home" }).home); render(first); if (!window.SkilidoMobile?.wanted()) setTimeout(() => window.SkilidoEco.open(xw[1]), 0); return;
    }
    window.SkilidoEco?.route();
    const next = parse(), prev = cur; if (next.view === "none") return;
    if (next.view !== "login" && !siteFallback && mobileStaff()) { mountStaff(); return; }
    if (next.view !== "login" && mobileFamily()) { mountMobile(); return; }
    window.SkilidoMobile?.unmount(); unmountStaff(); if (next.view !== "login") settleSignin(false);
    if (next.view === "login") {
      if (location.hash !== "#/login") history.replaceState(null, "", "#/login");
      if (!introShown && window.SkilidoMobile?.wanted()) { introShown = true; window.SkilidoMobile.intro(() => render(true)); return; }
      // phones: the same sign-in (door.js) in the artifact's full-screen design; laptops keep loginHTML below
      if (window.SkilidoMobile?.wanted() && !signinFallback) {
        root.innerHTML = '<div id="m-signin-host"></div>'; document.title = "Sign in · Skilido"; cur = next;
        window.SkilidoMobile.load("m-signin", "SkilidoMobileSignIn").then((Si) => Si.mount($("#m-signin-host"), { mode: "signin", toast, onDone: (start) => { const h = $("#m-signin-host"); if (h) { document.body.appendChild(h); h.style.cssText = "position:fixed;inset:0;z-index:70"; setTimeout(() => settleSignin(), 12000); } openSite(start); } }))
          .catch(() => { signinFallback = true; render(true); });
        return;
      }
      const u = () => { root.innerHTML = loginHTML(); bindLogin(); document.title = "Sign in · Skilido"; cur = next; };
      first ? u() : vt(u, "fade"); return;
    }
    // tab change inside a product page
    if (prev.view === "product" && next.view === "product" && prev.p === next.p) {
      if (prev.tab === next.tab && prev.study === next.study && prev.id === next.id) return;
      // swap the section at once with a short fade (a view transition here stacked with the reveal and left a blank gap)
      const pane = $("#pane");
      pane.innerHTML = personalise(paneHTML(next.p, next.tab, next.study, next.id)); postPane(pane, next.p);
      setTabs(next.tab);
      const ln = $(".lnav"); if (ln && scrollY > ln.offsetTop) scrollTo({ top: ln.offsetTop, behavior: "instant" });
      enhance(pane);
      pane.classList.toggle("pane-in", false); void pane.offsetWidth; pane.classList.toggle("pane-in", true);
      document.title = `${next.p === "learn" && isParent() ? "Growth" : PRODUCTS[next.p].name} · Skilido`;
      cur = next;
      return;
    }
    const opening = prev.view === "home" && next.view === "product";
    const closing = prev.view === "product" && next.view === "home";
    if (opening) { const a = $(`[data-p="${next.p}"] .pc-art`); if (a) a.style.viewTransitionName = "hero"; }
    if (closing) { const a = $(".phx-art"); if (a) a.style.viewTransitionName = "hero"; }
    const update = () => {
      clearNames();
      if (!$(".shell")) { root.innerHTML = shellHTML(); bindShell(); }
      const screen = $("#screen");
      screen.innerHTML = next.view === "lesson" ? "" : personalise(next.view === "home" ? homeHTML() : next.view === "school" ? schoolHTML() : productHTML(next.p, next.tab, next.study, next.id));
      if (next.view === "lesson") window.SkilidoPortal.lesson(next.id); else if (next.view === "product") postPane($("#pane"), next.p);
      if (false) {   // the blue "your account" strip is removed; the hero button now opens the right lesson const t = ME.role === "teacher", first = screen.firstElementChild;
        const strip = `<a class="x-hero sk-live rv" href="${t ? "#/ayati" : "#/learn"}" style="--c:${t ? "#4C1D95" : "#1D4ED8"}"><span class="x-hero-art">${ic(t ? "cap" : "book")}</span><span class="x-t"><small>${t ? "Ayati Academy · your account" : "Skilido Learn · your account"}</small><b>${ME.role === "parent" ? "Your children's lessons and progress" : "Your lessons, saved as you go"}</b><em>Interactive lessons with quizzes, videos and activities. Progress is saved to this account.</em></span><span class="x-cta">${ic("play")}Open</span></a>`;
        if (first) first.insertAdjacentHTML("afterend", strip); }
      { const R = roleOf(); if (R) $$("a[href]", screen).forEach((el) => { const h = el.getAttribute("href"), m = /^#\/([a-z]+)/.exec(h); if ((m && m[1] !== "p" && !R.pages.includes(m[1])) || (R.hide.includes("fly") && /fly\.skilido\.com(?!\/bazaar)/.test(h)) || (R.hide.includes("bazaar") && /fly\.skilido\.com\/bazaar/.test(h)) || (R.hide.includes("club") && /club\.skilido\.com/.test(h))) el.style.display = "none"; }); }
      next.view === "home" ? bindHome() : next.view === "product" && bindProduct(next.p, next.tab);
      setNav(navKey(next));
      document.title = next.view === "home" ? "Skilido" : next.view === "school" ? "My School · Skilido" : `${next.p === "learn" && isParent() ? "Growth" : PRODUCTS[next.p].name} · Skilido`;
      if (next.denied) { history.replaceState(null, "", "#/home"); toast("My School is available to verified partner-school families."); }
      if (opening) { const a = $(".phx-art"); if (a) a.style.viewTransitionName = "hero"; }
      if (closing) { const a = $(`[data-p="${prev.p}"] .pc-art`); if (a) { a.style.viewTransitionName = "hero"; a.closest("a").scrollIntoView({ block: "center" }); } }
      else scrollTo({ top: 0, behavior: "instant" });
      enhance(screen);
      cur = next;
      requestAnimationFrame(() => $("h1", screen)?.focus({ preventScroll: true }));
    };
    if (first) update(); else vt(update, opening ? "open" : closing ? "close" : "fade").then(clearNames);
  }

  /* ================= API client: one place for timeouts, retries, CSRF and session expiry ================= */
  // The real backend is opt-in for now (?backend=1) because no SMS provider is connected: only test numbers can sign in.
  const BACKEND = (() => { try { const q = new URLSearchParams(location.search).get("backend"); if (q === "1") sessionStorage.setItem("skilido.backend", "1"); if (q === "0") sessionStorage.setItem("skilido.backend", ""); return sessionStorage.getItem("skilido.backend") === "1" ? "https://qpcdaelthbydyldpetrx.supabase.co/functions/v1/identity" : ""; } catch { return ""; } })();
  const TK = "skilido.tk";
  const tokenGet = () => { try { return localStorage.getItem(TK) || sessionStorage.getItem(TK) || ""; } catch { return ""; } };
  const tokenSet = (v, keep) => { try { localStorage.setItem(TK, ""); sessionStorage.setItem(TK, ""); if (v) (keep ? localStorage : sessionStorage).setItem(TK, v); } catch {} };
  const TESTING = !!BACKEND || location.hostname === "localhost" || location.hostname === "127.0.0.1";
  /* learning portal (students, teachers, administrators): its own script, loaded only when needed */
  let portalP = null, inPortal = false;
  const loadPortal = () => (portalP ||= new Promise((res, rej) => { const s = document.createElement("script"); s.src = "portal.js?v=263"; s.onload = () => res(window.SkilidoPortal); s.onerror = () => { portalP = null; rej(new Error("portal")); }; document.head.appendChild(s); }));
  async function enterPortal(start) {
    try { const P = await loadPortal(); inPortal = true; if (start) history.replaceState(null, "", start);
      const leave = ME && ME.learn ? () => { inPortal = false; cur = { view: null }; root.innerHTML = ""; render(true); } : null;
      const ok = await P.mount(root, () => { inPortal = false; cur = { view: null }; if (ME && ME.learn) { ME = null; S = null; childIx = 0; } root.innerHTML = ""; history.replaceState(null, "", "#/login"); render(true); }, leave); settleSignin(); if (!ok) inPortal = false; return ok; }
    catch { inPortal = false; toast("We couldn't open the learning portal. Please try again."); return false; }
  }
  /* After a Skilido One sign-in, open the full Skilido site (Home, My School, Learn, Ayati Academy, Skill Passport, LifeLab) for that person.
     The designed pages keep their sample content; names, children and classes come from the account. Real lessons open from the site. */
  async function siteFromLearn() {
    let w = null; try { const P = await loadPortal(); w = await P.whoami(); } catch {}
    if (!w) return false;
    const m = w.me, gname = (g) => (g === -1 ? "LKG" : g === 0 ? "UKG" : g != null ? `Grade ${g}` : ""), self = { id: m.id || "me", name: m.name, kind: "fly", cls: [gname(m.grade), m.classCode && m.classCode !== "SKLDEM" ? m.classCode : ""].filter(Boolean).join(" ") || "Skilido", school: m.school || "Accord School" };
    const children = m.role === "parent" ? (w.family || []).map((k) => ({ id: k.id, name: k.name, kind: "fly", cls: k.cls || k.gradeName || "", grade: k.gradeName || "", school: k.school || "Skilido" })) : m.role === "student" ? [self] : [{ ...DEMO_ME.person.children[0] }];
    if (m.role !== "admin") { const P = window.SkilidoPortal; P.embed({ root,
      exit: () => { ME = null; S = null; childIx = 0; cur = { view: null }; root.innerHTML = ""; history.replaceState(null, "", "#/login"); render(true); },
      rerender: () => { if (cur.view === "product") return repaintPane(); cur = { view: null }; render(true); },
      switched: async () => { await siteFromLearn(); root.innerHTML = ""; cur = { view: null }; history.replaceState(null, "", "#/home"); render(true); } }); }
    adopt({ ...DEMO_ME, learn: true, role: m.role, smode: !!w.smode, contact: m.mobile || m.email || "", person: { ...DEMO_ME.person, id: m.id || "me", name: m.name, children: children.length ? children : [{ ...DEMO_ME.person.children[0] }] } });
    return true;
  }
  async function openSite(start) {
    if (await siteFromLearn()) { if (!siteFallback && mobileStaff()) { await mountStaff(); return true; } const here = /^#\/(home|school|learn|ayati|passport|p)(\/|$)/.test(location.hash) && location.hash !== "#/p/home" ? location.hash : null, r = ME.role === "admin" ? null : here || (ME.role === "teacher" ? "#/ayati" : "#/home"); if (!r) return enterPortal("#/p/home"); cur = { view: null }; root.innerHTML = ""; history.replaceState(null, "", r); render(true); return true; }
    return enterPortal(start);
  }
  const hasPortalSession = () => { try { return !!(localStorage.getItem("skilido.lt") || sessionStorage.getItem("skilido.lt")); } catch { return false; } };
  async function fillDemos(role) {
    const box = $("#ob-demos"); if (!box) return; box.innerHTML = `<h3>Demo accounts</h3><p class="fine">Loading…</p>`;
    let P, list = null; try { P = await loadPortal(); list = await P.accounts(); } catch {}
    if (!$("#ob-demos")) return; if (!list) { box.innerHTML = `<h3>Demo accounts</h3><p class="fine">${ic("shield")}The demo accounts could not be loaded. Check your connection.</p>`; return; }
    list = list.filter((a) => !role || a.role === role);
    box.innerHTML = `<h3>Or use a demo ${role === "admin" ? "administrator" : role || "account"}</h3>${list.map((a) => `<button type="button" class="ob-demo" data-demo="${esc(a.email)}"><span class="av">${esc(a.name.replace(/^(Ms\.|Mr\.|Dr\.)\s*/, "")[0])}</span><span><b>${esc(a.stage)} ${a.role === "admin" ? "" : esc(a.role)} · ${esc(a.name)}</b><small>${esc(a.email)}</small></span>${ic("chev")}</button>`).join("")}<p class="fine">${ic("shield")}Sample people with saved progress. Password for each: Skilido@2026</p>`;
    $$("[data-demo]", box).forEach((b) => b.addEventListener("click", async () => { $$("[data-demo]", box).forEach((x) => (x.disabled = true)); const r = await P.login(b.dataset.demo, "Skilido@2026", false); if (!r.ok) { $$("[data-demo]", box).forEach((x) => (x.disabled = false)); return toast(r.data.message || "Sign-in failed. Please try again."); } F = null; await enterPortal("#/p/home"); }));
  }
  const API = { csrf: "", live: null };
  async function api(method, path, body, tries = method === "GET" ? 2 : 1) {
    for (let n = 0; n < tries; n++) {
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 9000);
      try {
        const tk = BACKEND ? tokenGet() : "";
        const r = await fetch(BACKEND ? BACKEND + path.replace(/^\/api/, "") : path, { method, credentials: BACKEND ? "omit" : "same-origin", signal: ctl.signal, headers: { ...(method === "POST" ? { "content-type": "application/json" } : {}), ...(API.csrf ? { "x-csrf": API.csrf } : {}), ...(tk ? { "x-sk-session": tk } : {}) }, body: method === "POST" ? JSON.stringify(body || {}) : undefined });
        const isJson = /json/.test(r.headers.get("content-type") || ""), j = isJson ? await r.json().catch(() => null) : null;
        if (!isJson && r.status !== 304) return { ok: false, status: 0, data: { error: "no_service", message: "The sign-in service is not connected here." } };
        const v = j && (j.csrf ? j : j.me); if (v && v.csrf) API.csrf = v.csrf;
        if (j && j.token) tokenSet(j.token, !!(F && F.keep));
        if (r.status === 401 && j && j.error === "signed_out" && ME && ME.stage === "done" && !ME.demo) expired();
        return { ok: r.ok, status: r.status, data: j };
      } catch {
        if (n + 1 < tries) { await new Promise((res) => setTimeout(res, 400)); continue; }
        return { ok: false, status: 0, data: { error: "network", message: navigator.onLine === false ? "You're offline. Check your connection and try again." : "We couldn't reach Skilido. Please try again." } };
      } finally { clearTimeout(timer); }
    }
  }
  async function signOut() { if (ME.learn) { const sm = ME.smode; try { const P = await loadPortal(); await P.logout(); } catch {} if (!sm && window.SkilidoDoor) window.SkilidoDoor.clearRemembered(); } else if (!ME.demo) { await api("POST", "/api/logout"); tokenSet(""); } try { sessionStorage.setItem(KEY, ""); localStorage.setItem(KEY, ""); } catch {} ME = null; S = null; API.csrf = ""; childIx = 0; done.clear(); Object.keys(PP).forEach((k) => delete PP[k]); Object.keys(SCHOOL).forEach((k) => delete SCHOOL[k]); toast("You're signed out."); go("#/login"); }
  function expired() { tokenSet(""); ME = null; S = null; done.clear(); toast("Your session ended. Please sign in again."); go("#/login"); }

  /* ================= who is signed in (comes from the server, never from the browser) ================= */
  const DEMO_ME = { demo: true, stage: "done", contact: "demo", found: [], person: { id: "demo", name: "Neha Sharma", ecosystem: "b2b", children: [{ id: "d1", name: "Dharshit", kind: "fly", cls: "Grade 6 A", school: "Accord School" }], links: [{ sys: "fly", role: "guardian" }, { sys: "club", role: "parent" }], reviews: 0 }, entitlements: { fly: true, club: true, passport: true, mySchool: true, flyScope: "school" } };
  let ME = null, childIx = 0;
  const kid = () => (ME && ME.person && ME.person.children[childIx]) || null;
  const can = (k) => !!(ME && ME.entitlements && ME.entitlements[k]);
  function adopt(view) {
    ME = view; S = view && view.stage === "done" ? { user: view.person.id } : null;
    if (!S) return;
    const p = view.person, c = kid() || { name: p.name, cls: "" };
    if (childIx >= p.children.length) childIx = 0;
    Object.assign(DEMO, { id: view.contact, name: p.name.replace(/^(Ms\.|Mr\.|Dr\.)\s*/, "").split(" ")[0] || "there", full: p.name || "Skilido family", child: c.name.split(" ")[0], childFull: c.name, grade: c.cls || "", school: c.school || "", ctx: [c.name, c.cls, c.school].filter(Boolean).join(" · ") });
    ecoUser();
  }
  // sample copy in the designed pages names the sample child; show the signed-in child's details instead
  const personalise = (html) => !ME || (ME.demo && !ME.learn) || !kid() || html.includes('class="pt-embed') ? html : html.replaceAll("Dharshit Sharma", esc(DEMO.childFull)).replace(/\bDharshit\b/g, esc(DEMO.child)).replaceAll("Grade 5 · Accord School, Tirupati", esc([DEMO.grade, DEMO.school].filter(Boolean).join(" · "))).replaceAll("Accord School", esc(DEMO.school || "Skilido")).replace(/(· )Grade 6\b/g, `$1${esc(DEMO.grade || "Skilido family")}`);
  async function boot() {
    if (hasPortalSession() && (await openSite("#/p/home"))) return;
    const r = await api("GET", "/api/me");
    API.live = r.status !== 0;
    if (r.ok) adopt(r.data);
    else if (!API.live) { try { if (localStorage.getItem(KEY) === "demo" || sessionStorage.getItem(KEY) === "demo") adopt(DEMO_ME); } catch {} }
    if (!location.hash || (!S && location.hash !== "#/login")) history.replaceState(null, "", S ? "#/home" : "#/login");
    render(true);
  }

  /* ================= SIGN-IN AND ONBOARDING (one flow for everyone) ================= */
  const CONSENT_TEXT = [["guardian", "I am the parent or legal guardian of the child or children on this account."], ["learning", "My child may use Skilido, FLY and Icons Family Club for learning and activities."], ["supervision", "I understand teachers and Skilido staff supervise what children share."], ["data", "Skilido may link my verified accounts and show my child's progress to me."], ["withdraw", "I can see my child's activity and withdraw this consent at any time."]];
  const TEST_PEOPLE = [["9000000101", "On FLY and the Club · two children", "FLY PIN 246810 · Club PIN 135790"], ["9000000102", "On FLY only", "FLY PIN 112233"], ["9000000103", "On the Club only", "Club PIN 445566"], ["9000000104", "New partner-school parent", "Slip: ACD5A · AC2001"], ["9000000105", "New direct family", "No school"], ["9000000106", "Wrong mobile for a slip", "Slip: ACD5A · AC2001 is refused"]];
  const SYS = { fly: ["FLY", "rocket", "#F04E23"], club: ["Icons Family Club", "users", "#4F46E5"] };
  let F = null;   // flow state while signing in

  function loginHTML() {
    return `
    <div class="login">
      <aside class="login-art">
        <svg class="la-arc" viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="laGold" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#FF9A2C" stop-opacity="0"/><stop offset=".25" stop-color="#FFB02C"/><stop offset=".6" stop-color="#FFF3C4"/><stop offset="1" stop-color="#FFC72C" stop-opacity=".35"/></linearGradient><linearGradient id="laVio" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8E6BFF" stop-opacity="0"/><stop offset=".5" stop-color="#9D7BFF" stop-opacity=".7"/><stop offset="1" stop-color="#8E6BFF" stop-opacity="0"/></linearGradient></defs><path class="w" d="M-60 560C120 640 250 740 310 900C200 780 80 720 -60 700Z"/><path class="v" d="M-60 590C110 660 240 750 300 860" pathLength="100"/><path class="g" d="M240 900L1060 -40" pathLength="100"/><path class="l" d="M240 900L1060 -40" pathLength="100"/></svg>
        <img class="la-logo" src="assets/brand/skilido-light.webp" alt="Skilido" width="170" height="51">
        <img class="la-hero" src="assets/hero/hero-portrait-long.webp" srcset="assets/hero/hero-portrait-long.webp 720w, assets/hero/hero-portrait-long@2x.webp 1029w" sizes="(min-width:1000px) 30vw, 60vw" alt="Satya Dev" width="720" height="1372" fetchpriority="high">
        <div class="la-copy">
          <h2>Don’t just prepare<br>your child for the future.<br><b>Prepare them to build it.<svg viewBox="0 0 300 16" preserveAspectRatio="none" aria-hidden="true"><path d="M6 12C90 3 210 2 294 5" pathLength="100"/></svg></b></h2>
          <p>A complete learning and entrepreneurship ecosystem for young creators, problem-solvers and future founders.</p>
        </div>
        <div class="la-who"><span class="tick" aria-hidden="true"></span><div class="who-in"><b>Satya Dev</b><span>Actor &amp; Entrepreneur</span><em>Satya Dev</em></div></div>
        <img class="la-kids" src="assets/hero/hero-kids.webp" alt="Three students looking up and smiling" width="1430" height="722" decoding="async">
      </aside>
      <main class="login-main" id="screen">
        <div class="lcard ob">
          <div class="ob-top"><button type="button" class="ob-back" id="ob-back" aria-label="Back" hidden>${ic("back")}</button><img class="lc-logo" src="assets/brand/skilido-dark.webp" alt="Skilido" width="128" height="38"><span class="ob-step" id="ob-step" aria-live="polite"></span></div>
          <div class="ob-prog" aria-hidden="true"><i id="ob-bar"></i></div>
          <div class="ob-body" id="ob" aria-live="polite"></div>
        </div>
      </main>
    </div>`;
  }

  const fld = (id, label, attrs = "", value = "") => `<div class="fld"><input id="${id}" placeholder=" " value="${esc(value)}" aria-describedby="${id}-err" ${attrs}><label for="${id}">${label}</label></div><span class="ferr" id="${id}-err" role="alert"></span>`;
  const cta = (label, id = "ob-go") => `<button class="btn btn-primary btn-block" id="${id}" type="submit"><span>${label}</span></button>`;
  const DOORS = ["famin", "famreg", "tin", "treg", "adminin"];
  const GRADES = [[-1, "LKG"], [0, "UKG"], [1, "Grade 1"], [2, "Grade 2"], [3, "Grade 3"], [4, "Grade 4"], [5, "Grade 5"], [6, "Grade 6"], [7, "Grade 7"], [8, "Grade 8"]];
  const door = (go, c, icn, t, sub) => `<button type="button" class="ob-choice" data-go="${go}" style="--c:${c}"><span class="gi gi-sm">${ic(icn)}</span><span><b>${t}</b><small>${sub}</small></span>${ic("chev")}</button>`;
  const pwField = (id, label, ac) => `<div class="fld fld-pw"><input id="${id}" type="password" autocomplete="${ac}" placeholder=" " aria-describedby="${id}-err" maxlength="72"><label for="${id}">${label}</label><button type="button" class="eye" data-eye="${id}" aria-label="Show password" aria-pressed="false">${ic("eye")}</button></div><span class="ferr" id="${id}-err" role="alert"></span>`;
  const signForm = (step, title, sub, role, regText, regGo) => `<form id="obf" novalidate data-role="${role}"><h1 tabindex="-1">${title}</h1><p class="lc-sub">${sub}</p>
      ${fld("lid", "Email", 'type="email" name="username" autocomplete="username" autocapitalize="none"')}${pwField("lpw", "Password", "current-password")}
      <div class="lrow"><label class="chk"><input type="checkbox" id="keep"><span class="box">${ic("check")}</span>Keep me signed in</label><button type="button" class="tlink" data-toast="Password reset by email arrives with the email service. For now, ask the Skilido team.">Forgot password?</button></div>
      ${cta("Sign in")}${regText ? `<p class="ob-switch">${regText.split("?")[0]}? <button type="button" class="tlink" data-go="${regGo}">${regText.split("? ")[1]}</button></p>` : ""}</form>
      <div class="ob-demos" id="ob-demos" data-role="${role}"></div>`;
  const ROLE_NAME = { student: "student", teacher: "teacher", admin: "administrator" };
  const STEP_NO = { demo: 1, famin: 1, famreg: 1, tin: 1, treg: 1, adminin: 1, contact: 1, code: 2, unlock: 3, confirm: 3, path: 3, child: 3, register: 3, review: 3, consent: 4, pin: 5, done: 5 };

  const OB = {
    _olddemo: () => `<form id="obf" novalidate><h1 tabindex="-1">Sign in</h1><p class="lc-sub">Use your Skilido account to continue.</p>
      ${fld("lid", "Mobile number or email", 'name="username" autocomplete="username"')}
      <div class="fld fld-pw"><input id="lpw" name="password" type="password" autocomplete="current-password" placeholder=" " aria-describedby="lpw-err"><label for="lpw">Password</label><button type="button" class="eye" id="eye" aria-label="Show password" aria-pressed="false">${ic("eye")}</button></div><span class="ferr" id="lpw-err" role="alert"></span>
      <div class="lrow"><label class="chk"><input type="checkbox" id="keep"><span class="box">${ic("check")}</span>Keep me signed in</label><button type="button" class="tlink" data-toast="In the live product this sends a reset link. For the demo, use the demo account below.">Forgot password?</button></div>
      <button class="btn btn-primary btn-block" id="ob-go" type="submit"><span>Sign in</span></button></form>
      <div class="or"><span>or</span></div>
      <button class="demo" id="demo" type="button"><span class="demo-av">N</span><span class="demo-t"><b>Continue with the demo account</b><small>Opens the Active Student · ${DEMO_LOGIN.pw}</small></span>${ic("chev")}</button>
      <p class="fine">${ic("shield")}Demo environment. Your details stay in this browser and are never sent anywhere.</p><div class="ob-demos" id="ob-demos"></div>`,
    demo: () => `<div class="ob-door"><h1 tabindex="-1">Welcome to Skilido</h1><p class="lc-sub">Choose how you'd like to continue.</p>
      <p class="ob-group">${ic("users")}Parents and students</p>
      <div class="ob-choices">${door("famin", "#2563EB", "user", "Sign in", "Existing parent or student account")}${door("famreg", "#16A34A", "plus", "New registration", "Register your child in two minutes")}</div>
      <p class="ob-group">${ic("cap")}Teachers</p>
      <div class="ob-choices">${door("tin", "#7C3AED", "cap", "Teacher sign-in", "Ayati Academy training and workshops")}${door("treg", "#DB2777", "sparkle", "New teacher registration", "Create your teacher account")}</div>
      <div class="or"><span>or</span></div>
      <button class="demo" id="demo" type="button"><span class="demo-av">N</span><span class="demo-t"><b>Try the demo</b><small>Opens a sample student with saved progress</small></span>${ic("chev")}</button>
      <p class="ob-admin"><button type="button" class="tlink" data-go="adminin">${ic("shield")}Administrator sign-in</button></p></div>`,
    famin: () => signForm("famin", "Parent or student sign-in", "Use the email and password from registration.", "student", "New here? Register your child", "famreg"),
    tin: () => signForm("tin", "Teacher sign-in", "Welcome back to Ayati Academy.", "teacher", "New teacher? Create an account", "treg"),
    adminin: () => signForm("adminin", "Administrator sign-in", "For the Skilido team.", "admin"),
    famreg: () => `<form id="obf" novalidate><h1 tabindex="-1">Register your child</h1><p class="lc-sub">A parent or guardian creates the account. We only ask what's needed for learning.</p>
      <p class="ob-group">About you</p>
      ${fld("rg-guardian", "Your full name", 'autocomplete="name" maxlength="60"')}${fld("rg-email", "Your email", 'type="email" autocomplete="email" autocapitalize="none" maxlength="120"')}
      ${pwField("rg-pass", "Create a password", "new-password")}<p class="ob-hint">At least 8 characters with letters and numbers.</p>
      <p class="ob-group">About your child</p>
      <div class="ob-kid">${fld("rg-name", "Child's first name", 'autocomplete="off" maxlength="40"')}<div class="fld fld-sel"><select id="rg-grade" aria-label="Class"><option value="">Class</option>${GRADES.map(([v, t]) => `<option value="${v}">${t}</option>`).join("")}</select></div></div><span class="ferr" id="rg-grade-err" role="alert"></span>
      <div class="ob-cons"><label class="chk ob-con"><input type="checkbox" id="rg-c1"><span class="box">${ic("check")}</span><span>I am this child's parent or legal guardian.</span></label><label class="chk ob-con"><input type="checkbox" id="rg-c2"><span class="box">${ic("check")}</span><span>Skilido may save my child's lessons, answers and progress to show us their learning.</span></label></div>
      <span class="ferr" id="rg-c-err" role="alert"></span>${cta("Create account")}
      <p class="ob-switch">Already registered? <button type="button" class="tlink" data-go="famin">Sign in</button></p></form>`,
    treg: () => `<form id="obf" novalidate><h1 tabindex="-1">Create your teacher account</h1><p class="lc-sub">Ayati Academy training, workshops and certificates.</p>
      ${fld("rg-name", "Your full name", 'autocomplete="name" maxlength="60"')}${fld("rg-email", "School or personal email", 'type="email" autocomplete="email" autocapitalize="none" maxlength="120"')}
      ${pwField("rg-pass", "Create a password", "new-password")}<p class="ob-hint">At least 8 characters with letters and numbers.</p>
      ${fld("rg-school", "School name (optional)", 'autocomplete="organization" maxlength="80"')}
      <div class="fld fld-sel ob-full"><select id="rg-goal" aria-label="What would you like to work on first?"><option value="">What would you like to work on first?</option>${["Classroom management", "Instructional clarity", "Parent communication", "Subject mastery"].map((g) => `<option>${g}</option>`).join("")}</select></div>
      ${cta("Create account")}<p class="ob-switch">Already have an account? <button type="button" class="tlink" data-go="tin">Sign in</button></p></form>`,
    contact: () => `<form id="obf" novalidate><h1 tabindex="-1">Sign in to Skilido</h1><p class="lc-sub">One account for Skilido, FLY and Icons Family Club. Enter your mobile number or email and we'll send a code.</p>
      ${fld("ob-contact", "Mobile number or email", 'autocomplete="username" inputmode="email" autocapitalize="none"', F.contact || "")}
      <label class="chk"><input type="checkbox" id="ob-keep" ${F.keep ? "checked" : ""}><span class="box">${ic("check")}</span>Keep me signed in on this device</label>
      ${cta("Send my code")}</form>
      ${API.live === false ? `<div class="ob-note">${ic("shield")}<span>The sign-in service is not connected on this preview. You can still look around with sample data.</span></div><button class="demo" id="ob-demo" type="button"><span class="demo-av">N</span><span class="demo-t"><b>Open the sample family</b><small>Sample data only. Nothing is sent anywhere.</small></span>${ic("chev")}</button>`
        : TESTING ? `<details class="ob-test"><summary>Staging test people ${ic("down")}</summary><ul>${TEST_PEOPLE.map(([m, t, h]) => `<li><button type="button" data-fill="${m}"><b>${t}</b><small>${m} · ${h}</small></button></li>`).join("")}</ul></details>` : ""}
      <p class="fine">${ic("shield")}We never show whether a number is registered until you have proved it is yours.</p>${TESTING ? `<div class="ob-demos" id="ob-demos"></div>` : ""}`,
    code: () => `<form id="obf" novalidate><h1 tabindex="-1">Enter the 6-digit code</h1><p class="lc-sub">Sent to ${esc(F.sentTo || F.contact)}. It works for 10 minutes.</p>
      ${fld("ob-code", "6-digit code", 'autocomplete="one-time-code" inputmode="numeric" maxlength="6" pattern="[0-9]*" class="ob-digits"')}
      ${cta("Verify")}<div class="ob-row"><button type="button" class="tlink" id="ob-resend">Send a new code</button>${TESTING ? `<button type="button" class="tlink" id="ob-peek">Use the staging code</button>` : ""}</div></form>`,
    unlock: () => `<form id="obf" novalidate><h1 tabindex="-1">Welcome back</h1><p class="lc-sub">Enter your 6-digit Skilido PIN to open your account.</p>
      ${fld("ob-pin", "Skilido PIN", 'type="password" autocomplete="current-password" inputmode="numeric" maxlength="6" class="ob-digits"')}${cta("Unlock")}</form>`,
    confirm: () => { const f = F.view.found.find((x) => x.state === "ask"), [nm, icn, c] = SYS[f.sys], rest = F.view.found.filter((x) => x.state === "ask").length - 1;
      return `<form id="obf" novalidate data-i="${f.i}"><h1 tabindex="-1">We found your ${nm} account</h1><p class="lc-sub">Enter that account's existing PIN once. This proves it is yours, so it can be linked safely.</p>
      <div class="ob-acc" style="--c:${c}"><span class="gi gi-sm">${ic(icn)}</span><span><b>${nm}</b><small>${esc(f.label)}</small></span></div>
      ${F.view.found.filter((x) => x.state === "linked").map((x) => `<p class="ob-ok">${ic("check")}${SYS[x.sys][0]} linked</p>`).join("")}
      ${fld("ob-pin", `Your ${nm} PIN`, 'type="password" autocomplete="off" inputmode="numeric" maxlength="6" class="ob-digits"')}${cta("Link this account")}
      <div class="ob-row"><button type="button" class="tlink" id="ob-skip">This isn't mine</button>${rest ? `<span class="ob-more">${rest} more to check</span>` : ""}</div></form>`; },
    path: () => `<div><h1 tabindex="-1">How will you use Skilido?</h1><p class="lc-sub">This decides what we ask next. You can add a school later.</p>
      <div class="ob-choices"><button type="button" class="ob-choice" data-go="child" style="--c:#2563EB"><span class="gi gi-sm">${ic("library")}</span><span><b>My child's school uses Skilido</b><small>I have the class code and Student ID from the school.</small></span>${ic("chev")}</button>
      <button type="button" class="ob-choice" data-go="register" style="--c:#16A34A"><span class="gi gi-sm">${ic("heart")}</span><span><b>We're joining as a family</b><small>No partner school. Start with FLY, the Club and a Skill Passport.</small></span>${ic("chev")}</button></div></div>`,
    child: () => `<form id="obf" novalidate><h1 tabindex="-1">Find your child at school</h1><p class="lc-sub">Use the slip from your school. We check it against the parent mobile number the school has on record.</p>
      ${F.view.person && F.view.person.name ? "" : fld("ob-name", "Your full name", 'autocomplete="name"', F.name || "")}
      ${fld("ob-class", "Class code", 'autocomplete="off" autocapitalize="characters" maxlength="8"')}${fld("ob-sid", "Student ID", 'autocomplete="off" autocapitalize="characters" maxlength="12"')}${cta("Verify with the school record")}</form>`,
    review: () => `<div><h1 tabindex="-1">The school office will confirm you</h1><p class="lc-sub">The school has no parent mobile on record for that slip, so we can't confirm you automatically. Nothing about the student is shown until the school approves.</p>
      <div class="ob-note">${ic("clock")}<span>You'll see My School here as soon as it is approved. Until then you can start as a family.</span></div>
      <button type="button" class="btn btn-primary btn-block" data-go="register"><span>Continue as a family for now</span></button></div>`,
    register: () => `<form id="obf" novalidate><h1 tabindex="-1">Tell us about your family</h1><p class="lc-sub">Only what's needed to set up learning for each child.</p>
      ${fld("ob-name", "Your full name", 'autocomplete="name"', F.name || "")}
      <div id="ob-kids">${(F.kids.length ? F.kids : [{ name: "", grade: "" }]).map(kidRow).join("")}</div>
      <button type="button" class="tlink" id="ob-addkid">${ic("plus")}Add another child</button><span class="ferr" id="ob-kids-err" role="alert"></span>${cta("Continue")}</form>`,
    consent: () => `<form id="obf" novalidate><h1 tabindex="-1">Parental consent</h1><p class="lc-sub">Children's accounts need a parent's agreement. Please read and tick each line.</p>
      <div class="ob-cons">${CONSENT_TEXT.map(([k, t]) => `<label class="chk ob-con"><input type="checkbox" data-con="${k}" ${F.consent[k] ? "checked" : ""}><span class="box">${ic("check")}</span><span>${t}</span></label>`).join("")}</div>
      <span class="ferr" id="ob-con-err" role="alert"></span>${cta("I agree")}</form>`,
    pin: () => `<form id="obf" novalidate><h1 tabindex="-1">Choose your Skilido PIN</h1><p class="lc-sub">Six digits. Next time you'll only need this PIN on this device.</p>
      ${F.view.person ? `<ul class="ob-sum">${F.view.person.children.map((c) => `<li>${ic("check")}<span><b>${esc(c.name)}</b>${c.cls ? ` · ${esc(c.cls)}` : ""}${c.school ? ` · ${esc(c.school)}` : ""}</span></li>`).join("")}${F.view.person.links.map((l) => `<li>${ic("check")}<span>${SYS[l.sys][0]} ${l.how === "created" ? "ready" : "linked"}</span></li>`).join("")}</ul>` : ""}
      ${fld("ob-pin", "New 6-digit PIN", 'type="password" autocomplete="new-password" inputmode="numeric" maxlength="6" class="ob-digits"')}${fld("ob-pin2", "Type it again", 'type="password" autocomplete="new-password" inputmode="numeric" maxlength="6" class="ob-digits"')}${cta("Finish")}</form>`,
  };
  const kidRow = (k, i) => `<div class="ob-kid" data-kid><div class="fld"><input placeholder=" " value="${esc(k.name || "")}" aria-label="Child ${i + 1} first name" data-kn autocomplete="off"><label>Child's first name</label></div><div class="fld fld-sel"><select aria-label="Grade" data-kg><option value="">Grade</option>${Array.from({ length: 12 }, (_, g) => `<option ${+k.grade === g + 1 ? "selected" : ""}>${g + 1}</option>`).join("")}</select></div>${i ? `<button type="button" class="ob-x" data-rm aria-label="Remove child">${ic("x")}</button>` : ""}</div>`;

  function show(step, back) {
    F.step = step; const box = $("#ob"); if (!box) return;
    const paint = () => { box.innerHTML = OB[step](); box.dataset.step = step; $("#ob-back").hidden = !["code", "child", "register", "review", ...DOORS].includes(step) && !(step === "consent" && F.pending); const door0 = step === "demo" || DOORS.includes(step); $("#ob-step").textContent = door0 ? "" : `Step ${STEP_NO[step]} of 5`; $(".ob-prog").hidden = door0; $("#ob-bar").style.transform = `scaleX(${STEP_NO[step] / 5})`; bindStep(step); const h = $("h1", box); if (h) h.focus({ preventScroll: true }); };
    if (!box.firstChild || reduce.matches) return paint();
    box.classList.add(back ? "ob-out-b" : "ob-out"); setTimeout(() => { box.classList.remove("ob-out", "ob-out-b"); paint(); box.classList.add(back ? "ob-in-b" : "ob-in"); setTimeout(() => box.classList.remove("ob-in", "ob-in-b"), 260); }, 130);
  }
  const fail = (id, msg) => { const el = $("#" + id), e = $(`#${id}-err`); if (e) e.textContent = msg || ""; if (el) { el.closest(".fld").classList.toggle("bad", !!msg); if (msg) { shake(el.closest(".fld")); el.focus(); } } };
  const busy = (on) => { const b = $("#ob-go"); if (b) { b.classList.toggle("busy", on); b.disabled = on; } };
  function advance(view) {   // the server decides the next step; the browser only draws it
    F.view = view;
    if (view.stage === "done") { adopt(view); F = null; try { sessionStorage.removeItem(KEY); } catch {} toast(`Welcome${ME.person.name ? ", " + ME.person.name.split(" ")[0] : ""}. You're signed in.`); go("#/home"); return; }
    show(view.stage === "path" && F.wantChild ? "child" : view.stage);
  }
  async function submit(path, body, field) {
    busy(true); const r = await api("POST", path, body); busy(false);
    if (r.ok) return r;
    if (r.status === 401 && r.data && r.data.error === "signed_out") { F = { kids: [], consent: {} }; show("contact", true); toast("That took a while, so the code expired. Please start again."); return null; }
    fail(field, (r.data && r.data.message) || "Something went wrong. Please try again."); if (!$("#" + field)) toast((r.data && r.data.message) || "Something went wrong. Please try again.");
    return null;
  }
  function bindStep(step) {
    const f = $("#obf"), box = $("#ob");
    $$("input", box).forEach((i) => i.addEventListener("input", () => { if (i.id) fail(i.id, ""); if (i.classList.contains("ob-digits")) i.value = i.value.replace(/\D/g, ""); }));
    $$("[data-go]", box).forEach((b) => b.addEventListener("click", () => { F.wantChild = b.dataset.go === "child"; show(b.dataset.go); }));
    if (["famin", "tin", "adminin"].includes(step)) fillDemos(step === "tin" ? "teacher" : step === "adminin" ? "admin" : "student");
    if (DOORS.includes(step)) bindDoor(step, f, box);
    if (step === "demo") { const db = $("#demo"); db.addEventListener("click", async () => { db.disabled = true; let r = null; try { const P = await loadPortal(); r = await P.login("active.student@demo.skilido.com", DEMO_LOGIN.pw, false); } catch {} if (r && r.ok) { F = null; return enterPortal("#/p/home"); } db.disabled = false; if (r && r.status === 429) return toast(r.data.message); toast("The learning service is unreachable, so this opens the offline sample."); try { sessionStorage.setItem(KEY, "demo"); } catch {} adopt(DEMO_ME); F = null; go("#/home"); }); }
    if (step === "_olddemo") {
      const id = $("#lid"), pw = $("#lpw");
      const remember = (keep) => { try { localStorage.setItem(KEY, ""); sessionStorage.setItem(KEY, ""); (keep ? localStorage : sessionStorage).setItem(KEY, "demo"); } catch {} };
      const offline = () => { remember($("#keep").checked); adopt(DEMO_ME); F = null; go("#/home"); };
      const enter = async (email = "active.student@demo.skilido.com") => { busy(true); let r = null; try { const P = await loadPortal(); r = await P.login(email, DEMO_LOGIN.pw, $("#keep").checked); } catch {} busy(false); if (r && r.ok) { F = null; return enterPortal(); } if (r && r.status === 401) return fail("lpw", "That email and password do not match a demo account."); if (r && r.status === 429) return toast(r.data.message || "Too many sign-in attempts. Try again in a few minutes."); toast("The learning service is unreachable, so this opens the offline sample."); offline(); };
      pw.addEventListener("input", () => fail("lpw", ""));
      $("#eye").addEventListener("click", (e) => { const on = pw.type === "password"; pw.type = on ? "text" : "password"; e.currentTarget.setAttribute("aria-pressed", on); e.currentTarget.setAttribute("aria-label", on ? "Hide password" : "Show password"); e.currentTarget.innerHTML = ic(on ? "eyeoff" : "eye"); });
      f.addEventListener("submit", (e) => { e.preventDefault(); const v = id.value.trim(), d = v.replace(/\D/g, "");
        if (!v) return fail("lid", "Enter your mobile number or email.");
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && !(d.length === 10 || d.length === 12)) return fail("lid", "That doesn't look like a 10-digit mobile number or an email address.");
        if (!pw.value) return fail("lpw", "Enter your password.");
        if (/@demo\.skilido\.com$/i.test(v)) { if (pw.value !== DEMO_LOGIN.pw) return fail("lpw", "That password is not right for a demo account."); return enter(v.toLowerCase()); }
        if (!((v.toLowerCase() === DEMO_LOGIN.id || d.endsWith(DEMO_LOGIN.phone)) && pw.value === DEMO_LOGIN.pw)) return fail("lpw", `Those details don't match a demo account. Use ${DEMO_LOGIN.id} with ${DEMO_LOGIN.pw}, or pick an account below.`);
        enter(); });
      $("#demo").addEventListener("click", async () => { $("#demo").disabled = true; const type = async (el, text) => { el.focus(); el.value = ""; for (const ch of text) { el.value += ch; await new Promise((r) => setTimeout(r, reduce.matches ? 0 : 22)); } };
        await type(id, DEMO_LOGIN.id); await type(pw, DEMO_LOGIN.pw); enter(); });
    }
    if (step === "contact") {
      $$("[data-fill]", box).forEach((b) => b.addEventListener("click", () => { $("#ob-contact").value = b.dataset.fill; fail("ob-contact", ""); $("#ob-contact").focus(); }));
      const d = $("#ob-demo"); if (d) d.addEventListener("click", () => { try { sessionStorage.setItem(KEY, "demo"); } catch {} adopt(DEMO_ME); F = null; go("#/home"); });
      f.addEventListener("submit", async (e) => { e.preventDefault(); const v = $("#ob-contact").value.trim(), d = v.replace(/[\s-]/g, "").replace(/^\+?91(?=[6-9]\d{9}$)/, "");
        if (!v) return fail("ob-contact", "Enter your mobile number or email.");
        if (!/^[6-9]\d{9}$/.test(d) && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v)) return fail("ob-contact", "That doesn't look like a 10-digit mobile number or an email address.");
        if (API.live === false) return fail("ob-contact", "Sign-in isn't connected on this preview. Open the sample family below.");
        F.contact = v; F.keep = $("#ob-keep").checked; const r = await submit("/api/id/start", { contact: v }, "ob-contact"); if (r) { F.sentTo = r.data.sentTo; show("code"); } });
    }
    if (step === "code") {
      const send = async () => { const r = await submit("/api/id/verify", { contact: F.contact, code: $("#ob-code").value, keep: F.keep }, "ob-code"); if (r) advance(r.data); };
      f.addEventListener("submit", (e) => { e.preventDefault(); if (!/^\d{6}$/.test($("#ob-code").value)) return fail("ob-code", "Enter all six digits."); send(); });
      $("#ob-code").addEventListener("input", (e) => { if (e.target.value.length === 6) send(); });
      $("#ob-resend").addEventListener("click", async () => { const r = await api("POST", "/api/id/start", { contact: F.contact }); toast(r.ok ? "A new code is on its way." : r.data.message); });
      const pk = $("#ob-peek"); if (pk) pk.addEventListener("click", async () => { const r = await api("GET", `/staging/outbox?contact=${encodeURIComponent(F.contact)}`); if (r.ok && r.data.code) { $("#ob-code").value = r.data.code; send(); } else toast("No code waiting. Send a new one."); });
    }
    if (step === "unlock") f.addEventListener("submit", async (e) => { e.preventDefault(); if (!/^\d{6}$/.test($("#ob-pin").value)) return fail("ob-pin", "Your PIN has six digits."); const r = await submit("/api/id/unlock", { pin: $("#ob-pin").value }, "ob-pin"); if (r) advance(r.data); });
    if (step === "confirm") {
      f.addEventListener("submit", async (e) => { e.preventDefault(); if (!/^\d{4,6}$/.test($("#ob-pin").value)) return fail("ob-pin", "Enter that account's PIN."); const r = await submit("/api/id/link", { i: +f.dataset.i, pin: $("#ob-pin").value }, "ob-pin"); if (r) advance(r.data); });
      $("#ob-skip").addEventListener("click", async () => { const r = await submit("/api/id/link", { i: +f.dataset.i, skip: true }, "ob-pin"); if (r) advance(r.data); });
    }
    if (step === "child") f.addEventListener("submit", async (e) => { e.preventDefault(); const n = $("#ob-name"), c = $("#ob-class").value.trim(), s = $("#ob-sid").value.trim();
      if (n && n.value.trim().length < 2) return fail("ob-name", "Enter your full name."); if (n) F.name = n.value.trim();
      if (!/^[A-Za-z0-9]{4,8}$/.test(c)) return fail("ob-class", "The class code is on the school slip, for example ACD5A."); if (!/^[A-Za-z0-9]{4,12}$/.test(s)) return fail("ob-sid", "The Student ID is on the school slip.");
      const r = await submit("/api/id/child", { classCode: c, studentId: s, name: F.name }, "ob-sid"); if (!r) return;
      if (r.status === 202) { F.view = r.data.me; F.wantChild = false; return show("review"); }
      toast(`${r.data.child.name} · ${r.data.child.cls} is linked.`); F.wantChild = false; advance(r.data.me); });
    if (step === "register") {
      const read = () => $$("[data-kid]", box).map((row) => ({ name: $("[data-kn]", row).value.trim(), grade: $("[data-kg]", row).value }));
      $("#ob-addkid").addEventListener("click", () => { F.kids = read(); F.name = $("#ob-name").value; if (F.kids.length < 4) F.kids.push({ name: "", grade: "" }); show("register"); });
      $$("[data-rm]", box).forEach((b, i) => b.addEventListener("click", () => { F.kids = read(); F.name = $("#ob-name").value; F.kids.splice(i + 1, 1); show("register"); }));
      f.addEventListener("submit", (e) => { e.preventDefault(); F.name = $("#ob-name").value.trim(); F.kids = read();
        if (F.name.length < 2) return fail("ob-name", "Enter your full name.");
        if (F.kids.some((k) => k.name.length < 2 || !k.grade)) { $("#ob-kids-err").textContent = "Add each child's first name and grade."; return; }
        F.pending = "register"; show("consent"); });
    }
    if (step === "consent") f.addEventListener("submit", async (e) => { e.preventDefault(); $$("[data-con]", box).forEach((c) => (F.consent[c.dataset.con] = c.checked));
      if (!CONSENT_TEXT.every(([k]) => F.consent[k])) { $("#ob-con-err").textContent = "Please tick every line to continue."; return; }
      const consent = { version: F.view.consentVersion || "skilido-family-2026-11", items: F.consent };
      const r = F.pending === "register" ? await submit("/api/id/register", { name: F.name, children: F.kids, consent }, "ob-con") : await submit("/api/id/consent", consent, "ob-con");
      if (r) { F.pending = null; advance(r.data); } });
    if (step === "pin") f.addEventListener("submit", async (e) => { e.preventDefault(); const a = $("#ob-pin").value, b = $("#ob-pin2").value;
      if (!/^\d{6}$/.test(a)) return fail("ob-pin", "Use exactly six digits."); if (a !== b) return fail("ob-pin2", "The two PINs don't match.");
      const r = await submit("/api/id/pin", { pin: a }, "ob-pin"); if (r) advance(r.data); });
  }
  /* the four doors: sign in or register, then open the portal on the tab that fits */
  function bindDoor(step, f, box) {
    $$("[data-eye]", box).forEach((b) => b.addEventListener("click", () => { const i = $("#" + b.dataset.eye), on = i.type === "password"; i.type = on ? "text" : "password"; b.setAttribute("aria-pressed", on); b.setAttribute("aria-label", on ? "Hide password" : "Show password"); b.innerHTML = ic(on ? "eyeoff" : "eye"); }));
    const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v);
    const run = async (fn) => { busy(true); let r = null; try { const P = await loadPortal(); r = await fn(P); } catch {} busy(false); if (!r) toast("We couldn't reach Skilido. Check your connection and try again."); return r; };
    if (["famin", "tin", "adminin"].includes(step)) f.addEventListener("submit", async (e) => {
      e.preventDefault(); const email = $("#lid").value.trim().toLowerCase(), pw = $("#lpw").value, want = f.dataset.role;
      if (!emailOk(email)) return fail("lid", "Enter the email you registered with."); if (!pw) return fail("lpw", "Enter your password.");
      const r = await run((P) => P.login(email, pw, $("#keep").checked)); if (!r) return;
      if (!r.ok) return r.status === 401 ? fail("lpw", "That email and password do not match.") : toast(r.data.message || "Sign-in failed. Please try again.");
      const got = r.data.me.role; if (got !== want) toast(`This is a ${ROLE_NAME[got]} account, so the ${ROLE_NAME[got]} portal opened.`);
      F = null; enterPortal("#/p/home");
    });
    if (step === "famreg" || step === "treg") f.addEventListener("submit", async (e) => {
      e.preventDefault(); const v = (id) => ($("#" + id) ? $("#" + id).value.trim() : ""), pass = $("#rg-pass").value, kid = step === "famreg";
      if (kid && v("rg-guardian").length < 2) return fail("rg-guardian", "Enter your full name.");
      if (!kid && v("rg-name").length < 2) return fail("rg-name", "Enter your full name.");
      if (!emailOk(v("rg-email"))) return fail("rg-email", "Enter a valid email address.");
      if (pass.length < 8 || !/[a-z]/i.test(pass) || !/\d/.test(pass)) return fail("rg-pass", "Use at least 8 characters with letters and numbers.");
      if (kid && v("rg-name").length < 2) return fail("rg-name", "Enter your child's first name.");
      if (kid && $("#rg-grade").value === "") { $("#rg-grade-err").textContent = "Choose your child's class."; return; }
      if (kid && !($("#rg-c1").checked && $("#rg-c2").checked)) { $("#rg-c-err").textContent = "Please tick both statements to continue."; return; }
      const body = kid ? { role: "student", guardianName: v("rg-guardian"), email: v("rg-email"), password: pass, name: v("rg-name"), grade: +$("#rg-grade").value, consent: { version: "skilido-learn-2026-11", items: { guardian: true, data: true } } }
        : { role: "teacher", name: v("rg-name"), email: v("rg-email"), password: pass, school: v("rg-school"), goal: $("#rg-goal").value };
      const r = await run((P) => P.register(body)); if (!r) return;
      if (!r.ok) { const m = r.data.message || "We couldn't create the account."; return /email/i.test(m) ? fail("rg-email", m) : /password|characters/i.test(m) ? fail("rg-pass", m) : toast(m); }
      F = null; toast(kid ? `Welcome, ${r.data.me.name}! Your first lesson is ready.` : "Welcome to Ayati Academy. Start with your mandatory training.");
      enterPortal("#/p/learn");   // new learners and teachers start on Learn / Training
    });
    $$("[data-kg], #rg-grade", box).forEach((s) => s.addEventListener("change", () => { const e = $("#rg-grade-err"); if (e) e.textContent = ""; }));
    $$("#rg-c1, #rg-c2", box).forEach((c) => c.addEventListener("change", () => { const e = $("#rg-c-err"); if (e) e.textContent = ""; }));
  }
  function bindLogin() {
    const pop = $("#lnp"), tabs = [...document.querySelectorAll(".sinav [data-p]")];
    const INFO = {
      about: `<h3>About Skilido</h3><p>Skilido is a learning and entrepreneurship ecosystem for school children. They build real skills, solve real problems and launch real ventures, with their parents and teachers alongside.</p>`,
      eco: `<h3>Our ecosystem</h3><ul>${P_ORDER.map((k) => `<li><b>${PRODUCTS[k].name}</b><span>${PRODUCTS[k].sub}</span></li>`).join("")}${X_ORDER.map((k) => `<li><a href="${PLATFORMS[k].url}" target="_blank" rel="noopener"><b>${PLATFORMS[k].name}</b><span>${PLATFORMS[k].sub}</span></a></li>`).join("")}</ul>`,
      schools: `<h3>For schools</h3><p>Partner schools bring Skilido to their students with FLY for young founders, teacher training through Ayati Academy, and a school page for families. Parents sign in with the mobile number the school has on record.</p>`,
    };
    const closePop = () => { if (!pop) return; pop.hidden = true; tabs.forEach((t) => t.setAttribute("aria-expanded", "false")); };
    tabs.forEach((t) => t.addEventListener("click", (e) => { e.stopPropagation(); const open = !pop.hidden && pop.dataset.k === t.dataset.p; closePop(); if (open) return; pop.dataset.k = t.dataset.p; pop.innerHTML = INFO[t.dataset.p]; pop.hidden = false; t.setAttribute("aria-expanded", "true"); }));
    if (pop) pop.addEventListener("click", (e) => e.stopPropagation());
    $(".login").addEventListener("click", closePop);
    $(".login").addEventListener("keydown", (e) => { if (e.key === "Escape") closePop(); });
    // the website sign-in is the artifact's flow (door.js); the older identity flow stays behind ?backend=1
    if (!BACKEND && window.SkilidoDoor) { F = null; return window.SkilidoDoor.mount($(".lcard"), { enter: (start) => openSite(start), toast }); }
    $("#ob-back").addEventListener("click", () => DOORS.includes(F.step) ? show("demo", true) : show(F.step === "code" ? "contact" : F.step === "consent" ? "register" : F.view && F.view.stage === "path" ? "path" : "contact", true));
    // resume a half-finished sign-in instead of starting over
    F = { kids: [], consent: {}, view: ME && ME.stage !== "done" ? ME : null };
    if (F.view) show(F.view.stage); else show(API.live === false ? "demo" : "contact");
  }
  function shake(el) { el.classList.remove("shake"); void el.offsetWidth; el.classList.add("shake"); }

  /* ================= SHELL ================= */
  function shellHTML() {
    const all = can("mySchool") ? [NAV[0], ["school", "My School", "library"], ...NAV.slice(1)] : NAV, p = ME.person, R = roleOf();
    const NAV_X = { fly: ["fly", "FLY", "rocket"], bazaar: ["bazaar", "FLY Bazaar", "store"], club: ["club", "Icons Club", "users"] };
    const items = (R ? R.nav : ROLE.parent.nav).map((k) => (NAV_X[k] ? [...NAV_X[k], PLATFORMS[k].url] : PORTAL_TABS[k] ? [k, PORTAL_TABS[k][0], PORTAL_TABS[k][1], PORTAL_TABS[k][2]] : all.find((n) => n[0] === k) || (k === "school" ? ["school", "My School", "library"] : null))).filter(Boolean);
    const link = (cls) => items.map(([k, l, i, href]) => `<a class="${cls}" data-nav="${k}"${NAV_X[k] ? ` data-x="${k}"` : ""} href="${href || `#/${k === "home" ? "home" : k}`}">${ic(k === "learn" && isParent() ? "trend" : i)}<span>${k === "ayati" ? (cls === "tbl" ? "Ayati" : "Ayati Academy") : k === "passport" && cls !== "tbl" ? "Skill Passport" : k === "learn" && isParent() ? "Growth" : l}</span></a>`).join("");
    return `
    <div class="shell">
      <header class="gbar">
        <div class="gbar-in">
          <a class="g-back" id="gback" href="#/home" aria-label="Back to home" hidden>${ic("back")}</a>
          <a class="g-logo" href="${(roleOf() || { home: "#/home" }).home}" aria-label="Skilido home"><img src="assets/brand/skilido-dark.webp" alt="Skilido" width="104" height="31"></a>
          <nav class="gnav" aria-label="Main"><span class="gpill" aria-hidden="true"></span>${link("gl")}</nav>
          <div class="g-end">
            <div class="gsearch">
              <button class="ibtn" id="sbtn" aria-label="Search" aria-expanded="false" aria-controls="spop">${ic("search")}</button>
              <div class="spop" id="spop" hidden>
                <form class="sform" id="sf" role="search">${ic("search")}<input id="q" type="search" autocomplete="off" placeholder="Search stories, courses, skills or platforms" aria-label="Search Skilido"><button type="button" class="sclose" id="sclose" aria-label="Close search">${ic("x")}</button></form>
                <div class="results" id="results"><p class="res-none">Try “crow”, “certificate”, “confidence” or “FLY”.</p></div>
              </div>
            </div>
            <button class="ibtn" data-toast="3 updates: Confidence moved to Level 4, a 3L video is waiting for review, and LEAP module 3 is done." aria-label="Notifications">${ic("bell")}<i class="dot"></i></button>
            ${ME.learn && ME.smode ? `<button class="sw-pill back" id="sw-back" type="button">${ic("back")}<span>Back to parent</span></button>` : ME.learn && ME.role === "parent" && p.children.length ? `<button class="sw-pill" id="sw-kid" type="button">${ic("user")}<span>${esc((p.children[childIx] || p.children[0]).name.split(" ")[0])}'s login</span></button>` : ""}
            <div class="me">
              <button class="me-btn" id="me" aria-haspopup="menu" aria-expanded="false" aria-label="Account: ${esc(DEMO.full)}"><span class="av">${esc(DEMO.name[0] || "S")}</span><span class="me-n"><b>${esc(DEMO.name)}</b><small>${esc(ME.role === "teacher" ? "Teacher · Ayati Academy" : [DEMO.child, DEMO.grade].filter(Boolean).join(" · ") + (ME.smode ? " · Student mode" : ""))}</small></span>${ic("down", "ic me-c")}</button>
              <div class="me-menu" role="menu" hidden>
                <div class="me-h"><span class="av av-l">${esc(DEMO.name[0] || "S")}</span><span><b>${esc(DEMO.full)}</b><small>${esc(DEMO.id)}</small></span></div>
                <p class="me-eco">${ic(p.ecosystem === "b2b" ? "library" : "heart")}${p.ecosystem === "b2b" ? "Partner-school family" : "Skilido family"}${p.reviews ? " · school check pending" : ""}</p>
                ${p.children.length > 1 ? `<p class="me-lab">Viewing</p>${p.children.map((c, i) => `<button role="menuitemradio" aria-checked="${i === childIx}" class="me-kid" data-child="${i}"><span class="av">${esc(c.name[0])}</span><span><b>${esc(c.name)}</b><small>${esc([c.cls, c.school].filter(Boolean).join(" · "))}</small></span>${i === childIx ? ic("check") : ""}</button>`).join("")}` : `<p class="me-ctx">Viewing ${esc(DEMO.ctx)}</p>`}
                <p class="me-links">${p.links.map((l) => `<span>${ic("check")}${SYS[l.sys][0]}</span>`).join("")}</p>
                <button role="menuitem" data-addschool>${ic("plus")}Add a school child</button>
                ${ME.learn ? `<a role="menuitem" class="me-live" href="${ME.role === "teacher" ? "#/ayati" : "#/learn"}">${ic("book")}${ME.role === "teacher" ? "My training and certificates" : "My lessons and progress"}</a>` : ""}
                <button role="menuitem" id="signout">${ic("logout")}${ME.smode ? "Exit Student mode" : "Sign out"}</button>
              </div>
            </div>
          </div>
        </div>
      </header>
      <main id="screen" class="screen" tabindex="-1"></main>
      <nav class="tabbar" aria-label="Main"><span class="tpill" aria-hidden="true"></span>${link("tbl")}</nav>
    </div>`;
  }
  function bindShell() {
    const b = $("#me"), m = $(".me-menu");
    b.addEventListener("click", (e) => { e.stopPropagation(); const open = m.hidden; m.hidden = !open; b.setAttribute("aria-expanded", open); if (open) $("#signout").focus(); });
    m.addEventListener("keydown", (event) => {
      if (event.key === "Escape") { m.hidden = true; b.setAttribute("aria-expanded", "false"); b.focus(); return; }
      const keys = ["ArrowDown", "ArrowUp", "Home", "End"];
      if (!keys.includes(event.key)) return;
      const links = $$("[role^=menuitem]", m), i = links.indexOf(document.activeElement);
      const next = { ArrowDown: (i + 1) % links.length, ArrowUp: (i + links.length - 1) % links.length, Home: 0, End: links.length - 1 };
      event.preventDefault();
      links[next[event.key]]?.focus();
    });
    $("#signout").addEventListener("click", () => signOut());
    /* one tap between the parent's account and the child's own login (the child's PIN opens it; leaving returns to the parent) */
    const swk = $("#sw-kid"), swb = $("#sw-back");
    if (swk) swk.addEventListener("click", async () => { const kids = (ME && ME.person && ME.person.children) || [], cur = kids[childIx] || kids[0] || {}; try { const P = await loadPortal(); let F = P.family(); if (!F || !F.length) { await P.whoami(); F = P.family() || []; } const k = F.find((x) => x.id === cur.id) || F.find((x) => x.name === cur.name) || F[0]; if (!k) return toast("Connect your child first: Growth, then Family."); await P.studentMode(k.id); } catch { toast("We couldn't open the student login. Please try again."); } });
    if (swb) swb.addEventListener("click", () => signOut());
    $$("[data-child]", m).forEach((k) => k.addEventListener("click", () => { childIx = +k.dataset.child; adopt(ME); const e = PP[kid().id]; if (e && e.state === "ready") useSkills(e.data); $(".shell").remove(); cur = { view: null }; render(true); toast(`Now viewing ${DEMO.childFull}.`); }));
    // search popover, available on every page
    const sb = $("#sbtn"), sp = $("#spop"), q = $("#q"), box = $("#results");
    const open = (on) => { sp.hidden = !on; sb.setAttribute("aria-expanded", on); if (on) { q.value = ""; run(); setTimeout(() => q.focus(), 30); } };
    const run = () => {
      const v = q.value.trim().toLowerCase();
      if (!v) { box.innerHTML = `<p class="res-none">Try “crow”, “certificate”, “confidence” or “FLY”.</p>`; return; }
      const hide = (roleOf() || { hide: [] }).hide, hits = INDEX.filter(([, , h]) => !hide.some((k) => h === "ext:" + k || h.startsWith("#/" + k))).filter(([t, s]) => (t + " " + s).toLowerCase().includes(v)).slice(0, 7);
      box.innerHTML = hits.length ? hits.map(([t, s, href]) => {
        const ext = href.startsWith("ext:") ? href.slice(4) : null, k = ext || href.split("/")[1], item = ext ? PLATFORMS[ext] : PRODUCTS[k];
        return `<a class="res" href="${ext ? item.url : href}" ${ext ? `data-x="${ext}"` : ""} style="--c:${item.c}"><span class="res-ic">${ic(item.icon)}</span><span><b>${esc(t)}</b><small>${esc(s)}</small></span>${ext ? ic("ext", "ic res-x") : ""}</a>`;
      }).join("") : `<p class="res-none">No results for “${esc(q.value.trim())}”. Try “crow”, “certificate” or “water”.</p>`;
    };
    sb.addEventListener("click", (e) => { e.stopPropagation(); open(sp.hidden); });
    $("#sclose").addEventListener("click", () => open(false));
    q.addEventListener("input", run);
    q.addEventListener("keydown", (e) => { if (e.key === "Escape") open(false); });
    $("#sf").addEventListener("submit", (e) => { e.preventDefault(); $(".res", box)?.click(); });
    box.addEventListener("click", (e) => { if (e.target.closest(".res")) open(false); });
  }
  // one set of page-level listeners for the life of the page (they used to be added again on every sign-in)
  document.addEventListener("click", (e) => {
    const m = $(".me-menu"), sp = $("#spop");
    if (m && !e.target.closest(".me")) { m.hidden = true; $("#me").setAttribute("aria-expanded", "false"); }
    if (sp && !e.target.closest(".gsearch")) { sp.hidden = true; $("#sbtn").setAttribute("aria-expanded", "false"); }
  });
  let rz; addEventListener("resize", () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => { if (cur.view && cur.view !== "login") setNav(navKey(cur), false); }); });
  /* roles with more main tabs (parents have 7): keep the header design and only tighten it when the tabs don't fit */
  function fitNav() {
    const nav = $(".gnav"), end = $(".g-end"); if (!nav || !end) return;
    nav.classList.remove("fit-1", "fit-2");
    const fits = () => nav.scrollWidth + 16 <= end.getBoundingClientRect().left - nav.getBoundingClientRect().left;
    for (const c of ["fit-1", "fit-2"]) { if (fits()) break; nav.classList.remove("fit-1"); nav.classList.add(c); }
  }
  function setNav(k, anim = true) {
    fitNav();
    const back = $("#gback"); if (back) back.hidden = k === "home";
    [[".gnav", ".gpill", ".gl"], [".tabbar", ".tpill", ".tbl"]].forEach(([w, p, c]) => {
      const wrap = $(w); if (!wrap) return;
      $$(c, wrap).forEach((a) => a.dataset.nav === k ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
      const a = $(`${c}[data-nav="${k}"]`, wrap), pill = $(p, wrap);
      if (!a || !pill || !a.offsetWidth) return;
      pill.style.transition = anim ? "" : "none";
      pill.style.width = a.offsetWidth + "px";
      pill.style.transform = `translateX(${a.offsetLeft}px)`;
    });
  }

  /* ================= Skill Passport data (read live through the identity service, cached there for 30 s) ================= */
  /* personal avatars: a colour and a symbol each family picks; saved on this device only */
  const AV_THEMES = [["#1D4ED8", "#60A5FA"], ["#6D28D9", "#A78BFA"], ["#BE185D", "#F472B6"], ["#C2410C", "#FB923C"], ["#047857", "#34D399"], ["#0E7490", "#22D3EE"]];
  const AV_SYMS = ["initial", "star", "rocket", "book", "bulb", "mic", "heart", "sparkle"];
  const avAll = () => { try { return JSON.parse(localStorage.getItem("skilido.av") || "{}"); } catch { return {}; } };
  const avPref = (c) => c.avatar || avAll()[c.id] || { t: [...c.name].reduce((a, ch) => a + ch.charCodeAt(0), 0) % AV_THEMES.length, s: "initial" };
  const avTile = (c, p, cls = "") => `<span class="avx ${cls}" style="--a:${AV_THEMES[p.t][0]};--b:${AV_THEMES[p.t][1]}" role="img" aria-label="${esc(c.name)}">${p.s === "initial" ? `<b>${esc(c.name[0].toUpperCase())}</b>` : ic(p.s)}</span>`;
  const avatar = (c, cls = "") => (!c || (ME && ME.demo) ? art("aarav", "") : avTile(c, avPref(c), cls));
  function openAvatar() {
    const c = kid(); if (!c || ME.demo) return toast("Avatars can be changed once you are signed in.");
    let p = { ...avPref(c) }, dlg = $("#avdlg"); if (!dlg) { dlg = document.createElement("dialog"); dlg.id = "avdlg"; dlg.className = "qz"; document.body.appendChild(dlg); dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); }); }
    const paint = () => { dlg.innerHTML = `<div class="qz-in avp" style="--c:${AV_THEMES[p.t][0]}"><div class="qz-h"><span class="avp-prev">${avTile(c, p)}</span><span><small>Skill Passport</small><b>${esc(c.name.split(" ")[0])}'s avatar</b></span><button type="button" class="qz-x" aria-label="Close" data-av="close">${ic("x")}</button></div>
        <p class="flab">Colour</p><div class="avp-row" role="radiogroup" aria-label="Colour">${AV_THEMES.map(([a, b], i) => `<button type="button" role="radio" aria-checked="${i === p.t}" aria-label="Colour ${i + 1}" class="avp-sw" data-t="${i}" style="--a:${a};--b:${b}"></button>`).join("")}</div>
        <p class="flab">Symbol</p><div class="avp-row" role="radiogroup" aria-label="Symbol">${AV_SYMS.map((k) => `<button type="button" role="radio" aria-checked="${k === p.s}" aria-label="${k === "initial" ? "First letter" : k}" class="avp-sym" data-s="${k}">${k === "initial" ? `<b>${esc(c.name[0].toUpperCase())}</b>` : ic(k)}</button>`).join("")}</div>
        <div class="qz-f two"><button class="btn btn-ghost" data-av="close">Cancel</button><button class="btn btn-acc" data-av="save">Save avatar</button></div><p class="fine">${ic("shield")}No photos of children. The avatar is saved to your Skilido account.</p></div>`;
      $$("[data-t]", dlg).forEach((b) => b.addEventListener("click", () => { p.t = +b.dataset.t; paint(); }));
      $$("[data-s]", dlg).forEach((b) => b.addEventListener("click", () => { p.s = b.dataset.s; paint(); }));
      $$('[data-av="close"]', dlg).forEach((b) => b.addEventListener("click", () => dlg.close()));
      $('[data-av="save"]', dlg).addEventListener("click", async (ev) => { const btn = ev.currentTarget; btn.disabled = true; const r = await api("POST", "/api/avatar", { child: c.id, t: p.t, s: p.s }); btn.disabled = false;
        if (!r.ok) return toast((r.data && r.data.message) || "We couldn't save the avatar. Please try again.");
        adopt(r.data); dlg.close(); cur = { view: null }; $(".shell")?.remove(); render(true); toast("Avatar saved."); }); };
    paint(); dlg.showModal();
  }
  const PP = {};   // child id -> { state: "loading" | "ready" | "error", data }
  const DEMO_PP = { child: { name: "Dharshit", cls: "Grade 6 A", school: "Accord School", verified: true }, sources: { fly: true, club: true, skilido: false }, fly: { leap: 62, stars: 148, company: "Happy Hands Co.", role: "CEO", skills: { Communication: [2, 3], Confidence: [3, 4], "Critical Thinking": [3, 3], "Problem-Solving": [2, 2] }, badges: ["Confident Speaker", "Water Saver", "3L Performer", "Problem Spotter"] }, club: { card: "Gold", familyPoints: 420, childPoints: 260 }, starter: null };
  const BADGE_ICON = { "Confident Speaker": "mic", "Water Saver": "drop", "3L Performer": "mask", "Problem Spotter": "bulb", "First Venture": "rocket" };
  const ALL_BADGES = ["Confident Speaker", "Water Saver", "3L Performer", "Problem Spotter", "First Venture"];
  function useSkills(d) { SKILLS.length = 0; if (d && d.fly) Object.entries(d.fly.skills).forEach(([n, [f, v]]) => SKILLS.push([n, v, f !== v ? f : null])); }
  function passportData() {
    const k = kid(); if (!k) return null;
    if (ME.demo) { PP[k.id] = { state: "ready", data: DEMO_PP }; }
    const e = PP[k.id];
    if (!e) { PP[k.id] = { state: "loading" }; loadPassport(k.id); }
    return PP[k.id];
  }
  async function loadPassport(id) {
    const r = await api("GET", `/api/passport?child=${encodeURIComponent(id)}`);
    PP[id] = r.ok ? { state: "ready", data: r.data } : { state: "error", message: (r.data && r.data.message) || "We couldn't load the passport." };
    if (kid() && kid().id === id) { useSkills(PP[id].data); if (cur.view === "product" && (cur.p === "passport" || cur.p === "learn")) repaintPane(); }
  }
  function repaintPane() { const pane = $("#pane"); if (!pane) return; pane.innerHTML = personalise(paneHTML(cur.p, cur.tab, cur.study, cur.id)); enhance(pane); postPane(pane, cur.p); }
  function postPane(el, k) { if (el && (realPane(k) || (k === "learn" && isParent() && ME && ME.learn)) && window.SkilidoPortal) window.SkilidoPortal.after(el); if (cur && cur.view === "product" && !$(".ltabs [aria-current]")) requestAnimationFrame(() => setTabs(cur.tab, false)); }
  const skeleton = (n = 3) => `<div class="sk-wrap" aria-busy="true" aria-label="Loading">${Array.from({ length: n }, (_, i) => `<div class="sk-card" style="--i:${i}"><i></i><i></i><i></i></div>`).join("")}</div>`;
  const errorBox = (msg, retry) => `<div class="card errbox">${ic("shield")}<div><b>${esc(msg)}</b><small>Your data is safe. Check your connection and try again.</small></div><button class="btn btn-acc btn-sm" data-retry="${retry}">Try again</button></div>`;

  // level meter: five steps, the step gained since the last review is ringed
  const meter = (v, from) => `<span class="lvl" role="img" aria-label="Level ${v} of 5${from ? `, up from ${from}` : ""}">${[1, 2, 3, 4, 5].map((n) => `<i class="${n <= v ? "f" : ""}${from && n > from && n <= v ? " new" : ""}"></i>`).join("")}</span>`;
  // before -> now, one row per skill on a shared 1-5 scale. One hue for "now", neutral for "before"; names and values are text.
  function growth(mini) {
    const W = 380, rowH = mini ? 38 : 46, L = 132, R = W - 40, top = 28, H = top + SKILLS.length * rowH + 8, x = (v) => L + (v - 1) / 4 * (R - L);
    const axis = [1, 2, 3, 4, 5].map((l) => `<line class="db-g" x1="${x(l)}" x2="${x(l)}" y1="${top - 6}" y2="${H - 8}"/><text class="db-ax" x="${x(l)}" y="12" text-anchor="middle">L${l}</text>`).join("");
    const rows = SKILLS.map(([n, v, f], i) => { const y = top + i * rowH + rowH / 2, b = f || v, moved = v > b;
      return `<g class="db-row" tabindex="0" style="--i:${i}"><title>${n}: Level ${b} before the last review, Level ${v} now</title><rect class="db-hit" x="0" y="${y - rowH / 2}" width="${W}" height="${rowH}" rx="10"/><text class="db-n" x="0" y="${y + 4}">${n}</text>
        ${moved ? `<line class="db-link" x1="${x(b)}" x2="${x(v)}" y1="${y}" y2="${y}"/><circle class="db-b" cx="${x(b)}" cy="${y}" r="6"/>` : ""}<circle class="db-v" cx="${x(v)}" cy="${y}" r="7.5"/><text class="db-val" x="${R + 16}" y="${y + 4}">${moved ? `+${v - b}` : "="}</text></g>`; }).join("");
    return `<figure class="db${mini ? " db-mini" : ""}"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${SKILLS.map(([n, v, f]) => `${n} level ${f || v} before, ${v} now`).join("; ")}">${axis}${rows}</svg>
      <figcaption class="db-leg"><span><i class="db-k now"></i>Now</span><span><i class="db-k before"></i>Before the last review</span></figcaption>
      <details class="db-table"><summary>View as a table</summary><table><thead><tr><th>Skill</th><th>Before</th><th>Now</th></tr></thead><tbody>${SKILLS.map(([n, v, f]) => `<tr><th>${n}</th><td>Level ${f || v}</td><td>Level ${v}</td></tr>`).join("")}</tbody></table></details></figure>`;
  }
  function passportOverview() {
    const k = kid(), e = passportData();
    const cover = (d, extra = "") => `<section class="ppc rv"><div class="ppc-doc"><span class="ppc-glow" aria-hidden="true"></span><span class="ppc-av">${avatar(k, "avx-xl")}${ME && !ME.demo && k ? `<button type="button" class="ppc-edit" data-avatar aria-label="Change avatar">${ic("sparkle")}</button>` : ""}</span>
        <div class="ppc-id"><small>Skill Passport</small><h1 tabindex="-1">${esc(k ? k.name : "Your child")}</h1><p>${esc([k && k.cls, k && k.school].filter(Boolean).join(" · ") || "Skilido family")}</p>
        <div class="ppc-chips">${d && d.child.verified ? `<span class="ppc-chip ok">${ic("shield")}School verified</span>` : `<span class="ppc-chip">${ic("user")}Family account</span>`}${d && d.sources.fly ? `<span class="ppc-chip">from FLY</span>` : ""}${d && d.sources.club ? `<span class="ppc-chip">from the Club</span>` : ""}</div></div>
        <span class="ppc-crest" aria-hidden="true">${dzi("pp-crest")}</span><span class="ppc-no" aria-hidden="true">SK · ${esc((k ? k.id : "0000").slice(-4).toUpperCase())}</span></div>${extra}</section>`;
    if (!e || e.state === "loading") return cover(null) + skeleton(4);
    if (e.state === "error") return cover(null) + errorBox(e.message, "passport");
    const d = e.data; useSkills(d);
    if (!d.fly) {   // direct family: an honest starting state, not empty charts
      const s = d.starter || { activities: 0, stars: 0 };
      return cover(d, `<div class="ppc-stats"><div><b data-count="${s.activities}">0</b><small>Activities done</small></div><div><b data-count="${s.stars}">0</b><small>Skilido stars</small></div>${d.club ? `<div><b data-count="${d.club.childPoints ?? d.club.familyPoints}">0</b><small>Club growth points</small></div>` : ""}</div>`) + `
      <section class="panel ppx-empty rv"><span class="ppx-empty-art">${art("x-passport")}</span><div><h2 class="panel-h">${esc(DEMO.child)}'s passport starts here</h2><p class="muted">Skill levels appear after a teacher or Skill Champion checks real evidence. Until then, every activity is saved as learning activity.</p>
        <div class="ctas"><a class="btn btn-acc" href="#/learn/home" style="--c:#2563EB">Do a home task ${ic("arrow")}</a></div></div></section>
      ${how3("pps-h", "How a level is earned", "Three steps, always with a real person checking.", [["x-qvideo", "Show it", "Do an activity at home, in class or on stage."], ["x-myclip", "Check it", "A teacher or Skill Champion scores it on the five-level rubric."], ["x-schart", "Level up", "The level and its evidence appear here."]])}
      <a class="card xlink rv" href="#/home" data-addschool style="--x:#2563EB">${gi("library", "#2563EB")}<span><b>Does your child's school use Skilido?</b><small>Add the school slip to bring verified school records here. Nothing you've done is lost.</small></span>${ic("arrow")}</a>`;
    }
    const now = SKILLS.map((s) => s[1]), before = SKILLS.map((s) => s[2] || s[1]), avg = (a) => a.reduce((x, y) => x + y, 0) / a.length, a1 = avg(now), a0 = avg(before), gained = SKILLS.filter((s) => s[2] && s[1] > s[2]).length;
    const low = [...SKILLS].sort((a, b) => a[1] - b[1])[0], earned = d.fly.badges, nextBadge = ALL_BADGES.find((b) => !earned.includes(b));
    const miles = [["done", "Joined Skilido", "Passport opened"], ["done", "First verified evidence", "Scored on the rubric by a teacher"], [gained ? "done" : "now", `${gained} skill${gained === 1 ? "" : "s"} moved up`, "At the last teacher review"], ["now", `LEAP venture · ${d.fly.leap}%`, `${esc(d.fly.company)} · ${esc(d.fly.role)}`], ["next", "Term 2 review", "12 February"]];
    return `<div class="dz-pp">` + cover(d, `<div class="ppc-stats"><div class="s1"><span class="dz-si">${dzi("pp-st1")}</span><b>${a1.toFixed(1)}</b><small>Average level</small>${a1 > a0 ? `<em>${ic("trend")}up from ${a0.toFixed(1)}</em>` : ""}</div><div class="s2"><span class="dz-si">${dzi("pp-st2")}</span><b data-count="${d.fly.stars}">0</b><small>FLY stars</small></div><div class="s3"><span class="dz-si">${dzi("pp-st3")}</span><b>${earned.length}<i>/${ALL_BADGES.length}</i></b><small>Badges earned</small></div></div>`) + `
      <section class="sec3" aria-labelledby="sk-h">${secHead("sk-h", `<span class="dz-shic">${dzi("pp-h-bolt")}</span>Skills`, "Each level is verified against a five-level rubric.", `<a class="tlink" href="#/passport/skills">All skills ${ic("chev")}</a>`)}
        <div class="ppx-skills">${SKILLS.map(([n, v, f], i) => { const [icn, c] = SK_STYLE[n] || ["star", "#2563EB"]; return `<a class="ppx-skill rv" href="#/passport/skills" style="--c:${c};--i:${i}">${DZ_SK[n] ? `<span class="dz-skimg">${dzi(DZ_SK[n])}</span>` : gi(icn, c, "gi-sm")}<span class="ppx-sk-t"><b>${n}</b><small>Level ${v} · ${LEVEL_NAME[v]}</small></span>${meter(v, f)}<span class="ppx-sk-d ${f && v > f ? "is-up" : ""}">${f && v > f ? `${ic("trend")}+${v - f} since last review` : "Steady since last review"}</span></a>`; }).join("")}</div></section>
      <section class="duo duo-wide">
        <div class="panel rv"><div class="panel-row"><h2 class="panel-h"><span class="dz-shic">${dzi("pp-h-chart")}</span>Growth since the last review</h2><a class="tlink" href="#/passport/journey">Details ${ic("chev")}</a></div>${growth(true)}</div>
        <div class="panel improve rv">${dzi("pp-mtn", "dz-mtn")}<h2 class="panel-h"><span class="dz-shic">${dzi("pp-h-target")}</span>Improve next</h2><p class="muted">The skill with the most room to grow.</p>
          <div class="imp" style="--c:${(SK_STYLE[low[0]] || [0, "#2563EB"])[1]}">${DZ_SK[low[0]] ? `<span class="dz-skimg lg">${dzi(DZ_SK[low[0]])}</span>` : gi((SK_STYLE[low[0]] || ["star"])[0], (SK_STYLE[low[0]] || [0, "#2563EB"])[1])}<span><b>${low[0]}</b><small>Level ${low[1]} now · Level ${Math.min(5, low[1] + 1)} next</small>${meter(low[1])}</span></div>
          <a class="btn btn-acc btn-sm" href="#/passport/recs" style="--c:#6D3FE0">See what to practise ${ic("arrow")}</a></div>
      </section>
      <section class="sec3" aria-labelledby="ml-h">${secHead("ml-h", `<span class="dz-shic">${dzi("pp-h-flag")}</span>Milestones`, "The journey so far and what comes next.")}
        <ol class="ppx-miles rv">${miles.map(([s, t, sub], i) => `<li class="${s}" style="--i:${i}"><span class="ppx-dot">${s === "done" ? ic("check") : s === "now" ? ic("play") : ic("clock")}</span><b>${t}</b><small>${sub}</small></li>`).join("")}</ol></section>
      <section class="sec3" aria-labelledby="bd-h">${secHead("bd-h", `<span class="dz-shic">${dzi("pp-h-trophy")}</span>Achievements`, "Badges come only from verified evidence.", `<a class="tlink" href="#/passport/badges">All badges ${ic("chev")}</a>`)}
        <div class="ppx-badges">${ALL_BADGES.map((b, i) => { const on = earned.includes(b); return `<div class="ppx-badge rv ${on ? "" : "locked"}" style="--i:${i}"><span class="dz-medal-img">${dzi(on ? ["pp-b1", "pp-b2", "pp-b3", "pp-b4", "pp-b4"][ALL_BADGES.indexOf(b)] : "pp-b5")}</span><b>${b}</b><small>${on ? "Earned" : b === nextBadge ? "Next to earn" : "Locked"}</small></div>`; }).join("")}</div></section>
      <section class="sec3" aria-labelledby="src-h">${secHead("src-h", `<span class="dz-shic">${dzi("pp-h-layers")}</span>Across Skilido`, "Read live from each platform. Different measures are shown side by side, never added together.")}
        <div class="ppx-src"><div class="panel rv" style="--c:#F04E23"><span class="ppx-from">${dzi("pp-fly", "dz-from")}FLY</span><b class="ppx-big">${d.fly.leap}<i>%</i></b><small>LEAP venture progress</small><span class="dz-src-art" aria-hidden="true">${dzi("pp-candle")}</span><span class="bar3"><span style="--w:${d.fly.leap}%"></span></span><p>${esc(d.fly.company)} · ${esc(d.fly.role)} · ${d.fly.stars} stars</p><a class="tlink" href="${PLATFORMS.fly.url}" data-x="fly">Open FLY ${ic("ext")}</a></div>
        ${d.club ? `<div class="panel rv" style="--c:#4F46E5"><span class="ppx-from">${dzi("pp-club", "dz-from")}Icons Family Club</span><b class="ppx-big">${d.club.childPoints ?? d.club.familyPoints}</b><span class="dz-src-art gold" aria-hidden="true">${dzi("pp-gold")}</span><small>${d.club.childPoints != null ? "Growth points for " + esc(DEMO.child) : "Family growth points"}</small><p>${esc(d.club.card)} card · family total ${d.club.familyPoints}</p><a class="tlink" href="${PLATFORMS.club.url}" data-x="club">Open the Club ${ic("ext")}</a></div>` : ""}</div></section>
      <div class="btn-row rv"><button class="btn btn-ghost" data-toast="Downloads a one-page PDF when the Passport launches.">${ic("download")}Download Passport</button><button class="btn btn-acc" data-toast="Shares a read-only link when the Passport launches.">${ic("share")}Share Passport</button></div></div>`;
  }

  /* ================= MY SCHOOL (partner-school families only; the server refuses everyone else) ================= */
  const SCHOOL = {};
  function schoolHTML() {
    const k = kid(), e = k && SCHOOL[k.id];
    const top = `<section class="pbx3 rv">${deco()}<div class="pbx3-t"><h1 tabindex="-1">My School</h1><p>${esc(k ? [k.school, k.cls].filter(Boolean).join(" · ") : "")}</p></div><span class="pbx3-art" aria-hidden="true">${art("x-books")}</span></section>`;
    if (ME.demo) return top + schoolBody({ name: "Dharshit", cls: "Grade 6 A", school: "Accord School", teacher: "Ms. Priya", attendance: 96, nextPtm: "Sat 20 Dec · 10:30 AM", notices: [{ t: "LEAP Sales Day", d: "Sat 13 Dec · school courtyard" }, { t: "Term 2 skill review", d: "12 Feb · with Ms. Priya" }] });
    if (!e) { if (k) { SCHOOL[k.id] = { state: "loading" }; loadSchool(k.id); } return top + skeleton(3); }
    if (e.state === "loading") return top + skeleton(3);
    if (e.state === "denied") return top + `<div class="card errbox">${ic("lock")}<div><b>My School is for verified partner-school families</b><small>${esc(e.message)}</small></div><button class="btn btn-acc btn-sm" data-addschool>Add a school slip</button></div>`;
    if (e.state === "error") return top + errorBox(e.message, "school");
    return top + schoolBody(e.data);
  }
  const schoolBody = (d) => `<section class="stats3 st-text rv"><div><span class="st3-obj">${art("x-mycal")}</span><span><b>${d.attendance}%</b><small>Attendance this term</small></span></div><div><span class="st3-obj">${art("x-headph")}</span><span><b>${esc(d.teacher)}</b><small>Class teacher · ${esc(d.cls)}</small></span></div><div><span class="st3-obj">${art("x-myclip")}</span><span><b>${esc(d.nextPtm.split(" · ")[0])}</b><small>Next parent-teacher meeting · ${esc(d.nextPtm.split(" · ")[1] || "")}</small></span></div></section>
    <section class="sec3">${secHead("sn-h", "School notices", "From " + esc(d.school) + ".")}<div class="ulist2">${d.notices.map((n, i) => `<div class="urow2 rv" style="--c:#2563EB;--i:${i}">${gi("cal", "#2563EB", "gi-sm")}<span><b>${esc(n.t)}</b><small>${esc(n.d)}</small></span></div>`).join("")}</div></section>
    <section class="sec3">${secHead("sl-h", "School-linked learning", "What " + esc(d.name.split(" ")[0]) + "'s class is doing in Skilido.")}<div class="grid3 g-my">${[["x-rocket", "#F26B1D", "LEAP in class", "Module 4 with " + esc(d.teacher), "#/learn/leap"], ["x-masks", "#C026D3", "3L performance day", "Saturday at school", "#/learn/stories"], ["x-mychart", "#16A34A", "Verified skills", "From teacher reviews", "#/passport"]].map(([obj, c, t, sub, href], i) => c3({ attrs: `href="${href}"`, c, obj, title: t, sub, i, cls: "c3-wide" })).join("")}</div></section>
    <p class="fine">${ic("shield")}Shown because the school's record matches your verified mobile number. Only your own children appear here.</p>`;
  async function loadSchool(id) {
    const r = await api("GET", `/api/school?child=${encodeURIComponent(id)}`);
    SCHOOL[id] = r.ok ? { state: "ready", data: r.data } : r.status === 403 ? { state: "denied", message: r.data.message || "" } : { state: "error", message: (r.data && r.data.message) || "We couldn't load the school page." };
    if (cur.view === "school" && kid() && kid().id === id) { const sc = $("#screen"); sc.innerHTML = schoolHTML(); enhance(sc); }
  }

  /* ---------- add a partner school later (direct family -> partner-school family, progress kept) ---------- */
  function openAddSchool() {
    if (ME.demo) return toast("Adding a school needs the live sign-in service.");
    let dlg = $("#addschool"); if (!dlg) { dlg = document.createElement("dialog"); dlg.id = "addschool"; dlg.className = "qz"; document.body.appendChild(dlg); dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); }); }
    dlg.innerHTML = `<form class="qz-in ob" method="dialog" id="asf" novalidate style="--c:#2563EB"><div class="qz-h"><span class="gi gi-sm">${ic("library")}</span><span><small>Partner school</small><b>Add a school child</b></span><button type="button" class="qz-x" aria-label="Close" data-close>${ic("x")}</button></div>
      <p class="lc-sub">Enter the class code and Student ID from the school slip. We check them against the parent mobile number the school has on record.</p>
      ${fld("as-class", "Class code", 'autocapitalize="characters" maxlength="8" autocomplete="off"')}${fld("as-sid", "Student ID", 'autocapitalize="characters" maxlength="12" autocomplete="off"')}
      <button class="btn btn-primary btn-block" id="as-go" type="submit"><span>Verify with the school record</span></button></form>`;
    $("[data-close]", dlg).addEventListener("click", () => dlg.close());
    $("#asf", dlg).addEventListener("submit", async (e) => { e.preventDefault(); const b = $("#as-go", dlg); b.classList.add("busy"); b.disabled = true;
      const r = await api("POST", "/api/id/child", { classCode: $("#as-class", dlg).value.trim(), studentId: $("#as-sid", dlg).value.trim() }); b.classList.remove("busy"); b.disabled = false;
      if (r.status === 202) { dlg.close(); adopt(r.data.me); return toast("Sent to the school office. My School appears once they confirm you."); }
      if (!r.ok) { $("#as-sid-err", dlg).textContent = (r.data && r.data.message) || "Please try again."; return; }
      dlg.close(); Object.keys(PP).forEach((k) => delete PP[k]); adopt(r.data.me); toast(`${r.data.child.name} is linked. My School is now available.`); $(".shell")?.remove(); render(); });
    dlg.showModal();
  }

  /* ================= HOME (dashboard) ================= */
  const EXPLORE = [
    ["learn", "x-learn", "3L & LEAP programmes with stories, activities and practice"],
    ["passport", "x-passport", "Track skills, progress and achievements"],
    ["fly", "x-fly", "A Venture Lab for curious young founders"],
    ["bazaar", "x-bazaar", "Kids' own creations and products"],
    ["ayati", "x-ayati", "Training and certification for teachers"],
    ["spotlight", "x-mic", "The national stage for young talent and achievers"],
    ["club", "x-club", "Icons Family Club: activities, perks and parent circles"],
  ];
  // shared 3D card: pastel tile, floating object, title, text, arrow chip
  const c3 = ({ tag = "a", attrs = "", c, obj, title, sub, ext = false, cls = "", i = 0, alt = "" }) =>
    `<${tag} class="c3 rv ${cls}" ${attrs} style="--c:${c};--i:${i}"><span class="c3-obj">${art(obj, alt)}</span><span class="c3-t"><b>${title}</b><small>${sub}</small></span><span class="go3" aria-hidden="true">${ic(ext ? "ext" : "arrow")}</span></${tag}>`;
  const secHead = (id, title, sub, more = "", center = false) => `<div class="sh3${center ? " sh3-c" : ""}"><h2 id="${id}">${center ? `<i class="rays rays-l" aria-hidden="true"></i>` : `<i class="rays" aria-hidden="true"></i>`}${title}${center ? `<i class="rays rays-r" aria-hidden="true"></i>` : ""}</h2>${sub ? `<p>${sub}</p>` : ""}${more}</div>`;
  /* HOME (home.css .hm): hero, Explore Skilido (four worlds + one wide), next LEAP activity, My Skilido, Coming up, footer, account bar.
     Every picture is the site's own 3D art; rays, tiles and chips are drawn in code. */
  const rays = (cls = "") => `<svg class="hm-rays ${cls}" viewBox="0 0 30 26" aria-hidden="true"><path d="M4 16 L10 19"/><path d="M8 6 L12 12"/><path d="M18 3 L18 10"/></svg>`;
  const HM_TILES = { learn: ["#DCEBFF", "#EEF5FF", "#2563EB", "x-learn", "Learn", "3L & LEAP programmes with stories, activities and practice."], fly: ["#FFE3D3", "#FFF2EA", "#EA580C", "x-rocket", "FLY", "A Venture Lab for curious young founders."],
    bazaar: ["#FFE7D2", "#FFF5EC", "#EA580C", "x-bazaar", "FLY Bazaar", "Kids' own creations and products."],
    spotlight: ["#F6DDF7", "#FDF1FD", "#A21CAF", "x-mic", "Spotlight", "The national stage for young talent and achievers."], club: ["#ECE8FF", "#F7F5FF", "#5B4BDB", null, "Family Club", "Icons Family Club: activities, perks and parent circles."] };
  /* the hero's learning button follows the student step by step (learn service state):
     nothing done → Start Learning · a lesson open → Continue Learning · some done → Start Next Lesson · all done → Review Learning */
  const homeST = () => (ME && ME.learn && window.SkilidoPortal && window.SkilidoPortal.ready() ? window.SkilidoPortal.snapshot() : null);
  function learnStep() {
    const st = homeST(), mine = st ? st.courses.filter((c) => c.mine) : [];
    if (!st || isParent()) return { label: "Start learning", href: "#/learn" };
    const lessons = mine.flatMap((course) => course.lessons);
    const active = st.courses.flatMap((course) => course.lessons).find((lesson) => lesson.state === "started");
    const next = lessons.find((lesson) => lesson.state === "new");
    if (active) return { label: "Continue Learning", href: `#/p/lesson/${encodeURIComponent(active.id)}` };
    if (next) return { label: lessons.some((lesson) => lesson.state === "done") ? "Start Next Lesson" : "Start Learning", href: `#/p/lesson/${encodeURIComponent(next.id)}` };
    if (!lessons.length) return { label: "View courses", href: "#/learn" };
    return { label: "Review Learning", href: "#/learn" };
  }
  let HOME_SYNC = 0;
  async function syncHome() {   // fresh progress each time Home opens; only the button changes
    const P = window.SkilidoPortal, run = ++HOME_SYNC; if (!ME || !ME.learn || !P || !P.ready() || isParent()) return;
    const button = $(".hm-hero .hm-btn.sun");
    await P.refresh().catch(() => {});
    if (run !== HOME_SYNC || !button?.isConnected) return;
    const action = learnStep();
    button.href = action.href;
    $(".hm-lesson-label", button).textContent = action.label;
    homeCards();
  }
  /* the next-activity card and My Skilido rows read the same learn state as the phone app (m/m.js), so both devices agree */
  function homeCards() {
    const st = homeST(); if (!st || isParent()) return;
    const g = st.me && st.me.grade;
    const cs = (st.courses || []).filter((c) => c.mine || c.done || c.pct > 0 || c.kind === "mandatory" || g == null || (g >= c.min_grade && g <= c.max_grade));
    const find = (id) => { for (const c of cs) { const l = (c.lessons || []).find((x) => x.id === id); if (l) return [l, c]; } return [null, null]; };
    const sug = (st.suggestions || []).find((x) => x.kind === "lesson");
    const started = cs.flatMap((c) => (c.lessons || []).filter((l) => l.state === "started").map((l) => [l, c]));
    const [nl, nc] = started[0] || (sug ? find(sug.id) : [null, null]);
    const due = (st.assignments || []).filter((a) => ["upcoming", "draft", "overdue"].includes(a.status)).length;
    const card = $(".hm-next");
    if (card && nl) {
      const pct = Math.round(nc.pct || 0);
      card.href = `#/p/lesson/${encodeURIComponent(nl.id)}`;
      $(".hm-next-t small", card).firstChild.nodeValue = `Your next ${String(nc.title).split(/\s+/)[0]} activity `;
      $(".hm-next-t b", card).textContent = nl.title;
      $(".hm-next-t > span", card).textContent = `${nl.state === "started" ? "Continue" : "Next in"} ${nc.title}`;
      const bar = $(".hm-bar", card); bar.setAttribute("aria-label", `${pct} percent done`); $("i", bar).style.setProperty("--w", pct + "%"); $(".hm-meter em", card).textContent = pct + "%";
    }
    const rows = $$(".hm-mine .hm-my small");
    if (rows[0] && nl) rows[0].textContent = `${nc.title} · ${nl.title}`;
    if (rows[0] && nl) rows[0].closest("a").href = `#/p/lesson/${encodeURIComponent(nl.id)}`;
    if (rows[1]) rows[1].textContent = due ? `${due} task${due > 1 ? "s" : ""} to complete` : "All done this week";
  }
  function homeHTML() {
    const left = TODOS.filter(([id]) => !done.has(id)).length, par = isParent(), R = roleOf(), hide = R ? R.hide : ROLE.parent.hide;
    const worlds = EXPLORE.map(([k]) => k).filter((k) => !hide.includes(k) && k !== "passport" && k !== "ayati" && k !== "lifelab"), grid = worlds.slice(0, 4), wide = worlds[4];
    const href = (k) => (PRODUCTS[k] ? `href="#/${k}"` : `href="${PLATFORMS[k].url}" data-x="${k}" aria-label="${PLATFORMS[k].name}, opens inside Skilido"`);
    const out = (k) => k === "spotlight";   // Spotlight opens its own stage: the arrow points out
    const tile = (k, i) => { const [a, b, c, obj, t, d] = HM_TILES[k]; return `<a class="hm-card hm-world" ${href(k)} style="--a:${a};--b:${b};--c:${c};--i:${i}"><span class="hm-art">${rays()}${obj ? art(obj) : `<span class="hm-club">${ic("users")}</span>`}</span><span class="hm-t"><b>${t}</b><small>${d}</small></span><span class="hm-go">${ic(out(k) ? "ext" : "arrow")}</span></a>`; };
    const my = [["x-mybook", "#DCEBFF", "#EEF5FF", "#2563EB", "Continue learning", "Story 6 · The Clever Crow", "#/learn/learning"], ["x-myclip", "#FFE6D9", "#FFF4EE", "#EA580C", "My activities", left ? `${left} task${left > 1 ? "s" : ""} to complete` : "All done this week", "#/learn/learning"], ["x-mychart", "#DDF5E4", "#F0FBF3", "#16A34A", "My progress", "See how you're growing", par ? "#/learn" : "#/passport"]];
    return `
    <div class="dash hm">
      <section class="hm-hero hx${par ? "" : " hx-student"}" aria-labelledby="hm-h1"><span class="hm-glow" aria-hidden="true"></span>
        <div class="hm-copy">
          <p class="hm-hello">Hi ${esc(DEMO.child)}!<br>Ready to learn today?</p>
          <h1 id="hm-h1" tabindex="-1"><span class="hm-w" style="--i:0">Learn.</span> <span class="hm-w" style="--i:1">Build.</span> <span class="hm-w hm-grow" style="--i:2">Grow.<svg class="hm-swoosh" viewBox="0 0 220 26" preserveAspectRatio="none" aria-hidden="true"><path d="M4 18 C 60 5, 150 3, 216 13"/></svg>${rays("hm-rays-h1")}</span></h1>
          <p class="hm-sub">Real-world learning for confident, future-ready kids.</p>
          <div class="hm-ctas">${(() => { const s = learnStep(); return `<a class="hm-btn sun" href="${s.href}">${ic("play", "ic ic-solid")}<span class="hm-lesson-label">${s.label}</span>${ic("arrow")}</a>`; })()}<a class="hm-btn glass" href="#/learn${par ? "/learning" : "/tasks"}">${ic("cal")}View my plan</a></div>
          <ul class="hm-trust">${[["shield", "#7C3AED", "Age-appropriate", "learning"], ["chart", "#16A34A", "Skill-based", "growth"], ["star", "#E11D74", "Trusted by", "parents & educators"]].map(([i, c, a, b], n) => `<li style="--c:${c};--i:${n}"><span>${ic(i)}</span>${a}<br>${b}</li>`).join("")}</ul>
        </div>
        <div class="hx-scene" aria-hidden="true">
          <svg class="hx-wave" viewBox="0 0 1000 300" preserveAspectRatio="none"><defs><linearGradient id="hx-hill" x2="0" y2="1"><stop stop-color="#b494f2"/><stop offset="1" stop-color="#d9cdfa"/></linearGradient><linearGradient id="hx-line"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".32" stop-color="#fffbdb"/><stop offset=".72" stop-color="#ffe483"/><stop offset="1" stop-color="#fce4ff" stop-opacity="0"/></linearGradient></defs><path class="w1" d="M0 300 C 160 295 290 300 410 257 S 650 151 755 112 S 914 81 1000 134 L1000 300 Z"/><path class="gl" d="M360 270 C 520 204 650 152 755 112 S 914 81 1000 134"/></svg>
          <span class="hx-pod"></span><img class="hx-kits" src="assets/generated/kits-v1.webp" alt=""><span class="hx-rays"><i></i><i></i><i></i></span>
          <span class="hx-book">${ic("book")}</span><img class="hx-kid" src="assets/generated/student-v1.webp" alt="">
          <svg class="hx-cloud" viewBox="0 0 1000 72" preserveAspectRatio="none"><defs><linearGradient id="hx-foreground" x2="0" y2="1"><stop stop-color="#f3edff"/><stop offset="1" stop-color="#c7b7f1"/></linearGradient></defs><path d="M0 72 C 115 70 156 27 233 23 S 353 63 436 65 S 556 38 628 45 S 751 59 824 38 S 931 6 1000 13 L1000 72 Z"/></svg>
        </div>
      </section>

      <section class="hm-sec" aria-labelledby="hm-ex">
        <header class="hm-head center">${rays("l")}<h2 id="hm-ex">Explore Skilido</h2>${rays("r")}<p>A complete learning ecosystem for your child's growth.</p></header>
        <div class="hm-worlds">${grid.map(tile).join("")}</div>
        ${wide ? (() => { const [a, b, c, obj, t, d] = HM_TILES[wide]; return `<a class="hm-card hm-wide" ${href(wide)} style="--a:${a};--b:${b};--c:${c};--i:4"><span class="hm-wide-ic">${obj ? art(obj) : `<span class="hm-club">${ic("users")}</span>`}</span><span class="hm-t"><b>${t}</b><small>${d}</small></span><span class="hm-go">${ic(out(wide) ? "ext" : "arrow")}</span></a>`; })() : ""}
      </section>

      <a class="hm-card hm-next" href="#/learn/learning" style="--i:0">
        <span class="hm-next-pic">${art("x-rocket")}</span>
        <span class="hm-next-t"><small>Your next LEAP activity ${rays("s")}</small><b>Find a problem worth solving</b><span>Continue Module 4 · Picking the best problem</span></span>
        <span class="hm-next-bulb" aria-hidden="true">${art("x-lifelab")}</span>
        <span class="hm-meter"><span class="hm-bar" role="img" aria-label="62 percent done"><i style="--w:62%"></i></span><em>62%</em></span>
        <span class="hm-btn sun">Continue ${ic("arrow")}</span>
      </a>

      <section class="hm-sec" aria-labelledby="hm-my">
        <header class="hm-head">${rays("l")}<h2 id="hm-my">My Skilido</h2><p>Pick up where you left off, ${DEMO.name}!</p></header>
        <div class="hm-mine">${my.map(([obj, a, b, c, t, s, h], i) => `<a class="hm-card hm-my" href="${h}" style="--a:${a};--b:${b};--c:${c};--i:${i}"><span class="hm-art">${rays()}${art(obj)}</span><span class="hm-t"><b>${t}</b><small>${s}</small></span><span class="hm-go">${ic("arrow")}</span></a>`).join("")}</div>
      </section>

      <section class="hm-sec" aria-labelledby="hm-up">
        <header class="hm-head">${rays("l")}<h2 id="hm-up">Coming up</h2><p>Live sessions and events.</p></header>
        <div class="hm-rows">
          <a class="hm-row" href="#/learn/learning" style="--c:#F26B1D;--c2:#FB923C;--i:0"><span class="hm-row-ic">${ic("rocket")}</span><span><b>LEAP class · Picking the best problem</b><small>Learn · with Ms. Priya</small></span><span class="hm-chip blue">${ic("cal")}Tuesday</span></a>
          <a class="hm-row" href="${PLATFORMS.spotlight.url}" data-x="spotlight" style="--c:#C026D3;--c2:#E879F9;--i:1"><span class="hm-row-ic">${ic("cal")}</span><span><b>Spotlight 2027 school registrations</b><small>Opens spotlight.skilido.com</small></span><span class="hm-chip pink">${ic("ext")}Open now</span></a>
        </div>
      </section>

      <footer class="hm-foot"><p>© 2026 ADK Education Park Private Limited · <a href="https://skilido.com/privacy">Privacy</a> · <a href="https://skilido.com/terms">Terms</a> · <a href="mailto:support@skilido.com">Help</a></p><i aria-hidden="true"></i>
        <nav aria-label="More Skilido platforms"><a href="${PLATFORMS.spotlight.url}" data-x="spotlight">${ic("mic")}Spotlight ${ic("ext")}</a>${hide.includes("club") ? "" : `<a href="${PLATFORMS.club.url}" data-x="club">${ic("users")}Icons Family Club ${ic("ext")}</a>`}</nav></footer>

    </div>`;
  }
  function bindHome() {
    syncHome();
    $$(".hm-card, .hm-hero").forEach((t) => t.addEventListener("pointermove", (e) => { const r = t.getBoundingClientRect(); t.style.setProperty("--mx", `${e.clientX - r.left}px`); t.style.setProperty("--my", `${e.clientY - r.top}px`); }));
    if (reduce.matches || !("IntersectionObserver" in window)) return;
    $(".hm")?.classList.add("hm-anim");
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("hm-on"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px" });
    $$(".hm-sec, .hm-next, .hm-foot").forEach((el) => io.observe(el));
  }

  // illustrated banner for every inner tab: title on the left, a floating 3D object on the right
  const BANNER_ART = { "My courses": "x-learn", "My training": "x-ayati", "Tasks": "x-myclip", "Live sessions": "x-mic", "Workshops": "x-mic", "Assignments": "x-clip2", "Resources": "x-folder", "Add a child": "x-qhouse", "Assessments": "x-qshield", "LEAP": "x-fly", "Home tasks": "x-qhouse", "My skills": "x-mychart", "Evidence": "x-qvideo", "Growth journey": "x-schart", "Recommendations": "x-lifelab",
    "Badges": "t-stickers", "Courses": "x-capbook", "Modules": "x-books", "Live": "x-mic", "Certificates": "x-qshield", "Open challenges": "x-lifelab", "Post a challenge": "x-clip2" };
  const banner = (icon, title, sub) => `<section class="pbx3 rv">${deco()}<div class="pbx3-t"><h1 tabindex="-1">${title}</h1>${sub ? `<p>${sub}</p>` : ""}</div><span class="pbx3-art float" aria-hidden="true">${BANNER_ART[title] ? art(BANNER_ART[title]) : gi(icon, null, "gi-lg")}</span></section>`;

  /* ================= PRODUCT PORTALS (inside Skilido) ================= */
  function productHTML(k, tab, study, id) {
    const p = k === "learn" && isParent() ? { ...PRODUCTS.learn, name: "Growth", icon: "trend", c: "#4F46E5", d: "#27238A", t: "#EEF0FF" } : PRODUCTS[k];
    return `
    <div class="prod" data-prod="${k}" style="--c:${p.c};--d:${p.d};--t:${p.t}">
      <div class="lnav">
        <div class="lnav-in${ME && ME.learn && ME.role === "teacher" ? " solo" : ""}">
          <a class="ln-t" href="#/${k}/${tabsOf(k)[0][0]}"><span class="gi gi-xs">${ic(p.icon)}</span><span>${p.name}</span></a>
          <nav class="ltabs" aria-label="${p.name} sections"${tabsOf(k).length < 2 ? ' style="display:none"' : ""}><span class="lpill" aria-hidden="true"></span>${tabsOf(k).map(([t, l, i]) => `<a class="lt" data-tab="${t}" href="#/${k}/${t}">${ic(i)}<span>${l}</span></a>`).join("")}</nav>
          ${realPane(k) || (k === "learn" && isParent()) ? "" : `<span class="ln-demo" title="Designed preview with sample data">Preview</span>`}
        </div>
      </div>
      <div id="pane" class="pane">${paneHTML(k, tab, study, id)}</div>
    </div>`;
  }
  function bindProduct(k, tab) { requestAnimationFrame(() => setTabs(tab, false)); }
  function setTabs(tab, anim = true) {
    const nav = $(".ltabs"); if (!nav) return; if (cur && cur.p) tab = topTab(cur.p, tab);
    $$(".lt", nav).forEach((a) => a.dataset.tab === tab ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
    const a = $(`.lt[data-tab="${tab}"]`, nav), pill = $(".lpill", nav);
    if (!a || !pill) return;
    pill.style.transition = anim ? "" : "none";
    pill.style.width = a.offsetWidth + "px";
    pill.style.transform = `translateX(${a.offsetLeft}px)`;
    nav.scrollTo({ left: a.offsetLeft - (nav.clientWidth - a.offsetWidth) / 2, behavior: anim && !reduce.matches ? "smooth" : "auto" });
  }
  addEventListener("resize", () => cur.view === "product" && setTabs(cur.tab, false));
  function realHTML(k, tab, study, id) {
    const P = window.SkilidoPortal; if (!P || !P.ready()) return skeleton(3);
    if (study) return P.html(study, id);
    const par = ME.role === "parent", view = { overview: par ? "kids" : "learn", tasks: "tasks", live: "live", progress: "growth", resources: "resources", add: "addchild", assess: "assess", books: "books", challenges: "lab", teach: "teach", classwork: "classwork", review: "review" }[tab] || "learn";
    const B = { "learn/overview": null, "ayati/overview": null, "learn/tasks": ["checkbox", "Tasks", "Hand in your work here. Your teacher's feedback and score appear when it is checked."], "learn/live": ["video", "Live sessions", "Register, join from here and watch recordings afterwards."], "learn/add": ["plus", "Add a child", "Connect your child with the school slip, or add them directly."],
      "ayati/tasks": ["checkbox", "Assignments", "Practical tasks from your training, with feedback from Ayati Academy."], "ayati/live": ["video", "Workshops", "Live training with Ayati facilitators. Attendance is recorded when you join."], "ayati/resources": ["folder", "Resources", "Workshop recordings, handouts and a guide for every training session."] }[`${k}/${tab}`];
    return (B ? banner(...B) : "") + P.html(view);
  }
  const paneHTML = (k, tab, study, id) => k === "learn" && isParent() ? subNav(k, tab) + growthPane(tab) : realPane(k) ? (study ? "" : subNav(k, tab)) + realHTML(k, tab, study, id) : ({ learn: learnPane, ayati: ayatiPane, passport: passportPane, lifelab: lifelabPane })[k](tab) + (EXTRA[`${k}/${tab}`] ? EXTRA[`${k}/${tab}`]() : "");
  // a row of illustrated "how it works" / "next up" cards
  const how3 = (id, title, sub, items) => `<section class="sec3">${secHead(id, title, sub)}<div class="grid3 g-how">${items.map(([obj, t, d, c = "#7C3AED", href], i) =>
    `<${href ? `a href="${href}"${href.startsWith("http") ? ` data-x="${Object.keys(PLATFORMS).find((k) => PLATFORMS[k].url === href)}"` : ""}` : "div"} class="how3 rv" style="--c:${c};--i:${i}"><span class="how3-obj">${art(obj)}</span><span class="how3-n">${i + 1}</span><b>${t}</b><p>${d}</p></${href ? "a" : "div"}>`).join("")}</div></section>`;
  // extra sections for the inner tabs, so none of them opens half-empty
  const EXTRA = {
    "passport/skills": () => how3("pr-h", "Where to practise each skill", "Every skill has a place to grow inside Skilido.", [
      ["x-qbook", "Communication", "Stories and speaking cards in 3L.", "#0A84FF", "#/learn/stories"],
      ["x-mic", "Confidence", "Perform on the Spotlight stage.", "#F26B1D", PLATFORMS.spotlight.url],
      ["x-lifelab", "Critical Thinking", "LEAP lessons: picking the best problem.", "#EAB308", "#/learn/leap"],
      ["x-qshield", "Problem-Solving", "Class projects with real teams.", "#16A34A", "#/learn/leap"]]),
    "passport/timeline": () => {
      const v = 2, pp = 1, la = 1;
      return `<section class="stats3 rv">${[["x-qshield", v, "Verified by teachers"], ["t-stickers", pp, "Participation records"], ["x-myclip", la, "Learning activity"]].map(([obj, n, l], i) => `<div style="--i:${i}"><span class="st3-obj">${art(obj)}</span><span><b>${n}</b><small>${l}</small></span></div>`).join("")}</section>
      <p class="fine">${ic("shield")}Only verified evidence moves a skill level. Participation and learning activity are shown for the full picture.</p>`;
    },
    "passport/recs": () => how3("why-h", "Practise at home this week", "Ten-minute ideas that build the same skills.", [
      ["x-masks", "Act it out", "Play the Crow's lines together and swap roles.", "#C026D3", "#/learn/home"],
      ["x-mic", "One-minute talk", "Dharshit explains a water-saving idea at dinner.", "#0A84FF", "#/learn/home"],
      ["x-books", "Story order", "Shuffle the sequencing cards and rebuild the story.", "#7C3AED", "#/learn/stories"]]),
    "passport/badges": () => `<section class="sec3">${secHead("nx-h", "Next badges to earn", "Each one needs teacher-verified evidence.")}
      <div class="grid3 g-next">${[["x-fly", "First Venture", "Sell your LEAP product on Sales Day.", 62, "#F26B1D", "#/learn/leap"], ["x-qshield", "Team Player", "Finish a class project with your team.", 75, "#16A34A", "#/lifelab/challenges"], ["x-headph", "Great Listener", "Retell three stories in your own words.", 40, "#7C3AED", "#/learn/stories"]]
        .map(([obj, t, d, pc, c, href], i) => `<a class="nxb rv" href="${href}" style="--c:${c};--i:${i}"><span class="nxb-obj">${art(obj)}</span><span class="nxb-t"><b>${t}</b><small>${d}</small><span class="prow-bar"><span class="bar3"><span style="--w:${pc}%"></span></span><em>${pc}%</em></span></span></a>`).join("")}</div></section>
      ${how3("hb-h", "How badges work", "", [["x-qvideo", "Show it", "Dharshit does the activity in class, at home or on stage."], ["x-myclip", "Check it", "A teacher or Skill Champion checks it against the rubric."], ["t-stickers", "Earn it", "The badge appears here and on his Skill Passport."]])}`,
    "ayati/programs": () => {
      const dn = PROGRAMS.reduce((a, x) => a + x[3], 0), n = PROGRAMS.reduce((a, x) => a + x[4], 0);
      return `<section class="stats3 rv">${[["x-books", `${dn}/${n}`, "Modules completed"], ["x-qshield", String(PROGRAMS.length), "Certification tracks"], ["x-mic", "2", "Live sessions this week"]].map(([obj, v, l], i) => `<div style="--i:${i}"><span class="st3-obj">${art(obj)}</span><span><b>${v}</b><small>${l}</small></span></div>`).join("")}</section>`
        + how3("pt-h", "Which track is right for you?", "Pick by the grades you teach.", [
        ["x-masks", "LKG to Grade 2", "3L Facilitation: story, drama and speaking.", "#C026D3"],
        ["x-fly", "Grades 3 to 10", "LEAP Facilitation: ventures and problem-solving.", "#F04E23"],
        ["x-qshield", "Any grade", "Skill Champion: assessing with the rubric.", "#16A34A"]]);
    },
    "ayati/live": () => how3("hl-h", "How live sessions work", "Join from inside Skilido, nothing to install.", [["x-myclip", "Register", "Tap Remind me or Register on any session."], ["x-mycal", "Get a reminder", "Skilido notifies you 30 minutes before."], ["x-qvideo", "Join live", "The join link opens here at start time."]]),
    "ayati/certificates": () => how3("hc-h", "Every certificate can be verified", "Schools and employers check it with one link.", [["x-capbook", "Complete the course", "Finish every module and the practice task."], ["x-qshield", "Get verified", "An Ayati assessor reviews your final task."], ["x-folder", "Share it", "Download the PDF or share the verification link."]]),
    "learn/stories": () => how3("sw-h", "How a 3L story session works", "One story, five short steps, about 30 minutes.", [
      ["x-headph", "Listen", "Hear the story read aloud with expression.", "#0A84FF"],
      ["x-qbook", "Understand", "New words, the order of events and why things happened.", "#7C3AED"],
      ["x-masks", "Become", "Act out a character with the puppets and masks.", "#C026D3"],
      ["x-mic", "Speak & reflect", "Retell it in your own words and share what you learnt.", "#F26B1D"]])
      + how3("sh-h", "Keep the story going at home", "Small ideas for the rest of the week.", [
      ["x-masks", "Swap roles", "Dharshit plays the Crow, you play the narrator.", "#C026D3", "#/learn/home"],
      ["x-books", "Draw the ending", "Make a new ending and tell it at dinner.", "#0A84FF", "#/learn/home"],
      ["x-qshield", "Quick quiz", "Five friendly questions on Story 6.", "#16A34A", "#/learn/assess"]]),
    "learn/leap": () => how3("lp-h", "The LEAP venture journey", "Eight modules from an idea to Sales Day.", [
      ["x-lifelab", "Spot a problem", "Modules 1–4: notice, ask and pick the best problem.", "#EAB308"],
      ["x-myclip", "Plan the solution", "Modules 5–6: design it, cost it, test it.", "#0A84FF"],
      ["x-fly", "Build the venture", "Module 7: the team runs it as a company on FLY.", "#F04E23", PLATFORMS.fly.url],
      ["x-bazaar", "Sales Day", "Module 8: sell the product on FLY Bazaar.", "#F59E0B", PLATFORMS.bazaar.url]])
      + how3("lps-h", "Skills LEAP builds", "Each module adds evidence to the Skill Passport.", [
      ["x-mic", "Confidence", "Pitching to classmates and parents.", "#F26B1D", "#/passport/skills"],
      ["x-qchart", "Critical thinking", "Comparing problems and choosing one.", "#16A34A", "#/passport/skills"],
      ["x-headph", "Teamwork", "Working in a venture team of four.", "#7C3AED", "#/passport/skills"]]),
    "learn/home": () => how3("hm-h", "More ten-minute ideas", "No kit needed. Each one builds a Skill Passport skill.", [
      ["x-mic", "One-minute talk", "Dharshit explains something learnt today.", "#0A84FF"],
      ["x-books", "Story order", "Shuffle the sequencing cards and rebuild the story.", "#7C3AED"],
      ["x-qhouse", "Spot a problem", "Find one small problem at home and suggest a fix.", "#16A34A"],
      ["x-masks", "Feelings charades", "Act a feeling without words; others guess.", "#C026D3"]])
      + `<p class="fine">${ic("shield")}Ticked tasks show on the Skill Passport as learning activity. Only teacher-verified evidence moves a skill level.</p>`,
    "ayati/modules": () => how3("mw-h", "How each module works", "About 45 minutes, done at your own pace.", [
      ["x-qvideo", "Watch", "A short video of the method in a real class.", "#7C3AED"],
      ["x-books", "Read", "The facilitator notes and a one-page summary.", "#0A84FF"],
      ["x-myclip", "Practise", "Try it with your class and upload one piece of evidence.", "#16A34A"],
      ["x-qshield", "Check", "A short quiz unlocks the next module.", "#F59E0B"]])
      + how3("mr-h", "Classroom resources", "Ready to print or project.", [
      ["x-folder", "Lesson plans", "Week-by-week plans for 3L and LEAP.", "#0A84FF"],
      ["x-qshield", "Rubric cards", "The five-level rubric for each skill.", "#16A34A"],
      ["x-masks", "Story kits", "Puppet scripts and speaking cards.", "#C026D3"]]),
    "passport/journey": () => how3("jn-h", "How a skill moves up a level", "Every move has a source you can open.", [
      ["x-qvideo", "Practise", "Dharshit uses the skill in class, at home or on stage.", "#0A84FF"],
      ["x-myclip", "Evidence", "A teacher records a video, photo or note.", "#7C3AED"],
      ["x-qshield", "Verify", "It is scored against the five-level rubric.", "#16A34A"],
      ["x-schart", "Level up", "The new level appears here and in Evidence.", "#F59E0B", "#/passport/timeline"]])
      + how3("jx-h", "Next review", "Teacher reviews happen every term.", [
      ["x-mycal", "Term 2 review", "12 February · Ms. Priya, Accord School.", "#7C3AED"],
      ["x-lifelab", "Before then", "Finish your LEAP project for Problem-Solving.", "#16A34A", "#/learn/leap"],
      ["x-mic", "Spotlight entry", "A stage performance counts towards Confidence.", "#C026D3", PLATFORMS.spotlight.url]]),
    "lifelab/post": () => how3("gc-h", "What makes a good challenge", "Reviewers look for these three things.", [["x-qhouse", "Real and local", "A problem children can see at school, at home or nearby.", "#16A34A"], ["x-qshield", "Safe to solve", "No risk, no money, and an adult nearby.", "#F59E0B"], ["x-schart", "Clear success", "A result you can measure in two to three weeks.", "#0A84FF"]]),
  };

  /* ---------- shared building blocks ---------- */
  // glossy icon tile, the signature element of the portal design
  // New generated artwork is independent from the semantic interface.
  const SPRITES = {
    "x-learn":0,"x-qbook":0,"x-mybook":0,"x-sbook":0,"t-books":0,
    "x-passport":1,"x-qchart":1,"x-mychart":1,"x-schart":1,
    "x-fly":2,"x-rocket":2,"rocket":2,"prog-rocket":2,
    "x-bazaar":3,"x-ayati":4,"ic-ayati":4,"x-capbook":4,
    "x-lifelab":5,"x-bulbbooks":5,"x-myclip":6,"x-clip2":6,
    "x-mycal":7,"x-scal":7,"x-qshield":8,"x-qvideo":9,
    "x-qhouse":10,"x-headph":11,"x-books":12,"x-masks":13,
    "t-stage":13,"x-mic":14,"x-micbooks":14,"t-speak":14,"x-clapper":15
  };
  const TOOL_ICONS = {"t-seq":"layers","t-dice":"dice","t-words":"msg","t-puppets":"users","t-journey":"book","t-family":"heart","t-stickers":"star","x-folder":"folder","x-trophy":"award","x-club":"users"};
  const art = (name, alt = "", cls = "") => {
    if (Object.hasOwn(SPRITES,name)) {
      const n=SPRITES[name], x=(n%4)*100/3, y=Math.floor(n/4)*100/3;
      return `<span class="art art-sprite ${cls}" style="background-position:${x}% ${y}%" ${alt ? `role="img" aria-label="${esc(alt)}"` : 'aria-hidden="true"'}></span>`;
    }
    if (TOOL_ICONS[name]) return `<span class="art art-drawn ${cls}" aria-hidden="true">${ic(TOOL_ICONS[name])}</span>`;
    const generated = ["teacher","expert","course-1","course-2","vid-1","vid-2","vid-3","vid-4"].includes(name) ? "educators" : name === "aarav" ? "student" : null;
    return `<img class="art ${cls}" src="${generated ? `assets/generated/${generated}-v1.webp` : `assets/art/${name}.webp?v=4`}" alt="${esc(alt)}" decoding="async" loading="lazy">`;
  };
  const learningScene = (kind) => `<span class="scene scene-kind-${kind}" aria-hidden="true"><span class="scene-hill"></span><span class="scene-podium"></span>${kind === "teachers" ? '<img class="scene-educators" src="assets/generated/educators-v1.webp" alt="">' : `${kind === "kits" ? '<img class="scene-kits" src="assets/generated/kits-v1.webp" alt="">' : `<span class="scene-books">${art("x-books")}</span><span class="scene-rocket">${art("x-fly")}</span>`}<img class="scene-student" src="assets/generated/student-v1.webp" alt="">`}<span class="scene-spark scene-spark-a">${ic("sparkle")}</span><span class="scene-spark scene-spark-b">${ic("sparkle")}</span><span class="scene-book">${ic("book")}</span><span class="scene-cloud scene-cloud-a"></span><span class="scene-cloud scene-cloud-b"></span></span>`;
  const deco = () => `<span class="deco" aria-hidden="true"><i class="d1"></i><i class="d2"></i><i class="d3"></i><i class="d4"></i><i class="d5"></i><i class="st s-a">${ic("sparkle")}</i><i class="st s-b">${ic("star")}</i></span>`;
  const dzi = (n, cls = "") => `<img class="dzi ${cls}" src="assets/dz/${n}.webp?v=1" alt="" decoding="async" loading="lazy">`;
  const DZ_SK = { "Communication": "pp-sk1", "Confidence": "pp-sk2", "Critical Thinking": "pp-sk3", "Problem-Solving": "pp-sk4" };
  const gi = (icon, c, size = "") => `<span class="gi ${size}"${c ? ` style="--c:${c}"` : ""}>${ic(icon)}</span>`;
  const swoosh = (word) => `<span class="sw">${word}<svg viewBox="0 0 220 22" preserveAspectRatio="none" aria-hidden="true"><path d="M4 15 C 60 4, 150 3, 216 12"/></svg></span>`;
  const ring = (pct, c, cls = "") => `<div class="ring ${cls}" style="--c:${c};--to:${pct}" role="img" aria-label="${pct} percent"><div><b data-count="${pct}">0</b><small>%</small></div></div>`;
  const bar = (pct, c) => `<span class="bar"${c ? ` style="--c:${c}"` : ""}><span style="--w:${pct}%"></span></span>`;
  const rows = (list, accent) => `<div class="card list rv">${list.map(([s, t, d, tag], i) => `<div class="row" style="--i:${i}"><span class="st st-${s}" style="--a:${accent}">${ic(s === "done" ? "check" : s === "now" ? "play" : "lock")}</span><span class="row-t"><b>${t}</b><small>${d}</small></span>${tag ? `<span class="tag tag-now">${tag}</span>` : ""}</div>`).join("")}</div>`;
  const head = (title, sub, more) => `<div class="sec-h rv"><div><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ""}</div>${more || ""}</div>`;
  // big hero banner for each product's first tab
  const hero = (title, sub, art, ctas = "") => `
    <section class="phx" data-tilt>${deco()}
      <div class="phx-copy"><h1 tabindex="-1">${title}</h1><p>${sub}</p>${ctas ? `<div class="ctas">${ctas}</div>` : ""}</div>
      <div class="phx-art" aria-hidden="true">${art}<i class="ray r1"></i><i class="ray r2"></i><i class="ray r3"></i></div>
    </section>`;

  /* ================= LEARN ================= */
  const TODOS = [["t1", "rocket", "#F26B1D", "Picking the best problem", "LEAP lesson", "Due Fri"], ["t2", "mask", "#C026D3", "Rehearse the Crow's lines", "3L · with family", "Due Sat"], ["t3", "mic", "#0A84FF", "Neighbourhood interview", "Home task", "Due Sun"]];
  function learnPane(tab) {
    if (tab === "overview") {
      const tiles = [["x-qbook", "#0A84FF", "Learn", "Watch · read · understand", "#/learn/stories"], ["x-qchart", "#16A34A", "Practise", "Try activities, build skills", "#/learn/leap"],
        ["x-qshield", "#F59E0B", "Assessment", "Quizzes and self-checks", "#/learn/assess"], ["x-qvideo", "#7C3AED", "Join class", "Live and virtual sessions", "scroll:classes"], ["x-qhouse", "#E11D74", "Home tasks", "Do them together", "#/learn/home"]];
      return hero(`Learn. Practise. ${swoosh("Prove.")}`, `${DEMO.child}'s 3L and LEAP learning space.`,
        `<span class="hero-pic hero-scene">${learningScene("learn")}</span>`,
        `<a class="btn btn-sun" href="#/learn/leap">Continue LEAP ${ic("arrow")}</a><a class="btn btn-glass" href="#/learn/stories">Open Story 6 ${ic("chev")}</a>`) + `
      <nav class="grid3 g-quick" aria-label="Learning shortcuts">${tiles.map(([obj, c, t, sub, href], i) => href.startsWith("scroll:")
        ? c3({ tag: "button", attrs: `type="button" data-scroll="${href.slice(7)}"`, c, obj, title: t, sub, i, cls: "c3-tile" })
        : c3({ attrs: `href="${href}"`, c, obj, title: t, sub, i, cls: "c3-tile" })).join("")}</nav>

      <div class="duo">
        <section class="panel rv" aria-labelledby="cp-h">
          <h2 id="cp-h" class="panel-h">My current programmes</h2>
          <a class="prow" href="#/learn/leap" style="--c:#F26B1D"><span class="thumb-cut">${art("x-rocket")}</span><span class="prow-t"><b>LEAP · Young Founders</b><small>Module 4: Find a problem worth solving</small><span class="prow-bar"><span class="bar3"><span style="--w:62%"></span></span><em>62%</em></span></span><span class="go3">${ic("arrow")}</span></a>
          <a class="prow" href="#/learn/stories" style="--c:#C026D3"><span class="thumb-cut">${art("x-masks")}</span><span class="prow-t"><b>3L Dramatics · Season 2</b><small>Story 6: The Clever Crow</small><span class="prow-bar"><span class="bar3"><span style="--w:40%"></span></span><em>40%</em></span></span><span class="go3">${ic("arrow")}</span></a>
        </section>
        <section class="panel rv" aria-labelledby="td-h">
          <h2 id="td-h" class="panel-h">To do next <span class="count" id="todo-count"></span></h2>
          <ul class="todos">${TODOS.map(([id, i, c, t, sub, due], n) => `<li class="todo ${done.has(id) ? "is-done" : ""}" style="--c:${c};--i:${n}">
            <button class="tick" data-todo="${id}" aria-pressed="${done.has(id)}" aria-label="Mark “${t}” done"><span class="tk-i">${ic(i)}</span>${ic("check", "ic tk-c")}</button>
            <span class="todo-t"><b>${t}</b><small>${sub}</small></span><span class="due">${due}</span></li>`).join("")}</ul>
        </section>
      </div>

      <section class="panel panel3 rv" id="classes" aria-labelledby="uc-h">${deco()}
        ${secHead("uc-h", "Upcoming classes", "Live and curated sessions for real-world learning.", `<a class="tlink" href="#/learn/leap">See LEAP ${ic("chev")}</a>`)}
        <div class="classes">
          <div class="cls3" style="--c:#0A84FF"><span class="cls3-pic">${art("teacher", "Ms. Priya, LEAP teacher")}<span class="badge-live"><i></i>Next</span></span>
            <span class="cls-t"><b>LEAP class</b><span>Picking the best problem</span><small>${ic("cal")}Tuesday · with Ms. Priya</small></span>
            <button class="btn btn-acc btn-sm" data-join>${ic("play")}<span>Remind me</span></button></div>
          <div class="cls3" style="--c:#C026D3"><span class="cls3-pic cls3-obj">${art("x-trophy", "3L performance day")}</span>
            <span class="cls-t"><b>3L performance day</b><span>The Clever Crow</span><small>${ic("cal")}Saturday · at school</small></span>
            <button class="btn btn-acc btn-sm" data-join>${ic("play")}<span>Remind me</span></button></div>
        </div>
      </section>

      <section class="stats3 rv">${[["x-sbook", "16", "Original story episodes"], ["x-schart", "192", "Structured sessions"], ["x-scal", "32", "Planned performances"]].map(([obj, n, l], i) => `<div style="--i:${i}"><span class="st3-obj">${art(obj)}</span><span><b data-count="${n}">0</b><small>${l}</small></span></div>`).join("")}</section>

      <section class="sec3">${secHead("tl-h", `Three Ls. One confident ${swoosh("child.")}`, "Each story is built to grow all three, together.")}
        <div class="grid3 g-three">${[["msg", "Language", "New words, narration and the courage to speak up in front of others.", "#0A84FF", "#/learn/stories"], ["grid", "Logic", "Story order, cause and effect, and solving the problem inside every tale.", "#7C3AED", "#/learn/leap"], ["heart", "Life skills", "Honesty, teamwork and empathy, learned by becoming the characters.", "#F04E23", "#/learn/home"]]
          .map(([i, t, d, c, href], n) => `<a class="l3 rv" href="${href}" style="--c:${c};--i:${n}">${gi(i, c, "gi-md")}<span><b>${t}</b><p>${d}</p></span><span class="go3" aria-hidden="true">${ic("arrow")}</span></a>`).join("")}</div></section>`;
    }
    if (tab === "stories") {
      const steps = [["x-headph", "Listen", "to a story", "ok"], ["x-books", "Understand", "words, order and reasons", "ok"], ["x-masks", "Become", "a character on stage", "now"], ["x-mic", "Speak", "alone, as yourself", ""], ["x-clip2", "Reflect", "on how you grew", ""]];
      const tools = [["t-books", "Storybooks"], ["t-seq", "Story sequencing cards"], ["t-dice", "Story dice"], ["t-words", "Words of the day"], ["t-speak", "My speaking cards"], ["t-puppets", "Finger puppets"], ["t-stage", "Little stage mat"], ["t-journey", "3L Journey Book"], ["t-family", "Family challenge cards"], ["t-stickers", "Achievement stickers"]];
      return hero(`Learn with ${swoosh("Stories.")}`, "A step-by-step learning journey that builds language, confidence and life skills.",
        `<span class="hero-pic hero-scene">${learningScene("kits")}</span>`) + `
      <ol class="grid3 g-steps" aria-label="Every 12-session cycle">${steps.map(([obj, t, d, st], i) => `<li class="step3 rv ${st}" style="--i:${i}"><span class="s3-n">${st === "ok" ? ic("check") : i + 1}</span><span class="s3-t"><b>${t}</b><small>${d}</small></span><span class="s3-obj">${art(obj)}</span></li>`).join("")}</ol>

      <section class="sec3">${secHead("sb-h", "Everything in the StoryBox.", "Ten hands-on tools for school and home.", "", true)}
        <div class="grid3 g-tools">${tools.map(([obj, t], i) => `<button type="button" class="tool3 rv" style="--i:${i}" data-toast="${t}: part of the 3L StoryBox, used in class and at home."><span class="tool3-obj">${art(obj)}</span><b>${t}</b><span class="go3" aria-hidden="true">${ic("arrow")}</span></button>`).join("")}</div></section>

      <section class="band3 rv">${deco()}<span class="band3-obj">${art("x-clapper")}</span><div><h2>Rehearse together tonight. <i class="rays rays-w" aria-hidden="true"></i></h2><p>Play the Crow's lines with ${DEMO.child} for ten minutes and record his practice.</p></div><a class="btn btn-white" href="#/learn/home">See home tasks ${ic("arrow")}</a></section>
      <details class="story-library"><summary>Story 6 and the Season 2 library ${ic("down")}</summary>      <div class="card feature rv">
        <button class="video" data-toast="Video playback arrives when Learn launches."><span class="vplay">${ic("play")}</span><span class="vcap">The Clever Crow · rehearsal · 2:14</span></button>
        <div class="fr-b"><span class="tag tag-now">Now</span><b>Story 6 · The Clever Crow</b><p>A thirsty crow finds a clever way to reach the water. Dharshit plays the Crow and practises the narrator's lines.</p>
          <div class="fr-row"><span>${ic("cal")}Performance Saturday</span><span>${ic("clock")}12 sessions</span></div></div>
      </div>

      ${head("Season 2", "16 original episodes")}
      ${rows([["done", "1 · The Mango Tree Gang", "Performed"], ["done", "2 · The Brave Little Ant", "Performed"], ["done", "3 · Sharing the Sun", "Performed"], ["done", "4 · The Lost Kite", "Performed"], ["done", "5 · The Honest Woodcutter", "Performed · video reviewed"], ["now", "6 · The Clever Crow", "Rehearsing", "Now"], ["lock", "7 · The Lion and the Mouse", "Unlocks after Story 6"], ["lock", "8 · The Talking Drum", "Coming up"]], "#0A84FF")}

</details>`;
    }
    if (tab === "assess") {
      const sc = ["Still learning", "Getting there", "I can do it!"];
      return banner("checkbox", "Assessments", "Quick quizzes and activities to check what you've learned") + `
      <section class="sec3">${secHead("qz-h", "Self-assessment quizzes", "Short, friendly quizzes. Try as many times as you like.")}
        <div class="grid3 g-quiz">${QUIZZES.map((q, i) => quizCard(q, i)).join("")}</div></section>

      <section class="panel panel3 rv" aria-labelledby="sc-h">${deco()}
        ${secHead("sc-h", "How am I doing?", "Pick how you feel about each skill. There are no wrong answers.")}
        <div class="scx">${SKILLS.map(([n], i) => { const [icn, c] = SK_STYLE[n]; return `<div class="scx-row" style="--c:${c};--i:${i}">${gi(icn, c, "gi-sm")}<b>${n}</b><div class="scx-opts" role="radiogroup" aria-label="${n}">${sc.map((l, k) => `<button type="button" role="radio" class="scx-o" data-sc="${n}" data-v="${k}" aria-checked="${selfCheck[n] === k}">${l}</button>`).join("")}</div></div>`; }).join("")}</div>
        <button class="btn btn-acc" id="sc-save" style="--c:#2563EB">${ic("check")}Save my self-check</button>
      </section>

      <section class="sec3">${secHead("pa-h", "Practice activities", "Hands-on tasks that build the same skills.")}
        <div class="grid3 g-pact">${PRACTICE.map(([id, obj, c, t, d, m], n) => `<div class="act pact rv ${done.has(id) ? "is-done" : ""}" style="--i:${n};--c:${c}"><span class="pact-obj">${art(obj)}</span><div class="act-t"><b>${t}</b><p>${d}</p><small>${ic("clock")}${m}</small></div><button class="act-btn" data-act="${id}" aria-pressed="${done.has(id)}">${ic("check")}<span>${done.has(id) ? "Done" : "Mark done"}</span></button></div>`).join("")}</div></section>
      <p class="fine">${ic("shield")}Quizzes and self-checks are for practice. They show as learning activity, never as a skill level.</p>`;
    }
    if (tab === "leap") return banner("rocket", "LEAP", "Leadership, Entrepreneurship and Achievement · Grades 3 to 10") + `
      <div class="card prog rv">${ring(62, "#0A84FF")}<div><span class="tag">Module 4</span><b class="pt">Find a problem worth solving</b><small>5 of 8 lessons · next class Tuesday</small></div></div>
      ${head("The venture journey", "One real venture every year")}
      <div class="journey6 rv">${["Spot a problem", "Research customers", "Design a solution", "Build a product", "Pitch", "Sell on Sales Day"].map((t, i) => `<span class="${i < 2 ? "ok" : i === 2 ? "now" : ""}" style="--i:${i}"><i>${i < 2 ? ic("check") : i + 1}</i>${t}</span>`).join("")}</div>
      ${head("Lessons")}
      ${rows([["done", "Spotting problems around you", "Completed · quiz 4/5"], ["done", "Talking to real users", "Completed · interview uploaded"], ["now", "Picking the best problem", "In progress · due Friday", "Now"], ["lock", "Sketching your first idea", "Unlocks next week"]], "#0A84FF")}
      <a class="card xlink rv" href="${PLATFORMS.fly.url}" data-x="fly" style="--x:#F04E23">${gi("rocket", "#F04E23")}<span><b>Build the venture on FLY</b><small>Teams run their company on fly.skilido.com</small></span>${ic("ext")}</a>`;
    const acts = [["a1", "Rehearse together", "Play the Crow's lines with Dharshit for 10 minutes. Record and upload the practice.", "15 min", "mask", "#C026D3"],
      ["a2", "Neighbourhood interview", "Ask Dharshit: “What's one thing that annoys people in our street?” Let them interview one neighbour.", "20 min", "mic", "#0A84FF"],
      ["a3", "Words of the day", "Use today's three words at dinner: thirsty, clever, pebble.", "5 min", "msg", "#16A34A"]];
    const doneActs = acts.filter(([id]) => done.has(id)).length;
    return banner("home", "Home tasks", "Small things you can do together this week") +
      `<div class="card wk3 rv"><span class="wk3-obj">${art("x-myclip")}</span><span class="wk3-t"><b><span id="wk-n">${doneActs}</span> of ${acts.length} done this week</b><small>About 40 minutes in total. Finished tasks show in the Skill Passport as learning activity.</small><span class="bar3"><span id="wk-bar" style="--w:${Math.round(doneActs / acts.length * 100)}%"></span></span></span></div>
      <div class="acts">${acts.map(([id, t, d, m, i, c], n) => `<div class="act rv ${done.has(id) ? "is-done" : ""}" style="--i:${n};--c:${c}">${gi(i, c)}<div class="act-t"><b>${t}</b><p>${d}</p><small>${ic("clock")}${m}</small></div><button class="act-btn" data-act="${id}" aria-pressed="${done.has(id)}">${ic("check")}<span>${done.has(id) ? "Done" : "Mark done"}</span></button></div>`).join("")}</div>
      <p class="fine">${ic("sparkle")}Home tasks show in the Skill Passport as learning activity, never as a skill score.</p>`;
  }

  /* ---------- self-assessment quizzes ---------- */
  const QUIZZES = [
    { id: "q1", obj: "x-masks", c: "#C026D3", title: "The Clever Crow", tag: "3L · Language", mins: 3, qs: [
      ["Why did the crow drop pebbles into the pot?", ["To make the water rise", "To break the pot", "To build a nest"], 0],
      ["What does “thirsty” mean?", ["Wanting to sleep", "Wanting a drink", "Wanting to play"], 1],
      ["Which word describes the crow best?", ["Lazy", "Clever", "Scared"], 1],
      ["What happened first in the story?", ["The crow drank the water", "The crow found a pot", "The crow flew home"], 1],
      ["What can we learn from the crow?", ["Give up quickly", "Think of a smart way", "Wait for someone else"], 1]] },
    { id: "q2", obj: "x-fly", c: "#F26B1D", title: "Picking the best problem", tag: "LEAP · Critical thinking", mins: 3, qs: [
      ["A good problem to solve is one that…", ["Only you have", "Many people really have", "Nobody can ever fix"], 1],
      ["What should you do before choosing a problem?", ["Talk to real people", "Guess quickly", "Copy a friend"], 0],
      ["Which of these is a real problem at school?", ["Long queues at the water tap", "The sky is blue", "Friday comes after Thursday"], 0],
      ["After picking a problem, the next step is…", ["Designing a solution", "Selling the product", "Forgetting about it"], 0]] },
    { id: "q3", obj: "t-words", c: "#16A34A", title: "Words of the day", tag: "3L · Vocabulary", mins: 2, qs: [
      ["A “pebble” is…", ["A small stone", "A tiny bird", "A kind of fruit"], 0],
      ["Someone “clever” is…", ["Quick at thinking", "Very tall", "Always sleepy"], 0],
      ["Which sentence uses “thirsty” correctly?", ["I am thirsty, may I have some water?", "The thirsty book is red.", "She ran thirsty to school."], 0]] },
  ];
  const quizBest = {};
  const selfCheck = {};
  const starsFor = (score, total) => (score === total ? 3 : score / total >= .6 ? 2 : score > 0 ? 1 : 0);
  const starRow = (n, cls = "") => `<span class="qstars ${cls}" aria-label="${n} of 3 stars">${[1, 2, 3].map((k) => `<i class="${k <= n ? "on" : ""}" style="--k:${k}">${ic("star")}</i>`).join("")}</span>`;
  const quizCard = (q, i) => { const b = quizBest[q.id];
    return `<div class="qcard rv" style="--c:${q.c};--i:${i}" id="card-${q.id}"><span class="qcard-obj">${art(q.obj)}</span><span class="tag">${q.tag}</span><b>${q.title}</b>
      <small>${q.qs.length} questions · about ${q.mins} min</small>
      <span class="qcard-best">${b ? `${starRow(starsFor(b, q.qs.length))}Best: ${b} of ${q.qs.length}` : "Not tried yet"}</span>
      <button class="btn btn-acc btn-sm" data-quiz="${q.id}">${b ? "Try again" : `Start quiz ${ic("arrow")}`}</button></div>`; };
  const PRACTICE = [
    ["p1", "x-books", "#7C3AED", "Retell the story in 5 pictures", "Draw five boxes and show the Crow's story in order. Then tell it aloud.", "20 min"],
    ["p2", "x-mic", "#0A84FF", "Interview a shopkeeper", "Ask one question: “What problem do your customers have?” Write the answer down.", "15 min"],
    ["p3", "t-words", "#16A34A", "Make a word wall", "Write today's words on cards and stick them where the family can see.", "10 min"],
    ["p4", "t-seq", "#F26B1D", "Sort the story cards", "Shuffle the sequencing cards and put the story back in order.", "10 min"],
  ];

  // quiz runs in a native <dialog>: focus is trapped, Esc closes it
  function openQuiz(id) {
    const q = QUIZZES.find((x) => x.id === id); if (!q) return;
    let dlg = $("#quiz");
    if (!dlg) {
      dlg = document.createElement("dialog"); dlg.id = "quiz"; dlg.className = "qz"; document.body.appendChild(dlg);
      dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
    }
    let k = 0, score = 0;
    const shell = (inner) => `<div class="qz-in" style="--c:${q.c}"><div class="qz-h"><span class="qz-obj">${art(q.obj)}</span><span><small>${q.tag}</small><b>${q.title}</b></span><button class="qz-x" aria-label="Close quiz" data-qz="close">${ic("x")}</button></div>${inner}</div>`;
    const step = () => {
      const [text, opts, ans] = q.qs[k];
      dlg.innerHTML = shell(`<div class="qz-prog"><span>Question ${k + 1} of ${q.qs.length}</span><span class="bar3"><span style="--w:${Math.round(k / q.qs.length * 100)}%"></span></span></div>
        <div class="qz-body" key="${k}"><p class="qz-q">${text}</p><div class="qz-opts">${opts.map((o, j) => `<button type="button" class="qz-o" data-j="${j}"><span class="qz-l">${"ABC"[j]}</span><span>${o}</span></button>`).join("")}</div>
        <p class="qz-fb" role="status" aria-live="polite"></p></div>
        <div class="qz-f"><button class="btn btn-acc" data-qz="next" hidden>${k + 1 < q.qs.length ? "Next question" : "See my result"} ${ic("arrow")}</button></div>`);
      $$(".qz-o", dlg).forEach((b) => b.addEventListener("click", () => {
        const j = +b.dataset.j, ok = j === ans; if (ok) score++;
        $$(".qz-o", dlg).forEach((x) => { x.disabled = true; if (+x.dataset.j === ans) x.classList.add("ok"); });
        if (!ok) b.classList.add("no");
        $(".qz-fb", dlg).innerHTML = ok ? `${ic("check")}Great thinking!` : `Not quite. The answer is <b>${opts[ans]}</b>.`;
        $(".qz-fb", dlg).className = "qz-fb " + (ok ? "good" : "try");
        const nx = $('[data-qz="next"]', dlg); nx.hidden = false; nx.focus();
      }));
      bindCommon();
    };
    const result = () => {
      const st = starsFor(score, q.qs.length);
      quizBest[q.id] = Math.max(quizBest[q.id] || 0, score);
      const msg = st === 3 ? "Perfect! You really know this." : st === 2 ? "Well done! Nearly all correct." : "Good try! Read it once more and try again.";
      dlg.innerHTML = shell(`<div class="qz-res">${starRow(st, "big")}<b class="qz-score">${score} of ${q.qs.length}</b><p>${msg}</p></div>
        <div class="qz-f two"><button class="btn btn-ghost" data-qz="again">Try again</button><button class="btn btn-acc" data-qz="close">Done</button></div>`);
      bindCommon();
      const card = $(`#card-${q.id}`); if (card) { const tmp = document.createElement("div"); tmp.innerHTML = quizCard(q, 0); const nc = tmp.firstElementChild; nc.classList.add("in"); card.replaceWith(nc); $("[data-quiz]", nc).addEventListener("click", () => openQuiz(q.id)); }
    };
    const bindCommon = () => {
      $$('[data-qz="close"]', dlg).forEach((b) => b.addEventListener("click", () => dlg.close()));
      const nx = $('[data-qz="next"]', dlg); if (nx) nx.addEventListener("click", () => { k++; k < q.qs.length ? step() : result(); });
      const ag = $('[data-qz="again"]', dlg); if (ag) ag.addEventListener("click", () => { k = 0; score = 0; step(); });
    };
    step();
    if (!dlg.open) dlg.showModal();
  }

  /* ================= SKILL PASSPORT ================= */
  const LEVEL_NAME = ["", "Beginning", "Emerging", "Developing", "Advancing", "Mastery"];
  const SK_STYLE = { Communication: ["msg", "#0A84FF"], Confidence: ["users", "#F26B1D"], "Critical Thinking": ["bulb", "#EAB308"], "Problem-Solving": ["grid", "#16A34A"] };
  const REC_LIST = [["rocket", "#F26B1D", "Picking the best problem", "LEAP lesson · due Friday", "Lesson", "#/learn/leap", "Critical Thinking"], ["traffic", "#EF4444", "Safer school gate", "Open challenge · community", "Challenge", "#/lifelab/open", "Problem-Solving"], ["mask", "#C026D3", "Rehearse the Crow's lines", "3L · speaking practice", "Practice", "#/learn/home", "Communication"]];
  function passportPane(tab) {
    if (tab === "overview") return passportOverview();
    { const e = passportData(); if (e && e.state === "ready" && !e.data.fly && ["skills", "timeline", "journey"].includes(tab)) return banner("idcard", PRODUCTS.passport.tabs.find((t) => t[0] === tab)[1], "") + `<section class="panel ppx-empty rv"><span class="ppx-empty-art">${art("x-passport")}</span><div><h2 class="panel-h">Nothing verified yet</h2><p class="muted">This fills in after a teacher or Skill Champion checks ${esc(DEMO.child)}'s first piece of evidence.</p><div class="ctas"><a class="btn btn-acc" href="#/passport" style="--c:#2563EB">Back to the passport</a></div></div></section>`; }
    if (tab === "skills") return banner("chart", "My skills", "A five-level rubric, verified by teachers") + `
      <div class="ppx-skills ppx-skills-l">${SKILLS.map(([n, v, f], i) => { const [icn, c] = SK_STYLE[n] || ["star", "#2563EB"]; return `<div class="ppx-skill rv" style="--c:${c};--i:${i}">${gi(icn, c, "gi-sm")}<span class="ppx-sk-t"><b>${n}</b><small>Level ${v} of 5 · ${LEVEL_NAME[v]}</small></span>${meter(v, f)}<span class="ppx-sk-d ${f && v > f ? "is-up" : ""}">${f && v > f ? `${ic("trend")}Up from Level ${f} at the last review` : "Steady since the last review"}</span><span class="ppx-next">${v < 5 ? `Next: Level ${v + 1} · ${LEVEL_NAME[v + 1]}` : "Top level reached"}</span></div>`; }).join("")}</div>
      <section class="sec3">${secHead("rb-h", "The five levels", "The same rubric is used in every school.")}<ol class="ppx-rubric rv">${LEVEL_NAME.slice(1).map((t, i) => `<li><b>${i + 1}</b><span>${t}</span></li>`).join("")}</ol></section>`;
    if (tab === "timeline") return banner("video", "Evidence", "Every level has a source") + `
      <div class="card tl rv">${[["v", "Confidence → Level 4", "12 Nov · Ms. Priya · Rubric assessment, LEAP pitch", "Verified"], ["p", "3L Dramatics Championship entry", "5 Nov · Spotlight · School round", "Participant"], ["v", "Save Water challenge", "28 Oct · LifeLab · Problem-Solving", "Verified"], ["a", "8 activities completed", "15 Oct · Learn", "Learning activity"]]
        .map(([t, a, b, p], i) => `<div class="tl-e tl-${t}" style="--i:${i}"><b>${a}</b><small>${b}</small><span class="tag ${t === "a" ? "tag-g" : t === "p" ? "tag-p" : ""}">${p}</span></div>`).join("")}</div>`;
    if (tab === "journey") return banner("trend", "Growth journey", "How each skill moved at the last teacher review") + `
      <div class="duo">
        <div class="panel rv"><h2 class="panel-h">Before and now</h2>${growth(false)}</div>
        <div class="panel rv"><h2 class="panel-h">Skill by skill</h2><div class="gj-list">${SKILLS.map(([n, v, f], i) => { const [icn, c] = SK_STYLE[n]; const moved = f && v > f;
          return `<div class="gj-row" style="--c:${c};--i:${i}">${gi(icn, c, "gi-sm")}<span><b>${n}</b><small>${f ? `L${f} → L${v} · ${LEVEL_NAME[v]}` : `First assessed at L${v} · ${LEVEL_NAME[v]}`}</small></span><span class="tag ${moved ? "" : "tag-g"}">${moved ? "+1 level" : f ? "Steady" : "New"}</span></div>`; }).join("")}</div>
          <p class="fine">${ic("shield")}Only rubric assessments by teachers or Skill Champions move a level.</p></div>
      </div>`;
    if (tab === "recs") return banner("bulb", "Recommendations", "Picked from the skills with the most room to grow") + `
      <div class="recgrid">${REC_LIST.map(([i, c, t, s, tag, href, sk], n) => `<a class="rec rec-l rv" href="${href}" style="--c:${c};--i:${n}"><span class="rec-art${n < 3 ? " rec-photo" : ""}">${n < 3 ? art("rec-" + (n + 1)) : gi(i, c, "gi-md")}</span><b>${t}</b><small>${s}</small><span class="rec-why">${ic("target")}Builds ${sk}</span><span class="rec-f"><span class="tag">${tag}</span><span class="go">${ic("arrow")}</span></span></a>`).join("")}</div>`;
    { const e = passportData(), earned = e && e.state === "ready" && e.data.fly ? e.data.fly.badges : [], next = ALL_BADGES.find((b) => !earned.includes(b));
      return banner("award", "Badges", "Earned through verified evidence") + `<section class="ppc-stats ppc-stats-row rv"><div><b>${earned.length}<i>/${ALL_BADGES.length}</i></b><small>Badges earned</small></div><div><b>${ALL_BADGES.length - earned.length}</b><small>Still to earn</small></div></section>
      <div class="ppx-badges">${ALL_BADGES.map((b, i) => { const on = earned.includes(b); return `<div class="ppx-badge rv ${on ? "" : "locked"}" style="--i:${i}"><span class="dz-medal-img">${dzi(on ? ["pp-b1", "pp-b2", "pp-b3", "pp-b4", "pp-b4"][ALL_BADGES.indexOf(b)] : "pp-b5")}</span><b>${b}</b><small>${on ? "Earned" : b === next ? "Next to earn" : "Locked"}</small></div>`; }).join("")}</div>`; }
  }


  /* ================= GROWTH (parents): Learn + Skill Passport + Icons Club + LifeLab in one tab (learn.css .gr) ================= */
  const CLUB_MISSIONS = [["Gratitude jar", "heart", "#E11D74", "done", "12 Nov"], ["Cook a family meal", "home", "#F59E0B", "done", "19 Nov"], ["Story night at dinner", "book", "#0A84FF", "done", "24 Nov"], ["Nature walk and sketch", "leaf", "#16A34A", "now", "This week"], ["Teach grandparents a game", "dice", "#7C3AED", "next", "Next"]];
  const CLUB_TIERS = [["Silver", 0], ["Gold", 300], ["Platinum", 600], ["Icon", 1000]];
  const portalKid = () => { const k = kid(), F = window.SkilidoPortal?.family?.(); return (k && F && F.find((x) => x.id === k.id)) || null; };
  function growthData() {
    const k = kid(), first = (k ? k.name : DEMO.child).split(" ")[0], pk = portalKid(), e = passportData(), d = e && e.state === "ready" ? e.data : null;
    if (d) useSkills(d);
    const skills = pk && pk.skills.length ? pk.skills.map((s) => [s.name, s.level, null]) : SKILLS.slice();
    const courses = pk ? pk.courses.map((c) => [c.title, c.pct, c.colour, `${c.done} of ${c.total} lessons`]) : [["LEAP · Young Founders", 62, "#F26B1D", "Module 4 · Find a problem worth solving"], ["3L Stories", 60, "#0A84FF", "Story 6 of 10 · The Clever Crow"]];
    const club = (d && d.club) || DEMO_PP.club, pts = club.familyPoints, tier = [...CLUB_TIERS].reverse().find((t) => pts >= t[1]) || CLUB_TIERS[0], nxt = CLUB_TIERS[CLUB_TIERS.indexOf(tier) + 1];
    const badges = d && d.fly ? d.fly.badges : pk ? [] : DEMO_PP.fly.badges;
    return { k, first, pk, d, skills, courses, club, pts, tier, nxt, badges, lessons: pk ? pk.lessonsDone : 38, next: pk ? (pk.next && pk.next.title) : "Picking the best problem", tasks: pk ? pk.tasksDue : TODOS.filter(([id]) => !done.has(id)).length, stars: starsEarned(), missions: CLUB_MISSIONS.filter((m) => m[3] === "done").length };
  }
  const grRing = (pct, c, size = 64) => { const r = (size - 8) / 2, C = 2 * Math.PI * r; return `<span class="gr-ring" style="--c:${c};--s:${size}px"><svg viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle cx="${size / 2}" cy="${size / 2}" r="${r}"/><circle class="fg" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-dasharray="${C}" style="--off:${C * (1 - pct / 100)};--full:${C}"/></svg><b>${pct}%</b></span>`; };
  function growthPane(tab) {
    const G = growthData(), { first } = G;
    const head = (kick, title, sub, art2) => `<section class="gr-head rv"><div><span class="gr-kick">${kick}</span><h1 tabindex="-1">${title}</h1>${sub ? `<p>${sub}</p>` : ""}</div>${art2 ? `<span class="gr-head-art float" aria-hidden="true">${art(art2)}</span>` : ""}</section>`;
    if (tab === "learning") {
      const P = window.SkilidoPortal, real = ME && ME.learn && P && P.ready();
      return real ? P.html("kids") : head("Growth · Learning", `What ${esc(first)} is learning`, "Courses, lessons and tasks from Learn, LEAP and 3L.", "x-learn") + learnPane("overview");
    }
    if (tab === "passport" || tab === "overview") { const P = window.SkilidoPortal, k = kid(); if (ME && ME.learn && P && P.ready() && k) return P.html("passport", k.id); if (tab === "passport") return passportOverview(); }
    if (tab === "add") { const P = window.SkilidoPortal; return P && P.ready() ? head("Growth · Family", "Add a child", "Connect with the school slip, or register them directly.", "x-qhouse") + P.html("addchild") : ""; }
    if (tab === "club") {
      const { club, pts, tier, nxt } = G, toNext = nxt ? Math.round((pts - tier[1]) / (nxt[1] - tier[1]) * 100) : 100;
      return `<div class="lx gr">
        <section class="gr-club rv"><span class="gr-club-shine" aria-hidden="true"></span>
          <div class="gr-card"><span class="gr-card-chip" aria-hidden="true"></span><small>Icons Family Club</small><b>${esc(club.card || tier[0])} family</b><span class="gr-card-n">${esc((G.k ? G.k.name : DEMO.full).toUpperCase())}</span><span class="gr-card-pts"><em>${pts}</em> growth points</span></div>
          <div class="gr-club-t"><span class="gr-kick light">Icons Club progress</span><h1 tabindex="-1">${esc(first)}’s family is ${nxt ? `${nxt[1] - pts} points from ${nxt[0]}` : "at the top tier"}</h1>
            <div class="gr-tiers">${CLUB_TIERS.map(([n, at]) => `<span class="${pts >= at ? "on" : ""}${n === tier[0] ? " cur" : ""}"><i></i>${n}<small>${at}</small></span>`).join("")}<span class="gr-tiers-fill" style="--w:${Math.min(100, (CLUB_TIERS.indexOf(tier) + toNext / 100) / (CLUB_TIERS.length - 1) * 100)}%"></span></div>
            <div class="gr-club-stats"><div><b data-count="${club.childPoints ?? pts}">0</b><small>Points ${esc(first)} earned</small></div><div><b>${G.missions}</b><small>Missions done</small></div><div><b>2</b><small>Experiences this term</small></div></div>
            <a class="btn btn-sun" href="${PLATFORMS.club.url}" data-x="club">Open Icons Club ${ic("arrow")}</a></div></section>
        <section class="gr-sec rv"><header class="gr-h"><div><span class="gr-kick">Family missions</span><h2>Do it together, grow together</h2></div></header>
          <ol class="gr-journey">${CLUB_MISSIONS.map(([t, i, c, st, when], n) => `<li class="${st}" style="--c:${c};--i:${n}"><span class="gr-jn">${st === "done" ? ic("check") : ic(i)}</span><b>${t}</b><small>${st === "done" ? `Done · ${when}` : st === "now" ? "This week’s mission" : "Unlocks next"}</small></li>`).join("")}</ol></section>
        <div class="gr-duo">
          <section class="gr-sec gr-panel rv"><header class="gr-h"><div><span class="gr-kick">What the Club grows</span><h2>Skills from family time</h2></div></header>
            ${[["Communication", 72, "#0A84FF", "Story nights and dinner talks"], ["Empathy", 64, "#E11D74", "Gratitude jar and kindness week"], ["Confidence", 58, "#F26B1D", "Spotlight stage and family shows"], ["Curiosity", 49, "#16A34A", "Nature walks and Science Walk"]].map(([n, p, c, s], i) => `<div class="gr-meter" style="--c:${c};--i:${i}"><span><b>${n}</b><small>${s}</small></span><span class="gr-bar"><i style="--w:${p}%"></i></span><em>${p}</em></div>`).join("")}</section>
          <section class="gr-sec gr-panel rv"><header class="gr-h"><div><span class="gr-kick">Coming up</span><h2>Club experiences</h2></div></header>
            ${[["Science Walk", "Sat 30 Nov · 9:00 AM", "Booked", "#16A34A", "t-journey"], ["Pitch day for families", "Fri 6 Dec · 5:30 PM", "Free for Gold", "#F59E0B", "x-mic"], ["Puppet theatre workshop", "Sun 15 Dec · 11:00 AM", "Free for Gold", "#C026D3", "t-puppets"]].map(([t, w, tag, c, a2]) => `<a class="gr-exp" style="--c:${c}" href="${PLATFORMS.club.url}" data-x="club"><span class="gr-exp-art">${art(a2)}</span><span><b>${t}</b><small>${w}</small></span><em>${tag}</em></a>`).join("")}</section>
        </div></div>`;
    }
    // overview: one calm picture of the child, then each world's progress, then what moved and what to do together
    const top = [...G.skills].sort((a, b) => b[1] - a[1])[0], lv = top ? top[1] : 0, learnPct = G.courses.length ? Math.round(G.courses.reduce((a, c) => a + c[1], 0) / G.courses.length) : 0;
    const pillars = [
      ["learning", "Learning", "x-learn", "#0A84FF", grRing(learnPct, "#0A84FF"), `<b>${G.lessons}</b> lessons done`, G.next ? `Next: ${esc(G.next)}` : "All caught up"],
      ["passport", "Skill Passport", "x-passport", "#2563EB", `<span class="gr-lvl"><b>L${lv}</b><small>of 5</small></span>`, top ? `<b>${esc(top[0])}</b> is strongest` : "Starts with verified evidence", `${G.badges.length} badge${G.badges.length === 1 ? "" : "s"} earned`],
      ["club", "Icons Club", "ic-club", "#4F46E5", `<span class="gr-lvl gold"><b>${esc(G.tier[0])}</b><small>tier</small></span>`, `<b>${G.pts}</b> growth points`, `${G.missions} family missions done`]];
    const wins = [["award", "#2563EB", "Confidence moved to Level 4", "Skill Passport · verified by Ms. Priya", "12 Nov"], ["heart", "#4F46E5", "Story night at dinner", "Icons Club · family mission", "24 Nov"], ["book", "#0A84FF", "Finished Story 5", "3L Stories · 92% first try", "26 Nov"], ["rocket", "#F26B1D", "LEAP module 4 · 62%", "Find a problem worth solving", "Today"]];
    return `<div class="lx gr">
      <section class="gr-hero rv"><span class="gr-hero-bg" aria-hidden="true"></span>
        <div class="gr-id"><span class="gr-av">${avatar(G.k, "avx-xl")}</span><div><span class="gr-kick light">Growth · this term</span><h1 tabindex="-1">${esc(first)} is growing</h1><p>${esc([G.k && G.k.cls, G.k && G.k.school].filter(Boolean).join(" · ") || "Skilido family")}</p>
          <div class="gr-tags"><span>${ic("book")}Learning</span><span>${ic("idcard")}Skill Passport</span><span>${ic("users")}Icons Club</span></div></div></div>
        <div class="gr-hero-stats">${[[G.lessons, "Lessons completed"], [G.skills.filter((s) => s[2] && s[1] > s[2]).length, "Skills moved up"], [G.pts, "Club points"], [G.badges.length, "Badges earned"]].map(([v, l], i) => `<div style="--i:${i}"><b data-count="${v}">0</b><small>${l}</small></div>`).join("")}</div></section>
      <div class="gr-pillars">${pillars.map(([t, n, a2, c, big, l1, l2], i) => `<a class="gr-pillar rv" href="#/learn/${t}" style="--c:${c};--i:${i}"><span class="gr-pillar-art">${art(a2)}</span><span class="gr-pillar-n">${n}</span>${big}<span class="gr-pillar-t">${l1}<small>${l2}</small></span><span class="gr-go">${ic("arrow")}</span></a>`).join("")}</div>
      <div class="gr-duo">
        <section class="gr-sec gr-panel rv"><header class="gr-h"><div><span class="gr-kick">Skill Passport</span><h2>Before and now</h2></div><a class="gr-more" href="#/learn/passport">Open passport ${ic("chev")}</a></header>${growth(false)}
          <div class="gr-badges">${ALL_BADGES.map((b) => { const on = G.badges.includes(b); return `<span class="${on ? "on" : ""}" title="${b}${on ? "" : " · not yet earned"}">${ic(on ? BADGE_ICON[b] || "award" : "lock")}<small>${b}</small></span>`; }).join("")}</div></section>
        <section class="gr-sec gr-panel rv"><header class="gr-h"><div><span class="gr-kick">Recent wins</span><h2>Across every world</h2></div></header>
          <ol class="gr-wins">${wins.map(([i, c, t, s, d], n) => `<li style="--c:${c};--i:${n}"><span class="gr-wi">${ic(i)}</span><span><b>${t}</b><small>${s}</small></span><em>${d}</em></li>`).join("")}</ol></section>
      </div>
      <section class="gr-sec rv"><header class="gr-h"><div><span class="gr-kick">This week, together</span><h2>Three small things that help ${esc(first)} grow</h2></div><a class="gr-more" href="#/learn/learning">All learning ${ic("chev")}</a></header>
        <div class="gr-together">${[["x-masks", "#C026D3", "Act out Story 6", "Swap roles with the Crow. 10 minutes.", "Communication"], ["x-mic", "#0A84FF", "One-minute talk at dinner", `${esc(first)} explains a water-saving idea.`, "Confidence"], ["t-journey", "#16A34A", "Nature walk and sketch", "This week’s Icons Club mission.", "Curiosity"]].map(([a2, c, t, s, sk], i) => `<article class="gr-tog" style="--c:${c};--i:${i}"><span class="gr-tog-art">${art(a2)}</span><b>${t}</b><small>${s}</small><span class="gr-tog-sk">${ic("target")}Builds ${sk}</span></article>`).join("")}</div></section>
    </div>`;
  }

  /* ================= AYATI ACADEMY ================= */
    const registered = new Set();
  const PROGRAMS = [
    ["mask", "3L Facilitation", "Run story, drama and speaking sessions for LKG to Grade 2.", 3, 4, "#C026D3", "Certificate"],
    ["rocket", "LEAP Facilitation", "Coach venture teams through pitches and Sales Day.", 2, 5, "#F04E23", "Certificate"],
    ["chart", "Assessment & Skill Passport", "Use the five-level rubric and the evidence workflow.", 1, 3, "#16A34A", "Certificate"],
  ];
  const progCard = ([i, t, d, dn, n, c, tag], k) => `<a class="prc rv" href="#/ayati/modules" style="--c:${c};--i:${k}">${gi(i, c)}<span class="tag">${tag}</span><b>${t}</b><p>${d}</p>${bar(Math.round(dn / n * 100), c)}<small>${dn} of ${n} modules</small></a>`;
  const VIDART = { "The Skilido way": "x-qbook", "Running a 3L session": "x-masks", "Coaching a LEAP team": "x-fly", "Assessing with the rubric": "x-qshield" };
  const COURSEART = { "3L Facilitation": "course-2", "LEAP Facilitation": "course-1" };
  function ayatiRoleBlock() {
    const t = true;
    const vids = [["book", "#7C3AED", "The Skilido way", "Module 1", "18 min"], ["mask", "#C026D3", "Running a 3L session", "Module 2", "25 min"], ["rocket", "#F26B1D", "Coaching a LEAP team", "Module 3", "30 min"], ["chart", "#16A34A", "Assessing with the rubric", "Module 4", "25 min"]];
    const courses = PROGRAMS;
    const live = ["Thursday · 4:30 PM", "Running a 3L performance day", "Monthly refresher for Skill Champions"];
    const lid = "lv-t";
    return `
      <section class="sec-s">${head(`${gi("play", "#7C3AED", "gi-xs")}Learn and watch`, t ? "Core modules for Skill Champions." : "Short, practical videos for home.", `<a class="tlink" href="#/ayati/${t ? "modules" : "live"}">View all ${ic("chev")}</a>`)}
        <div class="vids">${vids.map(([i, c, title, meta, dur], n) => `<button class="vid rv" style="--c:${c};--i:${n}" data-toast="Videos play inside Ayati Academy when it launches."><span class="vid-art${VIDART[title] ? " vid-photo" : ""}">${VIDART[title] ? art(VIDART[title]) : gi(i, c, "gi-md")}<span class="vid-play">${ic("play")}</span><span class="dur">${dur}</span></span><b>${title}</b><small>${meta}</small><span class="go3 vid-arrow" aria-hidden="true">${ic("arrow")}</span></button>`).join("")}</div>
      </section>
      <section class="duo">
        <div class="panel panel3 has-art rv">${deco()}<span class="p3-art float" aria-hidden="true">${art("x-capbook")}</span><h2 class="panel-h">${gi("award", "#7C3AED", "gi-sm")}${t ? "Certification courses" : "Courses for you"}<i class="rays" aria-hidden="true"></i></h2><p class="muted">${t ? "Get certified. Build your expertise." : "Learn at your own pace."}</p>
          <div class="clist">${courses.map(([i, title, d, dn, n, c, tag]) => `<a class="crow" href="#/ayati/${tag === "Earned" ? "certificates" : "programs"}" style="--c:${c}">${COURSEART[title] ? `<span class="thumb-pic">${art(COURSEART[title])}</span>` : gi(i, c, "gi-thumb")}<span><b>${title}</b><small>${ic(tag === "Earned" ? "award" : "book")}${tag === "Earned" ? d : `${n} modules · ${tag}`}</small></span><span class="go">${ic("arrow")}</span></a>`).join("")}</div>
        </div>
        <div class="panel panel3 has-art rv">${deco()}<span class="p3-art float f2" aria-hidden="true">${art("x-folder")}</span><h2 class="panel-h">${gi("folder", "#7C3AED", "gi-sm")}Resources<i class="rays" aria-hidden="true"></i></h2><p class="muted">Ready-to-use materials for your classroom.</p>
          <div class="res-grid" id="res-grid">${resTiles()}</div>
        </div>
      </section>
      <section class="panel panel3 rv">${deco()}${head(`${gi("cal", "#7C3AED", "gi-sm")}Virtual expert sessions<i class="rays" aria-hidden="true"></i>`, "Live sessions with education experts and Skill Champions.", `<a class="tlink" href="#/ayati/live">All sessions ${ic("chev")}</a>`)}
        <div class="xsess"><span class="xs-art xs-photo">${art("expert", "Session expert")}</span>
          <span class="xs-t"><span class="badge-live"><i></i>Live</span><b>${live[1]}</b><small>${live[2]}</small><small>${ic("cal")}${live[0]}</small></span>
          <span class="xs-obj" aria-hidden="true">${art("x-micbooks")}</span><button class="btn btn-acc" data-register="${lid}" aria-pressed="${registered.has(lid)}">${registered.has(lid) ? `${ic("check")}Registered` : `Register now ${ic("arrow")}`}</button></div>
      </section>`;
  }
  function resTiles() {
    const r = [["file", "#0A84FF", "Lesson plans"], ["image", "#F26B1D", "Activity sheets"], ["checkbox", "#16A34A", "Worksheets"], ["box", "#7C3AED", "Project kits"]];
    return r.map(([i, c, t], n) => `<button class="rtile" style="--c:${c};--i:${n}" data-toast="The resource library opens when Ayati Academy launches.">${gi(i, c, "gi-sm")}<b>${t}</b></button>`).join("");
  }
  function ayatiPane(tab) {
    const live = (when, t, d, btn, id) => `<div class="card live rv"><span class="badge-live"><i></i>${when}</span><b>${t}</b><small>${d}</small><button class="btn btn-white btn-sm" data-register="${id}" aria-pressed="${registered.has(id)}">${registered.has(id) ? `${ic("check")}Registered` : btn}</button></div>`;
    if (tab === "overview") return hero(`<span class="brandblk"><span class="bb-l">${gi("cap", "#7C3AED", "gi-bb")}<span><span class="bb-n">Ayati Academy</span><span class="bb-t">Learn · Train · Empower</span></span></span><span class="bb-d" aria-hidden="true"></span><span class="bb-r">For ${swoosh("teachers")}</span></span>`, "Practical training, classroom resources and certification for teachers and Skill Champions.",
        `<span class="hero-pic hero-scene">${learningScene("teachers")}</span>`,
        `<a class="btn btn-sun" href="#/ayati/modules">Continue Module 4 ${ic("arrow")}</a><a class="btn btn-glass" href="#/ayati/programs">All courses ${ic("chev")}</a>`) + `
      <div id="role-block">${ayatiRoleBlock()}</div>
      <a class="card xlink rv" href="${PLATFORMS.club.url}" data-x="club" style="--x:#4F46E5">${gi("users", "#4F46E5")}<span><b>Ayati modules are live in Icons Family Club</b><small>Teachers take today's modules in the Club's teacher space.</small></span>${ic("ext")}</a>`;
    if (tab === "programs") return banner("award", "Courses", "Certification tracks for teachers and Skill Champions") + `<div class="prgrid">${PROGRAMS.map(progCard).join("")}</div>`;
    if (tab === "modules") return banner("book", "Modules", "Skill Champion core curriculum") + `
      <div class="card nextmod rv">
        <span class="tag">Up next</span><b class="pt">Module 4 · Assessing with the rubric</b>
        <p>Learn the five-level rubric, practise with sample evidence, and score a real pitch.</p>
        <ol class="lessons">${[["done", "The five levels, explained", "6 min"], ["now", "Scoring sample evidence", "9 min"], ["lock", "Practice: score a LEAP pitch", "10 min"]].map(([s, t, m]) => `<li class="${s}">${ic(s === "done" ? "check" : s === "now" ? "play" : "lock")}<span>${t}</span><small>${m}</small></li>`).join("")}</ol>
        <button class="btn btn-acc btn-block" data-toast="Lessons play inside Ayati Academy when it launches. Today the modules are in the Club's teacher space.">${ic("play")}Resume lesson 2</button>
      </div>
      ${head("All modules")}
      ${rows([["done", "1 · The Skilido way", "Video · 18 min"], ["done", "2 · Running a 3L session", "Video + PDF · 25 min"], ["done", "3 · Coaching a LEAP team", "Video + PDF · 30 min"], ["now", "4 · Assessing with the rubric", "Video + practice · 25 min", "Now"], ["lock", "5 · Evidence and the Skill Passport", "Unlocks after Module 4"]], "#7C3AED")}`;
    if (tab === "live") return banner("video", "Live", "Live courses and monthly refreshers") +
      `<div class="duo duo-tight">${live("Today · 7:00 PM", "Coaching shy speakers in class", "Teacher workshop · 45 min · 86 teachers joined", "Remind me and join", "lv-p")}${live("Thursday · 4:30 PM", "Running a 3L performance day", "Skill Champion refresher · 45 min", "Remind me", "lv-t")}</div>` +
      head("Recordings") + rows([["done", "Coaching shy speakers", "Recorded · 40 min"], ["done", "Rubric scoring clinic", "Recorded · 35 min"], ["done", "Sales Day without stress", "Recorded · 38 min"]], "#7C3AED");
    return banner("idcard", "Certificates", "Earned and in progress") + `
      <div class="certificate rv">
        <div class="ce-in">
          <img src="assets/brand/skilido-dark.webp" alt="Skilido" width="96" height="29">
          <small>Ayati Academy · Certificate of completion · sample</small>
          <b class="ce-name">Ms. Priya</b><p>has completed the certification course</p><b class="ce-course">3L Facilitation</b>
          <div class="ce-foot"><span>October 2026</span><span class="ce-seal">${ic("award")}</span><span>No. AY-2026-0418</span></div>
        </div>
      </div>
      <div class="btn-row rv"><button class="btn btn-ghost" data-toast="Downloads a PDF when certificates launch.">${ic("download")}Download</button><button class="btn btn-acc" data-toast="Shares a verification link when certificates launch.">${ic("share")}Share</button></div>
      ${head("In progress")}
      <div class="card course rv">${gi("award", "#7C3AED", "gi-thumb")}<span class="row-t"><b>Skill Champion · 3L and LEAP</b><small>3 of 5 modules</small>${bar(60)}</span></div>
      <div class="card course rv">${gi("rocket", "#F04E23", "gi-thumb")}<span class="row-t"><b>LEAP Facilitation</b><small>2 of 5 modules</small>${bar(40, "#F04E23")}</span></div>`;
  }

  /* ================= LIFELAB ================= */
  // [id, title, where, image, photo?, colour, status, deadline, days left, stars, extra]
  const MY_CH = [
    ["w1", "Help our school save water", "Accord School · Grades 5–9 · team of 4", "rec-1", true, "#0EA5E9", "active", "Fri, 28 Nov", 7, 50, { step: 3, idea: "Drip-tray bottles under every tap to reuse water for the garden." }],
    ["w2", "Kindness at home week", "Family challenge · 7 days", "x-qhouse", false, "#E11D74", "active", "Tue, 2 Dec", 11, 30, { step: 2 }],
    ["w3", "Zero-waste lunchbox week", "Family challenge · verified by a Skill Champion", "vid-4", true, "#16A34A", "done", "Completed 14 Nov", 0, 30, {}],
  ];
  const OPEN_CH = [
    ["o1", "Safer school gate at pickup time", "Tirupati Ward 12 · Grades 6–9 · 2 weeks", "rec-3", true, "#F97316", "Community", "Fri, 5 Dec", 14, 60],
    ["o2", "Get more kids into the library", "Accord School · Grades 3–6 · 3 weeks", "rec-2", true, "#A855F7", "School", "Fri, 12 Dec", 21, 40],
    ["o3", "A plastic-free classroom week", "Family + school · Grades 3–8 · 1 week", "x-lifelab", false, "#22C55E", "Family", "Mon, 8 Dec", 17, 35],
    ["o4", "Mini market for a cause", "Accord School · Grades 5–8 · 3 weeks", "x-bazaar", false, "#F59E0B", "School", "Mon, 15 Dec", 24, 70],
    ["o5", "Speak up for your street", "Tirupati Ward 12 · Grades 4–9 · 2 weeks", "x-mic", false, "#7C3AED", "Community", "Wed, 10 Dec", 19, 45],
    ["o6", "Design a reading corner", "Accord School · Grades 3–5 · 2 weeks", "x-books", false, "#0A84FF", "School", "Thu, 18 Dec", 27, 40],
  ];
  const STAR_HISTORY = [["Zero-waste lunchbox week", 30, "14 Nov"], ["Neighbourhood clean-up", 50, "18 Oct"], ["Plant a tree drive", 40, "20 Sep"]];
  const submitted = new Set(), joinedCh = new Set();
  const starsEarned = () => STAR_HISTORY.reduce((a, x) => a + x[1], 0);
  const chPic = (img, photo, c) => `<span class="ch3-pic ${photo ? "is-photo" : "is-obj"}" style="--c:${c}">${art(img)}</span>`;
  const starChip = (n, earned) => `<span class="ch3-stars${earned ? " earned" : ""}">${ic("star")}${earned ? "+" : ""}${n}</span>`;
  const daysTag = (d) => `<span class="ch3-due${d <= 7 ? " soon" : ""}">${ic("clock")}${d} day${d === 1 ? "" : "s"} left</span>`;
  function myCard([id, t, where, img, photo, c, st, due, days, stars, x], i) {
    const sub = submitted.has(id);
    const action = st === "done" ? `<a class="btn btn-ghost btn-sm" href="#/passport/timeline">${ic("award")}View evidence</a>`
      : `<button class="btn btn-acc btn-sm" data-submit="${id}" data-stars="${stars}" aria-pressed="${sub}">${sub ? `${ic("check")}Submitted · in review` : `${ic("plus")}Submit work`}</button>`;
    return `<article class="ch3 rv" style="--c:${c};--i:${i}">${chPic(img, photo, c)}<span class="ch3-tag">${st === "done" ? "Completed" : "In progress"}</span>${starChip(stars, st === "done")}
      <div class="ch3-b"><b>${t}</b><small>${where}</small>
        ${st === "done" ? `<span class="ch3-dl ok">${ic("check")}${due} · ${stars} stars earned</span>` : `<span class="ch3-dl">${ic("cal")}Submit by ${due}${daysTag(days)}</span>`}
        ${x.step ? `<div class="seg4">${[1, 2, 3, 4].map((n) => `<i class="${n <= x.step ? "f" : ""}" style="--d:${n}"></i>`).join("")}</div><small class="ch3-steps">Understand · Ideate · Build · Present</small>` : ""}
        ${x.idea ? `<p class="idea">Dharshit's idea: “${x.idea}”</p>` : ""}
        ${action}</div></article>`;
  }
  function openCard([id, t, where, img, photo, c, kind, due, days, stars], i) {
    const j = joinedCh.has(id);
    return `<article class="ch3 rv" style="--c:${c};--i:${i}">${chPic(img, photo, c)}<span class="ch3-tag">${kind}</span>${starChip(stars)}
      <div class="ch3-b"><b>${t}</b><small>${where}</small><span class="ch3-dl">${ic("cal")}Join by ${due}${daysTag(days)}</span>
        <button class="btn btn-acc btn-sm" data-joinch="${id}" data-stars="${stars}" data-due="${due}" aria-pressed="${j}">${j ? `${ic("check")}Joined` : `Join challenge ${ic("arrow")}`}</button></div></article>`;
  }
  function starsCard() {
    const n = starsEarned(), goal = 150, open = MY_CH.filter((c) => c[6] === "active").reduce((a, c) => a + c[9], 0);
    return `<section class="stars3 rv"><span class="stars3-obj float">${art("t-stickers")}</span>
      <div class="stars3-t"><small>${DEMO.child}'s LifeLab stars</small><b><span data-count="${n}">0</span> stars earned</b>
        <span class="prow-bar"><span class="bar3"><span style="--w:${Math.round(n / goal * 100)}%"></span></span><em>${n}/${goal}</em></span>
        <small>${goal - n} more for the <b>Bronze Changemaker</b> badge · ${open} stars waiting in active challenges</small></div>
      <ul class="stars3-h">${STAR_HISTORY.map(([t, s, d]) => `<li><span>${t}<small>${d}</small></span><em>+${s}</em></li>`).join("")}</ul></section>`;
  }
  /* LifeLab, redesigned (learn.css .ll): a warm challenge board. Buttons keep data-submit / data-joinch for enhancePortal. */
  const LL_STAGES = [["Understand", "search", "Notice the problem and ask people about it"], ["Ideate", "bulb", "Think of many fixes, then pick the best"], ["Build", "box", "Make it, test it, improve it"], ["Present", "mic", "Show what changed, with evidence"]];
  const LL_TIERS = [["Bronze Changemaker", 150, "#C2773A"], ["Silver Changemaker", 300, "#94A3B8"], ["Gold Changemaker", 600, "#E0A82E"]];
  function llHero(kick, title, sub) {
    const n = starsEarned(), tier = LL_TIERS.find((t) => n < t[1]) || LL_TIERS[LL_TIERS.length - 1], pct = Math.min(100, Math.round(n / tier[1] * 100)), r = 52, C = 2 * Math.PI * r;
    const active = MY_CH.filter((c) => c[6] === "active"), waiting = active.reduce((a, c) => a + c[9], 0);
    return `<section class="ll-hero rv"><span class="ll-sun" aria-hidden="true"></span>
      <div class="ll-hero-t"><span class="ll-kick">${kick}</span><h1 tabindex="-1">${title}</h1><p>${sub}</p>
        <div class="ll-hero-stats"><div><b>${active.length}</b><small>Active</small></div><div><b>${MY_CH.filter((c) => c[6] === "done").length + STAR_HISTORY.length - 1}</b><small>Completed</small></div><div><b>${waiting}</b><small>Stars waiting</small></div></div></div>
      <div class="ll-meter"><span class="ll-ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="${r}"/><circle class="fg" cx="60" cy="60" r="${r}" stroke-dasharray="${C}" style="--off:${C * (1 - pct / 100)};--full:${C}"/></svg><span>${ic("star")}<b data-count="${n}">0</b><small>stars</small></span></span>
        <span class="ll-meter-t"><b>${tier[1] - n} to ${tier[0]}</b><small>${DEMO.child}'s next LifeLab badge</small></span>
        <span class="ll-tiers">${LL_TIERS.map(([t, at, c]) => `<i class="${n >= at ? "on" : ""}" style="--c:${c}" title="${t} · ${at} stars">${ic("award")}</i>`).join("")}</span></div></section>`;
  }
  function llActive([id, t, where, img, photo, c, st, due, days, stars, x], i) {
    const sub = submitted.has(id), step = x.step || 1;
    return `<article class="ll-ch rv" style="--c:${c};--i:${i}"><span class="ll-ch-pic ${photo ? "is-photo" : "is-obj"}">${art(img)}<span class="ll-due${days <= 7 ? " soon" : ""}">${ic("clock")}${days} day${days === 1 ? "" : "s"} left</span></span>
      <div class="ll-ch-b"><div class="ll-ch-top"><span class="ll-pill">${ic("star")}${stars} stars</span><span class="ll-where">${where}</span></div><h3>${t}</h3>
        <ol class="ll-stages" aria-label="Stage ${step} of 4">${LL_STAGES.map(([n, icn], k) => `<li class="${k + 1 < step ? "done" : k + 1 === step ? "now" : ""}">${ic(k + 1 < step ? "check" : icn)}<span>${n}</span></li>`).join("")}</ol>
        ${x.idea ? `<p class="ll-idea">${ic("bulb")}<span><b>${DEMO.child}'s idea</b>${x.idea}</span></p>` : `<p class="ll-idea">${ic(LL_STAGES[step - 1][1])}<span><b>Now: ${LL_STAGES[step - 1][0]}</b>${LL_STAGES[step - 1][2]}.</span></p>`}
        <div class="ll-ch-f"><small>${ic("cal")}Submit by ${due}</small><button class="ll-btn" data-submit="${id}" data-stars="${stars}" aria-pressed="${sub}">${sub ? `${ic("check")}Submitted · in review` : `${ic("plus")}Submit work`}</button></div></div></article>`;
  }
  function llOpen([id, t, where, img, photo, c, kind, due, days, stars], i) {
    const j = joinedCh.has(id);
    return `<article class="ll-op rv" style="--c:${c};--i:${i}"><span class="ll-op-pic ${photo ? "is-photo" : "is-obj"}">${art(img)}</span><span class="ll-kind">${kind}</span>
      <div class="ll-op-b"><b>${t}</b><small>${where}</small><div class="ll-op-f"><span class="ll-pill">${ic("star")}${stars}</span><span class="ll-due-s${days <= 14 ? " soon" : ""}">${ic("clock")}Join by ${due}</span></div>
        <button class="ll-btn ghost" data-joinch="${id}" data-stars="${stars}" data-due="${due}" aria-pressed="${j}">${j ? `${ic("check")}Joined` : `Join challenge ${ic("arrow")}`}</button></div></article>`;
  }
  /* Challenge board (designs.css .dz-ll): purple hero with the child, a stars ring and the next badge; the four-stage journey; challenge cards with stage chips; trophy shelf and next challenges. */
  function dzBoard() {
    const n = starsEarned(), tier = LL_TIERS.find((t) => n < t[1]) || LL_TIERS[LL_TIERS.length - 1], pct = Math.min(100, Math.round(n / tier[1] * 100)), r = 52, C = 2 * Math.PI * r;
    const act = MY_CH.filter((c) => c[6] === "active"), cur = act.length ? Math.min(...act.map((c) => (c[10] && c[10].step) || 1)) : 1;
    const doneList = [...MY_CH.filter((c) => c[6] === "done").map((c) => [c[1], c[9], c[7].replace("Completed ", "")]), ...STAR_HISTORY.slice(1)];
    const TROPHY = [["leaf", "#F5A700"], ["star", "#7C3AED"], ["leaf", "#16A34A"], ["award", "#2563EB"], ["heart", "#DB2777"]];
    const card = ([id, t, where, img, photo, c, st, due, days, stars, x], i) => { const sub = submitted.has(id), step = (x && x.step) || 1;
      return `<article class="dz-ch rv" style="--i:${i}"><span class="dz-ch-pic ${/water/i.test(t) || /kind/i.test(t) ? "is-photo" : photo ? "is-photo" : "is-obj"}">${/water/i.test(t) ? dzi("ll-ph1") : /kind/i.test(t) ? dzi("ll-ph2") : art(img)}</span>
        <div class="dz-ch-b"><div class="dz-ch-top"><span class="dz-star">${ic("star")}${stars} Stars</span><span class="dz-where">${where}</span></div><h3>${t}</h3>
          <ol class="dz-steps" aria-label="Stage ${step} of 4">${LL_STAGES.map(([nm, icn], k) => `<li class="${k + 1 < step ? "done" : k + 1 === step ? "now" : "lock"}">${ic(k + 1 < step ? "check" : k + 1 === step ? icn : "lock")}<span>${nm}</span></li>`).join("")}</ol>
          <div class="dz-ch-f"><small>${ic("cal")}Submit by ${due}</small><button class="dz-go" data-submit="${id}" data-stars="${stars}" aria-pressed="${sub}">${sub ? `${ic("check")}In review` : `Continue ${ic("chev")}`}</button></div></div></article>`; };
    return `<div class="lx dz-ll">
      <section class="dz-hero rv"><div class="dz-hero-t"><span class="dz-kick">LifeLab <i></i> Real problems <i></i> Real impact</span><h1 tabindex="-1">${DEMO.child}'s <em>Challenge Board</em></h1><p>Challenges from school, family and the community. Complete them, earn stars and grow your skills.</p></div>
        <span class="dz-mascot" aria-hidden="true">${dzi("ll-mascot")}</span>
        <div class="dz-meter"><span class="dz-ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="${r}"/><circle class="fg" cx="60" cy="60" r="${r}" stroke-dasharray="${C}" style="--off:${C * (1 - pct / 100)};--full:${C}"/></svg><span>${ic("star")}<b data-count="${n}">0</b><small>Stars</small></span></span>
          <span class="dz-next"><span class="dz-medal">${dzi("ll-medal")}</span><span><small>Next Badge</small><b>${tier[0]}</b><em>${tier[1] - n} stars to go</em></span></span></div></section>
      <section class="dz-journey rv" aria-label="How a challenge works"><h2>Your Journey</h2><ol>${LL_STAGES.map(([nm, icn, d], k) => `<li class="${k + 1 < cur ? "done" : k + 1 === cur ? "now" : ""}" title="${d}" style="--i:${k}"><span class="dz-ji">${dzi("ll-j" + (k + 1))}</span><b>${nm}</b></li>`).join("")}</ol></section>
      <section class="dz-sec"><header class="dz-h"><h2><span class="dz-shic">${dzi("ll-h-target")}</span>Active Challenges</h2><a class="dz-more" href="#/lifelab/open">View All ${ic("chev")}</a></header>
        <div class="dz-active">${act.map(card).join("") || `<p class="dz-empty">No active challenges. <a href="#/lifelab/open">Find one to join</a>.</p>`}</div></section>
      <div class="dz-duo">
        <section class="dz-sec dz-panel rv"><header class="dz-h"><h2><span class="dz-shic">${dzi("ll-h-trophy")}</span>Trophy Shelf</h2><a class="dz-more" href="#/passport">View All ${ic("chev")}</a></header>
          <ul class="dz-shelf">${doneList.slice(0, 3).map(([t, st, d], i) => { const [icn, c] = TROPHY[i % TROPHY.length]; return `<li style="--c:${c};--i:${i}" title="Verified · ${d} · +${st} stars"><span class="dz-ok">${ic("check")}</span><span class="dz-tro">${dzi("ll-t" + (i % 3 + 1))}</span><b>${t}</b></li>`; }).join("")}</ul></section>
        <section class="dz-sec dz-panel rv"><header class="dz-h"><h2><span class="dz-shic">${dzi("ll-h-cal")}</span>Next Challenges</h2><a class="dz-more" href="#/lifelab/open">View All ${ic("chev")}</a></header>
          <div class="dz-list">${[...OPEN_CH].sort((a, b) => a[8] - b[8]).slice(0, 3).map(([, t, , img, , c, kind, , days, stars]) => `<a class="dz-row" href="#/lifelab/open" style="--c:${c}"><span class="dz-row-pic">${/plastic/i.test(t) ? dzi("ll-n1") : /speak|street|community/i.test(t) ? dzi("ll-n2") : art(img)}</span><span><b>${t}</b><small>${kind} · Starts in ${days} days</small></span><span class="dz-star">${ic("star")}${stars}</span></a>`).join("")}</div></section>
      </div></div>`;
  }
  function lifelabPane(tab) {
    if (tab === "challenges") return dzBoard();
    if (tab === "open") {
      const kinds = ["All", ...new Set(OPEN_CH.map((c) => c[6]))];
      return `<div class="lx ll">${llHero("LifeLab · open challenges", "Pick a problem worth solving", "Matched to grade and interests. Join with friends, family or the whole class.")}
        <div class="ll-filter" role="group" aria-label="Filter challenges">${kinds.map((k, i) => `<button type="button" class="ll-chip" data-llf="${k}" aria-pressed="${i === 0}">${k}</button>`).join("")}</div>
        <div class="ll-grid">${[...OPEN_CH].sort((a, b) => a[8] - b[8]).map(llOpen).join("")}</div></div>`;
    }
    return `<div class="lx ll">${llHero("LifeLab · post a challenge", "Have a real problem children could solve?", "Schools, families and communities post challenges. The Skilido team reviews each one before it goes live.")}
      <div class="ll-post">
      <form class="card pform ll-form rv" id="pform" novalidate>
        <div class="fld fld-light"><input id="pt" placeholder=" "><label for="pt">Challenge title</label></div>
        <span class="ferr" id="pt-err" role="alert"></span>
        <div class="fld fld-light fld-ta"><textarea id="pd" rows="3" placeholder=" "></textarea><label for="pd">What's the problem?</label></div>
        <p class="flab">Who should solve it?</p>
        <div class="opts">${["Grades 3–5", "Grades 6–8", "Grades 9–10"].map((g, i) => `<button type="button" class="opt" aria-pressed="${i === 0}">${g}</button>`).join("")}</div>
        <button class="btn btn-acc btn-block" type="submit">${ic("plus")}Send for review</button>
        <p class="fine">${ic("shield")}The Skilido team reviews every challenge before it goes live.</p>
      </form>
      <aside class="ll-panel ll-tips rv"><span class="ll-kick dark">Good challenges</span><h2>What makes a great one</h2><ul>${[["target", "A real, small problem", "Something children can see and touch."], ["users", "Someone who cares", "A person who will hear the children's ideas."], ["clock", "Two or three weeks", "Enough time to understand, build and present."]].map(([i, t, d]) => `<li>${ic(i)}<span><b>${t}</b><small>${d}</small></span></li>`).join("")}</ul></aside></div></div>`;
  }

  /* ---------- portal interactions ---------- */
  function enhancePortal(scope) {
    // quizzes
    $$("[data-quiz]", scope).forEach((b) => b.addEventListener("click", () => openQuiz(b.dataset.quiz)));
    // self-check: one choice per skill
    $$("[data-sc]", scope).forEach((b) => b.addEventListener("click", () => {
      selfCheck[b.dataset.sc] = +b.dataset.v;
      $$(`[data-sc="${b.dataset.sc}"]`, scope).forEach((x) => x.setAttribute("aria-checked", x === b));
    }));
    const scs = $("#sc-save", scope);
    if (scs) scs.addEventListener("click", () => {
      const n = Object.keys(selfCheck).length;
      toast(n ? `Saved. ${n} of ${SKILLS.length} skills checked. Your teacher can see how you feel.` : "Pick how you feel about at least one skill first.");
    });
    // LifeLab: submit work, join a challenge
    $$("[data-submit]", scope).forEach((b) => b.addEventListener("click", () => {
      const id = b.dataset.submit;
      if (submitted.has(id)) { toast("Already submitted. A Skill Champion is reviewing it."); return; }
      submitted.add(id); b.setAttribute("aria-pressed", "true"); b.innerHTML = `${ic("check")}Submitted · in review`;
      toast(`Submitted! A Skill Champion reviews it within 3 days. +${b.dataset.stars} stars when it's approved.`);
    }));
    $$("[data-joinch]", scope).forEach((b) => b.addEventListener("click", () => {
      const id = b.dataset.joinch, on = !joinedCh.has(id);
      on ? joinedCh.add(id) : joinedCh.delete(id);
      b.setAttribute("aria-pressed", on); b.innerHTML = on ? `${ic("check")}Joined` : `Join challenge ${ic("arrow")}`;
      toast(on ? `${DEMO.child} joined. Join by ${b.dataset.due} and earn up to ${b.dataset.stars} stars.` : "Left the challenge.");
    }));
    // LifeLab open challenges: filter by where the problem comes from
    $$("[data-llf]", scope).forEach((b) => b.addEventListener("click", () => {
      $$("[data-llf]", scope).forEach((x) => x.setAttribute("aria-pressed", x === b));
      $$(".ll-op", scope).forEach((c) => { c.hidden = b.dataset.llf !== "All" && c.querySelector(".ll-kind").textContent !== b.dataset.llf; });
    }));
    // to-do ticks
    const countTodos = () => { const c = $("#todo-count", scope); if (c) { const left = TODOS.filter(([id]) => !done.has(id)).length; c.textContent = left ? `${left} left` : "All done"; c.classList.toggle("all", !left); } };
    countTodos();
    $$("[data-todo]", scope).forEach((b) => b.addEventListener("click", () => {
      const id = b.dataset.todo, on = !done.has(id);
      on ? done.add(id) : done.delete(id);
      b.setAttribute("aria-pressed", on); b.closest(".todo").classList.toggle("is-done", on);
      countTodos();
      if (on) toast(TODOS.every(([x]) => done.has(x)) ? "Everything's done for this week. Great work!" : "Marked done.");
    }));
    // scroll shortcut (Join class)
    $$("[data-scroll]", scope).forEach((b) => b.addEventListener("click", () => {
      const t = document.getElementById(b.dataset.scroll); if (!t) return;
      t.scrollIntoView({ behavior: reduce.matches ? "auto" : "smooth", block: "start" });
      t.classList.remove("flash"); void t.offsetWidth; t.classList.add("flash");
    }));
    // class reminders
    $$("[data-join]", scope).forEach((b) => b.addEventListener("click", () => {
      const on = b.getAttribute("aria-pressed") !== "true";
      b.setAttribute("aria-pressed", on); b.innerHTML = on ? `${ic("check")}<span>Reminder set</span>` : `${ic("play")}<span>Remind me</span>`;
      if (on) toast("Reminder set. Skilido will notify you before class.");
    }));
    // session registration
    $$("[data-register]", scope).forEach((b) => b.addEventListener("click", () => {
      const id = b.dataset.register, on = !registered.has(id);
      on ? registered.add(id) : registered.delete(id);
      b.setAttribute("aria-pressed", on);
      b.innerHTML = on ? `${ic("check")}Registered` : (b.classList.contains("btn-white") ? "Remind me" : `Register now ${ic("arrow")}`);
      if (on) toast("You're registered. The join link opens inside Skilido at start time.");
    }));
    // recommendations slider
    $$("[data-slide]", scope).forEach((b) => b.addEventListener("click", () => {
      const r = $("#recs", scope); const step = r.firstElementChild.offsetWidth + 12;
      r.scrollBy({ left: r.scrollLeft + r.clientWidth >= r.scrollWidth - 4 ? -r.scrollWidth : step, behavior: reduce.matches ? "auto" : "smooth" });
    }));
    // hero parallax (pointer devices only)
    const h = $("[data-tilt]", scope);
    if (h && matchMedia("(hover: hover) and (pointer: fine)").matches && !reduce.matches) {
      h.addEventListener("pointermove", (e) => { const r = h.getBoundingClientRect(); h.style.setProperty("--px", ((e.clientX - r.left) / r.width - .5).toFixed(3)); h.style.setProperty("--py", ((e.clientY - r.top) / r.height - .5).toFixed(3)); });
      h.addEventListener("pointerleave", () => { h.style.setProperty("--px", 0); h.style.setProperty("--py", 0); });
    }
    // light that follows the pointer across cards
    $$(".qt, .prow, .rec, .vid, .rtile, .prc, .gl-t, .crow, .tool", scope).forEach((t) => t.addEventListener("pointermove", (e) => { const r = t.getBoundingClientRect(); t.style.setProperty("--mx", `${e.clientX - r.left}px`); t.style.setProperty("--my", `${e.clientY - r.top}px`); }));
  }

  /* ================= enhancers ================= */
  const counted = new Set();   // numbers count up the first time only; later visits show the value at once
  let io = null;
  let floatIO = null;
  function enhance(scope) {
    // reveal on scroll
    // pause ambient loops while they are off screen
    if ("IntersectionObserver" in window) {
      if (!floatIO) floatIO = new IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle("paused", !e.isIntersecting)));
      $$(".float", scope).forEach((el) => floatIO.observe(el));
    }
    if ("IntersectionObserver" in window && !reduce.matches) {
      if (!io) io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -6% 0px" });
      $$(".rv:not(.in)", scope).forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.top < innerHeight && r.bottom > 0) { el.style.transition = "none"; el.classList.add("in"); requestAnimationFrame(() => requestAnimationFrame(() => (el.style.transition = ""))); }
        else io.observe(el);
      });
    } else $$(".rv", scope).forEach((el) => el.classList.add("in"));
    // count up
    $$("[data-count]", scope).forEach((el) => {
      const to = +el.dataset.count;
      if (reduce.matches || counted.has(el.dataset.count + "|" + (el.closest("[class]")?.className || ""))) { el.textContent = to; return; }
      counted.add(el.dataset.count + "|" + (el.closest("[class]")?.className || ""));
      const t0 = performance.now(), dur = 1000;
      const tick = (t) => { const p = Math.min(1, (t - t0) / dur); el.textContent = Math.round(to * (1 - Math.pow(1 - p, 4))); if (p < 1) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    });
    // toggles
    $$("[data-act]", scope).forEach((b) => b.addEventListener("click", () => {
      const id = b.dataset.act, on = !done.has(id);
      on ? done.add(id) : done.delete(id);
      b.setAttribute("aria-pressed", on); $("span", b).textContent = on ? "Done" : "Mark done";
      b.closest(".act").classList.toggle("is-done", on);
      const all = $$("[data-act]", scope), n = all.filter((x) => done.has(x.dataset.act)).length, wn = $("#wk-n", scope), wb = $("#wk-bar", scope);
      if (wn) wn.textContent = n; if (wb) wb.style.setProperty("--w", Math.round(n / all.length * 100) + "%");
      if (on) toast("Nice. It's added to Dharshit's learning activity.");
    }));
    $$(".opt", scope).forEach((o) => o.addEventListener("click", () => $$(".opt", o.parentElement).forEach((x) => x.setAttribute("aria-pressed", x === o))));
    enhancePortal(scope);
    const pf = $("#pform", scope);
    if (pf) pf.addEventListener("submit", (e) => {
      e.preventDefault();
      const t = $("#pt", pf);
      if (!t.value.trim()) { $("#pt-err").textContent = "Give the challenge a title."; t.closest(".fld").classList.add("bad"); shake(t.closest(".fld")); t.focus(); return; }
      $("#pt-err").textContent = ""; t.closest(".fld").classList.remove("bad");
      toast("Sent for review. In the live product the Skilido team checks it before it goes live."); pf.reset();
    });
  }

  /* ================= platforms: straight to their landing pages ================= */
  const wash = $("#wash");
  document.addEventListener("click", (e) => {
    const tb = e.target.closest("[data-toast]");
    if (tb) { toast(tb.dataset.toast); return; }
    if (e.target.closest("[data-avatar]")) { openAvatar(); return; }
    if (e.target.closest("[data-addschool]")) { e.preventDefault(); openAddSchool(); return; }
    const rt = e.target.closest("[data-retry]");
    if (rt) { const k = kid(); if (k) { delete PP[k.id]; delete SCHOOL[k.id]; } cur = { view: null }; render(true); return; }
    const a = e.target.closest("a[data-x]");
    if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const x = PLATFORMS[a.dataset.x];
    e.preventDefault();
    if (window.top !== window) { window.open(x.url, "_blank", "noopener"); return; }   // inside the review showcase
    openPlatform(a.dataset.x, x, a); });
  // who the worlds open as, and which worlds this role may enter (same rules as the main tabs)
  function ecoUser() {
    if (!window.SkilidoEco || !ME) return;
    const R = roleOf(), role = ME.learn ? ME.role : "parent";
    window.SkilidoEco.setUser({ role, name: DEMO.full && DEMO.full !== "Skilido family" ? DEMO.full : "", kid: DEMO.child || "" }, X_ORDER.filter((k) => !(R ? R.hide : ROLE.parent.hide).includes(k)));
  }
  window.SkilidoEco?.init({
    world: (k) => { if ($(".shell") && !window.SkilidoMobile?.mounted()) setNav(k); },
    closed: () => { if (window.SkilidoMobile?.mounted()) { document.title = "Skilido"; return; } if ($(".shell") && cur.view) { setNav(navKey(cur), false); document.title = cur.view === "home" ? "Skilido" : document.title.replace(/^[^·]+· /, (PRODUCTS[cur.p]?.name || "Skilido") + " · "); } },
    home: () => (roleOf() || { home: "#/home" }).home,
    denied: (k) => toast(k === "club" ? "Icons Club is on the parent's profile." : k === "fly" ? "FLY is your child's space. FLY Bazaar is open to you." : "That platform isn't part of your account."),
  });
  async function openPlatform(k, x, from) {
    if (window.SkilidoEco && ME) { ecoUser(); window.SkilidoEco.open(k, from); return; }
    let url = x.url;
    if (ME && !ME.demo && k !== "spotlight") {   // FLY, Bazaar and the Club open already signed in as the linked account
      const r = await api("POST", "/api/handoff", { platform: k });
      if (r.ok) url = r.data.url || x.url; else if (r.status === 403) { toast(r.data.message || "You don't have access to that platform yet."); return; } else if (r.status === 0) { toast(r.data.message); return; }
    }
    if (reduce.matches) { location.href = url; return; }
    ((x, url) => {
    // a short colour wash in the platform's colour, then the platform's own landing page
    wash.style.setProperty("--c", x.c); wash.style.setProperty("--d", x.d);
    $("#wash-ic").innerHTML = ic(x.icon); $("#wash-name").textContent = x.name;
    wash.hidden = false; wash.classList.remove("on"); void wash.offsetWidth; wash.classList.add("on");
    setTimeout(() => { location.href = url; }, 380);
    })(x, url);
  }
  addEventListener("pageshow", () => { wash.hidden = true; wash.classList.remove("on"); });

  let tt;
  function toast(msg) {
    const t = $("#toast"); t.textContent = msg; t.hidden = false; t.classList.remove("out");
    clearTimeout(tt); tt = setTimeout(() => { t.classList.add("out"); setTimeout(() => (t.hidden = true), 220); }, 3400);
  }

  root.innerHTML = `<div class="boot" aria-busy="true" aria-label="Loading Skilido"><img src="assets/brand/skilido-dark.webp" alt="" width="128" height="38"><i></i></div>`;
  boot();
})();
