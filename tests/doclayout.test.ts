// Every document HQ prints, with little, a lot and far too much in it: nothing runs off the page or over something else, no page is empty, and the figures are the record's own.
// Run with DOCS_OUT=<folder> to keep the files and look at them. All names, numbers and amounts here are made up.
import { after, before, test } from "node:test"; import assert from "node:assert/strict"; import { mkdirSync, writeFileSync } from "node:fs";
import PDF from "pdfkit";
import { LAKH, pdf as upload, world, type Person, type World } from "./help.ts"; import { setClock } from "../server/util.ts"; import { words } from "./pdftext.ts";
import { money, page, finish, pagesOf, clean, unprintable, OTHER } from "../server/brand.ts"; import { invoicePdf, proposalPdf, quotePdf, words as inWords } from "../server/pdf.ts"; import { bodyHtml, codeMail, mailShell, MAIL_LOGO } from "../server/mail.ts";

/* ───────── every line of text, where it was put */
type Put = { page: number; x: number; y: number; w: number; size: number; s: string; body: boolean; foot: number; width: number; height: number };
let puts: Put[] = []; const proto = (PDF as any).prototype, real = proto.text;
proto.text = function (this: any, s: any, x: any, y: any, o: any) {
  if (typeof s === "string" && typeof x === "number") puts.push({ page: this._pageBuffer.indexOf(this.page), x, y, w: this.widthOfString(s, o), size: this._fontSize, s, body: this.page.margins.bottom > 0, foot: this.page.height - this.page.margins.bottom, width: this.page.width, height: this.page.height });
  return real.call(this, s, x, y, o);
};
/** Makes one document and checks what was drawn. */
async function check(name: string, make: () => Promise<Buffer>, pages: number | [number, number] = 1): Promise<string> {
  puts = []; const file = await make(), n = pagesOf(file), [lo, hi] = Array.isArray(pages) ? pages : [pages, pages];
  if (process.env.DOCS_OUT) writeFileSync(`${process.env.DOCS_OUT}/${name}.pdf`, file);
  assert.equal(file.subarray(0, 5).toString(), "%PDF-", name); assert.ok(n >= lo && n <= hi, `${name}: ${n} pages, expected ${lo} to ${hi}`);
  const drawn = puts.filter((p) => p.size < 60);   // the faint DRAFT or NOT PAID across the page is meant to lie over it
  for (let i = 0; i < n; i++) {
    const on = drawn.filter((p) => p.page === i);
    assert.ok(on.some((p) => p.s === `Page ${i + 1} of ${n}`), `${name}: page ${i + 1} is numbered`);
    assert.ok(on.some((p) => p.body), `${name}: page ${i + 1} is empty`);
    for (const p of on) {
      assert.ok(p.x >= 40 && p.x + p.w <= p.width - 40 && p.y >= 10 && p.y + p.size <= p.height - 10, `${name}: "${p.s}" is off page ${i + 1}`);
      if (p.body) assert.ok(p.y + p.size <= p.foot + 1, `${name}: "${p.s}" runs into the footer of page ${i + 1}`);
    }
    for (let a = 0; a < on.length; a++) for (let b = a + 1; b < on.length; b++) { const p = on[a], q = on[b]; assert.ok(!(p.x < q.x + q.w - 0.5 && q.x < p.x + p.w - 0.5 && p.y + 1 < q.y + q.size && q.y + 1 < p.y + p.size), `${name}: "${p.s}" lies over "${q.s}" on page ${i + 1}`); }
  }
  return words(file);
}
const has = (t: string, ...what: (string | number)[]) => { const flat = t.replace(/\s+/g, " "); for (const w of what) assert.ok(flat.includes(String(w)), `the document should say "${w}"`); };

