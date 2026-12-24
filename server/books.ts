// Books: the bank statement, the accounting entries and the reconciliation between them, in one workspace. And the extra figures the Finance home draws.
// Nothing here keeps a figure or a list of its own: bank lines are bank_txn, book entries are journal lines, and a match is only the link between the two (bank_txn.line_id).
// Matching and importing stay in server/finance.ts (matchBank, importBank); this file reads.
import type { Me } from "./ctx.ts"; import type { Q, Row } from "./db.ts"; import type { Get, Post } from "./mod.ts";
import * as F from "./finance.ts"; import { deadlines, taxBalance } from "./tax.ts"; import { seesMoney } from "./scope.ts"; import { addDays, addMonths, days, denied, fyStart, isDate, isId, monthStart, today } from "./util.ts";

const money = (me: Me) => { if (!seesMoney(me)) throw denied("This is for Finance and the CEO."); };
const norm = (s: any) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, ""), index = (rows: Row[], k = "id") => Object.fromEntries(rows.map((r) => [String(r[k]), r]));
/** The document a ledger entry came from, as the transaction panel names it (t=<kind>:<id>); null when the entry has no document of its own. */
const DOC: Record<string, string> = { invoice: "invoice", receipt: "invoice", bill: "bill", payment: "bill", entry: "entry", claim: "claim" };
const docOf = (r: Row) => (r.source === "credit_note" && r.note_invoice ? `invoice:${r.note_invoice}` : DOC[r.source] && r.source_id ? `${DOC[r.source]}:${r.source_id}` : null);
const pageOf = (r: Row) => (r.source === "payroll" || r.source === "payroll_pay" ? "/w/FIN/payroll" : null);
/** The journal behind each line, with the reference its receipt, payment or cash-book entry carries. */
const JOURNAL = `j.id journal, j.seq, j.on_date, j.memo, j.source, j.source_id, (select n.invoice_id from credit_note n where j.source='credit_note' and n.id=j.source_id) note_invoice`;
const REF = `coalesce((select reference from receipt where journal_id=j.id limit 1),(select reference from bill_payment where journal_id=j.id limit 1),(select reference from entry where journal_id=j.id limit 1),'')`;

/** The bank statement beside the books. Every statement line with what it is matched to; for an unmatched line, the book entries that could be it; and the book entries no statement line has claimed.
 *  The candidates are the ones matchBank accepts (the same amount, within five days), so a suggestion can always be matched. */
export async function bankView(q: Q) {
  const got: Row = await F.bank(q), b = got as { rows: Row[]; unmatched: Row[]; ledger: number; statement: number; open: number }, ids = [...new Set([...b.rows.map((r) => r.line_id), ...b.rows.flatMap((r) => (r.options || []).map((o: Row) => o.id)), ...b.unmatched.map((r) => r.id)].filter((x) => x != null).map(String))];
  const info = index(await q.q(`select l.id, ${JOURNAL}, ${REF} reference from journal_line l join journal j on j.id=l.journal_id where l.id=any($1::bigint[])`, [ids]));
  const wanted: Record<string, number> = {}; for (const r of b.rows) for (const o of r.options || []) wanted[String(o.id)] = (wanted[String(o.id)] || 0) + 1;
  const entry = (id: any, x: Row = {}) => { const j = info[String(id)] || {}; return { line_id: Number(id), journal: j.journal || null, on_date: j.on_date || x.on_date, memo: j.memo || x.memo || "", reference: j.reference || "", t: docOf(j), href: pageOf(j) }; };
  const rows = b.rows.map((r) => {
    const ref = norm(r.reference), suggest = (r.options || []).map((o: Row) => { const e = entry(o.id, o), gap = Math.abs(days(r.on_date, e.on_date)), same = !!ref && norm(e.reference) === ref; return { ...e, amount: Number(o.amount), gap, same_ref: same, why: `Same amount, ${gap === 0 ? "same day" : gap === 1 ? "1 day apart" : `${gap} days apart`}${same ? ", same reference" : ""}` }; })
      .sort((x: Row, y: Row) => Number(y.same_ref) - Number(x.same_ref) || x.gap - y.gap);
    // "sure" is offered first: the only entry that fits and no other bank line wants it, or the only one with the same reference
    const exact = suggest.filter((s: Row) => s.same_ref), sure = exact.length === 1 ? exact[0] : suggest.length === 1 && wanted[String(suggest[0].line_id)] === 1 ? suggest[0] : null;
    return { id: r.id, on_date: r.on_date, description: r.description, reference: r.reference, amount: Number(r.amount), matched: r.line_id ? entry(r.line_id, { memo: r.matched }) : null, suggest: suggest.map((s: Row) => ({ ...s, sure: s === sure })) };
  });
  const free = b.unmatched.map((r) => ({ ...entry(r.id, r), amount: Number(r.amount), wanted: wanted[String(r.id)] || 0 })), n = (await q.one("select count(*)::int n, max(on_date) last, min(on_date) first from bank_txn"))!;
  return { book: Number(b.ledger), bank: Number(b.statement), diff: Number(b.ledger) - Number(b.statement), lines: n.n as number, first: n.first, last: n.last, open: { bank: b.open as number, book: free.length, book_more: free.length >= 100 }, rows, free };
}

