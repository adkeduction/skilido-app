// What each department receives of a school. Every restricted value carries its own marker, and every reply is read raw:
// a marker in a reply for someone the tables don't name is a leak. The tables are written here by hand, not read from schoolaccess.ts.
import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { deal, pdf, product, STAFF, world, type World } from "./help.ts";
import { create } from "../server/records.ts"; import { setClock } from "../server/util.ts";
import { schoolView, stepIds } from "../server/schoolaccess.ts"; import { loadMe } from "../server/ctx.ts";

const EVERYONE = ["dileep", "rakesh", "sreenivas", "fatima", "aameah", "shabana", "vignesh", "arrif", ...STAFF.map((s) => s[0])];
const DEPTS: Record<string, string[]> = { dileep: ["CEO"], arrif: ["SALES"], fellow1: ["SALES"], fellow2: ["SALES"], shabana: ["FIN", "HR"], clerk: ["FIN"], stores: ["LOGI"], loader: ["LOGI"], fatima: ["LND"], aameah: ["LND"], rakesh: ["TECH"], sreenivas: ["TECH"], vignesh: ["MKT"], mkt: ["MKT"], ops: ["OPS"], opsstaff: ["OPS"], hrstaff: ["HR"] };
const is = (p: string, ...d: string[]) => DEPTS[p].some((x) => d.includes(x));
const full = (p: string) => is(p, "CEO", "OPS"), who = (...d: string[]) => (p: string) => full(p) || is(p, ...d);
const prices = (p: string) => is(p, "CEO", "SALES", "FIN") || p === "ops";   // Operations staff never, Marketing never
const STEP_DEPTS = ["SALES", "FIN", "LOGI", "LND", "TECH", "MKT", "OPS", "HR"];

/** marker → who may receive it */
const MAY: Record<string, (p: string) => boolean> = {
  MkPerson: who("SALES", "FIN", "LOGI", "LND"), MkRole: who("SALES", "FIN", "LOGI", "LND"), MkPhone: who("SALES", "FIN", "LOGI", "LND"), "mk@school.example": who("SALES", "FIN", "LOGI", "LND"), MkAddress: who("SALES", "FIN", "LOGI", "LND"),
  MkContactName: who("SALES", "FIN", "LOGI", "LND"), MkContactPhone: who("SALES", "FIN", "LOGI", "LND"),
  MkGSTIN: who("SALES", "FIN"), "2027-03-17": who("SALES", "FIN"), "₹80,000 and above": who("SALES"),
  MkNote: who("SALES"), MkHistory: who("SALES"), MkDetail: who("SALES"),
  "765432100": prices, "76,54,321": prices, MkDealTerms: prices,
  MkDealNotes: who("SALES", "FIN"), MkDealNeeds: who("SALES", "FIN"), MkDealLost: who("SALES", "FIN"),
  "876543200": prices, "87,65,432": prices, MkQuoteTerms: prices,
  MkVisit: who("SALES"), MkPaper: (p) => prices(p) && is(p, "CEO", "SALES", "FIN", "OPS"),
  MkService: who("SALES", "LND", "TECH"), MkNeed: who("SALES", "LOGI", "LND"), MkSession: who("LND"), MkFeedback: who("SALES", "LND"), MkPromise: who("SALES", "LND"),
  ...Object.fromEntries(STEP_DEPTS.map((d) => [`MkStep_${d}`, (p: string) => full(p) || is(p, "SALES") || (d !== "MKT" && is(p, d))])),
  ...Object.fromEntries(STEP_DEPTS.map((d) => [`MkWork_${d}`, (p: string) => full(p) || is(p, d)])),
};
const MARKERS = Object.keys(MAY), NAME = "Zephyrine Academy";
let w: World, W: World["who"], school = "", launch = "", dealId = "", quoteId = "";

