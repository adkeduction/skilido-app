/* Skilido One · ecosystems in place.
 * Tapping FLY, FLY Bazaar, Icons Club or Spotlight shows that ORIGINAL app (copied from GitHub, built from its own source into
 * eco/ in this site) right inside Skilido One: no redirect, no second sign-in, nothing added to Skilido's own design.
 * Laptop: under the Skilido header; the main tabs switch worlds.
 * Phone: under Skilido's top bar and world tabs (For you · Learn · Club · Bazaar); the world's own bottom tabs replace Skilido's dock.
 * Each world loads once and stays alive, so going back and forth keeps its state.
 */
(() => {
  // the worlds are built into this site (ecosystems/build.mjs -> eco/fly, eco/club, eco/spotlight)
  const O = Object.assign({ fly: "eco/fly", club: "eco/club", spotlight: "eco/spotlight" }, window.SK_ECO_ORIGINS || {});
  const FLY_ROLE = { student: "student", parent: "guardian", teacher: "teacher", admin: "coordinator" };
  const W = {
    fly: { name: "FLY", c: "#F04E23", d: "#9A2A0C", origin: () => O.fly, path: (u) => ({ student: "/app", guardian: "/parent", teacher: "/teach", coordinator: "/school" })[FLY_ROLE[u.role] || "student"] },
    bazaar: { name: "FLY Bazaar", c: "#F59E0B", d: "#8A5200", origin: () => O.fly, path: (u) => (phone.matches && FLY_ROLE[u.role] === "guardian" ? "/parent/bazaar" : "/bazaar") },   // phone parents: the Bazaar inside FLY, with FLY's own bottom tabs
    club: { name: "Icons Club", c: "#4F46E5", d: "#27238A", origin: () => O.club, path: (u) => (u.role === "teacher" ? "/app/teacher" : "/app/parent") },
    spotlight: { name: "Spotlight", c: "#C026D3", d: "#6B0F78", origin: () => O.spotlight, path: () => "/" },
  };
  const ORDER = ["fly", "bazaar", "club", "spotlight"];
  /* FLY inside Skilido One: Skilido already signs the student in, so FLY's "away for a while" PIN cover is switched off here only.
     The built-in copy is FLY's demo build, which reads its idle wait from this session value; the FLY website itself is untouched. */
  try { sessionStorage.setItem("fly-idle-test-ms", String(10 * 365 * 24 * 3600 * 1000)); } catch {}
  const reduce = matchMedia("(prefers-reduced-motion: reduce)"), phone = matchMedia("(max-width: 767px)");
  let user = { role: "parent", name: "" }, allowed = ORDER.slice(), cur = null, el = null, frames = {}, hooks = {}, hhH = 0, mini = false;
  /* phone: scrolling down inside a world tucks Skilido's slim header away so the world fills the screen; scrolling up brings it back.
     The world's frame changes size once per toggle (never animated: an animated resize re-lays the whole page every frame and stutters),
     a direction has to hold for a few pixels before it counts, and a toggle locks for a moment so momentum can't flip it back and forth. */
  const SAFE = "env(safe-area-inset-top, 0px)";
  let lockUntil = 0;
  function setMini(on) {
    if (on === mini || !el) return; mini = on; mhost()?.classList.toggle("eco-min", on);
    if (el.classList.contains("is-phone")) el.style.top = on ? SAFE : hhH + "px";
    lockUntil = performance.now() + 420;
  }
  // smooth, Apple-style scrolling inside the worlds (same-origin copies): the bounce stays inside the world, no smooth-scroll lag,
  // and big frosted panels that repaint on every scrolled frame become plain tinted panels on phones
  const SMOOTH = `html{overscroll-behavior-y:contain!important;scroll-behavior:auto!important;touch-action:manipulation;-webkit-text-size-adjust:100%}
body{overscroll-behavior-y:contain!important}*{-webkit-tap-highlight-color:transparent}
@media (max-width:767px){.sticky[class*="backdrop-blur"]:not(header){-webkit-backdrop-filter:none!important;backdrop-filter:none!important}}`;
  // Skilido One skin for FLY: no FLY wordmark or "Demo: pick a kid" box in the side panel (tabs spread to fill it),
  // and the dashboard's hero + mission + stats cards 15% shorter as whole cards (contents stay full size)
  const FLYSKIN = `aside.night>a.inline-block{display:none!important}
aside.night>.space-y-2>.text-xs{display:none!important}
aside.night{padding-top:18px!important;padding-bottom:16px!important}
aside.night>nav{padding-block:0!important;gap:4px}
@media (min-width:768px){
[class*="_heroBody_wqska_"]{min-height:21.1cqw!important;padding-block:13px!important}
[class*="_heroArt_wqska_"] img{object-position:right 30%!important}}
@media (min-width:1200px){
[class*="_mission_wqska_21"]{min-height:0!important;padding-top:12px!important;padding-bottom:10px!important}
[class*="_missionBody_wqska_"]{margin-top:8px!important}
[class*="_missionButton_wqska_"]{margin-top:8px!important}
[class*="_missionCopy_wqska_"]>a.mt-2{margin-top:4px!important}
[class*="_stats_wqska_21"]{min-height:0!important;padding:8px!important;gap:8px!important}
[class*="_stat_wqska_21"]{min-height:0!important;padding-block:3px!important;gap:0!important}
[class*="_statValue_wqska_"]{margin-top:0!important}
[class*="_statLabel_wqska_"]{margin-top:2px!important}}`;
  function smooth(d, k) { if (d.getElementById("sk-smooth")) return; const st = d.createElement("style"); st.id = "sk-smooth"; st.textContent = SMOOTH + (k === "fly" || k === "bazaar" ? FLYSKIN : ""); (d.head || d.documentElement).appendChild(st); }
  // FLY's demo data is built around a sample kid ("Diya"); inside Skilido One the kid is the signed-in student (or the parent's child),
  // so every place FLY prints that name shows the same first name as the rest of Skilido
  const FLY_KID = /\bDiya\b/g, FLY_ATTRS = ["alt", "title", "aria-label", "placeholder"];
  function rename(d, k) {
    let kid = ((user.role === "student" ? user.name : user.kid) || user.kid || "").trim().split(/\s+/)[0];
    if (!kid || kid === "Diya") kid = "Dharshit";
    if (k === "club") kid = "Dharshit";
    if (!(k === "fly" || k === "bazaar" || k === "club") || !d.body) return;
    const fixText = (n) => { if (n.nodeValue && n.nodeValue.includes("Diya")) n.nodeValue = n.nodeValue.replace(FLY_KID, kid); };
    const fixEl = (e) => { for (const a of FLY_ATTRS) { const v = e.getAttribute(a); if (v && v.includes("Diya")) e.setAttribute(a, v.replace(FLY_KID, kid)); } };
    const sweep = (root) => {
      if (root.nodeType === 3) return fixText(root);
      if (root.nodeType !== 1) return;
      if (/^(SCRIPT|STYLE|TEXTAREA)$/.test(root.tagName)) return;
      fixEl(root);
      const w = d.createTreeWalker(root, 5, { acceptNode: (n) => (n.nodeType === 1 && /^(SCRIPT|STYLE|TEXTAREA)$/.test(n.tagName) ? 2 : 1) });
      for (let n = w.nextNode(); n; n = w.nextNode()) n.nodeType === 3 ? fixText(n) : fixEl(n);
    };
    sweep(d.body); if (d.title.includes("Diya")) d.title = d.title.replace(FLY_KID, kid);
    new MutationObserver((list) => { for (const m of list) {
      if (m.type === "characterData") fixText(m.target);
      else if (m.type === "attributes") fixEl(m.target);
      else m.addedNodes.forEach(sweep);
    } }).observe(d.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: FLY_ATTRS });
  }
  function watchScroll(k, frame) {
    let d; try { d = frame.contentDocument; } catch { return; } if (!d) return;
    smooth(d, k); rename(d, k);
    const last = new WeakMap(); let acc = 0, raf = 0, tgt = null;
    const seen = () => {
      raf = 0;
      if (cur !== k || !el || !el.classList.contains("is-phone")) return;
      const root = d.scrollingElement || d.documentElement, list = [root];
      let t = tgt && tgt.nodeType === 1 ? tgt : null;   // plus the scrolling box that fired, if it isn't the page
      while (t && t !== d.documentElement && t !== d.body) { if (t.scrollHeight > t.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(t).overflowY)) list.unshift(t); t = t.parentElement; }
      for (const b of list) { const y = b.scrollTop, dy = y - (last.get(b) ?? y); last.set(b, y);
        if (dy === 0 && !(b === root && y < 24)) continue;   // only the box that actually moved decides
        if (y < 24) { acc = 0; setMini(false); return; }
        if (performance.now() < lockUntil) { acc = 0; return; }
        acc = Math.sign(dy) === Math.sign(acc) ? acc + dy : dy;
        if (acc > 36) { acc = 0; setMini(true); } else if (acc < -48) { acc = 0; setMini(false); }
        return; }
    };
    // at most one check per frame, while the finger moves and through momentum
    d.addEventListener("scroll", (e) => { tgt = e.target; if (!raf) raf = requestAnimationFrame(seen); }, { capture: true, passive: true });
  }

  function src(k) {
    // always the app's index.html with the page in ?at=, so no server rewrite rules are needed on the host
    const u = new URL(W[k].origin().replace(/\/$/, "") + "/index.html", location.href), at = W[k].path(user);
    if (at !== "/") u.searchParams.set("at", at);
    if (k === "fly" || k === "bazaar") { u.searchParams.set("sk", FLY_ROLE[user.role] || "student"); if (user.name) u.searchParams.set("skn", user.name); }
    if (k === "club") u.searchParams.set("mock", user.role === "teacher" ? "teacher" : "parent");
    return u.href;
  }
  const mhost = () => document.getElementById("m-host"), mq = (sel) => mhost()?.shadowRoot?.querySelector(sel);
  function build() {
    el = document.createElement("section");
    el.className = "eco"; el.id = "eco"; el.hidden = true; el.setAttribute("aria-label", "Skilido ecosystem");
    el.innerHTML = `<div class="eco-stage"></div>`;
    document.body.appendChild(el);
    addEventListener("resize", () => cur && place());
  }
  function place() {
    // phone: keep Skilido's top bar and world tabs; the world fills everything under them, with its own bottom tabs
    const hh = phone.matches && mq(".hh");
    el.classList.toggle("is-phone", !!hh); mhost()?.classList.toggle("eco-open", !!hh);
    if (hh) { if (!mini) hhH = Math.max(0, Math.round(hh.getBoundingClientRect().bottom)); el.style.top = mini ? SAFE : hhH + "px"; el.style.bottom = "0px"; return; }
    const g = document.querySelector(".gbar"); el.style.top = (g ? Math.max(0, g.getBoundingClientRect().bottom) : 0) + "px"; el.style.bottom = "0px";
  }
  function frameFor(k) {
    if (frames[k]) return frames[k];
    const box = document.createElement("div"); box.className = "eco-world loading"; box.dataset.world = k; box.style.setProperty("--c", W[k].c);
    box.innerHTML = `<div class="eco-load" aria-hidden="true"><i></i></div>`;
    const frame = document.createElement("iframe");
    frame.title = W[k].name; frame.allow = "clipboard-write; fullscreen";
    frame.addEventListener("load", () => { box.classList.remove("loading"); watchScroll(k, frame); });
    frame.src = src(k); box.appendChild(frame);
    el.querySelector(".eco-stage").appendChild(box);
    return (frames[k] = { box, frame });
  }

  /** Show a world (k). */
  function open(k, from, push = true) {
    if (!W[k]) return false;
    if (!allowed.includes(k)) { hooks.denied?.(k); return true; }
    if (!el) build();
    const was = cur, first = el.hidden;
    if (push && location.hash !== `#/x/${k}`) history.pushState({ eco: k }, "", `#/x/${k}`);
    cur = k; setMini(false); place();
    el.style.setProperty("--c", W[k].c); el.style.setProperty("--d", W[k].d);
    const f = frameFor(k);
    document.title = `${W[k].name} · Skilido`;
    hooks.world?.(k);
    if (first) { el.hidden = false; document.documentElement.classList.add("eco-on"); el.classList.remove("in"); void el.offsetWidth; el.classList.add("in"); }
    Object.entries(frames).forEach(([n, x]) => {
      const on = n === k; x.box.setAttribute("aria-hidden", !on); x.frame.tabIndex = on ? 0 : -1;
      if (reduce.matches || first || !was || was === k) { x.box.classList.toggle("on", on); x.box.classList.remove("from-l", "from-r", "out", "to-l", "to-r"); return; }
      const dir = ORDER.indexOf(k) > ORDER.indexOf(was) ? "from-r" : "from-l";
      if (on) { x.box.classList.remove("out", "to-l", "to-r"); x.box.classList.add(dir); void x.box.offsetWidth; x.box.classList.add("on"); x.box.classList.remove(dir); }
      else if (n === was) { x.box.classList.remove("on"); x.box.classList.add("out", dir === "from-r" ? "to-l" : "to-r"); setTimeout(() => x.box.classList.remove("out", "to-l", "to-r"), 520); }
      else x.box.classList.remove("on");
    });
    setTimeout(() => f.frame.focus({ preventScroll: true }), first ? 520 : 60);
    return true;
  }
  function close() {
    if (!el || el.hidden) { cur = null; return; }
    const k = cur; cur = null;
    setMini(false); el.classList.add("leaving"); document.documentElement.classList.remove("eco-on"); mhost()?.classList.remove("eco-open");
    setTimeout(() => { el.hidden = true; el.classList.remove("leaving", "in"); }, reduce.matches ? 0 : 320);
    hooks.closed?.(k);
  }
  /** Called by app.js on every route: shows the world named in #/x/<k>, hides it on any other route. */
  function route() {
    const m = /^#\/x\/([a-z]+)/.exec(location.hash);
    if (m && W[m[1]]) { if (cur !== m[1]) open(m[1], null, false); return allowed.includes(m[1]); }
    if (cur) close();
    return false;
  }

  window.SkilidoEco = {
    init(h) { hooks = h || {}; },
    setUser(u, allow) { const changed = u.role !== user.role || u.name !== user.name || (u.kid || "") !== (user.kid || ""); user = { role: u.role || "parent", name: u.name || "", kid: u.kid || "" }; allowed = allow && allow.length ? ORDER.filter((k) => allow.includes(k)) : ORDER.slice();
      if (changed) { Object.values(frames).forEach((f) => f.box.remove()); frames = {}; } },
    open, close, route, isOpen: () => !!cur, current: () => cur, url: src,
  };
})();
