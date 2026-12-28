// Sample workspace only. Puts schools at every point on the way to live, through the functions people use, so Operations has something to look at.
import { act, ceoId, headOf, loadMe, type Ctx } from "./ctx.ts";
import type { Db, Row } from "./db.ts";
import { yearFor } from "./calendar.ts";
import { makePlan } from "./delivery.ts";
import { approveInvoice, receive } from "./finance.ts";
import { addFile } from "./files.ts";
import { page } from "./payables.ts";
import * as R from "./records.ts";
import { addAgreement, offered, saveProposal, sendProposal, submitProposal } from "./srm.ts";
import { addDays, clockSet, days, now, setClock, today } from "./util.ts";

const WHY = ["Exam week, moved at the school's request", "Trainer was unwell"], STEP_WHY = ["Exam week, moved at the school's request", "Waiting for the student list from the school"];
const ISSUES: [title: string, area: string, severity: string, due: number][] = [
  ["Teachers can't open the lesson videos", "Technology", "Critical", -2], ["Trainer didn't come for the planned session", "Training", "High", -4], ["One kit box short for class 7", "Material", "High", -3],
  ["Timetable for Spotlight rehearsals not shared", "Service", "Normal", 4], ["Speaker in the drama room is faulty", "Technology", "Normal", 2], ["Monthly report is needed a week earlier", "Service", "Normal", 6]];
const SAID: [summary: string, score: number, topic: string][] = [["Sessions keep starting late", 2, "Training"], ["Material reached after the unit began", 3, "Material"], ["Children look forward to the drama period", 5, "Content"], ["Teachers found the training very useful", 5, "Training"]];