/* ───────── made-up data */
const SCHOOL = "Sri Venkata Satya Sai Vidyaniketan International Residential School and Junior College of Excellence, Gachibowli Branch";
const ADDRESS = "Plot 14, Survey 221, Financial District Road\nBehind the Old Water Tank, Nanakramguda Village\nSerilingampally Mandal, Ranga Reddy District\nHyderabad, Telangana 500032\nIndia";
const TERMS = Array.from({ length: 24 }, (_, i) => `${i + 1}. Made-up sample term number ${i + 1}, written only to fill the page and show how a long list of terms is carried onto the next one.`).join("\n").slice(0, 3000);
const small: any = { name: "Sample Company", address: "1 Sample Road, Hyderabad", gstin: "36AAAAA0000A1Z5", state: "Telangana", email: "accounts@example.test", phone: "+91 90000 00000", prefix: "SMP", bank: "Sample Bank, A/c 000111222333, IFSC SMPL0000123", terms_days: 15 };
const long: any = { ...small, name: "Sample Company Learning and Development Services Private Limited (made up for layout tests)", address: ADDRESS, cin: "U80900TG2020PTC000000", pan: "AAAAA0000A", website: "https://www.example.test/a/rather/long/address/for/the/footer", bank: "Sample Cooperative Urban Bank of Hyderabad, Financial District Branch, Current account 000111222333444555, IFSC SMPL0000123, UPI sample.company.collections@smplbank" };
const bare: any = { name: "Sample Company", address: "", gstin: "", state: "", email: "", phone: "", prefix: "SMP", bank: "", terms_days: 15 };
const line = (i: number, gst = 18) => ({ description: `Sample programme ${i + 1}, ${i % 3 ? "classes 6 to 10 with workbooks and a kit for every student" : "teacher training"}`, hsn: "999293", qty: 10 + i, rate: 1_234_50, gst_pct: gst, amount: (10 + i) * 1_234_50 });
const invoice = (lines: any[], o: any = {}) => { const subtotal = lines.reduce((a, l) => a + l.amount, 0), tax = lines.reduce((a, l) => a + Math.round((l.amount * l.gst_pct) / 100), 0); return { number: "SMP/26-27/0042", stage: "approved", issued_on: "2026-09-15", due_on: "2026-09-30", bill_to: "A sample school", address: "2 School Road, Hyderabad", state: "Telangana", gstin: "36BBBBB0000B1Z3", email: "office@example.test", place_of_supply: "36", subtotal, cgst: Math.floor(tax / 2), sgst: tax - Math.floor(tax / 2), igst: 0, total: subtotal + tax, paid: 0, note: "", ...o }; };
const many = (n: number, f = line) => Array.from({ length: n }, (_, i) => f(i));

before(() => { if (process.env.DOCS_OUT) mkdirSync(process.env.DOCS_OUT, { recursive: true }); });

test("Invoices, proformas, credit and debit notes", async () => {
  let lines = many(2), inv = invoice(lines), t = await check("invoice-small", () => invoicePdf(inv, lines, small));
  has(t, money(inv.total), money(inv.subtotal), "CGST 9%", "SGST 9%", "Rate (₹)", money(1_234_50), inWords(inv.total), "Ref SMP/26-27/0042", "Pay to");
  lines = many(60); inv = invoice(lines, { bill_to: SCHOOL, address: ADDRESS, paid: 5 * LAKH, note: TERMS.slice(0, 900) });
  t = await check("invoice-very-long", () => invoicePdf(inv, lines, long), [3, 7]); has(t, money(inv.total), money(inv.total - inv.paid), SCHOOL.slice(-30), "Ref SMP/26-27/0042 (continued)", long.cin, long.website); assert.ok(!t.includes("..."), "nothing is cut short");
  assert.ok(t.split("Description").length > 3, "the table heading is repeated");
  lines = [line(0, 5), line(1, 12), line(2, 18)]; inv = invoice(lines, { cgst: 0, sgst: 0, igst: 3_000_00 }); t = await check("invoice-mixed-rates", () => invoicePdf(inv, lines, small)); has(t, "IGST", "GST %"); assert.ok(!/IGST \d/.test(t), "no single percentage when rates differ");
  lines = [line(0)]; inv = invoice(lines, { number: null, stage: "draft", issued_on: null, due_on: null, address: "", state: "", gstin: "", email: "", place_of_supply: null });
  t = await check("invoice-draft-empty-fields", () => invoicePdf(inv, lines, bare)); has(t, "This is a draft and not a tax invoice.");
  t = await check("proforma", () => invoicePdf(inv, lines, small, { proforma: true })); has(t, "This is a proforma invoice, not a tax invoice.", money(inv.total));
  inv = invoice(lines, { number: "SMPCN/26-27/0003", due_on: null, note: "Two kits were not delivered, so their price is taken off." });
  await check("credit-note", () => invoicePdf(inv, [{ description: inv.note, hsn: "", qty: 1, gst_pct: 18, amount: inv.subtotal }], small, { title: "Credit note", against: "SMP/26-27/0042" }));
  await check("debit-note", () => invoicePdf(invoice(lines, { number: "SMPDN/26-27/0001", note: "Extra workbooks." }), lines, small, { title: "Debit note", against: "SMP/26-27/0042" }));
  await check("invoice-huge-amounts", () => { const l = [{ ...line(0), qty: 100000, rate: 99_99_999_00, amount: 100000 * 99_99_999_00 }]; return invoicePdf(invoice(l), l, small); });
});

