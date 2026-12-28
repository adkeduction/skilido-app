// The Skilido letterhead. Every formal document (invoices, receipts, payslips, statements, HR letters) is drawn on it, so they all look like one company's paper.
// Nothing here is invented: the footer prints only the company details that are set in Settings, and the signatory block prints only the name and title it is given.
// Text is measured and broken into lines here, not left to the PDF library, so a heading is never left alone and a long value never runs out of its place.
import { WORDMARK } from "./logo.ts"; import { COVERS, ITALIC, REGULAR, SEMIBOLD } from "./fonts.ts"; import PDF from "pdfkit";
import type { Company } from "./finance.ts";
export const NAVY = "#16235a", BLUE = "#1f55c4", SUN = "#ffc12c", TINT = "#f2f5fc", INK = "#131b33", SOFT = "#5f6880", RULE = "#e3e7f0", L = 48, R = 547, W = R - L, /** Where writing starts on the first page, and on every page after it. */ TOP = 108, TOP2 = 72, /** The usual foot of the writing space. A long company line moves it up (`Page.bottom`). */ END = 752, /** The height the signatory block usually needs. */ SIGN = 112;
export const money = (p: number) => (p / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }), day = (d: any) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "");

/* ───────── what the font can draw */
const covered = (n: number) => n === 10 || COVERS.some(([a, b]) => n >= a && n <= b);
const tidy = (s: any) => [...String(s ?? "").normalize("NFC").replace(/\r\n?/g, "\n").replace(/\t/g, " ")].filter((ch) => covered(ch.codePointAt(0)!) || !/[\p{Extended_Pictographic}\p{Cf}\p{Cc}\p{Emoji_Modifier}\uFE00-\uFE0F]/u.test(ch));
/** Stands where writing in another script would be, so nobody takes a row of question marks for a name. */
export const OTHER = "[other script]";
/** Whether some of this can't be printed: Telugu, Devanagari and other scripts need a font HQ does not carry yet. */
export const unprintable = (s: any) => tidy(s).some((ch) => !covered(ch.codePointAt(0)!));
export const clean = (s: any) => { let out = "", on = false; for (const ch of tidy(s)) { if (covered(ch.codePointAt(0)!)) { out += ch; on = false; } else if (!on) { out += OTHER; on = true; } } return out.replace(/\[other script\](\s+\[other script\])+/g, OTHER); };

