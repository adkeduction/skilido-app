// The invoice a customer receives, on the Skilido letterhead (brand.ts). Amounts are in INR; the standard PDF fonts have no rupee sign, so the currency is named once at the top.
import { STATES } from "./gst.ts"; import { INK as ink, NAVY, TINT, SOFT as soft, L, R, W, clean, day, finish, money, page, type Page } from "./brand.ts";
import type { Company } from "./finance.ts";
import type { Row } from "./db.ts";
export function words(p: number): string { const a = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" "), b = "x x twenty thirty forty fifty sixty seventy eighty ninety".split(" "); const f = (n: number): string => n < 20 ? a[n] : n < 100 ? b[(n / 10) | 0] + (n % 10 ? "-" + a[n % 10] : "") : n < 1000 ? `${a[(n / 100) | 0]} hundred${n % 100 ? " " + f(n % 100) : ""}` : n < 1e5 ? `${f((n / 1000) | 0)} thousand${n % 1000 ? " " + f(n % 1000) : ""}` : n < 1e7 ? `${f((n / 1e5) | 0)} lakh${n % 1e5 ? " " + f(n % 1e5) : ""}` : `${f(Math.floor(n / 1e7))} crore${n % 1e7 ? " " + f(n % 1e7) : ""}`; const r = Math.floor(p / 100), q = p % 100, s = `${f(r)} rupees${q ? ` and ${f(q)} paise` : ""} only`; return s[0].toUpperCase() + s.slice(1); }
const Y0 = 98, text = (d: Page) => (s: any, x: number, y: number, o: any = {}) => d.t(s, x, y, { s: 9.5, ...o });
/** Who the document is from, at the left under the band, and its particulars at the right. Returns the y under both. */
function opening(d: Page, co: Company, meta: string[][]) { const t = text(d); const y = t([co.address, co.gstin && `GSTIN ${co.gstin}`, co.email, co.phone].filter(Boolean).join("\n"), L, Y0, { c: soft, w: 260 }); meta.forEach(([k, v], i) => { t(k, 347, Y0 + i * 15, { c: soft, w: 80 }); t(v, 417, Y0 + i * 15, { w: 130, a: "right" }); }); return Math.max(y, Y0 + meta.length * 15) + 14; }
/** A tax invoice, a credit note or a debit note (`as.title`), or the same invoice before approval printed as a proforma (`as.proforma`). Every figure is the record's own. */
export function invoicePdf(inv: Row, lines: Row[], co: Company, as: { title?: string; against?: string; proforma?: boolean } = {}): Promise<Buffer> {
  const d = page(co, { title: as.proforma ? "Proforma invoice" : inv.stage === "draft" ? `Draft ${(as.title || "invoice").toLowerCase()}` : as.title || "Tax invoice" }), t = text(d); d.info.Title = clean(`${as.proforma ? "Proforma invoice" : as.title || "Invoice"} ${inv.number || "draft"}`);
  const meta = [["Number", as.proforma ? "None, not a tax invoice" : inv.number || "Given on approval"], ["Date", day(inv.issued_on) || "-"], ...(as.against ? [["Against invoice", as.against]] : []), ...(inv.due_on ? [["Due", day(inv.due_on)]] : as.title ? [] : [["Due", "-"]]), ...(inv.place_of_supply && STATES[inv.place_of_supply] ? [["Place of supply", `${inv.place_of_supply} ${STATES[inv.place_of_supply]}`]] : []), ["Currency", "INR"]];
  d.y = opening(d, co, meta); let y = d.cards([{ label: "Bill to", name: inv.bill_to, lines: [inv.address, inv.state, inv.gstin && `GSTIN ${inv.gstin}`, inv.email] }]);
  const band = (y: number, h: number, c: string) => { d.save().roundedRect(L, y, W, h, 6).fill(c).restore(); };
  const X = [L + 8, 290, 345, 400, 447], w = [224, 45, 50, 50, 92], head = () => { band(y, 22, TINT); ["Description", "HSN/SAC", "Qty", "GST %", "Amount"].forEach((h, i) => t(h, X[i], y + 7, { c: NAVY, b: 1, w: w[i], a: i > 1 ? "right" : "left", s: 8.5 })); y += 30; }; head();
  for (const l of lines) { d.font("Helvetica").fontSize(9.5); const h = d.heightOfString(clean(l.description), { width: w[0], lineGap: 2 }); if (y + h > 720) { d.addPage(); y = Y0; head(); } t(l.description, X[0], y, { w: w[0] }); t(l.hsn || "-", X[1], y, { w: w[1] }); t(Number(l.qty), X[2], y, { w: w[2], a: "right" }); t(Number(l.gst_pct), X[3], y, { w: w[3], a: "right" }); t(money(l.amount), X[4], y, { w: w[4], a: "right" }); y += h + 12; d.line(y - 6); }
  if (y > 590) { d.addPage(); y = Y0; } y += 4; const row = (k: string, v: number, b = 0) => { const grand = k === "Total"; if (grand) { y += 2; d.save().roundedRect(320, y, R - 320, 28, 7).fill(NAVY).restore(); y += 9; } t(k, 332, y, { c: grand ? "#ffffff" : b ? ink : soft, w: 110, b, s: grand ? 11 : 9.5 }); t(money(v), 439, y, { w: 100, a: "right", b, c: grand ? "#ffffff" : ink, s: grand ? 11 : 9.5 }); y += grand ? 27 : 17; }; row("Before GST", inv.subtotal); if (inv.igst) row("IGST", inv.igst); else { row("CGST", inv.cgst); row("SGST", inv.sgst); } row("Total", inv.total, 1); if (inv.paid) { row("Received", inv.paid); row("Balance due", inv.total - inv.paid, 1); }
  y += 8; y = t(words(inv.total), L, y, { c: soft, w: W }) + 16; if (co.bank) { d.y = y; y = d.cards([{ label: "Pay to", name: co.bank }]); } if (inv.note) y = t(inv.note, L, y, { c: soft, w: W }) + 12; if (inv.stage === "void") t("VOID", L, y, { b: 1, s: 20, c: "#B42318" });
  if (as.proforma) t("This is a proforma invoice, not a tax invoice. It has no invoice number. A numbered tax invoice follows once it is approved.", L, y, { b: 1, w: W }); else if (inv.stage === "draft") t(`This is a draft and not a ${as.title ? as.title.toLowerCase() : "tax invoice"}.`, L, y, { c: soft, w: W });
  return finish(d);
}