const prop = (o: any = {}, n = 3) => ({ key: "PR-0007", version: 2, academic_year: "2026-27", valid_till: "2026-10-31", owner: "Sample Person", school: { name: "A sample school", contact_name: "A. Contact", contact_role: "Principal", city: "Hyderabad" }, deal: { requirements: "A robotics lab and weekly sessions for classes 6 to 9." }, lines: Array.from({ length: n }, (_, i) => ({ product: ["Robotics lab", "Young inventors programme", "Teacher training"][i % 3], class_from: "6", class_to: "9", students: 1200 + i, unit_price: 1_500_00, gross: (1200 + i) * 1_500_00, ok_pct: 10, net: (1200 + i) * 1_350_00 })), total: 48_60_000_00, gross: 54_00_000_00, discount: 5_40_000_00, advance: 10_00_000_00, terms: "Half in advance, half after the first term.", ...o });
const from = { name: "Sample Person", title: "Sales manager", email: "sample.person@example.test" };

test("Quotations and proposals keep the same order and carry who they are from", async () => {
  const q: any = { key: "QT-0012", created_at: "2026-09-15", valid_till: "2026-10-15", total: 12_34_567_00 }, school = { name: "A sample school", contact_name: "A. Contact", contact_role: "Principal", city: "Hyderabad" }, deal = { product: "Young inventors programme", students: 1200, requirements: "Weekly sessions for classes 6 to 9.", terms: "Half in advance." };
  let t = await check("quotation-small", () => quotePdf(q, deal, school, small, from)); has(t, money(q.total), "Valid until", "15 Oct 2026", "From", from.name, from.email, "Ref QT-0012");
  assert.ok(t.indexOf("Prepared for") < t.indexOf("What it covers") && t.indexOf("Total before GST") < t.indexOf("Terms") && t.lastIndexOf("Valid until") < t.lastIndexOf("From"), "who, what, price, terms, validity, sender");
  t = await check("quotation-very-long", () => quotePdf(q, { ...deal, product: "Young inventors programme with a robotics lab, teacher training and a yearly exhibition", requirements: TERMS.slice(0, 1400), terms: TERMS }, { ...school, name: SCHOOL, city: ADDRESS }, long, from), [2, 4]); has(t, "24. Made-up sample term");
  await check("quotation-empty-fields", () => quotePdf({ key: "QT-0013", total: 0, created_at: "2026-09-15" }, {}, { name: "A sample school" }, bare));
  t = await check("proposal-small", () => proposalPdf(prop(), small, from), [1, 2]); has(t, money(48_60_000_00), "Payment terms", from.email, "Ref PR-0007");
  t = await check("proposal-very-long", () => proposalPdf(prop({ terms: TERMS, school: { name: SCHOOL, contact_name: "Dr. Venkata Naga Surya Lakshmi Narasimha Rao Chintalapati", contact_role: "Director of Academics and Principal", city: "Hyderabad" }, deal: { requirements: TERMS.slice(0, 1500) } }, 60), long), [4, 7]); has(t, "24. Made-up sample term", "From", "Sample Person");
  await check("proposal-empty-fields", () => proposalPdf(prop({ owner: null, discount: 0, advance: 0, terms: "", valid_till: null, school: { name: "A sample school" }, deal: {} }, 1), bare));
});