before(async () => {
  w = await world(); W = w.who;
  const p = await product(w);
  await w.hq(async (c) => {
    const make = async (kind: string, b: Record<string, any>) => (await create(c, kind, { owner_id: c.me.id, ...b })).id as string;
    school = await make("school", { name: NAME, city: "Warangal", students: 345 });
    await c.q("update school set stage='live', contact_name='MkPerson', contact_role='MkRole', phone='MkPhone', email='mk@school.example', address='MkAddress', gstin='MkGSTIN', renewal_on='2027-03-17', fee_range='₹80,000 and above' where id=$1", [school]);
    dealId = await make("deal", { title: "Zephyr deal", school_id: school, product_id: p, students: 100, value: 765432100, terms: "MkDealTerms", notes: "MkDealNotes", requirements: "MkDealNeeds", source: "Referral" });
    await c.q("update deal set lost_reason='MkDealLost', stage='negotiation' where id=$1", [dealId]);
    quoteId = await make("quote", { title: "Zephyr quote", school_id: school, deal_id: dealId, total: 876543200, terms: "MkQuoteTerms" });
    const visit = await make("visit", { purpose: "Zephyr call", school_id: school, on_date: "2026-09-14", deal_id: dealId }); await c.q("update visit set outcome='MkVisit', stage='done', closed_at=hq_now() where id=$1", [visit]);
    await make("contact", { name: "MkContactName", phone: "MkContactPhone", school_id: school });
    const sv = await make("service", { title: "MkService", school_id: school, product_id: p });
    const item = await make("item", { name: "Workbook" }), need = await make("need", { school_id: school, item_id: item, qty: 3, needed_on: "2026-10-01" }); await c.q("update need set title='MkNeed' where id=$1", [need]);
    await make("session", { title: "MkSession", school_id: school }); await make("feedback", { summary: "MkFeedback", school_id: school, score: 4 }); await make("commitment", { promise: "MkPromise", school_id: school, due_on: "2026-10-01" });
    const boss = c.me.id;
    launch = await make("launch", { title: "Zephyr onboarding", school_id: school, deal_id: dealId });
    for (const [i, d] of STEP_DEPTS.entries()) await c.q("insert into launch_step(launch_id,pos,dept,owner_id,title,due_on) values($1,$2,$3,$4,$5,$6)", [launch, i, d, boss, `MkStep_${d}`, "2026-09-10"]);
    for (const [i, d] of STEP_DEPTS.entries()) await c.q("insert into delivery(school_id,service_id,title,kind,dept,owner_id,planned_on,needs_proof,sample,service,step,year,seq) values($1,$2,$3,'Session',$4,$5,'2026-09-20',false,false,'LEAP','delivery',2026,$6)", [school, sv, `MkWork_${d}`, d, boss, i]);
    await c.q("insert into audit(actor_id,action,kind,record_id,label,detail) values($1,'changed','school',$2,'MkHistory',$3)", [boss, school, JSON.stringify({ fee_range: ["MkDetail", "MkDetail"] })]);
  });
  await W.dileep.post(`/r/school/${school}/note`, { body: "MkNote" });
  await W.dileep.post(`/sales/deal/${dealId}/agreement`, { files: [await pdf(w, W.dileep, "MkPaper.pdf")] });
  // everyone is linked to the school by a task of their own, so every role can open it and the only question is what comes back
  for (const p of EVERYONE) if (p !== "dileep") await w.db.q("insert into task(key,title,stage,owner_id,created_by,school_id) values($1,'Look in','to_do',$2,$3,$4)", [`T-${p}`, W[p].id, W.dileep.id, school]);
});
after(async () => { setClock(null); await w.db.close(); });

const leaks = (p: string, reply: unknown) => { const raw = JSON.stringify(reply); return MARKERS.filter((m) => raw.includes(m) && !MAY[m](p)); };
const PATHS = () => ["/schools", "/schools?q=MkPerson", "/schools?q=Zephyrine", "/schools?sort=renewal", "/schools?stage=attention", "/r/school", `/r/school?fee_range=${encodeURIComponent("₹80,000 and above")}`, "/r/school?sort=renewal_on", "/r/school?q=Zephyr", `/r/school/${school}`, `/school/${school}`,
  "/search?q=MkPerson", "/search?q=Zephyr", "/search?q=Warangal", "/search?q=MkContactName", "/r/deal", "/r/deal?sort=value", `/r/deal/${dealId}`, `/sales/deal/${dealId}/record`, "/r/visit", "/r/quote", `/r/quote/${quoteId}`, "/r/contact", "/r/launch", "/r/launch?sort=next_step", `/r/launch/${launch}`, "/lifecycle", "/pick/school", "/delivery", "/today", "/notes"];
const ASKS = [`Tell me about ${NAME}`, "Which schools are delayed?", "What is late?", "Which issues are open?", "Which schools are at risk?"];

