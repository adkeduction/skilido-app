/* Skilido One · sign-in (the "Skilido One Sign-in" artifact, built for the website).
 * Parents: mobile or email, a code, find the account or connect a child with the school slip, consent, a 6-digit PIN.
 * Students at school: class code, tap your name, 4-digit PIN. Teachers: same door as parents, found by email or mobile.
 * Returning on a remembered device: PIN only. Leaving Student mode: the parent's PIN. */
(() => {
  "use strict";
  const BASE = (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && (() => { try { return sessionStorage.getItem("skilido.learnmock"); } catch { return null; } })() ? location.origin + "/staging/learn" : "https://qpcdaelthbydyldpetrx.supabase.co/functions/v1/learn")   /* localhost only: staging/learn-mock.mjs */, TK = "skilido.lt", WHO = "skilido.who", BACK = "skilido.back";
  const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const wait = (ms) => new Promise((r) => setTimeout(r, RM ? Math.min(ms, 60) : ms));
  const P = { back: "M15 5l-7 7 7 7", phone: "M8 3h8a2 2 0 012 2v14a2 2 0 01-2 2H8a2 2 0 01-2-2V5a2 2 0 012-2zM11 18h2", mail: "M3 6h18v12H3zM3 7l9 6 9-6", user: "M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 4-6 8-6s8 2 8 6", school: "M2 9l10-5 10 5-10 5zM6 11v5c3 2.5 9 2.5 12 0v-5", card: "M3 5h18v14H3zM7 10h4M7 14h6M15 10h2", check: "M5 12.5l4.5 4.5L19 7.5", lock: "M6 11h12v9H6zM9 11V8a3 3 0 016 0v3", del: "M21 5H8l-6 7 6 7h13zM12 9l6 6M18 9l-6 6", info: "M12 22a10 10 0 100-20 10 10 0 000 20zM12 11v6M12 7.5v.5", spark: "M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6", device: "M4 5h16v11H4zM2 20h20M9 16v4M15 16v4", heart: "M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z", cap: "M2 9l10-5 10 5-10 5zM6 11v5c3 2.5 9 2.5 12 0v-5M22 9v6", eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z", x: "M6 6l12 12M18 6L6 18" };
  const ic = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[n] || P.info}"/></svg>`;
  const ls = { get(k, s) { try { return JSON.parse((s ? sessionStorage : localStorage).getItem(k) || "null"); } catch { return null; } }, set(k, v, s) { try { const st = s ? sessionStorage : localStorage; v == null ? st.removeItem(k) : st.setItem(k, JSON.stringify(v)); } catch {} } };
  const saveToken = (t, keep) => { try { localStorage.setItem(TK, ""); sessionStorage.setItem(TK, ""); (keep ? localStorage : sessionStorage).setItem(TK, t); } catch {} };
  async function api(path, body, token) {
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 15000);
    try { const r = await fetch(BASE + path, { method: body ? "POST" : "GET", signal: ctl.signal, headers: { ...(body ? { "content-type": "application/json" } : {}), ...(token ? { "x-sk-learn": token } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { ok: r.ok, s: r.status, b: await r.json().catch(() => ({})) }; }
    catch { return { ok: false, s: 0, b: { message: navigator.onLine === false ? "You're offline. Check your connection and try again." : "We couldn't reach Skilido. Please try again." } }; }
    finally { clearTimeout(tm); }
  }
  const DEMO_PIN = { "9848012345": "246810", "new.teacher@demo.skilido.com": "135790", "active.teacher@demo.skilido.com": "135790", "advanced.teacher@demo.skilido.com": "135790", "admin@demo.skilido.com": "975310" };
  const CONSENT = ["I am the parent or guardian of this child.", "My child may use Skilido for learning, stories and team activities.", "I understand teachers supervise what students share.", "Skilido may save my child's lessons, answers and progress.", "I can see my child's activity and withdraw this consent at any time."];
  const GRADES = [[-1, "LKG"], [0, "UKG"], [1, "Grade 1"], [2, "Grade 2"], [3, "Grade 3"], [4, "Grade 4"], [5, "Grade 5"], [6, "Grade 6"], [7, "Grade 7"], [8, "Grade 8"]];
  const GOALS = ["Classroom management", "Instructional clarity", "Parent communication", "Subject mastery"];
  const COLORS = ["#2563EB", "#DB2777", "#16A34A", "#F59E0B", "#7C3AED", "#0891B2"];
  const hue = (s) => COLORS[[...String(s)].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
  const norm = (v) => { const t = String(v || "").trim().toLowerCase(), d = t.replace(/[\s-]/g, "").replace(/^\+?91(?=[6-9]\d{9}$)/, ""); return /^[6-9]\d{9}$/.test(d) ? d : /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(t) ? t : null; };

  let host = null, H = null, S = null, cur = null, hist = [];
  const reset = () => { S = { contact: "", name: "", ticket: "", found: [], mode: "", child: null, link: null, direct: null, teacher: null, pin1: "", pin: "", keep: false, cls: null, stu: null, token: "", buf: "", plen: 6, pad: "", done: null, unlockWho: null, why: "" }; };
  const R = (i) => ` dr-rise" style="--i:${i}`;

  /* ---------- PIN pad ---------- */
  /* Open entry (for now): no PINs. The pad is skipped and a placeholder is sent; the server accepts it while OPEN_ENTRY is on. */
  const OPEN = true;
  const rndPin = (n) => { for (;;) { const v = [...crypto.getRandomValues(new Uint8Array(n))].map((x) => x % 10).join(""); if (!/^(\d)\1+$/.test(v) && !"01234567890".includes(v) && !"9876543210".includes(v)) return v; } };
  const autoPin = () => { if (S.pad === "set1") { S.pin = rndPin(6); return go("bio", { replace: true }); } S.buf = "0".repeat(S.plen); padDone(); };
  const pad = (len, mode, hint) => { if (OPEN) { S.buf = ""; S.pad = mode; S.plen = len; setTimeout(autoPin, 60); return `<div class="dr-dots" id="dr-dots" hidden>${"<i></i>".repeat(len)}</div><div class="dr-hint" id="dr-hint">Opening your portal…</div>`; } S.buf = ""; S.pad = mode; S.plen = len; return `<div class="dr-dots${len === 6 ? " pinbox" : ""}" id="dr-dots" style="--mid:${(len - 1) / 2}" aria-live="polite" aria-label="${len}-digit PIN">${"<i></i>".repeat(len)}</div><div class="dr-hint" id="dr-hint">${esc(hint || "")}</div><div class="dr-pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, "", 0, "del"].map((k) => k === "" ? "<span></span>" : k === "del" ? `<button type="button" class="dr-key x" data-a="key" data-v="del" aria-label="Delete">${ic("del")}</button>` : `<button type="button" class="dr-key" data-a="key" data-v="${k}">${k}</button>`).join("")}</div>`; };
  const dots = () => paint($$("#dr-dots i", host), S.buf);
  const paint = (ds, b) => ds.forEach((d, i) => { const was = d.classList.contains("f"), f = i < b.length; d.classList.toggle("f", f); if (f && !was && i === b.length - 1 && d.parentNode.classList.contains("pinbox")) { d.dataset.d = b[i]; d.classList.add("rev"); clearTimeout(d._t); d._t = setTimeout(() => d.classList.remove("rev"), 450); } if (!f) d.classList.remove("rev"); });
  const buzz = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };
  const wrong = (msg) => { const d = $("#dr-dots", host); d.classList.remove("shake", "bad"); void d.offsetWidth; d.classList.add("shake", "bad"); buzz([40, 50, 40]); setTimeout(() => d.classList.remove("bad"), 780); const h = $("#dr-hint", host); h.textContent = msg; h.classList.add("bad"); setTimeout(() => { S.buf = ""; dots(); }, 760); };
  const okDots = () => { $("#dr-dots", host).classList.add("ok"); buzz(18); };

  /* ---------- screens ---------- */
  /* welcome art: four app icons around a student, as in the Skilido One sign-in design */
  const WAPPS = [["learn", 9, 8, 82], ["grow", 71, 1, 78], ["kid", 33, 23, 120], ["fly", 12, 60, 76], ["club", 70, 56, 74]];
  /* laptop welcome (sales design): labelled tiles around the student, as in the approved mock-up */
  const WAPPS_LT = [["learn", 6, 7, 24, "Learn"], ["grow", 71, 0, 24, "Skill Passport"], ["kid", 35, 25, 30, ""], ["fly", 9, 55, 23, "Fly"], ["club", 67, 51, 23, "Club"]];
  const GLYPH = {
    learn: '<svg viewBox="0 0 64 64"><path d="M8 18c8-3 16-3 24 3v30c-8-6-16-6-24-3z" fill="#fff"/><path d="M56 18c-8-3-16-3-24 3v30c8-6 16-6 24-3z" fill="#EAF3FF"/><path d="M13 26h13M13 32h13M13 38h11M38 26h10M38 32h12M38 38h10" stroke="#7BB4FF" stroke-width="2.6" stroke-linecap="round"/><path d="M43 14h8v14l-4-3-4 3z" fill="#FFC72C"/></svg>',
    grow: '<svg viewBox="0 0 64 64"><rect x="12" y="36" width="10" height="14" rx="3" fill="#fff"/><rect x="27" y="28" width="10" height="22" rx="3" fill="#fff" opacity=".92"/><rect x="42" y="20" width="10" height="30" rx="3" fill="#fff"/><path d="M10 30C22 26 34 20 46 10" stroke="#FFD43B" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M38 9l9-1-2 9" stroke="#FFD43B" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    fly: '<svg viewBox="0 0 64 64"><path d="M44 12c-12 2-20 11-24 22l10 10c11-4 20-12 22-24 1-5-3-9-8-8z" fill="#fff"/><circle cx="39" cy="25" r="5" fill="#F0503B"/><path d="M20 34l-8 2 6-10 8-1zM30 44l-2 8 10-6 1-8z" fill="#FFE1D6"/><path d="M19 41c-5 1-8 5-8 12 7 0 11-3 12-8z" fill="#FFC72C"/><path d="M4 58c6-6 14-6 20-2 6-5 16-5 22 0 5-3 11-2 14 2z" fill="#fff" opacity=".35"/></svg>',
    club: '<svg viewBox="0 0 64 64"><circle cx="32" cy="27" r="7" fill="#fff"/><path d="M19 48c0-8 6-13 13-13s13 5 13 13z" fill="#fff"/><circle cx="17" cy="31" r="5" fill="#fff" opacity=".85"/><path d="M7 48c0-6 4-10 10-10 3 0 5 1 7 3-2 2-3 4-3 7z" fill="#fff" opacity=".85"/><circle cx="47" cy="31" r="5" fill="#fff" opacity=".85"/><path d="M57 48c0-6-4-10-10-10-3 0-5 1-7 3 2 2 3 4 3 7z" fill="#fff" opacity=".85"/><path d="M32 8v6M22 11l3 5M42 11l-3 5" stroke="#FFD43B" stroke-width="3.4" stroke-linecap="round"/></svg>',
  };
  /* screen headers: a small icon and an eyebrow above each step's title */
  let lastStep = 0;
  const HEAD = { contact: ["Create your account", "user", "learn"], code: ["Verify it's you", "lock", "fly"], looking: ["Account check", "user", "pass"], found: ["Account found", "check", "pass"], existpin: ["Sign in", "lock", "leo"],
    child: ["Your child", "school", "pass"], childfound: ["Your child", "heart", "pass"], direct: ["Your child", "heart", "pass"], other: ["Your child", "heart", "pass"], consent: ["Consent", "check", "club"], setpin: ["Security", "lock", "leo"], bio: ["This device", "device", ""], treg: ["Teacher account", "cap", "learn"] };
  const SCR = {
    welcome: () => !matchMedia("(max-width: 767px)").matches ? ({ html: `<div class="dr-bd dr-lt">
      <div class="dr-ltart" aria-hidden="true"><div class="lt-box"><span class="wl-rays"><i></i><i></i><i></i></span><span class="wl-spk s1"></span><span class="wl-spk s2"></span><span class="lt-t lt-learn" style="--i:1"><img class="pic" src="assets/art/lt-girl.webp" alt=""><b><i class="lt-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 5.5C5 4 8.5 4 12 6.5v13C8.5 17 5 17 2 18.5z"/><path d="M22 5.5C19 4 15.5 4 12 6.5v13c3.5-2.5 7-2.5 10-1z"/></svg></i>Learning</b></span><span class="lt-t lt-pass" style="--i:2"><img class="pic" src="assets/art/lt-boy.webp" alt=""><b><i class="lt-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="2.5" width="16" height="19" rx="2.5" fill="#2F55D4" stroke="none"/><circle cx="12" cy="11" r="4.2" stroke="#fff"/><path d="M7.8 11h8.4M12 6.8c-2 2.4-2 6 0 8.4M12 6.8c2 2.4 2 6 0 8.4" stroke="#fff" stroke-width="1.2"/><path d="M9 18h6" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/></svg></i>Skill Passport</b></span><span class="lt-t lt-fly" style="--i:3"><img src="assets/art/lt-fly.svg" alt=""></span><span class="lt-t lt-club" style="--i:4"><img class="crown" src="assets/art/lt-crown.webp" alt=""><b>Club</b></span><span class="lt-t lt-leo" style="--i:0"><img src="assets/art/lt-leapy.webp" alt=""></span></div></div>
      <h2 class="dr-h${R(1)}">One sign-in for your whole family</h2><p class="dr-p keep${R(2)}">Learning, Skill Passport, FLY and the Club — all in one place.</p></div>
      <div class="dr-ft dr-ltft"><button class="dr-btn sun${R(3)}" data-a="lookAround" id="dr-stu">Log in as student <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button><button class="dr-btn line${R(4)}" data-a="start">Create an account</button></div>` }) : ({ dark: true, html: `<div class="dr-bd"><img class="dr-logo${R(0)}" src="assets/brand/skilido-light.webp" alt="Skilido" width="128" height="38">
      <div class="dr-orbit dr-apps" aria-hidden="true">${WAPPS.map(([k, x, y, z], i) => `<span class="dr-app dr-app-${k}" style="--i:${i};left:${x}%;top:${y}%;--s:${z}px">${k === "kid" ? `<img src="assets/art/aarav.webp" alt="">` : GLYPH[k]}</span>`).join("")}</div>
      <h2 class="dr-h${R(1)}">One sign-in for your whole family</h2><p class="dr-p${R(2)}">Learning, the Skill Passport, FLY and the Club, in one place.</p></div>
      <div class="dr-ft"><button class="dr-btn sun${R(3)}" data-a="lookAround" id="dr-stu">Log in as student</button><button class="dr-btn line${R(4)}" data-a="start">Create an account</button></div>` }),
    contact: () => ({ step: 1, html: `<div class="dr-bd"><h2 class="dr-h${R(0)}">${S.intent === "in" ? "Welcome back" : "Tell us who you are"}</h2><p class="dr-p${R(1)}">We'll send a code to your mobile or email to check it's you.</p>
      <label class="dr-fld${R(2)}"${S.intent === "in" ? " hidden" : ""}><span>Your name</span><div class="dr-inp">${ic("user")}<input id="dr-name" autocomplete="name" maxlength="60" placeholder="Your full name" value="${esc(S.name)}"></div></label>
      <label class="dr-fld${R(3)}"><span>Mobile number or email</span><div class="dr-inp" id="dr-cbox"><span id="dr-cic">${ic("phone")}</span><input id="dr-contact" inputmode="email" autocomplete="username" autocapitalize="none" placeholder="Mobile number or email address" value="${esc(S.contact)}"></div></label>
      <div class="dr-msg" id="dr-cmsg" role="alert"></div><button class="dr-chip${R(4)}" data-a="fillContact">${ic("spark")}Fill in a sample</button></div>
      <div class="dr-ft"><button class="dr-btn" id="dr-cgo" data-a="sendCode" disabled>${S.intent === "in" ? "Continue" : "Send code"}</button></div>`,
      init(el) { const c = $("#dr-contact", el), n = $("#dr-name", el), chk = () => { $("#dr-cic", el).innerHTML = ic(/[a-z@]/i.test(c.value) ? "mail" : "phone"); $("#dr-cgo", el).disabled = !(norm(c.value) && (S.intent === "in" || n.value.trim().length > 1)); $("#dr-cbox", el).classList.remove("err"); $("#dr-cmsg", el).classList.remove("on"); }; c.addEventListener("input", chk); n.addEventListener("input", chk); chk(); if (S.notice) { const m = $("#dr-cmsg", el); m.textContent = S.notice; m.classList.add("on"); S.notice = ""; } setTimeout(() => (S.intent === "in" || n.value ? c : n).focus(), 60); } }),
    code: () => ({ step: 2, html: `<div class="dr-bd"><h2 class="dr-h${R(0)}">Enter the 6-digit code</h2><p class="dr-p keep${R(1)}">Sent to ${esc(S.sentTo || S.contact)}.</p>
      <div class="dr-otp${R(2)}" id="dr-otp">${"<i></i>".repeat(6)}</div><p class="dr-otpn${R(3)}" id="dr-otpn">Reading the code…</p></div>
      <div class="dr-ft"><button class="dr-btn ghost" data-a="back">Change number</button></div>`,
      async init(el) { const r = await api("/otp/start", { contact: S.contact }); if (!el.isConnected) return; if (!r.ok) { $("#dr-otpn", el).textContent = r.b.message || "Please try again."; return; } S.sentTo = r.b.sentTo; $(".dr-p", el).nextElementSibling; $$(".dr-p", el)[0].textContent = `Sent to ${r.b.sentTo || S.contact}.`;
        await wait(700); const b = $$("#dr-otp i", el); for (let i = 0; i < 6; i++) { if (!el.isConnected) return; b[i].textContent = r.b.demoCode[i]; b[i].classList.add("f"); await wait(110); }
        $("#dr-otpn", el).textContent = "Checking…"; const v = await api("/otp/verify", { contact: S.contact, code: r.b.demoCode }); if (!el.isConnected) return;
        if (!v.ok) { $("#dr-otpn", el).textContent = v.b.message || "That code didn't work. Go back and try again."; return; }
        S.ticket = v.b.ticket; S.found = v.b.found; $("#dr-otpn", el).textContent = "Code correct."; await wait(900); go("looking", { replace: true }); } }),
    looking: () => ({ step: 2, html: `<div class="dr-bd"><h2 class="dr-h${R(0)}">Looking for you, ${esc(S.name.split(" ")[0] || "there")}</h2><p class="dr-p${R(1)}">Checking for an account that already uses this ${/@/.test(S.contact) ? "email" : "number"}.</p>
      <div class="dr-look">${[["Skilido accounts", "Parents, teachers and staff"], ["Partner schools", "Children on school records"]].map(([t, s], i) => `<div class="dr-lk${R(2 + i)}" id="dr-lk${i}"><span class="dr-st"><svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><g class="mg"><circle cx="10.5" cy="10.5" r="5.5"/><path d="M14.6 14.6l4.4 4.4"/></g><path class="ck" d="M6 12.5l4 4L18 8" pathLength="1"/><path class="xm" d="M8 8l8 8M16 8l-8 8" pathLength="1"/><path class="ds" d="M7 12h10" pathLength="1"/></svg></span><div class="t"><b>${t}</b><small id="dr-lks${i}">${s}</small></div></div>`).join("")}</div></div>`,
      async init(el) { const f = S.found; await wait(1200); if (!el.isConnected) return; $("#dr-lk0", el).classList.add(f.length ? "done" : "none"); $("#dr-lks0", el).textContent = f.length ? f.map((x) => x.label).join(" · ") : "No account yet with this " + (/@/.test(S.contact) ? "email" : "number");
        await wait(f.length ? 1100 : 1500); if (!el.isConnected) return; $("#dr-lk1", el).classList.add(f.length ? "skip" : "done"); $("#dr-lks1", el).textContent = f.length ? "Not needed" : "Ready to connect your child"; await wait(1300); if (!el.isConnected) return;
        if (!f.length && S.intent === "in") { S.intent = "new"; HEAD.contact[0] = "Create your account"; S.notice = "We couldn't find an account with this " + (/@/.test(S.contact) ? "email" : "number") + ". Add your name to create one."; return go("contact", { replace: true }); }
        go(f.length ? "found" : "child", { replace: true }); } }),
    found: () => ({ step: 3, html: `<div class="dr-bd"><h2 class="dr-h${R(0)}">We found you</h2><p class="dr-p${R(1)}">This ${/@/.test(S.contact) ? "email" : "number"} has a Skilido account. Confirm it's yours and it opens from one sign-in.</p>
      <div class="dr-look">${S.found.map((x, i) => `<div class="dr-lk done${R(2 + i)}"><span class="dr-sys ${x.role}">${{ parent: "Parent", teacher: "Teacher", admin: "Admin" }[x.role] || "Account"}</span><div class="t"><b>${esc(x.label)}</b><small>${esc(x.name)}</small></div></div>`).join("")}</div></div>
      <div class="dr-ft"><button class="dr-btn" data-a="existPin">Yes, this is mine</button><button class="dr-btn ghost" data-a="notMine">This isn't mine</button></div>` }),
    existpin: () => ({ step: 4, html: `<div class="dr-bd ctr"><h2 class="dr-h${R(0)}">Enter your PIN</h2><p class="dr-p${R(1)}">The 6-digit PIN you already use. It proves the account is yours, not just the ${/@/.test(S.contact) ? "email" : "number"}.</p>${pad(6, "exist", DEMO_PIN[S.contact] ? `Sample PIN: ${DEMO_PIN[S.contact]}` : "")}</div><div class="dr-ft"><button class="dr-btn ghost" data-a="forgot">Forgot PIN?</button>${S.intent === "in" ? `<button class="dr-link" data-a="start">New here? Create an account</button>` : ""}</div>` }),
    child: () => ({ step: 3, html: `<div class="dr-bd"><h2 class="dr-h${R(0)}">Connect your child</h2><p class="dr-p${R(1)}">Both are on the slip from your child's school.</p>
      <label class="dr-fld${R(2)}"><span>Class code</span><div class="dr-inp" id="dr-ccbox">${ic("school")}<input class="code" id="dr-ccode" maxlength="8" autocomplete="off" autocapitalize="characters" placeholder="SKLDEM"></div></label>
      <label class="dr-fld${R(3)}"><span>Student ID</span><div class="dr-inp" id="dr-sidbox">${ic("card")}<input id="dr-sid" maxlength="12" autocomplete="off" autocapitalize="characters" placeholder="SK1003"></div></label>
      <div class="dr-msg" id="dr-kmsg" role="alert"></div><div id="dr-kfound" aria-live="polite"></div><div class="dr-chips${R(4)}" id="dr-kchips"><button class="dr-chip" data-a="fillChild">${ic("spark")}Use the sample slip</button><button class="dr-chip" data-a="slipHelp">${ic("info")}Where do I find these?</button></div></div>
      <div class="dr-ft"><button class="dr-btn" id="dr-kgo" data-a="findChild" disabled>Find my child</button><button class="dr-btn ghost" data-a="other">My child isn't at a partner school</button></div>`,
      init(el) { const a = $("#dr-ccode", el), b = $("#dr-sid", el), chk = () => { $("#dr-kgo", el).disabled = !(/^[A-Za-z0-9]{4,8}$/.test(a.value.trim()) && b.value.trim().length > 2); $("#dr-kmsg", el).classList.remove("on"); $("#dr-ccbox", el).classList.remove("err"); $("#dr-sidbox", el).classList.remove("err"); if ($("#dr-kfound", el).firstChild) { $("#dr-kfound", el).replaceChildren(); $("#dr-kchips", el).hidden = false; const g = $("#dr-kgo", el); g.dataset.a = "findChild"; g.textContent = "Find my child"; S.child = null; } }; a.addEventListener("input", chk); b.addEventListener("input", chk); } }),
    childfound: () => ({ step: 3, html: `<div class="dr-bd"><h2 class="dr-h${R(0)}">Is this your child?</h2>
      <div class="dr-kid"><span class="dr-av" style="--c:${hue(S.child.name)}">${esc(S.child.first[0])}</span><div><b>${esc(S.child.name)}</b><small>${esc(S.child.cls)}${S.child.school ? ` · ${esc(S.child.school)}` : ""}</small><span class="dr-badge">${ic("check")}Matched by the school's record</span></div></div>
      <p class="dr-p small${R(3)}">We show the name only after the class code and Student ID match.</p></div>
      <div class="dr-ft"><button class="dr-btn" data-a="yesChild">Yes, that's ${esc(S.child.first)}</button><button class="dr-btn ghost" data-a="back">No, go back</button></div>` }),
    consent: () => { const who = S.child ? S.child.first : S.direct ? S.direct.name : "your child"; return { step: 4, html: `<div class="dr-bd"><h2 class="dr-h${R(0)}">Your consent for ${esc(who)}</h2><p class="dr-p${R(1)}">Five short points. Tap each one, or agree to all.</p><span class="dr-count${R(1)}" id="dr-ccount"><b>0</b> of 5 agreed</span>
      <div class="dr-cs">${CONSENT.map((c, i) => `<button type="button" class="dr-ci${R(2 + i)}" role="checkbox" aria-checked="false" data-a="tick"><span class="bx"><svg viewBox="0 0 24 24" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span><span>${c}</span></button>`).join("")}</div></div>
      <div class="dr-ft"><button class="dr-btn line" data-a="tickAll" id="dr-tall">Agree to all five</button><button class="dr-btn" id="dr-cok" data-a="consentOk" disabled>I agree, continue</button></div>` }; },
    setpin: () => ({ step: 5, html: `<div class="dr-bd ctr"><h2 class="dr-h${R(0)}" id="dr-ph">Make a 6-digit PIN</h2><p class="dr-p${R(1)}" id="dr-pp">You'll use it to sign in, and to leave Student mode on this device.</p>${pad(6, "set1", "")}</div>` }),
    bio: () => ({ step: 6, html: `<div class="dr-bd ctr"><h2 class="dr-h${R(0)}">Open faster next time</h2><p class="dr-p${R(1)}">Stay signed in on this device. Only do this on a device that's yours.</p>
      <div class="dr-bio ${matchMedia("(max-width: 767px), (pointer: coarse)").matches ? "ph" : "lt"}" id="dr-bio"><div class="dr-dev"><span class="glow"></span>${matchMedia("(max-width: 767px), (pointer: coarse)").matches ? `<svg class="dv" viewBox="0 0 160 112" fill="none" stroke-linecap="round" stroke-linejoin="round"><rect class="lid" x="52" y="2" width="56" height="108" rx="13"/><rect class="scr" x="57" y="7" width="46" height="98" rx="9"/><rect class="isl" x="71" y="11" width="18" height="5" rx="2.5"/><g class="ui"><rect x="62" y="24" width="20" height="5" rx="2.5"/><rect x="62" y="35" width="36" height="20" rx="3"/><rect x="62" y="60" width="36" height="10" rx="3"/><rect x="62" y="74" width="36" height="10" rx="3"/></g></svg>` : `<svg class="dv" viewBox="0 0 160 112" fill="none" stroke-linecap="round" stroke-linejoin="round"><rect class="lid" x="26" y="8" width="108" height="72" rx="8"/><rect class="scr" x="33" y="15" width="94" height="58" rx="3"/><g class="ui"><rect x="40" y="22" width="30" height="5" rx="2.5"/><rect x="40" y="33" width="80" height="14" rx="3"/><rect x="40" y="52" width="38" height="14" rx="3"/><rect x="82" y="52" width="38" height="14" rx="3"/></g><path class="deck" d="M10 86h140l-7 10H17z"/></svg>`}<span class="dr-lockb"><svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><path class="lkp" d="M7 11h10v8H7zM9.5 11V8.5a2.5 2.5 0 015 0V11"/><path class="okp" d="M6.5 12.5l3.8 3.8L17.5 9" pathLength="1"/></svg></span><i class="sp s1"></i><i class="sp s2"></i><i class="sp s3"></i><i class="sp s4"></i><i class="sp s5"></i><i class="sp s6"></i></div><div class="dr-prog"><i></i></div><span class="dr-devchip">${matchMedia("(max-width: 767px), (pointer: coarse)").matches ? `<svg viewBox="0 0 24 24"><rect x="7" y="2.5" width="10" height="19" rx="2.5"/></svg>This phone` : `<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19.5h20"/></svg>This laptop`}</span></div><p class="dr-p small" id="dr-bst"></p></div>
      <div class="dr-ft"><button class="dr-btn" data-a="keep" data-v="1">${ic("lock")}Keep me signed in</button><button class="dr-btn ghost" data-a="keep" data-v="0">Only this time</button></div>` }),
    done: () => { const d = S.done; return { html: `<div class="dr-bd ctr"><div class="dr-burst" aria-hidden="true">${RM ? "" : Array.from({ length: 22 }, (_, i) => `<i style="background:${["#FFC72C", "#4B3FD6", "#12805A", "#FF6A1F", "#0062B7", "#F0346B"][i % 6]};--x:${Math.round(Math.cos(i * 1.7) * (90 + (i % 5) * 26))}px;--y:${Math.round(Math.sin(i * 1.7) * (90 + (i % 4) * 30) + 50)}px;--rt:${i * 47}deg;animation-delay:${i * 12}ms"></i>`).join("")}</div>
      <div class="dr-big"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div><h2 class="dr-h${R(2)}">You're all set, ${esc(d.first)}</h2><p class="dr-p${R(3)}">${esc(d.sub)}</p>
      <div class="dr-sum${R(4)}">${d.rows.map((x) => `<div>${ic("check")}<span>${esc(x)}</span></div>`).join("")}</div></div>
      <div class="dr-ft"><button class="dr-btn sun" data-a="enter">Open Skilido</button></div>` }; },
    unlock: () => { const w = S.unlockWho; return { dark: true, html: `<div class="dr-bd ctr dr-unl"><span class="dr-av big${R(0)}" style="--c:#FFC72C;color:#0A1048">${esc((w.name || "?")[0])}</span><h2 class="dr-h${R(1)}">${esc(S.why || "Welcome back")}</h2><p class="dr-p${R(2)}">${esc(w.name)}</p>${pad(6, "unlock", DEMO_PIN[w.contact] ? `Sample PIN: ${DEMO_PIN[w.contact]}` : "Enter your 6-digit PIN")}</div>
      <div class="dr-ft"><button class="dr-btn ghost" data-a="notYou">${S.why ? "Sign in as someone else" : "Not you? Use another account"}</button><button class="dr-link" data-a="forgot">Forgot PIN?</button></div>` }; },
    scode: () => ({ student: true, html: `<div class="dr-bd"><span class="dr-mascot${R(0)}"><img src="assets/generated/student-v1.webp" alt=""></span><h2 class="dr-h${R(1)}">Type your class code</h2><p class="dr-p${R(2)}">Your teacher has it on the board.</p>
      <label class="dr-fld${R(3)}"><span>Class code</span><div class="dr-inp" id="dr-sccbox">${ic("school")}<input class="code" id="dr-scc" maxlength="8" autocomplete="off" autocapitalize="characters" placeholder="SKLDEM"></div></label>
      <div class="dr-msg" id="dr-smsg" role="alert"></div><button class="dr-chip${R(4)}" data-a="fillClass">${ic("spark")}Use the sample code</button></div>
      <div class="dr-ft"><button class="dr-btn" id="dr-sgo" data-a="classGo" disabled>Find my class</button></div>`,
      init(el) { const i = $("#dr-scc", el); i.addEventListener("input", () => { $("#dr-sgo", el).disabled = !/^[A-Za-z0-9]{4,8}$/.test(i.value.trim()); $("#dr-smsg", el).classList.remove("on"); }); setTimeout(() => i.focus(), 60); } }),
    snames: () => ({ student: true, html: `<div class="dr-bd"><h2 class="dr-h${R(0)}">${esc(S.cls.label)}. Tap your name</h2><p class="dr-p${R(1)}">${esc(S.cls.school)}</p>
      <div class="dr-names">${S.cls.students.map((k, i) => `<button type="button" class="${R(2 + i).slice(1)}" data-a="tapName" data-i="${i}"><span class="dr-av" style="--c:${hue(k.first)}">${esc(k.first[0])}</span>${esc(k.first)}</button>`).join("")}</div></div>` }),
    kidpin: () => ({ student: true, html: `<div class="dr-bd ctr"><span class="dr-av big${R(0)}" style="--c:${hue(S.stu.first)}">${esc(S.stu.first[0])}</span><h2 class="dr-h${R(1)}">Hi ${esc(S.stu.first)}! Your secret PIN?</h2>${pad(4, "kid", S.stu.hint ? `Sample PIN: ${S.stu.hint}` : "")}</div>
      <div class="dr-ft"><button class="dr-btn ghost" data-a="back">Not me</button></div>` }),
    other: () => ({ step: 3, html: `<div class="dr-bd"><h2 class="dr-h${R(0)}">Other ways to join</h2><p class="dr-p${R(1)}">Pick what fits you.</p>
      <div class="dr-look">${[["heart", "Register my child directly", "No partner school needed. Start with Learn and the Skill Passport", "directChild"], ["cap", "I'm a teacher", "Ayati Academy training, workshops and certificates", "teacherReg"], ["spark", "Just look around", "Open a sample student with saved progress", "lookAround"]].map(([i, t, s, a], k) => `<button type="button" class="dr-lk dr-row${R(2 + k)}" data-a="${a}"><span class="dr-ric">${ic(i)}</span><div class="t"><b>${t}</b><small>${s}</small></div></button>`).join("")}</div></div>` }),
    direct: () => ({ step: 3, html: `<div class="dr-bd"><h2 class="dr-h${R(0)}">Tell us about your child</h2><p class="dr-p${R(1)}">Just the first name, class and a 4-digit PIN they'll remember.</p>
      <label class="dr-fld${R(2)}"><span>Child's first name</span><div class="dr-inp">${ic("user")}<input id="dr-dn" maxlength="40" autocomplete="off" placeholder="Ira"></div></label>
      <label class="dr-fld${R(3)}"><span>Class</span><div class="dr-inp">${ic("school")}<select id="dr-dg"><option value="">Choose a class</option>${GRADES.map(([v, t]) => `<option value="${v}">${t}</option>`).join("")}</select></div></label>
      <label class="dr-fld${R(4)}"${OPEN ? " hidden" : ""}><span>Your child's 4-digit PIN</span><div class="dr-inp">${ic("lock")}<input id="dr-dp" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="4 numbers" class="code"></div></label><div class="dr-msg" id="dr-dmsg" role="alert"></div></div>
      <div class="dr-ft"><button class="dr-btn" id="dr-dgo" data-a="directGo" disabled>Continue</button></div>`,
      init(el) { const n = $("#dr-dn", el), g = $("#dr-dg", el), p = $("#dr-dp", el), chk = () => { p.value = p.value.replace(/\D/g, ""); $("#dr-dgo", el).disabled = !(n.value.trim().length > 1 && g.value !== "" && /^\d{4}$/.test(p.value)); }; [n, g, p].forEach((x) => x.addEventListener("input", chk)); g.addEventListener("change", chk); } }),
    treg: () => ({ step: 3, html: `<div class="dr-bd"><h2 class="dr-h${R(0)}">Your teacher account</h2><p class="dr-p${R(1)}">For Ayati Academy training, workshops and certificates.</p>
      <label class="dr-fld${R(2)}"><span>School (optional)</span><div class="dr-inp">${ic("school")}<input id="dr-ts" maxlength="80" autocomplete="organization" placeholder="Sunrise School"></div></label>
      <label class="dr-fld${R(3)}"><span>What would you like to work on first?</span><div class="dr-inp">${ic("spark")}<select id="dr-tg"><option value="">Choose one</option>${GOALS.map((x) => `<option>${x}</option>`).join("")}</select></div></label></div>
      <div class="dr-ft"><button class="dr-btn" data-a="teacherGo">Continue</button></div>` }),
  };

  /* ---------- navigation ---------- */
  function go(name, o = {}) {
    if (!o.replace && !o.back && cur) hist.push(cur.name); if (o.clear) hist = [];
    const sc = SCR[name](), el = document.createElement("div"); el.className = `dr-scr${sc.dark ? " dark" : ""}${sc.student ? " stu" : ""}`;
    const n = sc.step, back = hist.length && !["done", "unlock"].includes(name) && name !== "welcome";
    const prev = lastStep; lastStep = n || 0;
    const n3 = (k) => (k <= 2 ? 1 : k <= 4 ? 2 : 3);
    el.innerHTML = `${n || back ? `<div class="dr-nav">${back ? `<button class="dr-bk" data-a="back" aria-label="Back">${ic("back")}</button>` : "<span></span>"}${n ? `<div class="dr-segs" role="progressbar" aria-valuemin="1" aria-valuemax="3" aria-valuenow="${n3(n)}" aria-label="Step ${n3(n)} of 3">${[1, 2, 3].map((k) => `<i class="${k <= n3(n) ? "on" : ""}${k === n3(n) && n3(prev) < n3(n) && !RM ? " grow" : ""}"></i>`).join("")}</div><span class="dr-n">Step ${n3(n)} <em>of 3</em></span>` : ""}</div>` : ""}${sc.html}`;
    const hd = HEAD[name], h0 = $(".dr-bd > .dr-h", el);
    if (hd && h0) h0.insertAdjacentHTML("beforebegin", `<div class="dr-hd"><span class="dr-hic">${ic(hd[1])}</span><span class="dr-eyebrow">${hd[0]}</span></div>`);
    const ft = $(".dr-ft", el); if (n && ft) ft.insertAdjacentHTML("beforeend", `<p class="dr-trust">${ic("lock")}Private and secure. Your details stay with Skilido.</p>`);
    // Skilido band: the step's header sits on the brand's navy, with its ecosystem tile, like the welcome screen
    if (hd && !sc.dark) {
      const band = document.createElement("div"), nav = $(".dr-nav", el), hdr = $(".dr-hd", el), h1 = $(".dr-bd > .dr-h", el), p1 = h1 && h1.nextElementSibling && h1.nextElementSibling.matches(".dr-p") ? h1.nextElementSibling : null;
      band.className = "dr-band" + ($(".dr-bd.ctr", el) ? " ctr" : "") + (hd[2] ? " has-art" : "");
      band.innerHTML = `<i class="sp s1"></i><i class="sp s2"></i><i class="sp s3"></i>${hd[2] ? `<img class="dr-band-art" src="m/art/wl-${hd[2]}.webp?v=1" alt="" aria-hidden="true">` : ""}`;
      const txt = document.createElement("div"); txt.className = "dr-band-t"; [hdr, h1, p1].forEach((x) => x && txt.appendChild(x));
      if (nav) band.prepend(nav); band.appendChild(txt); el.prepend(band); el.classList.add("banded");
    }
    host.classList.toggle("dark", !!sc.dark); host.classList.toggle("stu", !!sc.student);
    const old = cur && cur.el; cur = { name, el };
    host.appendChild(el); if (sc.init) sc.init(el);
    if (old) { if (RM) old.remove(); else { host.classList.add("dr-moving"); el.classList.add(o.back ? "in-b" : "in"); old.classList.add(o.back ? "out-b" : "out"); setTimeout(() => { old.remove(); host.classList.remove("dr-moving"); }, 280); } }
    const h = $(".dr-h", el); if (h) { h.setAttribute("tabindex", "-1"); setTimeout(() => h.focus({ preventScroll: true }), 30); }
    host.closest(".login-main")?.scrollTo({ top: 0, behavior: RM ? "auto" : "smooth" });
  }
  const back = () => { const n = hist.pop(); if (n) go(n, { back: true, replace: true }); };
  function sheet(html) { let d = $("#dr-sheet", host); if (!d) { d = document.createElement("div"); d.id = "dr-sheet"; d.className = "dr-sheet"; host.appendChild(d); } d.innerHTML = `<div class="dr-sheet-in" role="dialog" aria-modal="true">${html}<button class="dr-btn" data-a="closeSheet">OK</button></div>`; d.hidden = false; requestAnimationFrame(() => d.classList.add("on")); $("button", d).focus(); }
  const closeSheet = () => { const d = $("#dr-sheet", host); if (d) { d.classList.remove("on"); setTimeout(() => (d.hidden = true), 220); } };
  const toast = (m) => (H && H.toast ? H.toast(m) : alert(m));
  const btnBusy = (b, on, label) => { if (!b) return; b.disabled = on; if (label) b.dataset.l ??= b.innerHTML; b.innerHTML = on && label ? label : b.dataset.l || b.innerHTML; };

  /* ---------- finishing ---------- */
  async function finishAuth(keep) {   // existing account: PIN already checked at existpin; sign in again with the keep choice
    const r = await api("/auth/pin", { contact: S.contact, pin: S.pin, keep }); if (!r.ok) { toast(r.b.message || "Please try again."); return go("existpin", { replace: true }); }
    if (S.token) api("/logout", {}, S.token); return complete(r.b, keep, [...(S.intent === "in" ? [] : [`${/@/.test(S.contact) ? "Email" : "Mobile number"} verified`]), `${r.b.me.role === "parent" ? "Family account" : r.b.me.role === "teacher" ? "Teacher account" : "Account"} confirmed with your PIN`]);
  }
  async function finishRegister(keep) {
    const consent = { version: "skilido-family-2026-11", items: [true, true, true, true, true] };
    const r = S.mode === "teacher" ? await api("/teacher/register", { contact: S.contact, ticket: S.ticket, name: S.name, pin: S.pin, school: S.teacher.school, goal: S.teacher.goal, keep })
      : await api("/family/register", { contact: S.contact, ticket: S.ticket, name: S.name, pin: S.pin, consent, keep, ...(S.child ? { link: S.link } : { child: S.direct }) });
    if (!r.ok) { toast(r.b.message || "We couldn't finish. Please try again."); if (r.s === 401) { reset(); return go("contact", { clear: true }); } return go(S.mode === "teacher" ? "treg" : S.child ? "child" : "direct", { replace: true }); }
    const kid = S.child ? S.child.first : S.direct ? S.direct.name : null;
    return complete(r.b, keep, [`${/@/.test(S.contact) ? "Email" : "Mobile number"} verified`, ...(kid ? [`${kid} connected, consent recorded`] : ["Teacher account created"]), `PIN set${keep ? " · stays signed in here" : ""}`, ...(kid ? [`${kid} opens Student mode with their own PIN`] : [])]);
  }
  async function complete(b, keep, rows) {
    if (S.hold) await S.hold;   // the "keep me signed in" animation finishes first
    saveToken(b.token, keep); ls.set(BACK, null, true);
    if (keep && b.me.role !== "student") ls.set(WHO, { contact: S.contact, name: b.me.name, role: b.me.role }); else ls.set(WHO, null);
    S.done = { first: b.me.name.replace(/^(Ms\.|Mr\.|Dr\.)\s*/, "").split(" ")[0], sub: b.me.role === "parent" ? "You and your children can both use this device now." : "Everything you have access to opens from here.", rows, start: b.me.role === "parent" ? "#/p/home" : b.created || S.mode ? "#/p/learn" : "#/p/home" };
    go("done", { clear: true, replace: true });
  }

  /* ---------- actions ---------- */
  const A = {
    start: () => { S.mode = ""; S.intent = "new"; S.notice = ""; HEAD.contact[0] = "Create your account"; go("contact"); },
    signin: () => { S.mode = ""; S.intent = "in"; S.notice = ""; HEAD.contact[0] = "Sign in"; go("contact"); },
    student: () => go("scode"),
    back, closeSheet,
    demos: () => sheet(`<h3>Demo accounts</h3><p class="dr-p small">Sample people with saved progress. The PIN is shown on each screen.</p><div class="dr-look">${[["Returning parent", "Neha · PIN only, as on her own phone", "demoBack"], ["Parent on a new device", "98480 12345 · code, then PIN", "demoParent"], ["New parent", "A new number · connect a child with the slip", "demoNew"], ["Student at school", "Class code SKLDEM · tap a name", "student"], ["Teacher", "active.teacher@demo.skilido.com", "demoTeacher"], ["Administrator", "admin@demo.skilido.com", "demoAdmin"]].map(([t, s, a]) => `<button type="button" class="dr-lk dr-row" data-a="${a}"><div class="t"><b>${t}</b><small>${s}</small></div>${ic("back").replace("<svg", '<svg style="transform:rotate(180deg);width:18px"')}</button>`).join("")}</div>`),
    demoBack: () => { closeSheet(); S.unlockWho = { contact: "9848012345", name: "Neha Sharma", role: "parent" }; S.why = ""; go("unlock", { clear: true }); },
    demoParent: () => { closeSheet(); S.contact = "98480 12345"; S.name = "Neha Sharma"; go("contact"); },
    demoNew: () => { closeSheet(); A.fillContact(); go("contact"); },
    demoTeacher: () => { closeSheet(); S.contact = "active.teacher@demo.skilido.com"; S.name = "Priya Menon"; go("contact"); },
    demoAdmin: () => { closeSheet(); S.contact = "admin@demo.skilido.com"; S.name = "Skilido Admin"; go("contact"); },
    fillContact: () => { S.contact = "90000 " + String(Date.now()).slice(-5); S.name = "Sample Parent"; const c = $("#dr-contact", host), n = $("#dr-name", host); if (c) { c.value = S.contact; n.value = S.name; c.dispatchEvent(new Event("input")); } },
    sendCode: () => { const c = $("#dr-contact", host).value.trim(), n = $("#dr-name", host).value.trim(); const v = norm(c); if (!v) { $("#dr-cbox", host).classList.add("err"); const m = $("#dr-cmsg", host); m.textContent = "Enter a 10-digit mobile number or an email address."; m.classList.add("on"); return; } S.contact = v; S.name = n; S.found = []; go(S.intent === "in" ? "existpin" : "code"); },
    existPin: () => go("existpin"),
    notMine: () => sheet(`<h3>Not yours?</h3><p class="dr-p">Then this ${/@/.test(S.contact) ? "email" : "number"} may be on the wrong account. Nothing is linked to you. Contact the Skilido team or your school office and they'll check it.</p>`),
    forgot: () => sheet(`<h3>Forgot your PIN?</h3><p class="dr-p">Resetting a PIN needs a text message or email, which isn't switched on yet. For now the Skilido team or your school office can reset it.</p>`),
    fillChild: () => { const a = $("#dr-ccode", host), b = $("#dr-sid", host); a.value = "SKLDEM"; b.value = "SK1003"; a.dispatchEvent(new Event("input")); },
    slipHelp: () => sheet(`<h3>The school slip</h3><p class="dr-p">Every family gets one from the class teacher, on paper or as a message.</p><div class="dr-slip">Skilido Demo School · Demo Class<br>Class code: <b>SKLDEM</b><br>Student ID: <b>SK1003</b></div><p class="dr-p small">Lost it? The school office can print it again.</p>`),
    findChild: async (b) => { const code = $("#dr-ccode", host).value.trim().toUpperCase(), sid = $("#dr-sid", host).value.trim().toUpperCase(); btnBusy(b, true, "Checking with the school…");
      const r = await api("/child/find", { contact: S.contact, ticket: S.ticket, classCode: code, studentId: sid }); btnBusy(b, false);
      if (!r.ok) { $("#dr-ccbox", host).classList.add("err"); $("#dr-sidbox", host).classList.add("err"); const m = $("#dr-kmsg", host); m.textContent = r.b.message || "That didn't work. Please try again."; m.classList.add("on"); return; }
      S.child = r.b.child; S.link = { classCode: code, studentId: sid }; S.direct = null; S.mode = "family";
      const c = S.child; $("#dr-kfound", host).innerHTML = `<div class="dr-kid"><span class="dr-av" style="--c:${hue(c.name)}">${esc(c.first[0])}</span><div><b>${esc(c.name)}</b><small>${esc(c.cls)}${c.school ? ` · ${esc(c.school)}` : ""}</small><span class="dr-badge">${ic("check")}Matched by the school's record</span></div></div><p class="dr-p small">Not your child? Change the class code or Student ID above and check again.</p>`; $("#dr-kchips", host).hidden = true; b.dataset.a = "yesChild"; b.textContent = `Yes, that's ${c.first}. Continue`; b.disabled = false; $("#dr-kfound", host).scrollIntoView({ block: "nearest", behavior: "smooth" }); },
    yesChild: () => go("consent"),
    other: () => go("other"),
    tick: (b) => { b.setAttribute("aria-checked", b.getAttribute("aria-checked") !== "true"); const nOn = $$('.dr-ci[aria-checked="true"]', host).length, all = nOn === 5; const cc = $("#dr-ccount b", host); if (cc) cc.textContent = nOn; $("#dr-ccount", host)?.classList.toggle("all", all); $("#dr-cok", host).disabled = !all; $("#dr-tall", host).style.display = all ? "none" : ""; },
    tickAll: () => $$(".dr-ci", host).forEach((b, i) => setTimeout(() => { b.setAttribute("aria-checked", "true"); const cc = $("#dr-ccount b", host); if (cc) cc.textContent = i + 1; if (i === 4) { $("#dr-ccount", host)?.classList.add("all"); $("#dr-cok", host).disabled = false; $("#dr-tall", host).style.display = "none"; } }, RM ? 0 : i * 110)),
    consentOk: () => go("setpin"),
    directChild: () => go("direct"),
    directGo: () => { S.direct = { name: $("#dr-dn", host).value.trim(), grade: +$("#dr-dg", host).value, pin: OPEN ? rndPin(4) : $("#dr-dp", host).value }; if (/^(\d)\1+$/.test(S.direct.pin)) { const m = $("#dr-dmsg", host); m.textContent = "Choose a PIN that isn't all the same number."; m.classList.add("on"); return; } S.child = null; S.link = null; S.mode = "family"; go("consent"); },
    teacherReg: () => go("treg"),
    teacherGo: () => { S.teacher = { school: $("#dr-ts", host).value.trim(), goal: $("#dr-tg", host).value }; S.mode = "teacher"; S.child = null; S.direct = null; go("setpin"); },
    lookAround: async (b) => { const btn = b && b.closest ? b.closest(".dr-btn") : null; if (btn) { if (btn.disabled) return; btn.disabled = true; btn.classList.add("busy"); btn.dataset.t = btn.textContent; btn.textContent = "Opening the student portal…"; }
      const undo = () => { if (btn) { btn.disabled = false; btn.classList.remove("busy"); btn.textContent = btn.dataset.t; } };
      const r = await api("/class/names", { code: "SKLDEM" }); const a = r.ok && r.b.students.find((k) => k.first === "Dharshit"); if (!a) { undo(); return toast("The sample student isn't available right now."); } const s = await api("/student/pin", { classCode: "SKLDEM", ref: a.ref, pin: a.hint }); if (!s.ok) { undo(); return toast(s.b.message || "Please try again."); } saveToken(s.b.token, false); H.enter("#/p/home"); },
    keep: async (b) => { const keep = b.dataset.v === "1", bio = $("#dr-bio", host); $$(".dr-ft .dr-btn", host).forEach((x) => (x.disabled = true)); bio.classList.add("run"); $("#dr-bst", host).textContent = keep ? (bio.classList.contains("ph") ? "Remembering this phone…" : "Remembering this laptop…") : "Finishing…";
      S.hold = (async () => { await wait(RM ? 300 : 1600); bio.classList.remove("run"); bio.classList.add("yes"); const st = $("#dr-bst", host); if (st) st.textContent = keep ? "Done. This device is remembered." : "Done."; await wait(RM ? 200 : 1300); })();
      await (S.mode ? finishRegister(keep) : finishAuth(keep)); S.hold = null; },
    enter: () => { const s = S.done && S.done.start; H.enter(s || "#/p/home"); },
    notYou: () => { ls.set(WHO, null); ls.set(BACK, null, true); reset(); go("welcome", { clear: true, back: true }); },
    fillClass: () => { const i = $("#dr-scc", host); i.value = "SKLDEM"; i.dispatchEvent(new Event("input")); },
    classGo: async (b) => { const code = $("#dr-scc", host).value.trim().toUpperCase(); btnBusy(b, true, "Finding your class…"); const r = await api("/class/names", { code }); btnBusy(b, false); if (!r.ok) { const m = $("#dr-smsg", host); m.textContent = r.b.message || "Please try again."; m.classList.add("on"); $("#dr-sccbox", host).classList.add("err"); return; } S.cls = { code, ...r.b }; go("snames"); },
    tapName: (b) => { S.stu = S.cls.students[+b.dataset.i]; go("kidpin"); },
    key: (b) => { const v = b.dataset.v; if (S.busy) return; if (v === "del") { S.buf = S.buf.slice(0, -1); dots(); return; } if (S.buf.length >= S.plen) return; S.buf += v; dots(); const h = $("#dr-hint", host); if (h) h.classList.remove("bad"); if (S.buf.length === S.plen) setTimeout(padDone, RM ? 0 : 140); },
  };
  async function padDone() {
    const v = S.buf, m = S.pad;
    if (m === "set1") { if (/^(\d)\1+$/.test(v) || "01234567890".includes(v) || "9876543210".includes(v)) return wrong("Too easy to guess. Try another."); S.pin1 = v; S.pad = "set2"; S.buf = ""; dots(); $("#dr-ph", host).textContent = "Type it once more"; $("#dr-pp", host).textContent = "Just to be sure."; return; }
    if (m === "set2") { if (v !== S.pin1) { S.pad = "set1"; $("#dr-ph", host).textContent = "Make a 6-digit PIN"; $("#dr-pp", host).textContent = "Those two didn't match. Start again."; return wrong(""); } S.pin = v; okDots(); await wait(RM ? 200 : 1400); return go("bio"); }
    S.busy = true;
    if (m === "exist") { const r = await api("/auth/pin", { contact: S.contact, pin: v, keep: false }); S.busy = false; if (!r.ok) return wrong(S.intent === "in" && r.s === 401 ? "That number and PIN don't match. Try again." : r.b.message || "That's not it. Try again."); S.pin = v; S.token = r.b.token; S.mode = ""; okDots(); await wait(RM ? 200 : 1400); return go("bio"); }
    if (m === "unlock") { const w = S.unlockWho, r = await api("/auth/pin", { contact: w.contact, pin: v, keep: !!ls.get(WHO) }); S.busy = false; if (!r.ok) return wrong(r.b.message || "That's not it. Try again."); okDots(); saveToken(r.b.token, !!ls.get(WHO)); ls.set(BACK, null, true); await wait(RM ? 200 : 1400); return H.enter("#/p/home"); }
    if (m === "kid") { const r = await api("/student/pin", { classCode: S.cls.code, ref: S.stu.ref, pin: v }); S.busy = false; if (!r.ok) return wrong(r.b.message || "Not quite. Try again."); okDots(); saveToken(r.b.token, false); await wait(900); return H.enter("#/p/home"); }
    S.busy = false;
  }

  /* ---------- PIN sheet used inside the portal (Student mode) ---------- */
  function pinSheet({ title, sub, len = 4, hint = "", submit }) {
    if (OPEN) return submit("0".repeat(len)).then((r) => (r && r.ok ? r : (toast(r?.message || "Please try again."), null)));
    return new Promise((resolve) => {
      const d = document.createElement("div"); d.className = "dr-pinsheet"; d.innerHTML = `<div class="dr-pinsheet-in" role="dialog" aria-modal="true" aria-label="${esc(title)}"><button class="dr-x" aria-label="Close">${ic("x")}</button><h2 class="dr-h">${esc(title)}</h2>${sub ? `<p class="dr-p">${esc(sub)}</p>` : ""}<div class="dr-dots${len === 6 ? " pinbox" : ""}" style="--mid:${(len - 1) / 2}">${"<i></i>".repeat(len)}</div><div class="dr-hint">${esc(hint)}</div><div class="dr-pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, "", 0, "del"].map((k) => k === "" ? "<span></span>" : `<button type="button" class="dr-key${k === "del" ? " x" : ""}" data-v="${k}" ${k === "del" ? 'aria-label="Delete"' : ""}>${k === "del" ? ic("del") : k}</button>`).join("")}</div></div>`;
      const opener = document.activeElement;
      document.body.appendChild(d);
      $(".dr-x", d).focus();
      requestAnimationFrame(() => d.classList.add("on"));
      let buf = "", busy = false; const ds = $$(".dr-dots i", d), hn = $(".dr-hint", d), draw = () => paint(ds, buf);
      const close = (v) => {
        if (busy || d.inert) return;
        d.inert = true;
        d.classList.remove("on");
        removeEventListener("keydown", kb);
        setTimeout(() => d.remove(), 220);
        if (opener?.isConnected) opener.focus();
        resolve(v);
      };
      const press = async (k) => { if (busy) return; if (k === "del") { buf = buf.slice(0, -1); return draw(); } if (buf.length >= len) return; buf += k; draw(); hn.classList.remove("bad");
        if (buf.length === len) { busy = true; const r = await submit(buf); busy = false; if (r && r.ok) { $(".dr-dots", d).classList.add("ok"); buzz(18); await wait(RM ? 200 : 1400); return close(r); } const dd = $(".dr-dots", d); dd.classList.remove("shake", "bad"); void dd.offsetWidth; dd.classList.add("shake", "bad"); buzz([40, 50, 40]); setTimeout(() => dd.classList.remove("bad"), 780); hn.textContent = (r && r.message) || "That's not it. Try again."; hn.classList.add("bad"); setTimeout(() => { buf = ""; draw(); }, 760); } };
      const kb = (e) => {
        if (/^\d$/.test(e.key)) press(e.key);
        else if (e.key === "Backspace") press("del");
        else if (e.key === "Escape") close(null);
        else if (e.key === "Tab") {
          const controls = $$("button", d), first = controls[0], last = controls.at(-1);
          if (!d.contains(document.activeElement) || (e.shiftKey ? document.activeElement === first : document.activeElement === last)) {
            e.preventDefault();
            (e.shiftKey ? last : first).focus();
          }
        }
      };
      addEventListener("keydown", kb); d.addEventListener("click", (e) => { const k = e.target.closest("[data-v]"); if (k) return press(k.dataset.v); if (e.target.closest(".dr-x") || e.target === d) close(null); });
    });
  }

  function mount(card, hooks) {
    H = hooks; reset(); hist = []; cur = null;
    card.classList.add("dr-host"); card.innerHTML = ""; host = card;
    if (!card.dataset.bound) {
      card.dataset.bound = "1";
      card.addEventListener("click", (e) => { const b = e.target.closest("[data-a]"); if (!b || b.disabled || !host.contains(b)) return; e.preventDefault(); const f = A[b.dataset.a]; if (f) f(b); });
      addEventListener("keydown", (e) => { if (!host || !host.isConnected || !$("#dr-dots", host) || e.target.matches("input,select,textarea")) return; if (/^\d$/.test(e.key)) A.key({ dataset: { v: e.key } }); else if (e.key === "Backspace") A.key({ dataset: { v: "del" } }); });
    }
    const backTo = ls.get(BACK, true), who = ls.get(WHO);
    if (backTo) { S.unlockWho = backTo; S.why = `Back to ${backTo.name.split(" ")[0]}`; go("unlock", { clear: true }); }
    else if (who) { S.unlockWho = who; S.why = ""; go("unlock", { clear: true }); }
    else go("welcome", { clear: true });
  }
  window.SkilidoDoor = { mount, pinSheet, markStudentMode: (who) => ls.set(BACK, who, true), clearRemembered: () => ls.set(WHO, null) };
})();
