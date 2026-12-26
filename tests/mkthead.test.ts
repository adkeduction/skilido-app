// A Marketing head added the normal way: runs their department and nothing else, and the CEO keeps the last word.
import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { refused, world, type Person, type World } from "./help.ts"; import { setClock } from "../server/util.ts";
let w: World, W: World["who"], V: Person; before(async () => {
  w = await world("2026-09-15"); W = w.who;
  const id = W.vignesh.id; await W.dileep.post("/heads/MKT", { person_id: id }); V = W.vignesh;
}); after(async () => { setClock(null); await w.db.close(); });

test("The Marketing head leads Marketing, reports to the CEO and is not the CEO", async () => {
  const boot = await V.get("/boot"); assert.deepEqual(boot.me.heads, ["MKT"]); assert.equal(boot.me.ceo, false);
  assert.equal((await w.db.one("select head_id from department where code='MKT'"))!.head_id, V.id);
  for (const path of ["/dept/MKT", "/team", "/r/campaign", "/r/lead", "/r/creative"]) assert.equal((await V.try("GET", path)).status, 200, path);
});
test("The Marketing head cannot open HR, Finance, pay, the CEO view or other departments", async () => {
  for (const path of ["/command", "/fin/trial", "/fin/profit", "/payroll", "/letters", "/signature", "/dept/SALES", "/dept/FIN", "/dept/HR", `/doc/payslips/${W.shabana.id}`]) {
    const r = await V.try("GET", path); if (path === "/signature") assert.deepEqual(r.body, { allowed: false }); else refused(r);
  }
  refused(await V.try("POST", "/heads/MKT", { person_id: V.id })); refused(await V.try("POST", "/signature/remove"));
});
test("The Marketing head proposes targets; only the CEO sets them", async () => {
  const mine = await V.try("POST", "/kpi", { person_id: W.mkt.id, metric: "posts", target: 10 }); assert.equal(mine.status, 200, JSON.stringify(mine.body));
  assert.equal((await w.db.one("select count(*)::int n from kpi where person_id=$1 and ended_at is null and metric='posts' and target=10", [W.mkt.id]))!.n, 0, "a proposal is not a target until the CEO approves it");
});
