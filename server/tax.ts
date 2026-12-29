// The tax view: where tax goes, by month, quarter and financial year (April to March).
// Every figure is summed from ledger lines, once. Documents only name the lines and explain them. HQ files nothing with the government.
import { audit, setting, type Ctx } from "./ctx.ts"; import { stateCode } from "./gst.ts"; import type { Q, Row } from "./db.ts"; import { fileReaders, filesOf } from "./files.ts"; import { KINDS } from "./kinds.ts"; import { scopeSql, seesMoney } from "./scope.ts";
import { addDays, addMonths, bad, days, denied, fyLabel, fyStart, isId, missing, monthName, onDay, span, today } from "./util.ts";

/** GST collected, GST paid on purchases, TDS kept back from suppliers, TDS kept back from salaries, TDS customers kept back from us. */
const TAX = "'2100','1300','2310','2300','1310'", OWED = "'2100','2310','2300'";
/** An expense account is a tax cost only when its name says so (income tax, professional tax, late fees, GST that can't be claimed). The starting chart of accounts has none. */
const COST = "(\\mtax(es)?\\M|\\mgst\\M|\\mtds\\M|\\mcess\\M|penalt|late fee)";
/** Paying tax, or setting one tax off against another, empties a tax account without changing what was charged or kept back.
 *  A manual journal that lowers a tax account against the bank or against another tax account is such a payment; it is listed apart and never counted as tax charged. */
const PAID = `(p.pay and (case when l.account in (${OWED}) then l.debit>0 else l.credit>0 end) = (j.reverses is null))`;
const sum = (code: string, owed: boolean, paid = false) => `coalesce(sum(case when l.account='${code}' and ${paid ? "" : "not "}${PAID} then ${owed !== paid ? "l.credit-l.debit" : "l.debit-l.credit"} end),0)::bigint`;
/** One row for each ledger entry dated $1 to $2 that touches a tax account. $3 lists the expense accounts that are a tax cost. */
const MOVES = `select j.id, j.seq, j.on_date, j.memo, j.source, j.source_id, j.reverses, exists(select 1 from journal z where z.reverses=j.id) undone, p.bank, x.* from journal j
  join lateral (select (j.source='manual' and (bool_or(b.account='1000') or count(*) filter (where b.account in (${TAX}))>1)) pay, bool_or(b.account='1000') bank from journal_line b where b.journal_id=j.id) p on true
  join lateral (select ${sum("2100", true)} gst_out, ${sum("1300", false)} gst_in, ${sum("2310", true)} tds_sup, ${sum("2300", true)} tds_sal, ${sum("1310", false)} tds_recv,
      ${sum("2100", true, true)} paid_gst, ${sum("1300", false, true)} used_in, (${sum("2310", true, true)}+${sum("2300", true, true)})::bigint paid_tds, ${sum("1310", false, true)} got_recv,
      coalesce(sum(case when l.account=any($3::text[]) then l.debit-l.credit end),0)::bigint cost,
      coalesce(sum(case when a.type='income' then l.credit-l.debit end),0)::bigint inc,
      coalesce(sum(case when (a.type='expense' and not l.account=any($3::text[])) or l.account in ('1200','1500','2050') then l.debit-l.credit end),0)::bigint spent,
      bool_or(l.account in (${TAX}) or l.account=any($3::text[])) touch,
      (select y.account from journal_line y where y.journal_id=j.id and y.account not in (${TAX},'1000','1100','2000','2200','2250') and not y.account=any($3::text[]) order by y.debit+y.credit desc, y.id limit 1) main,
      (select y.account from journal_line y where y.journal_id=j.id and y.account=any($3::text[]) order by y.debit+y.credit desc, y.id limit 1) cost_acc
    from journal_line l join account a on a.code=l.account where l.journal_id=j.id) x on true
  where j.on_date between $1 and $2 and x.touch`;
