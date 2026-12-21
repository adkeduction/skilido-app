// Marketing: spend from the cash book counted once against its campaign, and posts that keep their reschedules and say whether they went out on time.
import { after, before, beforeEach, test } from "node:test"; import assert from "node:assert/strict";
import { billDoc, day, LAKH, refused, world, type World } from "./help.ts"; import { runJobs } from "../server/jobs.ts"; import { setClock } from "../server/util.ts";
let w: World, W: World["who"];
before(async () => { w = await world(); W = w.who; await W.shabana.post("/fin/ledger", { debit: "1000", credit: "3000", amount: 20 * LAKH, memo: "Opening" }); }); beforeEach(() => day("2026-09-15")); after(async () => { setClock(null); await w.db.close(); });
const spend = (o = {}) => ({ way: "out", amount: 11800_00, gst: 1800_00, gst_rate: 18, account: "6300", party: "Ad agency", mode: "UPI", reference: "MK1", ...o });
const camp = async (id: string) => (await W.vignesh.get("/marketing/results")).campaigns.find((x: any) => x.id === id);

test("Cash book money out that names a campaign counts once in its cost, before GST, and Marketing, Command and Ask agree", async () => {
  const c = await W.vignesh.post("/r/campaign", { name: "Diwali ads", channel: "Social" }); for (const n of ["One School", "Two School"]) await W.mkt.post("/r/lead", { name: n, platform: "Instagram", campaign_id: c.id });
  const e = await W.shabana.post("/fin/entries", spend({ campaign_id: c.id })); assert.equal(e.campaign_id, c.id);
  let m = await camp(c.id); assert.deepEqual([m.booked, m.cost, m.per_lead], [10000_00, 10000_00, 5000_00], "₹11,800 with ₹1,800 GST counts as ₹10,000");
  // an approved bill for the same campaign is a different payment, so it adds; the platform's own figure is the same spend seen another way, so the larger is kept
  const v = await W.stores.post("/r/vendor", { name: "Print shop" }), b = await W.shabana.post("/fin/bills", { vendor_id: v.id, title: "Flyers", account: "6300", amount: 5000_00, gst: 900_00, on_date: "2026-09-15", due_on: "2026-09-30", campaign_id: c.id }); await billDoc(w, W.shabana, b.id); await W.dileep.post(`/fin/bills/${b.id}/approve`);
  await W.mkt.post("/marketing/stats", { rows: [{ campaign_id: c.id, platform: "Instagram", month: "2026-09", reach: 900, spend: 12000_00 }] });
  m = await camp(c.id); assert.deepEqual([m.reported, m.booked, m.cost, m.per_lead], [12000_00, 15000_00, 15000_00, 7500_00], "booked 10,000 + 5,000, and not added to the platform's 12,000");
  const r = await W.vignesh.get("/marketing/results"); assert.equal(r.all.cost, 15000_00); assert.equal(r.all.per_lead, 7500_00);
  assert.equal((await W.vignesh.get(`/r/campaign/${c.id}`)).row.spent, 15000_00, "the campaign record says the same");
  assert.match((await W.dileep.get("/command")).journey[0].sub, /₹7,500 a lead/, "Command uses the same cost of a lead");
  assert.match(JSON.stringify(await W.dileep.post("/ask", { q: "how are marketing campaigns doing" })), /7,500/, "Ask too");
  assert.equal((await W.shabana.get("/fin/entries?from=2026-09-01&to=2026-09-30")).rows.find((x: any) => x.id === e.id).campaign_id, c.id, "the cash book row carries it, for editing");
  // money in can't name a campaign, nor can a made-up one; removing the entry takes it out of the cost
  refused(await W.shabana.try("POST", "/fin/entries", { way: "in", amount: 1000_00, account: "4000", reference: "IN1", campaign_id: c.id }), "money in");
  const bad = await W.shabana.try("POST", "/fin/entries", spend({ reference: "MK2", campaign_id: "00000000-0000-4000-8000-000000000000" })); assert.deepEqual([bad.status, bad.body.field], [400, "campaign_id"]);
  await W.dileep.post(`/fin/entries/${e.id}/remove`, { reason: "Entered against the wrong campaign" }); assert.equal((await camp(c.id)).cost, 12000_00, "now the platform's figure is the larger");
});

