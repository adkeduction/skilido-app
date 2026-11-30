  /* ================= API client: one place for timeouts, retries, CSRF and session expiry ================= */
  const API = { csrf: "", live: null };
  async function api(method, path, body, tries = method === "GET" ? 2 : 1) {
    for (let n = 0; n < tries; n++) {
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 9000);
      try {
        const r = await fetch(path, { method, credentials: "same-origin", signal: ctl.signal, headers: { ...(method === "POST" ? { "content-type": "application/json" } : {}), ...(API.csrf ? { "x-csrf": API.csrf } : {}) }, body: method === "POST" ? JSON.stringify(body || {}) : undefined });
        const isJson = /json/.test(r.headers.get("content-type") || ""), j = isJson ? await r.json().catch(() => null) : null;
        if (!isJson && r.status !== 304) return { ok: false, status: 0, data: { error: "no_service", message: "The sign-in service is not connected here." } };
        const v = j && (j.csrf ? j : j.me); if (v && v.csrf) API.csrf = v.csrf;
        if (r.status === 401 && j && j.error === "signed_out" && ME && ME.stage === "done" && !ME.demo) expired();
        return { ok: r.ok, status: r.status, data: j };
      } catch {
        if (n + 1 < tries) { await new Promise((res) => setTimeout(res, 400)); continue; }
        return { ok: false, status: 0, data: { error: "network", message: navigator.onLine === false ? "You're offline. Check your connection and try again." : "We couldn't reach Skilido. Please try again." } };
      } finally { clearTimeout(timer); }
    }
  }
  function expired() { ME = null; S = null; done.clear(); toast("Your session ended. Please sign in again."); go("#/login"); }

  /* ================= who is signed in (comes from the server, never from the browser) ================= */
  const DEMO_ME = { demo: true, stage: "done", contact: "demo", found: [], person: { id: "demo", name: "Neha Sharma", ecosystem: "b2b", children: [{ id: "d1", name: "Aarav Sharma", kind: "fly", cls: "Grade 5 A", school: "Accord School" }], links: [{ sys: "fly", role: "guardian" }, { sys: "club", role: "parent" }], reviews: 0 }, entitlements: { fly: true, club: true, passport: true, mySchool: true, flyScope: "school" } };
  let ME = null, childIx = 0;
  const kid = () => (ME && ME.person && ME.person.children[childIx]) || null;
  const can = (k) => !!(ME && ME.entitlements && ME.entitlements[k]);
  function adopt(view) {
    ME = view; S = view && view.stage === "done" ? { user: view.person.id } : null;
    if (!S) return;
    const p = view.person, c = kid() || { name: p.name, cls: "" };
    if (childIx >= p.children.length) childIx = 0;
    Object.assign(DEMO, { id: view.contact, name: p.name.split(" ")[0] || "there", full: p.name || "Skilido family", child: c.name.split(" ")[0], childFull: c.name, grade: c.cls || "", school: c.school || "", ctx: [c.name, c.cls, c.school].filter(Boolean).join(" · ") });
  }
  // sample copy in the designed pages names the sample child; show the signed-in child's details instead
  const personalise = (html) => !ME || ME.demo || !kid() ? html : html.replaceAll("Aarav Sharma", esc(DEMO.childFull)).replace(/\bAarav\b/g, esc(DEMO.child)).replaceAll("Grade 5 · Accord School, Tirupati", esc([DEMO.grade, DEMO.school].filter(Boolean).join(" · "))).replaceAll("Accord School", esc(DEMO.school || "Skilido")).replace(/(· )Grade 5\b/g, `$1${esc(DEMO.grade || "Skilido family")}`);
  async function boot() {
    const r = await api("GET", "/api/me");
    API.live = r.status !== 0;
    if (r.ok) adopt(r.data);
    else if (!API.live) { try { if (sessionStorage.getItem(KEY) === "demo") adopt(DEMO_ME); } catch {} }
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
        <nav class="sinav" aria-label="About Skilido">
          <button type="button" data-p="about" aria-expanded="false">About Skilido</button>
          <button type="button" data-p="eco" aria-expanded="false">Our Ecosystem</button>
          <a href="${PLATFORMS.spotlight.url}" target="_blank" rel="noopener">Spotlight</a>
          <button type="button" data-p="schools" aria-expanded="false">For Schools</button>
          <div class="sinav-pop" id="lnp" hidden></div>
        </nav>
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
  const STEP_NO = { contact: 1, code: 2, unlock: 3, confirm: 3, path: 3, child: 3, register: 3, review: 3, consent: 4, pin: 5, done: 5 };

  const OB = {
    contact: () => `<form id="obf" novalidate><h1 tabindex="-1">Sign in to Skilido</h1><p class="lc-sub">One account for Skilido, FLY and Icons Family Club. Enter your mobile number or email and we'll send a code.</p>
      ${fld("ob-contact", "Mobile number or email", 'autocomplete="username" inputmode="email" autocapitalize="none"', F.contact || "")}
      <label class="chk"><input type="checkbox" id="ob-keep" ${F.keep ? "checked" : ""}><span class="box">${ic("check")}</span>Keep me signed in on this device</label>
      ${cta("Send my code")}</form>
      ${API.live === false ? `<div class="ob-note">${ic("shield")}<span>The sign-in service is not connected on this preview. You can still look around with sample data.</span></div><button class="demo" id="ob-demo" type="button"><span class="demo-av">N</span><span class="demo-t"><b>Open the sample family</b><small>Sample data only. Nothing is sent anywhere.</small></span>${ic("chev")}</button>`
        : location.hostname === "localhost" || location.hostname === "127.0.0.1" ? `<details class="ob-test"><summary>Staging test people ${ic("down")}</summary><ul>${TEST_PEOPLE.map(([m, t, h]) => `<li><button type="button" data-fill="${m}"><b>${t}</b><small>${m} · ${h}</small></button></li>`).join("")}</ul></details>` : ""}
      <p class="fine">${ic("shield")}We never show whether a number is registered until you have proved it is yours.</p>`,
    code: () => `<form id="obf" novalidate><h1 tabindex="-1">Enter the 6-digit code</h1><p class="lc-sub">Sent to ${esc(F.sentTo || F.contact)}. It works for 10 minutes.</p>
      ${fld("ob-code", "6-digit code", 'autocomplete="one-time-code" inputmode="numeric" maxlength="6" pattern="[0-9]*" class="ob-digits"')}
      ${cta("Verify")}<div class="ob-row"><button type="button" class="tlink" id="ob-resend">Send a new code</button>${location.hostname === "localhost" || location.hostname === "127.0.0.1" ? `<button type="button" class="tlink" id="ob-peek">Use the staging code</button>` : ""}</div></form>`,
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
    const paint = () => { box.innerHTML = OB[step](); box.dataset.step = step; $("#ob-back").hidden = !["code", "child", "register", "review"].includes(step) && !(step === "consent" && F.pending); $("#ob-step").textContent = `Step ${STEP_NO[step]} of 5`; $("#ob-bar").style.transform = `scaleX(${STEP_NO[step] / 5})`; bindStep(step); const h = $("h1", box); if (h) h.focus({ preventScroll: true }); };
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
  function bindLogin() {
    const pop = $("#lnp"), tabs = [...document.querySelectorAll(".sinav [data-p]")];
    const INFO = {
      about: `<h3>About Skilido</h3><p>Skilido is a learning and entrepreneurship ecosystem for school children. They build real skills, solve real problems and launch real ventures, with their parents and teachers alongside.</p>`,
      eco: `<h3>Our ecosystem</h3><ul>${P_ORDER.map((k) => `<li><b>${PRODUCTS[k].name}</b><span>${PRODUCTS[k].sub}</span></li>`).join("")}${X_ORDER.map((k) => `<li><a href="${PLATFORMS[k].url}" target="_blank" rel="noopener"><b>${PLATFORMS[k].name}</b><span>${PLATFORMS[k].sub}</span></a></li>`).join("")}</ul>`,
      schools: `<h3>For schools</h3><p>Partner schools bring Skilido to their students with FLY for young founders, teacher training through Ayati Academy, and a school page for families. Parents sign in with the mobile number the school has on record.</p>`,
    };
    const closePop = () => { pop.hidden = true; tabs.forEach((t) => t.setAttribute("aria-expanded", "false")); };
    tabs.forEach((t) => t.addEventListener("click", (e) => { e.stopPropagation(); const open = !pop.hidden && pop.dataset.k === t.dataset.p; closePop(); if (open) return; pop.dataset.k = t.dataset.p; pop.innerHTML = INFO[t.dataset.p]; pop.hidden = false; t.setAttribute("aria-expanded", "true"); }));
    pop.addEventListener("click", (e) => e.stopPropagation());
    $(".login").addEventListener("click", closePop);
    $(".login").addEventListener("keydown", (e) => { if (e.key === "Escape") closePop(); });
    $("#ob-back").addEventListener("click", () => show(F.step === "code" ? "contact" : F.step === "consent" ? "register" : F.view && F.view.stage === "path" ? "path" : "contact", true));
    // resume a half-finished sign-in instead of starting over
    F = { kids: [], consent: {}, view: ME && ME.stage !== "done" ? ME : null };
    if (F.view) show(F.view.stage); else show("contact");
  }
  function shake(el) { el.classList.remove("shake"); void el.offsetWidth; el.classList.add("shake"); }
