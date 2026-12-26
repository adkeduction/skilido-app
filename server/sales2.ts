// What the Head of Sales decides: how likely each stage is to close, each seller's target for a month, and the reasons a deal can be lost.
// Every figure that uses the weights reads them from here, so Results, Teams, Command and Ask agree.
import type { Q, Row } from "./db.ts";
import { audit, notify, setting, type Ctx, type Me } from "./ctx.ts";
import { move } from "./records.ts";
import { inDept } from "./scope.ts";
import { addMonths, bad, denied, fyStart, isId, missing, monthEnd, monthStart, today } from "./util.ts";

/** The open stages in order, and the chance each started with before the Head of Sales changed anything. */
export const OPEN = ["lead", "qualified", "demo_scheduled", "demo", "proposal_draft", "proposal", "negotiation", "signed", "on_hold"] as const;
/** The five the Head of Sales sets. The stages between them are worked out, so the order always holds. */
const SET = ["lead", "qualified", "demo", "proposal", "negotiation"] as const;
export const DEFAULT_WEIGHTS: Record<string, number> = { lead: 10, qualified: 25, demo: 40, proposal: 60, negotiation: 80 };
const between = (w: Record<string, number>) => ({ ...w, demo_scheduled: Math.round((w.qualified + w.demo) / 2), proposal_draft: Math.round((w.demo + w.proposal) / 2), signed: Math.round((w.negotiation + 100) / 2), on_hold: w.lead });
/** Why a deal was lost. Older free-text reasons count as "Other". */
export const LOST = ["Price", "No budget", "Chose another provider", "Went quiet", "Not the right time", "Other"];
const IST = (c: string) => `(${c} at time zone 'Asia/Kolkata')::date`;
const runsSales = (me: Me) => me.ceo || me.heads.includes("SALES");

/** The weights in use now: whole percentages, one per open stage. */
export async function weights(q: Q): Promise<Record<string, number>> {
  const v = (await setting<Row | undefined>(q, "stage_weights")) || {}, out: Record<string, number> = {};
  for (const s of SET) { const n = Number(v[s]); out[s] = Number.isInteger(n) && n >= 0 && n <= 100 ? n : DEFAULT_WEIGHTS[s]; }
  return between(out);
}
/** The Head of Sales or the CEO changes the weights. Each is 0 to 100 and rises from one stage to the next. */
export async function saveWeights(c: Ctx, b: Row) {
  if (!runsSales(c.me)) throw denied("The Head of Sales sets the stage weights."); const was = await weights(c), next: Record<string, number> = {}; let last = -1;
  for (const s of SET) { const raw = b?.[s], n = Number(raw); if (raw == null || raw === "" || !Number.isInteger(n) || n < 0 || n > 100) throw bad("Enter a whole number from 0 to 100.", s); if (n <= last) throw bad("Each stage needs a higher chance than the one before.", s); next[s] = last = n; }
  if (SET.every((s) => next[s] === was[s])) return { weights: was };
  await c.q("insert into setting(key,value) values('stage_weights',$1) on conflict(key) do update set value=excluded.value", [JSON.stringify(next)]);
  await audit(c, "changed stage weights", "setting", null, "stage_weights", { from: was, to: next }); c.touched.add("setting"); c.touched.add("deal");
  return { weights: between(next) };
}
/** What the Sales pages need to draw their settings: the weights, the starting weights, the lost reasons and who may change them. */
export async function salesSetup(q: Q, me: Me) { const w = await weights(q); return { weights: Object.fromEntries(SET.map((k) => [k, w[k]])), defaults: DEFAULT_WEIGHTS, lost: LOST, can: runsSales(me) }; }

