// Writes the sample workspace as SQL, for its own area ("hq") of the database. It creates that area and touches nothing outside it.
//   HQ_FILE_KEY=<key> node hosting/sample-sql.mts <out folder>
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs"; import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto"; import path from "node:path";
import { openDb, migrate } from "../server/db.ts"; import { seedOrg } from "../server/org.ts"; import { seedSample } from "../server/sample.ts"; import { useFileKey } from "../server/files.ts"; import { syncChats } from "../server/chat.ts"; import { vapid } from "../server/push.ts";
const out = process.argv[2], area = process.env.HQ_SCHEMA || "hq", role = process.env.HQ_ROLE || ""; if (!/^hq(_[a-z0-9]+)*$/.test(area) || !/^[a-z_]*$/.test(role)) throw new Error("Bad area or role.");
const as = role ? `set local role ${role};\n` : "", make = role ? "" : `create schema ${area};\nrevoke all on schema ${area} from public;\n`;
 if (!out || !process.env.HQ_FILE_KEY) { console.error("Give an output folder, and set HQ_FILE_KEY."); process.exit(1); } mkdirSync(out, { recursive: true });
/** This workspace is open to anyone with the link, so invented pay, leave and reviews never carry a real colleague's name. */
const CAST: [string, string][] = [["Dileep Kumar", "Vikram Shah"], ["Dileep", "Vikram"], ["dileep", "vikram"], ["Sreenivas Reddy", "Arjun Varma"], ["Sreenivas", "Arjun"], ["sreenivas", "arjun"], ["Rakesh", "Divya Pillai"], ["rakesh", "divya"], ["Shabana", "Suresh Agarwal"], ["shabana", "suresh"], ["Fatima", "Lakshmi Menon"], ["fatima", "lakshmi"], ["Vignesh", "Farah Khan"], ["vignesh", "farah"], ["Arrif", "Kavya Nair"], ["arrif", "kavya"], ["Aameah", "Ritu Malhotra"], ["aameah", "ritu"]];
const cast = (s: string) => (process.env.HQ_FROM ? [] : CAST).reduce((t, [a, b]) => t.replace(new RegExp(`(?<![A-Za-z])${a}(?![A-Za-z])`, "g"), b), s);
/** The trial the owner worked in: the real team's names with invented work. Email addresses, sign-ins, keys and waiting mail are
 *  taken out here, on this computer, before anything is sent; stored files are sealed again with the test server's own key. */
