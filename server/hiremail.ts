// The emails a candidate gets from HR. One is written into the mail table with the change that causes it and leaves only after that change is saved.
import { audit, setting, type Ctx } from "./ctx.ts"; import type { Db, Q, Row } from "./db.ts"; import { sendMail, mailReady } from "./mail.ts"; import { fileToSend } from "./files.ts";

export type Kind = "received" | "screening" | "shortlisted" | "exam" | "interview" | "moved" | "cancelled" | "selected" | "offer" | "not_selected";
export type Extra = { at?: string | null; mode?: string; place?: string; note?: string; file_id?: string | null; instructions?: string; round?: number };
/** Sample people and made-up addresses are never written to: a bounce counts against the sender. */
export const reachable = (r: Row) => !!r.email && !r.sample && !/@(example\.(com|org|net)|[^@]*\.invalid)$/i.test(r.email);
/** Only the letters of a first name: whatever else was typed into the public form is not repeated in an email we sign. */
const first = (name: string) => (String(name).trim().split(/\s+/)[0] || "").replace(/[^\p{L}\p{M}'-]/gu, "").slice(0, 30) || "there";
const when = (at: string) => new Date(at).toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }) + " (India time)";
const how = (m?: string) => (m === "Video" ? "Microsoft Teams call" : m === "Phone" ? "Phone call" : "In person");
const meet = (x: Extra) => [x.at ? `When: ${when(x.at)}` : "When: we will confirm the time with you", x.mode ? `How: ${how(x.mode)}` : "", x.place ? `${/^https:\/\//.test(x.place) ? "Join here" : "Where"}: ${x.place}` : ""].filter(Boolean).join("\n") + (x.instructions ? `\n\nInstructions:\n${x.instructions}` : "");

const TEXT: Record<Kind, (role: string, co: string, x: Extra) => [string, string]> = {
  received: (role, co) => [`We have your application for ${role}`, `Thank you for applying for ${role} at ${co}. We have your application and resume.\n\nOur HR team will read it. If it is a match, we will write to you about the next step.`],
  screening: (role) => [`Your application for ${role} is being screened`, `Your application for ${role} is now being screened by our HR team.\n\nWe will write to you once that is done.`],
  shortlisted: (role) => [`You are shortlisted for ${role}`, `Good news: you have been shortlisted for ${role} and are through to the next round.\n\nWe will write to you with the details of the next step.`],
  exam: (role, _co, x) => [`Your assessment for ${role}`, `You have qualified for the next round for ${role}: a short assessment.\n\n${meet({ ...x, mode: "" })}\n\nPlease reply to this email if the time does not work for you.`],
  interview: (role, _co, x) => [`Interview for ${role}: you are through to the next round`, `Congratulations, you have been selected for the next round for ${role}: ${(x.round || 1) > 1 ? `interview round ${x.round}` : "an interview"}.\n\n${meet(x)}\n\nPlease reply to this email to confirm, or if the time does not work for you.`],
  moved: (role, _co, x) => [`Your interview for ${role} has new details`, `The details of your interview for ${role} have changed.\n\n${meet(x)}\n\nPlease reply to this email to confirm.`],
  cancelled: (role, _co, x) => [`Your interview for ${role} is cancelled`, `Your interview for ${role}${x.at ? ` on ${when(x.at)}` : ""} is cancelled.\n\nWe will write to you if we arrange another time.`],
  selected: (role) => [`You have been selected for ${role}`, `We are pleased to tell you that you have been selected for ${role}.\n\nOur HR team will send you the offer and what we need from you next.`],
  offer: (role, co, x) => [`Your offer for ${role}`, `We are pleased to offer you the role of ${role} at ${co}.\n\n${x.file_id ? "Your offer letter is attached." : "Our HR team will share your offer letter with you."} Please reply to this email with your answer.`],
  not_selected: (role, co) => [`Your application for ${role}`, `Thank you for your time and interest in ${role} at ${co}.\n\nWe will not be taking your application further this time. We wish you well, and you are welcome to apply for other roles with us.`],
};
export async function compose(q: Q, r: Row, kind: Kind, x: Extra = {}) {
  const co = (await setting<Row>(q, "company"))?.name || "Skilido", hr = await q.one("select p.name, p.email from department d join person p on p.id=d.head_id where d.code='HR'"), role = (r.opening_id && (await q.one("select title from opening where id=$1", [r.opening_id]))?.title) || r.role, [subject, core] = TEXT[kind](role, co, x);
  return { subject, body: [`Dear ${first(r.name)},`, core, ...(x.note ? [x.note] : []), `Regards,\n${hr?.name ? `${hr.name}\n` : ""}Human Resources, ${co}`].join("\n\n"), reply_to: (hr?.email as string) || null };
}
const stamp = (t: Date) => t.toISOString().replace(/[-:]|\.\d{3}/g, ""), flat = (s: string) => s.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1");
/** A calendar entry for an interview or assessment, an hour long. */
const invite = (id: string, subject: string, x: Extra) => !x.at ? null : ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Skilido HQ//Hiring//EN", "METHOD:PUBLISH", "BEGIN:VEVENT", `UID:${id}@hq.skilido.com`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(new Date(x.at))}`, `DTEND:${stamp(new Date(new Date(x.at).getTime() + 3600_000))}`, `SUMMARY:${flat(subject)}`, ...(x.place ? [`LOCATION:${flat(x.place)}`] : []), "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
/** Queues the email. Answers false when there is nobody it can go to. */
export async function tell(c: Ctx, r: Row, kind: Kind, x: Extra = {}, event = ""): Promise<boolean> {
  if (!reachable(r)) return false; const m = await compose(c, r, kind, x), ics = ["exam", "interview", "moved"].includes(kind) ? invite(event || r.id, m.subject, x) : null;
  const row = (await c.one("insert into mail(to_addr,subject,body,candidate_id,reply_to,ics,file_id,by_id,kind) values($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id", [r.email, m.subject, m.body, r.id, m.reply_to, ics, x.file_id || null, c.sys ? null : c.me.id, kind]))!;
  await audit(c, "queued an email", "candidate", r.id, r.name, { to: r.email, subject: m.subject });
  c.sends.push({ to: [], event: "mail", data: { id: row.id } }); c.touched.add("candidate"); return true;
}
/** Sends one waiting candidate email. It is marked first, so two senders can't both send it. */
export async function deliverMail(db: Db, id: string) {
  if (!mailReady()) return; const m = await db.one("update mail set status='failed', error='Sending was interrupted.' where id=$1 and status='waiting' and candidate_id is not null returning *", [id]); if (!m) return;
  const f = m.file_id ? await fileToSend(db, m.file_id) : null;
  await sendMail(db, m, f ? f.body : m.ics ? Buffer.from(m.ics) : undefined, f ? f.name : "invite.ics");
}