export async function showcase(db: Db) {
  if (await db.one("select 1 from school where not sample limit 1")) throw new Error("This workspace has real schools, so no sample schools are added.");
  if (!(await db.one("insert into job_run(name,key) values('sample','ops-showcase') on conflict do nothing returning 1 x"))) return;
  const t = today(), had = clockSet(), was = now().getTime(), restore = () => setClock(had ? () => was : null);
  const ops = await headOf(db, "OPS"), fin = await headOf(db, "FIN"), boss = await ceoId(db);
  const run = async (who: string, f: (c: Ctx) => Promise<unknown>) => act(db, (await loadMe(db, who))!, async (c) => { await f(c); c.sends.length = 0; }, { sample: true });   // nothing goes to anyone's device
  const approve = async (v: Row) => { if (v.stage === "draft") await run(v.created_by === fin ? boss : fin, (c) => approveInvoice(c, v.id)); };
  const pay = (v: Row, amount: number) => run(fin, (c) => receive(c, v.id, { amount, reference: `DEMO-${v.id.slice(0, 13)}` }));
  const advance = (deal: string) => db.one("select * from invoice where deal_id=$1 and part='advance' and stage<>'void'", [deal]);

  // a year of work for every school that has a programme; most of what is behind us was done on the day
  await run(ops, async (c) => { for (const s of await c.q("select id from school where stage in ('onboarding','live','at_risk') order by name, id")) await makePlan(c, s.id, { quiet: true }); });
  const n = "abs(hashtext(school_id::text||title||planned_on::text))";   // not the row's own id, so one backup always gives the same result
  await db.q(`update delivery set stage='done', done_on=planned_on where sample and stage='planned' and planned_on<$1 and ${n}%90<>0`, [t]);
  await db.q(`update delivery set delay_reason=case when ${n}%360=0 then $2 else $3 end where sample and stage='planned' and planned_on<$1 and ${n}%180=0`, [t, ...WHY]);

  // a school being onboarded has paid its advance
  for (const v of await db.q("select v.* from invoice v join launch l on l.deal_id=v.deal_id where l.stage='running' and v.part='advance' and v.stage not in ('paid','void') order by v.id")) { await approve(v); await pay(v, v.total - v.paid); }
  // two are past their 30 days, on whatever date the sample was made: the oldest launches move back, steps and all
  for (const [i, l] of (await db.q("select id, (created_at at time zone 'Asia/Kolkata')::date start from launch where sample and stage='running' order by created_at, id limit 2")).entries()) {
    const more = [36, 33][i] - days(l.start, t); if (more <= 0) continue;
    await db.q("update launch set created_at=created_at-make_interval(days=>$2::int), target_on=target_on-$2::int where id=$1", [l.id, more]);
    await db.q("update launch_step set due_on=due_on-$2::int, done_at=done_at-make_interval(days=>$2::int) where launch_id=$1", [l.id, more]);
  }
  // most onboarding steps were done on their day; seven schools are a step or two behind, the two past 30 days among them
  await db.q(`with l as (select l.id, row_number() over (order by (l.created_at<$1::date-30) desc, abs(hashtext(s.name))) n from launch l join school s on s.id=l.school_id where l.stage='running' and s.sample),
    behind as (select x.id, l.n, row_number() over (partition by x.launch_id order by x.due_on desc, x.pos desc) k from launch_step x join l on l.id=x.launch_id where x.done_at is null and not x.last and x.due_on<$1)
    update launch_step set done_at=(due_on+time '11:00') at time zone 'Asia/Kolkata', done_by=owner_id where id in (select id from behind where n>7 or k>1+n%2)`, [t]);
  await db.q("update launch_step s set delay_reason=case when abs(hashtext(s.id::text))%2=0 then $2 else $3 end from launch l where l.id=s.launch_id and l.stage='running' and s.done_at is null and s.due_on<$1 and abs(hashtext(s.id::text))%3=0", [t, ...STEP_WHY]);

  // five signed schools, under the real closing rules: two wait for the advance, one for the advance and Spotlight, one has paid part and is late, the last pays in full and starts today
  const deals = await db.q(`select d.*, s.name school from deal d join school s on s.id=d.school_id join person p on p.id=d.owner_id and p.status='active'
    where s.stage='prospect' and d.sample and d.stage in ('negotiation','proposal','demo') and d.value>0 and d.students>0 and d.product_id is not null
      and not exists(select 1 from deal o where o.school_id=d.school_id and o.id<>d.id and o.closed_at is null) and not exists(select 1 from invoice i where i.deal_id=d.id)
    order by array_position(array['negotiation','proposal','demo'], d.stage), d.key limit 5`);
  const year = yearFor(t), terms = "Booking advance on signing, the rest in June, September and December.";
  for (const [i, d] of deals.entries()) {
    const ago = [4, 9, 2, 21, 0][i];
    try {
      if (ago) setClock(() => Date.parse(`${addDays(t, -ago)}T11:00:00+05:30`));
      await run(d.owner_id, async (c) => {
        const on = await offered(c), p = (await c.one("select id, price from product where name=any($1::text[]) and price is not null and stage='active' order by (id=$2) desc, name limit 1", [on, d.product_id]))!;
        const made = await saveProposal(c, { deal_id: d.id, academic_year: `${year}-${String((year + 1) % 100).padStart(2, "0")}`, terms, advance: Math.round(Number(p.price) * d.students * 0.4), lines: [{ product_id: p.id, class_from: 6, class_to: 8, students: d.students, asked_pct: 0 }] });
        await submitProposal(c, made.id); await sendProposal(c, made.id);
        const f = await addFile(c, "Signed agreement.pdf", await page(["Agreement", d.school, "A sample document. Nothing here is real."])); await addAgreement(c, d.id, { files: [f.id] });
        if (i !== 2) await R.update(c, "deal", d.id, { spotlight: "Registered" });
        await R.move(c, "deal", d.id, "signed");
      });
      const v = await advance(d.id); if (!v) continue;   // a workspace with the advance rule off raises no bill to wait for
      await approve(v); if (i >= 3) await pay(v, i === 3 ? Math.round(v.total / 2) : v.total);
    } finally { restore(); }
  }

  // a few open issues and what schools have said lately; health follows from them by its own rules
  const live = await db.q("select id from school where sample and stage='live' order by abs(hashtext(name)), name limit 10");
  await run(ops, async (c) => {
    for (const [i, [title, area, severity, due]] of ISSUES.entries()) if (live[i]) await R.create(c, "issue", { title, area, severity, school_id: live[i].id, due_on: addDays(t, due) });
    for (const [i, [summary, score, topic]] of SAID.entries()) if (live[i + 6]) await R.create(c, "feedback", { summary, score, topic, school_id: live[i + 6].id, from_name: "Principal" });
  });
}
