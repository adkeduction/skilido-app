// A trial workspace: the real team, with invented work in every department, for trying HQ out. It is built in its own area
// ("hq_trial") beside the real one, then the two are swapped by name. Nothing real is changed or removed.
//   HQ_FILE_KEY=<key> node hosting/trial-sql.mts <trial-team.json> <out folder>
// trial-team.json: { "<sample username>": { name, title, email, super_admin? } }. Sales beyond the sample's five use fellow5, fellow6 …
// Writes 1-tables.sql and 2-rows.sql (load these first), swap-in.sql, and swap-out.sql to go back to the real records.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs"; import path from "node:path";
import { openDb, migrate } from "../server/db.ts"; import { seedOrg } from "../server/org.ts"; import { seedSample } from "../server/sample.ts"; import { useFileKey } from "../server/files.ts"; import { syncChats } from "../server/chat.ts"; import { vapid } from "../server/push.ts";
import { act, loadMe } from "../server/ctx.ts"; import * as F from "../server/finance.ts"; import { span } from "../server/util.ts";
const [teamFile, out] = process.argv.slice(2); if (!out || !process.env.HQ_FILE_KEY) { console.error("Give the team file and an output folder, and set HQ_FILE_KEY."); process.exit(1); } delete process.env.BREVO_API_KEY; mkdirSync(out, { recursive: true });
const team: Record<string, { name: string; title: string; email: string; super_admin?: boolean }> = JSON.parse(readFileSync(teamFile, "utf8"));
const db = await openDb({ dir: process.env.HQ_TRIAL_DIR }); await migrate(db); await useFileKey(db, ""); await seedOrg(db); // Only the real team is paid, so payroll, payslips and the books never hold an invented person.
await db.q(`create function team_pay_only() returns trigger language plpgsql as $f$ begin if exists (select 1 from person where id=new.person_id and username <> all('{${Object.keys(team).join(",")}}'::text[])) then new.salary_month := null; end if; return new; end $f$`);
await db.q("create trigger team_pay_only before insert or update on person_private for each row execute function team_pay_only()");
await seedSample(db, Object.keys(team).filter((u) => /^fellow([5-9]|\d\d)$/.test(u))); await db.tx((t) => syncChats(t)); await vapid(db);
// The corners the story doesn't reach, so no section opens empty.
const ids = Object.fromEntries((await db.q("select username, id from person")).map((r) => [r.username, r.id as string])), schools = (await db.q("select id, name from school where stage='live' order by key limit 6")).map((r) => r)!;
for (const [i, [item, days, stage]] of ([["Data protection consent from parents", 20, "to_do"], ["Trainer background check renewal", 6, "in_progress"], ["Fire safety certificate for the store room", -4, "overdue"], ["School agreement renewal", 45, "to_do"], ["Child safety policy signed by trainers", -20, "done"], ["Annual insurance for equipment", 75, "to_do"]] as [string, number, string][]).entries())
  await db.q("insert into compliance(key,stage,owner_id,created_by,sample,item,school_id,requirement,due_on,renew_months) values($1,$2,$3,$3,true,$4,$5,'Sample requirement',current_date+$6::int,12)", [`CP-S${i + 1}`, stage, ids.ops, item, i % 2 ? schools[i % schools.length]?.id : null, days]);
