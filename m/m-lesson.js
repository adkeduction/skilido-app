/* Skilido One · phone lesson player, in the Skilido One Demo artifact's story-player design.
 * Plays any lesson from the learning service (the same engine as portal.js): story cards, "I did this" steps,
 * videos, quiz, scenario, sort, order, match and reflections. Answers are checked on the server only; the first
 * try is what counts. Resumes at the saved step on any device.
 *
 *   SkilidoMobileLesson.open(hostEl, lessonId, { onClose(result) })   // result: { completed, lessonId, next }
 *   SkilidoMobileLesson.close()
 *
 * Renders full screen inside its own shadow root on hostEl, reusing the phone app's stylesheets (m.css, m-polish.css,
 * sprites) so a lesson looks like part of the app; m-lesson.css adds the lesson parts. */
(() => {
  "use strict";
  const BASE = (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && (() => { try { return sessionStorage.getItem("skilido.learnmock"); } catch { return null; } })() ? location.origin + "/staging/learn" : "https://qpcdaelthbydyldpetrx.supabase.co/functions/v1/learn")   /* localhost only: staging/learn-mock.mjs */, TK = "skilido.lt";
  const V = (/\?v=[\w.]+$/.exec((document.currentScript && document.currentScript.src) || "") || ["?v=dev"])[0];
  const ROOT = (() => { try { return new URL("../", document.currentScript.src).href; } catch { return ""; } })();   // the site root, wherever the page is
  const RM = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const token = () => { try { return localStorage.getItem(TK) || sessionStorage.getItem(TK) || ""; } catch { return ""; } };
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const text = (url) => fetch(url).then((r) => { if (!r.ok) throw new Error(url); return r.text(); });
  let assetsP = null;
  const assets = () => (assetsP ||= Promise.all(["m/m.css", "m/m-polish.css", "m/m-lesson.css", "m/sprites.svg"].map((u) => text(ROOT + u + V))).catch((e) => { assetsP = null; throw e; }));

  async function api(method, path, body) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 12000);
    try {
      const r = await fetch(BASE + path, { method, signal: ctl.signal, headers: { ...(method === "POST" ? { "content-type": "application/json" } : {}), ...(token() ? { "x-sk-learn": token() } : {}) }, body: method === "POST" ? JSON.stringify(body || {}) : undefined });
      const j = await r.json().catch(() => null);
      return { ok: r.ok, status: r.status, data: j || {} };
    } catch {
      return { ok: false, status: 0, data: { message: navigator.onLine === false ? "You're offline. Your work is safe; try again when you're connected." : "We couldn't reach Skilido. Please try again." } };
    } finally { clearTimeout(t); }
  }

  /* icons: the app's sprite (m/sprites.svg) plus the few a lesson needs that the app doesn't have */
  const EXTRA = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
    <symbol id="i-x" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></symbol>
    <symbol id="i-bulb" viewBox="0 0 24 24"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.8.6 1.5 1.5 1.5 2.6V17h4v-.5c0-1.1.7-2 1.5-2.6A6 6 0 0 0 12 3z"/></symbol>
    <symbol id="i-target" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/></symbol>
    <symbol id="i-mask" viewBox="0 0 24 24"><path d="M4 5c5-1.5 11-1.5 16 0v6c0 5-3.6 8.5-8 9-4.4-.5-8-4-8-9z"/><path d="M8.5 10.5h2M13.5 10.5h2M9 15c2 1.4 4 1.4 6 0"/></symbol>
    <symbol id="i-layers" viewBox="0 0 24 24"><path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/></symbol>
    <symbol id="i-file" viewBox="0 0 24 24"><path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/></symbol>
    <symbol id="i-heart" viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></symbol>
    <symbol id="i-trend" viewBox="0 0 24 24"><path d="m3 17 6-6 4 4 8-8M15 7h6v6"/></symbol>
    <symbol id="i-msg" viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4z"/></symbol>
    <symbol id="i-drop" viewBox="0 0 24 24"><path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/></symbol>
    <symbol id="i-box" viewBox="0 0 24 24"><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/></symbol>
    <symbol id="i-store" viewBox="0 0 24 24"><path d="M4 9 5.5 4h13L20 9M4 9h16v11H4zM9 20v-6h6v6"/></symbol>
    <symbol id="i-up" viewBox="0 0 24 24"><path d="m6 15 6-6 6 6"/></symbol>
    <symbol id="i-sparkle" viewBox="0 0 24 24"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/></symbol>
    <symbol id="i-checkbox" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="m8.5 12 2.5 2.5 4.5-5"/></symbol>
  </defs></svg>`;
  const ic = (n, st = "") => `<svg class="i" ${st}><use href="#i-${n}"/></svg>`;
  const SCORED = ["quiz", "scenario", "sort", "order", "match"];
  const LABEL = { card: "Learn", do: "Try it", video: "Watch", quiz: "Quiz", scenario: "What would you do?", sort: "Sort", order: "Order", match: "Match", reflect: "Reflect" };
  const ART = { card: "sparkle", do: "checkbox", video: "video", quiz: "bulb", scenario: "msg", sort: "layers", order: "chart", match: "target", reflect: "chat" };

  let host = null, SR = null, opts = null, LP = null, toastT = 0, pushed = false, onPop = null;
  const $ = (s, r) => (r || SR).querySelector(s), $$ = (s, r) => [...(r || SR).querySelectorAll(s)];

  function toast(msg) { const t = $("#lx-toast"); if (!t) return; t.textContent = msg; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 2600); }
  const page = () => $("#lx-page");
  const kid = () => !LP || !/^ayati/.test(LP.course.id);

  async function open(hostEl, lessonId, o = {}) {
    close(true);
    opts = o;
    // its own element inside hostEl (usually document.body), so it can never replace the app it opens over
    host = document.createElement("div"); host.id = "m-lesson"; (hostEl || document.body).appendChild(host);
    SR = host.attachShadow({ mode: "open" });
    if (!RM() && !document.hidden && host.animate) { const slide = host.animate([{ transform: "translateX(100%)" }, { transform: "none" }], { duration: 420, easing: "cubic-bezier(.32,.72,0,1)" }); setTimeout(() => { try { slide.finish(); } catch {} }, 600); }   // never leave the lesson half on screen if the page's animation clock stalls
    SR.innerHTML = `<div class="phone"><div class="app" data-v="learn"><div class="page scr in lx" id="lx-page" data-sb="light"></div><div class="toast" id="lx-toast" role="status" aria-live="polite"></div></div></div>`;
    page().innerHTML = loading();
    let css;
    try { css = await assets(); } catch { page().innerHTML = errorView("We couldn't open the lesson player", "Check your connection and try again.", lessonId); return; }
    if (!SR) return;
    SR.innerHTML = `<style>${css[0]}</style><style>${css[1]}</style><style>${css[2]}</style>${css[3]}${EXTRA}` + SR.innerHTML;
    SR.addEventListener("click", onClick);
    SR.addEventListener("input", onInput);
    // the phone's back gesture closes the lesson instead of leaving the app
    try { history.pushState({ skLesson: lessonId }, ""); pushed = true; } catch {}
    onPop = () => { pushed = false; leave(); };
    addEventListener("popstate", onPop);
    await load(lessonId);
  }

  async function load(id) {
    page().innerHTML = loading();
    const r = await api("GET", `/lesson?id=${encodeURIComponent(id)}`);
    if (!SR) return;
    if (!r.ok) { page().innerHTML = errorView("We couldn't open that lesson", r.data.message || "Please try again.", id); return; }
    LP = { ...r.data, i: Math.min(r.data.position || 0, r.data.steps.length - 1), work: {}, fb: {}, sel: null };
    r.data.steps.forEach((s, i) => { const a = r.data.answers[i]; if (a && a.ok) LP.fb[i] = { ok: true, restored: true }; });
    if (r.data.completedAt) LP.i = 0;
    draw(true);
  }

  const loading = () => `<div class="pc player lx-load" aria-busy="true"><div class="tb"><button class="bk" data-act="close" aria-label="Close lesson">${ic("back")}</button><b>Lesson</b></div><div class="lx-spin"><i></i><i></i><i></i></div></div>`;
  const errorView = (t, m, id) => `<div class="pc player"><div class="tb"><button class="bk" data-act="close" aria-label="Close lesson">${ic("back")}</button><b>Lesson</b></div>
    <div class="pl-art"><span class="lx-art">${ic("book")}</span></div><div class="pl-t"><h2>${esc(t)}</h2><p>${esc(m)}</p></div><div class="grow"></div>
    <div class="pbar" style="background:none"><button class="btn b-sun blk" data-act="retry" data-id="${esc(id)}">Try again ${ic("arrow")}</button></div></div>`;

  /* ---------- one step ---------- */
  function draw(first) {
    const s = LP.steps[LP.i], n = LP.steps.length, fb = LP.fb[LP.i];
    const w = (LP.work[LP.i] ??= s.t === "sort" ? {} : s.t === "order" ? s.items.map((x) => x.id) : s.t === "match" ? {} : s.t === "reflect" ? { text: (LP.answers[LP.i] || {}).text || "" } : {});
    const scored = SCORED.includes(s.t), okNow = !scored || (fb && fb.ok), last = LP.i === n - 1;
    const ready = s.t === "sort" ? s.items.every((x) => w[x.id] != null) : s.t === "match" ? s.left.every((x) => w[x.id] != null) : true;
    const opt = (o, k) => { const cls = fb && fb.pick === k ? (fb.ok ? "ok" : "no") : fb && fb.ok && fb.solution === k ? "ok" : ""; return `<button class="opt lx-opt ${cls}" data-act="pick" data-k="${k}" ${fb && fb.ok ? "disabled" : ""}><span class="lx-key">${"ABCD"[k]}</span><span>${esc(o)}</span>${cls === "ok" ? ic("check") : ""}</button>`; };
    const head = (h, b, art) => `<div class="pl-art lx-pl"><span class="lx-art" style="--c:${esc(LP.course.colour || "#2F7BF0")}">${ic(art)}</span></div><div class="pl-t"><small>Step ${LP.i + 1} of ${n} · ${esc(LABEL[s.t] || "Learn")}</small>${h ? `<h2>${esc(h)}</h2>` : ""}${b ? `<p>${esc(b)}</p>` : ""}</div>`;
    const q = (t) => `<div class="pl-t lx-q"><small>Step ${LP.i + 1} of ${n} · ${esc(LABEL[s.t])}</small><h2>${esc(t)}</h2></div>`;
    const body = {
      card: () => head(s.h, s.b, s.ic || ART.card),
      do: () => head(s.h, s.b, "checkbox") + `<button class="lx-did ${(LP.answers[LP.i] || {}).seen || w.seen ? "on" : ""}" data-act="did" aria-pressed="${!!((LP.answers[LP.i] || {}).seen || w.seen)}"><span class="chk ${(LP.answers[LP.i] || {}).seen || w.seen ? "on" : ""}">${ic("check")}</span>I did this</button>`,
      video: () => `<div class="pl-t lx-q"><small>Step ${LP.i + 1} of ${n} · Watch</small><h2>${esc(s.h)}</h2></div><div class="lx-video">${w.play ? `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(s.yt)}?autoplay=1&rel=0&modestbranding=1&playsinline=1" title="${esc(s.h)}" allow="accelerometer; autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>` : `<button class="lx-poster" data-act="play" aria-label="Play video: ${esc(s.h)}"><img src="https://i.ytimg.com/vi/${encodeURIComponent(s.yt)}/hqdefault.jpg" alt="" loading="lazy"><span class="bigplay">${ic("play")}</span></button>`}</div><p class="lx-cap">${esc(s.b)}</p><p class="lx-note">${ic("shield")}Plays from YouTube inside the lesson. You can continue without watching.</p>`,
      quiz: () => q(s.q) + `<div class="opts">${s.o.map(opt).join("")}</div>`,
      scenario: () => `<div class="pl-t lx-q"><small>Step ${LP.i + 1} of ${n} · What would you do?</small></div><div class="lx-scn">${ic("msg")}<p>${esc(s.q)}</p></div><div class="opts">${s.o.map(opt).join("")}</div>`,
      sort: () => { const pool = s.items.filter((x) => w[x.id] == null);
        return q(s.q) + `<p class="lx-how">Tap a card, then tap the box it belongs in.</p><div class="lx-pool">${pool.map((x) => `<button class="lx-chip ${LP.sel === x.id ? "sel" : ""}" data-act="chip" data-id="${x.id}">${esc(x.text)}</button>`).join("") || `<span class="lx-allin">${ic("check")}All placed</span>`}</div>
          <div class="lx-buckets">${s.buckets.map((b, k) => `<button class="lx-bucket ${LP.sel != null ? "ready" : ""}" data-act="bucket" data-k="${k}"><b>${esc(b)}</b><span class="lx-in">${s.items.filter((x) => w[x.id] === k).map((x) => `<span class="lx-chip in" data-act="unchip" data-id="${x.id}" role="button" tabindex="0" aria-label="Take ${esc(x.text)} out">${esc(x.text)}${ic("x")}</span>`).join("") || `<i>Tap here to place</i>`}</span></button>`).join("")}</div>`; },
      order: () => q(s.q) + `<p class="lx-how">Use the arrows to put them in order.</p><ol class="lx-order">${w.map((id, k) => `<li><span class="lx-num">${k + 1}</span><span class="lx-ot">${esc(s.items.find((x) => x.id === id).text)}</span><span class="lx-mv"><button data-act="up" data-k="${k}" aria-label="Move up" ${k === 0 ? "disabled" : ""}>${ic("up")}</button><button data-act="down" data-k="${k}" aria-label="Move down" ${k === w.length - 1 ? "disabled" : ""}>${ic("down")}</button></span></li>`).join("")}</ol>`,
      match: () => q(s.q) + `<p class="lx-how">Tap an item on the left, then its match on the right.</p><div class="lx-match"><div>${s.left.map((x, k) => `<button class="lx-m ${LP.sel === x.id ? "sel" : ""} ${w[x.id] != null ? "p" + (k % 4) : ""}" data-act="ml" data-id="${x.id}">${esc(x.text)}</button>`).join("")}</div><div>${s.right.map((x) => { const owner = s.left.findIndex((l) => w[l.id] === x.id); return `<button class="lx-m ${owner >= 0 ? "p" + (owner % 4) : ""}" data-act="mr" data-id="${x.id}">${esc(x.text)}</button>`; }).join("")}</div></div>`,
      reflect: () => q(s.q) + `<label class="lx-ref"><textarea id="lx-ref" rows="5" placeholder="Write a few words. It saves by itself.">${esc(w.text)}</textarea></label><p class="lx-saved" id="lx-saved">${w.text ? "Saved" : "Your answer is saved to your account."}</p>`,
    }[s.t];
    const feedback = fb && !fb.restored ? `<div class="lx-fb ${fb.ok ? "ok" : "no"}" role="status"><span>${ic(fb.ok ? "check" : "bulb")}</span><div><b>${fb.ok ? (kid() ? "Yes! That's right." : "Correct.") : "Not quite."}</b>${fb.why ? `<p>${esc(fb.why)}</p>` : ""}</div></div>`
      : fb && fb.restored ? `<div class="lx-fb ok" role="status"><span>${ic("check")}</span><div><b>Already answered correctly.</b></div></div>` : "";
    let cta;
    if (scored && !okNow) {
      const show = fb && !fb.ok && s.t !== "quiz" && s.t !== "scenario" ? `<button class="btn b-ghost lx-ghost" data-act="show">Show me</button>` : "";
      cta = s.t === "quiz" || s.t === "scenario" ? `<p class="lx-hint">Choose an answer</p>` : `${show}<button class="btn b-sun" style="flex:1" data-act="check" ${ready ? "" : "disabled"}>Check ${ic("check")}</button>`;
    } else cta = `<button class="btn b-sun" style="flex:1" data-act="${last ? "finish" : "next"}">${last ? (kid() ? "Finish lesson" : "Finish session") : "Continue"} ${ic("arrow")}</button>`;
    const segs = n <= 12 ? LP.steps.map((_, k) => `<div class="${k < LP.i ? "on" : k === LP.i ? "now" : ""}"></div>`).join("") : "";
    page().innerHTML = `<div class="pc player lx-player">
      <div class="tb"><button class="bk" data-act="close" aria-label="Close lesson">${ic("back")}</button><b>${esc(LP.title)}</b><span class="pill lx-count">${LP.i + 1}/${n}</span></div>
      ${segs ? `<div class="stabs lx-stabs" style="grid-template-columns:repeat(${n},1fr)" role="progressbar" aria-valuemin="1" aria-valuemax="${n}" aria-valuenow="${LP.i + 1}" aria-label="Step ${LP.i + 1} of ${n}">${segs}</div>` : `<div class="lx-bar" role="progressbar" aria-valuemin="1" aria-valuemax="${n}" aria-valuenow="${LP.i + 1}"><i style="width:${(LP.i + 1) / n * 100}%"></i></div>`}
      <p class="lx-crumb">${esc(LP.course.title)}</p>
      <section class="lx-body" id="lx-body" tabindex="-1">${body()}${feedback}</section>
      <div class="grow"></div>
      <div class="pbar lx-pbar"><button class="btn b-ghost lx-ghost lx-prev" data-act="prev" aria-label="Previous step" ${LP.i === 0 ? "disabled" : ""}>${ic("back")}</button>${cta}</div></div>`;
    const pg = page(); if (!first || pg.scrollTop) pg.scrollTop = 0;
    if (!first && !RM()) { const b = $("#lx-body"); b && b.animate && b.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 320, easing: "cubic-bezier(.32,.72,0,1)" }); }
    $("#lx-body").focus({ preventScroll: true });
    if (s.t === "reflect") bindReflect(w);
  }

  function bindReflect(w) {
    let timer, inFlight, saved = w.text;
    const lesson = LP.id, step = LP.i, status = $("#lx-saved"), input = $("#lx-ref");
    w.save = async () => {
      clearTimeout(timer);
      if (inFlight) await inFlight;
      if (w.text === saved) return true;
      const t = w.text; inFlight = api("POST", "/lesson/save", { lesson, step, text: t, position: step });
      const r = await inFlight; inFlight = null;
      if (r.ok) saved = t;
      if (status.isConnected && w.text === t) status.textContent = r.ok ? "Saved" : "Couldn't save. Try again before leaving this step.";
      return r.ok;
    };
    input.addEventListener("input", () => { w.text = input.value; status.textContent = "Saving…"; clearTimeout(timer); timer = setTimeout(w.save, 500); });
  }
  function onInput() {}

  async function sendAnswer(answer, pick) {
    const i = LP.i, r = await api("POST", "/lesson/answer", { lesson: LP.id, step: i, answer });
    if (!r.ok) return toast(r.data.message || "Please try again.");
    LP.fb[i] = { ...r.data, pick }; LP.answers[i] = { ok: r.data.ok }; draw();
    if (r.data.ok && navigator.vibrate) try { navigator.vibrate(12); } catch {}
  }
  const answerOf = (s, w) => (s.t === "sort" ? [...s.items].sort((a, b) => a.id - b.id).map((x) => w[x.id]) : s.t === "order" ? [...w] : [...s.left].sort((a, b) => a.id - b.id).map((x) => w[x.id]));

  async function finish() {
    const r = await api("POST", "/lesson/complete", { lesson: LP.id });
    if (r.status === 409) { const m = (r.data.missing || [])[0]; if (m != null) { LP.i = m; draw(); } return toast("One activity still needs an answer."); }
    if (!r.ok) return toast(r.data.message || "Please try again.");
    const st = await api("GET", "/state"), next = st.ok ? (st.data.suggestions || []).find((x) => x.kind === "lesson" && x.id !== LP.id) : null;
    const pct = r.data.scored ? Math.round(r.data.correct / r.data.scored * 100) : null, stars = pct == null ? 3 : pct === 100 ? 3 : pct >= 60 ? 2 : 1;
    LP.done = { completed: true, lessonId: LP.id, next: next ? { id: next.id, title: next.title } : null };
    page().innerHTML = `<div class="pc player lx-end">
      <div class="tb"><button class="bk" data-act="close" aria-label="Close">${ic("back")}</button><b>${esc(LP.course.title)}</b></div>
      <div class="lx-stars" role="img" aria-label="${stars} of 3 stars">${[1, 2, 3].map((k) => `<span class="${k <= stars ? "on" : ""}" style="--k:${k}">${ic("star")}</span>`).join("")}</div>
      <div class="pl-t"><small>${r.data.already ? "Reviewed again" : kid() ? "Lesson complete" : "Session complete"}</small><h2>${esc(LP.title)}</h2><p>${r.data.already ? "Your first score stays as it was." : kid() ? "Great work. Your Skill Passport has been updated." : "Your training record has been updated."}</p></div>
      <div class="lx-kpis">${pct == null ? "" : `<div><b>${r.data.correct}/${r.data.scored}</b><span>Right first try</span></div>`}<div><b>${(LP.competencies || []).length}</b><span>Skills practised</span></div><div><b>${stars}</b><span>Stars</span></div></div>
      ${(LP.competencies || []).length ? `<div class="lx-skills">${LP.competencies.map((c) => `<span class="pill">${esc(c)}</span>`).join("")}</div>` : ""}
      ${r.data.certificate ? `<div class="lx-cert"><span>${ic("star")}</span><div><b>Certificate earned: ${esc(r.data.certificate.title)}</b><small>No. ${esc(r.data.certificate.number)}</small></div></div>` : ""}
      <div class="grow"></div>
      <div class="pbar lx-pbar lx-endbar">${next ? `<button class="btn b-sun blk" data-act="nextlesson" data-id="${esc(next.id)}">Next: ${esc(next.title)} ${ic("arrow")}</button>` : ""}<button class="btn b-ghost lx-ghost blk" data-act="close">${next ? "Back to learning" : "Done"}</button></div></div>`;
    page().scrollTop = 0;
    if (!r.data.already) confetti();
  }

  function confetti() {
    if (RM() || !page().animate) return; const app = $(".app"), C = ["#FFC72C", "#2F7BF0", "#F26B1D", "#22B35E", "#C026D3", "#7C4DEB"];
    for (let i = 0; i < 40; i++) { const d = document.createElement("i"); d.style.cssText = `position:absolute;z-index:140;left:50%;top:30%;width:${6 + Math.random() * 6}px;height:${8 + Math.random() * 8}px;border-radius:2px;background:${C[i % 6]};pointer-events:none`; app.appendChild(d);
      const a = Math.random() * Math.PI * 2, r = 80 + Math.random() * 150, x = Math.cos(a) * r, y = Math.sin(a) * r - 70;
      d.animate([{ transform: "translate(0,0) rotate(0deg)", opacity: 1 }, { transform: `translate(${x}px,${y}px) rotate(${Math.random() * 540}deg)`, opacity: 1, offset: .4 }, { transform: `translate(${x * 1.15}px,${y + 280}px) rotate(${Math.random() * 900}deg)`, opacity: 0 }], { duration: 1500 + Math.random() * 700, easing: "cubic-bezier(.2,.7,.3,1)" }).onfinish = () => d.remove(); }
  }

  /* ---------- taps ---------- */
  async function onClick(e) {
    const el = e.target.closest("[data-act]"); if (!el || el.disabled) return;
    const a = el.dataset.act;
    if (a === "close") return leave();
    if (a === "retry") return load(el.dataset.id);
    if (a === "nextlesson") { const id = el.dataset.id; LP = null; return load(id); }
    if (!LP) return;
    const s = LP.steps[LP.i], w = LP.work[LP.i];
    if (a === "play") { w.play = true; api("POST", "/lesson/save", { lesson: LP.id, position: LP.i }); return draw(); }
    if (a === "pick") { if (LP.busy) return; LP.busy = true; try { await sendAnswer(+el.dataset.k, +el.dataset.k); } finally { LP && (LP.busy = false); } return; }
    if (a === "did") { w.seen = !(w.seen || (LP.answers[LP.i] || {}).seen); if (!w.seen && LP.answers[LP.i]) LP.answers[LP.i].seen = false; if (w.seen) api("POST", "/lesson/save", { lesson: LP.id, step: LP.i, seen: true, position: LP.i }); return draw(); }
    if (a === "chip") { LP.sel = LP.sel === +el.dataset.id ? null : +el.dataset.id; return draw(); }
    if (a === "unchip") { e.stopPropagation(); delete w[+el.dataset.id]; LP.sel = null; delete LP.fb[LP.i]; return draw(); }
    if (a === "bucket") { if (e.target.closest("[data-act=unchip]")) return; if (LP.sel == null) return toast("Tap a card first, then tap a box."); w[LP.sel] = +el.dataset.k; LP.sel = null; delete LP.fb[LP.i]; return draw(); }
    if (a === "up" || a === "down") { const k = +el.dataset.k, t = a === "up" ? k - 1 : k + 1; [w[k], w[t]] = [w[t], w[k]]; delete LP.fb[LP.i]; return draw(); }
    if (a === "ml") { LP.sel = +el.dataset.id; return draw(); }
    if (a === "mr") { if (LP.sel == null) return toast("Tap an item on the left first."); Object.keys(w).forEach((k) => { if (w[k] === +el.dataset.id) delete w[k]; }); w[LP.sel] = +el.dataset.id; LP.sel = null; delete LP.fb[LP.i]; return draw(); }
    if (a === "check") { el.disabled = true; return sendAnswer(answerOf(s, w)); }
    if (a === "show") { const sol = LP.fb[LP.i].solution; if (s.t === "order") LP.work[LP.i] = [...sol]; else (s.items || s.left).forEach((x) => (w[x.id] = sol[x.id])); return sendAnswer(answerOf(s, LP.work[LP.i])); }
    if (a === "prev" || a === "next" || a === "finish") {
      const player = LP; el.disabled = true;
      if (w && w.save && !(await w.save())) { el.disabled = false; return; }
      if (LP !== player || !el.isConnected) return;
      if (a === "finish") { await finish(); if (el.isConnected) el.disabled = false; return; }
      LP.i += a === "next" ? 1 : -1; LP.sel = null;
      api("POST", "/lesson/save", { lesson: LP.id, position: LP.i });
      draw();
    }
  }

  async function leave() {
    const w = LP && LP.work[LP.i];
    if (w && w.save) await w.save();
    const result = LP && LP.done ? LP.done : { completed: false, lessonId: LP && LP.id, next: null };
    const cb = opts && opts.onClose;
    close();
    if (cb) cb(result);
  }
  function close(silent) {
    if (onPop) removeEventListener("popstate", onPop);
    onPop = null;
    if (pushed && !silent) { pushed = false; try { history.back(); } catch {} }
    pushed = false;
    if (SR) { SR.removeEventListener("click", onClick); SR.removeEventListener("input", onInput); SR.innerHTML = ""; }
    if (host) host.remove();
    clearTimeout(toastT);
    SR = null; LP = null; host = null;
  }

  window.SkilidoMobileLesson = { open, close: () => close() };
})();