/** The accounting entries: every line with its debit or credit. With an account chosen, the lines of that account and its balance after each one, starting from the balance brought forward. */
export async function entries(q: Q, o: Row) {
  const from = isDate(o.from) ? (o.from as string) : fyStart(), to = isDate(o.to) ? (o.to as string) : today(), acc = o.account ? await q.one("select code, name, type from account where code=$1", [String(o.account)]) : null, dept = o.dept ? String(o.dept) : null, school = isId(o.school) ? (o.school as string) : null;
  const shape = (r: Row) => ({ id: Number(r.id), journal: r.journal, on_date: r.on_date, memo: r.memo, source: r.source, t: docOf(r), href: pageOf(r), account: r.account, name: r.name, dept: r.dept, debit: Number(r.debit), credit: Number(r.credit), balance: r.balance == null ? null : Number(r.balance) });
  if (o.account && !acc) return { from, to, account: null, opening: null, closing: null, debit: 0, credit: 0, n: 0, rows: [] };
  if (acc) {
    // the balance grows on the side the account lives on: debit for what is owned or spent, credit for what is owed, earned or put in
    const debitSide = ["asset", "expense"].includes(acc.type), side = debitSide ? "l.debit-l.credit" : "l.credit-l.debit", p: any[] = [acc.code], w = ["l.account=$1"]; if (dept) { p.push(dept); w.push(`coalesce(l.dept,'—')=$${p.length}`); } if (school) { p.push(school); w.push(`l.school_id=$${p.length}`); }
    const base = `from journal_line l join journal j on j.id=l.journal_id join account a on a.code=l.account where ${w.join(" and ")}`, n = p.length, opening = Number((await q.one(`select coalesce(sum(${side}),0)::bigint v ${base} and j.on_date<$${n + 1}`, [...p, from]))!.v);
    const sum = (await q.one(`select coalesce(sum(l.debit),0)::bigint debit, coalesce(sum(l.credit),0)::bigint credit, count(*)::int n ${base} and j.on_date between $${n + 1} and $${n + 2}`, [...p, from, to]))!;
    const rows = await q.q(`select * from (select l.id, ${JOURNAL}, l.account, a.name, l.dept, l.debit, l.credit, ($${n + 3}::bigint + sum(${side}) over (order by j.on_date, j.seq, l.id))::bigint balance ${base} and j.on_date between $${n + 1} and $${n + 2}) x order by on_date desc, seq desc, id desc limit 500`, [...p, from, to, opening]);
    const debit = Number(sum.debit), credit = Number(sum.credit);
    return { from, to, account: { ...acc, side: debitSide ? "debit" : "credit" }, opening, closing: opening + (debitSide ? debit - credit : credit - debit), debit, credit, n: sum.n as number, rows: rows.map(shape) };
  }
  const p: any[] = [from, to], w = ["j.on_date between $1 and $2"]; if (dept) { p.push(dept); w.push(`exists(select 1 from journal_line x where x.journal_id=j.id and coalesce(x.dept,'—')=$${p.length})`); } if (school) { p.push(school); w.push(`exists(select 1 from journal_line x where x.journal_id=j.id and x.school_id=$${p.length})`); }
  const sum = (await q.one(`select coalesce(sum(l.debit),0)::bigint debit, coalesce(sum(l.credit),0)::bigint credit, count(distinct j.id)::int n from journal j join journal_line l on l.journal_id=j.id where ${w.join(" and ")}`, p))!;
  const rows = await q.q(`select l.id, ${JOURNAL}, l.account, a.name, l.dept, l.debit, l.credit, null::bigint balance from journal j join journal_line l on l.journal_id=j.id join account a on a.code=l.account where j.id in (select j.id from journal j where ${w.join(" and ")} order by j.on_date desc, j.seq desc limit 200) order by j.on_date desc, j.seq desc, l.id`, p);
  return { from, to, account: null, opening: null, closing: null, debit: Number(sum.debit), credit: Number(sum.credit), n: sum.n as number, rows: rows.map(shape) };
}

