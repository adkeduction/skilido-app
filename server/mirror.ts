// New people on the live HQ appear on the test HQ. One way only: it reads the live records and writes the test ones, and it
// writes through the test login, so nothing on the test side can ever reach back. Names, titles and departments only:
// no email address, pay, PIN or private detail is copied.
import type { Db } from "./db.ts"; import { setting } from "./ctx.ts"; import { syncChats } from "./chat.ts";
export async function mirrorPeople(live: Db, test: Db) {
  const done = new Set(((await setting<string[]>(test, "mirrored")) || []) as string[]), people = await live.q("select id, name, username, title, depts, status from person order by created_at");
  const names = new Set((await test.q("select lower(name) n from person")).map((r) => r.n as string)), boss = (await test.one("select head_id from department where code='LEAD'"))?.head_id || null; let added = 0;
  for (const p of people) {
    if (done.has(p.id)) { if (p.status === "left") await test.q("update person set status='left' where id=$1 and status='active'", [p.id]); continue; }
    if (p.status !== "active") continue;
    if (!names.has(String(p.name).toLowerCase())) {
      const user = (await test.one("select 1 from person where username=$1", [p.username])) ? `${p.username}-${String(p.id).slice(0, 4)}` : p.username;
      await test.q("insert into person(id,name,username,email,title,depts,manager_id) values($1,$2,$3,$4,$5,$6,$7) on conflict(id) do nothing", [p.id, p.name, user, `${user}@example.com`, p.title, p.depts, boss]); added++;
    }
    done.add(p.id);
  }
  await test.q("insert into setting(key,value) values('mirrored',$1) on conflict(key) do update set value=excluded.value", [JSON.stringify([...done])]);
  if (added) await test.tx((t) => syncChats(t));
  return added;
}
