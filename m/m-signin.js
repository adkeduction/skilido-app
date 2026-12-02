/* Skilido One · phone sign-in, in the Skilido One Demo artifact's design.
 *
 * Sign-in is the site's real door (door.js: same requests to the Skilido One learn service, same token and
 * remembered-device storage, same outcomes). This file only gives it the artifact's full-screen phone look:
 * it mounts the door inside a shadow root with m/m-signin.css, and adds the artifact's welcome art.
 * "Add a child" for a signed-in parent runs the artifact's child → is this your child → consent steps
 * against /child/find and /family/child/add, the same calls the learning portal makes.
 *
 *   SkilidoMobileSignIn.mount(hostEl, { mode, onDone, onCancel })   → Promise<boolean>
 *     mode "signin"      : the door. onDone(start) fires when door.js would call its enter(start) hook.
 *     mode "exitStudent" : same door; it opens on the parent's PIN because Student mode left skilido.back.
 *     mode "addchild"    : signed-in parent connects another child. onDone({ children }) after the server
 *                          confirms; onCancel() if they back out of the first step.
 *   SkilidoMobileSignIn.unmount()
 */
(() => {
  "use strict";
  const SRC = (document.currentScript && document.currentScript.src) || location.href;
  const V = (/\?v=[\w.]+$/.exec(SRC) || ["?v=dev"])[0];
  const here = (p) => new URL(p, SRC).href;   // css and art sit next to this file, wherever the page is
  const FONTS = "https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&family=Nunito:wght@600;700;800&family=Bricolage+Grotesque:wght@600;700;800&display=swap";
  const BASE = "https://qpcdaelthbydyldpetrx.supabase.co/functions/v1/learn", TK = "skilido.lt";
  const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ART = { f1: "art/f1-dd7c9277e7.webp", f2: "art/f2-270366d2a4.webp", leapy: "art/leapy-a9a2cd8b6c.webp", club: "art/clubmark-e4efebd379.webp", fly: "art/flyicon-0613ed2e63.svg" };

  const $ = (s, r) => r.querySelector(s), $$ = (s, r) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const wait = (ms) => new Promise((r) => setTimeout(r, RM ? Math.min(ms, 60) : ms));
  const P = { back: "M15 5l-7 7 7 7", school: "M2 9l10-5 10 5-10 5zM6 11v5c3 2.5 9 2.5 12 0v-5", card: "M3 5h18v14H3zM7 10h4M7 14h6M15 10h2", check: "M5 12.5l4.5 4.5L19 7.5", lock: "M6 11h12v9H6zM9 11V8a3 3 0 016 0v3", user: "M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 4-6 8-6s8 2 8 6", info: "M12 22a10 10 0 100-20 10 10 0 000 20zM12 11v6M12 7.5v.5", spark: "M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6", heart: "M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z" };
  const ic = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[n] || P.info}"/></svg>`;
  const R = (i) => ` dr-rise" style="--i:${i}`;
  const COLORS = ["#2563EB", "#DB2777", "#16A34A", "#F59E0B", "#7C3AED", "#0891B2"];
  const hue = (s) => COLORS[[...String(s)].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
  // the same five points and classes as the door (door.js) and the portal's add-a-child form
  const CONSENT = ["I am the parent or guardian of this child.", "My child may use Skilido for learning, stories and team activities.", "I understand teachers supervise what students share.", "Skilido may save my child's lessons, answers and progress.", "I can see my child's activity and withdraw this consent at any time."];
  const GRADES = [[-1, "LKG"], [0, "UKG"], [1, "Grade 1"], [2, "Grade 2"], [3, "Grade 3"], [4, "Grade 4"], [5, "Grade 5"], [6, "Grade 6"], [7, "Grade 7"], [8, "Grade 8"]];

  /* one card for the whole page: door.js binds its click and key listeners once per card element,
     so reusing it keeps a second sign-in from typing every PIN digit twice */
  const wrap = document.createElement("div");
  wrap.innerHTML = `<div class="dr-host" id="m-card"></div><div class="m-toast" id="m-toast" role="status" aria-live="polite"></div>`;
  const card = $("#m-card", wrap), toastEl = $("#m-toast", wrap);
  let host = null, cssP = null, toastT = 0, decor = null, mode = "", opts = {};

  function toast(m) { toastEl.textContent = m; toastEl.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove("on"), 2600); }
  const css = () => (cssP ||= fetch(here("m-signin.css" + V)).then((r) => { if (!r.ok) throw new Error("css"); return r.text(); }).catch((e) => { cssP = null; throw e; }));
  function fonts() { if (!document.getElementById("m-fonts")) { const l = Object.assign(document.createElement("link"), { rel: "stylesheet", href: FONTS, id: "m-fonts" }); document.head.appendChild(l); } }

  /* the artifact's look on the door's screens: floating photo orbs on the welcome, Leapy on the class code */
  function decorate(scr) {
    const orbit = $(".dr-apps", scr);
    if (orbit) {
      orbit.classList.remove("dr-apps"); orbit.classList.add("wl"); scr.classList.add("wl-scr");
      const pp = $(".dr-p", scr); if (pp) pp.textContent = "Learning, Skill Passport, FLY and the Club — all in one place.";
      orbit.innerHTML = `<div class="wl-box"><span class="wl-glow"></span><span class="wl-rays"><i></i><i></i><i></i></span><span class="wl-spk s1"></span><span class="wl-spk s2"></span>` + [["learn", 0, "left:5%;top:3%;width:28%"], ["pass", 1, "right:4%;top:4%;width:28%"], ["fly", 2, "left:9%;top:53%;width:23.5%"], ["club", 3, "right:6%;top:52%;width:25%"], ["leo", 4, "left:29%;top:17%;width:42%"]]
        .map(([k, i, pos]) => `<span class="wl-t wl-${k}" style="--i:${i};${pos}"><img src="${here("art/wl-" + k + ".webp?v=1")}" alt=""></span>`).join("") + "</div>";
      return;
      orbit.innerHTML = [["f2", 0, -3, "left:9%;top:14%", 92, "#FFC72C"], ["leapy", 1, 3, "left:40%;top:34%", 118, "#fff"], ["f1", 2, 4, "right:8%;top:6%", 78, "#E9E5FF"], ["club", 3, -2, "right:13%;top:58%", 66, "#FBF6EC", "fit", 12], ["fly", 4, 2, "left:14%;top:64%", 62, "#1D1B4B", "fit", 6]]
        .map(([k, i, r, pos, s, bg, fit, pad]) => `<span class="dr-orb${fit ? " fit" : ""}" style="--i:${i};--r:${r}deg;${pos};width:${s}px;height:${s}px;background:${bg}${pad ? `;padding:${pad}px` : ""}"><img src="${here(ART[k])}" alt=""></span>`).join("");
    }
    const m = $(".dr-mascot img", scr); if (m) m.src = here(ART.leapy);
  }
  function watch() {
    decor?.disconnect();
    decor = new MutationObserver((list) => list.forEach((x) => x.addedNodes.forEach((n) => n.nodeType === 1 && n.classList.contains("dr-scr") && decorate(n))));
    decor.observe(card, { childList: true });
  }

  async function mount(hostEl, o = {}) {
    unmount(); opts = o; mode = o.mode || "signin"; fonts();
    let sheet; try { sheet = await css(); } catch { return false; }
    host = hostEl;
    const sr = host.shadowRoot || host.attachShadow({ mode: "open" });
    sr.innerHTML = `<style>${sheet}</style>`; sr.appendChild(wrap);
    card.className = "dr-host"; card.innerHTML = "";
    watch();
    if (mode === "addchild") { addChild(); return true; }
    if (!window.SkilidoDoor) { toast("Sign-in couldn't load. Please refresh."); return false; }
    window.SkilidoDoor.mount(card, { toast, enter: (start) => { if (opts.onDone) opts.onDone(start); } });
    return true;
  }
  function unmount() { decor?.disconnect(); decor = null; if (wrap.parentNode) wrap.remove(); card.innerHTML = ""; host = null; K = null; }

  /* ================= add a child (signed-in parent) ================= */
  let K = null, hist = [], cur = null;
  async function api(path, body) {
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 15000);
    let tok = ""; try { tok = localStorage.getItem(TK) || sessionStorage.getItem(TK) || ""; } catch {}
    try { const r = await fetch(BASE + path, { method: "POST", signal: ctl.signal, headers: { "content-type": "application/json", ...(tok ? { "x-sk-learn": tok } : {}) }, body: JSON.stringify(body) }); return { ok: r.ok, s: r.status, b: await r.json().catch(() => ({})) }; }
    catch { return { ok: false, s: 0, b: { message: navigator.onLine === false ? "You're offline. Check your connection and try again." : "We couldn't reach Skilido. Please try again." } }; }
    finally { clearTimeout(tm); }
  }
  const SCR = {
    kchild: () => ({ step: 1, html: `<div class="dr-bd"><h2 class="dr-h${R(0)}">Connect your child</h2><p class="dr-p${R(1)}">Both are on the slip from your child's school.</p>
      <label class="dr-fld${R(2)}"><span>Class code</span><div class="dr-inp" id="k-ccbox">${ic("school")}<input class="code" id="k-ccode" maxlength="8" autocomplete="off" autocapitalize="characters" placeholder="SKLDEM"></div></label>
      <label class="dr-fld${R(3)}"><span>Student ID</span><div class="dr-inp" id="k-sidbox">${ic("card")}<input id="k-sid" maxlength="12" autocomplete="off" autocapitalize="characters" placeholder="SK1003"></div></label>
      <div class="dr-msg" id="k-msg" role="alert"></div><div id="k-found" aria-live="polite"></div><div class="dr-chips${R(4)}" id="k-chips"><button class="dr-chip" data-k="fillSlip">${ic("spark")}Use the sample slip</button><button class="dr-chip" data-k="slipHelp">${ic("info")}Where do I find these?</button></div></div>
      <div class="dr-ft"><button class="dr-btn" id="k-go" data-k="find" disabled>Find my child</button><button class="dr-btn ghost" data-k="toDirect">My child isn't at a partner school</button></div>`,
      init(el) { const a = $("#k-ccode", el), b = $("#k-sid", el), chk = () => { $("#k-go", el).disabled = !(/^[A-Za-z0-9]{4,8}$/.test(a.value.trim()) && b.value.trim().length > 2); $("#k-msg", el).classList.remove("on"); $("#k-ccbox", el).classList.remove("err"); $("#k-sidbox", el).classList.remove("err"); if ($("#k-found", el).firstChild) { $("#k-found", el).replaceChildren(); $("#k-chips", el).hidden = false; const g = $("#k-go", el); g.dataset.k = "find"; g.textContent = "Find my child"; K.child = null; } }; a.addEventListener("input", chk); b.addEventListener("input", chk); setTimeout(() => a.focus(), 60); } }),
    kfound: () => ({ step: 2, html: `<div class="dr-bd"><h2 class="dr-h${R(0)}">Is this your child?</h2>
      <div class="dr-kid"><span class="dr-av" style="--c:${hue(K.child.name)}">${esc(K.child.first[0])}</span><div><b>${esc(K.child.name)}</b><small>${esc(K.child.cls)}${K.child.school ? ` · ${esc(K.child.school)}` : ""}</small><span class="dr-badge">${ic("check")}Matched by the school's record</span></div></div>
      <p class="dr-p small${R(3)}">We show the name only after the class code and Student ID match.</p></div>
      <div class="dr-ft"><button class="dr-btn" data-k="toConsent">Yes, that's ${esc(K.child.first)}</button><button class="dr-btn ghost" data-k="back">No, go back</button></div>` }),
    kdirect: () => ({ step: 2, html: `<div class="dr-bd"><h2 class="dr-h${R(0)}">Tell us about your child</h2><p class="dr-p${R(1)}">Just the first name, class and a 4-digit PIN they'll remember.</p>
      <label class="dr-fld${R(2)}"><span>Child's first name</span><div class="dr-inp">${ic("user")}<input id="k-dn" maxlength="40" autocomplete="off" placeholder="Ira"></div></label>
      <label class="dr-fld${R(3)}"><span>Class</span><div class="dr-inp">${ic("school")}<select id="k-dg"><option value="">Choose a class</option>${GRADES.map(([v, t]) => `<option value="${v}">${t}</option>`).join("")}</select></div></label>
      <label class="dr-fld${R(4)}"><span>Your child's 4-digit PIN</span><div class="dr-inp">${ic("lock")}<input id="k-dp" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="4 numbers" class="code"></div></label><div class="dr-msg" id="k-dmsg" role="alert"></div></div>
      <div class="dr-ft"><button class="dr-btn" id="k-dgo" data-k="directGo" disabled>Continue</button></div>`,
      init(el) { const n = $("#k-dn", el), g = $("#k-dg", el), p = $("#k-dp", el), chk = () => { p.value = p.value.replace(/\D/g, ""); $("#k-dgo", el).disabled = !(n.value.trim().length > 1 && g.value !== "" && /^\d{4}$/.test(p.value)); $("#k-dmsg", el).classList.remove("on"); }; [n, p].forEach((x) => x.addEventListener("input", chk)); g.addEventListener("change", chk); setTimeout(() => n.focus(), 60); } }),
    kconsent: () => ({ step: 3, html: `<div class="dr-bd"><h2 class="dr-h${R(0)}">Your consent for ${esc(K.child ? K.child.first : K.direct.name)}</h2><p class="dr-p${R(1)}">Five short points.</p>
      <div class="dr-cs">${CONSENT.map((c, i) => `<button type="button" class="dr-ci${R(2 + i)}" role="checkbox" aria-checked="false" data-k="tick"><span class="bx"><svg viewBox="0 0 24 24" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span><span>${c}</span></button>`).join("")}</div><div class="dr-msg" id="k-cmsg" role="alert"></div></div>
      <div class="dr-ft"><button class="dr-btn line" data-k="tickAll" id="k-tall">Agree to all five</button><button class="dr-btn" id="k-cok" data-k="save" disabled>I agree, connect ${esc(K.child ? K.child.first : K.direct.name)}</button></div>` }),
    kdone: () => { const n = K.child ? K.child.first : K.direct.name; return { html: `<div class="dr-bd ctr"><div class="dr-burst" aria-hidden="true">${RM ? "" : Array.from({ length: 22 }, (_, i) => `<i style="background:${["#FFC72C", "#4B3FD6", "#12805A", "#FF6A1F", "#0062B7", "#F0346B"][i % 6]};--x:${Math.round(Math.cos(i * 1.7) * (90 + (i % 5) * 26))}px;--y:${Math.round(Math.sin(i * 1.7) * (90 + (i % 4) * 30) + 50)}px;--rt:${i * 47}deg;animation-delay:${i * 12}ms"></i>`).join("")}</div>
      <div class="dr-big"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div><h2 class="dr-h${R(2)}">${esc(n)} is connected</h2><p class="dr-p${R(3)}">Home now follows the child you pick at the top.</p>
      <div class="dr-sum${R(4)}"><div>${ic("check")}<span>${K.child ? "Matched with the school's record" : "Child account created"}</span></div><div>${ic("check")}<span>Consent recorded</span></div><div>${ic("check")}<span>${esc(n)} opens Student mode with their own PIN</span></div></div></div>
      <div class="dr-ft"><button class="dr-btn sun" data-k="finish">Back to the app</button></div>` }; },
  };
  function go(name, o = {}) {
    if (!o.replace && !o.back && cur) hist.push(cur.name);
    const sc = SCR[name](), el = document.createElement("div"); el.className = "dr-scr";
    const n = sc.step, back = name !== "kdone";
    el.innerHTML = `${n || back ? `<div class="dr-nav">${back ? `<button class="dr-bk" data-k="back" aria-label="Back">${ic("back")}</button>` : "<span></span>"}${n ? `<div class="dr-prog"><i style="width:${n / 3 * 100}%"></i></div><span class="dr-n">${n}/3</span>` : ""}</div>` : ""}${sc.html}`;
    const old = cur && cur.el; cur = { name, el };
    card.appendChild(el); if (sc.init) sc.init(el);
    if (old) { if (RM) old.remove(); else { el.classList.add(o.back ? "in-b" : "in"); old.classList.add(o.back ? "out-b" : "out"); setTimeout(() => old.remove(), 260); } }
    const h = $(".dr-h", el); if (h) { h.setAttribute("tabindex", "-1"); setTimeout(() => h.focus({ preventScroll: true }), 30); }
  }
  function sheet(html) { let d = $("#dr-sheet", card); if (!d) { d = document.createElement("div"); d.id = "dr-sheet"; d.className = "dr-sheet"; card.appendChild(d); } d.innerHTML = `<div class="dr-sheet-in" role="dialog" aria-modal="true">${html}<button class="dr-btn" data-k="closeSheet">OK</button></div>`; d.hidden = false; requestAnimationFrame(() => d.classList.add("on")); $("button", d).focus(); }
  const closeSheet = () => { const d = $("#dr-sheet", card); if (d) { d.classList.remove("on"); setTimeout(() => (d.hidden = true), 220); } };
  const busy = (b, on, label) => { if (!b) return; b.disabled = on; if (label) b.dataset.l ??= b.innerHTML; b.innerHTML = on && label ? label : b.dataset.l || b.innerHTML; };
  const A = {
    back: () => { const n = hist.pop(); if (n) go(n, { back: true, replace: true }); else if (opts.onCancel) opts.onCancel(); },
    closeSheet,
    fillSlip: () => { const a = $("#k-ccode", card), b = $("#k-sid", card); a.value = "SKLDEM"; b.value = "SK1003"; a.dispatchEvent(new Event("input")); },
    slipHelp: () => sheet(`<h3>The school slip</h3><p class="dr-p">Every family gets one from the class teacher, on paper or as a message.</p><div class="dr-slip">Skilido Demo School · Demo Class<br>Class code: <b>SKLDEM</b><br>Student ID: <b>SK1003</b></div><p class="dr-p small">Lost it? The school office can print it again.</p>`),
    find: async (b) => { const code = $("#k-ccode", card).value.trim().toUpperCase(), sid = $("#k-sid", card).value.trim().toUpperCase(); busy(b, true, "Checking with the school…");
      const r = await api("/child/find", { classCode: code, studentId: sid }); busy(b, false);
      if (!r.ok) { $("#k-ccbox", card).classList.add("err"); $("#k-sidbox", card).classList.add("err"); const m = $("#k-msg", card); m.textContent = r.s === 401 ? "Your session ended. Please sign in again." : r.b.message || "That didn't work. Please try again."; m.classList.add("on"); return; }
      K.child = r.b.child; K.link = { classCode: code, studentId: sid }; K.direct = null;
      const c = K.child; $("#k-found", card).innerHTML = `<div class="dr-kid"><span class="dr-av" style="--c:${hue(c.name)}">${esc(c.first[0])}</span><div><b>${esc(c.name)}</b><small>${esc(c.cls)}${c.school ? ` · ${esc(c.school)}` : ""}</small><span class="dr-badge">${ic("check")}Matched by the school's record</span></div></div><p class="dr-p small">Not your child? Change the class code or Student ID above and check again.</p>`; $("#k-chips", card).hidden = true; b.dataset.k = "toConsent"; b.textContent = `Yes, that's ${c.first}. Continue`; b.disabled = false; },
    toDirect: () => go("kdirect"),
    directGo: () => { const d = { name: $("#k-dn", card).value.trim(), grade: +$("#k-dg", card).value, pin: $("#k-dp", card).value }; if (/^(\d)\1+$/.test(d.pin)) { const m = $("#k-dmsg", card); m.textContent = "Choose a PIN that isn't all the same number."; m.classList.add("on"); return; } K.direct = d; K.child = null; K.link = null; go("kconsent"); },
    toConsent: () => go("kconsent"),
    tick: (b) => { b.setAttribute("aria-checked", b.getAttribute("aria-checked") !== "true"); const all = $$('.dr-ci[aria-checked="true"]', card).length === 5; $("#k-cok", card).disabled = !all; $("#k-tall", card).style.display = all ? "none" : ""; },
    tickAll: () => $$(".dr-ci", card).forEach((b, i) => setTimeout(() => { b.setAttribute("aria-checked", "true"); if (i === 4) { $("#k-cok", card).disabled = false; $("#k-tall", card).style.display = "none"; } }, RM ? 0 : i * 110)),
    save: async (b) => { busy(b, true, "Connecting…");
      const consent = { version: "skilido-family-2026-11", items: [true, true, true, true, true] };
      const r = await api("/family/child/add", K.link ? { consent, link: K.link } : { consent, child: K.direct }); busy(b, false);
      if (!r.ok) { const m = $("#k-cmsg", card); m.textContent = r.s === 401 ? "Your session ended. Please sign in again." : r.b.message || "Please try again."; m.classList.add("on"); return; }
      K.children = r.b.children; go("kdone", { replace: true }); hist = []; },
    finish: () => { if (opts.onDone) opts.onDone({ children: K.children }); },
  };
  function addChild() { K = {}; hist = []; cur = null; go("kchild"); }
  card.addEventListener("click", (e) => { if (mode !== "addchild") return; const b = e.target.closest("[data-k]"); if (!b || b.disabled || !card.contains(b)) return; e.preventDefault(); const f = A[b.dataset.k]; if (f) f(b); });   // data-k, so the door's own data-a listener on this card never runs these

  /* keyboard on the PIN pad: door.js listens on window once per card it has ever been mounted on (the laptop card
     included), so a digit could land twice. While this pad is showing, take the key here first and press the
     matching on-screen key once; the door's click handler then does exactly what a tap does. */
  addEventListener("keydown", (e) => {
    if (!host || mode === "addchild" || !card.isConnected) return;
    const scr = [...card.querySelectorAll(".dr-scr")].pop(), dots = scr && $("#dr-dots", scr);
    const k = /^\d$/.test(e.key) ? e.key : e.key === "Backspace" ? "del" : null;
    if (!dots || !k || e.composedPath().some((n) => n.matches && n.matches("input,select,textarea"))) return;
    const key = $(`.dr-key[data-v="${k}"]`, scr); if (!key) return;
    e.stopPropagation(); e.preventDefault(); key.click();
  }, true);

  window.SkilidoMobileSignIn = { mount, unmount, mounted: () => !!host };
})();