export type Head = { title: string; ref?: string | null; date?: string | null; /** true for the usual line, or the line itself */ confidential?: boolean | string; /** Large grey word across every page, for a document that is not final. */ stamp?: string; /** A wide page, for a list whose columns don't fit upright. */ landscape?: boolean };
export type TextOpt = { b?: boolean | number; i?: boolean; s?: number; c?: string; w?: number; a?: "left" | "right" | "center"; gap?: number };
export type Col = { h: string; w: number; a?: "left" | "right" };
type Signer = { name: string; title?: string; forCo?: boolean; image?: Buffer; note?: string };
export type Page = PDFKit.PDFDocument & {
  co: Company; head: Head; out: Buffer[]; done: Promise<Buffer>; /** The right edge and width of the writing space, and its foot. */ R: number; W: number; bottom: number;
  /** The lines this text breaks into at width `w`. */ split(s: any, w: number, o?: TextOpt): string[];
  /** The height of this text at width `w`. */ tall(s: any, w: number, o?: TextOpt): number;
  /** Text at a place, carried to the next page if it reaches the foot. Returns the y under it. */ t(s: any, x: number, y: number, o?: TextOpt): number;
  /** Starts a new page when fewer than h points are left. Returns the y to write at. */ room(h: number): number;
  /** Paragraphs separated by blank lines, flowing across pages. `keep` points are left free under the last one, so what follows (the signatory) is never alone on a page. */ para(text: any, o?: TextOpt & { keep?: number }): number;
  /** A small heading with its text. The heading always has at least two lines of the text under it. `keep` as for `para`. */ block(label: string, text: any, o?: TextOpt & { keep?: number }): number;
  /** Label and value rows. */ kv(rows: [string, any][], o?: { x?: number; kw?: number; w?: number }): number;
  /** A table whose heading is repeated on every page it runs onto. Rows are not split, `foot` rows (bold totals) stay with the last one, and `after` points are left free for what closes the page. */ grid(cols: Col[], rows: any[][], o?: { foot?: any[][]; after?: number }): number;
  /** Totals at the right: label, amount, bold. */ totals(rows: [string, any, (boolean | number)?][]): number;
  /** Who signs: space to sign, then the name and title given. A picture is drawn only when the CEO approves a letter (letters.ts). */ sign(o: Signer): number;
  /** The height `sign` will take for this signer. */ signHeight(o: Signer): number;
  line(y?: number): number;
  /** Tinted panels side by side: who it is for, what it is about. */ cards(items: { label: string; name: string; lines?: any[] }[]): number;
  /** The one figure the document exists for, on a navy panel. */ hero(label: string, value: string, note?: string): number;
  /** A small heading over a part of a report. */ section(title: string): number;
};
const RATIO = 900 / 268;   // the official wordmark
const face = (d: PDFKit.PDFDocument, o: TextOpt = {}) => d.font(o.i ? "i" : o.b ? "b" : "r").fontSize(o.s || 10).fillColor(o.c || INK);
/** Figures of one width, so amounts line up in a column. */
const FIG: any = { features: ["tnum"] };
/** The largest size, down to 6, at which this sits on one line. Sets the font. */
function fit(d: PDFKit.PDFDocument, s: string, w: number, o: TextOpt) { let z = o.s || 10; face(d, o); const f = o.a === "right" ? FIG : undefined; while (z > 6 && d.widthOfString(s, f) > w) d.fontSize((z -= 0.25)); return z; }
/** Words to lines at the current font. A word wider than the line is cut where it reaches the edge; a no-break space keeps words together. */
function lines(d: PDFKit.PDFDocument, text: string, w: number, f?: any) {
  const out: string[] = [], wide = (s: string) => d.widthOfString(s, f);
  for (const hard of text.split("\n")) {
    let cur = "", broke = false;
    for (let tok of hard.match(/[^ ]+| +/g) || []) {
      if (wide(cur + tok) <= w) { if (!(broke && !cur && !tok.trim())) cur += tok; continue; }
      if (cur.trim()) out.push(cur.trimEnd()); cur = ""; broke = true; if (!tok.trim()) continue;
      while (tok.length > 1 && wide(tok) > w) { let n = tok.length - 1; while (n > 1 && wide(tok.slice(0, n)) > w) n--; out.push(tok.slice(0, n)); tok = tok.slice(n); }
      cur = tok;
    }
    out.push(cur.trimEnd());
  }
  return out;
}
/** A pdfkit document with the letterhead in place. Finish it with `finish`. */
export function page(co: Company, head: Head): Page {
  const PW = head.landscape ? 841.89 : 595.28, PH = head.landscape ? 595.28 : 841.89, right = PW - 595.28 + R;
  const margins = { top: TOP, bottom: 90, left: L, right: PW - right };
  const d = new PDF({ autoFirstPage: false, size: "A4", layout: head.landscape ? "landscape" : "portrait", bufferPages: true, margins, info: { Title: clean(`${head.title}${head.ref ? " " + head.ref : ""}`), Author: clean(co?.name || "") } }) as Page, out: Buffer[] = [];
  d.co = co || ({} as Company); d.head = head; d.out = out; d.done = new Promise((ok, no) => { d.on("data", (x: Buffer) => out.push(x)); d.on("end", () => ok(Buffer.concat(out))); d.on("error", no); });
  d.registerFont("r", Buffer.from(REGULAR, "base64")); d.registerFont("b", Buffer.from(SEMIBOLD, "base64")); d.registerFont("i", Buffer.from(ITALIC, "base64"));
  d.addPage(); d.R = right; d.W = right - L;
  const bottom = (d.bottom = footer(d).rule - 24);
  d.page.margins.bottom = PH - bottom; (d as any).options.margins = { ...margins, top: TOP2, bottom: PH - bottom };
  const lh = (o: TextOpt) => { face(d, o); return d.currentLineHeight(true) + (o.gap ?? 2); };
  d.split = (s, w, o = {}) => { face(d, o); return lines(d, clean(s), w, o.a === "right" ? FIG : undefined); };
  d.tall = (s, w, o = {}) => d.split(s, w, o).length * lh(o);
  const put = (s: string, x: number, y: number, w: number, o: TextOpt) => { if (!s) return; face(d, o); const f = o.a === "right" ? FIG : {}, at = o.a === "right" ? x + w - d.widthOfString(s, f) : o.a === "center" ? x + (w - d.widthOfString(s)) / 2 : x; d.text(s, at, y, { lineBreak: false, ...f }); };
  const draw = (list: string[], x: number, y: number, w: number, o: TextOpt) => { const h = lh(o); for (const s of list) { if (y + h > bottom + 0.5) { d.addPage(); y = TOP2; } put(s, x, y, w, o); y += h; } d.x = L; d.y = y; return y; };
  d.t = (s, x, y, o = {}) => draw(d.split(s, o.w || 240, o), x, y, o.w || 240, o);
  const fresh = () => d.y <= (d.bufferedPageRange().count > 1 ? TOP2 : TOP) + 1, turn = () => { d.addPage(); d.y = TOP2; };
  d.room = (h) => { if (d.y + h > bottom && !fresh()) turn(); return d.y; };
  d.line = (y = d.y) => { d.moveTo(L, y).lineTo(d.R, y).lineWidth(0.75).strokeColor(RULE).stroke(); return y; };
  const SPACE = 10;
  /** One paragraph, never leaving or carrying over a single line, with `after` points free under it. */
  const flow = (list: string[], o: TextOpt, after: number) => {
    const w = o.w || d.W, h = lh(o);
    for (let rest = list; rest.length; ) {
      const n = rest.length, fits = Math.floor((bottom - d.y) / h);
      if (n * h + after <= bottom - d.y) { draw(rest, L, d.y, w, o); return; }
      const take = Math.min(fits, n - 2);
      if (take >= 2) { draw(rest.slice(0, take), L, d.y, w, o); rest = rest.slice(take); turn(); }
      else if (!fresh()) turn();
      else { draw(rest, L, d.y, w, o); return; }
    }
  };
  d.para = (text, o = {}) => {
    const t = { ...o, gap: o.gap ?? 3.5 }, ps = clean(text).split(/\n{2,}/).map((x) => x.trim()).filter(Boolean);
    for (const [i, p] of ps.entries()) { const last = i === ps.length - 1, list = d.split(p, t.w || d.W, t); flow(list, t, last && o.keep ? o.keep + SPACE : list.length === 1 && p.endsWith(":") && !last ? SPACE + 2 * lh(t) : 0); d.y += SPACE; }
    return d.y;
  };
  d.block = (label, text, o = {}) => {
    const body = String(text ?? "").trim(); if (!body) return d.y; const t = { ...o, gap: o.gap ?? 3 }, n = d.split(body, t.w || d.W, t).length, l = { s: 9, b: 1, c: NAVY };
    d.room(lh(l) + 3 + (n <= 3 ? n * lh(t) + (o.keep || 0) : 2 * lh(t))); d.y = draw(d.split(label, d.W, l), L, d.y, d.W, l) + 3; d.para(body, t); d.y += 2; return d.y;
  };
  d.kv = (rows, o = {}) => {
    const x = o.x ?? L, kw = o.kw ?? 150, w = (o.w ?? d.W) - kw;
    for (const [k, v] of rows.filter(([, v]) => v != null && v !== "")) { const h = Math.max(d.tall(v, w), d.tall(k, kw - 10)); const y = d.room(h + 6); d.t(k, x, y, { c: SOFT, w: kw - 10 }); d.y = y; const end = d.t(v, x + kw, y, { w }); d.y = (h > bottom - y ? end : y + h) + 6; }
    return d.y;
  };
  d.grid = (cols, rows, o = {}) => {
    const scale = d.W / cols.reduce((a, c) => a + c.w, 0), ws = cols.map((c) => c.w * scale), cw = (i: number) => ws[i] - 16, xs = ws.map((_, i) => L + 8 + ws.slice(0, i).reduce((a, v) => a + v, 0));
    const box = (y: number, h: number, c: string, r = 0) => { d.save().roundedRect(L, y, d.W, h, r).fill(c).restore(); };
    const hs: TextOpt = { c: NAVY, b: 1, s: 8.5 }, heads = cols.map((c, i) => d.split(c.h, cw(i), { ...hs, a: c.a })), hh = Math.max(...heads.map((x) => x.length)) * lh(hs) + 10;
    const header = () => { const y = d.y; box(y, hh, TINT, 6); cols.forEach((c, i) => draw(heads[i], xs[i], y + 6, cw(i), { ...hs, a: c.a })); d.y = y + hh + 6; };
    const lay = (r: any[], kind: "row" | "sum" | "grand") => {
      const b = kind !== "row", step = lh({ b });
      const cells = cols.map((c, i) => c.a === "right" ? { list: [clean(r[i] ?? "").replace(/\n/g, " ")], s: fit(d, clean(r[i] ?? "").replace(/\n/g, " "), cw(i), { b, a: "right" }) } : { list: d.split(r[i] ?? "", cw(i), { b }), s: 10 });
      return { cells, kind, step, pad: kind === "grand" ? 18 : 11, n: Math.max(...cells.map((x) => x.list.length)) };
    };
    type Laid = ReturnType<typeof lay>;
    const height = (r: Laid) => r.n * r.step + r.pad;
    const paint = (r: Laid, from: number, to: number) => {
      const b = r.kind !== "row", h = (to - from) * r.step, y = d.y, grand = r.kind === "grand"; if (grand) box(y, h + 16, NAVY, 7);
      r.cells.forEach((x, i) => { const part = x.list.slice(from, to); if (part.some(Boolean)) draw(part, xs[i], y + (grand ? 8 : 0), cw(i), { b, s: x.s, a: cols[i].a, c: grand ? "#ffffff" : INK }); });
      d.y = y + h + r.pad; if (r.kind === "row") d.line(d.y - 5);
    };
    const body = rows.map((r) => lay(r, "row")), feet = (o.foot || []).map((r, i, all) => lay(r, i === all.length - 1 ? "grand" : "sum")), under = feet.reduce((a, r) => a + height(r), feet.length ? 3 : 0) + (o.after || 0), most = bottom - TOP2 - hh - 6;
    const over = () => { turn(); header(); };
    d.room(hh + 6 + Math.min(body[0] ? height(body[0]) + (body.length === 1 ? under : 0) : under, most)); header();
    body.forEach((r, k) => {
      const need = height(r) + (k === body.length - 1 ? under : 0);
      if (d.y + need > bottom && need <= most) over();
      for (let from = 0; from < r.n; ) { let can = Math.floor((bottom - d.y - r.pad) / r.step); if (can < 1) { over(); can = Math.floor((bottom - d.y - r.pad) / r.step); } const to = Math.min(r.n, from + can); paint(r, from, to); from = to; }
    });
    if (feet.length) { if (d.y + under - (o.after || 0) > bottom) over(); d.y += 3; for (const r of feet) paint(r, 0, r.n); }
    d.y += 4; d.x = L; return d.y;
  };
  d.totals = (list) => { for (const [k, v, b] of list) { const h = d.tall(k, 130, { b }); const y = d.room(h + 5); d.t(k, d.R - 255, y, { b, c: b ? INK : SOFT, w: 130 }); d.t(v, d.R - 118, y, { b, w: 110, a: "right" }); d.y = y + h + 5; } return d.y; };
  d.cards = (items) => {
    const gap = 12, w = (d.W - gap * (items.length - 1)) / items.length, inner = w - 28, body = (x: any) => (x.lines || []).filter(Boolean).join("\n"), under: TextOpt = { c: SOFT, s: 9 }, big: TextOpt = { b: 1, s: 12 };
    const h = Math.max(...items.map((x) => d.tall(x.name, inner, big) + (body(x) ? d.tall(body(x), inner, under) + 4 : 0))) + 38; const y = d.room(h + 14);
    items.forEach((x, i) => { const at = L + i * (w + gap); d.save().roundedRect(at, y, w, h, 10).fill(TINT).restore(); d.save().rect(at, y + 12, 3, 14).fill(SUN).restore(); d.t(x.label, at + 14, y + 12, { ...under, w: inner }); const low = d.t(x.name, at + 14, y + 27, { ...big, w: inner }); if (body(x)) d.t(body(x), at + 14, low + 2, { ...under, w: inner }); }); d.y = y + h + 16; d.x = L; return d.y;
  };
  d.hero = (label, value, note) => {
    const n: TextOpt = { c: "#c3cdf0", s: 9 }, nh = note ? d.tall(note, d.W - 40, n) : 0, h = 60 + (nh ? nh + 8 : 0), y = d.room(h + 14); d.save().roundedRect(L, y, d.W, h, 12).fill(NAVY).restore(); d.save().roundedRect(L + 20, y + 16, 26, 4, 2).fill(SUN).restore();
    d.t(label, L + 20, y + 28, { c: "#c3cdf0", s: 10, w: 170 }); const v = clean(value), z = fit(d, v, d.W - 230, { b: 1, s: 26, a: "right" }); d.t(v, L + 210, y + 16 + (26 - z) / 2, { c: "#ffffff", b: 1, s: z, w: d.W - 230, a: "right" }); if (note) d.t(note, L + 20, y + 56, { ...n, w: d.W - 40 }); d.y = y + h + 16; d.x = L; return d.y;
  };
  d.section = (title) => { d.room(120); const y = d.y + 8; d.save().roundedRect(L, y + 1, 4, 12, 2).fill(SUN).restore(); d.y = d.t(title, L + 11, y, { b: 1, s: 11.5, c: NAVY, w: d.W - 11 }) + 8; d.x = L; return d.y; };
  const forCo = (o: Signer) => (o.forCo !== false && d.co.name ? `For ${d.co.name}` : "");
  d.signHeight = (o) => 16 + (forCo(o) ? d.tall(forCo(o), 300) : 0) + 50 + d.tall(o.name, 300, { b: 1 }) + (o.title ? d.tall(o.title, 300) : 0) + (o.note ? d.tall(o.note, 300) : 0) + 4;
  d.sign = (o) => {
    let y = d.room(d.signHeight(o)) + 16; if (forCo(o)) y = d.t(forCo(o), L, y, { w: 300 }); if (o.image) d.image(o.image, L, y + 2, { fit: [170, 40] }); y += 44; d.moveTo(L, y).lineTo(L + 170, y).lineWidth(0.75).strokeColor(SOFT).stroke();
    y = d.t(o.name, L, y + 6, { b: 1, w: 300 }); if (o.title) y = d.t(o.title, L, y, { c: SOFT, w: 300 }); if (o.note) y = d.t(o.note, L, y, { c: SOFT, w: 300 }); d.y = y + 8; return d.y;
  };
  d.x = L; d.y = TOP; return d;
}
/** What the footer says about the company: only what Settings holds. */
export const registered = (co: Company) => { const x = (co || {}) as any; return [x.name, String(x.address || "").replace(/,?\s*\n\s*/g, ", "), x.cin && `CIN ${x.cin}`, x.gstin && `GSTIN ${x.gstin}`, x.pan && `PAN ${x.pan}`, x.email, x.phone, x.website].map((v) => String(v || "").trim()).filter(Boolean).map((v, i) => (i === 1 || v.length > 40 ? v : v.replace(/ /g, "\u00a0"))).join("  |  "); };
/** The company line at the foot: all of it, on as many lines as it takes. The rule above it, and so the foot of the writing space, moves up to make room. */
function footer(d: Page) {
  const s = clean(registered(d.co)); let z = 7.5, list: string[] = [];
  const lay = () => { face(d, { s: z }); return s ? lines(d, s, d.W) : []; };
  while ((list = lay()).length > 3 && z > 6) z -= 0.5;
  const step = z * 1.3; return { list, size: z, step, rule: Math.min(d.page.height - 66, d.page.height - 47 - list.length * step) };
}
/** One line, set smaller if it must be; `right` sets it against that edge. */
const one = (d: PDFKit.PDFDocument, s: string, x: number, y: number, room: number, o: TextOpt, right?: number) => { s = clean(s).replace(/\n/g, " "); const z = fit(d, s, room, o); d.text(s, right == null ? x : right - d.widthOfString(s), y + ((o.s || 10) - z) * 0.6, { lineBreak: false }); };
/** The band at the head of a page: the official logo, the company's name as Settings has it, and what the document is. */
function band(d: Page, first: boolean) {
  const h = d.head, date = h.date ? day(h.date) || h.date : "", ref = h.ref ? `Ref ${h.ref}` : "";
  d.save().rect(0, 0, d.page.width, 9).fill(NAVY).restore(); d.save().rect(L, 0, 92, 9).fill(SUN).restore();
  if (first) {
    d.image(WORDMARK, L, 26, { height: 30 });
    if (d.co.name) { let z = 8.5, list: string[]; while ((list = d.split(d.co.name, 250, { s: z })).length > 2 && z > 6) z -= 0.5; list.slice(0, 3).forEach((s, i) => { face(d, { s: z, c: SOFT }).text(s, L, 62 + i * z * 1.25, { lineBreak: false }); }); }
    one(d, h.title, 0, 28, d.W - 30 * RATIO - 24, { b: 1, s: 20, c: NAVY }, d.R);
    const meta = [ref, date].filter(Boolean).join("   |   "); if (meta) one(d, meta, 0, 62, d.W - 262, { s: 9, c: SOFT }, d.R);
  } else {
    d.image(WORDMARK, L, 26, { height: 18 });
    one(d, [h.title, ref && `${ref} (continued)`, date].filter(Boolean).join("   |   "), 0, 31, d.W - 18 * RATIO - 24, { b: 1, s: 9.5, c: NAVY }, d.R);
  }
  const y = first ? 90 : 53; d.moveTo(L, y).lineTo(d.R, y).lineWidth(1.2).strokeColor(NAVY).stroke();
}
/** Draws the band and the footer on every page, writes "Page x of y", and returns the finished file. */
export async function finish(d: Page): Promise<Buffer> {
  const n = d.bufferedPageRange().count, h = d.head, conf = h.confidential === true ? "Confidential. Meant only for the person or organisation it is addressed to." : h.confidential || "";
  for (let i = 0; i < n; i++) {
    d.switchToPage(i); const m = d.page.margins; d.page.margins = { top: 0, bottom: 0, left: 0, right: 0 };   // so nothing written in the band or the footer starts another page
    const H = d.page.height, foot = footer(d);
    band(d, i === 0);
    if (h.stamp) { d.save().translate(d.page.width / 2, H / 2 + 20).rotate(-35).font("b").fontSize(84).fillColor("#101828").fillOpacity(0.07); const s = clean(h.stamp); d.text(s, -d.widthOfString(s) / 2, -50, { lineBreak: false }); d.restore(); d.fillOpacity(1); }
    d.moveTo(L, foot.rule).lineTo(d.R, foot.rule).lineWidth(0.75).strokeColor(RULE).stroke(); d.save().rect(L, foot.rule - 1, 40, 2.5).fill(NAVY).restore();
    foot.list.forEach((s, k) => { face(d, { s: foot.size, c: SOFT }).text(s, L, foot.rule + 8 + k * foot.step, { lineBreak: false }); });
    one(d, `Page ${i + 1} of ${n}`, 0, H - 30, 70, { s: 7.5, c: SOFT }, d.R);
    if (conf) one(d, conf, L, H - 30, d.W - 80, { i: true, s: 7.5, c: SOFT });
    d.page.margins = m;
  }
  d.end(); return d.done;
}
/** How many pages a PDF has, read from the file itself. Nought when it cannot be told. */
export const pagesOf = (b: Buffer | Uint8Array) => (Buffer.from(b).toString("latin1").match(/\/Type\s*\/Page(?![A-Za-z])/g) || []).length;
/** Sends a PDF with its name and page count, shown in the page unless `save` asks for a download. */
export function sendPdf(c: any, file: Buffer, name: string, save = false) { const n = pagesOf(file); c.header("Content-Type", "application/pdf"); c.header("Content-Disposition", `${save ? "attachment" : "inline"}; filename="${name.replace(/[^\w.-]+/g, "-")}"`); if (n) c.header("x-pages", String(n)); c.header("Access-Control-Expose-Headers", "x-pages"); return c.body(file as any); }