const FIELDS = ["gst_out", "gst_in", "tds_sup", "tds_sal", "tds_recv", "cost"] as const, PAYS = ["paid_gst", "used_in", "paid_tds", "got_recv"] as const;
const KIND: Record<string, string> = { invoice: "Invoice", debit_note: "Debit note", credit_note: "Credit note", bill: "Bill", payment: "Bill payment", receipt: "Payment received", entry: "Cash book", payroll: "Payroll", manual: "Manual journal" };
const SLABS = [5, 12, 18, 28], pct = (v: any) => String(Number(v)), total = (rows: Row[], k: string) => rows.reduce((t, r) => t + Number(r[k] || 0), 0), index = (rows: Row[], k = "id") => Object.fromEntries(rows.map((r) => [r[k], r]));
/** The rate a tax amount works out to, when it is one of the usual slabs. */
const slab = (tax: number, base: number | null) => { if (!tax || !base) return "other"; const p = (tax / base) * 100, s = SLABS.find((x) => Math.abs(p - x) < 0.06); return s ? String(s) : "other"; };
const RATE = (k: string) => (k === "mixed" ? "More than one rate" : k === "other" ? "Other or unrecorded rate" : `${k}%`), SUPPLY: Record<string, string> = { intra: "Within the state (CGST and SGST)", inter: "Other states (IGST)", none: "Cash book, not split" };
const short = (d: string) => new Date(d).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }), fyName = (d: string) => `FY 20${fyLabel(d)}`, qNo = (d: string) => Math.floor(((+d.slice(5, 7) + 8) % 12) / 3) + 1;
type Per = "month" | "quarter" | "year";
const STEP = { month: 1, quarter: 3, year: 12 }, title = (per: Per, from: string) => (per === "month" ? `${short(from)} ${from.slice(0, 4)}` : per === "quarter" ? `Q${qNo(from)} ${fyName(from)}` : fyName(from));

/** The filings every company with GST and TDS keeps up, matched to the filing records by name. `day` is the usual day of the month it falls due. */
const DUE: { id: string; label: string; re: RegExp; day?: number }[] = [{ id: "gstr1", label: "GSTR-1", re: /gstr[\s-]*1(?!\d)/i, day: 11 }, { id: "gstr3b", label: "GSTR-3B", re: /gstr[\s-]*3\s*b/i, day: 20 }, { id: "tds_pay", label: "TDS deposit", re: /tds.*(payment|deposit|challan)/i, day: 7 }, { id: "tds_ret", label: "TDS return", re: /tds.*return|\b2[467]q\b/i }];
/** The next usual due date from today. TDS for March is deposited by 30 April; TDS returns fall due a month after each quarter, and on 31 May for the last one. */
function usual(t: (typeof DUE)[number], now: string) {
  if (!t.day) { const y = +now.slice(0, 4); return [`${y}-01-31`, `${y}-05-31`, `${y}-07-31`, `${y}-10-31`, `${y + 1}-01-31`].find((d) => d >= now)!; }
  const on = (m: string) => onDay(m, t.id === "tds_pay" && m.slice(5, 7) === "04" ? 30 : t.day!), d = on(now); return d >= now ? d : on(addMonths(now.slice(0, 8) + "01", 1));
}
export async function deadlines(q: Q, now: string) {
  const all = await q.q("select id, key, name, period, due_on, stage, amount, reference, filed_on from filing where due_on>=$1 order by due_on, key", [addDays(now, -500)]);
  const out = DUE.map((t) => { const mine = all.filter((f) => t.re.test(f.name)), next = mine.find((f) => f.stage !== "filed") || null, last = mine.filter((f) => f.stage === "filed").at(-1) || null, u = usual(t, now), gap = next ? days(now, next.due_on) : 0;
    return { id: t.id, label: t.label, next, last, usual: !next && !(last && last.due_on >= u) ? u : null, state: next ? (gap < 0 ? "bad" : gap <= 7 ? "warn" : "") : last ? "ok" : "" }; });
  const files = await filesOf(q, "filing", out.flatMap((x) => [x.next?.id, x.last?.id]).filter(Boolean)); for (const x of out) for (const f of [x.next, x.last]) if (f) f.files = files[f.id] || [];
  return out;
}

/** What the books still hold on a day: GST collected less input credit and less what was paid, TDS kept back and not yet deposited, and TDS customers kept back that is still to claim. */
export async function taxBalance(q: Q, at: string) {
  const bal = index(await q.q(`select l.account, sum(case when l.account in (${OWED}) then l.credit-l.debit else l.debit-l.credit end)::bigint v from journal_line l join journal j on j.id=l.journal_id where l.account in (${TAX}) and j.on_date<=$1 group by 1`, [at]), "account"), b = (c: string) => Number(bal[c]?.v || 0);
  return { gst: b("2100") - b("1300"), gst_out: b("2100"), gst_in: b("1300"), tds: b("2310") + b("2300"), tds_recv: b("1310") };
}

