// Loads the demo SQL into a local database beside a stand-in "hq" area, then proves the demo login can't reach it.
//   HQ_FILE_KEY=<64 hex> node hosting/test-rehearse.mts <folder with 1-tables.sql and 2-rows.sql>
import { readFileSync, readdirSync } from "node:fs"; import path from "node:path"; import { openDb } from "../server/db.ts"; import { hosted } from "../server/hosted.ts";
const dir = process.argv[2], db = await openDb(), ok = (n: string, x: any) => { console.log(x ? "ok  " : "FAIL", n); if (!x) process.exitCode = 1; }; delete process.env.BREVO_API_KEY;
await db.exec("create schema extensions; create schema hq; create table hq.person(name text); insert into hq.person values('a real person'); create role hq_demo_app login; create schema hq_demo authorization hq_demo_app; grant usage on schema extensions to hq_demo_app");
const parts = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort(); for (const f of parts) await db.exec(readFileSync(path.join(dir, f), "utf8"));
await db.exec("set role hq_demo_app; set search_path = hq_demo, extensions");
for (const [what, sql] of [["read", "select * from hq.person"], ["write", "insert into hq.person values('x')"], ["change", "drop table hq.person"]]) ok(`the demo login can't ${what} the real area`, await db.q(sql).then(() => false, () => true));
const h = await hosted({ db, area: "hq_demo", login: "hq_demo_app", later: () => {} }), call = async (p: string, init: any = {}) => h(new Request("https://test.skilido.com" + p, init));
const start = (await (await call("/api/start")).json()) as any; ok("the demo sign-in shows invented people", start.demo === true && start.people.length > 5);
const as = await call("/api/as", { method: "POST", headers: { "content-type": "application/json", "x-hq": "1" }, body: JSON.stringify({ id: start.people[0].id }) }), cookie = (as.headers.get("set-cookie") || "").split(";")[0];
let bad = 0; for (const p of ["/api/boot", "/api/chat", "/api/today"]) if ((await call(p, { headers: { cookie } })).status !== 200) bad++; ok("pages open as that person", !bad);
const me = ((await (await call("/api/boot", { headers: { cookie } })).json()) as any).me; ok("the first person on the list has every access", me.superAdmin && me.ceo);
ok("timed jobs run under the demo login", (await call("/api/tick", { method: "POST", headers: { "x-hq": "1" } })).status === 200);
const { peopleToCopy } = await import("../server/mirror.ts"), live = await openDb(); await live.exec("create table person(id uuid primary key default gen_random_uuid(), name text, username text, title text default '', depts text[] default '{}', team text default '', joined_on date, status text default 'active', created_at timestamptz default now())");
const have = (await db.q("select name from person order by name limit 2")).map((r) => r.name), add = async (n: string) => live.q("insert into person(name,username) values($1,$2)", [n, "u" + Math.random().toString(36).slice(2, 8)]); for (const n of [...have, "Brand Newperson"]) await add(n);
const send = async () => ((await (await call("/api/mirror", { method: "POST", headers: { "content-type": "application/json", "x-hq": "1" }, body: JSON.stringify(await peopleToCopy(live)) })).json()) as any).added;
ok("a new live person is copied, those already there are not", (await send()) === 1); ok("copying again adds nobody", (await send()) === 0);
await add(have[0] as string); ok("a new person sharing a name is still copied", (await send()) === 1);
await live.q("update person set status='left' where name=$1", [have[1]]); await send(); ok("someone who leaves live is marked left on test", (await db.one("select status from person where name=$1", [have[1]]))!.status === "left");
ok("no address but example ones", Number((await db.one("select count(*)::int n from person where email is not null and email !~* '@(example\\.(com|org|net)|[^@]*\\.invalid)$'"))!.n) === 0);
ok("every demo table belongs to the demo login", Number((await db.one("select count(*)::int n from pg_tables where schemaname='hq_demo' and tableowner<>'hq_demo_app'"))!.n) === 0);
await db.close();
