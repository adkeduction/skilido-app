/* Skilido One · Skill Passport (student, parent, teacher and admin views of one student's growth).
 * Everything shown comes from GET /passport, which the learn service builds from saved, verified records
 * (supabase/functions/learn/passport.mjs explains the calculation). No score here is estimated or made up:
 * an area with no evidence says "Not assessed yet", never zero.
 *   window.SkilidoPassport.mount(host, { api, student, toast })   api(method, path, body) -> { ok, data } */
(() => {
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const ic = (id, cls = "ic") => `<svg class="${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
  const day = (d) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");
  const mon = (k, long) => new Date(k + "-01T00:00:00").toLocaleDateString("en-IN", { month: long ? "long" : "short", ...(long ? { year: "numeric" } : {}) });
  const CONF = { verified: ["shield", "Teacher-verified"], practice: ["book", "Lesson practice only"], home: ["heart", "Parent view only"] };
  const TL = { lesson: ["book", "Lessons", "#2563EB"], assessment: ["checkbox", "Assessments", "#7C3AED"], video: ["video", "Videos", "#DB2777"], fly: ["rocket", "FLY", "#EA580C"], goal: ["target", "Goals", "#16A34A"], certificate: ["award", "Certificates", "#D97706"], home: ["heart", "Home", "#0EA5E9"] };
  const INS = { strength: ["star", "#16A34A", "Strength"], improve: ["target", "#EA8A00", "Focus next"], missing: ["eye", "#64748B", "Not measured"], habit: ["clock", "#2563EB", "Habit"], goal: ["target", "#7C3AED", "Goals"], trend: ["trend", "#16A34A", "Trend"] };
  const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- charts (SVG, text alternatives alongside) ---------- */
  function ring(score, size = 132) {
    const r = 52, c = 2 * Math.PI * r, v = score == null ? 0 : score / 100;
    return `<svg class="spx-ring" viewBox="0 0 120 120" width="${size}" height="${size}" role="img" aria-label="${score == null ? "Overall not assessed yet" : `Overall ${score} out of 100`}"><defs><linearGradient id="spx-rg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FEF08A"/><stop offset="1" stop-color="#F59E0B"/></linearGradient></defs><circle cx="60" cy="60" r="${r}" class="trk"/><circle cx="60" cy="60" r="${r}" class="val" style="--c:${c.toFixed(1)};--o:${(c * (1 - v)).toFixed(1)}" transform="rotate(-90 60 60)"/><text x="60" y="58" text-anchor="middle" class="num"${score == null ? "" : ` data-n="${score}"`}>${score == null ? "–" : score}</text><text x="60" y="78" text-anchor="middle" class="cap">${score == null ? "not yet" : "of 100"}</text></svg>`;
  }
  function radar(areas) {
    const C = 200, R = 122, n = areas.length, pt = (i, v) => { const a = -Math.PI / 2 + i * 2 * Math.PI / n; return [C + Math.cos(a) * R * v, C + Math.sin(a) * R * v]; };
    const grid = [0.2, 0.4, 0.6, 0.8, 1].map((g) => `<polygon class="g" points="${areas.map((_, i) => pt(i, g).join(",")).join(" ")}"/>`).join("");
    const axes = areas.map((a, i) => { const [x, y] = pt(i, 1); return `<line class="${a.score == null ? "ax na" : "ax"}" x1="${C}" y1="${C}" x2="${x}" y2="${y}"/>`; }).join("");
    const poly = areas.map((a, i) => pt(i, (a.score ?? 0) / 100).join(",")).join(" ");
    const dots = areas.map((a, i) => (a.score == null ? "" : `<circle class="d" cx="${pt(i, a.score / 100)[0]}" cy="${pt(i, a.score / 100)[1]}" r="7" style="--c:${a.colour};--i:${i}"/>`)).join("");
    const labels = areas.map((a, i) => { const [x, y] = pt(i, i === 0 ? 1.42 : 1.5), [icon, badge] = am(a.id); return `<div class="spx-rl${i === 0 ? " top" : ""}${a.score == null ? " na" : ""}" style="left:calc(50% + ${((x - C) / 4).toFixed(2)}% * var(--k, 1));top:calc(50% + ${((y - C) / 4).toFixed(2)}% * var(--k, 1));--b:${badge};--i:${i}"><span class="bd">${ic(icon)}</span><span class="tx"><b>${esc(a.short)}</b><em>${a.score == null ? "Not assessed" : a.score}</em></span></div>`; }).join("");
    return `<div class="spx-rwrap"><svg class="spx-radar" viewBox="0 0 400 400" role="img" aria-label="${areas.map((a) => `${a.short} ${a.score == null ? "not assessed" : a.score}`).join(", ")}"><defs><linearGradient id="spx-rp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#60A5FA" stop-opacity=".75"/><stop offset="1" stop-color="#2563EB" stop-opacity=".55"/></linearGradient></defs>${grid}${axes}<polygon class="p" points="${poly}"/>${dots}</svg>${labels}</div>`;
  }
  function trend(months, areaId, colour) {
    const f0 = months.findIndex((m) => m.overall != null); if (f0 > 0) months = months.slice(Math.min(f0, months.length - 3));
    const W = 640, H = 270, L = 34, Rr = 12, T = 14, B = 30, x = (i) => L + i * (W - L - Rr) / (months.length - 1), y = (v) => T + (1 - v / 100) * (H - T - B);
    const series = (get) => { let d = "", on = false; months.forEach((m, i) => { const v = get(m); if (v == null) { on = false; return; } d += `${on ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`; on = true; }); return d; };
    const grid = [0, 25, 50, 75, 100].map((v) => `<line class="g" x1="${L + 8}" x2="${W - Rr}" y1="${y(v)}" y2="${y(v)}"/><text class="t" x="${L - 2}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join("");
    const xl = months.map((m, i) => `<text class="t" x="${x(i)}" y="${H - 8}" text-anchor="middle">${mon(m.month)}</text>`).join("");
    const pts = (get, cls) => months.map((m, i) => (get(m) == null ? "" : `<circle class="${cls}" cx="${x(i)}" cy="${y(get(m))}" r="5" style="--i:${i}"><title>${mon(m.month, true)}: ${get(m)}</title></circle>`)).join("");
    const ov = (m) => m.overall, ar = areaId ? (m) => m.areas[areaId] ?? null : null;
    const full = months.every((m) => m.overall != null), fill = full ? `<defs><linearGradient id="spx-ta" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3B82F6" stop-opacity=".35"/><stop offset="1" stop-color="#3B82F6" stop-opacity=".04"/></linearGradient></defs><path class="ar" d="${series(ov)}L${x(months.length - 1).toFixed(1)},${y(0)}L${x(0).toFixed(1)},${y(0)}Z"/>` : "";
    return `<svg class="spx-line" viewBox="0 0 ${W} ${H}" role="img" aria-label="Monthly overall score, ${months.length} months">${grid}${xl}${fill}<path class="o" pathLength="1" d="${series(ov)}"/>${pts(ov, "od")}${ar ? `<path class="a" style="--c:${colour}" d="${series(ar)}"/>${pts(ar, "ad")}` : ""}</svg>`;
  }
  const meter = (n) => `<span class="spx-meter" role="img" aria-label="Level ${n || 0} of 5">${[1, 2, 3, 4, 5].map((i) => `<i class="${n && i <= n ? "on" : ""}"></i>`).join("")}</span>`;
  const TL_CAP = 5;
  const AM = { communication: ["chat", "#2563EB", "#22D3EE,#3B82F6"], creativity: ["bulb", "#8B5CF6", "#F9A8D4,#EC4899"], thinking: ["brain", "#F59E0B", "#FEF08A,#FACC15"], leadership: ["users", "#16A34A", "#86EFAC,#22C55E"], enterprise: ["rocket", "#C2571A", "#FDBA74,#F97316"] };
  const am = (id) => AM[id] || ["target", "#64748B", "#CBD5E1,#94A3B8"];
  const VIC = { enterprise: "briefcase" };
  /* insight illustrations (flat, 3D-ish) */
  const ILL = {
    strength: `<svg viewBox="0 0 100 100" aria-hidden="true"><ellipse cx="46" cy="92" rx="30" ry="4" fill="#BBF7D0"/><circle cx="46" cy="56" r="36" fill="#15803D"/><circle cx="44" cy="54" r="35" fill="#22C55E"/><circle cx="44" cy="54" r="27" fill="#fff"/><circle cx="44" cy="54" r="20" fill="#22C55E"/><circle cx="44" cy="54" r="12" fill="#fff"/><circle cx="44" cy="54" r="6" fill="#16A34A"/><path class="dart" d="M45 53 83 15" stroke="#334155" stroke-width="4" stroke-linecap="round"/><path class="dart" d="M83 15 80 3l9 7z" fill="#4ADE80"/><path class="dart" d="M83 15 95 18l-7-9z" fill="#16A34A"/></svg>`,
    improve: `<svg viewBox="0 0 100 100" aria-hidden="true"><ellipse cx="50" cy="92" rx="42" ry="4" fill="#FDE68A"/><path d="M8 64h26v26H8z" fill="#FBBF24"/><path d="M8 64l7-6h26l-7 6z" fill="#FEF3C7"/><path d="M34 48h26v42H34z" fill="#FCD34D"/><path d="M34 48l7-6h26l-7 6z" fill="#FEF3C7"/><path d="M60 32h26v58H60z" fill="#FBBF24"/><path d="M60 32l7-6h26l-7 6z" fill="#FEF3C7"/><path d="M86 32l7-6v58l-7 6z" fill="#F59E0B"/><path d="M76 29V5" stroke="#92400E" stroke-width="2.5" stroke-linecap="round"/><path class="flag" d="M76 5h17l-4 6 4 6H76z" fill="#F59E0B"/></svg>`,
    trend: `<svg viewBox="0 0 100 100" aria-hidden="true"><ellipse cx="50" cy="92" rx="40" ry="4" fill="#BBF7D0"/><rect class="b1" x="12" y="62" width="18" height="28" rx="3" fill="#22C55E"/><rect class="b2" x="38" y="46" width="18" height="44" rx="3" fill="#16A34A"/><rect class="b3" x="64" y="30" width="18" height="60" rx="3" fill="#15803D"/><path class="arw" d="M8 52C30 46 52 34 76 13" stroke="#16A34A" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M64 9l19-3-5 18z" fill="#16A34A"/></svg>`,
  };
  /* demo accounts only: a sample performance for the showcase. It carries no score or rating and adds nothing to the profile. */
  const DEMO_VID = { id: "demo-pitch", url: "../assets/passport/demo-pitch.mp4?v=1", poster: "../assets/passport/demo-pitch.jpg?v=1", title: "Product pitch", by: "Student showcase", at: null, featured: true, score: null, areas: [], feedback: "", kind: "sample", tall: true };
  const FLY_IC = { idea: "bulb", pitch: "layers", mentorship: "handshake", funding: "coins", achievement: "trophy" };
  const FLY_LBL = { idea: "Ideas", pitch: "Pitches", mentorship: "Mentorship", funding: "Funding", achievement: "Achievements" };
  const SEC_IC = { "pp-skills": ["target", "#2563EB", 1], "pp-insights": ["sparkle", "#7C3AED"], "pp-progress": ["trend", "#16A34A"], "pp-fly": ["rocket", "#EA580C", 1], "pp-notes": ["checkbox", "#2563EB"], "pp-journey": ["clock", "#475569"] };
  const sec = (id, title, sub, body, extra = "") => `<section class="spx-sec rv" id="${id}" aria-labelledby="${id}-h"><div class="spx-sh">${SEC_IC[id] ? `<span class="spx-gi spx-si${SEC_IC[id][2] ? " solid" : ""}" style="--c:${SEC_IC[id][1]}">${ic(SEC_IC[id][0])}</span>` : ""}<div><h2 id="${id}-h">${title}</h2>${sub ? `<p>${sub}</p>` : ""}</div>${extra}</div>${body}</section>`;
  const empty = (icon, t, d) => `<div class="spx-empty">${ic(icon)}<b>${t}</b><small>${d}</small></div>`;

  /* ---------- the page ---------- */
  function html(P, S) {
    P = { ...P, showcase: P.showcase.map((v) => (v.sample ? { ...DEMO_VID, ...v } : v)), timeline: P.timeline.filter((t) => t.type !== "goal"), insights: P.insights.filter((n) => n.kind !== "goal" && (!n.action || n.action.type !== "goal")) };
    const st = P.student, ov = P.overall, areas = P.areas, A = Object.fromEntries(areas.map((a) => [a.id, a])), V = P.viewer, you = V.role === "student";
    const assessed = areas.filter((a) => a.score != null).sort((a, b) => b.score - a.score), missing = areas.filter((a) => a.score == null);
    const win = P.latestWin || P.timeline.find((t) => ["video", "fly", "certificate", "assessment"].includes(t.type));
    const months = P.trends.months, hasTrend = months.some((m) => m.overall != null);
    const summary = assessed.length
      ? `${esc(you ? "Your" : st.first + "'s")} strongest area is <b>${esc(assessed[0].short)}</b> (${assessed[0].score}, ${assessed[0].level.name}).${assessed.length > 1 ? ` <b>${esc(assessed[assessed.length - 1].short)}</b> has the most room to grow (${assessed[assessed.length - 1].score}).` : ""}${missing.length ? ` ${missing.map((a) => esc(a.short)).join(" and ")} ${missing.length > 1 ? "are" : "is"} not assessed yet.` : ""}`
      : "No skill area has been assessed yet. The first marked task, video assessment or completed lesson will start the profile.";
    const nav = [["pp-skills", "Skills"], ["pp-insights", "Next steps"], ["pp-progress", "Progress"], ["pp-fly", "FLY"], ["pp-notes", "Assessments"], ["pp-journey", "Journey"]];
    const opt = (sel) => `<option value="">Not rated</option>${[1, 2, 3, 4, 5].map((n) => `<option value="${n}"${sel === n ? " selected" : ""}>${n} · ${esc(P.framework.rubric[n - 1].split(":")[0])}</option>`).join("")}`;

    return `<div class="spx-in">
    <section class="spx-hero rv" aria-label="Profile">
      <span class="spx-glow" aria-hidden="true"></span><span class="spx-waves" aria-hidden="true"></span>
      <div class="spx-id"><span class="spx-av" aria-hidden="true">${esc(st.first[0] || "S")}</span><div><small class="spx-eye">AP Student Passport</small><h1 tabindex="-1">${esc(st.name)}</h1><p>${esc([st.grade, st.cls, st.school].filter(Boolean).join(" · "))}</p></div>
        <div class="spx-chips"><span>${ic("shield")}${P.evidenceCount} evidence records</span><span>${ic("cal")}Active ${P.consistency.weeks} of 12 weeks</span></div></div>
      <div class="spx-snap" aria-label="Skill snapshot"><small>${ic("bars")}Skill snapshot</small>${areas.map((a, i) => `<div class="r" style="--g:linear-gradient(90deg,${am(a.id)[2]});--i:${i}"><span>${esc(a.short)}</span><i><b style="--w:${a.score ?? 0}%"></b></i><em>${a.score ?? "–"}</em></div>`).join("")}</div>
      <div class="spx-score">${ring(ov.score, 172)}<span class="spx-lvl">${ov.level ? esc(ov.level.name) : "Not assessed yet"}</span><small>${ov.level ? `Level ${ov.level.n} of 5 · ` : ""}${ov.assessed} of ${ov.of} areas assessed</small></div>
      <div class="spx-band${win ? "" : " solo"}">${win ? `<div class="spx-win"><span class="wi">${ic("sparkle")}</span><span><small>Latest win · ${day(win.at)}</small><b>${esc(win.title)}</b><em>${esc(win.sub)}</em></span></div>` : ""}
      <p class="spx-sum">${summary}</p></div>
    </section>

    ${sec("pp-skills", "Skill profile", "", `${featured(P, A)}<div class="spx-skills">
      <div class="spx-radar-c"><div class="spx-rh"><span class="spx-ht">${ic("bars")}</span><div><b>Skill Profile</b><small>Overall performance across five key areas</small></div></div>${radar(areas)}</div>
      <div class="spx-areas">${areas.map((a, i) => a.score == null
        ? `<div class="spx-area na" id="pp-a-${a.id}" style="--c:${a.colour};--i:${i}"><span class="spx-ai">${ic(am(a.id)[0])}</span><div class="spx-ab"><div class="h"><b>${esc(a.name)}</b><span class="spx-tag">Not assessed yet</span></div><small>${esc(a.about)}</small></div></div>`
        : `<details class="spx-area" id="pp-a-${a.id}" style="--c:${a.colour};--i:${i}"><summary><span class="spx-ai">${ic(am(a.id)[0])}</span><div class="spx-ab"><div class="h"><b>${esc(a.name)}</b><span class="sc">${a.score}<i>/100</i></span></div>
            <div class="bar"><i style="--w:${a.score}%"></i></div><div class="f">${meter(a.level.n)}<span>${esc(a.level.name)}</span><span class="spx-conf c-${a.confidence}">${ic(CONF[a.confidence][0])}${CONF[a.confidence][1]}</span><span class="n">${a.evidence} record${a.evidence > 1 ? "s" : ""}${a.status === "early" ? " · early signal" : ""}</span>${ic("down", "ic chev")}</div></div></summary>
            <div class="spx-src"><small>${esc(a.about)} Last evidence ${day(a.last)}.</small><table><thead><tr><th>Source</th><th>Records</th><th>Average</th><th>Weight</th></tr></thead><tbody>${a.sources.map((s) => `<tr><th>${esc(P.framework.sources[s.source])}</th><td>${s.n}</td><td>${s.avg}</td><td>×${s.weight}</td></tr>`).join("")}</tbody></table></div></details>`).join("")}</div></div>`)}

    ${sec("pp-insights", "Insights and next steps", "Each one says why it was picked and links to one thing to do.", P.insights.length ? `<div class="spx-ins">${P.insights.map((n, i) => { const [icon, c, tag] = INS[n.kind]; return `<div class="spx-insc k-${n.kind}" style="--c:${c};--i:${i}">${ILL[n.kind] ? `<span class="spx-ill">${ILL[n.kind]}</span>` : `<span class="spx-gi spx-illi">${ic(icon)}</span>`}<div><small>${tag}</small><b>${esc(n.title)}</b><p>${esc(n.why)}</p>${actionBtn(n.action, P)}</div></div>`; }).join("")}</div>` : empty("sparkle", "Nothing to suggest yet", "Suggestions appear once there is some activity to learn from."))}

    ${sec("pp-progress", "Growth over time", "Replays the same calculation month by month, using only evidence saved up to that month.", `<div class="spx-duo">
      <div class="spx-card spx-trend"><div class="spx-ch c-blue"><span class="spx-ht">${ic("bars")}</span><div><h3>Skill trend</h3><p>Overall score each month; pick an area to compare.</p></div></div><div class="spx-cb">${hasTrend ? `<div class="spx-tsel" role="group" aria-label="Compare with an area"><button type="button" data-pp-trend="" aria-pressed="true">Overall</button>${areas.map((a) => `<button type="button" data-pp-trend="${a.id}" aria-pressed="false" style="--c:${a.colour}">${esc(a.short)}</button>`).join("")}</div>
        <div class="spx-tchart">${trend(months, "", "")}</div><div class="spx-tfoot"><details class="spx-tt"><summary>View as a table</summary><table><thead><tr><th>Month</th><th>Overall</th>${areas.map((a) => `<th>${esc(a.short)}</th>`).join("")}</tr></thead><tbody>${months.filter((m) => m.overall != null).map((m) => `<tr><th>${mon(m.month, true)}</th><td>${m.overall}</td>${areas.map((a) => `<td>${m.areas[a.id] ?? "–"}</td>`).join("")}</tr>`).join("")}</tbody></table></details>
        ${P.trends.years.length ? `<div class="spx-years">${P.trends.years.map((y) => `<span>${ic("cal")}<b>${y.year}</b>${y.overall ?? "–"} overall · ${y.evidence} records</span>`).join("")}</div>` : ""}</div>` : empty("trend", "No trend yet", "The chart starts with the first saved evidence.")}</div></div>
      <div class="spx-card spx-learn"><div class="spx-ch c-purple"><span class="spx-ht">${ic("cap")}</span><div><h3>Learning progress</h3><p>Shown beside the skill areas, never added to them.</p></div></div><div class="spx-cb">
        <div class="spx-kpis">${[["book", "#2563EB", P.learning.lessonsDone, `<i>/${P.learning.lessonsTotal}</i>`, "Lessons done"], ["target", "#16A34A", P.learning.accuracy, "%", "First-try accuracy"], ["checkbox", "#EA580C", P.learning.assignments.avg, "%", `${P.learning.assignments.marked} marked task${P.learning.assignments.marked === 1 ? "" : "s"}`], ["users", "#DB2777", P.learning.classwork.avg, "%", `Classwork · ${P.learning.classwork.marked} marked`]].map(([icn, c, v, suf, lbl], i) => `<div style="--c:${c};--i:${i}"><span class="ki">${ic(icn)}</span><span><b>${v == null ? "–" : `<span data-n="${v}">${v}</span>${suf}`}</b><small>${lbl}</small></span></div>`).join("")}</div>
        ${P.learning.courses.map((c) => `<div class="spx-course" style="--c:${esc(c.colour)}"><div><b>${esc(c.title)}</b><span>${c.done} of ${c.total}</span></div><div class="bar"><i style="--w:${c.pct}%"></i></div></div>`).join("")}
        <div class="spx-cons">${[["cal", "#2563EB", P.consistency.weeks, "<i>/12</i>", "Active weeks"], ["flame", "#F97316", P.consistency.streak, "", "Week streak"], ["award", "#E11D48", P.learning.certificates.length, "", "Certificates"], ["monitor", "#2563EB", P.learning.sessionsAttended, "", "Live sessions"]].map(([icn, c, v, suf, lbl]) => `<div style="--c:${c}">${ic(icn)}<b><span data-n="${v}">${v}</span>${suf}</b><small>${lbl}</small></div>`).join("")}</div></div></div></div>`)}

    ${sec("pp-fly", "Entrepreneurial journey", "FLY milestones verified by a teacher or the Skilido team.", `<div class="spx-fly">${Object.entries(P.framework.milestoneKinds).map(([k, t]) => `<div class="${P.fly.counts[k] ? "on" : ""}">${ic(FLY_IC[k] || "star")}<span><b>${P.fly.counts[k]}</b><small>${FLY_LBL[k] || t}</small></span></div>`).join("")}</div>
      ${P.fly.items.length ? `<ol class="spx-miles">${P.fly.items.map((m) => `<li><span class="spx-gi">${ic(m.kind === "funding" ? "coins" : m.kind === "mentorship" ? "users" : m.kind === "pitch" ? "mic" : m.kind === "achievement" ? "trophy" : "bulb")}</span><div><b>${esc(m.title)}</b><small>${m.upcoming ? `<em class="spx-up">Upcoming</em> ` : ""}${esc(m.kindName)} · ${day(m.at)}${m.by ? (m.upcoming ? ` · with ${esc(m.by)}` : ` · verified by ${esc(m.by)}`) : ""}</small>${m.detail ? `<p>${esc(m.detail)}</p>` : ""}</div><span class="spx-go" aria-hidden="true">${ic("arrow")}</span></li>`).join("")}</ol>` : `<p class="spx-mut spx-pad">No FLY milestones are recorded yet. Ideas, pitches, mentorship, funding and awards appear here once a teacher verifies them.</p>`}`)}

    ${sec("pp-notes", "Teacher and parent assessments", "Written feedback, as it was given.", `<div class="spx-duo">
      <div class="spx-card spx-nc"><h3><span class="spx-hi" style="--c:#2563EB">${ic("cap")}</span>From teachers</h3>${P.teacherNotes.length ? `<ul class="spx-quotes">${P.teacherNotes.map((n) => `<li><q>${esc(n.text)}</q><small>${esc(n.by)} · ${esc(n.title)} · ${day(n.at)}${n.score != null ? ` · ${n.score}%` : ""}</small></li>`).join("")}</ul>` : `<p class="spx-mut">No written teacher feedback yet.</p>`}</div>
      <div class="spx-card spx-nc"><h3><span class="spx-hi" style="--c:#4F46E5">${ic("home")}</span>From home</h3>${P.parentNotes.length ? `<ul class="spx-quotes">${P.parentNotes.slice(0, 4).map((o) => `<li>${o.note ? `<q>${esc(o.note)}</q>` : ""}<div class="spx-vareas">${Object.entries(o.ratings).map(([k, v]) => `<span style="--c:${A[k]?.colour}">${esc(A[k]?.short)} · ${v}/5</span>`).join("")}</div><small>${esc(o.by)} · ${mon(o.period, true)}</small></li>`).join("")}</ul>` : `<p class="spx-mut">No home observations yet.</p>`}
        ${V.canObserve ? `<button type="button" class="btn btn-ghost btn-sm" data-pp-open="obs">${ic("plus")}Add this month's observation</button>` : ""}</div></div>
      ${V.canObserve ? `<form class="spx-form" id="pp-obs" hidden><b>How did ${esc(st.first)} do at home this month?</b><p class="spx-mut">Rate only what you saw. One observation per month; saving again replaces this month's answers.</p>
        ${areas.map((a) => `<fieldset class="spx-rate"><legend><b>${esc(a.short)}</b><small>${esc(P.framework.homeCriteria[a.id])}</small></legend><div>${[1, 2, 3, 4, 5].map((n) => `<label><input type="radio" name="${a.id}" value="${n}"><span>${n}</span></label>`).join("")}<label class="skip"><input type="radio" name="${a.id}" value="" checked><span>Didn't see</span></label></div></fieldset>`).join("")}
        <label class="spx-fl">A moment worth remembering (optional)<textarea name="note" maxlength="600" rows="2"></textarea></label><div class="spx-fa"><button class="btn btn-acc btn-sm" style="--c:#2563EB">Save observation</button><button type="button" class="btn btn-ghost btn-sm" data-pp-close="obs">Cancel</button></div></form>` : ""}
      ${V.canAssess ? `<div class="spx-card spx-tools"><h3>${ic("plus")}Record a verified assessment</h3><div class="spx-seg" role="tablist"><button type="button" role="tab" aria-selected="true" data-pp-tab="video">Video assessment</button><button type="button" role="tab" aria-selected="false" data-pp-tab="mile">FLY milestone</button></div>
        <form class="spx-form" id="pp-video"><div class="spx-grid"><label class="spx-fl w2">Video file (MP4, WebM or MOV, up to 50 MB)<input type="file" name="file" accept="video/mp4,video/webm,video/quicktime" required></label><label class="spx-fl">Title<input name="title" required minlength="3" maxlength="120" placeholder="e.g. Class debate on plastic"></label><label class="spx-fl">Recorded on<input type="date" name="recordedAt"></label></div>
          <div class="spx-rub">${areas.map((a) => `<label class="spx-fl">${esc(a.short)}<select name="r_${a.id}">${opt(null)}</select></label>`).join("")}</div><p class="spx-mut">Rubric: ${P.framework.rubric.map((r, i) => `<b>${i + 1}</b> ${esc(r.split(":")[0])}`).join(" · ")}. Rate only the areas the video shows.</p>
          <label class="spx-fl">Feedback for the student<textarea name="feedback" required minlength="5" maxlength="1200" rows="2"></textarea></label><label class="spx-chk"><input type="checkbox" name="featured"> Feature in the showcase</label><div class="spx-fa"><button class="btn btn-acc btn-sm" style="--c:#DB2777">Save video assessment</button></div></form>
        <form class="spx-form" id="pp-mile" hidden><div class="spx-grid"><label class="spx-fl">Kind<select name="kind" required>${Object.entries(P.framework.milestoneKinds).map(([k, t]) => `<option value="${k}">${t}</option>`).join("")}</select></label><label class="spx-fl">Date<input type="date" name="date"></label><label class="spx-fl w2">Title<input name="title" required minlength="3" maxlength="140" placeholder="e.g. Pitched the candle venture at FLY demo day"></label><label class="spx-fl w2">Details (optional)<textarea name="detail" maxlength="600" rows="2"></textarea></label></div>
          <div class="spx-rub">${areas.map((a) => `<label class="spx-fl">${esc(a.short)}<select name="r_${a.id}">${opt(null)}</select></label>`).join("")}</div><p class="spx-mut">Rate areas only if the milestone was assessed; unrated milestones still appear on the journey.</p><div class="spx-fa"><button class="btn btn-acc btn-sm" style="--c:#EA580C">Save milestone</button></div></form></div>` : ""}`)}

    ${sec("pp-journey", "Journey timeline", "Every dated record, newest first.", P.timeline.length ? `<div class="spx-filt" role="group" aria-label="Filter the timeline"><button type="button" data-pp-tl="" aria-pressed="true">All</button>${Object.entries(TL).filter(([k]) => P.timeline.some((t) => t.type === k)).map(([k, [, t]]) => `<button type="button" data-pp-tl="${k}" aria-pressed="false">${t}</button>`).join("")}</div>
      <div class="spx-card spx-tlc"><ol class="spx-tl">${P.timeline.map((t, i) => { const [icon, , c] = TL[t.type]; const m = new Date(t.at).toLocaleDateString("en-IN", { month: "long", year: "numeric" }), prev = i && new Date(P.timeline[i - 1].at).toLocaleDateString("en-IN", { month: "long", year: "numeric" }); return `${m !== prev ? `<li class="mh${i >= TL_CAP ? " more" : ""}" data-t="*">${m}</li>` : ""}<li data-t="${t.type}" style="--c:${c}"${i >= TL_CAP ? ' class="more"' : ""}><span class="dot">${ic(icon)}</span><div><b>${esc(t.title)}</b><small>${esc(t.sub)}</small></div><time datetime="${esc(t.at)}">${day(t.at)}</time></li>`; }).join("")}</ol>${P.timeline.length > TL_CAP ? `<button type="button" class="spx-more" data-pp-more>View all ${P.timeline.length} records${ic("down")}</button>` : ""}</div>` : empty("clock", "The journey starts with the first lesson", "Lessons, assessments, videos, goals and milestones appear here as they happen."))}

    <p class="spx-foot">Updated ${new Date(P.generatedAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} from ${P.evidenceCount} records.</p></div>`;
  }
  function actionBtn(a, P) {
    if (!a) return "";
    const href = a.type === "lesson" ? `#/p/lesson/${encodeURIComponent(a.id)}` : a.type === "tasks" ? "#/p/assess" : a.type === "learn" ? "#/p/learn" : null;
    if (href && P.viewer.role === "student") return `<a class="spx-act" href="${href}">${esc(a.label)}${ic("arrow")}</a>`;
    const go = a.type === "area" ? `pp-a-${a.area || ""}` : a.type === "goal" ? "pp-goals" : a.type === "trend" ? "pp-progress" : a.type === "assess" ? (P.viewer.canAssess ? "pp-notes" : "pp-notes") : a.type === "lesson" || a.type === "tasks" || a.type === "learn" ? "pp-progress" : "pp-skills";
    const label = P.viewer.role !== "student" && ["lesson", "tasks", "learn"].includes(a.type) ? "See learning progress" : a.label;
    return `<button type="button" class="spx-act" data-pp-go="${go}"${a.type === "goal" && a.area ? ` data-area="${a.area}"` : ""}>${esc(label)}${ic("arrow")}</button>`;
  }
  /* the student's featured video, shown inside the skill profile with the levels it was assessed at */
  function featured(P, A) {
    const v = P.showcase.find((x) => x.featured) || P.showcase[0]; if (!v) return "";
    const lvl = (n) => esc(P.framework.rubric[n - 1].split(":")[0]);
    return `<figure class="spx-card spx-fv"><div class="spx-fv-m"><video controls playsinline preload="metadata" controlslist="nodownload noremoteplayback" disablepictureinpicture${v.poster ? ` poster="${esc(v.poster)}"` : ""} src="${esc(v.url)}" aria-label="${esc(v.title)}"></video></div>
      <figcaption class="spx-fv-b"><small class="spx-fv-k"><span>${ic("video")}</span>Video assessment</small><h3>${esc(v.title)}</h3><p class="spx-mut">${v.at ? `Recorded ${day(v.at)} · ` : ""}Assessed by ${esc(v.by)}</p>
        ${v.areas.length ? `<div class="spx-fv-l">${v.areas.map((a) => `<button type="button" class="spx-fv-r" data-pp-go="pp-a-${esc(a.id)}" style="--c:${A[a.id]?.colour || "#64748B"}">${ic(VIC[a.id] || am(a.id)[0], "ic ai")}<span>${esc(A[a.id]?.short || a.id)}</span>${meter(a.level)}<em>${lvl(a.level)}</em>${ic("arrow")}</button>`).join("")}</div>` : ""}
        ${v.feedback ? `<blockquote class="spx-fv-q"><span class="qm" aria-hidden="true">“</span><p>${esc(v.feedback)}</p><cite>${esc(v.by)}</cite></blockquote>` : ""}</figcaption></figure>`;
  }
  const skeleton = () => `<div class="spx-in spx-load" aria-busy="true" aria-label="Loading the Skill Passport"><div class="spx-hero sk"></div><div class="spx-skel"><i></i><i></i><i></i></div></div>`;

  /* ---------- behaviour ---------- */
  async function mount(host, o) {
    if (!host || host.dataset.ppOn === "1") return; host.dataset.ppOn = "1";
    const S = { P: null };
    const load = async (keep) => {
      if (!keep) host.innerHTML = skeleton();
      const r = await o.api("GET", `/passport${o.student ? `?student=${encodeURIComponent(o.student)}` : ""}`);
      if (!r.ok) { host.innerHTML = `<div class="spx-in">${empty("lock", "We couldn't open this passport", esc((r.data && r.data.message) || "Please check your connection and try again."))}<button type="button" class="btn btn-acc btn-sm spx-retry" data-pp-retry style="--c:#2563EB">Try again</button></div>`; return; }
      S.P = r.data; const sc = scroller(host), y = sc ? sc.scrollTop : scrollY; host.innerHTML = html(S.P, S); setTop(host); if (keep) { host.querySelectorAll(".rv").forEach((e) => e.classList.add("in")); if (sc) sc.scrollTop = y; else scrollTo({ top: y, behavior: "instant" }); } else reveal(host);
    };
    const toast = o.toast || ((m) => alert(m));
    const busy = (f, on) => { const b = f.querySelector("button:not([type=button])"); if (b) { b.disabled = on; b.classList.toggle("busy", on); } };
    host.addEventListener("click", async (e) => {
      const t = e.target.closest("[data-pp-go],[data-pp-more],[data-pp-trend],[data-pp-tl],[data-pp-goal],[data-pp-open],[data-pp-close],[data-pp-tab],[data-pp-feature],[data-pp-retry]"); if (!t) return;
      const d = t.dataset;
      if ("ppRetry" in d) return load();
      if ("ppMore" in d) { host.querySelector(".spx-tlc").classList.add("all"); t.remove(); return; }
      if (d.ppGo != null) { const el = host.querySelector("#" + d.ppGo); if (el) { if (el.tagName === "DETAILS") el.open = true; el.scrollIntoView({ behavior: reduce() ? "auto" : "smooth", block: "start" }); if (d.area) { const s = host.querySelector("#pp-goal select[name=area]"); if (s) s.value = d.area; host.querySelector("#pp-goal input[name=title]")?.focus({ preventScroll: true }); } } return; }
      if (d.ppTrend != null) { const a = S.P.areas.find((x) => x.id === d.ppTrend); host.querySelector(".spx-tchart").innerHTML = trend(S.P.trends.months, d.ppTrend, a ? a.colour : ""); host.querySelectorAll("[data-pp-trend]").forEach((b) => b.setAttribute("aria-pressed", String(b === t))); return; }
      if (d.ppTl != null) { host.querySelector(".spx-tlc")?.classList.toggle("all", !!d.ppTl || !host.querySelector("[data-pp-more]")); host.querySelectorAll("[data-pp-tl]").forEach((b) => b.setAttribute("aria-pressed", String(b === t))); host.querySelectorAll(".spx-tl li").forEach((li) => (li.hidden = d.ppTl && li.dataset.t !== d.ppTl && li.dataset.t !== "*")); host.querySelectorAll(".spx-tl li.mh").forEach((h) => { let n = h.nextElementSibling, any = false; while (n && !n.classList.contains("mh")) { if (!n.hidden) any = true; n = n.nextElementSibling; } h.hidden = !any; }); return; }
      if (d.ppOpen) { const f = host.querySelector("#pp-" + d.ppOpen); f.hidden = false; f.querySelector("input,textarea")?.focus(); return; }
      if (d.ppClose) { host.querySelector("#pp-" + d.ppClose).hidden = true; return; }
      if (d.ppTab) { host.querySelectorAll("[data-pp-tab]").forEach((b) => b.setAttribute("aria-selected", String(b === t))); host.querySelector("#pp-video").hidden = d.ppTab !== "video"; host.querySelector("#pp-mile").hidden = d.ppTab !== "mile"; return; }
      if (d.ppGoal) { t.disabled = true; const r = await o.api("POST", "/passport/goal/status", { id: d.ppGoal, status: d.s }); if (!r.ok) { t.disabled = false; return toast(r.data.message || "That didn't save."); } toast(d.s === "done" ? "Goal achieved. Well done!" : "Goal closed."); return load(true); }
      if (d.ppFeature) { const r = await o.api("POST", "/passport/video/feature", { id: d.ppFeature, featured: !!d.on }); if (!r.ok) return toast(r.data.message || "That didn't save."); return load(true); }
    });
    host.addEventListener("submit", async (e) => {
      const f = e.target; if (!f.id || !f.id.startsWith("pp-")) return; e.preventDefault(); e.stopPropagation(); const fd = new FormData(f), v = Object.fromEntries(fd), sid = S.P.student.id;
      const ratings = Object.fromEntries(S.P.areas.map((a) => [a.id, +(v["r_" + a.id] || v[a.id] || 0)]).filter(([, n]) => n));
      busy(f, true);
      try {
        let r;
        if (f.id === "pp-goal") r = await o.api("POST", "/passport/goal", { student: sid, title: v.title, area: v.area || null, target: v.target || null });
        else if (f.id === "pp-obs") r = await o.api("POST", "/passport/observation", { student: sid, ratings, note: v.note });
        else if (f.id === "pp-mile") r = await o.api("POST", "/passport/milestone", { student: sid, kind: v.kind, title: v.title, detail: v.detail, date: v.date || null, ratings });
        else if (f.id === "pp-video") {
          const file = fd.get("file"); if (!file || !file.size) { busy(f, false); return toast("Choose the video file first."); }
          if (!Object.keys(ratings).length) { busy(f, false); return toast("Rate at least one area on the rubric."); }
          const s = await o.api("POST", "/file/sign", { name: file.name, mime: file.type || "video/mp4", size: file.size }); if (!s.ok) { busy(f, false); return toast(s.data.message || "That video can't be added."); }
          const up = await fetch(s.data.upload.url, { method: s.data.upload.method, headers: s.data.upload.headers, body: file }).catch(() => null); if (!up || !up.ok) { busy(f, false); return toast("The video didn't upload. Check your connection and try again."); }
          r = await o.api("POST", "/passport/video", { student: sid, fileId: s.data.id, title: v.title, recordedAt: v.recordedAt || null, ratings, feedback: v.feedback, featured: !!v.featured });
        }
        if (!r.ok) { busy(f, false); return toast((r.data && r.data.message) || "That didn't save. Please try again."); }
        toast({ "pp-goal": "Goal added.", "pp-obs": r.data.replaced ? "This month's observation was updated." : "Observation saved. Thank you!", "pp-mile": "Milestone verified and added.", "pp-video": "Video assessment saved." }[f.id]);
        await load(true);
      } catch { busy(f, false); toast("Something went wrong. Please try again."); }
    });
    host.addEventListener("contextmenu", (e) => { if (e.target.closest("video")) e.preventDefault(); });
    await load();
  }
  /* the nearest scrolling ancestor (the phone layer scrolls inside .sx-lbody, the web page scrolls the window) */
  function scroller(el) { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowY; if ((o === "auto" || o === "scroll") && p.scrollHeight > p.clientHeight) return p; } return null; }
  /* keep the section bar just under whatever header is pinned at the top of the page */
  function setTop(host) {
    if (scroller(host)) { host.style.setProperty("--spx-top", "8px"); return; }
    let b = 0; document.querySelectorAll(".gbar, .lnav, .x-top, header").forEach((h) => { const cs = getComputedStyle(h); if ((cs.position === "sticky" || cs.position === "fixed") && cs.display !== "none") { const r = h.getBoundingClientRect(); if (r.top < 120 && r.bottom > b && r.bottom < 260) b = r.bottom; } });
    host.style.setProperty("--spx-top", Math.round(b + 10) + "px");
  }
  function reveal(host) {
    const els = host.querySelectorAll(".rv"); if (reduce() || !("IntersectionObserver" in window)) { els.forEach((e) => e.classList.add("in")); return; }
    const io = new IntersectionObserver((es) => es.forEach((x) => { if (x.isIntersecting) { x.target.classList.add("in"); count(x.target); io.unobserve(x.target); } }), { rootMargin: "0px 0px -8% 0px" });
    els.forEach((e) => io.observe(e));
  }
  /* numbers count up once, when their section first comes into view */
  function count(root) {
    root.querySelectorAll("[data-n]").forEach((el) => {
      const to = +el.dataset.n; if (!Number.isFinite(to)) return; const t0 = performance.now(), d = 900;
      const step = (t) => { const k = Math.min(1, (t - t0) / d), e = 1 - Math.pow(1 - k, 3); el.textContent = Math.round(to * e); if (k < 1) requestAnimationFrame(step); };
      el.textContent = "0"; requestAnimationFrame(step);
    });
  }
  window.SkilidoPassport = { mount };
})();
