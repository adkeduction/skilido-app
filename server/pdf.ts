// The invoice, quotation and proposal a customer receives, on the Skilido letterhead (brand.ts). Amounts are in rupees.
import { STATES } from "./gst.ts"; import { INK as ink, NAVY, SOFT as soft, L, clean, day, finish, money, page, type Page } from "./brand.ts";
import type { Company } from "./finance.ts";
import type { Q, Row } from "./db.ts";
export function words(p: number): string { const a = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" "), b = "x x twenty thirty forty fifty sixty seventy eighty ninety".split(" "); const f = (n: number): string => n < 20 ? a[n] : n < 100 ? b[(n / 10) | 0] + (n % 10 ? "-" + a[n % 10] : "") : n < 1000 ? `${a[(n / 100) | 0]} hundred${n % 100 ? " " + f(n % 100) : ""}` : n < 1e5 ? `${f((n / 1000) | 0)} thousand${n % 1000 ? " " + f(n % 1000) : ""}` : n < 1e7 ? `${f((n / 1e5) | 0)} lakh${n % 1e5 ? " " + f(n % 1e5) : ""}` : `${f(Math.floor(n / 1e7))} crore${n % 1e7 ? " " + f(n % 1e7) : ""}`; const r = Math.floor(p / 100), q = p % 100, s = `${f(r)} rupees${q ? ` and ${f(q)} paise` : ""} only`; return s[0].toUpperCase() + s.slice(1); }
const inr = (p: number) => `₹ ${money(p)}`;
/** Who the document is from, at the left under the band, and its particulars at the right. */
function opening(d: Page, co: Company, meta: string[][]) {
  const top = d.y, left = d.t([co.address, co.gstin && `GSTIN ${co.gstin}`, co.email, co.phone].filter(Boolean).join("\n"), L, top, { s: 9.5, c: soft, w: 250 }); let y = top;
  for (const [k, v] of meta) { const end = d.t(v, d.R - 130, y, { s: 9.5, w: 130, a: "right" }); d.y = y; d.t(k, d.R - 215, y, { s: 9.5, c: soft, w: 82 }); y = Math.max(end, d.y) + 1; }
  d.y = Math.max(left, y) + 14;
}
/** A tax invoice, a credit note or a debit note (`as.title`), or the same invoice before approval printed as a proforma (`as.proforma`). Every figure is the record's own. */
export function invoicePdf(inv: Row, lines: Row[], co: Company, as: { title?: string; against?: string; proforma?: boolean } = {}): Promise<Buffer> {
  const d = page(co, { title: as.proforma ? "Proforma invoice" : inv.stage === "draft" ? `Draft ${(as.title || "invoice").toLowerCase()}` : as.title || "Tax invoice", ref: as.proforma ? null : inv.number }); d.info.Title = clean(`${as.proforma ? "Proforma invoice" : as.title || "Invoice"} ${inv.number || "draft"}`);
  opening(d, co, [["Number", as.proforma ? "None, not a tax invoice" : inv.number || "Given on approval"], ["Date", day(inv.issued_on) || "-"], ...(as.against ? [["Against invoice", as.against]] : []), ...(inv.due_on ? [["Due", day(inv.due_on)]] : as.title ? [] : [["Due", "-"]]), ...(inv.place_of_supply && STATES[inv.place_of_supply] ? [["Place of supply", `${inv.place_of_supply} ${STATES[inv.place_of_supply]}`]] : []), ["Currency", "INR"]]);
  d.cards([{ label: "Bill to", name: inv.bill_to, lines: [inv.address, inv.state, inv.gstin && `GSTIN ${inv.gstin}`, inv.email] }]);
  d.grid([{ h: "Description", w: 175 }, { h: "HSN/SAC", w: 56 }, { h: "Qty", w: 44, a: "right" }, { h: "Rate (₹)", w: 82, a: "right" }, { h: "GST %", w: 50, a: "right" }, { h: "Amount (₹)", w: 92, a: "right" }], lines.map((l) => [l.description, l.hsn || "-", Number(l.qty), money(l.rate != null ? Number(l.rate) : Math.round(l.amount / (Number(l.qty) || 1))), Number(l.gst_pct), money(l.amount)]));
  // the percentage is named beside the tax only when every line carries the same one; otherwise each line's own column says it
  const rates = [...new Set(lines.map((l) => Number(l.gst_pct)))], pct = (part: number) => (rates.length === 1 ? ` ${rates[0] / part}%` : "");
  const sums: [string, number, number?][] = [["Before GST", inv.subtotal], ...((inv.igst ? [[`IGST${pct(1)}`, inv.igst]] : [[`CGST${pct(2)}`, inv.cgst], [`SGST${pct(2)}`, inv.sgst]]) as [string, number][]), ["Total", inv.total, 2], ...((inv.paid ? [["Received", inv.paid], ["Balance due", inv.total - inv.paid, 1]] : []) as [string, number, number?][])];
  // the total, the amount in words and where to pay stay together
  const said = words(inv.total), tall = sums.reduce((a, [, , b]) => a + (b === 2 ? 31 : 17), 8) + d.tall(said, d.W, { s: 9.5 }) + 16 + (co.bank ? d.tall(co.bank, d.W - 28, { b: 1, s: 12 }) + 54 : 0);
  let y = d.room(tall) + 4;
  for (const [k, v, b] of sums) {
    const grand = b === 2, o = { b, s: grand ? 11 : 9.5 }; if (grand) { y += 2; d.save().roundedRect(d.R - 227, y, 227, 28, 7).fill(NAVY).restore(); y += 7; }
    d.t(k, d.R - 215, y, { ...o, c: grand ? "#ffffff" : b ? ink : soft, w: 78 }); const said = money(v); let z = o.s; while (z > 6 && d.split(said, 4000, { ...o, s: z, a: "right" }).length && d.widthOfString(said, { features: ["tnum"] } as any) > 132) z -= 0.25; d.t(said, d.R - 140, y, { ...o, s: z, w: 132, a: "right", c: grand ? "#ffffff" : ink }); y += grand ? 29 : 17;
  }
  d.y = d.t(said, L, y + 4, { s: 9.5, c: soft, w: d.W }) + 16; if (co.bank) d.cards([{ label: "Pay to", name: co.bank }]);
  d.block("Note", inv.note, { s: 9.5, c: soft });
  if (inv.stage === "void") { d.room(32); d.y = d.t("VOID", L, d.y, { b: 1, s: 20, c: "#B42318" }) + 8; }
  if (as.proforma) d.para("This is a proforma invoice, not a tax invoice. It has no invoice number. A numbered tax invoice follows once it is approved.", { b: 1, s: 9.5 }); else if (inv.stage === "draft") d.para(`This is a draft and not a ${as.title ? as.title.toLowerCase() : "tax invoice"}.`, { s: 9.5, c: soft });
  return finish(d);
}

