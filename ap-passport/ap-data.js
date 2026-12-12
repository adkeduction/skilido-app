/* AP Student Passport · student records for the page.
 * These are made-up learners (no real child's data). Each one is turned into the same payload shape the live
 * Skill Passport receives from GET /passport, so the page shows the real design with the real calculation rules:
 *   area score = weighted blend of sources, missing evidence = "Not assessed yet", never zero.
 *   window.APData = { students: [{ id, name, ... }], api(method, path) } */
(() => {
  const AREAS = [
    { id: "communication", name: "Communication & Presentation", short: "Communication", colour: "#2563EB", about: "Explains ideas clearly, speaks with confidence and presents to an audience." },
    { id: "creativity", name: "Creativity & Innovation", short: "Creativity", colour: "#E11D74", about: "Comes up with original ideas and builds on them in new ways." },
    { id: "thinking", name: "Critical Thinking & Problem-Solving", short: "Thinking", colour: "#F59E0B", about: "Asks good questions, weighs evidence and works through problems step by step." },
    { id: "leadership", name: "Leadership & Collaboration", short: "Leadership", colour: "#16A34A", about: "Works well with others, takes responsibility and manages feelings." },
    { id: "enterprise", name: "Entrepreneurship", short: "Enterprise", colour: "#EA580C", about: "Spots problems worth solving, plans a venture and understands money." },
  ];
  const LEVELS = [[90, 5, "Mastery"], [70, 4, "Advancing"], [50, 3, "Developing"], [30, 2, "Emerging"], [0, 1, "Beginning"]];
  const FRAMEWORK = {
    weights: { teacher: 1, video: 1, fly: 0.8, practice: 0.5, home: 0.5 },
    sources: { teacher: "Teacher-marked work", video: "Video assessment", fly: "FLY milestone", practice: "Lesson practice", home: "Parent observation" },
    levels: LEVELS.map(([min, n, name]) => ({ min, n, name })),
    rubric: ["Beginning: needs help to start", "Emerging: does it with support", "Developing: does it on their own sometimes", "Advancing: does it well and consistently", "Mastery: does it independently and helps others"],
    homeCriteria: {},
    milestoneKinds: { idea: "Idea", pitch: "Pitch", mentorship: "Mentorship", funding: "Funding", achievement: "Achievement" },
  };
  const levelOf = (s) => { if (s == null) return null; const l = LEVELS.find((x) => s >= x[0]); return { n: l[1], name: l[2] }; };
  const DAY = 864e5, now = Date.now();
  const agoNow = (d) => new Date(now - d * DAY).toISOString();
  const mkey = (back) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - back); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };

  /* what each learner is: scores per area (null = not assessed), the month the evidence began, and the story around it */
  const SPEC = [
    { id: "vanda", name: "N. Vanda Sree", first: "Vanda", grade: "Grade 9", cls: null, school: "Bapatla", district: "Bapatla", start: 9, scores: { communication: 64, creativity: 71, thinking: 83, leadership: 66, enterprise: 58 }, lessons: [36, 48], acc: 88, work: [82, 12], tasks: [79, 8], weeks: 10, streak: 6, certs: 3, live: 9,
      fly: [["idea", "Idea: a pen stand", 33, "Mrs. Neha"], ["mentorship", "Mentoring call on pricing and costs", 0, "Skilido mentor", Date.UTC(2026, 11, 22, 5, 0)]],
      win: ["video", "Video assessment", "Video assessed by Mrs. Neha: Communication and Enterprise", 6], vid: "Mrs. Neha", video: ["../assets/passport/vanda-sree.mp4?v=2", "../assets/passport/vanda-sree.jpg?v=2", "Video assessment"], latest: ["Entrepreneurial thinking", "Marked 91 of 100 by Mrs. Neha", 4],
      notes: [["Finds a second method for every problem and checks her own answers.", "Mrs. Neha", "Maths reasoning task", 4, 91]],
      home: [["Parent", { thinking: 5, enterprise: 3 }, "Tries to fix things at home before asking for help.", 0]] },
    { id: "keerthi", name: "Sai Keerthi", grade: "Grade 9", cls: "9 A", school: "ZP High School, Tirupati", district: "Tirupati", start: 10, scores: { communication: 86, creativity: 78, thinking: 72, leadership: 81, enterprise: 69 }, lessons: [41, 48], acc: 84, work: [88, 14], tasks: [86, 9], weeks: 11, streak: 9, certs: 4, live: 12,
      fly: [["pitch", "Pitched a rainwater-harvest kit to the district panel", 20, "Ms. Radhika"], ["idea", "Idea: low-cost seed-sprouting kit for school gardens", 74, "Skilido mentor"], ["achievement", "Won the Tirupati district Young Innovators round", 40, "Skilido team"]],
      win: null, vid: false,
      notes: [["Speaks with real confidence now and answers questions without notes.", "Ms. Radhika", "Public speaking task", 6, 90], ["Led her group's survey and shared the work fairly.", "Mr. Suresh", "Group project", 31, 84]],
      home: [["Parent", { communication: 5, creativity: 4, leadership: 4 }, "Explains her school day in detail every evening.", 1]] },
    { id: "prasanna", name: "Lakshmi Prasanna", grade: "Grade 10", cls: "10 A", school: "Govt. Girls High School, Visakhapatnam", district: "Visakhapatnam", start: 11, scores: { communication: 74, creativity: 92, thinking: 76, leadership: 70, enterprise: 80 }, lessons: [46, 48], acc: 90, work: [90, 16], tasks: [88, 10], weeks: 12, streak: 12, certs: 6, live: 15,
      fly: [["funding", "Raised ₹12,000 seed funding for a handloom tote bag line", 15, "Skilido team"], ["pitch", "Pitched the tote bag brand at the regional FLY demo day", 28, "Ms. Latha"], ["achievement", "Regional FLY demo day finalist", 26, "Skilido team"], ["idea", "Idea: upcycled fishing-net bags", 90, "Ms. Latha"]],
      win: ["fly", "Seed funding raised", "₹12,000 for the handloom tote bag line, verified by the Skilido team", 15], vid: false,
      notes: [["Original in every task. Her designs come with a plan to make and sell them.", "Ms. Latha", "Design brief", 9, 94]],
      home: [["Parent", { creativity: 5, enterprise: 4 }, "Makes something new almost every weekend.", 1]] },
    { id: "charan", name: "Venkata Charan", grade: "Grade 7", cls: "7 C", school: "ZP High School, Guntur", district: "Guntur", start: 7, scores: { communication: 58, creativity: 62, thinking: 66, leadership: 78, enterprise: null }, lessons: [28, 48], acc: 76, work: [74, 9], tasks: [72, 6], weeks: 9, streak: 4, certs: 2, live: 7,
      fly: [["achievement", "Captain of the winning class quiz team", 22, "Mr. Prasad"]],
      win: ["certificate", "Teamwork certificate", "Earned after the school clean-up project", 11], vid: false,
      notes: [["Natural team captain. Next step is speaking up in front of the whole class.", "Mr. Prasad", "Class project", 11, 78]],
      home: [] },
    { id: "anjali", name: "Anjali Devi", grade: "Grade 6", cls: "6 A", school: "MPUP School, Chittoor", district: "Chittoor", start: 4, scores: { communication: 52, creativity: 68, thinking: null, leadership: null, enterprise: null }, lessons: [17, 48], acc: 72, work: [66, 4], tasks: [64, 3], weeks: 6, streak: 3, certs: 1, live: 4,
      fly: [], win: ["lesson", "Story-telling lesson", "Finished first try with a strong ending", 5], vid: false,
      notes: [["Draws and writes beautifully. Starting to share her ideas aloud.", "Ms. Bhavani", "Story task", 8, 70]],
      home: [] },
    { id: "rahul", name: "Rahul Teja", grade: "Grade 9", cls: "9 B", school: "Govt. High School, Kurnool", district: "Kurnool", start: 8, scores: { communication: 70, creativity: 66, thinking: 74, leadership: 62, enterprise: 76 }, lessons: [33, 48], acc: 81, work: [80, 11], tasks: [78, 7], weeks: 9, streak: 5, certs: 3, live: 8,
      fly: [["idea", "Idea: groundnut oil mini-press for small farmers", 48, "Mr. Naveen"], ["mentorship", "Business plan review with a local entrepreneur", 24, "Skilido mentor"], ["pitch", "Pitched the mini-press at the school fair", 12, "Mr. Naveen"]],
      win: ["fly", "Business plan reviewed", "A local entrepreneur gave feedback on costs and pricing", 24], vid: false,
      notes: [["Thinks like an owner: always asks what it costs and who will buy.", "Mr. Naveen", "Enterprise task", 13, 82]],
      home: [["Parent", { enterprise: 4, thinking: 4 }, "Keeps a notebook of what he earns helping at the shop.", 1]] },
  ];

  function build(s) {
    const ago = agoNow;
    /* a milestone may carry a fixed date; one still in the future is "upcoming": shown, but not counted or verified */
    const flyAll = s.fly.map(([k, t, d, by, fixed]) => ({ k, t, by, at: fixed ? new Date(fixed).toISOString() : ago(d) })).map((f) => ({ ...f, upcoming: new Date(f.at) > now }));
    const flyDone = flyAll.filter((f) => !f.upcoming);
    const ids = AREAS.map((a) => a.id), assessed = ids.filter((i) => s.scores[i] != null);
    const areas = AREAS.map((a) => {
      const sc = s.scores[a.id];
      if (sc == null) return { ...a, score: null, level: null, status: "not_assessed", confidence: null, evidence: 0, sources: [], last: null };
      const t = Math.min(100, sc + 2), p = Math.max(0, sc - 4), n = 3 + ((sc + a.id.length) % 4);
      return { ...a, score: sc, level: levelOf(sc), status: "established", confidence: "verified", evidence: n + 2, last: ago(3 + (sc % 17)),
        sources: [{ source: "teacher", n: Math.ceil(n / 2) + 1, avg: t, weight: 1 }, { source: "practice", n: n, avg: p, weight: 0.5 }] };
    });
    const mean = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);
    const overall = { score: mean(assessed.map((i) => s.scores[i])), assessed: assessed.length, of: AREAS.length };
    overall.level = levelOf(overall.score);
    /* trend: a steady climb from the month evidence began; months before it show nothing */
    const months = [];
    for (let m = 11; m >= 0; m--) {
      const since = s.start - m; // months since the evidence began
      if (since < 0) { months.push({ month: mkey(m), overall: null, areas: {}, added: 0 }); continue; }
      const f = (since + 1) / (s.start + 1), part = Object.fromEntries(assessed.map((i) => { const final = s.scores[i], base = Math.max(24, final - 30); return [i, Math.round(base + (final - base) * Math.pow(f, 0.8))]; }));
      months.push({ month: mkey(m), overall: mean(Object.values(part)), areas: part, added: 2 + (since % 3) });
    }
    const y = new Date().getFullYear();
    const years = [{ year: y, overall: overall.score, evidence: months.reduce((x, m) => x + (m.added || 0), 0) + 9 }];
    const tl = [];
    const push = (type, d, title, sub) => tl.push({ type, at: ago(d), title, sub });
    flyDone.forEach((f) => tl.push({ type: "fly", at: f.at, title: f.t, sub: `${FRAMEWORK.milestoneKinds[f.k]} verified by ${f.by || "the Skilido team"}` }));
    s.notes.forEach(([, by, t, d, sc]) => push("assessment", d, t, `Marked ${sc} of 100 by ${by}`));
    s.win && s.win[3] != null && push(s.win[0] === "fly" ? "fly" : s.win[0] === "certificate" ? "certificate" : s.win[0] === "video" ? "video" : s.win[0] === "assessment" ? "assessment" : "lesson", s.win[3], s.win[1], s.win[2]);
    [["lesson", 2, "Finished: Telling a story in three parts", "First-try score 90"], ["lesson", 9, "Finished: Money, saving and spending", "First-try score 80"], ["lesson", 17, "Finished: Asking better questions", "First-try score 85"], ["certificate", 36, "Certificate: Communication Foundations", "Earned for finishing the course"], ["lesson", 52, "Finished: Working as a team", "First-try score 75"]].forEach(([t, d, a, b]) => push(t, d, a, b));
    tl.sort((a, b) => new Date(b.at) - new Date(a.at));
    const fly = { counts: Object.fromEntries(Object.keys(FRAMEWORK.milestoneKinds).map((k) => [k, flyDone.filter((f) => f.k === k).length])), items: flyAll.map((f) => ({ kind: f.k, kindName: FRAMEWORK.milestoneKinds[f.k], title: f.t, at: f.at, by: f.by, upcoming: f.upcoming, detail: "" })).sort((a, b) => new Date(b.at) - new Date(a.at)) };
    const sorted = assessed.map((i) => areas.find((a) => a.id === i)).sort((a, b) => b.score - a.score), weak = sorted[sorted.length - 1], missing = areas.filter((a) => a.score == null);
    const insights = [];
    if (sorted[0]) insights.push({ kind: "strength", title: `${sorted[0].short} is a strength`, why: `${sorted[0].score}/100 (${sorted[0].level.name}) from ${sorted[0].evidence} records, including teacher assessments.`, action: { type: "area", id: sorted[0].id, label: "See the evidence" } });
    if (weak && weak !== sorted[0]) insights.push({ kind: "improve", title: `Build ${weak.short.toLowerCase()} next`, why: `Lowest assessed area at ${weak.score}/100 (${weak.level.name}).`, action: { type: "area", id: weak.id, label: "See the evidence" } });
    missing.slice(0, 2).forEach((a) => insights.push({ kind: "missing", title: `${a.short}: not assessed yet`, why: "There is no record for this area yet. That is not a low score: it simply hasn't been measured.", action: { type: "assess", area: a.id, label: "Record an assessment" } }));
    const mm = months.filter((m) => m.overall != null), up = mm.length > 1 ? mm[mm.length - 1].overall - mm[Math.max(0, mm.length - 4)].overall : 0;
    if (up >= 3) insights.push({ kind: "trend", title: `Up ${up} points`, why: `Overall rose from ${mm[Math.max(0, mm.length - 4)].overall} to ${mm[mm.length - 1].overall} over the last few months.`, action: { type: "trend", label: "See the trend" } });
    const showcase = s.vid ? [{ id: "v-" + s.id, sample: true, ...(s.video ? { url: s.video[0], poster: s.video[1] } : {}), title: s.video ? s.video[2] : "Product pitch", by: s.vid, at: ago(6), featured: true, score: null, areas: [{ id: "communication", level: Math.round(s.scores.communication / 20) }, { id: "enterprise", level: Math.round((s.scores.enterprise ?? 60) / 20) }], feedback: "A clear opening and a confident close. She knew who would buy it and why. Next: slow down and pause after the price.", kind: "review", tall: true }] : [];
    const courses = [["Communication Foundations", "#2563EB", Math.min(12, Math.round(s.lessons[0] / 4))], ["Money and Enterprise", "#EA580C", Math.min(10, Math.round(s.lessons[0] / 5))], ["Creative Thinking", "#DB2777", Math.min(8, Math.round(s.lessons[0] / 6))]];
    const totals = [12, 10, 8];
    return {
      student: { id: s.id, name: s.name, first: s.first || s.name.split(" ")[0], grade: s.grade, cls: s.cls, school: s.school, stage: null, since: ago(300), demo: true },
      viewer: { role: "admin", canAssess: false, canObserve: false, canGoal: false },
      overall, areas, showcase, fly, consistency: { weeks: s.weeks, streak: s.streak }, trends: { months, years },
      learning: { lessonsDone: s.lessons[0], lessonsTotal: s.lessons[1], accuracy: s.acc, assignments: { avg: s.tasks[0], marked: s.tasks[1], due: 0 }, classwork: { avg: s.work[0], marked: s.work[1] }, courses: courses.map(([title, colour, done], i) => ({ title, colour, done, total: totals[i], pct: Math.round(done / totals[i] * 100) })), certificates: Array.from({ length: s.certs }, (_, i) => ({ id: i })), sessionsAttended: s.live },
      teacherNotes: s.notes.map(([text, by, title, d, score]) => ({ text, by, title, at: ago(d), score })),
      parentNotes: s.home.map(([by, ratings, note, back]) => ({ by, ratings, note, period: mkey(back) })),
      latestWin: s.latest ? { title: s.latest[0], sub: s.latest[1], at: ago(s.latest[2]) } : null,
      goals: { items: [], active: 0 }, timeline: tl, insights: insights.slice(0, 6), framework: FRAMEWORK,
      evidenceCount: areas.reduce((x, a) => x + a.evidence, 0) + flyDone.length + s.notes.length, generatedAt: new Date().toISOString(),
    };
  }

  const students = SPEC.map((s) => { const P = build(s); return { id: s.id, name: s.name, grade: s.grade, school: s.school, district: s.district, overall: P.overall, areas: P.areas, payload: P }; });
  const api = async (method, path) => {
    const id = new URLSearchParams(path.split("?")[1] || "").get("student"), s = students.find((x) => x.id === id) || students[0];
    return { ok: true, data: s.payload };
  };
  window.APData = { students, api };
})();
