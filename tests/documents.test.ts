// Payslips and letters follow the details people keep: the account in use when a month was paid, and the personal address for letters about leaving.
import { after, before, test } from "node:test"; import assert from "node:assert/strict"; import { inflateSync } from "node:zlib"; import { writeFileSync } from "node:fs";
import { LAKH, world, type Person, type World } from "./help.ts"; import { setClock } from "../server/util.ts";
let w: World, W: World["who"]; before(async () => { w = await world("2026-09-15"); W = w.who; }); after(async () => { setClock(null); await w.db.close(); });
const bytes = async (by: Person, path: string) => { const r = await w.app.request("/api" + path, { headers: { cookie: by.cookie } }); assert.equal(r.status, 200, `${path} answered ${r.status}`); return Buffer.from(await r.arrayBuffer()); };
/** The words drawn in a PDF: each compressed stream is opened and its hex text decoded. */
const words = (b: Buffer) => { let out = "", at = 0; while ((at = b.indexOf("stream\n", at)) >= 0) { const end = b.indexOf("\nendstream", at); try { const s = inflateSync(b.subarray(at + 7, end)).toString("latin1"); for (const m of s.matchAll(/<([0-9a-f]+)>/g)) out += Buffer.from(m[1], "hex").toString("latin1"); out += "\n"; } catch {} at = end + 9; } return out; };
const keep = (n: string, b: Buffer) => { if (process.env.DOCS_OUT) writeFileSync(`${process.env.DOCS_OUT}/${n}.pdf`, b); };
const acc = (n: string) => ({ holder: "Fellow One", account: n, account_again: n, ifsc: "TEST0001234", bank_name: "Test Bank", pan: "ABCDE1234F", uan: "100200300400", why: "Moved banks" });

test("A paid month keeps showing the account that was in use then", async () => {
  await W.fellow1.post("/me/bank", acc("111122223333"));
  await W.shabana.post(`/people/${W.fellow1.id}/pay`, { salary_month: 30_000_00 });
  const roll = (await W.shabana.post("/payroll", { month: "2026-08-01" })).id, slip = `/doc/payslip/${roll}/${W.fellow1.id}/pdf`;
  await W.shabana.post(`/payroll/${roll}/waiting`); await W.dileep.post(`/payroll/${roll}/approved`); await W.shabana.post(`/payroll/${roll}/paid`);
  setClock(() => Date.parse("2026-10-20T06:00:00Z")); await W.fellow1.post("/me/bank", acc("444455556666")); const ask = (await W.shabana.get("/pay-details")).waiting[0]; await W.dileep.post(`/pay-details/${ask.id}/decide`, { yes: true });
  const b = await bytes(W.fellow1, slip), t = words(b); keep("payslip", b);
  assert.match(t, /XXXX XXXX 3333/); assert.doesNotMatch(t, /6666/); assert.match(t, /TEST0001234/); assert.match(t, /100200300400/); assert.doesNotMatch(t, /111122223333|ABCDE1234F/);
});
test("Letters carry who they are for, and letters about leaving go to the personal address", async () => {
  await W.fellow1.post("/me/details", { address: "12 Test Street, Test Town 500001", personal_email: "one@example.test" });
  for (const type of ["relieving", "experience"]) {
    const { id } = await W.shabana.post("/letters", { type, person_id: W.fellow1.id, fields: { designation: "Sales fellow", joining_date: "2026-06-01", last_working_date: "2026-10-20" } });
    const b = await bytes(W.shabana, `/letters/${id}/pdf`), t = words(b); keep(type, b); assert.equal((await W.shabana.get(`/letters/${id}`)).mail_to, "one@example.test");
    if (type === "relieving") assert.match(t, /12 Test Street/); else assert.doesNotMatch(t, /12 Test Street/);
    assert.doesNotMatch(t, /XXXX|100200300400/);
  }
});
