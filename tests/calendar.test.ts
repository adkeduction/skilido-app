// The service calendar: years that follow each other until changed, who may change them, the spreadsheet both ways, and bringing planned schools up to date.
import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { pdf, refused, world, type Person, type World } from "./help.ts"; import { setClock } from "../server/util.ts"; import { calendarTick, makePlan } from "../server/delivery.ts";

let w: World, W: World["who"], marigold = "", tulip = "";
before(async () => { w = await world("2026-12-27"); W = w.who; marigold = await addSchool("Marigold", ["3L Dramatics"], "active", "2026-08-01"); await W.ops.post("/delivery/plan", { school_id: marigold }); });
after(async () => { setClock(null); await w.db.close(); });

async function addSchool(name: string, products: string[], stage: "to_activate" | "active", starts: string) {
  const id = await w.id("insert into school(key,name,city,stage,cs_id) values($1,$2,'Guntur','onboarding',(select head_id from department where code='OPS')) returning id", [`T-${name}`, name]);
  for (const p of products) await w.db.q("insert into service(key,title,school_id,product_id,students,starts_on,ends_on,stage,owner_id) select $1,$2,$3,id,100,$4::date,$4::date+365,$5,(select head_id from department where code='OPS') from product where name=$2", [`S-${name}-${p}`, p, id, starts, stage]);
  return id;
}
const get = (year: number, who: Person = W.ops) => who.get(`/ops/calendar?year=${year}`);
const rowOf = (cal: any, title: string) => cal.rows.find((r: any) => r.title === title);
const changed = (rows: any[], title: string, o: object) => rows.map((r) => (r.title === title ? { ...r, ...o } : r));
const save = async (year: number, f: (rows: any[]) => any[], o: object = {}) => { const c = await get(year); return W.ops.post("/ops/calendar", { year, rev: c.rev, rows: f(c.rows), ...o }); };
const work = (title: string, o: object = {}) => ({ code: null, service: "Skilido Spotlight", title, dept: "OPS", programme: "Every programme", from: 9, to: 9, monthly: false, day: null, step: "delivery", proof: true, after: null, ...o });
const everyRow = () => w.db.q("select id, title, dept, owner_id, service, step, stage, planned_on::text due, starts_on::text begins, after_id, moved from delivery order by id");
const writes = async () => ({ ...(await w.db.one("select (select count(*) from service_year) y, (select count(*) from delivery_template) t, (select coalesce(sum(n),0) from counter) n, (select count(*) from audit) a"))! });

