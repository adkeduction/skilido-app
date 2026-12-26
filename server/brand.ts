// The Skilido letterhead. Every formal document (invoices, receipts, payslips, statements, HR letters) is drawn on it, so they all look like one company's paper.
// Nothing here is invented: the footer prints only the company details that are set in Settings, and the signatory block prints only the name and title it is given.
import { LOGO } from "./logo.ts"; import PDF from "pdfkit";
import type { Company } from "./finance.ts";
export const NAVY = "#16235a", BLUE = "#1f55c4", SUN = "#ffc12c", TINT = "#f2f5fc", INK = "#131b33", SOFT = "#5f6880", RULE = "#e3e7f0", L = 48, R = 547, W = R - L, TOP = 124, END = 752, /** The height the signatory block needs. */ SIGN = 112;
export const money = (p: number) => (p / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }), day = (d: any) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "");
/** The standard PDF fonts have no rupee sign and no curly quotes. */
export const clean = (s: any) => String(s ?? "").replace(/₹\s*/g, "Rs. ").replace(/[–—−]/g, "-").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[^\x20-\xFF\n]/g, "?");
export type Head = { title: string; ref?: string | null; date?: string | null; /** true for the usual line, or the line itself */ confidential?: boolean | string; /** Large grey word across every page, for a document that is not final. */ stamp?: string };
type TextOpt = { b?: boolean | number; s?: number; c?: string; w?: number; a?: "left" | "right" | "center" | "justify"; gap?: number };
export type Col = { h: string; w: number; a?: "left" | "right" };
export type Page = PDFKit.PDFDocument & {
  co: Company; head: Head; out: Buffer[]; done: Promise<Buffer>;
  /** Text at a fixed place. Returns the y under it. */ t(s: any, x: number, y: number, o?: TextOpt): number;
  /** Starts a new page when fewer than h points are left. Returns the y to write at. */ room(h: number): number;
  /** Paragraphs separated by blank lines, flowing across pages. `keep` points are left free under the last one, so what follows (the signatory) is never alone on a page. */ para(text: any, o?: TextOpt & { keep?: number }): number;
  /** Label and value rows. */ kv(rows: [string, any][], o?: { x?: number; kw?: number; w?: number }): number;
  /** A table whose heading is repeated on every page it runs onto. `foot` rows are bold totals. */ grid(cols: Col[], rows: any[][], o?: { foot?: any[][] }): number;
  /** Totals at the right: label, amount, bold. */ totals(rows: [string, any, (boolean | number)?][]): number;
  /** Who signs: space to sign, then the name and title given. A picture is drawn only when the CEO approves a letter (letters.ts). */ sign(o: { name: string; title?: string; forCo?: boolean; image?: Buffer; note?: string }): number;
  line(y?: number): number;
  /** Tinted panels side by side: who it is for, what it is about. */ cards(items: { label: string; name: string; lines?: any[] }[]): number;
  /** The one figure the document exists for, on a navy panel. */ hero(label: string, value: string, note?: string): number;
  /** A small heading over a part of a report. */ section(title: string): number;
};
/** A pdfkit document with the letterhead in place. Finish it with `finish`. */
export function page(co: Company, head: Head): Page {
  const d = new PDF({ size: "A4", bufferPages: true, margins: { top: TOP, bottom: 841.89 - END, left: L, right: 595.28 - R }, info: { Title: clean(`${head.title}${head.ref ? " " + head.ref : ""}`), Author: clean(co?.name || "") } }) as Page, out: Buffer[] = [];
  d.co = co || ({} as Company); d.head = head; d.out = out; d.done = new Promise((ok, no) => { d.on("data", (x: Buffer) => out.push(x)); d.on("end", () => ok(Buffer.concat(out))); d.on("error", no); });
  const font = (o: TextOpt = {}) => d.font(o.b ? "Helvetica-Bold" : "Helvetica").fontSize(o.s || 10).fillColor(o.c || INK);
  d.t = (s, x, y, o = {}) => { font(o).text(clean(s), x, y, { width: o.w || 240, align: o.a || "left", lineGap: o.gap ?? 2 }); return d.y; };
  d.room = (h) => { if (d.y + h > END) d.addPage(); return d.y; };
  d.line = (y = d.y) => { d.moveTo(L, y).lineTo(R, y).lineWidth(0.75).strokeColor(RULE).stroke(); return y; };
  d.para = (text, o = {}) => { const ps = clean(text).split(/\n{2,}/).map((x) => x.trim()).filter(Boolean); for (const [i, p] of ps.entries()) { const t = { width: o.w || W, lineGap: o.gap ?? 3.5 }, h = font(o).heightOfString(p, t), last = i === ps.length - 1 && !!o.keep; d.room(last && h < 300 ? h + o.keep! + 9 : Math.min(h, 28)); font(o).text(p, L, d.y, { width: o.w || W, align: o.a || "left", lineGap: o.gap ?? 3.5 }); d.y += 9; } return d.y; };
  d.kv = (rows, o = {}) => { const x = o.x ?? L, kw = o.kw ?? 150, w = (o.w ?? W) - kw; for (const [k, v] of rows.filter(([, v]) => v != null && v !== "")) { font(); const h = Math.max(d.heightOfString(clean(v), { width: w, lineGap: 2 }), d.heightOfString(clean(k), { width: kw - 10, lineGap: 2 })); const y = d.room(h + 6); d.t(k, x, y, { c: SOFT, w: kw - 10 }); d.t(v, x + kw, y, { w }); d.y = y + h + 6; } return d.y; };
  d.grid = (cols, rows, o = {}) => {
    const cw = (i: number) => cols[i].w - 16, xs = cols.map((_, i) => L + 8 + cols.slice(0, i).reduce((a, c) => a + c.w, 0)), fill = (y: number, h: number, c: string, r = 0) => { d.save().roundedRect(L, y, W, h, r).fill(c).restore(); };
    const head = () => { const y = d.y; fill(y, 22, TINT, 6); cols.forEach((c, i) => d.t(c.h, xs[i], y + 7, { c: NAVY, b: 1, s: 8.5, w: cw(i), a: c.a })); d.y = y + 28; };
    const row = (r: any[], kind: "row" | "sum" | "grand" = "row") => { const b = kind !== "row"; font({ b }); const h = Math.max(...r.map((v, i) => d.heightOfString(clean(v), { width: cw(i), lineGap: 2 }))), pad = kind === "grand" ? 18 : 11; if (d.y + h + pad + 4 > END) { d.addPage(); head(); } const y = d.y; if (kind === "grand") fill(y, h + 16, NAVY, 7); r.forEach((v, i) => d.t(v, xs[i], y + (kind === "grand" ? 8 : 0), { w: cw(i), a: cols[i].a, b, c: kind === "grand" ? "#ffffff" : INK })); d.y = y + h + pad; if (kind === "row") { d.line(d.y - 5); } };
    d.room(70); head(); for (const r of rows) row(r); const foot = o.foot || []; if (foot.length) d.y += 3; foot.forEach((r, i) => row(r, i === foot.length - 1 ? "grand" : "sum")); d.y += 4; return d.y;
  };
  d.totals = (rows) => { for (const [k, v, b] of rows) { const y = d.room(18); d.t(k, 330, y, { c: b ? INK : SOFT, w: 110, b }); d.t(v, 447, y, { w: 100, a: "right", b }); d.y = y + 17; } return d.y; };
  d.cards = (items) => { const gap = 12, w = (W - gap * (items.length - 1)) / items.length, body = (x: any) => (x.lines || []).filter(Boolean).join("\n"), h = Math.max(...items.map((x) => { font({ b: 1, s: 12 }); const a = d.heightOfString(clean(x.name), { width: w - 28 }); font({ s: 9 }); return a + (body(x) ? d.heightOfString(clean(body(x)), { width: w - 28, lineGap: 2 }) + 4 : 0); })) + 38; const y = d.room(h + 14); items.forEach((x, i) => { const at = L + i * (w + gap); d.save().roundedRect(at, y, w, h, 10).fill(TINT).restore(); d.save().rect(at, y + 12, 3, 14).fill(SUN).restore(); d.t(x.label, at + 14, y + 12, { c: SOFT, s: 9, w: w - 28 }); const under = d.t(x.name, at + 14, y + 27, { b: 1, s: 12, w: w - 28 }); if (body(x)) d.t(body(x), at + 14, under + 2, { c: SOFT, s: 9, w: w - 28 }); }); d.y = y + h + 16; d.x = L; return d.y; };
  d.hero = (label, value, note) => { font({ s: 9 }); const nh = note ? d.heightOfString(clean(note), { width: W - 40, lineGap: 2 }) : 0, h = 68 + (nh ? nh + 4 : 0), y = d.room(h + 14); d.save().roundedRect(L, y, W, h, 12).fill(NAVY).restore(); d.save().roundedRect(L + 20, y + 16, 26, 4, 2).fill(SUN).restore(); d.t(label, L + 20, y + 28, { c: "#c3cdf0", s: 10, w: 200 }); d.t(value, L + 180, y + 20, { c: "#ffffff", b: 1, s: 26, w: W - 200, a: "right" }); if (note) d.t(note, L + 20, y + 58, { c: "#c3cdf0", s: 9, w: W - 40 }); d.y = y + h + 16; d.x = L; return d.y; };
  d.section = (title) => { const y = d.room(70) + 8; d.save().roundedRect(L, y + 1, 4, 12, 2).fill(SUN).restore(); d.t(title, L + 11, y, { b: 1, s: 11.5, c: NAVY, w: W - 11 }); d.y = y + 22; d.x = L; return d.y; };
  d.sign = (o) => { let y = d.room(SIGN) + 16; if (o.forCo !== false && d.co.name) y = d.t(`For ${d.co.name}`, L, y, { w: 300 }); if (o.image) d.image(o.image, L, y + 2, { fit: [170, 40] }); y += 44; d.moveTo(L, y).lineTo(L + 170, y).lineWidth(0.75).strokeColor(SOFT).stroke(); y = d.t(o.name, L, y + 6, { b: 1, w: 300 }); if (o.title) y = d.t(o.title, L, y, { c: SOFT, w: 300 }); if (o.note) y = d.t(o.note, L, y, { c: SOFT, w: 300 }); d.y = y + 8; return d.y; };
  d.x = L; d.y = TOP; return d;
}
/** The Skilido icon, with its corners rounded. */
function mark(d: PDFKit.PDFDocument, x: number, y: number, size: number) { d.save().roundedRect(x, y, size, size, size / 4).clip().image(LOGO, x, y, { width: size, height: size }).restore(); d.roundedRect(x, y, size, size, size / 4).lineWidth(0.6).strokeOpacity(0.35).stroke("#ffffff").strokeOpacity(1); }
/** The company at the left and the title at the right, each on one line. The title takes what it needs; a long name is set smaller, and only then cut. */
function band(d: PDFKit.PDFDocument, title: string, name: string) {
  const put = (s: string, x: number, y: number, room: number, z: number, color: string, right = false) => { s = clean(s); d.font("Helvetica-Bold").fillColor(color); while (z > 9 && d.fontSize(z).widthOfString(s) > room) z -= 0.5; if (d.fontSize(z).widthOfString(s) > room) { while (s && d.widthOfString(s + "...") > room) s = s.slice(0, -1); s = s.trimEnd() + "..."; } const w = d.widthOfString(s); d.text(s, right ? R - w : x, y - z * 0.36, { lineBreak: false }); return w; };
  const w = put(title, 0, 38, 270, 21, NAVY, true); put(name, L + 46, 48, W - 46 - w - 24, 15, INK);
}
/** What the footer says about the company: only what Settings holds. */
export const registered = (co: Company) => { const x = (co || {}) as any; return [x.name, String(x.address || "").replace(/,?\s*\n\s*/g, ", "), x.cin && `CIN ${x.cin}`, x.gstin && `GSTIN ${x.gstin}`, x.pan && `PAN ${x.pan}`, x.email, x.phone, x.website].map((v) => String(v || "").trim()).filter(Boolean).map((v, i) => (i === 1 ? v : v.replace(/ /g, "\u00a0"))).join("  |  "); };
/** Draws the band and the footer on every page, writes "Page x of y", and returns the finished file. */
export async function finish(d: Page): Promise<Buffer> {
  const n = d.bufferedPageRange().count, h = d.head, conf = h.confidential === true ? "Confidential. Meant only for the person or organisation it is addressed to." : h.confidential || "";
  for (let i = 0; i < n; i++) {
    d.switchToPage(i); const m = d.page.margins; d.page.margins = { top: 0, bottom: 0, left: 0, right: 0 };   // so nothing written in the band or the footer starts another page
    d.save().rect(0, 0, 595.28, 9).fill(NAVY).restore(); d.save().rect(L, 0, 92, 9).fill(SUN).restore(); mark(d, L, 30, 36); band(d, h.title, d.co.name || "");
    const meta = [h.ref && `Ref ${h.ref}${i ? " (continued)" : ""}`, h.date && `${day(h.date) || h.date}`].filter(Boolean).join("   |   "); if (meta) d.font("Helvetica").fontSize(9).fillColor(SOFT).text(clean(meta), 247, 64, { width: 300, align: "right", lineBreak: false });
    d.moveTo(L, 86).lineTo(R, 86).lineWidth(1.2).strokeColor(NAVY).stroke();
    if (h.stamp) { d.save().translate(297, 440).rotate(-35).font("Helvetica-Bold").fontSize(84).fillColor("#101828").fillOpacity(0.07).text(clean(h.stamp), -300, -42, { width: 600, align: "center", lineBreak: false }).restore(); d.fillOpacity(1); }
    d.moveTo(L, 776).lineTo(R, 776).lineWidth(0.75).strokeColor(RULE).stroke(); d.save().rect(L, 775, 40, 2.5).fill(NAVY).restore(); d.font("Helvetica").fontSize(7.5).fillColor(SOFT).text(clean(registered(d.co)), L, 785, { width: W - 70, height: 20, lineGap: 1.5, ellipsis: true }); d.font("Helvetica").fontSize(7.5).fillColor(SOFT).text(`Page ${i + 1} of ${n}`, R - 66, 785, { width: 66, align: "right", lineBreak: false });
    if (conf) d.font("Helvetica-Oblique").fontSize(7.5).fillColor(SOFT).text(clean(conf), L, 808, { width: W, lineBreak: false, ellipsis: true });
    d.page.margins = m;
  }
  d.end(); return d.done;
}
/** How many pages a PDF has, read from the file itself. Nought when it cannot be told. */
export const pagesOf = (b: Buffer | Uint8Array) => (Buffer.from(b).toString("latin1").match(/\/Type\s*\/Page(?![A-Za-z])/g) || []).length;
/** Sends a PDF with its name and page count, shown in the page unless `save` asks for a download. */
export function sendPdf(c: any, file: Buffer, name: string, save = false) { const n = pagesOf(file); c.header("Content-Type", "application/pdf"); c.header("Content-Disposition", `${save ? "attachment" : "inline"}; filename="${name.replace(/[^\w.-]+/g, "-")}"`); if (n) c.header("x-pages", String(n)); c.header("Access-Control-Expose-Headers", "x-pages"); return c.body(file as any); }
