// Personal settings: each person reaches only their own, locked details stay locked, and alerts follow their choices.
import { after, test } from "node:test"; import assert from "node:assert/strict";
import { Hono } from "hono";
import { world, day, call, client, refused, type Person } from "./help.ts";
import { act, listen, loadMe, mayAlert, notify, categoryOf, TOPICS, type Send } from "../server/ctx.ts";
import { whoIs, duties, startSession } from "../server/people.ts";
import { personalRoutes, mySettings, nextDue } from "../server/personal.ts";
import { runJobs } from "../server/jobs.ts";
import { Fail, setClock } from "../server/util.ts";

process.env.HQ_STRICT = "1";
after(() => setClock(null));
const w = await world("2026-09-15");
const { fellow1, fellow2, dileep } = w.who;
/** The routes on their own, behind the same sign-in, so this file holds whether or not api.ts has mounted them yet. */
const app = new Hono<any>().basePath("/api");
app.onError((e, c) => (e instanceof Fail ? c.json({ error: e.message, field: e.field }, e.status as any) : (console.error(e), c.json({ error: "broke" }, 500))));
app.use("*", async (c, next) => { const me = await whoIs(w.db, (c.req.header("cookie") || "").replace(/^hq=/, "")); if (!me) return c.json({ error: "Please sign in." }, 401); c.set("me", me); if (c.req.header("x-real")) c.set("real", me); await next(); });
const get = (p: string, f: any) => app.get(p, async (c) => c.json((await f(c.get("me"), c)) ?? null)), post = (p: string, f: any) => app.post(p, async (c) => { const b = await c.req.json().catch(() => ({})); return c.json((await act(w.db, c.get("me"), (x) => f(x, b, c))) ?? { ok: true }); });
personalRoutes(w.db, get, post, app);
const go = async (who: Person, method: string, path: string, body?: any, h: Record<string, string> = {}) => call(app as any, method, path, body, { cookie: who.cookie, ...h });
const ok = async (who: Person, path: string, body?: any) => { const r = await go(who, body === undefined ? "GET" : "POST", path, body); assert.equal(r.status, 200, `${path}: ${JSON.stringify(r.body)}`); return r.body; };
const sends: Send[] = []; listen((_t, _p, s) => sends.push(...s));
const pushed = (who: Person) => sends.filter((s) => s.event === "push" && s.to.includes(who.id)).map((s) => s.data.title);
const at = (d: string, time: string) => setClock(() => Date.parse(`${d}T${time}:00+05:30`));
const tell = async (who: Person, text: string, o: any = {}) => act(w.db, (await loadMe(w.db, dileep.id))!, (c) => notify(c, who.id, text, o));
const seen = async (who: Person, text: string) => !!(await w.db.one("select 1 from notification where person_id=$1 and text=$2", [who.id, text]));

test("Signed out, nothing is reached", async () => { assert.equal((await call(app as any, "GET", "/me/settings")).status, 401); });

test("One person cannot read or change another's settings, routine or reminders", async () => {
  await ok(fellow1, "/me/settings", { work: { days: [1, 2, 3], from: "09:00", to: "17:00" }, alerts: { off: ["team"] } });
  await ok(fellow1, "/me/routine", { text: "Private call list", cadence: "day" }); await ok(fellow1, "/me/reminder", { text: "Private reminder", when: "2026-09-20T10:00", repeat: "none" });
  const a = await ok(fellow1, "/me/settings"), b = await ok(fellow2, `/me/settings?id=${fellow1.id}&person_id=${fellow1.id}`);
  assert.equal(a.routine.length, 1); assert.equal(a.reminders.length, 1);
  assert.deepEqual([b.routine, b.reminders, b.work, b.alerts], [[], [], {}, {}]); assert.doesNotMatch(JSON.stringify(b), /Private/);
  const rid = a.routine[0].id, mid = a.reminders[0].id;
  for (const who of [fellow2, dileep]) for (const [path, body] of [[`/me/routine/${rid}`, { text: "Taken over", cadence: "day" }], [`/me/routine/${rid}`, { remove: true }], [`/me/reminder/${mid}`, { done: true }], [`/me/reminder/${mid}`, { remove: true }]] as const) refused((await go(who, "POST", path, body)), path);
  await ok(fellow2, "/me/settings", { person_id: fellow1.id, work: { days: [5], from: "10:00", to: "18:00" } });
  await ok(fellow2, "/me/routine", { person_id: fellow1.id, own: false, text: "Mine only", cadence: "day" });
  const after_ = await ok(fellow1, "/me/settings"); assert.deepEqual(after_.work, { days: [1, 2, 3], from: "09:00", to: "17:00" }); assert.deepEqual(after_.routine.map((r: any) => r.text), ["Private call list"]); assert.equal(after_.reminders.length, 1);
  assert.equal((await w.db.one("select count(*)::int n from responsibility where person_id=$1 and own and text='Mine only'", [fellow2.id]))!.n, 1);
});

