// Email goes out through Brevo when BREVO_API_KEY and MAIL_FROM are set. Until then messages wait, and the screen offers the PDF and the text to send by hand.
import type { Db, Row } from "./db.ts"; import { setting } from "./ctx.ts"; import { mailFailed } from "./mailfail.ts";
export const mailReady = () => !!(process.env.BREVO_API_KEY && process.env.MAIL_FROM);
export async function sendMail(db: Db, m: Row, file?: Buffer, name = "invoice.pdf") {
  if (!mailReady()) return { status: "waiting", note: "Email isn't connected yet, so this wasn't sent." }; const co = await setting(db, "company");
  try { const r = await fetch("https://api.brevo.com/v3/smtp/email", { method: "POST", headers: { "api-key": process.env.BREVO_API_KEY!, "content-type": "application/json" }, body: JSON.stringify({ sender: { email: process.env.MAIL_FROM, name: co.name }, to: [{ email: m.to_addr }], subject: m.subject, textContent: m.body, htmlContent: mailShell(m.subject, bodyHtml(m.body)), ...(m.reply_to ? { replyTo: { email: m.reply_to } } : {}), ...(file ? { attachment: [{ name, content: file.toString("base64") }] } : {}) }), signal: AbortSignal.timeout(15_000) }); const said: any = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`Brevo answered ${r.status}${said?.message ? `: ${said.message}` : ""}`); await db.q("update mail set status='sent', error=null, sent_at=hq_now(), message_id=$2, attachment_name=$3 where id=$1", [m.id, said?.messageId || null, file ? name : null]); if (m.invoice_id) await db.q("update invoice set stage='sent', rev=rev+1 where id=$1 and stage='approved'", [m.invoice_id]); return { status: "sent" }; }
  catch (e: any) { const why = String(e.message).slice(0, 200); await db.q("update mail set status='failed', error=$2, attachment_name=$3 where id=$1", [m.id, why, file ? name : null]); await mailFailed(db, m.id, "failed", why).catch((x) => console.error("Telling about a failed email:", x.message)); if (m.invoice_id) await db.q("update invoice set stage='approved', rev=rev+1 where id=$1 and stage='sent' and not exists(select 1 from mail where invoice_id=$1 and status='sent')", [m.invoice_id]);   /* an email that didn't go out leaves the invoice still to be sent */ return { status: "failed", note: "The email didn't go out. You can try again." }; }
}

const esc = (s: any) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
/** The official logo, served by HQ itself. Its letters are white, so it only ever sits on the dark head of the email. */
export const MAIL_LOGO = "https://hq.skilido.com/skilido-email.png";
const P = (inner: string, style = "") => `<p style="margin:0 0 16px;font-size:15px;line-height:23px;color:#3f4763;overflow-wrap:anywhere;${style}">${inner}</p>`;
/** A plain-text message as HTML: every value escaped, blank lines as paragraphs. Only https addresses become links. */
export const bodyHtml = (text: string) => String(text ?? "").replace(/\r\n?/g, "\n").split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).map((p) => P(esc(p).replace(/https:\/\/[^\s<]+?(?=[.,)]?(\s|$))/g, (u) => `<a href="${u}" style="color:#1f55c4">${u}</a>`).replace(/\n/g, "<br>"))).join("");
/** The frame of every HQ email: the logo on a dark head, then the message. `bodyHtml` is already safe HTML; the title is escaped here. With pictures off, the logo's name stands in its place. */
export function mailShell(title: string, body: string, o: { preheader?: string; foot?: string } = {}) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head><body style="margin:0;padding:0;background:#f1f2f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif">
${o.preheader ? `<div style="display:none;max-height:0;overflow:hidden">${esc(o.preheader)}</div>\n` : ""}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f2f7"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;overflow:hidden;text-align:left">
<tr><td bgcolor="#16235a" style="background:#16235a;padding:20px 24px"><img src="${MAIL_LOGO}" width="118" alt="Skilido" style="display:block;border:0;width:118px;max-width:100%;height:auto;color:#ffffff;font-size:22px;font-weight:700"></td></tr>
<tr><td style="padding:24px 24px 8px">${body}</td></tr>
</table>
${o.foot ? `<p style="max-width:520px;margin:14px auto 0;font-size:12px;line-height:18px;color:#6b7391">${o.foot}</p>\n` : ""}</td></tr></table></body></html>`;
}
/** The sign-in code email. No links or tracking of ours, and no picture but the logo: the things that get a message marked as spam or copied by a fake. */
export function codeMail(name: string, code: string, address: string) {
  const subject = `${code} is your Skilido HQ sign-in code`, spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
  const lines = [`Hello ${name},`, "Enter this code in Skilido HQ to sign in:", "It works once, for 10 minutes. Skilido staff will never ask you for it.", "If you didn't try to sign in, you can ignore this email. Nobody gets in without the code."];
  const text = [lines[0], lines[1], code, lines[2], lines[3], `Skilido HQ${address ? `\n${address}` : ""}`].join("\n\n");
  const body = `${P(esc(lines[0]))}${P(esc(lines[1]))}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px"><tr><td align="center" style="background:#eef0fd;border-radius:12px;padding:18px 8px;font-size:34px;line-height:40px;font-weight:700;letter-spacing:6px;color:#14215c;font-variant-numeric:tabular-nums">${esc(spaced)}</td></tr></table>${P(esc(lines[2]))}${P(esc(lines[3]), "font-size:13px;line-height:20px;color:#6b7391;")}`;
  return { subject, text, html: mailShell(subject, body, { preheader: "Your code works for 10 minutes.", foot: `Skilido HQ${address ? `<br>${esc(address)}` : ""}` }) };
}
/** Sent straight away and never kept: the code must not sit in the database. */
export async function sendCode(to: string, m: ReturnType<typeof codeMail>) {
  try { const r = await fetch("https://api.brevo.com/v3/smtp/email", { method: "POST", headers: { "api-key": process.env.BREVO_API_KEY!, "content-type": "application/json" }, body: JSON.stringify({ sender: { email: process.env.HQ_MAIL_FROM || process.env.MAIL_FROM, name: "Skilido HQ" }, to: [{ email: to }], subject: m.subject, textContent: m.text, htmlContent: m.html, tags: ["sign-in"] }), signal: AbortSignal.timeout(15_000) }); if (!r.ok) console.error("Sign-in email: Brevo answered", r.status); return r.ok; }
  catch (e: any) { console.error("Sign-in email:", e.message); return false; }
}
