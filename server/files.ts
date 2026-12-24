// Files people add: receipts, documents, chat and announcement attachments. Encrypted before they reach the database, and opened only by people who may see the record they belong to.
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto"; import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"; import path from "node:path";
import { audit, type Ctx, type Me } from "./ctx.ts"; import type { Db, Q, Row } from "./db.ts"; import { seesHr, seesMoney } from "./scope.ts"; import { bad, isId, missing } from "./util.ts";
export type Blobs = { put: (key: string, b: Buffer) => Promise<void>; get: (key: string) => Promise<Buffer>; del: (key: string) => Promise<void> };
let blobs: Blobs | null = null;
/** Where new files are kept, already sealed. Without it they stay in the database, and older ones are read from there either way. */
export const useBlobs = (b: Blobs | null) => { blobs = b; };
export const MAX = 10_000_000; let key = randomBytes(32);   // tests keep this random key; main.ts always sets the kept one
/** The key lives beside the database, never inside it, so a copy of the database alone shows nobody's documents. */
export async function useFileKey(db: Db, file: string) {
  const env = process.env.HQ_FILE_KEY; if (env) { if (!/^[0-9a-f]{64}$/i.test(env)) throw new Error("HQ_FILE_KEY should be 64 letters and numbers (0-9, a-f)."); key = Buffer.from(env, "hex"); } else { if (!existsSync(file)) { if (await db.one("select 1 from secret where key='file_key_print'")) throw new Error(`The key for people's documents is missing (data/${path.basename(file)}). Put it back, or set HQ_FILE_KEY.`); mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, randomBytes(32).toString("hex"), { mode: 0o600 }); } key = Buffer.from(readFileSync(file, "utf8").trim(), "hex"); }
  const print = createHash("sha256").update(key).digest("hex").slice(0, 16), was = (await db.one("select value from secret where key='file_key_print'"))?.value; if (was && was !== print) throw new Error("This key doesn't match the documents in the database. Use the original key."); if (!was) await db.q("insert into secret(key,value) values('file_key_print',$1)", [print]);
}
const seal = (b: Buffer) => { const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key, iv), x = Buffer.concat([c.update(b), c.final()]); return Buffer.concat([iv, c.getAuthTag(), x]); };
const open = (b: Buffer) => { const d = createDecipheriv("aes-256-gcm", key, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]); };
/** Short secrets kept in the database, sealed with the same key as documents. */
export const sealText = (t: string) => seal(Buffer.from(t, "utf8")).toString("base64"), openText = (s: string) => open(Buffer.from(s, "base64")).toString("utf8");
const TYPES: Record<string, string> = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", txt: "text/plain", csv: "text/csv" };
/** The contents decide the type, not the name. */
function typeOf(b: Buffer, name: string) { const ext = name.toLowerCase().split(".").pop() || "", h = b.subarray(0, 12); const is = h.subarray(0, 5).toString("latin1") === "%PDF-" ? "pdf" : h.subarray(0, 4).toString("hex") === "89504e47" ? "png" : h.subarray(0, 3).toString("hex") === "ffd8ff" ? "jpg" : h.subarray(0, 4).toString("latin1") === "RIFF" && h.subarray(8, 12).toString("latin1") === "WEBP" ? "webp" : h.subarray(0, 4).toString("hex") === "504b0304" && ["docx", "xlsx", "pptx"].includes(ext) ? ext : ["txt", "csv"].includes(ext) && !b.subarray(0, 4000).includes(0) ? ext : ""; return TYPES[is] || null; }
export const cleanName = (n: string) => n.replace(/[\\/\u0000-\u001f"<>|:*?‪-‮⁦-⁩]+/g, " ").trim().slice(-120) || "file";
export async function addFile(c: Ctx, name: string, b: Buffer) {
  if (!b.length) throw bad("That file is empty."); if (b.length > MAX) throw bad("Files can be up to 10 MB."); name = cleanName(name); const mime = typeOf(b, name); if (!mime) throw bad("Use a PDF, photo (JPG, PNG, WebP), Word, Excel, PowerPoint, text or CSV file.");
  if (Number((await c.one("select coalesce(sum(size),0) n from file where uploaded_by=$1 and at>hq_now()-interval '1 day'", [c.me.id]))!.n) > 200_000_000) throw bad("You've added 200 MB today. Try again tomorrow.");
  const stored = blobs ? randomUUID() : null; if (stored) await blobs!.put(stored, seal(b));
  return (await c.one("insert into file(name,mime,size,sha,data,stored,uploaded_by,sample) values($1,$2,$3,$4,$5,$6,$7,$8) returning id, name, mime, size", [name, mime, b.length, createHash("sha256").update(b).digest("hex"), stored ? Buffer.alloc(0) : seal(b), stored, c.me.id, c.sample]))!;
}
/** Ties files this person has just added to a record. Nobody can tie a file they didn't add, or one already in use. */
export async function attach(c: Ctx, ids: any, kind: "request" | "paper" | "chat" | "announcement" | "entry" | "bill" | "punch", ref: string, most = 5) { if (ids == null) return []; if (!Array.isArray(ids) || ids.length > most || ids.some((x) => !isId(x))) throw bad(`Add up to ${most} files.`, "files"); if (!ids.length) return []; const r = await c.q("update file set kind=$3, ref_id=$4 where id=any($1::uuid[]) and uploaded_by=$2 and kind is null returning id, name, mime, size, sha", [ids, c.me.id, kind, ref]); if (r.length !== new Set(ids).size) throw bad("One of the files is no longer there. Add it again.", "files"); return r; }
export const filesOf = async (q: Q, kind: string, refs: string[]): Promise<Record<string, Row[]>> => { const out: Record<string, Row[]> = {}; if (refs.length) for (const f of await q.q("select id, name, mime, size, ref_id from file where kind=$1 and ref_id=any($2::uuid[]) order by at, name", [kind, refs])) (out[f.ref_id] ||= []).push({ id: f.id, name: f.name, mime: f.mime, size: f.size }); return out; };
/** Who may open files that belong to records other modules look after (compliance evidence in operations2.ts). */
export const fileReaders: Record<string, (q: Q, me: Me, f: Row) => Promise<boolean>> = {};
async function may(q: Q, me: Me, f: Row) {
  if (!f.kind) return f.uploaded_by === me.id;
  if (Object.hasOwn(fileReaders, f.kind)) return fileReaders[f.kind](q, me, f);
  if (f.kind === "request") { const r = await q.one("select requester_id, type, stage from request where id=$1", [f.ref_id]); return !!r && (me.ceo || r.requester_id === me.id || (r.type === "leave" && seesHr(me)) || (r.type === "expense" && seesMoney(me) && ["approved", "awaiting", "paid"].includes(r.stage)) || !!(await q.one("select 1 from request_step where request_id=$1 and approver_id=$2", [f.ref_id, me.id]))); }
  if (f.kind === "entry" || f.kind === "bill") return seesMoney(me);
  if (f.kind === "paper") return seesHr(me) || !!(await q.one("select 1 from paper where id=$1 and person_id=$2", [f.ref_id, me.id]));
  if (f.kind === "announcement") return me.admin || !!(await q.one("select 1 from announcement_to t join announcement a on a.id=t.announcement_id where a.id=$1 and t.person_id=$2 and a.stage='published'", [f.ref_id, me.id]));
  const m = await q.one("select g.id, g.removed_at, exists(select 1 from chat_member x where x.chat_id=g.chat_id and x.person_id=$2) inside, exists(select 1 from chat_report r join chat_msg y on y.id=r.msg_id where y.tag=g.tag and r.state='open') reported from chat_msg g where g.tag=$1", [f.ref_id, me.id]); return !!m && !m.removed_at && (m.inside || (me.admin && m.reported));
}
/** A file HQ itself attaches to an email it sends (an issued offer letter). No person is reading it, so only HQ's own senders call this. */
export async function fileToSend(q: Q, id: string) { const f = await q.one("select name, data, stored from file where id=$1", [id]); if (!f || (f.stored && !blobs)) return null; return { name: f.name as string, body: open(f.stored ? await blobs!.get(f.stored) : Buffer.from(f.data)) }; }
export async function readFile(c: Ctx, id: string) { const f = isId(id) && (await c.one("select * from file where id=$1", [id])); if (!f || !(await may(c, c.me, f))) throw missing("This file doesn't exist or isn't yours to see."); if (f.kind === "paper") { const p = await c.one("select person_id, title from paper where id=$1", [f.ref_id]); if (p && p.person_id !== c.me.id) await audit(c, "opened a document", "paper", f.ref_id, p.title, { file: f.name }); } if (f.stored && !blobs) throw new Error("This file is in file storage, which isn't set up here."); return { name: f.name as string, mime: f.mime as string, body: open(f.stored ? await blobs!.get(f.stored) : Buffer.from(f.data)) }; }
const unstore = async (rows: Row[]) => { for (const r of rows) if (r.stored && blobs) await blobs.del(r.stored).catch((e) => console.error("File storage:", e.message)); };
export const dropFile = async (c: Ctx, id: string) => unstore(await c.q("delete from file where id=$1 and uploaded_by=$2 and kind is null returning stored", [isId(id) ? id : null, c.me.id]));
/** Files added but never sent are removed after a day. */
export const sweepFiles = async (q: Q) => unstore(await q.q("delete from file where kind is null and at<hq_now()-interval '1 day' returning stored"));
