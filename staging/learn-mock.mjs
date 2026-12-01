/* Staging only: a stand-in for the Skilido One learning service (supabase/functions/learn) so the signed-in Learn,
 * Ayati Academy and family pages can be designed and checked on localhost, where the live service refuses the origin.
 * Courses and lessons are read from supabase/seed_learn.sql; progress is a fixed sample. Nothing is sent anywhere.
 *   Open http://localhost:4421/staging/learn-mock?as=student|teacher|parent  (sets the mock token, then opens the site)
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
let SQL = ""; try { SQL = readFileSync(path.join(HERE, "..", "supabase", "seed_learn.sql"), "utf8"); } catch { /* the seed lives outside the published repo; without it the mock has no courses */ }
const MIN = 60_000, DAY = 864e5;

// tiny reader for the seed's value tuples: 'text', numbers, null, array['a','b']::text[]
function tuple(s) {
  const out = []; let i = 0;
  const ws = () => { while (/[\s,]/.test(s[i])) i++; };
  while (i < s.length) {
    ws(); if (i >= s.length) break;
    if (s[i] === "'") { let v = ""; i++; for (;;) { if (s[i] === "'" && s[i + 1] === "'") { v += "'"; i += 2; } else if (s[i] === "'") { i++; break; } else v += s[i++]; } out.push(v); }
    else if (s.startsWith("array[", i)) { const j = s.indexOf("]", i); out.push(tuple(s.slice(i + 6, j))); i = j + 1; }
    else { const m = /^[^,]+/.exec(s.slice(i)); const t = m[0].trim(); out.push(t === "null" ? null : isNaN(+t) ? t : +t); i += m[0].length; }
    const c = s.indexOf(",", i); if (s.slice(i).startsWith("::")) i = c < 0 ? s.length : c;
  }
  return out;
}
const rows = (table) => SQL.split("\n").filter((l) => l.startsWith(`insert into public.${table} (`)).map((l) => {
  const cols = /\(([^)]*)\) values \(/.exec(l)[1].split(","), body = l.slice(l.indexOf(") values (") + 10, l.lastIndexOf(") on conflict"));
  const v = tuple(body); return Object.fromEntries(cols.map((c, k) => [c, v[k]]));
});
const COURSES = rows("lr_course"), LESSONS = rows("lr_lesson").map((l) => ({ ...l, steps: JSON.parse(l.steps) }));
const gradeName = (g) => (g === -1 ? "LKG" : g === 0 ? "UKG" : `Grade ${g}`);
const LEVELS = [[0.9, 5, "Expert"], [0.7, 4, "Advanced"], [0.5, 3, "Skilled"], [0.3, 2, "Developing"], [0, 1, "Beginner"]];