test("Heads and admins cannot see or edit a private routine; looking at someone's screens hides it", async () => {
  const rid = (await ok(fellow1, "/me/settings")).routine[0].id, head = (await loadMe(w.db, dileep.id))!;
  refused(await dileep.try("PATCH", `/duty/${rid}`, { text: "Changed by a manager", cadence: "day" }), "a manager editing a private routine");
  refused(await dileep.try("PATCH", `/duty/${rid}`, { remove: true }), "a manager removing a private routine");
  refused(await dileep.try("POST", `/duty/${rid}/tick`, { done: true }), "ticking another's routine");
  assert.doesNotMatch(JSON.stringify(await dileep.get(`/person/${fellow1.id}`)), /Private call list/);
  assert.doesNotMatch(JSON.stringify(await duties(w.db, fellow1.id, head.heads)), /Private call list/);
  const view = await go(fellow1, "GET", "/me/settings", undefined, { "x-real": "1" });
  assert.deepEqual([view.body.routine, view.body.reminders, view.body.locked.salary_month], [[], [], null]); assert.doesNotMatch(JSON.stringify(view.body), /Private/);
  assert.match(JSON.stringify((await ok(fellow1, "/me/settings")).duties), /Private call list/);
});

test("Locked details are refused or ignored for an ordinary employee", async () => {
  const was = async () => ({ p: await w.db.one("select name, title, depts, manager_id, employee_code, super_admin, joined_on, status from person where id=$1", [fellow1.id]), pay: (await w.db.one("select salary_month from person_private where person_id=$1", [fellow1.id]))?.salary_month ?? null, heads: await w.db.q("select code, head_id from department order by code") });
  const before = await was(), sneak = { title: "CEO", name: "Someone Else", depts: ["LEAD", "FIN"], salary_month: 99999999, super_admin: true, joined_on: "2001-01-01", employee_code: "X1", role: "admin" };
  await ok(fellow1, "/me/settings", { ...sneak, work: { days: [1], from: "09:00", to: "10:00", ...sneak }, alerts: { ...sneak }, dept: { ...sneak } });
  await ok(fellow1, "/me/routine", { ...sneak, text: "Extra", cadence: "day" });
  await fellow1.post("/me/details", { ...sneak, phone: "9876543210" });
  refused(await fellow1.try("PATCH", `/people/${fellow1.id}`, sneak), "editing own person record");
  refused(await fellow1.try("POST", `/people/${fellow1.id}/pay`, { salary_month: 99999999 }), "setting own pay");
  refused(await fellow1.try("POST", "/heads/SALES", { person_id: fellow1.id }), "making oneself head");
  assert.deepEqual(await was(), before);
  assert.doesNotMatch(JSON.stringify(await w.db.one("select work, alerts, dept from person_pref where person_id=$1", [fellow1.id])), /CEO|salary|super_admin/);
});

