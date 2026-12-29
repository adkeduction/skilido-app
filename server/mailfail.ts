// An email that did not reach its person: the sender is told once, and it is written to the audit log.
import { act, audit, ceoId, headOf, loadMe, notify } from "./ctx.ts"; import type { Db } from "./db.ts";

export const BAD = ["hard_bounce", "soft_bounce", "blocked", "invalid", "spam", "error"];
export const WHY: Record<string, string> = { failed: "didn't go out", hard_bounce: "bounced", soft_bounce: "is delayed: their mailbox refused it for now", blocked: "was blocked", invalid: "has an address that doesn't work", spam: "was marked as spam", error: "could not be delivered" };
export async function mailFailed(db: Db, id: string, what: string, reason = "") {
  const m = await db.one("select * from mail where id=$1", [id]); if (!m) return;
  const me = (await loadMe(db, await ceoId(db)))!;
  await act(db, me, async (c) => {
    const money = !!m.invoice_id, to = m.by_id || (await headOf(c, money ? "FIN" : "HR"));
    await notify(c, to, `Email to ${m.to_addr} ${WHY[what] || "did not arrive"}`, { detail: m.subject, href: money ? "/w/FIN/mail" : "/w/HR/mail", level: "warn", key: `mailbad:${m.id}`, self: true });
    await audit(c, what === "failed" ? "email failed" : "email bounced", money ? "invoice" : m.candidate_id ? "candidate" : "letter", m.invoice_id || m.candidate_id || m.letter_id, m.subject, { to: m.to_addr, what, reason: reason.slice(0, 200) });
    c.touched.add(money ? "invoice" : "candidate");
  }, { sys: true });
}