/* ───────── targets */
const isMonth = (m: any) => typeof m === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
/** Each seller's target for a month against what they actually won in it. The head and the CEO see everyone; a seller sees their own. */
export async function targets(q: Q, me: Me, o: Row = {}) {
  if (!inDept(me, "SALES")) throw denied(); const m = isMonth(o.month) ? o.month : today().slice(0, 7), from = `${m}-01`, to = monthEnd(from), all = runsSales(me);
  const one = isId(o.person) ? String(o.person).toLowerCase() : null; if (one && one !== me.id && !all && !me.reports.includes(one)) throw denied("You can see your own target.");
  const who = one ? [one] : all ? null : [me.id];
  const people = await q.q(`select p.id, p.name, p.team, t.amount, t.schools, s.name set_by, t.set_at,
      coalesce((select sum(d.value) from deal d where d.owner_id=p.id and d.stage='won' and ${IST("d.closed_at")} between $1 and $2),0)::bigint won,
      (select count(*)::int from deal d where d.owner_id=p.id and d.stage='won' and ${IST("d.closed_at")} between $1 and $2) signed
    from person p left join sales_target t on t.person_id=p.id and t.month=$3 left join person s on s.id=t.set_by
    where p.status='active' and 'SALES'=any(p.depts) and ($4::uuid[] is null or p.id=any($4::uuid[])) order by p.name`, [from, to, m, who]);
  const now = today().slice(0, 7), part = m < now ? 1 : m > now ? 0 : +today().slice(8) / +to.slice(8);   // how much of the month has gone, for the pace
  for (const p of people) { p.amount = p.amount == null ? null : Number(p.amount); p.won = Number(p.won); p.pct = p.amount ? Math.round((100 * p.won) / p.amount) : null; p.schools_pct = p.schools ? Math.round((100 * p.signed) / p.schools) : null;
    const goal = p.amount || p.schools, got = p.amount ? p.won : p.signed, need = (goal || 0) * part; p.state = !goal || !part ? "none" : got >= need * 0.95 ? "ok" : got >= need * 0.7 ? "warn" : "bad"; }
  const sum = (f: string) => people.reduce((a, p) => a + Number(p[f] || 0), 0);
  return { month: m, can: all, people, team: all && !one ? { amount: sum("amount"), schools: sum("schools"), won: sum("won"), signed: sum("signed") } : null };
}
/** The Head of Sales or the CEO sets one seller's target for a month: an amount, a number of schools, or both. Empty both to remove it. */
export async function setTarget(c: Ctx, b: Row) {
  if (!runsSales(c.me)) throw denied("The Head of Sales sets targets."); const p = isId(b.person_id) && (await c.one("select id, name from person where id=$1 and status='active' and 'SALES'=any(depts)", [b.person_id])); if (!p) throw missing("Choose someone in Sales.");
  const m = b.month || today().slice(0, 7); if (!isMonth(m)) throw bad("Choose the month.", "month"); if (m < today().slice(0, 7) || m > addMonths(monthStart(), 12).slice(0, 7)) throw bad("Choose this month or one in the next twelve.", "month");
  const num = (v: any, f: string, what: string) => { if (v == null || v === "") return null; const n = Number(v); if (!Number.isSafeInteger(n) || n < 0) throw bad(`Enter ${what}.`, f); return n || null; };
  const amount = num(b.amount, "amount", "an amount in rupees"), schools = num(b.schools, "schools", "a whole number of schools"), was = await c.one("select amount, schools from sales_target where person_id=$1 and month=$2", [p.id, m]);
  if (!amount && !schools) { if (!was) throw bad("Enter an amount, a number of schools, or both.", "amount"); await c.q("delete from sales_target where person_id=$1 and month=$2", [p.id, m]); await audit(c, "removed sales target", "person", p.id, p.name, { month: m, was }); c.touched.add("sales_target"); return { removed: true }; }
  await c.q("insert into sales_target(person_id,month,amount,schools,set_by,sample) values($1,$2,$3,$4,$5,$6) on conflict(person_id,month) do update set amount=excluded.amount, schools=excluded.schools, set_by=excluded.set_by, set_at=hq_now()", [p.id, m, amount, schools, c.me.id, c.sample]);
  await audit(c, "set sales target", "person", p.id, p.name, { month: m, amount, schools, was: was ? { amount: was.amount == null ? null : Number(was.amount), schools: was.schools } : null }); c.touched.add("sales_target");
  if (p.id !== c.me.id) await notify(c, p.id, "Your sales target was set", { detail: `For ${m}, by ${c.me.name}`, href: "/w/SALES/desk" });
  return { person_id: p.id, month: m, amount, schools };
}

/* ───────── lost deals */
/** Marks a deal lost with a reason from the list and an optional note. */
export async function markLost(c: Ctx, id: string, b: Row) {
  const why = String(b.lost_reason || ""), note = String(b.lost_note || "").trim().slice(0, 500); if (!LOST.includes(why)) throw bad("Choose why it was lost.", "lost_reason");
  const r = await move(c, "deal", id, "lost", { lost_reason: why, ...(b.rev != null ? { rev: b.rev } : {}) });
  if (note) { await c.q("update deal set lost_note=$2 where id=$1", [id, note]); await audit(c, "noted why lost", "deal", id, r.title, { reason: why, note }); }
  return { id, stage: r.stage };
}
/** Any move to Lost, from any screen, needs a reason from the list. Called by the deal's guard in flow.ts. */
export async function lostGuard(c: Ctx, r: Row) { if (r.stage === "lost" && !c.sys && !LOST.includes(r.lost_reason)) throw bad("Choose why it was lost from the list.", "lost_reason"); }
/** Why deals were lost this financial year, most common first, with the latest notes. */
export async function whyLost(q: Q, me: Me) {
  if (!inDept(me, "SALES")) throw denied(); const all = runsSales(me), from = fyStart(), p = all ? [from, LOST] : [from, LOST, me.id], w = all ? "" : "and d.owner_id=$3";
  const rows = await q.q(`select case when d.lost_reason=any($2::text[]) then d.lost_reason else 'Other' end reason, count(*)::int n, coalesce(sum(d.value),0)::bigint v from deal d where d.stage='lost' and ${IST("d.closed_at")}>=$1 ${w} group by 1 order by 2 desc, 1`, p);
  const notes = await q.q(`select d.id, d.title, d.lost_reason reason, d.lost_note note, d.closed_at, o.name owner from deal d left join person o on o.id=d.owner_id where d.stage='lost' and d.lost_note is not null and ${IST("d.closed_at")}>=$1 ${w.replace("$3", "$2")} order by d.closed_at desc limit 6`, all ? [from] : [from, me.id]);
  return { from, total: rows.reduce((a, r) => a + r.n, 0), rows: rows.map((r) => ({ ...r, v: Number(r.v) })), notes };
}