/** The file as the screen writes it: every cell quoted, and one that looks like a formula starts with an apostrophe. */
const asCsv = (s: { head: string[]; rows: string[][] }) => "\ufeff" + [s.head, ...s.rows].map((r) => r.map((t) => `"${(/^[=+\-@\t]/.test(t) ? "'" + t : t).replace(/"/g, '""')}"`).join(",")).join("\r\n");
const zip = (files: Record<string, string>) => { const parts: Buffer[] = [], dir: Buffer[] = []; let at = 0; for (const [name, text] of Object.entries(files)) { const src = Buffer.from(text), n = Buffer.from(name), h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50); h.writeUInt32LE(src.length, 18); h.writeUInt32LE(src.length, 22); h.writeUInt16LE(n.length, 26); const d = Buffer.alloc(46); d.writeUInt32LE(0x02014b50); d.writeUInt32LE(src.length, 20); d.writeUInt32LE(src.length, 24); d.writeUInt16LE(n.length, 28); d.writeUInt32LE(at, 42); parts.push(h, n, src); dir.push(d, n); at += 30 + n.length + src.length; } const c = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50); e.writeUInt16LE(dir.length / 2, 8); e.writeUInt16LE(dir.length / 2, 10); e.writeUInt32LE(c.length, 12); e.writeUInt32LE(at, 16); return Buffer.concat([...parts, c, e]); };
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const xlsx = (g: (string | number)[][]) => zip({ "xl/worksheets/sheet1.xml": `<worksheet><sheetData>${g.map((r, i) => `<row r="${i + 1}">${r.map((v, j) => { const ref = `${String.fromCharCode(65 + j)}${i + 1}`; return v === "" ? "" : typeof v === "number" ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t>${esc(v)}</t></is></c>`; }).join("")}</row>`).join("")}</sheetData></worksheet>` });
const upload = async (year: number, file: string | Buffer, who: Person = W.ops) => { const r = await w.app.request(`/api/ops/calendar/read?year=${year}`, { method: "POST", headers: { "x-hq": "1", cookie: who.cookie }, body: file as any }); return { status: r.status, body: (await r.json()) as any }; };
const read = async (year: number, file: string | Buffer) => { const r = await upload(year, file); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };

test("Next year shows this year's rows until it is changed, and changing it leaves this year and every school's work alone", async () => {
  const now = await get(2026), next = await get(2027);
  assert.equal(now.label, "2026–27"); assert.deepEqual(now.years.map((y: any) => y.year), [2026, 2027]);
  assert.equal(now.own, true, "planning a school copies the year it is planned for"); assert.equal(next.own, false); assert.equal(next.rev, 0); assert.deepEqual(next.rows, now.rows);
  assert.equal(now.rows.length, 42); assert.equal(now.planned, 1); assert.equal(next.planned, 0); assert.equal(now.behind, false); assert.equal((await W.ops.get("/ops/calendar")).year, 2026);
  assert.deepEqual(now.programmes.slice(0, 3), ["Every programme", "3L", "LEAP"]); assert.ok(now.depts.some((d: any) => d.code === "LND"));

  await save(2026, (rows) => changed(rows, "Set up app access for teachers and parents", { title: "Switch on the app" }));
  assert.ok(rowOf(await get(2027), "Switch on the app"), "next year follows this year");
  const thisYear = await get(2026), works = await everyRow();
  const r = await save(2027, (rows) => [...changed(rows, "LEAP pitch", { from: 6, to: 6 }), work("Sports day", { from: 6, to: 6 })]);
  assert.deepEqual(r, { rev: 1, changed: 1, added: 1, removed: 0 });
  const after = await get(2027);
  assert.equal(after.own, true); assert.equal(after.rev, 1); assert.equal(after.behind, false, "no school is planned for it"); assert.equal(rowOf(after, "LEAP pitch").from, 6); assert.match(rowOf(after, "Sports day").code, /^W-\d+$/);
  assert.deepEqual((await get(2026)).rows, thisYear.rows); assert.deepEqual(await everyRow(), works);
  await save(2026, (rows) => changed(rows, "Switch on the app", { title: "Set up app access for teachers and parents" }));
  assert.ok(rowOf(await get(2027), "Switch on the app"), "once next year has its own copy it no longer follows");
});

test("Looking at the calendar, the steps, the work or the sign-offs writes nothing", async () => {
  const before = await writes();
  for (const path of ["/ops/calendar", "/ops/calendar?year=2025", "/ops/calendar?year=2040", "/ops/overview", "/ops/work", "/ops/steps", "/ops/signoff", `/ops/signoff/${marigold}`]) await W.ops.get(path);
  assert.deepEqual(await writes(), before);
});

test("A save that changes nothing writes nothing", async () => {
  const before = await writes(), next = await get(2027);
  assert.deepEqual(await save(2027, (rows) => rows), { rev: next.rev, changed: 0, added: 0, removed: 0 });
  assert.deepEqual(await writes(), before);
});

test("Only the CEO and the Head of Operations change the calendar, ended years are closed and an old copy is refused", async () => {
  const c = await get(2026), body = { year: 2026, rev: c.rev, rows: c.rows }, file = asCsv(c.sheet);
  for (const who of [W.opsstaff, W.stores, W.fellow1]) {
    for (const [path, b] of [["/ops/calendar", body], ["/ops/calendar/apply", { year: 2026 }], ["/ops/calendar/auto", { on: true }]] as [string, any][]) assert.equal((await who.try("POST", path, b)).status, 403, path);
    assert.equal((await upload(2026, file, who)).status, 403);
  }
  assert.equal((await W.opsstaff.get("/ops/calendar")).can.manage, false); assert.equal((await W.stores.get("/ops/calendar")).can.manage, false); refused(await W.fellow1.try("GET", "/ops/calendar"));
  assert.equal(c.can.manage, true); assert.equal((await W.dileep.get("/ops/calendar")).can.manage, true);
  for (const year of [2025, 2028]) { refused(await W.ops.try("POST", "/ops/calendar", { ...body, year })); refused(await W.ops.try("POST", "/ops/calendar/apply", { year })); assert.equal((await upload(year, file)).status, 400); }
  const stale = await W.ops.try("POST", "/ops/calendar", { ...body, rev: c.rev - 1 }); assert.equal(stale.status, 409); assert.equal(stale.body.error, "Someone else changed this calendar. Look at it again, then make your change.");
  const none = await W.ops.try("POST", "/ops/calendar", { ...body, rows: [] }); assert.equal(none.body.error, "Keep at least one piece of work in the calendar.");
  await W.ops.post("/ops/calendar/auto", { on: true }); assert.equal((await get(2026)).auto, true); await W.ops.post("/ops/calendar/auto", { on: false }); assert.equal((await get(2026)).auto, false);
});

test("The download reads back as all the same, as CSV and as Excel with full months and date numbers", async () => {
  await save(2027, (rows) => [...rows, work("=Sum of the year", { after: "Sports day" }), work("-Spring clean", { from: -1, to: -1, proof: false })]);
  const c = await get(2027);
  assert.equal(c.sheet.name, "skilido-calendar-2027-28"); assert.deepEqual(c.sheet.head, ["Service", "Work", "Department", "From month", "To month", "Every month", "Days after go-live", "Programme", "Shows in", "Needs proof", "Waits for", "Ref"]);
  assert.equal(c.sheet.rows.length, c.rows.length);
  const same = (r: any) => { assert.deepEqual(r.counts, { same: c.rows.length, changed: 0, new: 0, missing: 0, problems: 0 }, JSON.stringify(r.rows.filter((x: any) => x.status !== "same" || x.problem))); assert.equal(r.rev, c.rev); return r; };
  const back = same(await read(2027, asCsv(c.sheet)));
  assert.equal(back.rows[0].line, 2); assert.ok(back.rows.some((x: any) => x.title === "=Sum of the year" && x.after === "Sports day"));
  assert.deepEqual(await W.ops.post("/ops/calendar", { year: 2027, rev: back.rev, rows: back.rows }), { rev: c.rev, changed: 0, added: 0, removed: 0 }, "what was read saves as nothing to change");

  const serial = (month: number) => (Date.UTC(month < 4 ? 2028 : 2027, month, 1) - Date.UTC(1899, 11, 30)) / 864e5;
  const NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"], cell = (t: string, k: number) => {
    if (!t || (k !== 3 && k !== 4)) return t;
    const n = NAMES.indexOf(t); return k === 3 ? `${t} ${n < 4 ? 2028 : 2027}` : serial(n);
  };
  same(await read(2027, xlsx([["Calendar for 2027-28"], c.sheet.head, ...c.sheet.rows.map((r: string[]) => r.map(cell))])));
});

test("An upload says what changed, what is new and what is missing", async () => {
  const c = await get(2027), s = c.sheet, at = (title: string) => s.rows.findIndex((r: string[]) => r[1] === title);
  const rows = s.rows.map((r: string[]) => [...r]).filter((r: string[]) => r[1] !== "Family mission");
  const edit = (title: string, col: number, v: string) => { rows.find((r: string[]) => r[1] === title)![col] = v; };
  edit("LEAP theme 1", 2, "l&d"); edit("LEAP Sales Day", 3, "mar"); edit("LEAP Sales Day", 4, "Mar"); edit("Open Spotlight registrations", 1, "Open the Spotlight forms"); edit("First parent update", 6, "35"); edit("Sports day", 2, "Logistics");
  rows.push(["", "Science fair", "tech", "August", "", "", "", "3l", "", "", "", ""]);
  const r = await read(2027, asCsv({ head: s.head, rows }));
  assert.deepEqual(r.counts, { same: c.rows.length - 5, changed: 4, new: 1, missing: 1, problems: 0 }, JSON.stringify(r.rows.filter((x: any) => x.status !== "same")));
  const of = (title: string) => r.rows.find((x: any) => x.title === title);
  assert.deepEqual(of("LEAP Sales Day").changes, ["February → March"]); assert.deepEqual(of("First parent update").changes, ["28 days after go-live → 35 days after go-live"]);
  assert.deepEqual(of("Open the Spotlight forms").changes, ["Open Spotlight registrations → Open the Spotlight forms"]); assert.deepEqual(of("Sports day").changes, ["Operations → Logistics & Inventory"]);
  assert.equal(of("LEAP theme 1").status, "same"); assert.equal(of("Run the Spotlight school round").status, "same", "renaming what it waits for is not a change to it");
  assert.deepEqual([of("Science fair").dept, of("Science fair").programme, of("Science fair").from, of("Science fair").to, of("Science fair").proof, of("Science fair").service], ["TECH", "3L", 2, 2, true, rows.at(-2)![0]]);
  assert.equal(r.missing[0].title, "Family mission"); assert.ok(at("Family mission") >= 0);
});

test("Each thing wrong with a row is said in the same words, and a problem row saves nothing", async () => {
  const head = ["Service", "Work", "Department", "From month", "To month", "Every month", "Days after go-live", "Programme", "Shows in", "Needs proof", "Waits for", "Ref"];
  const row = (o: Record<number, string>) => { const r = ["Sports", "", "OPS", "June", "", "", "", "", "", "", "", ""]; for (const [k, v] of Object.entries(o)) r[+k] = v; return r; };
  const wanted: [string[], string][] = [
    [row({ 0: "", 1: "First" }), "Add the service this belongs to."],
    [row({ 1: "", 2: "OPS" }), "Add a name for this work."],
    [row({ 1: "a", 2: "Sport" }), "“Sport” is not a department."],
    [row({ 1: "b", 2: "" }), "Choose a department."],
    [row({ 1: "c", 3: "Spring" }), "“Spring” is not a month. Use May to April."],
    [row({ 1: "d", 3: "" }), "Choose a month, or days after go-live."],
    [row({ 1: "e", 6: "10" }), "Use a month or days after go-live, not both."],
    [row({ 1: "f", 3: "July", 4: "May" }), "It ends before it starts. The school year runs from May to April."],
    [row({ 1: "g", 3: "", 6: "400" }), "Days after go-live must be a whole number from 0 to 365."],
    [row({ 1: "h", 7: "Robotics" }), "“Robotics” is not a programme HQ knows."],
    [row({ 1: "i", 5: "often" }), "Write Yes or No under Every month."],
    [row({ 1: "j", 9: "maybe" }), "Write Yes or No under Needs proof."],
    [row({ 1: "k", 8: "Support" }), "Shows in must be Service delivery or Reviews."],
    [row({ 1: "Twice" }), ""],
    [row({ 1: "TWICE" }), "Another row has the same name. Give each piece of work its own name."],
    [row({ 1: "l", 10: "Nowhere" }), "“Nowhere” is not in this calendar, so this can't wait for it."],
    [row({ 1: "Loop one", 10: "Loop two" }), "This waits for itself, directly or through other work."],
    [row({ 1: "Loop two", 10: "loop one" }), "This waits for itself, directly or through other work."],
    [row({ 1: "Itself", 10: "Itself" }), "This waits for itself, directly or through other work."],
  ];
  const r = await read(2027, asCsv({ head, rows: wanted.map((x) => x[0]) }));
  assert.deepEqual(r.rows.map((x: any) => x.problem), wanted.map((x) => x[1])); assert.equal(r.counts.problems, wanted.length - 1); assert.deepEqual(r.rows.map((x: any) => x.line), wanted.map((_, i) => i + 2));

  const c = await get(2027), before = await writes(), no = await W.ops.try("POST", "/ops/calendar", { year: 2027, rev: c.rev, rows: [...c.rows, work("Fine"), work("Bad", { dept: "Sport" })] });
  assert.equal(no.status, 400); assert.equal(no.body.error, "Bad: “Sport” is not a department."); assert.equal(no.body.field, `rows.${c.rows.length + 1}`);
  assert.equal((await W.ops.try("POST", "/ops/calendar", { year: 2027, rev: c.rev, rows: [work("")] })).body.error, "Row 1: Add a name for this work.");
  assert.deepEqual((await get(2027)).rows, c.rows); assert.deepEqual(await writes(), before);
});

test("A repeated Ref counts once, a missing column keeps what is there, and files HQ can't use say so", async () => {
  const c = await get(2027), one = c.sheet.rows.find((r: string[]) => r[1] === "3L performance 1")!;
  const twice = await read(2027, asCsv({ head: c.sheet.head, rows: [one, one.map((v: string, i: number) => (i === 1 ? "3L performance copy" : v))] }));
  assert.equal(twice.rows[0].status, "same"); assert.equal(twice.rows[1].status, "new"); assert.equal(twice.rows[1].code, null);
  const short = await read(2027, asCsv({ head: ["Task", "Department", "Month"], rows: [["3L performance 1", "lnd", "November"], ["Brand new", "Learning", "Jan"]] }));
  assert.equal(short.rows[0].status, "changed"); assert.deepEqual(short.rows[0].changes, ["October → November"]); assert.equal(short.rows[0].programme, "3L"); assert.equal(short.rows[0].service, "Classroom implementation");
  assert.equal(short.rows[1].service, "Classroom implementation", "a new row takes the service above"); assert.equal(short.rows[1].programme, "Every programme"); assert.equal(short.rows[1].proof, true);
  const says = async (file: string | Buffer, words: string) => { const r = await upload(2027, file); assert.equal(r.status, 400); assert.equal(r.body.error, words); assert.equal(r.body.field, "format"); };
  await says("", "That file is empty.");
  await says("%PDF-1.4\n%%EOF", "HQ can't read a PDF. Download the calendar, change it in Excel and upload that file.");
  await says("Name,When\nx,June\n", "HQ couldn't find the Work and Department columns. Download the calendar and use that file.");
  await says("Work,Department\nx,OPS\n", "HQ couldn't find the From month column. Download the calendar and use that file.");
  await says("Work,Department,From month\n", "There is no work in that file.");
  await says("Work,Department,From month\n" + Array.from({ length: 201 }, (_, i) => `w${i},OPS,June`).join("\n"), "Keep the calendar to 200 pieces of work.");
});

test("Keeping what a file left out brings it back; not keeping it removes it, and nothing is left waiting for it", async () => {
  const c = await get(2027), without = c.rows.filter((r: any) => !["Family mission", "Present the annual impact report"].includes(r.title));
  assert.deepEqual(await W.ops.post("/ops/calendar", { year: 2027, rev: c.rev, rows: without, keep_missing: true }), { rev: c.rev, changed: 0, added: 0, removed: 0 });
  const r = await W.ops.post("/ops/calendar", { year: 2027, rev: c.rev, rows: without }); assert.deepEqual([r.removed, r.changed], [2, 1], "the renewal no longer waits");
  const gone = await get(2027); assert.equal(rowOf(gone, "Family mission"), undefined); assert.equal(rowOf(gone, "Renewal sign-off with 10% advance").after, null);
  const back = await save(2027, (rows) => [...rows, c.rows.find((x: any) => x.title === "Present the annual impact report")]);
  assert.equal(back.added, 1); assert.equal((await w.db.one("select point from delivery_template where year=2027 and title='Present the annual impact report' and active"))!.point, "report", "an old code coming back keeps what it meant");
});

test("Updating plans changes only work not started, keeps what was moved by hand, sets no date in the past and does nothing the second time", async () => {
  const s = marigold, row = async (title: string) => (await w.db.one("select *, planned_on::text due from delivery where school_id=$1 and title=$2", [s, title]))!;
  const hand = await row("Year-end leadership review"), owned = await row("Record leadership and teacher feedback");
  await W.ops.post(`/delivery/${hand.id}`, { planned_on: "2027-04-12" }); await W.ops.post(`/delivery/${owned.id}`, { owner_id: W.opsstaff.id });
  assert.equal((await row("Year-end leadership review")).moved, true); assert.equal((await row("Deliver Student Kits and Skill Champion Kits")).moved, true, "a catch-up date counts as moved");
  await W.ops.post(`/delivery/${(await row("3L Championship")).id}`, { stage: "done", files: [await pdf(w, W.ops)] });
  await W.ops.post(`/delivery/${(await row("Agree next year's grades, levels and calendar")).id}`, { stage: "doing" });
  await W.ops.post(`/delivery/${(await row("Success stories and admission assets")).id}`, { note: "Photos collected" });
  const kits = await row("Deliver Student Kits and Skill Champion Kits"), passport = await row("Issue every child's Skill Passport");
  // an earlier test renamed something and renamed it back, so there is a calendar to bring up to date but nothing to change in the work
  assert.equal((await get(2026)).behind, true);
  assert.deepEqual(await W.ops.post("/ops/calendar/apply", { year: 2026 }), { schools: 0, changed: 0, added: 0, removed: 0 }); assert.equal((await get(2026)).behind, false);

  await save(2026, (rows) => {
    let out = rows.filter((r) => !["3L Championship", "3L Talent Carnival", "Success stories and admission assets"].includes(r.title));
    const set = (title: string, o: object) => { out = changed(out, title, o); };
    set("3L performance 2", { from: 8, to: 8 });
    set("Issue every child's Skill Passport", { from: 1, to: 1 });
    set("Year-end leadership review", { title: "Year-end review meeting", from: 9, to: 9 });
    set("Record leadership and teacher feedback", { dept: "LND" });
    set("Quarter 3 leadership review", { dept: "TECH" });
    set("Agree next year's grades, levels and calendar", { title: "Agree next year" });
    set("Deliver Student Kits and Skill Champion Kits", { from: 1, to: 1, dept: "LND" });
    set("Family mission", { to: 8 });
    return [...out, work("Sports day"), work("Sports day photos", { from: 9, to: 10, after: "Sports day" })];
  });
  const behind = await get(2026); assert.equal(behind.behind, true); assert.equal(behind.planned, 1);

  const r = await W.ops.post("/ops/calendar/apply", { year: 2026 });
  assert.equal(r.schools, 1); assert.equal(r.added, 2); assert.equal(r.removed, 3, "the carnival, the success stories and March's family mission");
  assert.equal((await row("3L performance 2")).due, "2027-02-28");
  assert.equal((await row("Issue every child's Skill Passport")).due, passport.due, "a month already gone does not move the date back");
  const end = await row("Year-end review meeting"); assert.equal(end.due, "2027-04-12", "a date moved by hand stays");
  const feedback = await row("Record leadership and teacher feedback"); assert.equal(feedback.dept, "LND"); assert.equal(feedback.owner_id, W.opsstaff.id, "so does a hand-picked owner");
  assert.equal((await row("Quarter 3 leadership review")).owner_id, W.rakesh.id, "a new department means a new owner");
  const kits2 = await row("Deliver Student Kits and Skill Champion Kits"); assert.deepEqual([kits2.due, kits2.dept, kits2.owner_id], [kits.due, "LND", kits.owner_id]);
  assert.equal((await row("3L Championship")).stage, "done"); assert.equal(await w.db.one("select 1 from delivery where school_id=$1 and title='3L Talent Carnival'", [s]), undefined);
  assert.equal((await row("Success stories and admission assets")).stage, "skipped", "work carrying a note is dropped, not deleted");
  assert.ok(await w.db.one("select 1 from delivery where school_id=$1 and title='Agree next year''s grades, levels and calendar' and stage='doing'", [s]), "started work is left alone");
  assert.equal(await w.db.one("select 1 from delivery where school_id=$1 and title='Family mission, Mar'", [s]), undefined); assert.ok(await row("Family mission, Feb"));
  const sports = await row("Sports day"); assert.equal(sports.due, "2027-03-31"); assert.equal((await row("Sports day photos")).after_id, sports.id);
  assert.deepEqual(await w.db.q("select title from delivery where stage='planned' and planned_on<'2026-12-27'"), [], "nothing arrives already late");
  assert.ok((await W.rakesh.get("/notes")).some((n: any) => n.text === "1 piece of school work is now yours" && n.href === "/delivery"));
  assert.equal((await get(2026)).behind, false);

  const works = await everyRow(), notes = (await w.db.one("select count(*)::int n from notification"))!.n;
  assert.deepEqual(await W.ops.post("/ops/calendar/apply", { year: 2026 }), { schools: 0, changed: 0, added: 0, removed: 0 });
  assert.deepEqual(await everyRow(), works); assert.equal((await w.db.one("select count(*)::int n from notification"))!.n, notes);
  assert.deepEqual(await W.ops.post("/ops/calendar/apply", { year: 2027 }), { schools: 0, changed: 0, added: 0, removed: 0 }, "no school is planned for next year");
});

test("Renaming work keeps its sign-off point, its automatic tick and what waits for it", async () => {
  await save(2027, (rows) => {
    let out = changed(rows, "Deliver Student Kits and Skill Champion Kits", { title: "Send the kits" });
    out = changed(out, "Present the annual impact report", { title: "Share the impact report", after: null });
    out = changed(out, "Renewal sign-off with 10% advance", { after: "Share the impact report" });
    out = changed(out, "Issue every child's Skill Passport", { title: "Hand out the passports" });
    return out;
  });
  assert.equal(rowOf(await get(2027), "Renewal sign-off with 10% advance").after, "Share the impact report");
  // the screen may still send the old name for what something waits for: it follows the rename
  await save(2027, (rows) => changed(changed(rows, "Share the impact report", { title: "Impact report to the school" }), "Renewal sign-off with 10% advance", { after: "Share the impact report" }));
  assert.equal(rowOf(await get(2027), "Renewal sign-off with 10% advance").after, "Impact report to the school");
  tulip = await addSchool("Tulip", ["LEAP"], "to_activate", "2027-06-01"); await w.hq((c) => makePlan(c, tulip));
  const row = async (title: string) => (await w.db.one("select * from delivery where school_id=$1 and title=$2", [tulip, title]))!;
  assert.equal((await row("Send the kits")).auto, "material"); assert.equal((await row("Hand out the passports")).point, "passport");
  assert.equal((await row("Renewal sign-off with 10% advance")).after_id, (await row("Impact report to the school")).id);
  await w.hq((c) => calendarTick(c, tulip, "material")); assert.equal((await row("Send the kits")).stage, "done");
  const points = (await W.ops.get(`/ops/signoff/${tulip}?year=2027`)).points; assert.equal(points.find((p: any) => p.key === "passport").total, 1); assert.equal(points.find((p: any) => p.key === "report").total, 1);
});
