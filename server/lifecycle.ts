// One view of the whole journey, sale to renewal. Every figure carries the records it was counted from, so it can be opened.
import type { Q, Row } from "./db.ts";
import type { Me } from "./ctx.ts";
import { healthFor, sees } from "./delivery.ts";
import { noPrices, schoolView } from "./schoolaccess.ts";
import { weights } from "./sales2.ts";
import { KINDS } from "./kinds.ts";
import { inDept, seesMoney } from "./scope.ts";
import { addDays, addMonths, denied, inr, isId, monthStart, nice, today } from "./util.ts";

const FY = (d: string) => `${d.slice(5, 7) >= "04" ? d.slice(0, 4) : Number(d.slice(0, 4)) - 1}-04-01`;
const since = (period: string) => { const d = today(), m = monthStart(); return period === "month" ? m : period === "quarter" ? addMonths(m, -((Number(d.slice(5, 7)) + 8) % 3)) : period === "all" ? "2000-01-01" : FY(d); };
const IST = (c: string) => `(${c} at time zone 'Asia/Kolkata')::date`;
const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) : null);
type Item = { title: string; sub?: string; right?: string; href?: string };

export async function lifecycle(q: Q, me: Me, o: Row = {}) {
  if (!inDept(me, "SALES") && !inDept(me, "OPS")) throw denied();
  const all = me.ceo || me.heads.includes("SALES") || me.heads.includes("OPS"), money = seesMoney(me), d = today(), period = ["month", "quarter", "year", "all"].includes(o.period) ? o.period : "year", from = since(period);
  const owner = all ? (isId(o.owner) ? o.owner : null) : me.id, product = isId(o.product) ? o.product : null, city = String(o.city || "").slice(0, 80) || null;
  // every figure is narrowed to the same set of schools and deals
  const P = [owner, product, city];
  const DEALS = `select d.*, s.name school, s.city, p.name who from deal d join school s on s.id=d.school_id left join person p on p.id=d.owner_id
    where ($1::uuid is null or d.owner_id=$1 or s.cs_id=$1) and ($2::uuid is null or d.product_id=$2 or exists(select 1 from proposal pr join proposal_line l on l.proposal_id=pr.id where pr.deal_id=d.id and pr.stage<>'withdrawn' and l.product_id=$2)) and ($3::text is null or s.city=$3)`;
  const SCHOOLS = `select s.id from school s where ($1::uuid is null or s.owner_id=$1 or s.cs_id=$1 or exists(select 1 from deal x where x.school_id=s.id and x.owner_id=$1)) and ($2::uuid is null or exists(select 1 from deal x where x.school_id=s.id and x.product_id=$2) or exists(select 1 from service x where x.school_id=s.id and x.product_id=$2)) and ($3::text is null or s.city=$3)`;
  const prices = !noPrices(me), deals = (await q.q(DEALS, P)).map((x) => (prices || x.owner_id === me.id ? x : { ...x, value: null })), ids = (await q.q(SCHOOLS, P)).map((r) => r.id as string);
  const stages = KINDS.deal.stages, label = (s: string) => stages.find((x) => x.id === s)?.label || s, chance = await weights(q);
  const closedIn = (x: Row) => x.closed_at && new Date(x.closed_at).toISOString().slice(0, 10) >= from;
  const open = deals.filter((x) => !x.closed_at), won = deals.filter((x) => x.stage === "won" && closedIn(x)), lost = deals.filter((x) => x.stage === "lost" && closedIn(x));
  const sum = (rows: Row[], k = "value") => rows.reduce((a, x) => a + Number(x[k] || 0), 0);
  const deal = (x: Row): Item => ({ title: x.school, sub: [label(x.stage), x.who, x.next_on && !x.closed_at ? `next ${nice(x.next_on)}` : ""].filter(Boolean).join(", "), right: x.value ? inr(Number(x.value)) : "", href: `deal:${x.id}` });
  const amount = (v: unknown) => (prices ? inr(Number(v || 0)) : "–");
  const tile = (key: string, group: string, name: string, value: number | string | null, items: Item[], sub = "") => ({ key, group, label: name, value, sub, items: items.slice(0, 200) });

  const proposals = await q.q(`select pr.id, pr.key, pr.stage, pr.total, pr.discount, pr.gross, pr.sent_at, pr.decided_at, s.name school, p.name who, pr.owner_id, (select max(asked_pct) from proposal_line l where l.proposal_id=pr.id) asked, (select max(coalesce(ok_pct,asked_pct)) from proposal_line l where l.proposal_id=pr.id) given from proposal pr join school s on s.id=pr.school_id join person p on p.id=pr.owner_id where pr.stage<>'withdrawn' and pr.deal_id=any($1::uuid[])`, [deals.map((x) => x.id)]);
  const prop = (x: Row): Item => ({ title: x.school, sub: [x.key, x.who, `asked ${Number(x.asked)}%, given ${x.stage === "pending" ? "not yet decided" : `${Number(x.given)}%`}`].join(", "), right: prices ? inr(Number(x.total)) : "", href: `/proposals?p=${x.id}` });
  const pending = proposals.filter((x) => x.stage === "pending"), sent = proposals.filter((x) => x.sent_at && new Date(x.sent_at).toISOString().slice(0, 10) >= from), decided = proposals.filter((x) => ["approved", "sent", "accepted"].includes(x.stage) && Number(x.discount) > 0);

  const schools = await q.q("select s.*, p.name cs from school s left join person p on p.id=s.cs_id where s.id=any($1::uuid[])", [ids]);
  const school = (x: Row, sub = ""): Item => ({ title: x.name, sub: sub || [x.city, x.cs && `with ${x.cs}`].filter(Boolean).join(", "), href: `school:${x.id}` });
  const active = schools.filter((s) => ["live", "at_risk"].includes(s.stage)), h = await healthFor(q, active.map((s) => s.id)), risky = active.filter((s) => h[s.id].tone === "red"), watch = active.filter((s) => h[s.id].tone === "yellow");
  const launches = await q.q("select l.id, l.title, l.school_id, (select count(*)::int from launch_step x where x.launch_id=l.id) n, (select count(*)::int from launch_step x where x.launch_id=l.id and x.done_at is not null) done, (select count(*)::int from launch_step x where x.launch_id=l.id and x.done_at is null and x.due_on<$2) late from launch l where l.stage='running' and l.school_id=any($1::uuid[]) order by late desc", [ids, d]);
  const seen = schoolView(me).full ? { sql: "true", p: [] as unknown[] } : sees(me);   // planned work as the person's own work list holds it
  const work = await q.q(`select d.id, d.title, d.dept, d.stage, d.planned_on, d.done_on, s.name school from delivery d join school s on s.id=d.school_id where d.school_id=any($${seen.p.length + 1}::uuid[]) and d.stage<>'skipped' and ${seen.sql}`, [...seen.p, ids]);
  const task = (x: Row): Item => ({ title: x.title, sub: x.school, right: nice(x.planned_on), href: `/delivery?d=${x.id}` });
  const openWork = work.filter((x) => x.stage !== "done"), upcoming = openWork.filter((x) => x.planned_on >= d && x.planned_on <= addDays(d, 30)).sort((a, b) => a.planned_on.localeCompare(b.planned_on)), overdue = openWork.filter((x) => x.planned_on < d);
  const dueWork = work.filter((x) => x.planned_on < d && x.planned_on >= from), onTime = dueWork.filter((x) => x.done_on && x.done_on <= addDays(x.planned_on, 7));
  const issues = await q.q("select i.id, i.title, i.severity, s.name school from issue i join school s on s.id=i.school_id where i.closed_at is null and i.school_id=any($1::uuid[]) order by i.created_at", [ids]);
  const renewals = active.filter((s) => s.renewal_on && s.renewal_on <= addDays(d, 90)).sort((a, b) => a.renewal_on.localeCompare(b.renewal_on));
  const renewDeals = deals.filter((x) => String(x.title).startsWith("Renewal:")), renewed = renewDeals.filter((x) => x.stage === "won" && closedIn(x)), gone = renewDeals.filter((x) => x.stage === "lost" && closedIn(x));

  const conv = pct(won.length, won.length + lost.length), likely = open.reduce((a, x) => a + Math.round((Number(x.value || 0) * (chance[x.stage] || 0)) / 100), 0);
  const tiles = [
    tile("schools", "Sales", "Schools assigned", ids.length, schools.map((s) => school(s, [s.city, s.stage].filter(Boolean).join(", ")))),
    tile("new", "Sales", "New leads", deals.filter((x) => new Date(x.created_at).toISOString().slice(0, 10) >= from).length, deals.filter((x) => new Date(x.created_at).toISOString().slice(0, 10) >= from).map(deal)),
    tile("today", "Sales", "Follow-ups today", open.filter((x) => x.next_on === d).length, open.filter((x) => x.next_on === d).map(deal)),
    tile("late", "Sales", "Overdue follow-ups", open.filter((x) => x.next_on && x.next_on < d).length, open.filter((x) => x.next_on && x.next_on < d).map(deal)),
    tile("demos", "Sales", "Upcoming demos", open.filter((x) => x.stage === "demo_scheduled").length, open.filter((x) => x.stage === "demo_scheduled").map(deal)),
    tile("pending", "Sales", "Discounts waiting", pending.length, pending.map(prop)),
    tile("sent", "Sales", "Proposals sent", sent.length, sent.map(prop)),
    tile("conv", "Sales", "Conversion", conv == null ? null : `${conv}%`, [...won, ...lost].map(deal), `${won.length} won, ${lost.length} lost`),
    tile("pipeline", "Money", "Open pipeline", inr(sum(open)), open.map(deal)),
    tile("likely", "Money", "Weighted by stage", inr(likely), open.map((x) => ({ ...deal(x), right: `${chance[x.stage] || 0}%` }))),
    tile("signed", "Money", "Signed contract value", inr(sum(deals.filter((x) => x.stage === "signed" || (x.stage === "won" && closedIn(x))))), deals.filter((x) => x.stage === "signed" || (x.stage === "won" && closedIn(x))).map(deal)),
    tile("new_won", "Operations", "Newly won schools", won.length, won.map(deal)),
    tile("onboarding", "Operations", "Onboarding now", launches.length, launches.map((x) => ({ title: x.title, sub: `${x.done} of ${x.n} steps${x.late ? `, ${x.late} late` : ""}`, href: `launch:${x.id}` }))),
    tile("active", "Operations", "Active partnerships", active.length, active.map((s) => school(s))),
    tile("upcoming", "Operations", "Due in 30 days", upcoming.length, upcoming.map(task)),
    tile("overdue", "Operations", "Overdue services", overdue.length, overdue.map(task)),
    tile("compliance", "Operations", "Delivered on time", pct(onTime.length, dueWork.length) == null ? null : `${pct(onTime.length, dueWork.length)}%`, dueWork.filter((x) => !onTime.includes(x)).map(task), dueWork.length ? `${onTime.length} of ${dueWork.length} due` : "Nothing has been due yet"),
    tile("issues", "Operations", "Open complaints", issues.length, issues.map((x) => ({ title: x.title, sub: [x.school, x.severity].filter(Boolean).join(", "), href: `issue:${x.id}` }))),
    tile("risk", "Retention", "At-risk schools", risky.length, risky.map((s) => school(s, h[s.id].why.join(", ")))),
    tile("watch", "Retention", "Need attention", watch.length, watch.map((s) => school(s, h[s.id].why.join(", ")))),
    tile("renewals", "Retention", "Renewing in 90 days", renewals.length, renewals.map((s) => school(s, `renews ${nice(s.renewal_on)}`))),
    tile("retention", "Retention", "Renewals kept", pct(renewed.length, renewed.length + gone.length) == null ? null : `${pct(renewed.length, renewed.length + gone.length)}%`, [...renewed, ...gone].map(deal), `${renewed.length} renewed, ${gone.length} lost`),
  ];
  if (!prices) for (let i = tiles.length - 1; i >= 0; i--) if (["pipeline", "likely", "signed"].includes(tiles[i].key)) tiles.splice(i, 1);
  if (money) {
    const got = await q.q("select r.amount, r.on_date, i.number, s.name school, i.id from receipt r join invoice i on i.id=r.invoice_id join school s on s.id=i.school_id where r.on_date>=$1 and i.school_id=any($2::uuid[]) order by r.on_date desc", [from, ids]);
    const owed = await q.q("select i.id, i.number, i.total-i.paid left_, i.due_on, s.name school from invoice i join school s on s.id=i.school_id where i.stage not in ('draft','void','paid') and i.school_id=any($1::uuid[]) order by i.due_on", [ids]);
    tiles.push(tile("got", "Money", "Collected", inr(sum(got, "amount")), got.map((x) => ({ title: x.school, sub: `${x.number}, ${nice(x.on_date)}`, right: inr(Number(x.amount)), href: `/w/FIN/invoices/${x.id}` }))),
      tile("owed", "Money", "Outstanding", inr(sum(owed, "left_")), owed.map((x) => ({ title: x.school, sub: `${x.number}, due ${nice(x.due_on)}`, right: inr(Number(x.left_)), href: `/w/FIN/invoices/${x.id}` })), `${owed.filter((x) => x.due_on < d).length} past due`));
  }

  const funnel = stages.filter((s) => !["won", "lost"].includes(s.id)).map((s) => { const rows = open.filter((x) => x.stage === s.id); return { key: s.id, label: s.label, n: rows.length, value: amount(sum(rows)), items: rows.slice(0, 200).map(deal) }; });
  const by = <T extends Row>(rows: T[], k: (x: T) => string) => rows.reduce((m: Record<string, T[]>, x) => ((m[k(x)] ||= []).push(x), m), {});
  const people = Object.entries(by(deals.filter((x) => x.who), (x) => x.owner_id)).map(([id, rows]) => { const w = rows.filter((x) => x.stage === "won" && closedIn(x)), l = rows.filter((x) => x.stage === "lost" && closedIn(x)), op = rows.filter((x) => !x.closed_at), disc = decided.filter((x) => x.owner_id === id);
    return { id, cells: [rows[0].who, String(op.length), amount(sum(op)), String(w.length), String(l.length), pct(w.length, w.length + l.length) == null ? "–" : `${pct(w.length, w.length + l.length)}%`, amount(sum(w)), String(op.filter((x) => x.next_on && x.next_on < d).length), disc.length ? `${Math.round(disc.reduce((a, x) => a + Number(x.given), 0) / disc.length)}%` : "–"], v: sum(w) + sum(op) / 1e6 }; }).sort((a, b) => b.v - a.v);
  const lines = await q.q("select pr.name, count(distinct p.school_id)::int schools, coalesce(sum(l.net),0)::bigint value, coalesce(sum(l.discount),0)::bigint off, coalesce(sum(l.students),0)::int students from proposal_line l join proposal p on p.id=l.proposal_id join product pr on pr.id=l.product_id where p.stage='accepted' and p.deal_id=any($1::uuid[]) group by 1 order by 3 desc", [deals.map((x) => x.id)]);
  const svc = await q.q("select pr.name, count(*)::int n from service x join product pr on pr.id=x.product_id where x.stage='active' and x.school_id=any($1::uuid[]) group by 1", [ids]);
  const programmes = [...new Set([...lines.map((x) => x.name), ...svc.map((x) => x.name)])].map((n) => { const l = lines.find((x) => x.name === n); return { id: n, cells: [n, String(svc.find((x) => x.name === n)?.n || 0), String(l?.schools || 0), String(l?.students || 0), amount(l?.value), amount(l?.off)] }; });
  const depts = Object.entries(by(work, (x) => x.dept)).map(([k, rows]) => { const due = rows.filter((x) => x.planned_on < d), ok = rows.filter((x) => x.stage === "done"); return { id: k, cells: [k, String(rows.length), String(ok.length), String(due.filter((x) => x.stage !== "done").length)] }; });
  const names = await q.q("select code, name from department"); for (const r of depts) r.cells[0] = names.find((x) => x.code === r.cells[0])?.name || r.cells[0];
  const onboarding = await q.one(`select round(avg(${IST("l.closed_at")}-${IST("d.closed_at")}))::int days, count(*)::int n from launch l join deal d on d.id=l.deal_id where l.stage='live' and l.school_id=any($1::uuid[]) and l.closed_at is not null and d.closed_at is not null and ${IST("l.closed_at")}>=$2`, [ids, from]);
  if (onboarding?.n) tiles.push(tile("golive", "Operations", "Days from won to live", onboarding.days, [], `average of ${onboarding.n}`));

  return {
    tiles, funnel, money,
    tables: [
      { key: "people", title: "By salesperson", cols: ["Salesperson", "Open", "Open value", "Won", "Lost", "Conversion", "Won value", "Overdue", "Avg discount"], rows: people },
      { key: "programmes", title: "By programme", cols: ["Programme", "Running", "Contracts", "Students", "Contract value", "Discount given"], rows: programmes },
      { key: "depts", title: "Delivery by department", cols: ["Department", "Planned", "Done", "Overdue"], rows: depts },
    ].filter((t) => t.rows.length),
    filters: {
      owner: all ? await q.q("select distinct p.id, p.name from deal d join person p on p.id=d.owner_id order by p.name") : [],
      product: await q.q("select id, name from product order by name"),
      city: (await q.q("select distinct city from school where coalesce(city,'')<>'' order by city")).map((r) => r.city),
    },
  };
}
