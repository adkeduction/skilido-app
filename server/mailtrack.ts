// What Brevo says happened to what HQ sent. HQ asks from its own timed job; nothing has to be set up in Brevo.
import type { Db } from "./db.ts"; import { mailReady } from "./mail.ts"; import { BAD, mailFailed } from "./mailfail.ts";

const RANK: Record<string, number> = { deferred: 1, soft_bounce: 2, delivered: 3, opened: 4, clicked: 5, error: 6, invalid: 6, blocked: 6, hard_bounce: 6, spam: 7 };
/** Brevo's event names, whichever way they are spelt. "requests" and "unsubscribed" say nothing about delivery. */
export function deliveryOf(event: string) {
  const e = String(event || "").toLowerCase().replace(/[^a-z]/g, "");
  if (/^delivered$/.test(e)) return "delivered"; if (/open|proxy/.test(e)) return "opened"; if (/^clicks?$|^clicked$/.test(e)) return "clicked";
  if (/^hardbounce/.test(e)) return "hard_bounce"; if (/^softbounce/.test(e)) return "soft_bounce"; if (/^deferred$/.test(e)) return "deferred";
  if (/^blocked$/.test(e)) return "blocked"; if (/^invalid/.test(e)) return "invalid"; if (/spam|complaint/.test(e)) return "spam"; if (/^error$/.test(e)) return "error";
  return null;
}
const PAGE = 2500, PAGES = 4;
export async function trackMail(db: Db) {
  if (!mailReady()) return 0;
  const open = await db.q("select id, message_id, delivery from mail where message_id is not null and status='sent' and sent_at>hq_now()-interval '7 days' and coalesce(delivery,'') not in ('hard_bounce','blocked','invalid','spam','error')"); if (!open.length) return 0;
  const mine = new Map(open.map((m) => [m.message_id as string, m])), got = new Map<string, { delivery: string; at: string | null; reason: string }>();
  for (let page = 0; page < PAGES; page++) {
    const r = await fetch(`https://api.brevo.com/v3/smtp/statistics/events?days=7&sort=desc&limit=${PAGE}&offset=${page * PAGE}`, { headers: { "api-key": process.env.BREVO_API_KEY!, accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`Brevo answered ${r.status}`); const list: any[] = ((await r.json()) as any)?.events || [];
    for (const e of list) { const d = deliveryOf(e?.event); if (!d || !mine.has(e.messageId)) continue; const was = got.get(e.messageId); if (!was || RANK[d] > RANK[was.delivery]) got.set(e.messageId, { delivery: d, at: Number.isFinite(Date.parse(e.date)) ? new Date(e.date).toISOString() : null, reason: String(e.reason || "").slice(0, 200) }); }
    if (list.length < PAGE) break;
  }
  let changed = 0;
  for (const [mid, x] of got) {
    const m = mine.get(mid)!; if (RANK[x.delivery] <= (RANK[m.delivery] || 0)) continue;
    await db.q("update mail set delivery=$2, delivery_at=coalesce($3::timestamptz,hq_now()), delivery_note=$4 where id=$1", [m.id, x.delivery, x.at, x.reason || null]); changed++;
    if (BAD.includes(x.delivery)) await mailFailed(db, m.id, x.delivery, x.reason);
  }
  return changed;
}