test("A heading is never left alone at the foot, whatever comes before it", async () => {
  for (let n = 20; n < 60; n++) {
    puts = []; const d = page(small, { title: "Letter" }); for (let i = 0; i < n; i++) d.para(`Line ${i}.`); d.block("Payment terms", TERMS.slice(0, 700)); await finish(d);
    const head = puts.find((p) => p.s === "Payment terms")!, under = puts.filter((p) => p.page === head.page && p.body && p.y > head.y);
    assert.ok(under.length >= 2, `${n} paragraphs: ${under.length} lines under the heading`);
  }
});

test("Rupees print as a sign, and another script is named instead of turning into question marks", async () => {
  assert.equal(clean("₹ 5,000 — “terms” ✓ 🎉"), "₹ 5,000 — “terms” ✓ "); assert.equal(clean("Ravi రవి కుమార్ Kumar"), `Ravi ${OTHER} Kumar`); assert.ok(unprintable("रवि")); assert.ok(!unprintable("Zoë Łukasz ₹"));
  const t = await check("other-script", () => invoicePdf(invoice([line(0)], { bill_to: "శ్రీ School", note: "Fee ₹ 5,000 – as agreed." }), [line(0)], small)); has(t, OTHER, "Fee ₹ 5,000 – as agreed."); assert.ok(!t.includes("??"));
});

/* ───────── documents printed from records */
let w: World, W: World["who"];
const bytes = async (by: Person, path: string) => { const r = await w.app.request("/api" + path, { headers: { cookie: by.cookie } }); const b = Buffer.from(await r.arrayBuffer()); assert.equal(r.status, 200, `${path} answered ${r.status}: ${b.subarray(0, 200)}`); return b; };
const NAME = "Venkata Naga Surya Lakshmi Narasimha Subrahmanya Sai Krishna Chaitanya Chintalapati Venkateswara Rao";
before(async () => { w = await world("2026-09-15"); W = w.who; await w.db.q("insert into setting(key,value) values('company',$1) on conflict(key) do update set value=excluded.value", [JSON.stringify(long)]); });
after(async () => { setClock(null); proto.text = real; await w.db.close(); });

test("Salary slip, with and without details, short and long", async () => {
  await W.shabana.post(`/people/${W.fellow1.id}/pay`, { salary_month: 9_99_999_00 }); await W.shabana.post(`/people/${W.clerk.id}/pay`, { salary_month: 25_000_00 });
  await w.db.q("update person set name=$2, title='Senior associate, learning programmes and school partnerships', employee_code='SMP-000123' where id=$1", [W.fellow1.id, NAME]);
  await W.fellow1.post("/me/bank", { holder: "Sample Holder", account: "111122223333", account_again: "111122223333", ifsc: "SMPL0000123", bank_name: "Sample Cooperative Urban Bank of Hyderabad, Financial District Branch", pan: "ABCDE1234F", uan: "100200300400", why: "New account" });
  const roll = (await W.shabana.post("/payroll", { month: "2026-08-01" })).id;
  has(await check("payslip-draft-empty-fields", () => bytes(W.shabana, `/doc/payslip/${roll}/${W.clerk.id}/pdf`)), "Net salary", "25,000.00");
  await W.shabana.post(`/payroll/${roll}/waiting`); await W.dileep.post(`/payroll/${roll}/approved`); await W.shabana.post(`/payroll/${roll}/paid`);
  const t = await check("payslip-very-long", () => bytes(W.fellow1, `/doc/payslip/${roll}/${W.fellow1.id}/pdf`), [1, 2]); has(t, "100200300400", "XXXX XXXX 3333", "Venkateswara Rao", "9,99,999.00", "₹");
});