/** What the Finance home draws beyond /fin/overview. Each part is the report that already exists, cut to what the chart needs, so the home and the report agree. */
export async function home(q: Q) {
  const t = today(), m = monthStart(t), cf = await F.cashFlow(q, addMonths(m, -5), t), b = await F.budgetView(q, m), sp = await F.spend(q, fyStart(t), t), o = await F.owed(q), bal = await taxBalance(q, t), dues = await deadlines(q, t), due = (id: string) => { const d = dues.find((x) => x.id === id); return d?.next ? { label: d.label, period: d.next.period, due_on: d.next.due_on, state: d.state } : null; };
  const depts = new Map<string, Row>(); for (const r of b.rows) { const d = depts.get(r.dept) || { dept: r.dept, budget: 0, actual: 0 }; d.budget += Number(r.budget); d.actual += Number(r.actual); depts.set(r.dept, d); }
  const schools = new Map<string, Row>(); for (const r of o.receivable.rows) { const s = schools.get(r.who) || { who: r.who, school_id: r.school_id, v: 0, late: 0, days: 0, n: 0 }; s.v += Number(r.v); s.n++; if (r.late) { s.late += Number(r.v); s.days = Math.max(s.days, r.late); } schools.set(r.who, s); }
  return {
    cashflow: cf.months.map((x) => ({ m: x, in: cf.groups.reduce((a, g) => a + Math.max(0, g.by[x]), 0), out: cf.groups.reduce((a, g) => a + Math.max(0, -g.by[x]), 0) })),
    budget: { month: m, part: b.part, depts: [...depts.values()].filter((d) => d.budget || d.actual).sort((x, y) => y.budget - x.budget || y.actual - x.actual) },
    spend: { from: sp.from, to: sp.to, depts: sp.depts.map((d) => ({ dept: d.dept, v: Number(d.v) })).filter((d) => d.v) },
    schools: [...schools.values()].sort((x, y) => y.v - x.v).slice(0, 8),
    tax: { gst: bal.gst, tds: bal.tds, gst_due: due("gstr3b"), tds_due: due("tds_pay") },
    recurring: await q.q("select id, name, amount, cycle, next_on, for_dept from subscription where stage='active' and next_on<=$1 order by next_on, name limit 8", [addDays(t, 30)]),
  };
}

export function booksRoutes(db: Q, get: Get, _post: Post, _app: any) {
  // these sit above the /fin gate in server/api.ts, so each one checks for itself
  get("/fin/books/bank", async (me) => { money(me); return bankView(db); });
  get("/fin/books/entries", async (me, c) => { money(me); return entries(db, c.req.query()); });
  get("/fin/books/home", async (me) => { money(me); return home(db); });
}