test("Settings values are checked", async () => {
  for (const [path, body] of [["/me/settings", { work: { from: "18:00", to: "09:00" } }], ["/me/settings", { work: { from: "25:00", to: "26:00" } }], ["/me/settings", { alerts: { quiet: { from: "10:00" } } }], ["/me/settings", { dept: { home: "/w/FIN" } }],
    ["/me/routine", { text: "", cadence: "day" }], ["/me/routine", { text: "x", cadence: "year" }], ["/me/routine", { text: "x", cadence: "day", remind: true }], ["/me/routine", { text: "x", cadence: "week", at_time: "10:00", remind: true }], ["/me/reminder", { text: "x", when: "2020-01-01T10:00" }], ["/me/reminder", { text: "x", when: "2026-10-01T10:00", href: "//evil.example" }], ["/me/ask-change", { words: "a" }]] as const) refused(await go(fellow1, "POST", path, body), JSON.stringify(body));
  await ok(fellow1, "/me/settings", { alerts: { off: ["approval", "due", "nonsense"] } }); assert.deepEqual((await ok(fellow1, "/me/settings")).alerts.off, ["due"]);
});

test("Daily items are left out on days not chosen", async () => {
  await ok(fellow2, "/me/routine", { text: "Mondays and Fridays", cadence: "day", days: [1, 5] });   // 15 Sep 2026 is a Tuesday
  const names = async () => (await ok(fellow2, "/me/settings")).duties.map((d: any) => d.text);
  assert.ok(!(await names()).includes("Mondays and Fridays")); day("2026-09-18"); assert.ok((await names()).includes("Mondays and Fridays")); day("2026-09-15");
  assert.equal((await ok(fellow2, "/me/settings")).routine.filter((r: any) => r.text === "Mondays and Fridays").length, 1, "still listed in Settings");
});

test("A muted alert still appears in HQ; approvals and must-confirm announcements always alert", async () => {
  at("2026-09-15", "23:30"); await ok(fellow1, "/me/settings", { alerts: { off: ["team", "announcement"], quiet: { from: "22:00", to: "07:00" } } }); sends.length = 0;
  await tell(fellow1, "Muted team note"); await tell(fellow1, "Also needs you: Purchase", { href: "/requests", level: "act" });
  const note = (needs_ack: boolean) => w.db.one("insert into announcement(title,body,created_by,needs_ack,publish_at,stage) values('A','B',$1,$2,now(),'published') returning id", [dileep.id, needs_ack]);
  await tell(fellow1, "Must read", { href: `/announcements/${(await note(true))!.id}` }); await tell(fellow1, "Just news", { href: `/announcements/${(await note(false))!.id}` });
  assert.ok(await seen(fellow1, "Muted team note")); assert.ok(await seen(fellow1, "Just news"));
  assert.deepEqual(pushed(fellow1), ["Also needs you: Purchase", "Must read"]);
  at("2026-09-16", "12:00"); sends.length = 0; await ok(fellow1, "/me/settings", { alerts: { off: [], quiet: { from: "22:00", to: "07:00" } } }); await tell(fellow1, "Daytime note"); assert.deepEqual(pushed(fellow1), ["Daytime note"]);
  day("2026-09-15");
});

test("Department subjects mute only their own notices", async () => {
  await ok(fellow1, "/me/settings", { alerts: {}, dept: { off: ["SALES.followups", "FIN.bills"], home: "/w/SALES" } });
  const s = await ok(fellow1, "/me/settings"); assert.deepEqual(s.dept, { off: ["SALES.followups"], home: "/w/SALES" }); assert.deepEqual(s.topics.map((t: any) => t.id), ["SALES.followups", "SALES.leads"]);
  sends.length = 0; await tell(fellow1, "No next step for a week: X", { href: "?r=deal:1", level: "act", key: "quiet:1" }); await tell(fellow1, "Lead for you: Y", { href: "?r=lead:2", level: "act" });
  assert.deepEqual(pushed(fellow1), ["Lead for you: Y"]); assert.ok(await seen(fellow1, "No next step for a week: X"));
  assert.equal(categoryOf({ text: "Reorder Kit: 2 left", href: "/w/LOGI/stock", level: "warn", key: "low:1" }, ["LOGI"]).topic, "LOGI.stock");
  assert.equal(Object.keys(TOPICS).length, 8);
  assert.equal(mayAlert({ alerts: { quiet: { from: "13:00", to: "14:00" } } }, "team", "13:30"), false); assert.equal(mayAlert({ alerts: { quiet: { from: "13:00", to: "14:00" } } }, "approval", "13:30"), true);
});