/** The quotation a school receives: what it covers, the price, and until when it holds. */
export function quotePdf(q: Row, deal: Row, school: Row, co: Company): Promise<Buffer> {
  const d = page(co, { title: "Quotation" }), t = text(d); d.info.Title = clean(`Quotation ${q.key}`);
  d.y = opening(d, co, [["Number", q.key], ["Date", day(q.created_at)], ["Valid until", day(q.valid_till) || "-"], ["Currency", "INR"]]); d.cards([{ label: "Prepared for", name: school.name || q.title, lines: [school.contact_name && `Attention: ${school.contact_name}`, school.city] }]);
  const what = [deal.product || q.title, deal.students && `${Number(deal.students).toLocaleString("en-IN")} students`].filter(Boolean).join(", ");
  d.grid([{ h: "What it covers", w: 379 }, { h: "Amount (INR)", w: 120, a: "right" }], [[what, money(q.total || 0)]]); d.hero("Total before GST", `INR ${money(q.total || 0)}`, words(q.total || 0)); let y = d.y;
  for (const [k, v] of [["What we understood you need", deal.requirements], ["Terms", deal.terms]]) if (v) { t(k, L, y, { c: soft }); y = t(v, L, y + 14, { w: W }) + 14; } t("GST is added at the rate that applies on the invoice date.", L, y, { c: soft, w: W });
  return finish(d);
}

/** The proposal a school receives. Only an approved one is ever printed, with the figures that were approved. */
export function proposalPdf(q: Row, co: Company): Promise<Buffer> {
  const d = page(co, { title: "Proposal" }), t = text(d), s = q.school, classes = (l: Row) => (l.class_from === l.class_to ? `Class ${l.class_from || "UKG"}` : `Classes ${l.class_from || "UKG"} to ${l.class_to}`); d.info.Title = clean(`Proposal ${q.key}`);
  d.y = opening(d, co, [["Number", q.key], ["Version", String(q.version)], ["Academic year", q.academic_year], ["Valid until", day(q.valid_till) || "-"], ["Currency", "INR"]]); d.cards([{ label: "Prepared for", name: s.name, lines: [s.contact_name && `Attention: ${s.contact_name}${s.contact_role ? `, ${s.contact_role}` : ""}`, s.city] }]);
  d.grid([{ h: "Programme", w: 165 }, { h: "Students", w: 55, a: "right" }, { h: "Rate", w: 60, a: "right" }, { h: "Standard", w: 75, a: "right" }, { h: "Discount", w: 60, a: "right" }, { h: "Price", w: 84, a: "right" }], q.lines.map((l: Row) => [`${l.product}, ${classes(l)}`, Number(l.students).toLocaleString("en-IN"), money(l.unit_price), money(l.gross), `${Number(l.ok_pct || 0)}%`, money(l.net)]));
  d.hero("Total before GST", `INR ${money(q.total)}`, words(q.total)); let y = d.y;
  if (y > 620) { d.addPage(); y = Y0; }
  for (const [k, v] of [["Discount", q.discount ? `INR ${money(q.discount)} off the standard price of INR ${money(q.gross)}` : ""], ["Advance on signing", q.advance ? `INR ${money(q.advance)}` : ""], ["What we understood you need", q.deal.requirements], ["Payment terms", q.terms]]) if (v) { t(k, L, y, { c: soft }); y = t(v, L, y + 14, { w: W }) + 14; }
  t("GST is added at the rate that applies on the invoice date.", L, y, { c: soft, w: W });
  return finish(d);
}