test("A post keeps each reschedule, and moving one that is due within two days or already past needs a reason", async () => {
  day("2026-11-15"); const add = (title: string, on_date: string) => W.mkt.post("/r/post", { title, channel: "Instagram", on_date });
  const far = await add("Far post", "2026-11-30"); await W.mkt.patch(`/r/post/${far.id}`, { on_date: "2026-12-02", rev: far.rev }); assert.deepEqual((await W.mkt.get(`/marketing/post/${far.id}/moves`)).map((x: any) => [x.from_date, x.to_date, x.reason, x.by_name]), [["2026-11-30", "2026-12-02", "", "Mira Marketing"]], "a date well ahead moves without a reason");
  const soon = await add("Soon post", "2026-11-17"), no = await W.mkt.try("PATCH", `/r/post/${soon.id}`, { on_date: "2026-11-20" }); assert.deepEqual([no.status, no.body.field], [400, "reason"]); assert.equal((await W.mkt.get(`/r/post/${soon.id}`)).row.on_date, "2026-11-17", "nothing moved");
  await W.mkt.patch(`/r/post/${soon.id}`, { on_date: "2026-11-20", reason: "Waiting for the photos" });
  const past = await add("Past post", "2026-11-10"); refused(await W.mkt.try("PATCH", `/r/post/${past.id}`, { on_date: "2026-11-18", reason: " " }), "a blank reason"); await W.mkt.patch(`/r/post/${past.id}`, { on_date: "2026-11-18", reason: "Client asked to wait" });
  await W.vignesh.patch(`/r/post/${past.id}`, { on_date: "2026-11-25", reason: "Clashes with the launch" });
  assert.deepEqual((await W.vignesh.get(`/marketing/post/${past.id}/moves`)).map((x: any) => [x.from_date, x.to_date, x.reason, x.by_name]), [["2026-11-18", "2026-11-25", "Clashes with the launch", "Vignesh"], ["2026-11-10", "2026-11-18", "Client asked to wait", "Mira Marketing"]], "newest first, with who and why");
  assert.equal((await w.db.q("select 1 from audit where action='rescheduled' and record_id=$1", [past.id])).length, 2, "each move is audited");
  refused(await W.arrif.try("GET", `/marketing/post/${past.id}/moves`), "outside Marketing");
  await W.mkt.post(`/r/post/${far.id}/move`, { to: "published" }); refused(await W.mkt.try("PATCH", `/r/post/${far.id}`, { on_date: "2026-12-05" }), "a published post keeps its date");
});

test("Every post says whether it went out on time, late, was missed or is still to come, and the month has an on-time rate", async () => {
  const add = async (title: string, on_date: string, publish = false) => { const p = await W.mkt.post("/r/post", { title, channel: "LinkedIn", on_date }); if (publish) await W.mkt.post(`/r/post/${p.id}/move`, { to: "published" }); return p.id as string; };
  const ids = { missed: await add("Missed one", "2026-09-10"), late: await add("Late one", "2026-09-12", true), on_time: await add("On time one", "2026-09-20", true), upcoming: await add("Coming one", "2026-09-25"), today: await add("Today one", "2026-09-15") };
  const rows = (await W.mkt.get("/r/post?limit=200&cal=2026-09")).rows, st = (id: string) => rows.find((r: any) => r.id === id).status;
  assert.deepEqual(Object.values(ids).map(st), ["missed", "late", "on_time", "upcoming", "upcoming"]); assert.equal((await W.mkt.get(`/r/post/${ids.missed}`)).row.status, "missed");
  const t = (await W.vignesh.get("/marketing/results")).on_time; assert.deepEqual([t.month, t.on_time, t.late, t.missed, t.due, t.rate], ["2026-09-01", 1, 1, 1, 3, 33]);
  assert.equal((await W.mkt.get("/marketing/results")).on_time.rate, 33, "posts are shared in Marketing, so staff see the same figure");
});

test("The day after a post is missed, its owner and the Marketing head are told once", async () => {
  process.env.HQ_STRICT = "1"; const p = await W.mkt.post("/r/post", { title: "Teachers' day reel", channel: "Instagram", on_date: "2026-09-20" }), done = await W.mkt.post("/r/post", { title: "Went out", channel: "Instagram", on_date: "2026-09-20" }); await W.mkt.post(`/r/post/${done.id}/move`, { to: "published" });
  day("2026-09-21"); await runJobs(w.db); await runJobs(w.db);
  const told = async (who: string, text: string) => (await w.db.q("select 1 from notification where person_id=$1 and text=$2", [W[who].id, text])).length;
  assert.deepEqual([await told("mkt", "Missed post: Teachers' day reel"), await told("vignesh", "Missed post: Teachers' day reel"), await told("mkt", "Missed post: Went out")], [1, 1, 0]);
  assert.equal((await w.db.q("select 1 from job_run where name='missed-post' and key like $1", [`${p.id}:%`])).length, 1); assert.equal((await w.db.q("select 1 from audit where action='missed' and record_id=$1", [p.id])).length, 1);
  await w.db.q("delete from notification where text like 'Missed post:%'"); await runJobs(w.db); assert.equal(await told("mkt", "Missed post: Teachers' day reel"), 0, "once means once, even if the note was cleared"); delete process.env.HQ_STRICT;
});