test("Chat alerts follow the same choices", async () => {
  const chat = (await w.db.one("select id from chat where kind='company'"))?.id || (await (async () => { const { syncChats } = await import("../server/chat.ts"); await w.hq((c) => syncChats(c)); return (await w.db.one("select id from chat where kind='company'"))!.id; })());
  await w.hq((c) => import("../server/chat.ts").then((m) => m.syncChats(c)));
  await ok(fellow2, "/me/settings", { alerts: { off: ["chat"] } }); await ok(fellow1, "/me/settings", { alerts: {} }); sends.length = 0;
  await dileep.post(`/chat/${chat}`, { body: "Good morning all", tag: crypto.randomUUID() });
  const to = sends.filter((s) => s.event === "push").flatMap((s) => s.to); assert.ok(to.includes(fellow1.id)); assert.ok(!to.includes(fellow2.id));
  assert.ok(sends.some((s) => s.event === "chat" && s.to.includes(fellow2.id)), "the message itself still arrives");
});

test("A reminder is sent once, and once for each repeat", async () => {
  await w.db.q("delete from reminder"); await ok(fellow1, "/me/reminder", { text: "Send report", when: "2026-09-16T09:00", repeat: "none" }); await ok(fellow1, "/me/reminder", { text: "Stand up", when: "2026-09-16T09:00", repeat: "day" });
  const count = async (t: string) => (await w.db.one("select count(*)::int n from notification where person_id=$1 and text=$2", [fellow1.id, t]))!.n;
  at("2026-09-16", "08:55"); await runJobs(w.db); assert.equal(await count("Send report"), 0);
  at("2026-09-16", "09:05"); await runJobs(w.db); await runJobs(w.db); assert.deepEqual([await count("Send report"), await count("Stand up")], [1, 1]);
  at("2026-09-17", "09:05"); await runJobs(w.db); await runJobs(w.db); assert.deepEqual([await count("Send report"), await count("Stand up")], [1, 2]);
  at("2026-09-21", "12:00"); await runJobs(w.db); assert.equal(await count("Stand up"), 3, "missed days are told once, not once each");
  assert.deepEqual((await ok(fellow1, "/me/settings")).reminders.map((r: any) => [r.text, new Date(r.due_at).toISOString()]), [["Stand up", "2026-09-22T03:30:00.000Z"]]);
  day("2026-09-15");
});

test("A monthly reminder on the 31st keeps to month end and returns to the 31st", async () => {
  const d = (s: string) => new Date(`${s}T10:00:00+05:30`), step = (from: string) => nextDue(d(from), "month", 31, d(from)).toISOString();
  assert.equal(step("2027-01-31"), d("2027-02-28").toISOString()); assert.equal(step("2027-02-28"), d("2027-03-31").toISOString()); assert.equal(step("2027-03-31"), d("2027-04-30").toISOString()); assert.equal(step("2028-01-31"), d("2028-02-29").toISOString());
  at("2027-01-01", "09:00"); await w.db.q("delete from reminder"); await ok(fellow1, "/me/reminder", { text: "Close the month", when: "2027-01-31T10:00", repeat: "month" });
  at("2027-01-31", "10:05"); await runJobs(w.db); at("2027-02-28", "10:05"); await runJobs(w.db);
  assert.equal(new Date((await ok(fellow1, "/me/settings")).reminders[0].due_at).toISOString(), d("2027-03-31").toISOString());
  day("2026-09-15");
});

test("A routine time is sent once on its day, and not after it is ticked", async () => {
  await w.db.q("delete from responsibility where own");
  await ok(fellow1, "/me/routine", { text: "Morning calls", cadence: "day", at_time: "09:30", days: [3], remind: true }); await ok(fellow1, "/me/routine", { text: "Done early", cadence: "day", at_time: "09:30", remind: true });
  await fellow1.post(`/duty/${(await w.db.one("select id from responsibility where text='Done early'"))!.id}/tick`, { done: true });
  const count = async (t: string) => (await w.db.one("select count(*)::int n from notification where person_id=$1 and text=$2", [fellow1.id, t]))!.n;
  at("2026-09-15", "09:35"); await runJobs(w.db); assert.equal(await count("Morning calls"), 0, "a Tuesday");
  at("2026-09-16", "09:35"); await runJobs(w.db); await runJobs(w.db); assert.equal(await count("Morning calls"), 1); assert.equal(await count("Done early"), 1, "a new day, not yet ticked");
  at("2026-09-23", "14:00"); await runJobs(w.db); assert.equal(await count("Morning calls"), 1, "not hours late");
  day("2026-09-15");
});