const PARA = "This is made-up sample wording, written only to show how a long letter runs from one page to the next without leaving a single line or the signature on its own.";
test("All eleven letters and a template preview", async () => {
  const types = ["offer", "revised_offer", "appointment", "confirmation", "increment", "promotion", "probation", "employment", "relieving", "experience", "relieving_experience"];
  await w.db.q("insert into setting(key,value) values('signatory',$1) on conflict(key) do update set value=excluded.value", [JSON.stringify({ name: "Sample Signatory", title: "Director" })]);
  await w.db.q("update person_private set address=$2 where person_id=$1", [W.fellow1.id, ADDRESS]);
  const rows = (await W.shabana.get("/letters/templates")).rows;
  for (const type of types) {
    const tpl = rows.find((t: any) => t.type === type); if (!tpl) continue;
    const { id } = await W.shabana.post("/letters", { type, person_id: W.fellow1.id, fields: { designation: "Senior associate, learning programmes", joining_date: "2026-06-01", last_working_date: "2026-10-20", salary_month: "₹ 30,000", new_salary_month: "₹ 33,000", new_designation: "Programme lead", effective_date: "2026-10-01" } });
    await check(`letter-${type}`, () => bytes(W.shabana, `/letters/${id}/pdf`), [1, 2]);
  }
  assert.ok(types.every((type) => rows.some((t: any) => t.type === type)), "every kind has a starter template");
  const tpl = await W.shabana.post("/letters/templates", { type: "appointment", name: "Very long", body: `Dear {{name}},\n\n${Array.from({ length: 30 }, (_, i) => `${i + 1}. ${PARA}`).join("\n\n")}\n\nTerms:\n\n${PARA}\n\nWith regards.` });
  await check("template-preview-very-long", () => bytes(W.shabana, `/letters/templates/${tpl.id}/pdf`), [3, 5]);
  // every length around a page break: the signature is never alone
  for (let n = 1; n <= 14; n++) { puts = []; const d = page(long, { title: "Letter" }); d.para(Array.from({ length: n }, () => PARA + " " + PARA).join("\n\n"), { s: 10.5, gap: 4, keep: d.signHeight({ name: "A", title: "B" }) }); d.sign({ name: "A. Signatory", title: "Director" }); await finish(d); const sig = puts.find((p) => p.s === "A. Signatory")!; assert.ok(puts.some((p) => p.page === sig.page && p.body && p.s.length > 20 && !p.s.startsWith("For ")), `${n}: wording on the signature's page`); }
});

test("Receipt, supplier payment and reimbursement", async () => {
  const school = await w.id("insert into school(key,name,city) values('S-9001',$1,'Hyderabad') returning id", [SCHOOL]);
  const inv = await W.shabana.post("/fin/invoices", { school_id: school, bill_to: SCHOOL, address: ADDRESS, state: "Telangana", lines: [{ description: "Sample programme", hsn: "9992", qty: 100, rate: 1_234_50, gst_pct: 18 }] });
  await W.dileep.post(`/fin/invoices/${inv.id}/approve`); await W.shabana.post(`/fin/invoices/${inv.id}/receive`, { amount: 1_00_000_00, tds: 1_000_00, reference: "UTR-SAMPLE-000000000001" });
  const rec = (await w.db.one("select id from receipt where invoice_id=$1", [inv.id]))!.id; has(await check("receipt-long", () => bytes(W.shabana, `/doc/receipt/${rec}/pdf`)), "1,00,000.00", "UTR-SAMPLE-000000000001");
  const vendor = (await W.stores.post("/r/vendor", { name: "Sample Paper, Printing and Packaging Mills (made up), Cherlapally Industrial Area", terms_days: 20 })).id, bill = await W.shabana.post("/fin/bills", { vendor_id: vendor, title: "Workbooks and kits for the second term, printed and delivered to each school", account: "6900", dept: "FIN", amount: 8_00_000_00, vendor_ref: "SPM/2026/000123", files: [await upload(w, W.shabana)] });
  await W.shabana.post(`/fin/bills/${bill.id}/approve`); await W.dileep.try("POST", `/fin/bills/${bill.id}/approve`); await W.shabana.post(`/fin/bills/${bill.id}/pay`, { amount: 3_00_000_00, reference: "UTR-SAMPLE-78", proof: [await upload(w, W.shabana, "advice.pdf")] });
  const pay = (await w.db.one("select id from bill_payment where bill_id=$1", [bill.id]))!.id; has(await check("payment-acknowledgement-long", () => bytes(W.dileep, `/doc/bill-payment/${pay}/pdf`)), "3,00,000.00");
  const claim = await W.fellow1.post("/requests", { type: "expense", title: "Train to Warangal and back for the school exhibition, with a taxi from the station", detail: TERMS.slice(0, 700), amount: 900_00, account: "6400", files: [await upload(w, W.fellow1, "ticket.pdf")] });
  await W.dileep.try("POST", `/requests/${claim.id}/decide`, { yes: true }); await W.arrif.try("POST", `/requests/${claim.id}/decide`, { yes: true }); await W.dileep.try("POST", `/requests/${claim.id}/decide`, { yes: true }); await W.shabana.post(`/requests/${claim.id}/pay`, { reference: "UPI-SAMPLE-9", proof: [await upload(w, W.shabana)] });
  has(await check("reimbursement-long", () => bytes(W.fellow1, `/doc/claim/${claim.id}/pdf`), [1, 2]), "900.00");
});

