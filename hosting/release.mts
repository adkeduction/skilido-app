// Database changes for a release of the hosted HQ: the db/*.sql files the hosted database hasn't had yet.
//   node hosting/release.mts plan                 which files are new (reads only)
//   node hosting/release.mts rehearse <backup>    a local copy laid out like the hosted one, loaded with that backup, then the new files, then checks
//   node hosting/release.mts apply                runs the new files on Skilido One as one change: all of it or none of it
// Take a backup first (node hosting/backup.mts data/backups/<name>) and rehearse on it. See docs/GO-LIVE.md, "Each release".
import { execFileSync } from "node:child_process"; import { readdirSync, readFileSync } from "node:fs"; import path from "node:path"; import { openDb } from "../server/db.ts";
const ref = "qpcdaelthbydyldpetrx", dir = path.join(import.meta.dirname, "../db"), files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort(), [mode, from] = process.argv.slice(2);
const area = process.env.HQ_SCHEMA || "hq"; if (!/^hq(_[a-z0-9]+)*$/.test(area)) throw new Error("HQ_SCHEMA must be an HQ area.");
const remote = (sql: string, write = false): any[] => { const t = execFileSync("supabase", ["db", "query", ...(write ? ["--yes"] : ["--read-only"]), `--remote=${ref}`, "--output-format", "json", sql], { cwd: import.meta.dirname, encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "pipe"] }), j = JSON.parse(t.slice(t.search(/[[{]/))); return Array.isArray(j) ? j : j.rows || j.data?.rows || j.result || j.data || []; };
const done = () => new Set(remote(`select name from ${area}.migration`).map((r) => r.name)), pending = (had: Set<string>) => files.filter((f) => !had.has(f));
// Every table only the HQ server may touch, as db/004_lockdown.sql does for the first ones.
const LOCK = "do $$ declare t record; begin for t in select tablename from pg_tables where schemaname = 'AREA' loop execute format('alter table AREA.%I enable row level security', t.tablename); end loop; end $$;";
const script = (todo: string[], at = area) => `begin;\n${at === "hq_demo" ? "set local role hq_demo_app;\n" : ""}set local search_path = ${at}, extensions;\n${todo.map((f) => `-- ${f}\n${readFileSync(path.join(dir, f), "utf8")}\ninsert into ${at}.migration(name) values('${f}');`).join("\n")}\n${LOCK.replaceAll("AREA", at)}\ncommit;`;

if (mode === "plan") { const todo = pending(done()); console.log(todo.length ? `New: ${todo.join(", ")}` : "Nothing new."); }
else if (mode === "rehearse") {
  if (!from) throw new Error("Give the backup folder.");
  const had: Record<string, number> = JSON.parse(readFileSync(path.join(from, "_count.json"), "utf8")), applied = new Set(JSON.parse(readFileSync(path.join(from, "migration.json"), "utf8")).map((r: any) => r.name)), todo = pending(applied as Set<string>), db = await openDb();
  await db.exec("create schema extensions; create schema hq; set search_path = hq, extensions; create table migration(name text primary key, at timestamptz not null default now())");
  for (const f of files.filter((x) => applied.has(x))) await db.exec(f === "002_records.sql" ? readFileSync(path.join(import.meta.dirname, "../tests/old/002_records.sql"), "utf8") : readFileSync(path.join(dir, f), "utf8"));
  await db.exec("set session_replication_role = replica"); await db.exec(`truncate ${Object.keys(had).map((t) => `"${t}"`).join(", ")}`);
  for (const t of Object.keys(had)) { const cols = await db.q("select column_name c, data_type d, is_nullable n from information_schema.columns where table_schema='hq' and table_name=$1 and is_generated='NEVER' order by ordinal_position", [t]); const json = readFileSync(path.join(from, `${t}.json`), "utf8");
    await db.q(`insert into "${t}"(${cols.map((x) => `"${x.c}"`).join(", ")}) overriding system value select ${cols.map((x) => (x.d === "jsonb" && x.n === "NO" ? `coalesce("${x.c}", 'null'::jsonb)` : `"${x.c}"`)).join(", ")} from jsonb_populate_recordset(null::"${t}", $1::jsonb)`, [json]); }
  await db.exec("set session_replication_role = origin"); console.log(`Loaded ${Object.values(had).reduce((a, b) => a + b, 0)} rows in ${Object.keys(had).length} tables. New: ${todo.join(", ") || "none"}.`);
  await db.exec(script(todo, "hq").replace(LOCK.replaceAll("AREA", "hq"), "")); const ok = (n: string, x: any) => { console.log(x ? "ok  " : "FAIL", n); if (!x) process.exitCode = 1; };
  for (const [t, n] of Object.entries(had)) { const c = Number((await db.one(`select count(*)::int n from "${t}"`))!.n); if (c < n) ok(`${t} kept its ${n} rows`, false); } ok("every table kept its rows", process.exitCode !== 1);
  ok("the books still balance", Number((await db.one("select coalesce(sum(debit-credit),0)::bigint v from journal_line"))!.v) === 0);
  ok("the server's own startup check finds nothing left to apply", (await db.q("select name from migration")).length === files.length); await db.close();
}
else if (mode === "apply") { const todo = pending(done()); if (!todo.length) { console.log("Nothing new."); process.exit(0); } console.log(`Applying ${todo.join(", ")} as one change…`); remote(script(todo), true); const now = done(); console.log(todo.every((f) => now.has(f)) ? "Applied." : "NOT applied: check the database."); }
else console.log("Use: plan | rehearse <backup> | apply");
