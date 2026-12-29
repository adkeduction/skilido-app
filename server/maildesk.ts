// The email history: what went to a school or a candidate, what didn't arrive, and sending it again.
// Finance sees invoice email, HR sees hiring and letter email, the CEO sees both. Sign-in codes are never kept, so none are here.
import { act, audit, setting, type Me } from "./ctx.ts"; import type { Db, Q, Row } from "./db.ts"; import type { Get, Post } from "./mod.ts";
import { sendMail, mailReady } from "./mail.ts"; import { BAD } from "./mailfail.ts"; import { seesHr, seesMoney } from "./scope.ts";
import { goodMail, invoiceMail } from "./finance.ts"; import { invoicePdf } from "./pdf.ts"; import { fileToSend } from "./files.ts"; import { reachable } from "./hiremail.ts";
import { bad, denied, isId, missing } from "./util.ts";

const PROBLEM = `m.retried_at is null and (m.status='failed' or m.delivery in (${BAD.map((x) => `'${x}'`).join(",")}))`;
const mayDesk = (me: Me) => { if (!seesMoney(me) && !seesHr(me)) throw denied("Email history is with Finance, HR and the CEO."); };
export async function mails(q: Q, me: Me, f: Record<string, string>) {
  mayDesk(me); const p: any[] = [seesMoney(me), seesHr(me)], w = ["(($1 and m.invoice_id is not null) or ($2 and m.invoice_id is null))"];
  if (f.area === "fin") w.push("m.invoice_id is not null"); if (f.area === "hr") w.push("m.invoice_id is null"); if (f.problems) w.push(PROBLEM);
  for (const [k, sql] of [["invoice", "m.invoice_id=$n"], ["candidate", "m.candidate_id=$n"], ["school", "(m.school_id=$n or i.school_id=$n)"]] as const) if (f[k] !== undefined) { p.push(isId(f[k]) ? f[k] : null); w.push(sql.replaceAll("$n", `$${p.length}::uuid`)); }
  const rows = await q.q(`select m.id, m.to_addr, m.subject, m.status, m.error, m.delivery, m.delivery_at, m.delivery_note, m.at, m.attachment_name, m.retried_at, m.invoice_id, m.candidate_id, coalesce(c.name, i.bill_to, l.to_name) about, p.name by_name, (${PROBLEM}) problem
    from mail m left join invoice i on i.id=m.invoice_id left join candidate c on c.id=m.candidate_id left join letter l on l.id=m.letter_id left join person p on p.id=m.by_id where ${w.join(" and ")} order by m.at desc, m.id limit 200`, p);
  return { rows, ready: mailReady() };
}
async function row(q: Q, me: Me, id: string) {
  mayDesk(me); const m = isId(id) ? await q.one("select * from mail where id=$1", [id]) : null; if (!m || !(m.invoice_id ? seesMoney(me) : seesHr(me))) throw missing("That email doesn't exist."); return m;
}
/** The message as sending it again would have it: an invoice is worked out afresh, so a corrected school address or a part payment shows. */
async function again(q: Q, m: Row) {
  if (m.invoice_id) { const d = await invoiceMail(q, m.invoice_id, m.kind === "reminder" || m.subject.startsWith("Reminder") ? "reminder" : "invoice"); if (d.r.stage === "paid" && d.kind === "reminder") throw bad("This invoice is paid."); return { to: d.to, subject: d.subject, body: d.body, name: d.file as string | null }; }
  let to: string = m.to_addr;
  if (m.candidate_id && !m.letter_id) { const c = await q.one("select * from candidate where id=$1", [m.candidate_id]); if (!c || !reachable(c)) throw bad("There is no real email address on their record. Add it first."); if (["not_selected", "withdrawn"].includes(c.stage) && !["not_selected", "letter"].includes(m.kind)) throw bad("They are no longer in the running, so this isn't sent again."); to = c.email; }
  else if (m.letter_id) to = goodMail((await q.one("select coalesce(nullif(p.email,''), c.email) email from letter l left join person p on p.id=l.person_id left join candidate c on c.id=l.candidate_id where l.id=$1", [m.letter_id]))?.email) || to;
  return { to, subject: m.subject as string, body: m.body as string, name: (m.attachment_name || (m.file_id ? "Attachment.pdf" : m.ics ? "invite.ics" : null)) as string | null };
}
/** The file that goes with it. */
async function attachment(db: Db, m: Row): Promise<{ body: Buffer; name: string } | null> {
  if (m.invoice_id) { const r = await db.one("select * from invoice where id=$1", [m.invoice_id]); if (!r) throw missing(); return { body: await invoicePdf(r, await db.q("select * from invoice_line where invoice_id=$1 order by pos", [r.id]), (await setting(db, "company"))!), name: `Invoice ${String(r.number).replace(/\W+/g, "-")}.pdf` }; }
  if (m.file_id) { const f = await fileToSend(db, m.file_id); if (!f) throw bad("The file that went with this is no longer there."); return { body: f.body, name: m.attachment_name || f.name }; }
  return m.ics ? { body: Buffer.from(m.ics), name: "invite.ics" } : null;
}
export function mailRoutes(db: Db, get: Get, post: Post, app: any, demo: boolean) {
  const id = (c: any) => String(c.req.param("id") || "").toLowerCase();
  get("/mail", (me, c) => mails(db, me, c.req.query()));
  /** What will be sent, shown before the button that sends it. */
  app.get("/fin/invoices/:id/email", async (c: any) => { const d = await invoiceMail(db, id(c), c.req.query("reminder") ? "reminder" : "invoice"); return c.json({ to: d.to, from: d.from, subject: d.subject, body: d.body, attachment: { name: d.file, url: `/api/fin/invoices/${id(c)}/pdf` }, ready: mailReady() && !demo }); });
  get("/mail/:id", async (me, c) => { const m = await row(db, me, id(c)), d = await again(db, m); return { to: d.to, subject: d.subject, body: d.body, attachment: d.name ? { name: d.name, url: `/api/mail/${m.id}/file` } : null, ready: mailReady() && !demo }; });
  app.get("/mail/:id/file", async (c: any) => { const f = await attachment(db, await row(db, c.get("me"), id(c))); if (!f) throw missing("Nothing is attached."); const pdf = f.body.subarray(0, 5).toString("latin1") === "%PDF-"; c.header("Content-Type", pdf ? "application/pdf" : "application/octet-stream"); c.header("Content-Disposition", `${pdf ? "inline" : "attachment"}; filename="${f.name.replace(/[^\w .-]+/g, "-")}"`); return c.body(new Uint8Array(f.body)); });
  app.post("/mail/:id/retry", async (c: any) => {
    const me = c.get("me") as Me, b = await c.req.json().catch(() => ({})), m = await row(db, me, id(c));
    if (demo || !mailReady()) return c.json({ status: "waiting", note: demo ? "Sample workspace: nothing is sent." : "Email isn't connected yet, so this wasn't sent." });
    const file = await attachment(db, m);
    // marked before it is sent, so two presses (or the timed job) can't send it twice
    const next = await act(db, me, async (x) => {
      const d = await again(x, m); if (b.to && b.to !== d.to) throw bad("The email address has changed since you looked. Check it again.", "to");
      if (!(await x.one(`update mail m set retried_at=hq_now() where m.id=$1 and ${PROBLEM} returning 1 x`, [m.id]))) throw bad("This was already sent again, or it arrived.");
      const n = (await x.one("insert into mail(to_addr,subject,body,invoice_id,candidate_id,letter_id,school_id,reply_to,ics,file_id,by_id,kind,attachment_name,retry_of,status,error) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'failed','Sending was interrupted.') returning *", [d.to, d.subject, d.body, m.invoice_id, m.candidate_id, m.letter_id, m.school_id, m.reply_to, m.ics, m.file_id, me.id, m.kind, d.name, m.id]))!;
      await audit(x, "sent an email again", m.invoice_id ? "invoice" : m.candidate_id ? "candidate" : "letter", m.invoice_id || m.candidate_id || m.letter_id, d.subject, { to: d.to }); x.touched.add(m.invoice_id ? "invoice" : "candidate"); return n;
    });
    return c.json(await sendMail(db, next, file?.body, file?.name));
  });
}
