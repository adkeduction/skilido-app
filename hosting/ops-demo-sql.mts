// Adds the Operations showcase to the hosted sample. It works on a local copy of a backup of the demo area and only writes a file of SQL.
// Nothing is deleted and nobody is told. The SQL stops by itself if the hosted records changed after the backup was made.
//   HQ_FILE_KEY=<key> node hosting/ops-demo-sql.mts <backup folder> <out folder>
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs"; import path from "node:path"; import { openDb, type Db } from "../server/db.ts"; import { useFileKey } from "../server/files.ts"; import { showcase } from "../server/showcase.ts";
const [from, out] = process.argv.slice(2); if (!from || !out || !process.env.HQ_FILE_KEY) { console.error("Give the backup folder and an output folder, and set HQ_FILE_KEY."); process.exit(1); }
const dir = path.join(import.meta.dirname, "../db"), read = (f: string) => readFileSync(path.join(dir, f), "utf8"), files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
const had: Record<string, number> = JSON.parse(readFileSync(path.join(from, "_count.json"), "utf8")), rows = (t: string) => readFileSync(path.join(from, `${t}.json`), "utf8"), applied = new Set<string>(JSON.parse(rows("migration")).map((r: any) => r.name));
const schools: any[] = JSON.parse(rows("school")); if (!schools.length || schools.some((s) => !s.sample)) { console.error("This backup has no sample schools, or has real ones. Only the demo area gets the showcase."); process.exit(1); }
const SKIP = /^(migration|notification|mail|push_sub|chat.*)$/;
const colsOf = async (db: Db, t: string) => (await db.q("select column_name c, data_type d, is_nullable n from information_schema.columns where table_schema='hq' and table_name=$1 and is_generated='NEVER' order by ordinal_position", [t])) as { c: string; d: string; n: string }[];
const put = (t: string, cols: { c: string; d: string; n: string }[], json: string) => `insert into hq."${t}"(${cols.map((x) => `"${x.c}"`).join(", ")}) overriding system value select ${cols.map((x) => (x.d === "jsonb" && x.n === "NO" ? `coalesce("${x.c}", 'null'::jsonb)` : `"${x.c}"`)).join(", ")} from jsonb_populate_recordset(null::hq."${t}", ${json});`;
const SEQS = "select s.relname s, t.relname t, a.attname c from pg_class s join pg_depend d on d.objid=s.oid and d.deptype in ('a','i') join pg_class t on t.oid=d.refobjid join pg_attribute a on a.attrelid=t.oid and a.attnum=d.refobjsubid where s.relkind='S' and s.relnamespace='hq'::regnamespace order by 1";
const setval = (s: any) => `select setval('hq."${s.s}"', greatest((select coalesce(max("${s.c}"),0) from hq."${s.t}"),1));`;

/** The backup as the hosted database holds it, brought up to this code's migrations. */
async function copy(): Promise<Db> {
  const db = await openDb(); await db.exec("create schema extensions; create schema hq; set search_path = hq, extensions; create table migration(name text primary key, at timestamptz not null default now())");
  for (const f of files.filter((x) => applied.has(x))) await db.exec(f === "002_records.sql" ? readFileSync(path.join(import.meta.dirname, "../tests/old/002_records.sql"), "utf8") : read(f));
  await db.exec("set session_replication_role = replica"); await db.exec(`truncate ${(await db.q("select tablename t from pg_tables where schemaname='hq'")).map((r) => `"${r.t}"`).join(", ")}`);
  for (const t of Object.keys(had)) { const all = JSON.parse(rows(t)); if (all.length !== had[t]) throw new Error(`${t} is not complete`); const cols = await colsOf(db, t); if (!cols.length) throw new Error(`The copy has no table ${t}`); for (let i = 0; i < all.length; i += 400) await db.q(put(t, cols, "$1::jsonb").replace(/;$/, ""), [JSON.stringify(all.slice(i, i + 400))]); }
  await db.exec("set session_replication_role = origin"); for (const s of await db.q(SEQS)) await db.q(setval(s));
  for (const f of files.filter((x) => !applied.has(x))) { await db.exec(read(f)); await db.q("insert into migration(name) values($1)", [f]); }
  return db;
}