test("The marker is there for the CEO, so an empty reply can't pass the test by itself", async () => {
  const d = JSON.stringify([await W.dileep.get(`/school/${school}`), await W.dileep.get(`/r/deal/${dealId}`), await W.dileep.get("/r/quote"), await W.dileep.get(`/r/school/${school}`)]);
  for (const m of MARKERS.filter((x) => !["76,54,321", "87,65,432"].includes(x))) assert.ok(d.includes(m), m);
});
for (const p of EVERYONE) test(`${p} receives only what the tables allow, on every route`, async () => {
  const found: string[] = [];
  // Finance clears a delivery before it is packed, so the need waiting for that is on the Head of Finance's own Today.
  for (const path of PATHS()) for (const m of leaks(p, (await W[p].try("GET", path)).body)) if (!(p === "shabana" && path === "/today" && m === "MkNeed")) found.push(`${m} from ${path}`);
  for (const q of ASKS) for (const m of leaks(p, (await W[p].try("POST", "/ask", { q })).body)) found.push(`${m} from ASK “${q}”`);
  assert.deepEqual(found, []);
});
test("Each department does receive its own", async () => {
  const page = async (p: string) => JSON.stringify(await W[p].get(`/school/${school}`));
  const has = async (p: string, yes: string[], why = p) => { const t = (await page(p)) + JSON.stringify(await W[p].get(`/r/school/${school}`)); for (const m of yes) assert.ok(t.includes(m), `${why} should see ${m}`); };
  await has("arrif", ["MkPerson", "MkGSTIN", "₹80,000 and above", "MkNote", "MkHistory", "MkVisit", "765432100", "MkQuoteTerms", "MkStep_TECH", "MkFeedback", "MkPromise", "MkPaper"]);
  await has("shabana", ["MkPerson", "MkGSTIN", "2027-03-17", "765432100", "876543200", "MkStep_FIN", "MkWork_FIN", "MkPaper"]);
  await has("stores", ["MkPerson", "MkAddress", "MkNeed", "MkStep_LOGI", "MkWork_LOGI"]); await has("fatima", ["MkSession", "MkFeedback", "MkStep_LND"]); await has("rakesh", ["MkService", "MkStep_TECH", "MkWork_TECH"]);
  await has("opsstaff", ["MkPerson", "MkGSTIN", "MkNote", "MkVisit", "MkDealNotes", "MkStep_TECH", "MkWork_TECH"]);
  await has("ops", ["765432100", "876543200", "MkPaper"]);
  const m = (await W.vignesh.get(`/school/${school}`)); assert.equal(m.deal[0].stage, "negotiation"); assert.equal(m.deal[0].source, "Referral"); assert.equal(m.health, null); assert.equal(m.ops, null); assert.deepEqual([m.history, m.timeline, m.steps, m.launch], [[], [], [], []]);
  for (const p of ["stores", "fatima", "rakesh"]) { const r = await W[p].get(`/school/${school}`); assert.equal(r.health, null, p); assert.equal(r.ops, null, p); assert.equal(r.school.hidden.includes("gstin"), true, p); }
  assert.equal((await W.shabana.get(`/school/${school}`)).ops.track, null, "Finance gets the state, not other departments' steps");
  assert.equal((await W.dileep.get(`/school/${school}`)).school.hidden, undefined);
});
test("Contact and renewal can be searched only by those who see them", async () => {
  for (const p of EVERYONE) {
    const r = await W[p].get("/schools?q=MkPerson"); assert.equal(r.total > 0, MAY.MkPerson(p), `${p} directory`);
    const s = await W[p].get("/search?q=MkPerson"); assert.equal(s.some((x: any) => x.kind === "school"), MAY.MkPerson(p), `${p} search`);
    const f = await W[p].get(`/r/school?fee_range=${encodeURIComponent("₹80,000 and above")}`); assert.equal(f.total > 0, MAY["₹80,000 and above"](p), `${p} fee filter`);
  }
});
test("A school's own owner sees all of it, whatever their department", async () => {
  await w.db.q("update school set owner_id=$2 where id=$1", [school, W.sreenivas.id]);
  try {
    const r = await W.sreenivas.get(`/school/${school}`); assert.equal(r.school.fee_range, "₹80,000 and above"); assert.equal(r.school.hidden, undefined); assert.ok(r.health);
    // their head may change the school as their manager, but not a field that isn't shown to them
    for (const b of [{ phone: "" }, { phone: null }, { phone: "MkPhone" }, { fee_range: "Below ₹40,000" }, { gstin: "x", city: "Elsewhere" }]) assert.equal((await W.rakesh.try("PATCH", `/r/school/${school}`, b)).status, 403, JSON.stringify(b));
    const stored = (await w.db.one("select phone, fee_range, gstin, city from school where id=$1", [school]))!; assert.deepEqual([stored.phone, stored.fee_range, stored.gstin, stored.city], ["MkPhone", "₹80,000 and above", "MkGSTIN", "Warangal"]);
    const answer = await W.rakesh.patch(`/r/school/${school}`, { students: 346 }); assert.equal(answer.phone, null); assert.deepEqual(leaks("rakesh", answer), []);
  } finally { await w.db.q("update school set owner_id=$2 where id=$1", [school, W.dileep.id]); }
});
test("Whoever added a prospect keeps seeing what they typed", async () => {
  const made = await W.mkt.post("/r/school", { name: "Yarrow School", city: "Nizamabad", fee_range: "Below ₹40,000", phone: "99999" }); assert.equal(made.phone, "99999");
  assert.equal((await W.mkt.get(`/r/school/${made.id}`)).row.fee_range, "Below ₹40,000");
  await w.db.q("update school set stage='live' where id=$1", [made.id]); const after = (await W.mkt.get(`/r/school/${made.id}`)).row; assert.equal(after.phone, null); assert.equal(after.fee_range, null);
});
test("Operations staff see every school and deal, and can change none of the sales records", async () => {
  const other = await deal(w, "fellow2", "Xylia School");
  assert.ok((await W.opsstaff.get("/schools?q=Xylia")).total); assert.equal((await W.opsstaff.get(`/r/deal/${other.deal}`)).row.value, null);
  const contact = await w.id("select id from contact where name='MkContactName'"), visit = await w.id("select id from visit where purpose='Zephyr call'");
  for (const p of ["opsstaff"]) for (const [kind, id, to] of [["deal", dealId, "won"], ["quote", quoteId, "sent"], ["visit", visit, "cancelled"], ["contact", contact, "left"]] as const) {
    assert.equal((await W[p].try("PATCH", `/r/${kind}/${id}`, { [kind === "contact" ? "name" : kind === "visit" ? "purpose" : "title"]: "Changed" })).status, 403, `${p} edits ${kind}`);
    assert.equal((await W[p].try("POST", `/r/${kind}/${id}/move`, { to })).status, 403, `${p} moves ${kind}`);
    assert.equal((await W[p].try("POST", `/r/${kind}/${id}/note`, { body: "hi" })).status, 403, `${p} comments on ${kind}`);
  }
  assert.equal((await W.opsstaff.try("POST", "/r/deal", { title: "x", school_id: school })).status, 403);
});
test("Comments on a school are written and passed on only among those who may read them", async () => {
  for (const p of ["shabana", "stores", "fatima", "rakesh", "vignesh", "mkt"]) assert.equal((await W[p].try("POST", `/r/school/${school}/note`, { body: "hello" })).status, 403, p);
  await w.db.q("update school set created_by=$2 where id=$1", [school, W.vignesh.id]);
  await W.dileep.post(`/r/school/${school}/note`, { body: "MkNote again" }); assert.deepEqual(leaks("vignesh", await W.vignesh.get("/notes")), []);
});
test("Operations staff can't open the priced quotation PDF, and a department gets only its own proof files", async () => {
  assert.equal((await W.opsstaff.try("GET", `/quote/${quoteId}/pdf`)).status, 403); assert.equal((await W.arrif.try("GET", `/quote/${quoteId}/pdf`)).status, 200);
  assert.equal((await W.vignesh.try("GET", `/onboarding/${launch}/files`)).status === 200 ? (await W.vignesh.get(`/onboarding/${launch}/files`)).length : 0, 0);
});
test("A launch's step ids, for its proof files, hold only the department's own", async () => {
  const ids = async (p: string) => (await stepIds(w.db, (await loadMe(w.db, W[p].id))!, launch)).length;
  assert.equal(await ids("arrif"), STEP_DEPTS.length); assert.equal(await ids("opsstaff"), STEP_DEPTS.length); assert.equal(await ids("stores"), 1); assert.equal(await ids("vignesh"), 0); assert.equal(await ids("shabana"), 2);
  assert.equal(schoolView((await loadMe(w.db, W.stores.id))!).parts.has("history"), false);
});