export type Sender = { name?: string | null; title?: string | null; email?: string | null; phone?: string | null };
/** Who a quotation or proposal comes from: the work details on their record. Personal phone numbers are not read. */
export const senderOf = async (q: Q, person: string | null | undefined): Promise<Sender | undefined> => (person ? ((await q.one("select name, title, email from person where id=$1", [person])) as Sender | undefined) : undefined);
/** What follows the price, in the same order on both: terms, how long it holds, and who to speak to. */
function closing(d: Page, co: Company, blocks: [string, any][], until: any, from?: Sender) {
  const gst = "GST is added at the rate that applies on the invoice date.", who = from?.name ? [from.name, from.title, co.name, from.email, from.phone].filter(Boolean).join("\n") : "";
  // how long it holds and who it is from sit side by side, and whatever comes last before them goes with them, so they never open a page alone
  const till = day(until), foot = till || who ? 20 + Math.max(till ? d.tall(till, 130) : 0, who ? d.tall(who, d.W - 170, { gap: 3 }) : 0) : 0, shown = blocks.filter(([, v]) => String(v ?? "").trim());
  shown.forEach(([k, v], i) => d.block(k, v, i === shown.length - 1 ? { keep: d.tall(gst, d.W, { gap: 3.5 }) + 10 + foot } : {}));
  d.para(gst, { c: soft, keep: foot }); if (!foot) return;
  const y = d.room(foot), head = { s: 9, b: 1, c: NAVY };
  if (till) { d.y = d.t("Valid until", L, y, head) + 3; d.t(till, L, d.y, { w: 130 }); }
  if (who) { const x = till ? L + 170 : L; d.y = d.t("From", x, y, head) + 3; d.t(who, x, d.y, { w: d.W - 170, gap: 3 }); }
  d.y = y + foot;
}

