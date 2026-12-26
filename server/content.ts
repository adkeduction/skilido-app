// The files of a content piece. Every upload is a numbered version; earlier ones stay, so nothing is ever written over.
import { audit, notify, type Ctx } from "./ctx.ts"; import type { Q } from "./db.ts"; import { attach } from "./files.ts"; import * as R from "./records.ts"; import { bad, denied } from "./util.ts";
export async function addVersion(c: Ctx, id: string, b: Record<string, any>) {
  const d = await R.open(c, c.me, "content", id); if (!d.can.edit) throw denied("You can see this content but not add files to it.");
  const r = d.row; if (r.stage === "dropped") throw bad("This piece was dropped. Move it back before adding files.");
  const note = String(b.note || "").trim(); if (note.length > 500) throw bad("Keep the note under 500 characters.", "note");
  if (!Array.isArray(b.files) || !b.files.length) throw bad("Choose a file to add.", "files");
  await c.q("select 1 from content where id=$1 for update", [id]);   // two uploads at once still get their own numbers
  const ver = Number((await c.one("select coalesce(max(ver),0)+1 n from file where kind='content' and ref_id=$1", [id]))!.n);
  await attach(c, b.files, "content", id, 10); await c.q("update file set ver=$2, note=$3 where id=any($1::uuid[])", [b.files, ver, note]);
  await audit(c, "added files", "content", id, r.title, { version: ver }); c.touched.add("content");
  // an approval was given to the files as they were then, so new files go round again
  if (["approved", "published"].includes(r.stage)) await R.move(c, "content", id, "drafting"); else await c.q("update content set updated_at=hq_now() where id=$1", [id]);
  for (const p of new Set([r.owner_id, r.reviewer_id])) await notify(c, p as string, `${c.me.name} added version ${ver}: ${r.title}`, { detail: note.slice(0, 140), href: `?r=content:${id}` });
  return { ver };
}
/** Newest first. Only called for someone who may already open the piece. */
export async function versionsOf(q: Q, id: string) {
  const rows = await q.q("select f.id, f.name, f.mime, f.size, f.ver, f.note, f.at, p.name by_name from file f left join person p on p.id=f.uploaded_by where f.kind='content' and f.ref_id=$1 order by f.ver desc, f.at, f.name", [id]), out: { ver: number; note: string; at: string; by: string; files: Record<string, any>[] }[] = [];
  for (const f of rows) { let v = out.at(-1); if (!v || v.ver !== f.ver) out.push(v = { ver: f.ver, note: f.note, at: f.at, by: f.by_name, files: [] }); v.files.push({ id: f.id, name: f.name, mime: f.mime, size: f.size }); }
  return out;
}
