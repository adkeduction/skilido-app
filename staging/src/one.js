  /* ================= Skill Passport data (read live through the identity service, cached there for 30 s) ================= */
  const PP = {};   // child id -> { state: "loading" | "ready" | "error", data }
  const DEMO_PP = { child: { name: "Aarav Sharma", cls: "Grade 5 A", school: "Accord School", verified: true }, sources: { fly: true, club: true, skilido: false }, fly: { leap: 62, stars: 148, company: "Daisy Candles Co.", role: "CMO", skills: { Communication: [2, 3], Confidence: [3, 4], "Critical Thinking": [3, 3], "Problem-Solving": [2, 2] }, badges: ["Confident Speaker", "Water Saver", "3L Performer", "Problem Spotter"] }, club: { card: "Gold", familyPoints: 420, childPoints: 260 }, starter: null };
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
    if (kid() && kid().id === id) { useSkills(PP[id].data); if (cur.view === "product" && cur.p === "passport") repaintPane(); }
  }
  function repaintPane() { const pane = $("#pane"); if (!pane) return; pane.innerHTML = personalise(paneHTML(cur.p, cur.tab)); enhance(pane); }
  const skeleton = (n = 3) => `<div class="sk-wrap" aria-busy="true" aria-label="Loading">${Array.from({ length: n }, (_, i) => `<div class="sk-card" style="--i:${i}"><i></i><i></i><i></i></div>`).join("")}</div>`;
  const errorBox = (msg, retry) => `<div class="card errbox">${ic("shield")}<div><b>${esc(msg)}</b><small>Your data is safe. Check your connection and try again.</small></div><button class="btn btn-acc btn-sm" data-retry="${retry}">Try again</button></div>`;

  // level meter: five steps, the step gained since the last review is ringed
  const meter = (v, from) => `<span class="lvl" role="img" aria-label="Level ${v} of 5${from ? `, up from ${from}` : ""}">${[1, 2, 3, 4, 5].map((n) => `<i class="${n <= v ? "f" : ""}${from && n > from && n <= v ? " new" : ""}"></i>`).join("")}</span>`;
  // before -> now, one row per skill on a shared 1-5 scale. One hue for "now", neutral for "before"; names and values are text.
  function growth(mini) {
    const W = 520, rowH = mini ? 34 : 44, L = 150, R = W - 44, top = 26, H = top + SKILLS.length * rowH + 8, x = (v) => L + (v - 1) / 4 * (R - L);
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
    const cover = (d, extra = "") => `<section class="ppc rv"><div class="ppc-doc"><span class="ppc-glow" aria-hidden="true"></span><span class="ppc-av">${art("aarav", "")}</span>
        <div class="ppc-id"><small>Skill Passport</small><h1 tabindex="-1">${esc(k ? k.name : "Your child")}</h1><p>${esc([k && k.cls, k && k.school].filter(Boolean).join(" · ") || "Skilido family")}</p>
        <div class="ppc-chips">${d && d.child.verified ? `<span class="ppc-chip ok">${ic("shield")}School verified</span>` : `<span class="ppc-chip">${ic("user")}Family account</span>`}${d && d.sources.fly ? `<span class="ppc-chip">from FLY</span>` : ""}${d && d.sources.club ? `<span class="ppc-chip">from the Club</span>` : ""}</div></div>
        <span class="ppc-no" aria-hidden="true">SK · ${esc((k ? k.id : "0000").slice(-4).toUpperCase())}</span></div>${extra}</section>`;
    if (!e || e.state === "loading") return cover(null) + skeleton(4);
    if (e.state === "error") return cover(null) + errorBox(e.message, "passport");
    const d = e.data; useSkills(d);
    if (!d.fly) {   // direct family: an honest starting state, not empty charts
      const s = d.starter || { activities: 0, stars: 0 };
      return cover(d, `<div class="ppc-stats"><div><b data-count="${s.activities}">0</b><small>Activities done</small></div><div><b data-count="${s.stars}">0</b><small>Skilido stars</small></div>${d.club ? `<div><b data-count="${d.club.childPoints ?? d.club.familyPoints}">0</b><small>Club growth points</small></div>` : ""}</div>`) + `
      <section class="panel ppx-empty rv"><span class="ppx-empty-art">${art("x-passport")}</span><div><h2 class="panel-h">${esc(DEMO.child)}'s passport starts here</h2><p class="muted">Skill levels appear after a teacher or Skill Champion checks real evidence. Until then, every activity is saved as learning activity.</p>
        <div class="ctas"><a class="btn btn-acc" href="#/learn/home" style="--c:#2563EB">Do a home task ${ic("arrow")}</a><a class="btn btn-ghost" href="#/lifelab/open">Join a LifeLab challenge</a></div></div></section>
      ${how3("pps-h", "How a level is earned", "Three steps, always with a real person checking.", [["x-qvideo", "Show it", "Do an activity at home, in class or on stage."], ["x-myclip", "Check it", "A teacher or Skill Champion scores it on the five-level rubric."], ["x-schart", "Level up", "The level and its evidence appear here."]])}
      <a class="card xlink rv" href="#/home" data-addschool style="--x:#2563EB">${gi("library", "#2563EB")}<span><b>Does your child's school use Skilido?</b><small>Add the school slip to bring verified school records here. Nothing you've done is lost.</small></span>${ic("arrow")}</a>`;
    }
    const now = SKILLS.map((s) => s[1]), before = SKILLS.map((s) => s[2] || s[1]), avg = (a) => a.reduce((x, y) => x + y, 0) / a.length, a1 = avg(now), a0 = avg(before), gained = SKILLS.filter((s) => s[2] && s[1] > s[2]).length;
    const low = [...SKILLS].sort((a, b) => a[1] - b[1])[0], earned = d.fly.badges, nextBadge = ALL_BADGES.find((b) => !earned.includes(b));
    const miles = [["done", "Joined Skilido", "Passport opened"], ["done", "First verified evidence", "Scored on the rubric by a teacher"], [gained ? "done" : "now", `${gained} skill${gained === 1 ? "" : "s"} moved up`, "At the last teacher review"], ["now", `LEAP venture · ${d.fly.leap}%`, `${esc(d.fly.company)} · ${esc(d.fly.role)}`], ["next", "Term 2 review", "12 February"]];
    return cover(d, `<div class="ppc-stats"><div><b>${a1.toFixed(1)}</b><small>Average level${a1 > a0 ? ` · up from ${a0.toFixed(1)}` : ""}</small></div><div><b data-count="${d.fly.stars}">0</b><small>FLY stars</small></div><div><b>${earned.length}<i>/${ALL_BADGES.length}</i></b><small>Badges earned</small></div></div>`) + `
      <section class="sec3" aria-labelledby="sk-h">${secHead("sk-h", "Skills", "Each level is verified against a five-level rubric.", `<a class="tlink" href="#/passport/skills">All skills ${ic("chev")}</a>`)}
        <div class="ppx-skills">${SKILLS.map(([n, v, f], i) => { const [icn, c] = SK_STYLE[n] || ["star", "#2563EB"]; return `<a class="ppx-skill rv" href="#/passport/skills" style="--c:${c};--i:${i}">${gi(icn, c, "gi-sm")}<span class="ppx-sk-t"><b>${n}</b><small>Level ${v} · ${LEVEL_NAME[v]}</small></span>${meter(v, f)}<span class="ppx-sk-d ${f && v > f ? "up" : ""}">${f && v > f ? `${ic("trend")}+${v - f} since last review` : "Steady since last review"}</span></a>`; }).join("")}</div></section>
      <section class="duo duo-wide">
        <div class="panel rv"><div class="panel-row"><h2 class="panel-h">Growth since the last review</h2><a class="tlink" href="#/passport/journey">Details ${ic("chev")}</a></div>${growth(true)}</div>
        <div class="panel improve rv"><h2 class="panel-h">Improve next</h2><p class="muted">The skill with the most room to grow.</p>
          <div class="imp" style="--c:${(SK_STYLE[low[0]] || [0, "#2563EB"])[1]}">${gi((SK_STYLE[low[0]] || ["star"])[0], (SK_STYLE[low[0]] || [0, "#2563EB"])[1])}<span><b>${low[0]}</b><small>Level ${low[1]} now · Level ${Math.min(5, low[1] + 1)} next</small>${meter(low[1])}</span></div>
          <a class="btn btn-acc btn-sm" href="#/passport/recs" style="--c:#2563EB">See what to practise ${ic("arrow")}</a></div>
      </section>
      <section class="sec3" aria-labelledby="ml-h">${secHead("ml-h", "Milestones", "The journey so far and what comes next.")}
        <ol class="ppx-miles rv">${miles.map(([s, t, sub], i) => `<li class="${s}" style="--i:${i}"><span class="ppx-dot">${s === "done" ? ic("check") : s === "now" ? ic("play") : ic("clock")}</span><b>${t}</b><small>${sub}</small></li>`).join("")}</ol></section>
      <section class="sec3" aria-labelledby="bd-h">${secHead("bd-h", "Achievements", "Badges come only from verified evidence.", `<a class="tlink" href="#/passport/badges">All badges ${ic("chev")}</a>`)}
        <div class="ppx-badges">${ALL_BADGES.map((b, i) => { const on = earned.includes(b); return `<div class="ppx-badge rv ${on ? "" : "locked"}" style="--i:${i}"><span class="medal">${ic(on ? BADGE_ICON[b] || "award" : "lock")}</span><b>${b}</b><small>${on ? "Earned" : b === nextBadge ? "Next to earn" : "Locked"}</small></div>`; }).join("")}</div></section>
      <section class="sec3" aria-labelledby="src-h">${secHead("src-h", "Across Skilido", "Read live from each platform. Different measures are shown side by side, never added together.")}
        <div class="ppx-src"><div class="panel rv" style="--c:#F04E23"><span class="ppx-from">${gi("rocket", "#F04E23", "gi-xs")}FLY</span><b class="ppx-big">${d.fly.leap}<i>%</i></b><small>LEAP venture progress</small><span class="bar3"><span style="--w:${d.fly.leap}%"></span></span><p>${esc(d.fly.company)} · ${esc(d.fly.role)} · ${d.fly.stars} stars</p><a class="tlink" href="${PLATFORMS.fly.url}" data-x="fly">Open FLY ${ic("ext")}</a></div>
        ${d.club ? `<div class="panel rv" style="--c:#4F46E5"><span class="ppx-from">${gi("users", "#4F46E5", "gi-xs")}Icons Family Club</span><b class="ppx-big">${d.club.childPoints ?? d.club.familyPoints}</b><small>${d.club.childPoints != null ? "Growth points for " + esc(DEMO.child) : "Family growth points"}</small><p>${esc(d.club.card)} card · family total ${d.club.familyPoints}</p><a class="tlink" href="${PLATFORMS.club.url}" data-x="club">Open the Club ${ic("ext")}</a></div>` : ""}</div></section>
      <div class="btn-row rv"><button class="btn btn-ghost" data-toast="Downloads a one-page PDF when the Passport launches.">${ic("download")}Download</button><button class="btn btn-acc" data-toast="Shares a read-only link when the Passport launches.">${ic("share")}Share passport</button></div>`;
  }

  /* ================= MY SCHOOL (partner-school families only; the server refuses everyone else) ================= */
  const SCHOOL = {};
  function schoolHTML() {
    const k = kid(), e = k && SCHOOL[k.id];
    const top = `<section class="pbx3 rv">${deco()}<div class="pbx3-t"><h1 tabindex="-1">My School</h1><p>${esc(k ? [k.school, k.cls].filter(Boolean).join(" · ") : "")}</p></div><span class="pbx3-art" aria-hidden="true">${art("x-books")}</span></section>`;
    if (ME.demo) return top + schoolBody({ name: "Aarav Sharma", cls: "Grade 5 A", school: "Accord School", teacher: "Ms. Priya", attendance: 96, nextPtm: "Sat 20 Dec · 10:30 AM", notices: [{ t: "LEAP Sales Day", d: "Sat 13 Dec · school courtyard" }, { t: "Term 2 skill review", d: "12 Feb · with Ms. Priya" }] });
    if (!e) { if (k) { SCHOOL[k.id] = { state: "loading" }; loadSchool(k.id); } return top + skeleton(3); }
    if (e.state === "loading") return top + skeleton(3);
    if (e.state === "denied") return top + `<div class="card errbox">${ic("lock")}<div><b>My School is for verified partner-school families</b><small>${esc(e.message)}</small></div><button class="btn btn-acc btn-sm" data-addschool>Add a school slip</button></div>`;
    if (e.state === "error") return top + errorBox(e.message, "school");
    return top + schoolBody(e.data);
  }
  const schoolBody = (d) => `<section class="stats3 rv"><div><span class="st3-obj">${art("x-mycal")}</span><span><b>${d.attendance}%</b><small>Attendance this term</small></span></div><div><span class="st3-obj">${art("x-headph")}</span><span><b>${esc(d.teacher)}</b><small>Class teacher · ${esc(d.cls)}</small></span></div><div><span class="st3-obj">${art("x-myclip")}</span><span><b>${esc(d.nextPtm.split(" · ")[0])}</b><small>Next parent-teacher meeting · ${esc(d.nextPtm.split(" · ")[1] || "")}</small></span></div></section>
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
