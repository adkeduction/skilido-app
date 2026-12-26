import test from "node:test"; import assert from "node:assert/strict"; import { deflateRawSync } from "node:zlib";
import { call, world } from "./help.ts"; import { sheet } from "../server/sheet.ts";

/** A one-file zip, enough for a .docx. */
function docx(xml: string) {
  const name = Buffer.from("word/document.xml"), body = deflateRawSync(Buffer.from(xml)), l = Buffer.alloc(30), c = Buffer.alloc(46), e = Buffer.alloc(22);
  l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(8, 8); l.writeUInt32LE(body.length, 18); l.writeUInt16LE(name.length, 26);
  c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(body.length, 20); c.writeUInt16LE(name.length, 28);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(1, 10); e.writeUInt32LE(46 + name.length, 12); e.writeUInt32LE(30 + name.length + body.length, 16);
  return Buffer.concat([l, name, body, c, name, e]);
}
const upload = async (w: any, who: string, path: string, file: Buffer) => { const r = await w.app.request(`/api${path}`, { method: "POST", headers: { "x-hq": "1", cookie: w.who[who].cookie }, body: file }); return { status: r.status, body: await r.json() as any }; };

test("a Word table is read row by row", () => {
  const p = (t: string) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`, tr = (...c: string[]) => `<w:tr>${c.map((x) => `<w:tc>${p(x)}</w:tc>`).join("")}</w:tr>`;
  assert.deepEqual(sheet(docx(`<w:document><w:body>${p("Targets for September 2026")}<w:tbl>${tr("KPI", "Target")}${tr("Sales won", "500000")}</w:tbl></w:body></w:document>`)), [["Targets for September 2026"], ["KPI", "Target"], ["Sales won", "500000"]]);
});

test("the CEO's KPI sheet sets the head's targets at once; a head's still goes to the CEO", async () => {
  const w = await world(), csv = Buffer.from("KPI,Target\nSales won,500000\nNew deals added,8\n");
  const read = await upload(w, "dileep", "/plan/dept/OPS/import?name=k.csv&month=2026-09", Buffer.from("KPI,Target\nSchools taken live,4\n"));
  assert.equal(read.status, 200, JSON.stringify(read.body)); assert.equal(read.body.layout, "kpis"); assert.equal(read.body.rows[0].kind, "kpi"); assert.equal(read.body.rows[0].on_date, "2026-09-30"); assert.equal(read.body.rows[0].owners.length, 1); assert.ok(read.body.rows[0].ok, JSON.stringify(read.body.rows[0].problems));
  const done = await w.who.dileep.post("/plan/dept/OPS/import/confirm", { month: "2026-09", rows: read.body.rows }); assert.equal(done.set, 1); assert.equal(done.proposals, 0);
  assert.equal((await w.db.q("select 1 from kpi k join person p on p.id=k.person_id where p.username='ops' and k.ended_at is null and metric='launched'")).length, 1);
  const own = await upload(w, "ops", "/plan/dept/OPS/import?name=k.csv&month=2026-09", Buffer.from("KPI,Target,Responsible\nSchool visits done,10,Omar Ops\n"));
  const sent = await w.who.ops.post("/plan/dept/OPS/import/confirm", { month: "2026-09", rows: own.body.rows }); assert.equal(sent.proposals, 1); assert.equal(sent.set, 0);
  assert.equal((await w.db.q("select 1 from plan_kpi_proposal where state='waiting'")).length, 1); assert.ok(csv);
});

test("Marketing uploads leads once, and others cannot", async () => {
  const w = await world(), file = Buffer.from("School,City,Contact,Phone,Source\nSunrise School,Guntur,Ravi,9000000001,event\nSunrise School,Guntur,Ravi,+91 90000 00001,Event\n,Vizag,Nobody,,\n");
  assert.equal((await upload(w, "fellow1", "/leads/read?platform=Event", file)).status, 403);
  const r = await upload(w, "dileep", "/leads/read?platform=Referral", file); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.deepEqual(r.body.rows.map((x: any) => !x.problem), [true, false, false]); assert.equal(r.body.rows[0].platform, "Event");
  assert.equal((await w.who.dileep.post("/leads/add", { rows: r.body.rows })).added, 1);
  assert.equal((await w.who.dileep.try("POST", "/leads/add", { rows: r.body.rows })).status, 400);
});

test("a budget line shows the entry that crossed it", async () => {
  const w = await world(), acc = await w.id("select code as id from account where type='expense' order by code limit 1"), bank = await w.id("select code as id from account where type='asset' order by code limit 1"), j = async (on: string, v: number, memo: string) => w.db.tx(async (t) => { const id = (await t.one("insert into journal(on_date,memo,source) values($1,$2,'manual') returning id", [on, memo]))!.id as string; await t.q("insert into journal_line(journal_id,account,dept,debit,credit) values($1,$2,'LOGI',$3,0),($1,$4,'LOGI',0,$3)", [id, acc, v, bank]); return id; });
  await w.db.q("insert into budget(month,account,dept,amount) values('2026-09-01',$1,'LOGI',1000)", [acc]); await j("2026-09-02", 700, "first"); const second = await j("2026-09-05", 600, "second"); await j("2026-09-09", 100, "third");
  const r = await w.who.dileep.get(`/fin/budget/lines?month=2026-09-15&account=${acc}&dept=LOGI`); assert.equal(r.crossed, second); assert.equal(r.actual, 1400); assert.deepEqual(r.lines.map((l: any) => l.over), [0, 300, 400]);
  assert.equal((await w.who.fellow1.try("GET", `/fin/budget/lines?month=2026-09-15&account=${acc}&dept=LOGI`)).status, 403);
});

test("the CEO sets every head's targets from one sheet", async () => {
  const w = await world(), file = Buffer.from("Department,Responsible,KPI,Target,Measured each\nSales,,Sales won,5 lakh,Month\nOperations,Omar Ops,Schools taken live,4,\n,,Vendor meetings,6,\nMarketing,,Posts published,,\nNowhere,,Posts published,3,\n");
  assert.equal((await upload(w, "ops", "/kpis/read", file)).status, 403); assert.equal((await w.who.ops.try("GET", "/kpis/board")).status, 403);
  const r = await upload(w, "dileep", "/kpis/read", file); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.skipped, 1);
  const good = r.body.rows.filter((x: any) => !x.problem); assert.equal(good.length, 3); assert.equal(r.body.rows.length, 4); assert.equal(good[0].target, 5_00_000_00); assert.equal(good[2].dept, "OPS"); assert.equal(good[2].metric, null);
  assert.deepEqual(await w.who.dileep.post("/kpis/save", { rows: good }), { set: 2, tasks: 1, same: 0 });
  assert.deepEqual(await w.who.dileep.post("/kpis/save", { rows: good }), { set: 0, tasks: 0, same: 3 });
  assert.equal((await w.db.q("select 1 from plan_kpi_proposal")).length, 0);
  const board = await w.who.dileep.get("/kpis/board"); assert.equal(board.depts.find((d: any) => d.code === "OPS").current.find((k: any) => k.metric === "launched").target, 4);
  assert.deepEqual(await w.who.dileep.post("/kpis/save", { rows: [{ ...good[2], target: 8 }] }), { set: 0, tasks: 1, same: 0 });
  assert.equal(Number((await w.db.q("select target from plan_entry where title='Vendor meetings'"))[0].target), 8);
  const twice = await w.who.dileep.try("POST", "/kpis/save", { rows: [{ ...good[1], target: 9 }, { ...good[1], target: 10 }] }); assert.equal(twice.status, 400);
  assert.equal((await w.db.q("select 1 from kpi where metric='launched' and target=9")).length, 0, "nothing is saved when one row is wrong");
});
