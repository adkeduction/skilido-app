/* Skilido One · ecosystems in place.
 * Tapping FLY, FLY Bazaar, Icons Club or Spotlight shows that ORIGINAL app (copied from GitHub into ecosystems/, built from its
 * own source) right inside Skilido One: no redirect, no second sign-in, nothing added to Skilido's own design.
 * Laptop: under the Skilido header; the main tabs switch worlds.
 * Phone: under Skilido's top bar and world tabs (For you · Learn · Club · Bazaar); the world's own bottom tabs replace Skilido's dock.
 * Each world loads once and stays alive, so going back and forth keeps its state.
 */
(() => {
  const host = location.hostname || "localhost", proto = location.protocol === "https:" ? "https:" : "http:";
  // Live site: on only once the hosted worlds are set in index.html (window.SK_ECO_ORIGINS = { fly, club, spotlight }).
  // Until then nothing changes: FLY, Bazaar, Club and Spotlight keep opening their own sites as before.
  if (!/^(localhost|127\.0\.0\.1)$/.test(host) && !(window.SK_ECO_ORIGINS && window.SK_ECO_ORIGINS.fly && window.SK_ECO_ORIGINS.club)) return;
  const base = +location.port || 4321;   // locally the worlds sit on the next three ports (ecosystems/serve.mjs)
  const O = Object.assign({ fly: `${proto}//${host}:${base + 1}`, club: `${proto}//${host}:${base + 2}`, spotlight: `${proto}//${host}:${base + 3}` }, window.SK_ECO_ORIGINS || {});
  const FLY_ROLE = { student: "student", parent: "guardian", teacher: "teacher", admin: "coordinator" };
  const W = {
    fly: { name: "FLY", c: "#F04E23", d: "#9A2A0C", origin: () => O.fly, path: (u) => ({ student: "/app", guardian: "/parent", teacher: "/teach", coordinator: "/school" })[FLY_ROLE[u.role] || "student"] },
    bazaar: { name: "FLY Bazaar", c: "#F59E0B", d: "#8A5200", origin: () => O.fly, path: (u) => (phone.matches && FLY_ROLE[u.role] === "guardian" ? "/parent/bazaar" : "/bazaar") },   // phone parents: the Bazaar inside FLY, with FLY's own bottom tabs
    club: { name: "Icons Club", c: "#4F46E5", d: "#27238A", origin: () => O.club, path: (u) => (u.role === "teacher" ? "/app/teacher" : "/app/parent") },
    spotlight: { name: "Spotlight", c: "#C026D3", d: "#6B0F78", origin: () => O.spotlight, path: () => "/" },
  };
  const ORDER = ["fly", "bazaar", "club", "spotlight"];
  const reduce = matchMedia("(prefers-reduced-motion: reduce)"), phone = matchMedia("(max-width: 767px)");
  let user = { role: "parent", name: "" }, allowed = ORDER.slice(), cur = null, el = null, frames = {}, hooks = {};

  function src(k) {
    const u = new URL(W[k].path(user), W[k].origin());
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
    if (hh) { el.style.top = Math.max(0, Math.round(hh.getBoundingClientRect().bottom)) + "px"; el.style.bottom = "0px"; return; }
    const g = document.querySelector(".gbar"); el.style.top = (g ? Math.max(0, g.getBoundingClientRect().bottom) : 0) + "px"; el.style.bottom = "0px";
  }
  function frameFor(k) {
    if (frames[k]) return frames[k];
    const box = document.createElement("div"); box.className = "eco-world loading"; box.dataset.world = k; box.style.setProperty("--c", W[k].c);
    box.innerHTML = `<div class="eco-load" aria-hidden="true"><i></i></div>`;
    const frame = document.createElement("iframe");
    frame.title = W[k].name; frame.allow = "clipboard-write; fullscreen";
    frame.addEventListener("load", () => box.classList.remove("loading"));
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
    cur = k; place();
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
    el.classList.add("leaving"); document.documentElement.classList.remove("eco-on"); mhost()?.classList.remove("eco-open");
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
    setUser(u, allow) { const changed = u.role !== user.role || u.name !== user.name; user = { role: u.role || "parent", name: u.name || "" }; allowed = allow && allow.length ? ORDER.filter((k) => allow.includes(k)) : ORDER.slice();
      if (changed) { Object.values(frames).forEach((f) => f.box.remove()); frames = {}; } },
    open, close, route, isOpen: () => !!cur, current: () => cur, url: src,
  };
})();
