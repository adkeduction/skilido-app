// Runs hosting/cutover/real-in.sql and real-out.sql on a local copy built from the two backups. Touches nothing hosted.
//   HQ_FILE_KEY=<key> node hosting/rehearse-cutover.mts <backup of hq> <backup of hq_real>
import { readdirSync, readFileSync } from "node:fs"; import path from "node:path"; import { openDb } from "../server/db.ts"; import { hosted } from "../server/hosted.ts"; import { sha } from "../server/people.ts"; import { runJobs } from "../server/jobs.ts";
const [live, real] = process.argv.slice(2), dir = path.join(import.meta.dirname, "../db"), files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort(), here = (f: string) => readFileSync(path.join(import.meta.dirname, f), "utf8");
if (!real || !process.env.HQ_FILE_KEY) throw new Error("Give both backup folders and set HQ_FILE_KEY."); delete process.env.BREVO_API_KEY; delete process.env.HQ_BLOB_URL; delete process.env.HQ_RELAY_KEY;
const db = await openDb(), ok = (n: string, x: any) => { console.log(x ? "ok  " : "FAIL", n); if (!x) process.exitCode = 1; }, num = async (sql: string) => Number((await db.one(sql))!.n);
await db.exec("create schema extensions");
async function load(area: string, from: string) {
  const had: Record<string, number> = JSON.parse(readFileSync(path.join(from, "_count.json"), "utf8")), applied = new Set(JSON.parse(readFileSync(path.join(from, "migration.json"), "utf8")).map((r: any) => r.name));
  await db.exec(`create schema ${area}; set search_path = ${area}, extensions; create table migration(name text primary key, at timestamptz not null default now())`);
  for (const f of files.filter((x) => applied.has(x))) await db.exec(f === "002_records.sql" ? readFileSync(path.join(import.meta.dirname, "../tests/old/002_records.sql"), "utf8") : readFileSync(path.join(dir, f), "utf8"));
  await db.exec("set session_replication_role = replica"); await db.exec(`truncate ${Object.keys(had).map((t) => `"${t}"`).join(", ")}`);
  for (const t of Object.keys(had)) { const cols = await db.q("select column_name c, data_type d, is_nullable n from information_schema.columns where table_schema=$2 and table_name=$1 and is_generated='NEVER' order by ordinal_position", [t, area]); await db.q(`insert into "${t}"(${cols.map((x) => `"${x.c}"`).join(", ")}) overriding system value select ${cols.map((x) => (x.d === "jsonb" && x.n === "NO" ? `coalesce("${x.c}", 'null'::jsonb)` : `"${x.c}"`)).join(", ")} from jsonb_populate_recordset(null::"${t}", $1::jsonb)`, [readFileSync(path.join(from, `${t}.json`), "utf8")]); }
  await db.exec("set session_replication_role = origin");
  const todo = files.filter((f) => !applied.has(f)); for (const f of todo) await db.exec(`begin;\n${readFileSync(path.join(dir, f), "utf8")}\ninsert into migration(name) values('${f}');\ncommit;`);
  console.log(`${area}: loaded ${Object.values(had).reduce((a, b) => a + b, 0)} rows, then applied ${todo.join(", ") || "nothing"}`);
}
await load("hq", live); await load("hq_real", real);
// a pretend open session in the trial, to prove that people stay signed in across the switch
const who = (await db.one("select p.id, lower(p.email) email from hq.person p join hq.signin_pin s on s.person_id=p.id order by p.username limit 1"))!, token = "rehearsal-token";
await db.q("insert into hq.signin(hash,person_id,until) values($1,$2,now()+interval '7 days')", [sha(token), who.id]);
const before = { device: await num("select count(*) n from hq.device"), pins: await num("select count(*) n from hq.signin_pin"), people: await num("select count(*) n from hq.person where status='active'") };
await db.exec(here("cutover/real-in.sql")); await db.exec("set search_path = hq, extensions");
ok("same number of people", (await num("select count(*) n from person where status='active'")) === before.people);
ok("every trusted device is there", (await num("select count(*) n from device")) >= before.device);
ok("every PIN is there", (await num("select count(*) n from signin_pin")) >= before.pins);
ok("no invented school, visit, invoice or task", (await num("select (select count(*) from school)+(select count(*) from visit)+(select count(*) from invoice)+(select count(*) from task) n")) === 0);
const h = await hosted({ db, later: () => {} }), get = async (p: string, cookie = "") => { const r = await h(new Request("https://hq.skilido.com" + p, { headers: cookie ? { cookie } : {} })); return { s: r.status, b: (await r.json()) as any }; };
const start = await get("/api/start"); ok("not the sample sign-in, and no names shown", start.s === 200 && start.b.demo === false && !start.b.people.length);
const boot = await get("/api/boot", `__Host-hq=${token}`); ok("an open session is still signed in as the same person", boot.s === 200 && (await db.one("select lower(email) email from person where id=$1", [boot.b.me.id]))?.email === who.email);
const heads = await db.q("select distinct p.id from person p join department d on d.head_id=p.id"); let bad = 0;
for (const [i, p] of heads.entries()) { const t = `head-${i}`; await db.q("insert into signin(hash,person_id,until) values($1,$2,now()+interval '1 day')", [sha(t), p.id]); for (const at of ["/api/boot", "/api/chat", "/api/today"]) if ((await get(at, `__Host-hq=${t}`)).s >= 500) { bad++; console.log("    failed:", at); } }
ok(`${heads.length} department heads open their pages`, !bad);
const counts = async () => Object.fromEntries(await Promise.all((await db.q("select tablename t from pg_tables where schemaname='hq'")).map(async (r) => [r.t, await num(`select count(*) n from "${r.t}"`)]))), a = await counts(); await runJobs(db, false); const b = await counts();
console.log("The automatic jobs would add:", Object.fromEntries(Object.entries(b).filter(([t, n]) => n !== a[t]).map(([t, n]) => [t, (n as number) - (a[t] as number)])));
await db.exec(here("cutover/real-out.sql")); ok("undo puts the trial back", (await num("select count(*) n from hq.school")) > 0 && (await num("select count(*) n from hq_real.person")) === before.people);
await db.close();