/** Tax for one month, quarter or financial year: the figures, the ledger entries behind them with their documents, the same entries grouped, what the documents say against the books, the trend, and what is due next. */
export async function taxView(q: Q, kind: any, at: string) {
  const per: Per = kind === "quarter" || kind === "year" ? kind : "month", now = today(), sp = span(per, at), a = sp.from, z = sp.to, n = STEP[per];
  const co = await setting<Row>(q, "company"), ours = stateCode(co?.gstin, co?.state);
  const cc = (await q.q("select code, name from account where type='expense' and name ~* $1 order by code", [COST])).map((r) => r.code as string), names: Record<string, string> = Object.fromEntries((await q.q("select code, name from account")).map((r) => [r.code, r.name]));
  const all = await q.q(`${MOVES} order by j.on_date, j.seq`, [a, z, cc]), f = Object.fromEntries([...FIELDS, ...PAYS].map((k) => [k, total(all, k)])) as Record<(typeof FIELDS)[number] | (typeof PAYS)[number], number>, net = f.gst_out - f.gst_in, tds = f.tds_sup + f.tds_sal;
  // an entry and its reversal inside the same period cancel out, so neither is listed
  const by = index(all), gone = new Set<string>(); for (const r of all) if (r.reverses && by[r.reverses]) { gone.add(r.id); gone.add(r.reverses); }
  const kept = all.filter((r) => !gone.has(r.id)), moves = kept.filter((r) => FIELDS.some((k) => r[k])), ids = (...src: string[]) => [...new Set(moves.filter((r) => src.includes(r.source) && r.source_id).map((r) => r.source_id))];
  const inv = index(await q.q("select i.id, i.number, i.kind, i.bill_to, i.cgst, i.sgst, i.igst, (select count(distinct l.gst_pct) from invoice_line l where l.invoice_id=i.id and l.gst_pct>0)::int rates, (select max(l.gst_pct) from invoice_line l where l.invoice_id=i.id) rate from invoice i where i.id=any($1::uuid[])", [ids("invoice", "receipt")]));
  const cn = index(await q.q("select n.id, n.number, n.gst_pct, n.cgst, n.sgst, n.igst, n.invoice_id, i.bill_to, i.number invoice from credit_note n join invoice i on i.id=n.invoice_id where n.id=any($1::uuid[])", [ids("credit_note")]));
  const bills = index(await q.q("select b.id, b.key, b.title, b.vendor_ref, b.account, v.name vendor, v.gstin vgstin, v.state vstate from bill b join vendor v on v.id=b.vendor_id where b.id=any($1::uuid[])", [ids("bill", "payment")])), ent = index(await q.q("select id, key, way, party, account, gst_rate, tds_rate, reference from entry where id=any($1::uuid[])", [ids("entry")]));
  const runs = index(await q.q("select id, month from payroll where id=any($1::uuid[])", [ids("payroll")])), jids = moves.filter((r) => ["receipt", "payment"].includes(r.source)).map((r) => r.id), refs = index(await q.q("select journal_id, reference from receipt where journal_id=any($1::uuid[]) union all select journal_id, reference from bill_payment where journal_id=any($1::uuid[])", [jids]), "journal_id");
  const billFiles = await filesOf(q, "bill", Object.keys(bills)), entFiles = await filesOf(q, "entry", Object.keys(ent)), pdf = (name: string, path: string) => ({ name: `${name.replace(/[^\w-]+/g, "-")}.pdf`, src: `/api/fin/${path}/pdf` });
  const rows = moves.map((r) => {
    const s = r.source, d: Row = (s === "invoice" || s === "receipt" ? inv : s === "credit_note" ? cn : s === "bill" || s === "payment" ? bills : s === "entry" ? ent : s === "payroll" ? runs : {})[r.source_id] || {}, gst = r.gst_out || r.gst_in, taxable: number | null = s === "manual" ? null : r.inc || r.spent || null;
    const o: Row = { id: r.id, on: r.on_date, kind: s === "invoice" && d.kind === "debit_note" ? "debit_note" : s, memo: r.memo, undo: !!r.reverses, undone: !!r.undone, taxable, gst_out: r.gst_out, gst_in: r.gst_in, tds_sup: r.tds_sup, tds_sal: r.tds_sal, tds: r.tds_sup + r.tds_sal, tds_recv: r.tds_recv, cost: r.cost, number: "", party: "", t: null, href: null, files: [], pdf: null, rate: null, supply: null, cgst: 0, sgst: 0, igst: 0, in_supply: null, in_cgst: 0, in_sgst: 0, in_igst: 0, account: null, account_name: null, cost_account: r.cost ? r.cost_acc : null, tds_rate: null };
    o.label = KIND[o.kind] || s;
    if (s === "invoice" || s === "receipt") { o.number = d.number || ""; o.party = d.bill_to || ""; if (d.id) { o.t = `invoice:${d.id}`; o.href = `/w/FIN/invoices/${d.id}`; if (d.number) o.pdf = pdf(d.number, `invoices/${d.id}`); } if (s === "receipt" && refs[r.id]?.reference) o.memo = `Reference ${refs[r.id].reference}`; }
    else if (s === "credit_note") { o.number = d.number || ""; o.party = d.bill_to || ""; if (d.id) { o.t = `invoice:${d.invoice_id}`; o.href = `/w/FIN/invoices/${d.invoice_id}`; o.memo = `On ${d.invoice}`; if (d.number) o.pdf = pdf(d.number, `credit-notes/${d.id}`); } }
    else if (s === "bill" || s === "payment") { o.number = d.key || ""; o.party = d.vendor || ""; if (d.id) { o.t = `bill:${d.id}`; o.href = `/w/FIN/bills/${d.id}`; o.files = billFiles[d.id] || []; o.memo = s === "payment" && refs[r.id]?.reference ? `Reference ${refs[r.id].reference}` : [d.title, d.vendor_ref && `supplier's number ${d.vendor_ref}`].filter(Boolean).join(", "); } }
    else if (s === "entry") { o.number = d.key || ""; o.party = d.party || ""; if (d.id) { o.t = `entry:${d.id}`; o.files = entFiles[d.id] || []; if (d.tds_rate != null && o.tds) o.tds_rate = Number(d.tds_rate); } }
    else if (s === "payroll") { o.number = d.month ? `Salaries, ${monthName(d.month)}` : "Salaries"; o.party = "Staff salaries"; o.href = "/w/FIN/payroll"; }
    else { o.href = `/w/FIN/ledger?account=${r.gst_out ? "2100" : r.gst_in ? "1300" : r.tds_sup ? "2310" : r.tds_sal ? "2300" : r.tds_recv ? "1310" : cc[0] || ""}`; }
    if (!o.party) o.party = s === "manual" ? "Manual journal" : "Not named";
    const acc = (s === "bill" && d.account) || (s === "entry" && d.account) || r.main; if (acc) { o.account = acc; o.account_name = names[acc] || acc; }
    if (gst) o.rate = s === "invoice" && d.id ? (d.rates === 1 ? pct(d.rate) : d.rates > 1 ? "mixed" : slab(gst, taxable)) : s === "credit_note" && d.id ? pct(d.gst_pct) : s === "entry" && d.gst_rate != null ? pct(d.gst_rate) : slab(gst, taxable);
    if (r.gst_out) { const split = (s === "invoice" || s === "credit_note") && d.id; o.supply = split && d.igst > 0 ? "inter" : split && d.cgst + d.sgst > 0 ? "intra" : "none"; if (o.supply === "inter") o.igst = r.gst_out; else if (o.supply === "intra") { o.cgst = Math.sign(r.gst_out) * Math.min(d.cgst, Math.abs(r.gst_out)); o.sgst = r.gst_out - o.cgst; } }
    // GST paid on a purchase is split by where the supplier is registered against where the company is: the same state is CGST and SGST in equal halves, another state is IGST. Without both states it stays unsplit.
    if (r.gst_in) { const theirs = s === "bill" && d.id ? stateCode(d.vgstin, d.vstate) : null; o.in_supply = !ours || !theirs ? "none" : theirs === ours ? "intra" : "inter"; if (o.in_supply === "inter") o.in_igst = r.gst_in; else if (o.in_supply === "intra") { o.in_cgst = Math.trunc(r.gst_in / 2); o.in_sgst = r.gst_in - o.in_cgst; } }
    return o;
  });
  // the same rows, grouped. Each group splits its figure with nothing left over and nothing counted twice.
  const group = (k: string, key: (r: Row) => string, label: (k: string, r: Row) => string) => { const m = new Map<string, Row>(); for (const r of rows) if (r[k]) { const id = key(r), g = m.get(id) || { k: id, label: label(id, r), n: 0, taxable: 0, v: 0, cgst: 0, sgst: 0, igst: 0 }; g.n++; g.taxable += r.taxable || 0; g.v += r[k]; g.cgst += r.cgst; g.sgst += r.sgst; g.igst += r.igst; m.set(id, g); } return [...m.values()].sort((x, y) => y.v - x.v || x.label.localeCompare(y.label)); };
  const cats = { out_rate: group("gst_out", (r) => r.rate, RATE), out_supply: group("gst_out", (r) => r.supply, (k) => SUPPLY[k]), in_account: group("gst_in", (r) => r.account || "none", (k, r) => r.account_name || "Not known"), in_party: group("gst_in", (r) => r.party, (k) => k), tds_party: group("tds", (r) => r.party, (k) => k), recv_party: group("tds_recv", (r) => r.party, (k) => k), cost_account: group("cost", (r) => r.cost_account, (k) => names[k] || k) };
  // what the documents dated in this period add up to, to set against the books
  const doc = (await q.one(`select (select coalesce(sum(cgst+sgst+igst),0) from invoice where stage not in ('draft','void') and issued_on between $1 and $2)::bigint inv, (select coalesce(sum(cgst+sgst+igst),0) from credit_note where stage='approved' and on_date between $1 and $2)::bigint cn,
    (select coalesce(sum(gst),0) from entry where way='in' and voided_at is null and on_date between $1 and $2)::bigint ein, (select coalesce(sum(tds),0) from entry where way='in' and voided_at is null and on_date between $1 and $2)::bigint ein_tds, (select coalesce(sum(gst),0) from entry where way='out' and voided_at is null and on_date between $1 and $2)::bigint eout, (select coalesce(sum(tds),0) from entry where way='out' and voided_at is null and on_date between $1 and $2)::bigint eout_tds,
    (select coalesce(sum(gst),0) from bill where stage in ('approved','part_paid','paid') and on_date between $1 and $2)::bigint bills, (select coalesce(sum(tds),0) from bill_payment where on_date between $1 and $2)::bigint pay_tds, (select coalesce(sum(tds),0) from receipt where on_date between $1 and $2)::bigint rec_tds,
    (select coalesce(sum(s.tax),0) from payslip s join payroll p on p.id=s.payroll_id where p.stage in ('approved','paid') and p.month between $1 and $2)::bigint sal, (select coalesce(sum(tds),0) from incentive_payout where on_date between $1 and $2)::bigint inc_tds`, [a, z]))!;
  const check = (account: string, label: string, k: string, docs: number, from: string) => { const ledger = (f as Row)[k] as number, diff = ledger - docs; return { account, label, from, ledger, docs, diff, manual: total(rows.filter((r) => r.kind === "manual"), k), moved: total(rows.filter((r) => r.kind !== "manual" && (r.undo || r.undone)), k), state: diff === 0 ? "ok" : Math.abs(diff) <= Math.max(100_00, Math.abs(ledger) / 100) ? "warn" : "bad" }; };
  const checks = [check("2100", "GST collected", "gst_out", doc.inv - doc.cn + doc.ein, "invoices, credit notes and the cash book"), check("1300", "GST paid on purchases", "gst_in", doc.bills + doc.eout, "bills and the cash book"), check("2310", "TDS kept back from suppliers", "tds_sup", doc.pay_tds + doc.eout_tds, "bill payments and the cash book"), check("2300", "TDS kept back from salaries", "tds_sal", doc.sal + doc.inc_tds, "payslips and incentive payouts"), check("1310", "TDS kept back by customers", "tds_recv", doc.rec_tds + doc.ein_tds, "payments received and the cash book")];
  // the months around the period, for the chart: 12 months, the four quarters of the year, or three years
  const cur = span(per, now).from, last = per === "quarter" ? addMonths(fyStart(a), 9) : a > cur || addMonths(a, n * (per === "year" ? 2 : 11)) < cur ? a : cur, first = per === "quarter" ? fyStart(a) : addMonths(last, -n * (per === "year" ? 2 : 11));
  const mon = index(await q.q(`select to_char(m.on_date,'YYYY-MM') k, sum(m.gst_out)::bigint gst_out, sum(m.gst_in)::bigint gst_in, sum(m.tds_sup+m.tds_sal)::bigint tds from (${MOVES}) m group by 1`, [first, addDays(addMonths(last, n), -1), cc]), "k"), trend: Row[] = [];
  for (let s = first; s <= last; s = addMonths(s, n)) { const t: Row = { from: s, to: addDays(addMonths(s, n), -1), label: per === "month" ? short(s) : per === "quarter" ? `Q${qNo(s)}` : fyName(s).slice(3), long: title(per, s), on: s === a, part: s === cur, gst_out: 0, gst_in: 0, tds: 0 }; for (let i = 0; i < n; i++) { const m = mon[addMonths(s, i).slice(0, 7)]; if (m) for (const k of ["gst_out", "gst_in", "tds"]) t[k] += m[k]; } t.net = t.gst_out - t.gst_in; if (s > now) t.gst_out = t.gst_in = t.tds = t.net = null; trend.push(t); }
  // CGST, SGST and IGST for both sides. The four parts of each side add up to its figure, so nothing is left over and nothing is guessed.
  const parts = (k: string, pre: string, sup: string) => ({ cgst: total(rows, pre + "cgst"), sgst: total(rows, pre + "sgst"), igst: total(rows, pre + "igst"), none: total(rows.filter((r) => r[sup] === "none"), k) }), split = { out: parts("gst_out", "", "supply"), in: parts("gst_in", "in_", "in_supply") };
  const paid = kept.filter((r) => PAYS.some((k) => r[k])).map((r) => ({ id: r.id, on: r.on_date, memo: r.memo, bank: !!r.bank, undo: !!r.reverses, gst: r.paid_gst, credit_used: r.used_in, tds: r.paid_tds, claimed: r.got_recv }));
  const invoices = await q.q("select id, number, kind, issued_on, bill_to, gstin, state, place_of_supply, subtotal, cgst, sgst, igst, total from invoice where stage<>'draft' and stage<>'void' and issued_on between $1 and $2 order by number", [a, z]), credit_notes = await q.q("select n.id, n.number, n.on_date, i.number invoice, i.bill_to, i.gstin, i.place_of_supply, n.subtotal, n.cgst, n.sgst, n.igst, n.total from credit_note n join invoice i on i.id=n.invoice_id where n.stage='approved' and n.on_date between $1 and $2 order by n.number", [a, z]);
  return { today: now, period: { kind: per, from: a, to: z, label: title(per, a), prev: addMonths(a, -n), next: addMonths(a, n) <= now ? addMonths(a, n) : null },
    figures: { gst_out: f.gst_out, gst_in: f.gst_in, net, tds_sup: f.tds_sup, tds_sal: f.tds_sal, tds, tds_recv: f.tds_recv, cost: f.cost, to_government: Math.max(0, net) + tds, credit: Math.max(0, -net) },
    paid: { gst: total(all.filter((r) => r.bank), "paid_gst"), tds: total(all.filter((r) => r.bank), "paid_tds"), set_off: f.used_in, rows: paid }, balance: await taxBalance(q, z), balance_open: await taxBalance(q, addDays(a, -1)), split,
    rows, cats, checks, state: checks.some((c) => c.state === "bad") ? "bad" : checks.some((c) => c.state === "warn") ? "warn" : "ok", trend, deadlines: await deadlines(q, now), invoices, credit_notes };
}

