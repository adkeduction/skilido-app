// New people on the live HQ appear on the test HQ. One way only: the live server sends their names, titles and departments to the
// test server and never opens the test records itself, so nothing on the test side can stall or reach it. The test server writes
// its own rows. No email address, pay, PIN or private detail is sent.
import type { Db, Q } from "./db.ts"; import { setting } from "./ctx.ts"; import { syncChats } from "./chat.ts";
export type Person = { id: string; name: string; username: string; title: string; depts: string[]; status: string; team?: string; joined_on?: string | null };
export const peopleToCopy = (live: Q) => live.q("select id, name, username, title, depts, status, team, to_char(joined_on,'YYYY-MM-DD') joined_on from person order by created_at") as Promise<Person[]>;
/** Live, every ten minutes. It doesn't wait for an answer longer than ten seconds, and ignores what comes back. */
export const sendPeople = async (live: Q, url: string, key: string) => void (await (await fetch(url, { method: "POST", headers: { "content-type": "application/json", "x-hq": "1", "x-hq-key": key }, body: JSON.stringify(await peopleToCopy(live)), signal: AbortSignal.timeout(10_000) })).body?.cancel());
/** Test. `mirrored` remembers which test person stands for each live one, so a rename or a shared name never copies anyone twice. */
export async function mirrorPeople(people: Person[], test: Db) {
  const map = ((await setting<Record<string, string>>(test, "mirrored")) || {}) as Record<string, string>, first = !Object.keys(map).length, boss = (await test.one("select head_id from department where code='LEAD'"))?.head_id || null; let added = 0, left = 0;
  for (const p of people) {
    if (map[p.id]) { if (p.status === "left" && (await test.one("update person set status='left' where id=$1 and status='active' returning id", [map[p.id]]))) left++; continue; }
    if (p.status !== "active") continue;
    try {   // one person who can't be added never holds up the rest
      const same = first ? await test.one("select id from person where lower(name)=lower($1)", [p.name]) : null;
      if (same) { map[p.id] = same.id as string; continue; }
      const user = (await test.one("select 1 from person where username=$1", [p.username])) ? `${p.username}-${p.id.slice(0, 4)}` : p.username;
      await test.q("insert into person(id,name,username,email,title,depts,manager_id,team,joined_on) values($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict(id) do nothing", [p.id, p.name, user, `${p.id}@example.com`, p.title, p.depts, boss, p.team || "", p.joined_on || null]); map[p.id] = p.id; added++;
    } catch (e: any) { console.error("A new person couldn't be copied:", e.code || e.message); }
  }
  await test.q("insert into setting(key,value) values('mirrored',$1) on conflict(key) do update set value=excluded.value", [JSON.stringify(map)]);
  if (added || left) await test.tx((t) => syncChats(t));
  return added;
}