const db = await copy();
const pk = Object.fromEntries((await db.q("select t.relname t, array_agg(a.attname::text order by a.attnum) c from pg_constraint k join pg_class t on t.oid=k.conrelid join pg_attribute a on a.attrelid=k.conrelid and a.attnum=any(k.conkey) where k.contype='p' and k.connamespace='hq'::regnamespace group by 1")).map((r) => [r.t as string, r.c as string[]]));
const snap = async () => { const m: Record<string, Map<string, any>> = {}; for (const { t } of await db.q("select tablename t from pg_tables where schemaname='hq' order by 1")) { if (SKIP.test(t)) continue; if (!pk[t]) throw new Error(`${t} has no key`); m[t] = new Map((await db.q(`select to_jsonb(x) j from "${t}" x order by ctid`)).map((r) => [JSON.stringify(pk[t].map((c) => r.j[c])), r.j])); } return m; };
const was = await snap(); await useFileKey(db, ""); await showcase(db); const now = await snap();

const lit = (v: any) => `'${JSON.stringify(v).replace(/'/g, "''")}'::jsonb`, sql: string[] = [], before: Record<string, number> = {}, after: Record<string, number> = {}, plus: Record<string, number> = {}; let added = 0, changed = 0;
for (const t of Object.keys(now)) {
  const cols = await colsOf(db, t), ins: any[] = [], was_ = was[t] || new Map(); for (const k of was_.keys()) if (!now[t].has(k)) throw new Error(`A row of ${t} would be lost: ${k}`);
  const note = () => { before[t] = was_.size; after[t] = now[t].size; };
  for (const [k, r] of now[t]) { const o = was_.get(k); if (!o) { ins.push(r); continue; } const diff = cols.filter((c) => JSON.stringify(o[c.c]) !== JSON.stringify(r[c.c])); if (!diff.length) continue; changed++; note();
    sql.push(`update hq."${t}" x set ${diff.map((c) => `"${c.c}"=y."${c.c}"`).join(", ")} from jsonb_populate_record(null::hq."${t}", ${lit(Object.fromEntries([...pk[t], ...diff.map((c) => c.c)].map((c) => [c, r[c]])))}) y where ${pk[t].map((c) => `x."${c}"=y."${c}"`).join(" and ")};`); }
  if (ins.length) { note(); plus[t] = ins.length; added += ins.length; for (let i = 0; i < ins.length; i += 200) sql.push(put(t, cols, lit(ins.slice(i, i + 200)))); }
}
if (!sql.length) throw new Error("The showcase is already in this backup.");
const count = (o: object, why: string) => `for c in select * from jsonb_each_text('${JSON.stringify(o)}'::jsonb) loop execute format('select count(*) from hq.%I', c.key) into n; if n <> c.value::bigint then raise exception '${why} %: % instead of %', c.key, n, c.value; end if; end loop;`;
const file = `begin;
set local search_path = hq, extensions;
do $$ declare c record; n bigint; begin
  if not exists(select 1 from hq.school) or exists(select 1 from hq.school where not sample) then raise exception 'This is not the sample area'; end if;
  if exists(select 1 from hq.job_run where name='sample' and key='ops-showcase') then raise exception 'This was already done'; end if;
  if (select count(*) from hq.migration where name = any(string_to_array('${files.join(",")}', ','))) <> ${files.length} then raise exception 'Apply the new database files first'; end if;
  ${count(before, "The hosted records changed after the backup. Make a new one:")} end $$;
set local session_replication_role = replica;
${sql.join("\n")}
set local session_replication_role = origin;
${(await db.q(SEQS)).map(setval).join("\n")}
do $$ declare c record; n bigint; begin
  -- nothing is deleted, so only the tables written here could have gained a link to nowhere
  for c in select conrelid::regclass::text t, confrelid::regclass::text p, a.attname ca, b.attname pa from pg_constraint k join pg_class w on w.oid=k.conrelid join pg_attribute a on a.attrelid=k.conrelid and a.attnum=k.conkey[1] join pg_attribute b on b.attrelid=k.confrelid and b.attnum=k.confkey[1] where k.contype='f' and k.connamespace='hq'::regnamespace and w.relname = any(string_to_array('${Object.keys(after).join(",")}', ',')) loop
    execute format('select count(*) from %s x where x.%I is not null and not exists (select 1 from %s y where y.%I = x.%I)', c.t, c.ca, c.p, c.pa, c.ca) into n; if n > 0 then raise exception 'Broken link: % %', c.t, c.ca; end if; end loop;
  ${count(after, "Wrong count in")}
  if (select coalesce(sum(debit-credit),0) from hq.journal_line) <> 0 then raise exception 'The books do not balance'; end if; end $$;
commit;
`;
await db.close(); const check = await copy(); await check.exec(file); await check.close();   // it has to apply to an untouched copy before it is handed over
mkdirSync(out, { recursive: true, mode: 0o700 }); writeFileSync(path.join(out, "ops-demo.sql"), file, { mode: 0o600 });
console.log(`${added} new rows in ${Object.keys(plus).length} tables, ${changed} rows changed, none removed. It applies to a fresh copy of the backup.`); console.log("new:", plus);