for (const [i, r] of (await db.q("select id from invoice where stage in ('sent','part_paid') and total-paid > 2000000 order by number limit 3")).entries()) {
  const n = await act(db, (await loadMe(db, ids.shabana))!, (c) => F.creditNote(c, r.id, { reason: "Fewer students joined than planned", amount: 500000 }), { sample: true });
  if (i < 2) await act(db, (await loadMe(db, ids.dileep))!, (c) => F.approveCreditNote(c, n.id), { sample: true });
}
for (const [i, u] of ["fellow5", "fellow9", "trainer2", "accounts1"].filter((u) => ids[u]).entries()) await db.q("insert into probation(person_id,till,state,updated_by) values($1,current_date+$2::int,'on',$3) on conflict do nothing", [ids[u], 12 + i * 20, ids.shabana]);
for (const [i, u] of Object.keys(ids).filter((u) => /^(arrif|fellow|senior)/.test(u)).entries()) await db.q("insert into sales_target(person_id,month,amount,schools,set_by,sample) values($1,to_char(current_date,'YYYY-MM'),$2,$3,$4,true) on conflict do nothing", [ids[u], (6 + (i % 5) * 2) * 100_000_00, 1 + (i % 3), ids.dileep]);
for (const [i, r] of (await db.q("select id, on_date from post where stage<>'published' and on_date is not null order by on_date limit 4")).entries()) await db.q("insert into post_move(post_id,from_date,to_date,by_id,reason,sample) values($1,$2::date-3,$2,$3,'Waiting for photos from the school',true)", [r.id, r.on_date, ids.vignesh]);
for (const r of await db.q("select r.id, r.person_id, r.cadence, r.pos from responsibility r where r.person_id is not null and r.cadence in ('day','week') and r.pos % 2 = 0")) await db.q("insert into responsibility_done(responsibility_id,period,by_id) values($1,$2,$3) on conflict do nothing", [r.id, span(r.cadence).key, r.person_id]);
for (const r of await db.q("select person_id, on_date, in_at, out_at from attendance where in_at is not null and on_date >= current_date - 7")) for (const [kind, at] of [["in", r.in_at], ["out", r.out_at]] as const) if (at) await db.q("insert into punch(person_id,on_date,kind,at,place,sample) values($1,$2,$3,$4,'office',true)", [r.person_id, r.on_date, kind, at]);
for (const k of await db.q("select person_id, metric, period from kpi where ended_at is null and person_id=$1", [ids.arrif])) await db.q("insert into plan_kpi_weight(person_id,metric,period,weight,set_by) values($1,$2,$3,50,$4) on conflict do nothing", [k.person_id, k.metric, k.period, ids.dileep]);
for (const [kind, sql] of [["deal", "select id, owner_id from deal order by id limit 12"], ["task", "select id, owner_id from task order by id limit 12"], ["request", "select id, requester_id owner_id from request order by id limit 8"], ["school", "select id, owner_id from school order by id limit 8"]] as const)
  for (const [i, r] of (await db.q(sql)).entries()) await db.q("insert into note(kind,record_id,author_id,body,at) values($1,$2,$3,$4,now() - ($5::int * interval '7 hours'))", [kind, r.id, i % 3 === 0 ? ids.dileep : r.owner_id || ids.dileep, ["Please keep this moving this week.", "Spoke to them today. Details are updated above.", "Waiting on one confirmation, will close it after."][i % 3], i]);
for (const [i, [name, period, days, stage]] of ([["GSTR-3B return", "This month", 9, "preparing"], ["TDS payment", "This month", 4, "upcoming"], ["Professional tax", "This quarter", 21, "upcoming"]] as [string, string, number, string][]).entries())
  await db.q("insert into filing(key,stage,owner_id,created_by,sample,name,period,due_on) values($1,$2,$3,$3,true,$4,$5,current_date+$6::int)", [`TX-S${i + 1}`, stage, ids.shabana, name, period, days]);
let dc = 0; for (const u of Object.keys(team)) for (const [type, title, stage] of [["ID proof", "ID proof (sample)", "verified"], ["Bank details", "Bank details (sample)", "verified"], ["Certificate", "Degree certificate (sample)", "to_verify"], ["Declaration", "Code of conduct (sample)", "to_sign"]] as const)
  await db.q("insert into paper(key,stage,owner_id,created_by,sample,title,person_id,type,issued_on,checked_by) values($1,$2,$3,$3,true,$4,$5,$6,current_date-90,$7)", [`DC-S${++dc}`, stage, ids.shabana, title, ids[u], type, stage === "verified" ? ids.shabana : null]);