test("Personal hours change nothing in attendance", async () => {
  const snap = () => w.db.q("select * from attendance where person_id=$1 order by on_date", [fellow2.id]), a = await snap(), day_ = await w.db.one("select value from setting where key='work_day'");
  await ok(fellow2, "/me/settings", { work: { days: [6, 7], from: "22:00", to: "23:00" } });
  assert.deepEqual(await snap(), a); assert.deepEqual(await w.db.one("select value from setting where key='work_day'"), day_);
});

test("Working hours are shown to the head and HR only; asking HR changes nothing", async () => {
  assert.equal((await ok(dileep, `/schedule/${fellow2.id}`)).work.from, "22:00"); assert.equal((await ok(w.who.hrstaff, `/schedule/${w.who.hrstaff.id}`)).work.from, undefined);
  refused(await go(fellow1, "GET", `/schedule/${fellow2.id}`)); refused(await go(w.who.mkt, "GET", `/schedule/${fellow2.id}`));
  const before = await w.db.one("select name, title from person where id=$1", [fellow1.id]);
  await ok(fellow1, "/me/ask-change", { words: "My title should read Senior Fellow" });
  assert.deepEqual(await w.db.one("select name, title from person where id=$1", [fellow1.id]), before);
  const hr = (await w.db.one("select coalesce((select head_id from department where code='HR'),(select head_id from department where code='LEAD')) id"))!.id;
  assert.ok(await w.db.one("select 1 from notification where person_id=$1 and text like '%asks to change their details' and detail like '%Senior Fellow%'", [hr]));
  assert.ok(await w.db.one("select 1 from audit where actor_id=$1 and action='asked HR to change their details'", [fellow1.id]));
});

test("Nobody ordinary changes their own sign-in email, and it stays one person's", async () => {
  const email = async (id: string) => (await w.db.one("select email, username from person where id=$1", [id]))!;
  await dileep.patch(`/people/${fellow1.id}`, { email: "farah@skilido.com" }); await dileep.patch(`/people/${fellow2.id}`, { email: "gopal@skilido.com" });
  // Changing an address signs that person out, so they sign in again.
  const again = async (who: Person) => client(w.app, who.id, await startSession(w.db, who.id)), farah = await again(fellow1);
  const was = await email(fellow1.id), move = { email: "someone.else@skilido.com", username: "someone" };
  await ok(farah, "/me/settings", { ...move, work: { days: [1], ...move } }); await farah.post("/me/details", { ...move, phone: "9876543210" });
  refused(await farah.try("PATCH", `/people/${fellow1.id}`, move), "an employee changing their own email");
  await dileep.post("/heads/HR", { person_id: w.who.hrstaff.id }); await dileep.patch(`/people/${w.who.hrstaff.id}`, { email: "hema@skilido.com" });
  const hr = await again(w.who.hrstaff);
  refused(await hr.try("PATCH", `/people/${hr.id}`, { email: "sales.admin@skilido.com" }), "HR changing their own email");
  refused(await hr.try("PATCH", `/people/${fellow1.id}`, move), "HR moving someone else's email");
  await hr.patch(`/people/${hr.id}`, { email: "hema@skilido.com", title: "Head of HR" });   // saving the rest of their record still works
  for (const taken of ["gopal@skilido.com", " GOPAL@Skilido.com "]) refused(await dileep.try("PATCH", `/people/${fellow1.id}`, { email: taken }), "an email someone else uses");
  refused(await hr.try("POST", "/people", { name: "Copy Cat", depts: ["SALES"], email: "Gopal@skilido.com" }), "a new person with a used email");
  assert.deepEqual(await email(fellow1.id), was); assert.equal((await email(hr.id)).email, "hema@skilido.com");
});
