// Marketing's leads from a spreadsheet: read the file, show what was understood, and add only the rows that are clear and new.
import type { Ctx, Me } from "./ctx.ts"; import type { Q, Row } from "./db.ts"; import { sheet } from "./sheet.ts"; import { create } from "./records.ts"; import { PLATFORMS } from "./kinds.ts"; import { bad, denied } from "./util.ts";
const HEAD: [string, RegExp][] = [["email", /e ?mail/], ["phone", /phone|mobile|whatsapp|contact (no|number)|number/], ["contact_name", /contact|person|who|parent|principal|asked/], ["name", /school|organi[sz]ation|institut|lead|^name$|company/], ["city", /city|town|location|place|district/], ["platform", /platform|source|came from|channel/], ["students", /student|strength/], ["interest", /interest|temperature/], ["wants", /want|need|requirement|note|remark|message|comment/]];
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(), digits = (s: unknown) => String(s || "").replace(/\D/g, "").slice(-10);
const may = (me: Me) => { if (!me.ceo && !me.depts.includes("MKT") && !me.heads.includes("MKT")) throw denied("Marketing uploads leads."); };
/** Marks each row ready or says why not. A lead already in HQ, or repeated in the file, is left out. */
async function vet(q: Q, rows: Row[]) {
  const have = await q.q("select phone, email, name, city from lead"), seen = new Set<string>(have.flatMap((l) => keys(l)));
  return rows.map((r) => { const k = keys(r), problem = !r.name ? "No school or lead name" : k.some((x) => seen.has(x)) ? "Already in HQ or repeated in this file" : ""; if (!problem) k.forEach((x) => seen.add(x)); return { ...r, problem }; });
}
function keys(r: Row) { const out = [digits(r.phone).length === 10 ? "p" + digits(r.phone) : "", r.email ? "e" + String(r.email).toLowerCase() : ""].filter(Boolean); return out.length ? out : ["n" + norm(String(r.name || "")) + "|" + norm(String(r.city || ""))]; }
export async function readLeads(q: Q, me: Me, file: Buffer, platform: string) {
  may(me); if (!file.length) throw bad("That file is empty.", "format"); const g = sheet(file);
  let at = -1; const col: Record<string, number> = {};
  for (let i = 0; i < Math.min(g.length, 15) && at < 0; i++) { g[i].forEach((c, j) => { const h = norm(c); if (!h) return; const m = HEAD.find(([k, re]) => col[k] == null && re.test(h)); if (m) col[m[0]] = j; }); if (col.name != null) at = i; else for (const k of Object.keys(col)) delete col[k]; }
  if (at < 0) throw bad("HQ couldn't find a School or Name column. Use the template and try again.", "format");
  const body = g.slice(at + 1).filter((r) => r.some(Boolean)); if (body.length > 500) throw bad("Upload up to 500 leads at a time.", "format");
  const rows = body.map((r) => { const x = (k: string) => (col[k] == null ? "" : (r[col[k]] || "").trim()), from = PLATFORMS.find((p) => p.toLowerCase() === x("platform").toLowerCase()), n = Number(x("students").replace(/,/g, "")), heat = ["Warm", "Hot", "Cold"].find((h) => h.toLowerCase() === x("interest").toLowerCase());
    return { name: x("name"), city: x("city"), contact_name: x("contact_name"), phone: x("phone"), email: x("email"), platform: from || platform || "Other", students: Number.isSafeInteger(n) && n > 0 ? n : null, interest: heat || null, wants: x("wants") }; });
  return { rows: await vet(q, rows), found: Object.keys(col) };
}
export async function addLeads(c: Ctx, b: Row) {
  may(c.me); if (!Array.isArray(b.rows) || !b.rows.length || b.rows.length > 500 || b.rows.some((r: unknown) => !r || typeof r !== "object")) throw bad("There is nothing to add.");
  const rows = (await vet(c, b.rows)).filter((r) => !r.problem); if (!rows.length) throw bad("Every row is already in HQ or has no name.");
  for (const { problem, ...r } of rows as Row[]) await create(c, "lead", r);
  return { added: rows.length, left: b.rows.length - rows.length };
}