for (const [i, r] of (await db.q("select id from candidate order by key limit 4")).entries()) {
  const v = (await db.one("insert into hire_interview(candidate_id,round,at,mode,place,created_by,sample) values($1,1,date_trunc('day',now()) + ($2::int * interval '1 day') + interval '5 hours 30 minutes',$3,$4,$5,true) returning id", [r.id, 1 + i, ["In person", "Video", "Phone", "In person"][i], i % 3 === 0 ? "Head office" : "", ids.shabana]))!;
  for (const u of ["shabana", "dileep"]) await db.q("insert into hire_interviewer(interview_id,person_id) values($1,$2) on conflict do nothing", [v.id, ids[u]]);
  await db.q("update candidate set interview_on=(current_date + $2::int), interviewer_id=$3 where id=$1", [r.id, 1 + i, ids.shabana]);
}
// Heads as on the real workspace: the CEO also runs Sales and Operations.
await db.q("update department set head_id=$1 where code in ('SALES','OPS')", [ids.dileep]); await db.q("update person set depts=(select array_agg(distinct x) from unnest(depts||'{SALES,OPS}'::text[]) x) where id=$1", [ids.dileep]);
// Nothing leaves by email on its own: no queued mail, no automatic reminders.
await db.q("delete from mail where status='waiting'"); await db.q("insert into setting(key,value) values('auto_reminders','false') on conflict(key) do update set value='false'");
// Only real accounts stay: each invented person's work goes to a real colleague, their personal records go with them.
const HEIR: Record<string, string> = { vignesh: "dileep", designer: "dileep", ops: "dileep", rm1: "dileep", rm2: "dileep", rm3: "dileep", senior1: "arrif", senior2: "fellow1", senior3: "fellow2", senior4: "fellow3", senior5: "fellow4", senior6: "fellow5", store1: "stores", trainer1: "aameah", trainer2: "fatima", hr1: "shabana", accounts1: "shabana" };
const invented = (await db.q("select id, username, name from person where username <> all($1::text[])", [Object.keys(team)])) as { id: string; username: string; name: string }[], heirs: [string, string][] = [];
for (const p of invented) { const to = HEIR[p.username] || "dileep"; heirs.push([p.name, team[to].name]); }
const links = await db.q("select c.conrelid::regclass::text t, a.attname c from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[1] where c.contype='f' and c.confrelid='person'::regclass");
await db.q("set session_replication_role = replica");
await db.q("delete from chat where kind='direct' and id in (select chat_id from chat_member where person_id = any($1::uuid[]))", [invented.map((p) => p.id)]);
await db.q("delete from chat_msg where chat_id not in (select id from chat)"); await db.q("delete from chat_member where chat_id not in (select id from chat)");
for (const p of invented) {
  const to = ids[HEIR[p.username] || "dileep"];
  for (const l of links) {
    if (l.t === "person") continue;
    if (l.c === "person_id" && !["onboarding", "onboard_item", "onboard_task", "onboard_followup", "growth_proposal", "plan_kpi_proposal"].includes(l.t)) { await db.q(l.t === "candidate" ? `update ${l.t} set person_id=null where person_id=$1` : `delete from ${l.t} where person_id=$1`, [p.id]); continue; }
    try { await db.q(`update ${l.t} set "${l.c}"=$2 where "${l.c}"=$1`, [p.id, to]); }
    catch { for (const r of await db.q(`select ctid::text at from ${l.t} where "${l.c}"=$1`, [p.id])) await db.q(`update ${l.t} set "${l.c}"=$2 where ctid=$1::tid`, [r.at, to]).catch(() => db.q(`delete from ${l.t} where ctid=$1::tid`, [r.at])); }
  }
  await db.q("update plan_entry set owners=(select coalesce(array_agg(distinct x),'{}') from unnest(array_replace(owners,$1::uuid,$2::uuid)) x) where $1::uuid = any(owners)", [p.id, to]);
  for (const [t, c] of [["announcement", "people"], ["audit", "detail"], ["candidate", "profile"], ["letter", "fields"], ["setting", "value"]]) await db.q(`update ${t} set "${c}"=replace("${c}"::text,$1,$2)::jsonb where "${c}"::text like '%'||$1||'%'`, [p.id, to]).catch(() => {});
  await db.q("delete from person where id=$1", [p.id]);
}
await db.q("update person set manager_id=$1 where id<>$1", [ids.dileep]); await db.q("update department set head_id=null where code='MKT'");
await db.q("set session_replication_role = origin");
// Names written inside sentences (notifications, chat, promises) follow the person.
const before: [string, string][] = [...heirs];
for (const r of await db.q("select username, name from person")) { const to = team[r.username]; if (to) before.push([r.name, to.name]); else if (!/sample|^Senior Sales|Lead$|Associate|Trainer|Manager/i.test(r.name)) before.push([r.name, `${r.name} (sample)`]); }
for (const [u, p] of Object.entries(team)) if (!(await db.one("update person set name=$2, title=$3, email=$4, super_admin=super_admin or $5 where username=$1 returning 1 x", [u, p.name, p.title, p.email.toLowerCase(), !!p.super_admin]))) throw new Error(`No sample person ${u}`);
await db.q("update person set email=null where username <> all($1::text[])", [Object.keys(team)]);   // nobody invented can ask for a code
// The small details on each profile, where the story above left them blank.
const people = await db.q("select id from person order by username");
for (const [i, p] of people.entries()) {
  await db.q("update person set joined_on=coalesce(joined_on, current_date - ($2::int * 11 + 200)), employee_code=coalesce(employee_code,$3) where id=$1", [p.id, i, `EMP-${String(i + 1).padStart(3, "0")}`]);
  await db.q(`insert into person_private(person_id,phone,address,emergency,born_on,bank_name,pan_last4,bank_last4) values($1,$2,$3,$4,$5,'Sample Bank',$6,$7)
    on conflict(person_id) do update set phone=coalesce(person_private.phone,excluded.phone), address=coalesce(person_private.address,excluded.address), emergency=coalesce(person_private.emergency,excluded.emergency), born_on=coalesce(person_private.born_on,excluded.born_on), bank_name=coalesce(person_private.bank_name,excluded.bank_name), pan_last4=coalesce(person_private.pan_last4,excluded.pan_last4), bank_last4=coalesce(person_private.bank_last4,excluded.bank_last4)`,
    [p.id, `90000 ${String(10000 + i)}`, `Sample address ${i + 1}, Tirupati`, `Sample contact, 90000 ${String(30000 + i)}`, `19${85 + (i % 14)}-${String(1 + (i % 12)).padStart(2, "0")}-${String(3 + (i % 25)).padStart(2, "0")}`, `T${String(100 + i)}`, String(4100 + i)]);
}
await db.q("update setting set value = value || $1::jsonb where key='company'", [JSON.stringify({ address: "6-144, 1st Floor, SD Plaza, Avilala, Vaikuntapuram Arch Road, near MR Palli Road, Dhanalakshmi Nagar, Tirupati, Andhra Pradesh 517502", state: "Andhra Pradesh" })]);
before.sort((a, b) => b[0].length - a[0].length);
const cast = (s: string) => before.reduce((t, [a, b]) => (a === b || b.includes(a) && !b.endsWith("(sample)") ? t : t.replace(new RegExp(`(?<![A-Za-z])${a}(?![A-Za-z]| \\(sample\\))`, "g"), b)), s);
const dir = path.join(import.meta.dirname, "../db"), head = "set local search_path = hq_trial, extensions;\n", tables = (await db.q("select tablename t from pg_tables where schemaname='public' order by 1")).map((r) => r.t as string);
writeFileSync(path.join(out, "1-tables.sql"), `begin;\ncreate schema hq_trial;\nrevoke all on schema hq_trial from public;\n${head}create table migration(name text primary key, at timestamptz not null default now());\n${readdirSync(dir).filter((f) => f.endsWith(".sql")).sort().map((f) => readFileSync(path.join(dir, f), "utf8")).join("\n")}\ndo $$ declare t record; begin for t in select tablename from pg_tables where schemaname = 'hq_trial' loop execute format('alter table hq_trial.%I enable row level security', t.tablename); end loop; end $$;\ncommit;\n`);
const rows: string[] = [], count: Record<string, number> = {};
for (const t of tables) {
  const cols = await db.q("select column_name c, data_type d, is_nullable n from information_schema.columns where table_schema='public' and table_name=$1 and is_generated='NEVER' order by ordinal_position", [t]), names = cols.map((x) => `"${x.c}"`).join(", "), take = cols.map((x) => (x.d === "jsonb" && x.n === "NO" ? `coalesce("${x.c}", 'null'::jsonb)` : `"${x.c}"`)).join(", ");
  count[t] = 0;
  for (let at = 0; ; at += 400) { const r = await db.q(`select to_jsonb(x) j from "${t}" x order by ctid offset ${at} limit 400`); if (!r.length) break; count[t] += r.length; rows.push(`insert into hq_trial."${t}" (${names}) overriding system value select ${take} from jsonb_populate_recordset(null::hq_trial."${t}", $hqrows$${cast(JSON.stringify(r.map((x) => x.j)))}$hqrows$::jsonb) ${t === "setting" ? "on conflict (key) do update set value = excluded.value" : "on conflict do nothing"};`); }
}
const seqs = await db.q("select s.relname s, t.relname t, a.attname c from pg_class s join pg_depend d on d.objid=s.oid and d.deptype in ('a','i') join pg_class t on t.oid=d.refobjid join pg_attribute a on a.attrelid=t.oid and a.attnum=d.refobjsubid where s.relkind='S'");
const check = `do $$ declare c record; n bigint; begin
  for c in select * from jsonb_each_text('${JSON.stringify(count)}'::jsonb) loop execute format('select count(*) from hq_trial.%I', c.key) into n; if n < c.value::bigint then raise exception 'Short count in %: % of %', c.key, n, c.value; end if; end loop;
  if (select coalesce(sum(debit-credit),0) from hq_trial.journal_line) <> 0 then raise exception 'The books do not balance'; end if; end $$;`;
writeFileSync(path.join(out, "2-rows.sql"), `begin;\nset local session_replication_role = replica;\n${head}${rows.join("\n")}\n${seqs.map((s) => `select setval('hq_trial.${s.s}', greatest((select coalesce(max("${s.c}"),0) from hq_trial."${s.t}"),1));`).join("\n")}\nset local session_replication_role = origin;\n${check}\ncommit;\n`);
writeFileSync(path.join(out, "swap-in.sql"), "begin;\nalter schema hq rename to hq_real;\nalter schema hq_trial rename to hq;\ncommit;\n");
writeFileSync(path.join(out, "swap-out.sql"), "begin;\nalter schema hq rename to hq_demo_done;\nalter schema hq_real rename to hq;\ncommit;\n");
const empty = tables.filter((t) => !count[t]);
console.log(tables.length, "tables,", Object.values(count).reduce((a, b) => a + b, 0), "rows. Empty:", empty.join(", ") || "none"); await db.close();