/** The quotation a school receives: what it covers, the price, and until when it holds. */
export function quotePdf(q: Row, deal: Row, school: Row, co: Company, from?: Sender): Promise<Buffer> {
  const d = page(co, { title: "Quotation", ref: q.key }); d.info.Title = clean(`Quotation ${q.key}`);
  opening(d, co, [["Number", q.key], ["Date", day(q.created_at)], ["Valid until", day(q.valid_till) || "-"], ["Currency", "INR"]]);
  d.cards([{ label: "Prepared for", name: school.name || q.title, lines: [school.contact_name && `Attention: ${school.contact_name}${school.contact_role ? `, ${school.contact_role}` : ""}`, school.city] }]);
  const what = [deal.product || q.title, deal.students && `${Number(deal.students).toLocaleString("en-IN")} students`].filter(Boolean).join(", ");
  d.grid([{ h: "What it covers", w: 379 }, { h: "Amount (₹)", w: 120, a: "right" }], [[what, money(q.total || 0)]]); d.hero("Total before GST", inr(q.total || 0), words(q.total || 0));
  closing(d, co, [["What we understood you need", deal.requirements], ["Terms", deal.terms]], q.valid_till, from);
  return finish(d);
}

/** The proposal a school receives. Only an approved one is ever printed, with the figures that were approved. */
export function proposalPdf(q: Row, co: Company, from: Sender | undefined = q.owner ? { name: q.owner } : undefined): Promise<Buffer> {
  const d = page(co, { title: "Proposal", ref: q.key }), s = q.school, classes = (l: Row) => (l.class_from === l.class_to ? `Class ${l.class_from || "UKG"}` : `Classes ${l.class_from || "UKG"} to ${l.class_to}`); d.info.Title = clean(`Proposal ${q.key}`);
  opening(d, co, [["Number", q.key], ["Version", String(q.version)], ["Academic year", q.academic_year], ["Valid until", day(q.valid_till) || "-"], ["Currency", "INR"]]);
  d.cards([{ label: "Prepared for", name: s.name, lines: [s.contact_name && `Attention: ${s.contact_name}${s.contact_role ? `, ${s.contact_role}` : ""}`, s.city] }]);
  d.grid([{ h: "Programme", w: 135 }, { h: "Students", w: 56, a: "right" }, { h: "Rate (₹)", w: 66, a: "right" }, { h: "Standard (₹)", w: 84, a: "right" }, { h: "Discount", w: 58, a: "right" }, { h: "Price (₹)", w: 100, a: "right" }], q.lines.map((l: Row) => [`${l.product}, ${classes(l)}`, Number(l.students).toLocaleString("en-IN"), money(l.unit_price), money(l.gross), `${Number(l.ok_pct || 0)}%`, money(l.net)]));
  d.hero("Total before GST", inr(q.total), words(q.total));
  closing(d, co, [["Discount", q.discount ? `${inr(q.discount)} off the standard price of ${inr(q.gross)}` : ""], ["Advance on signing", q.advance ? inr(q.advance) : ""], ["What we understood you need", q.deal.requirements], ["Payment terms", q.terms]], q.valid_till, from);
  return finish(d);
}