test("Reports and lists", async () => {
  const rows = Array.from({ length: 70 }, (_, i) => ({ way: i % 4 ? "out" : "in", on_date: "2026-08-04", account: i % 4 ? "6200" : "4000", amount: 1_23_456_00 + i, party: i % 5 ? "Sample Supplier" : SCHOOL, mode: "UPI", reference: `SAMPLE-${i}` }));
  await W.dileep.post("/fin/entries", { rows });
  const q = "?from=2026-04-01&to=2026-09-15", s = await W.shabana.get("/fin/profit" + q), e = await W.shabana.get("/fin/spend" + q);
  has(await check("report-profit", () => bytes(W.shabana, `/doc/report/profit/pdf${q}`), [1, 2]), money(s.income.total), money(s.expense.total));
  await check("report-cash", () => bytes(W.shabana, `/doc/report/cash/pdf${q}`));
  has(await check("report-expenses-long", () => bytes(W.shabana, `/doc/report/expenses/pdf${q}`), [3, 6]), money(e.accounts.reduce((a: number, r: any) => a + r.v, 0)));
  await check("report-trial", () => bytes(W.shabana, `/doc/report/trial/pdf`), [1, 2]);
  for (let i = 0; i < 70; i++) await w.db.q("insert into person(username,name,email,title,depts,joined_on,employee_code) values($1,$2,$3,$4,'{SALES}','2026-06-01',$5)", [`sample${i}`, i % 9 ? `Sample Person ${i}` : NAME, `sample${i}@example.test`, i % 7 ? "Associate" : "Senior associate, learning programmes and school partnerships", `SMP-${1000 + i}`]);
  await check("list-people-long", () => bytes(W.shabana, "/doc/list/people/pdf"), [3, 8]);
  await check("list-candidates-empty", () => bytes(W.shabana, "/doc/list/candidates/pdf"), [1, 3]);
  await check("list-invoices", () => bytes(W.shabana, "/doc/list/invoices/pdf"), [1, 2]);
  await w.db.q("update bill set vendor_ref=$1", ["SPM/2026-27/SECOND-TERM/WORKBOOKS/000123"]);
  await check("list-bills-wide", () => bytes(W.shabana, "/doc/list/bills/pdf"), [1, 2]);
});

/* ───────── email */
test("Every email shows the logo, keeps a text version and escapes what was typed", () => {
  const html = mailShell("Your offer <b>", bodyHtml('Dear <script>alert(1)</script>,\n\nJoin here: https://teams.example.test/x?a=1&b="2".'));
  assert.ok(html.includes(MAIL_LOGO) && html.includes('alt="Skilido"') && html.includes("width=device-width") && html.includes("max-width:520px"));
  assert.ok(!html.includes("<script>") && !html.includes("<b>") && html.includes("&lt;script&gt;")); assert.ok(html.includes('<a href="https://teams.example.test/x?a=1&amp;b=&quot;2&quot;"'), "an https address is a link");
  assert.ok(!bodyHtml("javascript:alert(1) http://plain.example.test").includes("<a "));
  const m = codeMail("Ravi", "123456", "1 Sample Road"); assert.ok(m.html.includes(MAIL_LOGO) && m.text.includes("\n123456\n") && !m.html.includes("<a "));
  if (process.env.DOCS_OUT) { const demo = bodyHtml("Dear A sample school,\n\nPlease find invoice SMP/26-27/0042 for ₹1,23,456, due on 30 Sep 2026.\n\nPay to: Sample Bank, A/c 000111222333\n\nThank you,\nSample Company"); writeFileSync(`${process.env.DOCS_OUT}/email-invoice.html`, mailShell("Invoice SMP/26-27/0042", demo)); writeFileSync(`${process.env.DOCS_OUT}/email-code.html`, m.html); }
});
