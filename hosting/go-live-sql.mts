// Writes the change from the sample workspace to the real one, as one file. No record is removed: the sample area is renamed "hq_sample"
// and a new "hq" is made beside it, holding only the company, its departments and its people. See docs/GO-LIVE.md.
//   HQ_FILE_KEY=<key> HQ_EMAILS="dileep=name@skilido.com,shabana=name@skilido.com" node hosting/go-live-sql.mts <out folder>
// HQ_TEAM=<file.json> gives the real team { people, heads } (see Member in server/org.ts). Keep that file out of the repository.
// HQ_EMAILS sets the addresses sign-in codes go to. The CEO's is needed: without it nobody could get in once codes are on.
// Also writes the CEO's first sign-in link to <out>/ceo-link.txt (good for three days). Keep that folder private.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs"; import path from "node:path";
import { openDb, migrate } from "../server/db.ts"; import { seedOrg } from "../server/org.ts"; import { useFileKey } from "../server/files.ts"; import { syncChats } from "../server/chat.ts"; import { vapid } from "../server/push.ts"; import { makeInvite } from "../server/people.ts";
const out = process.argv[2]; if (!out || !process.env.HQ_FILE_KEY) { console.error("Give an output folder, and set HQ_FILE_KEY."); process.exit(1); } mkdirSync(out, { recursive: true });
// The office, from its Google Maps listing. HR can correct the pin from Attendance, standing in the office.
const ADDRESS = "6-144, 1st Floor, SD Plaza, Avilala, Vaikuntapuram Arch Road, near MR Palli Road, Dhanalakshmi Nagar, Tirupati, Andhra Pradesh 517502";
const OFFICE = { lat: 13.6154555, lng: 79.4150701, radius: 15, accuracy: 50, away: true };
const db = await openDb({}); await migrate(db); await useFileKey(db, ""); await seedOrg(db, process.env.HQ_TEAM ? JSON.parse(readFileSync(process.env.HQ_TEAM, "utf8")) : undefined); await db.tx((t) => syncChats(t)); await vapid(db);
await db.q("update setting set value = value || $1::jsonb where key='company'", [JSON.stringify({ address: ADDRESS, state: "Andhra Pradesh" })]);
await db.q("insert into setting(key,value) values('office',$1) on conflict(key) do update set value=excluded.value", [JSON.stringify(OFFICE)]);
for (const x of (process.env.HQ_EMAILS || "").split(",").map((s) => s.trim()).filter(Boolean)) { const [who, mail] = x.split("="); if (!/^\S+@skilido\.com$/i.test(mail || "") || !(await db.one("update person set email=$2 where username=$1 returning 1 x", [who, mail.toLowerCase()]))) { console.error(`Check this address: ${x}`); process.exit(1); } }
if (!(await db.one("select 1 from person where username='dileep' and email is not null"))) console.warn("No address for the CEO yet. Set HQ_EMAILS before running this on the live site.");
const ceo = (await db.one("select id from person where username='dileep'"))!.id, link = `https://hq.skilido.com/join#${await makeInvite(db, ceo)}`;
const dir = path.join(import.meta.dirname, "../db"), files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
const tables = (await db.q("select tablename t from pg_tables where schemaname='public' and tablename<>'migration' order by 1")).map((r) => r.t as string), rows: string[] = [], count: Record<string, number> = {};
for (const t of tables) {
  const got = (await db.q(`select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)::text j, count(*)::int n from "${t}" x`))[0]; if (!got.n) continue; count[t] = got.n;
  const cols = await db.q("select column_name c, data_type d, is_nullable n from information_schema.columns where table_schema='public' and table_name=$1 and is_generated='NEVER' order by ordinal_position", [t]);
  const names = cols.map((x) => `"${x.c}"`).join(", "), take = cols.map((x) => (x.d === "jsonb" && x.n === "NO" ? `coalesce("${x.c}", 'null'::jsonb)` : `"${x.c}"`)).join(", ");
  // The database files may have put a row there already: a setting takes the value from here, anything else is left as it is.
  const clash = t === "setting" ? "on conflict (key) do update set value = excluded.value" : "on conflict do nothing";
  rows.push(`insert into "${t}"(${names}) overriding system value select ${take} from jsonb_populate_recordset(null::"${t}", $row$${got.j}$row$::jsonb) ${clash};`);
}
const seqs = await db.q("select s.relname s, t.relname t, a.attname c from pg_class s join pg_depend d on d.objid=s.oid and d.deptype in ('a','i') join pg_class t on t.oid=d.refobjid join pg_attribute a on a.attrelid=t.oid and a.attnum=d.refobjsubid where s.relkind='S' and t.relnamespace='public'::regnamespace");
const check = Object.entries(count).map(([t, n]) => `if (select count(*) from hq."${t}") < ${n} then raise exception 'Short count in ${t}'; end if;`).join(" ");
writeFileSync(path.join(out, "go-live.sql"), [
  "begin;", "alter schema hq rename to hq_sample;", "create schema hq;", "revoke all on schema hq from public;", "set local search_path = hq, extensions;",
  "create table migration(name text primary key, at timestamptz not null default now());",
  ...files.map((f) => `-- ${f}\n${readFileSync(path.join(dir, f), "utf8")}\ninsert into hq.migration(name) values('${f}');`),
  "set local session_replication_role = replica;", ...rows,
  ...seqs.map((s) => `select setval('hq.${s.s}', greatest((select coalesce(max("${s.c}"),0) from hq."${s.t}"),1));`),
  "set local session_replication_role = origin;",
  "do $$ declare t record; begin for t in select tablename from pg_tables where schemaname = 'hq' loop execute format('alter table hq.%I enable row level security', t.tablename); end loop; end $$;",
  `do $$ begin ${check} if exists (select 1 from hq.setting where key='sample_only') then raise exception 'The new workspace is marked as sample'; end if; end $$;`,
  "commit;", ""].join("\n"));
writeFileSync(path.join(out, "go-back.sql"), "begin;\nalter schema hq rename to hq_real_kept;\nalter schema hq_sample rename to hq;\ncommit;\n");
writeFileSync(path.join(out, "ceo-link.txt"), link + "\n", { mode: 0o600 });
console.log(`${count.person} people, ${files.length} database files. Written to ${out}.`); await db.close();