const PEOPLE = {
  student: { id: "m-aarav", name: "Aarav Sharma", role: "student", grade: 5, stage: "LEAP", email: "aarav@mock", goals: ["Speak with confidence"], school: "Skilido Demo School", done: { "leap-1": 99, "leap-2": 11 }, started: { "leap-2": 3 }, acc: [1, 0.8, 0.9, 0.6, 1, 0.75] },
  diya: { id: "m-diya", name: "Diya Sharma", role: "student", grade: 1, stage: "3L", done: { "3l-3": 4 }, started: { "3l-3": 2 }, acc: [1, 1, 0.8, 0.9] },
  teacher: { id: "m-lakshmi", name: "Ms. Lakshmi Rao", role: "teacher", grade: null, stage: "Skill Champion", email: "lakshmi@mock", school: "Skilido Demo School", done: { "ayati-1": 99, "ayati-2": 4, "ayati-3": 1 }, started: { "ayati-2": 2 }, acc: [1, 0.9, 0.8, 1, 0.7] },
  parent: { id: "m-neha", name: "Neha Sharma", role: "parent", grade: null, stage: "Family", email: "neha@mock" },
};
const sess = (u) => {
  const t = (d, h) => new Date(Date.now() + d * DAY + h * 36e5).toISOString();
  const S = u.role === "teacher"
    ? [["Rhythmic transitions: live practice", "Lakshmi Rao, Ayati facilitator", t(0, -0.05), 45, true, ["Communication", "Leadership"], true],
       ["Questioning that makes children think", "Dr. Anil Menon", t(2, 3), 60, false, ["Critical Thinking"], false],
       ["Assessing with the five-level rubric", "Ayati Academy", t(5, 1), 45, true, ["Assessment"], false],
       ["Story-led classrooms", "Meera Iyer", t(-6, 0), 45, false, ["Communication"], true]]
    : [["Picking the best problem", "Ms. Priya, LEAP coach", t(0, 0.2), 40, false, ["Critical Thinking"], false],
       ["Meet a young founder", "FLY founders club", t(3, 2), 30, false, ["Communication"], false],
       ["Pitch practice with friends", "Ms. Priya", t(-4, 0), 40, false, ["Communication"], true]];
  return S.map(([title, host, startsAt, minutes, mandatory, competencies, attended], i) => {
    const start = new Date(startsAt).getTime(), end = start + minutes * MIN, now = Date.now();
    return { id: `s${i}`, title, host, about: "A live session inside Skilido.", objectives: [], startsAt, minutes, mandatory, competencies, status: "scheduled", phase: now > end ? "past" : now >= start - 10 * MIN ? "live" : "upcoming", registered: attended || i === 1, attended: attended && now > end, rating: null, recording: now > end ? "#recording" : null, materials: [] };
  });
};
function state(u) {
  let k = 0;
  const cs = COURSES.filter((c) => c.audience === u.role).sort((a, b) => a.sort - b.sort).map((c) => {
    const n = u.done?.[c.id] || 0, st = u.started?.[c.id];
    const ls = LESSONS.filter((l) => l.course_id === c.id).sort((a, b) => a.sort - b.sort).map((l, i) => {
      const done = i < n, started = !done && i === n && st != null, acc = done ? u.acc[k++ % u.acc.length] : null;
      return { id: l.id, course_id: l.course_id, unit: l.unit, title: l.title, outcome: l.outcome, minutes: l.minutes, competencies: l.competencies, sort: l.sort, state: done ? "done" : started ? "started" : "new", position: started ? st : 0, accuracy: acc, completedAt: done ? new Date(Date.now() - (n - i) * 1.6 * DAY).toISOString() : null };
    });
    const done = ls.filter((l) => l.state === "done").length;
    return { ...c, mine: u.role === "teacher" || u.grade == null || (c.min_grade <= u.grade && u.grade <= c.max_grade), lessons: ls, done, total: ls.length, pct: ls.length ? Math.round(done / ls.length * 100) : 0 };
  });
  const scope = cs.filter((c) => c.mine || c.done > 0), all = scope.flatMap((c) => c.lessons), names = [...new Set(all.flatMap((l) => l.competencies))];
  const skills = names.map((n) => { const ls = all.filter((l) => l.competencies.includes(n)), dn = ls.filter((l) => l.state === "done"), acc = dn.filter((l) => l.accuracy != null); const a = acc.length ? acc.reduce((x, l) => x + l.accuracy, 0) / acc.length : 1; const value = ls.length ? dn.length / ls.length * (0.6 + 0.4 * a) : 0; const lv = LEVELS.find((x) => value >= x[0]); return { name: n, value: +value.toFixed(2), level: lv[1], label: lv[2], lessonsDone: dn.length, lessonsTotal: ls.length, accuracy: acc.length ? Math.round(a * 100) : null }; }).sort((a, b) => b.value - a.value);
  const t = (d) => new Date(Date.now() + d * DAY).toISOString();
  const assignments = (u.role === "teacher"
    ? [["Plan a five-minute story warm-up", "Write the plan for one warm-up you will use this week.", t(2), "upcoming"], ["Reflect on a transition", "What changed when you used a rhythmic cue?", t(-3), "evaluated", 9, "Thoughtful and specific. Try the cue with a quieter group next."], ["Observation notes", "Share three notes from a peer's class.", t(-1), "overdue"]]
    : [["My hobby and my dream", "Write 3 or 4 sentences about one hobby you love and one dream.", t(-4), "evaluated", 8, "Lovely, clear writing."], ["Five whys at home", "Ask why five times about one small problem at home.", t(3), "draft"], ["Interview a shopkeeper", "Ask two questions about what customers need.", t(6), "upcoming"]]
  ).map(([title, brief, dueAt, status, score, feedback], i) => ({ id: `a${i}`, title, brief, dueAt, maxScore: 10, allowResubmit: true, courseId: cs[0]?.id, status, body: status === "evaluated" ? "My answer." : "", savedAt: null, submittedAt: status === "evaluated" ? t(-4) : null, attempts: status === "evaluated" ? 1 : 0, score: score ?? null, feedback: feedback ?? null }));
  const L = all.filter((l) => l.state !== "done"), sug = [];
  const s1 = all.find((l) => l.state === "started"); if (s1) sug.push({ kind: "lesson", id: s1.id, title: s1.title, why: `You stopped at step ${s1.position + 1}. Pick up where you left off.` });
  L.filter((l) => l.state === "new").slice(0, 2).forEach((l) => sug.push({ kind: "lesson", id: l.id, title: l.title, why: `Next in ${cs.find((c) => c.id === l.course_id).title}.` }));
  const ss = sess(u), up = ss.find((x) => x.phase === "upcoming"); if (up) sug.push({ kind: "session", id: up.id, title: up.title, why: "An upcoming live session for you." });
  const certs = cs.filter((c) => c.total && c.pct === 100).map((c, i) => ({ courseId: c.id, number: `SK-${c.id.toUpperCase()}-00${i + 1}`, issuedAt: t(-8), title: c.title }));
  return { me: { id: u.id, name: u.name, role: u.role, mobile: null, grade: u.grade, stage: u.stage, email: u.email, interests: [], goals: u.goals || [], guardianName: u.role === "student" ? "Neha Sharma" : null, school: u.school || null, demo: true }, courses: cs, skills, assignments, sessions: ss, certificates: certs, notifications: [{ id: "n1", body: "Your teacher gave feedback on your task.", link: "assignments", read: false, at: t(-1) }], suggestions: sug, serverTime: new Date().toISOString() };
}
function family() {
  return [PEOPLE.student, PEOPLE.diya].map((k) => { const st = state(k), done = st.courses.flatMap((c) => c.lessons).filter((l) => l.state === "done");
    return { id: k.id, name: k.name, first: k.name.split(" ")[0], grade: k.grade, gradeName: gradeName(k.grade), school: "Skilido Demo School", cls: "Skilido Demo Class", demoPin: null, lessonsDone: done.length, certificates: st.certificates.length, courses: st.courses.filter((c) => c.mine).map((c) => ({ title: c.title, pct: c.pct, colour: c.colour, done: c.done, total: c.total })), next: st.suggestions.find((x) => x.kind === "lesson") ?? null, skills: st.skills.filter((x) => x.lessonsDone > 0).slice(0, 4).map((x) => ({ name: x.name, level: x.level, label: x.label })), tasksDue: st.assignments.filter((a) => ["upcoming", "draft", "overdue"].includes(a.status)).length, lastActive: done.map((l) => l.completedAt).sort().pop() ?? null }; });
}
const pub = (s) => s.t === "quiz" ? { t: s.t, q: s.q, o: s.o } : s.t === "scenario" ? { t: s.t, q: s.q, o: s.o.map((x) => x[0]) } : s.t === "sort" ? { t: s.t, q: s.q, buckets: s.buckets, items: s.items.map((x, k) => ({ id: k, text: x[0] })) } : s.t === "order" ? { t: s.t, q: s.q, items: s.items.map((x, k) => ({ id: k, text: x })) } : s.t === "match" ? { t: s.t, q: s.q, left: s.pairs.map((p, k) => ({ id: k, text: p[0] })), right: s.pairs.map((p) => p[1]) } : s;

export function handle(req, res, url, send) {
  const tok = req.headers["x-sk-learn"] || "", who = { "mock-student": "student", "mock-teacher": "teacher", "mock-parent": "parent" }[tok];
  const p = url.pathname.replace(/^\/staging\/learn/, ""), key = `${req.method} ${p}`;
  if (key === "GET /demo/accounts") return send(res, 200, { accounts: [] });
  if (!who) return send(res, 401, { error: "signed_out", message: "Signed out." });
  const u = PEOPLE[who];
  if (key === "GET /state") return send(res, 200, state(u));
  if (key === "GET /family") return send(res, 200, { children: family() });
  if (key === "GET /lesson") { const l = LESSONS.find((x) => x.id === url.searchParams.get("id")); if (!l) return send(res, 404, { message: "Not found" }); const c = COURSES.find((x) => x.id === l.course_id); return send(res, 200, { id: l.id, title: l.title, outcome: l.outcome, minutes: l.minutes, course: { id: c.id, title: c.title, colour: c.colour }, steps: l.steps.map(pub), position: 0, answers: [], completedAt: null }); }
  return send(res, 200, { ok: true, correct: true });
}
