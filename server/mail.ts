// Email goes out through Brevo when BREVO_API_KEY and MAIL_FROM are set. Until then messages wait, and the screen offers the PDF and the text to send by hand.
import type { Db, Row } from "./db.ts"; import { setting } from "./ctx.ts";
export const mailReady = () => !!(process.env.BREVO_API_KEY && process.env.MAIL_FROM);
export async function sendMail(db: Db, m: Row, file?: Buffer, name = "invoice.pdf") {
  if (!mailReady()) return { status: "waiting", note: "Email isn't connected yet, so this wasn't sent." }; const co = await setting(db, "company");
  try { const r = await fetch("https://api.brevo.com/v3/smtp/email", { method: "POST", headers: { "api-key": process.env.BREVO_API_KEY!, "content-type": "application/json" }, body: JSON.stringify({ sender: { email: process.env.MAIL_FROM, name: co.name }, to: [{ email: m.to_addr }], subject: m.subject, textContent: m.body, ...(file ? { attachment: [{ name, content: file.toString("base64") }] } : {}) }), signal: AbortSignal.timeout(15_000) }); if (!r.ok) throw new Error(`Brevo answered ${r.status}`); await db.q("update mail set status='sent', error=null where id=$1", [m.id]); return { status: "sent" }; }
  catch (e: any) { await db.q("update mail set status='failed', error=$2 where id=$1", [m.id, String(e.message).slice(0, 200)]); return { status: "failed", note: "The email didn't go out. You can try again." }; }
}
