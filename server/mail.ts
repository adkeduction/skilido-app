// Email goes out through Brevo when BREVO_API_KEY and MAIL_FROM are set. Until then messages wait, and the screen offers the PDF and the text to send by hand.
import type { Db, Row } from "./db.ts"; import { setting } from "./ctx.ts";
export const mailReady = () => !!(process.env.BREVO_API_KEY && process.env.MAIL_FROM);
export async function sendMail(db: Db, m: Row, file?: Buffer, name = "invoice.pdf") {
  if (!mailReady()) return { status: "waiting", note: "Email isn't connected yet, so this wasn't sent." }; const co = await setting(db, "company");
  try { const r = await fetch("https://api.brevo.com/v3/smtp/email", { method: "POST", headers: { "api-key": process.env.BREVO_API_KEY!, "content-type": "application/json" }, body: JSON.stringify({ sender: { email: process.env.MAIL_FROM, name: co.name }, to: [{ email: m.to_addr }], subject: m.subject, textContent: m.body, ...(m.reply_to ? { replyTo: { email: m.reply_to } } : {}), ...(file ? { attachment: [{ name, content: file.toString("base64") }] } : {}) }), signal: AbortSignal.timeout(15_000) }); if (!r.ok) throw new Error(`Brevo answered ${r.status}`); await db.q("update mail set status='sent', error=null where id=$1", [m.id]); return { status: "sent" }; }
  catch (e: any) { await db.q("update mail set status='failed', error=$2 where id=$1", [m.id, String(e.message).slice(0, 200)]); return { status: "failed", note: "The email didn't go out. You can try again." }; }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
/** The sign-in code email. No links, pictures or tracking of ours: the things that get a message marked as spam or copied by a fake. */
export function codeMail(name: string, code: string, address: string) {
  const subject = `${code} is your Skilido HQ sign-in code`, spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
  const lines = [`Hello ${name},`, "Enter this code in Skilido HQ to sign in:", "It works once, for 10 minutes. Skilido staff will never ask you for it.", "If you didn't try to sign in, you can ignore this email. Nobody gets in without the code."];
  const text = [lines[0], lines[1], code, lines[2], lines[3], `Skilido HQ${address ? `\n${address}` : ""}`].join("\n\n");
  const p = (t: string, s = "") => `<p style="margin:0 0 16px;font-size:15px;line-height:23px;color:#3f4763;${s}">${esc(t)}</p>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(subject)}</title></head><body style="margin:0;padding:0;background:#f1f2f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif">
<div style="display:none;max-height:0;overflow:hidden">Your code works for 10 minutes.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f2f7"><tr><td align="center" style="padding:28px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:440px;background:#ffffff;border-radius:16px">
<tr><td style="padding:26px 28px 0;font-size:20px;font-weight:700;color:#14215c">Skilido <span style="color:#1b36d8">HQ</span></td></tr>
<tr><td style="padding:22px 28px 0">${p(lines[0])}${p(lines[1])}</td></tr>
<tr><td style="padding:0 28px 18px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="background:#eef0fd;border-radius:12px;padding:18px 8px;font-size:34px;line-height:40px;font-weight:700;letter-spacing:6px;color:#14215c;font-variant-numeric:tabular-nums">${esc(spaced)}</td></tr></table></td></tr>
<tr><td style="padding:0 28px 12px">${p(lines[2])}${p(lines[3], "font-size:13px;line-height:20px;color:#6b7391;")}</td></tr>
</table>
<p style="max-width:440px;margin:14px auto 0;font-size:12px;line-height:18px;color:#6b7391">Skilido HQ${address ? `<br>${esc(address)}` : ""}</p>
</td></tr></table></body></html>`;
  return { subject, text, html };
}
/** Sent straight away and never kept: the code must not sit in the database. */
export async function sendCode(to: string, m: ReturnType<typeof codeMail>) {
  try { const r = await fetch("https://api.brevo.com/v3/smtp/email", { method: "POST", headers: { "api-key": process.env.BREVO_API_KEY!, "content-type": "application/json" }, body: JSON.stringify({ sender: { email: process.env.HQ_MAIL_FROM || process.env.MAIL_FROM, name: "Skilido HQ" }, to: [{ email: to }], subject: m.subject, textContent: m.text, htmlContent: m.html, tags: ["sign-in"] }), signal: AbortSignal.timeout(15_000) }); if (!r.ok) console.error("Sign-in email: Brevo answered", r.status); return r.ok; }
  catch (e: any) { console.error("Sign-in email:", e.message); return false; }
}
