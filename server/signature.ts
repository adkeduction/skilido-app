// The CEO's signature. Only the CEO can add, see, change or remove it: a Super Admin, HR and everyone else cannot.
// It is drawn in one place only, on the letter the CEO is approving at that moment (letters.ts). There is no address that hands the image to anyone else.
import { createHash } from "node:crypto"; import PDFDocument from "pdfkit";
import { audit, ceoId, type Ctx, type Me } from "./ctx.ts"; import type { Q } from "./db.ts"; import { openBytes, sealBytes } from "./files.ts"; import { bad, denied } from "./util.ts";

export const MAX_SIGNATURE = 500_000;
/** The CEO themself. `me.ceo` also covers Super Admins, who must not reach the signature. */
export const isCeo = async (q: Q, me: Me) => (await ceoId(q as Ctx)) === me.id;
const only = async (q: Q, me: Me) => { if (!(await isCeo(q, me))) throw denied("Only the CEO can open the signature."); };

/** PNG or JPEG, small, sensible dimensions, and one the PDF writer can really draw. */
function check(b: Buffer): "image/png" | "image/jpeg" {
  if (!b.length) throw bad("That file is empty."); if (b.length > MAX_SIGNATURE) throw bad("Keep the signature picture under 500 KB.");
  const png = b.subarray(0, 8).toString("hex") === "89504e470d0a1a0a", jpg = b.subarray(0, 3).toString("hex") === "ffd8ff"; if (!png && !jpg) throw bad("Use a PNG or JPG picture of the signature.");
  let w = 0, h = 0;
  if (png && b.length > 24) { w = b.readUInt32BE(16); h = b.readUInt32BE(20); }
  if (jpg) for (let i = 2; i + 9 < b.length && b[i] === 0xff; i += 2 + b.readUInt16BE(i + 2)) if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(b[i + 1])) { h = b.readUInt16BE(i + 5); w = b.readUInt16BE(i + 7); break; }
  if (!w || !h) throw bad("That picture could not be read. Save it again as PNG or JPG.");
  if (w > 2400 || h > 1200) throw bad("That picture is too large. Crop it to the signature, at most 2400 by 1200.");
  try { const d = new PDFDocument(); d.image(b, 0, 0, { fit: [170, 44] }); d.end(); } catch { throw bad("That picture could not be read. Save it again as PNG or JPG."); }
  return png ? "image/png" : "image/jpeg";
}
export async function setSignature(c: Ctx, b: Buffer) {
  await only(c, c.me); const mime = check(b), sha = createHash("sha256").update(b).digest("hex");
  await c.q("update signature set removed_at=hq_now(), image=null where removed_at is null");
  const s = (await c.one("insert into signature(image,mime,sha,uploaded_by) values($1,$2,$3,$4) returning id", [sealBytes(b), mime, sha, c.me.id]))!;
  await audit(c, "saved their signature", "signature", s.id, c.me.name); c.touched.add("letter"); return { ok: true };
}
export async function removeSignature(c: Ctx) {
  await only(c, c.me); const s = await c.one("update signature set removed_at=hq_now(), image=null where removed_at is null returning id");
  if (s) await audit(c, "removed their signature", "signature", s.id, c.me.name); c.touched.add("letter"); return { ok: true };
}
/** What the settings card shows. Anyone but the CEO learns nothing, not even whether there is one. */
export async function signatureCard(q: Q, me: Me) {
  if (!(await isCeo(q, me))) return { allowed: false };
  const s = await q.one("select image, mime, created_at from signature where removed_at is null");
  return { allowed: true, at: s?.created_at ?? null, image: s ? `data:${s.mime};base64,${openBytes(Buffer.from(s.image)).toString("base64")}` : null };
}
/** For the approval only (letters.ts): the live signature, or null. */
export async function liveSignature(q: Q): Promise<{ id: string; image: Buffer } | null> {
  const s = await q.one("select id, image from signature where removed_at is null"); return s ? { id: s.id, image: openBytes(Buffer.from(s.image)) } : null;
}
