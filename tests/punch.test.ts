// Punch in and out: photo and place, the late rule that reaches payroll, HR's entry when someone could not punch, and holidays.
import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { day, refused, world, type Person, type World } from "./help.ts"; import { setClock } from "../server/util.ts"; import { halfDays, metres } from "../server/punch.ts";
let w: World, W: World["who"]; before(async () => { w = await world(); W = w.who; }); after(async () => { setClock(null); await w.db.close(); });
const at = (d: string, t: string) => setClock(() => Date.parse(`${d}T${t}:00+05:30`)), OFFICE = { lat: 17.4486, lng: 78.3908, radius: 15, accuracy: 60, away: true };
const photo = async (p: Person) => { const r = await w.app.request("/api/files?name=punch.jpg", { method: "POST", headers: { "x-hq": "1", cookie: p.cookie }, body: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]) }); return ((await r.json()) as any).id as string; };
const punch = async (p: Person, kind: "in" | "out", over: Record<string, any> = {}) => p.try("POST", "/punch", { kind, file_id: await photo(p), lat: OFFICE.lat, lng: OFFICE.lng, accuracy: 12, ...over });
const row = async (who: string, d: string) => (await w.db.q("select * from attendance where person_id=$1 and on_date=$2", [W[who].id, d]))[0] as any;
const notes = async (who: string, re: RegExp) => (await w.db.q("select text, detail from notification where person_id=$1", [W[who].id])).filter((n: any) => re.test(`${n.text} ${n.detail}`)).length;

test("Three late arrivals are free and every fourth costs half a day", () => { assert.deepEqual([0, 3, 4, 7, 8, 12].map(halfDays), [0, 0, 0.5, 0.5, 1, 1.5]); assert.ok(Math.abs(metres(OFFICE, { lat: OFFICE.lat + 0.0001, lng: OFFICE.lng }) - 11) <= 1); });
test("A punch needs a photo and a place at the office, once in and once out", async () => {
  await W.shabana.post("/settings", { key: "office", value: OFFICE }); refused(await W.fellow1.try("POST", "/settings", { key: "office", value: OFFICE })); at("2026-09-01", "09:34");
  refused(await W.fellow1.try("POST", "/punch", { kind: "in", lat: OFFICE.lat, lng: OFFICE.lng, accuracy: 10 })); refused(await punch(W.fellow1, "in", { lat: OFFICE.lat + 0.01 }), "a kilometre away"); refused(await punch(W.fellow1, "in", { accuracy: 500 }), "too vague");
  const theirs = await photo(W.fellow2); refused(await W.fellow1.try("POST", "/punch", { kind: "in", file_id: theirs, lat: OFFICE.lat, lng: OFFICE.lng, accuracy: 10 }), "someone else's photo");
  assert.equal((await punch(W.fellow1, "in")).status, 200); assert.equal((await row("fellow1", "2026-09-01")).late_min, 0, "inside the five minutes"); refused(await punch(W.fellow1, "in"));
  at("2026-09-01", "18:02"); assert.equal((await punch(W.fellow1, "out")).status, 200); const a = await row("fellow1", "2026-09-01"); assert.ok(a.out_at); assert.ok(a.hours > 8); refused(await punch(W.fellow1, "out"));
  at("2026-09-01", "09:36"); refused(await punch(W.fellow2, "out"), "not in yet"); refused(await punch(W.fellow2, "in", { lat: 0, lng: 0, away: true }), "no reason"); assert.equal((await punch(W.fellow2, "in", { lat: 17, lng: 78, away: true, reason: "At Northgate School" })).status, 200); const r = await row("fellow2", "2026-09-01"); assert.equal(r.status, "remote"); assert.ok(r.late_min > 0);
});
test("The fourth late arrival tells the person, HR and Accounts, and the draft payroll cuts half a day", async () => {
  await W.shabana.patch(`/people/${W.fellow1.id}/pay`, { salary_month: 30_000_00 }).catch(() => {});
  await w.db.q("insert into person_private(person_id,salary_month) values($1,$2) on conflict(person_id) do update set salary_month=excluded.salary_month", [W.fellow1.id, 30_000_00]);
  for (const d of ["02", "03", "04", "07"]) { at(`2026-09-${d}`, "09:50"); assert.equal((await punch(W.fellow1, "in")).status, 200); }
  assert.equal((await W.fellow1.get("/punch")).late, 4); assert.equal((await W.fellow1.get("/punch")).half_days, 0.5); assert.ok((await notes("fellow1", /late/i)) >= 1); assert.ok((await notes("shabana", /late/i)) >= 1);
  const report = await W.shabana.get("/punch/report?month=2026-09-01"), mine = report.rows.find((x: any) => x.id === W.fellow1.id); assert.equal(mine.late, 4); assert.equal(mine.half_days, 0.5); refused(await W.fellow1.try("GET", "/punch/report?month=2026-09-01"));
  await W.shabana.post("/payroll", { month: "2026-09-01" }); const slip = (await w.db.q("select * from payslip where person_id=$1", [W.fellow1.id]))[0] as any; assert.equal(slip.late_marks, 4); assert.equal(slip.late_cut, Math.round((30_000_00 * 0.5) / 30)); assert.equal(slip.net, 30_000_00 - slip.cut);
  const pdf = await w.app.request(`/api/doc/payslip/${slip.payroll_id}/${W.fellow1.id}/pdf`, { headers: { cookie: W.shabana.cookie } }); assert.equal(pdf.status, 200);
});
test("HR enters a day with proof when someone could not punch, but not their own", async () => {
  at("2026-09-08", "14:00"); const proof = async (p: Person) => photo(p), body = async (who: Person, over = {}) => ({ person_id: who.id, on_date: "2026-09-08", in: "09:30", out: "", reason: "Network was down, called HR", files: [await proof(W.shabana)], ...over });
  refused(await W.fellow1.try("POST", "/punch/hr", await body(W.fellow2))); refused(await W.shabana.try("POST", "/punch/hr", await body(W.fellow1, { files: [] }))); refused(await W.shabana.try("POST", "/punch/hr", await body(W.shabana)));
  const r = await W.shabana.try("POST", "/punch/hr", await body(W.fellow1)); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal((await row("fellow1", "2026-09-08")).late_min, 0);
});
test("A declared holiday reaches everyone", async () => {
  day("2026-09-09"); refused(await W.fellow1.try("POST", "/holidays", { name: "Nope", on_date: "2026-09-20" })); await W.shabana.post("/holidays", { name: "Founders Day", on_date: "2026-09-21" });
  for (const who of ["fellow1", "arrif", "dileep"]) assert.equal(await notes(who, /Founders Day/), 1, who);
});
test("People keep their own contact details, and nothing else", async () => {
  await W.fellow1.post("/me/details", { phone: "+91 98480 12345", address: "Kukatpally", salary_month: 1, bank_last4: "9999" }); const me = await W.fellow1.get("/me"); assert.equal(me.private.phone, "+91 98480 12345"); assert.equal(me.private.salary_month, 30_000_00); assert.notEqual(me.private.bank_last4, "9999"); refused(await W.fellow1.try("POST", "/me/details", { phone: "not a number" }));
});