// challans and acknowledgements hang off a filing record; whoever may see the filing may open them
fileReaders.filing = async (q, me, f) => !!(await q.one(`select 1 from filing r where r.id=$1 and ${scopeSql(me, KINDS.filing)}`, [f.ref_id]));
export async function addFilingFiles(c: Ctx, id: string, b: Row) {
  if (!c.sys && !seesMoney(c.me)) throw denied("This is for Finance and the CEO."); const r = isId(id) && (await c.one("select * from filing where id=$1 for update", [id])); if (!r) throw missing();
  const ids = b.files; if (!Array.isArray(ids) || !ids.length || ids.length > 5 || ids.some((x) => !isId(x))) throw bad("Add between one and five files.", "files");
  if (Number((await c.one("select count(*)::int n from file where kind='filing' and ref_id=$1", [id]))!.n) + ids.length > 20) throw bad("A filing holds up to 20 files.", "files");
  const got = await c.q("update file set kind='filing', ref_id=$3 where id=any($1::uuid[]) and uploaded_by=$2 and kind is null returning id, name", [ids, c.me.id, id]); if (got.length !== new Set(ids).size) throw bad("One of the files is no longer there. Add it again.", "files");
  await c.q("update filing set rev=rev+1, updated_at=hq_now() where id=$1", [id]); await audit(c, "added a file", "filing", id, `${r.name}, ${r.period}`, { files: got.map((x) => x.name) }); c.touched.add("filing");
  return { files: (await filesOf(c, "filing", [id]))[id] || [] };
}
