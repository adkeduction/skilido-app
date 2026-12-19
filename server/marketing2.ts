// Marketing, part two: what a campaign has cost from bills and the cash book, and whether posts went out on the day planned.
// Kept free of records.ts and desk.ts so both can use it without a loop between modules.
import type { Q, Row } from "./db.ts"; import { audit, headOf, notify, type Ctx, type Me } from "./ctx.ts"; import { KINDS } from "./kinds.ts"; import { inDept, scopeSql } from "./scope.ts";
import { addDays, bad, denied, isId, missing, monthStart, nice, today } from "./util.ts";

/** What Finance has booked against one campaign, before GST: approved bills, and cash book money out that names it, less the GST we claim back.
 *  A bill and a cash book entry are different payments, so adding them counts nothing twice. */
export const BOOKED = (id: string) => `(coalesce((select sum(b.amount) from bill b where b.campaign_id=${id} and b.stage in ('approved','part_paid','paid')),0)+coalesce((select sum(e.amount-e.gst) from entry e where e.campaign_id=${id} and e.way='out' and e.voided_at is null),0))`;
/** Every campaign's cost is the larger of what the platform reported and what Finance booked, since both describe the same spend. This is the one total that Marketing, Command and Ask use. */
export async function spendTotal(q: Q): Promise<number> {
  return Number((await q.one(`select coalesce(sum(greatest(coalesce(a.spend,0), ${BOOKED("c.id")})),0)::bigint v from campaign c left join (select campaign_id, sum(spend) spend from adstat group by 1) a on a.campaign_id=c.id`))!.v);
}
/** Money out in the cash book can name a campaign. Money in can't. */
export async function checkCampaign(q: Q, way: string, id: any): Promise<string | null> {
  if (id == null || id === "") return null; if (way !== "out") throw bad("Only money out can name a campaign.", "campaign_id");
  if (!isId(id) || !(await q.one("select 1 from campaign where id=$1", [id]))) throw bad("Choose a campaign from the list.", "campaign_id"); return String(id).toLowerCase();
}

/* ───────── posts */
/** on_time, late, missed or upcoming, worked out from the planned date and the day it was published. `r` is the post. */
export const POST_STATUS = (d: string) => `(case when r.stage='dropped' then 'dropped' when r.stage='published' then (case when r.on_date is null or coalesce((r.closed_at at time zone 'Asia/Kolkata')::date, r.on_date)<=r.on_date then 'on_time' else 'late' end) when r.on_date<'${d}'::date then 'missed' else 'upcoming' end)`;
/** Called by records.ts before a post's date is changed. A date that has passed or is within two days needs a reason, and every move is kept. */
export async function postDateChange(c: Ctx, was: Row, to: string | null, reason: any) {
  if (!was.on_date || was.on_date === to) return; if (was.stage === "published") throw bad("This post is published, so its date stays as it went out.", "on_date");
  const d = today(), why = String(reason ?? "").trim().slice(0, 300), soon = was.on_date <= addDays(d, 2);
  if (soon && !c.sys && why.length < 3) throw bad(was.on_date < d ? `This post was due on ${nice(was.on_date)}. Say why it is moving.` : `This post is due within 2 days. Say why it is moving.`, "reason");
  await c.q("insert into post_move(post_id,from_date,to_date,by_id,reason,sample) values($1,$2,$3,$4,$5,$6)", [was.id, was.on_date, to, c.sys ? null : c.me.id, why, c.sample]);
  await audit(c, "rescheduled", "post", was.id, was.title, { from: was.on_date, to, ...(why ? { reason: why } : {}) }); c.touched.add("post");
}
/** Each time this post's date moved, newest first. Anyone who can open the post can read it. */
export async function postMoves(q: Q, me: Me, id: string) {
  if (!isId(id) || !(await q.one(`select 1 from post r where r.id=$1 and ${scopeSql(me, KINDS.post)}`, [id]))) throw missing();
  return q.q("select m.id, m.from_date, m.to_date, m.reason, m.at, p.name by_name from post_move m left join person p on p.id=m.by_id where m.post_id=$1 order by m.at desc, m.id desc", [id]);
}
/** This month's posts that were due by today: how many went out on the day. Staff who see only their own posts get their own figure. */
export async function onTime(q: Q, me: Me) {
  if (!inDept(me, "MKT")) throw denied(); const d = today(), m = monthStart();
  const r = (await q.one(`select count(*) filter (where s='on_time')::int on_time, count(*) filter (where s='late')::int late, count(*) filter (where s='missed')::int missed, count(*) filter (where s='upcoming')::int upcoming from (select ${POST_STATUS(d)} s from post r where r.on_date>=$1 and r.on_date<($1::date + interval '1 month')::date and ${scopeSql(me, KINDS.post)}) x`, [m]))!;
  const due = r.on_time + r.late + r.missed; return { month: m, ...r, due, rate: due ? Math.round((100 * r.on_time) / due) : null };
}
/** The daily job: the owner and the Marketing head hear once about each post that was due yesterday and did not go out. */
export async function missedPosts(c: Ctx) {
  const y = addDays(today(), -1), head = await headOf(c, "MKT");
  for (const p of await c.q("select id, title, owner_id, on_date from post where on_date=$1 and stage not in ('published','dropped')", [y])) {
    if (!(await c.one("insert into job_run(name,key) values('missed-post',$1) on conflict do nothing returning 1", [`${p.id}:${p.on_date}`]))) continue;
    const o = { detail: `It was due on ${nice(p.on_date)} and wasn't published.`, href: `?r=post:${p.id}`, level: "warn" as const, key: `missed:${p.id}:${p.on_date}` };
    for (const who of new Set([p.owner_id, head].filter(Boolean))) await notify(c, who, `Missed post: ${p.title}`, o);
    await audit(c, "missed", "post", p.id, p.title, { on: p.on_date });
  }
}
