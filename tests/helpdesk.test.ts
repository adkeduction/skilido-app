// Help between departments: Open, In progress, Resolved, Closed, and who may see and move it.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { readFileSync } from "node:fs";
import { STAFF, refused, world, type World } from "./help.ts"; import { setClock } from "../server/util.ts";

let w: World, W: World["who"];
before(async () => { w = await world("2026-09-15", [...STAFF, ["tech", "Tina Tech", "TECH", "head"], ["dev", "Dev Kumar", "TECH"]]); W = w.who; });
after(() => setClock(null));
const stage = async (id: string) => (await w.db.one("select stage from request where id=$1", [id]))!.stage;
const notes = async (who: string) => (await w.db.q("select text from notification where person_id=$1 order by at", [W[who].id])).map((n) => n.text);
const ask = (by: string, title = "Projector not working", dept = "TECH") => W[by].post("/requests", { type: "help", for_dept: dept, title, detail: "Room 2" });

test("Open, then given to a member, acknowledged, resolved, reopened and closed by the asker", async () => {
  const r = await ask("fellow1"); assert.equal(await stage(r.id), "waiting");
  const open = (await W.tech.get("/requests")).waiting.find((x: any) => x.id === r.id); assert.equal(open.yes, "Acknowledge");
  assert.ok((await W.tech.get("/help?dept=TECH")).incoming.some((x: any) => x.id === r.id && x.can.assign && x.can.answer));
  assert.ok((await W.fellow1.get("/help")).outgoing.some((x: any) => x.id === r.id && !x.can.answer));
  refused(await W.fellow1.try("POST", `/help/${r.id}/answer`, { yes: true }), "the asker can't acknowledge");
  refused(await W.dev.try("POST", `/help/${r.id}/answer`, { yes: true }), "a member not given it can't acknowledge");
  refused(await W.tech.try("POST", `/help/${r.id}/assign`, { person_id: W.fellow2.id }), "only someone in the department");
  await W.tech.post(`/help/${r.id}/assign`, { person_id: W.dev.id });
  assert.ok((await W.dev.get("/requests")).waiting.some((x: any) => x.id === r.id));
  refused(await W.dev.try("POST", `/help/${r.id}/resolve`, { note: "Done already" }), "not acknowledged yet");
  await W.dev.post(`/help/${r.id}/answer`, { yes: true }); assert.equal(await stage(r.id), "working");
  assert.equal((await w.db.q("select 1 from task where detail like '%' || $1", [r.key])).length, 0, "no follow-up task for the asker");
  refused(await W.dev.try("POST", `/help/${r.id}/resolve`, {}), "a note is needed");
  await W.dev.post(`/help/${r.id}/resolve`, { note: "Replaced the cable" }); assert.equal(await stage(r.id), "resolved");
  refused(await W.dev.try("POST", `/help/${r.id}/confirm`, { yes: true }), "the receiving side doesn't close it");
  refused(await W.tech.try("POST", `/help/${r.id}/confirm`, { yes: true }));
  assert.equal((await W.fellow1.get("/requests")).waiting.find((x: any) => x.id === r.id).yes, "Confirm closed");
  refused(await W.fellow1.try("POST", `/help/${r.id}/confirm`, { yes: false }), "a reason is needed to reopen");
  await W.fellow1.post(`/help/${r.id}/confirm`, { yes: false, note: "Still flickers" }); assert.equal(await stage(r.id), "working");
  await W.fellow1.post(`/help/${r.id}/note`, { note: "It is the HDMI port" });
  await W.dev.post(`/help/${r.id}/resolve`, { note: "New port" }); await W.fellow1.post(`/help/${r.id}/confirm`, { yes: true }); assert.equal(await stage(r.id), "closed");
  const seen = (await W.fellow1.get("/help")).outgoing.find((x: any) => x.id === r.id);
  assert.deepEqual(seen.history.map((h: any) => h.action), ["requested", "assigned", "acknowledged", "resolved", "reopened", "added a note", "resolved", "closed"]);
  assert.ok((await notes("fellow1")).some((t) => t.startsWith("Resolved, please confirm")));
  assert.ok((await notes("dev")).some((t) => t.startsWith("Reopened"))); assert.ok((await notes("dev")).some((t) => t.startsWith("Closed")));
});

test("Declined with a reason; others can neither see nor act; the CEO sees all", async () => {
  const r = await ask("fellow1", "Need a second screen");
  for (const who of ["fellow2", "mkt", "stores"]) { const d = await W[who].get("/help"); assert.ok(![...d.incoming, ...d.outgoing].some((x: any) => x.id === r.id), who); refused(await W[who].try("POST", `/help/${r.id}/note`, { note: "Hello there" })); refused(await W[who].try("POST", `/requests/${r.id}/decide`, { yes: true })); }
  refused(await W.mkt.try("GET", "/help?dept=TECH"));
  assert.ok((await W.dileep.get("/help")).incoming.some((x: any) => x.id === r.id));
  refused(await W.tech.try("POST", `/requests/${r.id}/decide`, { yes: false }), "a reason is needed");
  await W.tech.post(`/requests/${r.id}/decide`, { yes: false, note: "No spare screens" }); assert.equal(await stage(r.id), "rejected");
});

test("The head of the asking department may close it", async () => {
  const r = await ask("opsstaff", "Tablet for the school visit");
  await W.tech.post(`/help/${r.id}/answer`, { yes: true }); await W.tech.post(`/help/${r.id}/resolve`, { note: "Issued one" });
  assert.ok((await W.ops.get("/help?dept=OPS")).outgoing.some((x: any) => x.id === r.id && x.can.confirm));
  await W.ops.post(`/help/${r.id}/confirm`, { yes: true }); assert.equal(await stage(r.id), "closed");
});

test("An issue raised for another department is closed or sent back by whoever raised it", async () => {
  const i = await W.fellow1.post("/r/issue", { title: "Sign-in fails", area: "Technology" });
  await W.tech.post(`/r/issue/${i.id}/move`, { to: "resolved", resolution: "Reset done" });
  assert.ok((await notes("fellow1")).includes("Resolved, please confirm: Sign-in fails"));
  refused(await W.fellow2.try("POST", `/ops/tasks/issue/${i.id}/verify`, {}));
  await W.fellow1.post(`/ops/tasks/issue/${i.id}/verify`, {});
});

test("Older help requests keep everything and get a place in the four steps", async () => {
  const make = async (key: string, taskStage: string) => {
    const id = (await w.db.one("insert into request(key,type,title,for_dept,requester_id,stage) values($1,'help','Old one','TECH',$2,'done') returning id", [key, W.fellow1.id]))!.id;
    await w.db.q("insert into request_step(request_id,seq,approver_id,decision) values($1,1,$2,'approved')", [id, W.tech.id]);
    await w.db.q("insert into task(key,title,detail,stage,owner_id) values($1,'Old one',$2,$3,$4)", [`T-${key}`, `\nRequest ${key}`.trim(), taskStage, W.fellow1.id]);
    return id as string;
  };
  const going = await make("R-901", "to_do"), finished = await make("R-902", "done");
  await w.db.exec(readFileSync(new URL("../db/036_help_tracking.sql", import.meta.url), "utf8"));
  assert.equal(await stage(going), "working"); assert.equal(await stage(finished), "closed");
  assert.equal((await w.db.one("select assignee_id from request where id=$1", [going]))!.assignee_id, W.tech.id);
});
