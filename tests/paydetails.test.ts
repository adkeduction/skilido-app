// Bank details: entered once by the person, changed only with Finance's approval, never stored readable.
import { after, before, test } from "node:test"; import assert from "node:assert/strict";
import { world, type World } from "./help.ts";
let w: World, W: World["who"]; before(async () => { w = await world(); W = w.who; }); after(async () => { await w.db.close(); });
const one = { holder: "Fellow One", account: "123456789012", account_again: "123456789012", ifsc: "hdfc0001234", bank_name: "HDFC Bank", pan: "abcde1234f", uan: "" };
const two = { ...one, account: "999988887777", account_again: "999988887777", why: "Moved banks" };

test("Wrong details are refused with the field to fix", async () => {
  for (const [bad, field] of [[{ account: "12", account_again: "12" }, "account"], [{ account_again: "123456789013" }, "account_again"], [{ ifsc: "HDFC1001234" }, "ifsc"], [{ pan: "123" }, "pan"]] as const) { const r = await W.fellow1.try("POST", "/me/bank", { ...one, ...bad }); assert.equal(r.status, 400); assert.equal(r.body.field, field); }
});
test("The first entry counts at once and is sealed in the database", async () => {
  assert.equal((await W.fellow1.post("/me/bank", one)).state, "current");
  const mine = await W.fellow1.get("/me/bank"); assert.equal(mine.current.account, one.account); assert.equal(mine.current.ifsc, "HDFC0001234");
  const row = await w.db.one("select * from pay_detail where person_id=$1", [W.fellow1.id]); assert.ok(!JSON.stringify(row).includes(one.account) && !JSON.stringify(row).includes("ABCDE1234F"));
  assert.equal((await w.db.one("select bank_last4 from person_private where person_id=$1", [W.fellow1.id]))!.bank_last4, "9012");
});
test("A change waits for Finance, and only Finance or the CEO may see or decide", async () => {
  assert.equal((await W.fellow1.try("POST", "/me/bank", { ...two, why: "" })).status, 400);
  assert.equal((await W.fellow1.post("/me/bank", two)).state, "waiting");
  assert.equal((await W.fellow1.get("/me/bank")).current.account, one.account);
  assert.equal((await W.fellow1.try("GET", "/pay-details")).status, 403);
  const book = await W.shabana.get("/pay-details"), ask = book.waiting[0]; assert.ok(!JSON.stringify(book).includes(two.account));
  assert.equal((await W.fellow1.try("POST", `/pay-details/${ask.id}/decide`, { yes: true })).status, 403);
  assert.equal((await W.shabana.get(`/pay-details/${ask.id}/full`)).account, two.account);
  await W.shabana.post(`/pay-details/${ask.id}/decide`, { yes: true });
  assert.equal((await W.fellow1.get("/me/bank")).current.account, two.account);
  assert.equal((await w.db.one("select bank_last4 from person_private where person_id=$1", [W.fellow1.id]))!.bank_last4, "7777");
  assert.ok((await w.db.one("select 1 from audit where action='looked at bank details'")));
});
test("Nobody approves their own change", async () => {
  await W.shabana.post("/me/bank", { ...one, holder: "Shabana" }); await W.shabana.post("/me/bank", { ...two, holder: "Shabana" });
  const ask = (await W.shabana.get("/pay-details")).waiting.find((r: any) => r.person_id === W.shabana.id);
  assert.equal((await W.shabana.try("POST", `/pay-details/${ask.id}/decide`, { yes: true })).status, 403);
  await W.dileep.post(`/pay-details/${ask.id}/decide`, { yes: true });
});
