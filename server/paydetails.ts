// Bank and payroll details. People enter their own; after the first time a change waits for Finance.
// Full numbers are read only by the person and by Finance and the CEO, and every such reading by someone else is written down.
import { audit, notify, type Ctx, type Me } from "./ctx.ts"; import type { Db, Q, Row } from "./db.ts"; import { openText, sealText } from "./files.ts"; import { seesMoney } from "./scope.ts";
import { bad, denied, isId, missing } from "./util.ts";

type Secret = { account: string; pan: string; uan: string };
const whole = (r: Row | null) => { if (!r) return null; const { sealed, ...x } = r; return { ...x, ...(JSON.parse(openText(sealed)) as Secret) }; };
const masked = (r: Row) => { const { sealed: _, ...x } = r; return x; };
const clean = (v: any, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export async function mine(q: Q, me: Me) {
  const rows = await q.q("select d.*, p.name decided_name from pay_detail d left join person p on p.id=d.decided_by where d.person_id=$1 and d.state in ('current','waiting','rejected') order by d.sent_at desc", [me.id]);
  const current = rows.find((r) => r.state === "current") || null, waiting = rows.find((r) => r.state === "waiting") || null, last = rows[0];
  return { current: whole(current), waiting: whole(waiting), refused: last?.state === "rejected" ? masked(last) : null };
}

/** The books of who is paid where, kept in step for payslips and letters. */
const keep = (c: Ctx, person: string, r: Row) => c.q("insert into person_private(person_id,bank_name,bank_last4,pan_last4) values($1,$2,$3,$4) on conflict(person_id) do update set bank_name=excluded.bank_name, bank_last4=excluded.bank_last4, pan_last4=excluded.pan_last4", [person, r.bank_name, r.account_last4, r.pan_last4]);

export async function send(c: Ctx, b: Row) {
  const holder = clean(b.holder, 80), bank = clean(b.bank_name, 80), ifsc = clean(b.ifsc, 11).toUpperCase(), account = String(b.account ?? "").replace(/[\s-]/g, ""), again = String(b.account_again ?? "").replace(/[\s-]/g, ""), pan = clean(b.pan, 10).toUpperCase(), uan = String(b.uan ?? "").replace(/\s/g, ""), why = clean(b.why, 300);
  if (holder.length < 2) throw bad("Enter the name exactly as the bank has it.", "holder");
  if (!/^\d{9,18}$/.test(account)) throw bad("An account number has 9 to 18 digits.", "account");
  if (account !== again) throw bad("The two account numbers don't match.", "account_again");
  if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) throw bad("An IFSC is 4 letters, a zero, then 6 letters or numbers.", "ifsc");
  if (bank.length < 2) throw bad("Enter the bank's name.", "bank_name");
  if (!/^[A-Z]{5}\d{4}[A-Z]$/.test(pan)) throw bad("A PAN is 5 letters, 4 numbers and a letter.", "pan");
  if (uan && !/^\d{12}$/.test(uan)) throw bad("A UAN has 12 digits.", "uan");
  await c.q("select 1 from person where id=$1 for update", [c.me.id]);
  const had = await c.one("select id from pay_detail where person_id=$1 and state='current'", [c.me.id]);
  if (had && !why) throw bad("Say why they are changing, for Finance.", "why");
  await c.q("update pay_detail set state='withdrawn' where person_id=$1 and state='waiting'", [c.me.id]);
  const row = (await c.one("insert into pay_detail(person_id,sealed,holder,bank_name,ifsc,account_last4,pan_last4,state,why) values($1,$2,$3,$4,$5,$6,$7,$8,$9) returning *", [c.me.id, sealText(JSON.stringify({ account, pan, uan })), holder, bank, ifsc, account.slice(-4), pan.slice(-4), had ? "waiting" : "current", had ? why : null]))!;
  if (!had) await keep(c, c.me.id, row);
  const head = Object.fromEntries((await c.q("select code, head_id from department where code in ('FIN','HR','LEAD')")).map((d) => [d.code, d.head_id])), to = head.FIN && head.FIN !== c.me.id ? head.FIN : head.LEAD;
  await notify(c, to, had ? `${c.me.name} asks to change their bank details` : `${c.me.name} added their bank details`, { href: to === head.HR || to === head.LEAD ? "/w/HR/payroll" : "/w/FIN/payroll", level: had ? "act" : "info" });
  await audit(c, had ? "asked to change bank details" : "added bank details", "person", c.me.id, c.me.name); c.touched.add("person");
  return { state: row.state };
}

export async function withdraw(c: Ctx) {
  if (!(await c.q("update pay_detail set state='withdrawn' where person_id=$1 and state='waiting' returning 1", [c.me.id])).length) return; await audit(c, "withdrew a bank detail change", "person", c.me.id, c.me.name); c.touched.add("person");
}

export async function decide(c: Ctx, id: string, yes: boolean, note: string) {
  if (!seesMoney(c.me)) throw denied("Finance approves bank details.");
  const r = await c.one("select d.*, p.name from pay_detail d join person p on p.id=d.person_id where d.id=$1 for update of d", [isId(id) ? id : null]);
  if (!r || r.state !== "waiting") throw missing();
  if (r.person_id === c.me.id) throw denied("Someone else in Finance, or the CEO, approves your own change.");
  const why = clean(note, 300); if (!yes && !why) throw bad("Say why, so they can fix it.", "note");
  if (yes) await c.q("update pay_detail set state='replaced' where person_id=$1 and state='current'", [r.person_id]);
  await c.q("update pay_detail set state=$2, decided_by=$3, decided_at=hq_now(), note=$4 where id=$1", [r.id, yes ? "current" : "rejected", c.me.id, why || null]);
  if (yes) await keep(c, r.person_id, r);
  await notify(c, r.person_id, yes ? "Your new bank details are approved" : "Your bank detail change was not approved", { detail: why, href: "/me" });
  await audit(c, yes ? "approved bank details" : "refused bank details", "person", r.person_id, r.name); c.touched.add("person");
}

/** For Finance: who has given details and which changes wait. Numbers stay masked here. */
export async function book(q: Q, me: Me) {
  if (!seesMoney(me)) throw denied();
  const rows = await q.q("select d.*, p.name, p.title from pay_detail d join person p on p.id=d.person_id where d.state in ('current','waiting') and p.status='active' order by p.name");
  const missingNames = (await q.q("select p.id, p.name from person p where p.status='active' and not exists(select 1 from pay_detail d where d.person_id=p.id and d.state='current') order by p.name"));
  const now = rows.filter((r) => r.state === "current");
  return { current: now.map(masked), waiting: rows.filter((r) => r.state === "waiting").map((r) => ({ ...masked(r), mine: r.person_id === me.id, was: now.filter((x) => x.person_id === r.person_id).map(masked)[0] || null })), missing: missingNames };
}

/** Full numbers of one person, or of everyone for the salary transfer. Each look is recorded. */
export async function reveal(db: Db, me: Me, id: string | null) {
  if (!seesMoney(me)) throw denied();
  const rows = await db.q(`select d.*, p.name from pay_detail d join person p on p.id=d.person_id where p.status='active' and ${id ? "d.id=$1" : "d.state='current'"} order by p.name`, id ? [isId(id) ? id : null] : []);
  if (id && !rows.length) throw missing();
  await db.q("insert into audit(actor_id,action,kind,record_id,label) values($1,$2,'person',$3,$4)", [me.id, id ? "looked at bank details" : "downloaded everyone's bank details", id ? rows[0].person_id : me.id, id ? rows[0].name : "All staff"]);
  return rows.map((r) => ({ ...whole(r), name: r.name }));
}