async function fromBackup(folder: string) {
  const old = Buffer.from(process.env.HQ_OLD_FILE_KEY || "", "hex"), next = Buffer.from(process.env.HQ_FILE_KEY!, "hex"); if (old.length !== 32) throw new Error("Set HQ_OLD_FILE_KEY to the key the backup's files were sealed with.");
  const had: Record<string, number> = JSON.parse(readFileSync(path.join(folder, "_count.json"), "utf8"));
  await db.exec("set session_replication_role = replica"); await db.exec(`truncate ${Object.keys(had).map((t) => `"${t}"`).join(", ")}`);
  for (const t of Object.keys(had)) { const cols = await db.q("select column_name c, data_type d, is_nullable n from information_schema.columns where table_schema='public' and table_name=$1 and is_generated='NEVER' order by ordinal_position", [t]); await db.q(`insert into "${t}"(${cols.map((x) => `"${x.c}"`).join(", ")}) overriding system value select ${cols.map((x) => (x.d === "jsonb" && x.n === "NO" ? `coalesce("${x.c}", 'null'::jsonb)` : `"${x.c}"`)).join(", ")} from jsonb_populate_recordset(null::"${t}", $1::jsonb)`, [readFileSync(path.join(folder, `${t}.json`), "utf8")]); }
  for (const f of await db.q("select id, data from file where data is not null and octet_length(data) > 28")) {
    const b = Buffer.from(f.data), d = createDecipheriv("aes-256-gcm", old, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); const plain = Buffer.concat([d.update(b.subarray(28)), d.final()]);
    const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", next, iv), x = Buffer.concat([c.update(plain), c.final()]); await db.q("update file set data=$2 where id=$1", [f.id, Buffer.concat([iv, c.getAuthTag(), x])]);
  }
  for (const t of ["device", "signin", "signin_pin", "signin_code", "push_sub", "mail", "secret"]) if (had[t] !== undefined) await db.q(`delete from "${t}"`);
  // the trial was trimmed by hand, so a few rows point at something that is gone: empty the pointer, or drop the row
  for (let again = true; again; ) { again = false; for (const k of await db.q("select c.conrelid::regclass::text t, c.confrelid::regclass::text p, a.attname ca, b.attname pa, a.attnotnull need from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[1] join pg_attribute b on b.attrelid=c.confrelid and b.attnum=c.confkey[1] where c.contype='f' and array_length(c.conkey,1)=1")) {
    const gone = `from ${k.t} x where x.${k.ca} is not null and not exists(select 1 from ${k.p} y where y.${k.pa}=x.${k.ca})`, n = Number((await db.one(`select count(*)::int n ${gone}`))!.n); if (!n) continue; again = true; console.log(`Trial leftovers: ${n} in ${k.t}.${k.ca}`);
    await db.q(k.need ? `delete ${gone}` : `update ${k.t} x set ${k.ca}=null where x.${k.ca} is not null and not exists(select 1 from ${k.p} y where y.${k.pa}=x.${k.ca})`); } }
  await db.q("update person set email=username||'@example.com', pass_hash=null, invite_hash=null, invite_until=null");
  for (const [k, v] of [["sample_only", "true"], ["auto_reminders", "false"]]) await db.q("insert into setting(key,value) values($1,$2) on conflict(key) do update set value=excluded.value", [k, v]);
  await db.exec("set session_replication_role = origin"); await useFileKey(db, ""); await vapid(db);
}
const db = await openDb({}); await migrate(db); const from = process.env.HQ_FROM || "";
if (from) await fromBackup(from); else { await useFileKey(db, ""); await seedOrg(db); await seedSample(db); await db.tx((t) => syncChats(t)); await vapid(db); await db.q("insert into setting(key,value) values('sample_only','true')"); }
// on the test server the first person on the list has every access, so each screen can be tried
if (role) await db.q("update person set super_admin=true where id=(select head_id from department where code='LEAD')");
const dir = path.join(import.meta.dirname, "../db"), head = `set local search_path = ${area}, extensions;\n`, tables = (await db.q("select tablename t from pg_tables where schemaname='public' order by 1")).map((r) => r.t as string);
writeFileSync(path.join(out, "1-tables.sql"), `begin;\n${make}${as}${head}create table migration(name text primary key, at timestamptz not null default now());\n${readdirSync(dir).filter((f) => f.endsWith(".sql")).sort().map((f) => readFileSync(path.join(dir, f), "utf8")).join("\n")}\nalter table migration enable row level security;\ncommit;\n`);
const rows: string[] = [], count: Record<string, number> = {}; for (const t of tables) { count[t] = 0; const cols = (await db.q("select column_name c, data_type d, is_nullable n from information_schema.columns where table_schema='public' and table_name=$1 order by ordinal_position", [t])).map((x) => (x.d === "jsonb" && x.n === "NO" ? `coalesce("${x.c}", 'null'::jsonb)` : `"${x.c}"`)).join(", "), names = (await db.q("select column_name c from information_schema.columns where table_schema='public' and table_name=$1 order by ordinal_position", [t])).map((x) => `"${x.c}"`).join(", "); for (let at = 0; ; at += 400) { const r = await db.q(`select to_jsonb(x) j from "${t}" x order by ctid offset ${at} limit 400`); if (!r.length) break; if (at === 0 && t === "letter_template" && role) rows.push(`delete from ${area}.letter_template;`); count[t] += r.length; rows.push(`insert into ${area}."${t}" (${names}) select ${cols} from jsonb_populate_recordset(null::${area}."${t}", $hqrows$${cast(JSON.stringify(r.map((x) => x.j)))}$hqrows$::jsonb) on conflict do nothing;`); } }
// Rows go in with the checks between tables paused, because they were already accepted once. Then every link, every count and the books are checked before anything is kept.
const seqs = await db.q("select s.relname s, t.relname t, a.attname c from pg_class s join pg_depend d on d.objid=s.oid and d.deptype in ('a','i') join pg_class t on t.oid=d.refobjid join pg_attribute a on a.attrelid=t.oid and a.attnum=d.refobjsubid where s.relkind='S'");
const check = `do $$ declare c record; n bigint; begin
  for c in select conrelid::regclass::text t, confrelid::regclass::text p, a.attname ca, b.attname pa from pg_constraint k join pg_attribute a on a.attrelid=k.conrelid and a.attnum=k.conkey[1] join pg_attribute b on b.attrelid=k.confrelid and b.attnum=k.confkey[1] where k.contype='f' and k.connamespace='${area}'::regnamespace loop
    execute format('select count(*) from %s x where x.%I is not null and not exists (select 1 from %s y where y.%I = x.%I)', c.t, c.ca, c.p, c.pa, c.ca) into n; if n > 0 then raise exception 'Broken link: % %', c.t, c.ca; end if; end loop;
  for c in select * from jsonb_each_text('${JSON.stringify(count)}'::jsonb) loop execute format('select count(*) from ${area}.%I', c.key) into n; if n <> c.value::bigint then raise exception 'Wrong count in %: % instead of %', c.key, n, c.value; end if; end loop;
  if (select coalesce(sum(debit-credit),0) from ${area}.journal_line) <> 0 then raise exception 'The books do not balance'; end if; end $$;`;
// The demo area is loaded in parts, small enough for the database service to take; a part can safely be run again.
if (role) {
  const open = `begin;\nset local session_replication_role = replica;\n${as}${head}`, shut = "reset role;\nset local session_replication_role = origin;\ncommit;\n", parts: string[] = [""];
  for (const r of rows) { if (parts.at(-1)!.length + r.length > 1_500_000 && parts.at(-1)) parts.push(""); parts[parts.length - 1] += r + "\n"; }
  parts.forEach((t, i) => writeFileSync(path.join(out, `2-rows-${String(i + 1).padStart(2, "0")}.sql`), open + t + shut));
  writeFileSync(path.join(out, "3-check.sql"), `begin;\n${head}${seqs.map((s) => `select setval('${area}.${s.s}', greatest((select coalesce(max("${s.c}"),0) from ${area}."${s.t}"),1));`).join("\n")}\n${check}\ncommit;\n`);
} else writeFileSync(path.join(out, "2-rows.sql"), `begin;\nset local session_replication_role = replica;\n${as}${head}${rows.join("\n")}\n${seqs.map((s) => `select setval('${area}.${s.s}', greatest((select coalesce(max("${s.c}"),0) from ${area}."${s.t}"),1));`).join("\n")}\n${role ? "reset role;\n" : ""}set local session_replication_role = origin;\n${check}\ncommit;\n`);
console.log(tables.length, "tables,", Object.values(count).reduce((a, b) => a + b, 0), "rows"); await db.close();
