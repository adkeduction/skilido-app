// Who can see and change what. One place, used by lists, records, search, reports and ASK.
//   Employee: what they own, raised, or are named on.  Head: everything in their department, plus their team's work.  CEO: everything.
import { AREA, KINDS, type Kind } from "./kinds.ts";
import type { Me } from "./ctx.ts";
import type { Row } from "./db.ts";
import { cutSale, cutSchool, FIELDS } from "./schoolaccess.ts";
const lit = (id: string) => `'${id.replace(/[^0-9a-f-]/gi, "")}'::uuid`;
const set = (ids: string[]) => `(${ids.map(lit).join(",")})`;
const has = (a: string[] | undefined, b: string[]) => !!a?.some((x) => b.includes(x));
export const headsArea = (me: Me) => Object.entries(AREA).filter(([, d]) => me.heads.includes(d)).map(([a]) => a);

/** What anyone in Operations may also read, to follow a school from sale to renewal. Reading only. */
/** Records about a school that its Sales owner reads in full, to follow it from the sale onwards. Reading only. */
const OWNER_READS = ["deal", "visit", "quote", "launch", "service", "issue", "opsvisit", "commitment", "need", "session", "feedback", "risk"];
const OPS_READS = ["school", "deal", "visit", "quote", "contact"];
/** SQL condition for the rows of a kind this person may read. Ids come from the database; only constants are inlined.
 *  `follow` false leaves out Operations' read-only view, for deciding who may write. */
export function scopeSql(me: Me, k: Kind, a = "r", follow = true): string {
  if (follow && me.depts.includes("OPS") && OPS_READS.includes(k.id)) return "true";
  if (me.ceo || me.heads.includes(k.dept) || has(k.readers, me.heads) || k.readers?.includes("*") || (k.shared && (me.depts.includes(k.dept) || (!["lead", "need"].includes(k.id) && has(k.readers, me.depts))))) return "true";
  if (k.id === "feedback" && me.depts.includes("LND")) return "true";   // what schools say about the material is for everyone who makes it
  const id = lit(me.id), hr = k.dept === "HR", or = hr ? ["false"] : [`${a}.owner_id=${id}`, `${a}.created_by=${id}`], team = me.reports.length ? set(me.reports) : null;
  if (team && !hr) or.push(`${a}.owner_id in ${team}`);
  if (k.routed && headsArea(me).length) or.push(`${a}.area in (${headsArea(me).map((x) => `'${x}'`).join(",")})`);
  if (k.id === "school") or.push(`${a}.cs_id=${id}`, ...["deal", "visit", "issue", "session", "task", "need", "opsvisit", "service"].map((t) => `exists(select 1 from ${t} x where x.school_id=${a}.id and x.owner_id=${id} and x.created_by is distinct from ${id})`), `exists(select 1 from launch x join launch_step s on s.launch_id=x.id where x.school_id=${a}.id and s.owner_id=${id})`);
  if (follow && OWNER_READS.includes(k.id) && me.depts.includes("SALES")) or.push(`exists(select 1 from school so where so.id=${a}.school_id and so.owner_id=${id})`);
  // a school opens its people only to the departments that deal with them, and to the school's own people
  if (k.id === "contact") or.push(`exists(select 1 from school sx where sx.id=${a}.school_id and ${has(FIELDS.contact_name, [...me.depts, ...me.heads]) ? scopeSql(me, KINDS.school, "sx", follow) : `(sx.owner_id=${id} or sx.cs_id=${id} or (sx.created_by=${id} and sx.stage='prospect'))`})`);
  if (k.id === "lead") or.push(`exists(select 1 from deal dx where dx.id=${a}.deal_id and dx.owner_id=${id})`);
  if (k.id === "launch") or.push(`exists(select 1 from launch_step s where s.launch_id=${a}.id and s.owner_id=${id})`);
  for (const [kind, col] of [["content", "reviewer_id"], ["candidate", "interviewer_id"], ["review", "person_id"], ["paper", "person_id"], ["course", "person_id"], ["asset", "holder_id"]]) if (k.id === kind) { or.push(`${a}.${col}=${id}`); if (team && (kind === "review" || kind === "course")) or.push(`${a}.person_id in ${team}`); }
  return `(${or.join(" or ")})`;
}
/** Could this person ever see rows of this kind? Used to filter live updates and menus. */
export const mayRead = (me: Me, k: Kind) => scopeSql(me, k) === "true" || me.depts.includes(k.dept) || has(k.creators, [...me.depts, "*"]) || has(k.readers, me.depts) || ["task", "review", "course", "paper", "asset", "launch", "school", "issue", "candidate", "contact"].includes(k.id);
export const canCreate = (me: Me, k: Kind) => !k.noCreate && (me.ceo || k.id === "task" || (me.depts.includes(k.dept) && !(k.dept === "HR" && !me.heads.includes("HR"))) || has(k.editors, me.depts) || has(k.creators, [...me.depts, "*"]));
const runs = (me: Me, k: Kind, r: Row) => me.ceo || me.heads.includes(k.dept) || has(k.editors, me.heads) || (!!k.routed && headsArea(me).includes(r.area)) || (!!r.owner_id && me.reports.includes(r.owner_id) && !["HR"].includes(k.dept));
export const manages = runs;
export function canEdit(me: Me, k: Kind, r: Row): boolean {
  if (k.id === "paper" && r.person_id === me.id && !me.ceo) return false;   // nobody alters their own document after someone else has checked it
  if (runs(me, k, r)) return true;
  if (k.dept === "HR") return (k.id === "review" && ((r.person_id === me.id && r.stage === "self_view") || me.reports.includes(r.person_id))) || (k.id === "course" && r.person_id === me.id) || (k.id === "candidate" && r.interviewer_id === me.id);
  return r.owner_id === me.id || (k.id === "content" && r.reviewer_id === me.id) || (r.created_by === me.id && r.stage === k.stages[0].id);
}
/** Columns hidden from this person on a row they can otherwise read. */
export function hide(me: Me, k: Kind, r: Row): Row {
  if (k.id === "school") return cutSchool(me, r);
  if (k.id === "deal" || k.id === "quote") return cutSale(me, k.id, r);
  if (k.id === "review" && r.person_id === me.id && !me.ceo && r.stage !== "shared") return { ...r, manager_note: null, agreed: null };
  if (k.id === "review" && r.person_id !== me.id && r.stage === "self_view" && r.self_note) return { ...r, self_note: null };   // a draft is the writer's own until it is sent
  if (k.id === "item" && !me.ceo && !me.heads.includes("LOGI") && !me.heads.includes("FIN")) return { ...r, value: null };
  if (k.id === "campaign" && "spent" in r && !me.ceo && !["MKT", "SALES", "FIN"].some((d) => me.heads.includes(d))) return { ...r, spent: null, won_value: null };
  return r;
}
/** Schools a person may link to a new record. Departments that serve every school can pick any; others pick from those they see. Linking one does not open its page. */
export const pickSql = (me: Me, a = "r") => (me.ceo || me.depts.some((d) => ["MKT", "OPS", "LOGI", "LND"].includes(d)) ? "true" : scopeSql(me, KINDS.school, a));
/** Whether the main button may move this record on. It repeats what the checks in flow.ts allow, so no button leads to a refusal. */
export function mayAdvance(me: Me, k: Kind, r: Row): boolean {
  if (k.id === "need" && r.stage === "allocated" && r.fin_state !== "cleared") return false;   // Finance clears it before it is packed
  if (me.ceo) return true; const hr = me.heads.includes("HR");
  if (k.id === "candidate") return hr; if (k.id === "need") return r.stage === "asked" ? me.heads.includes("LOGI") : me.depts.includes("LOGI"); if (k.id === "lead") return me.depts.includes("MKT") && r.stage !== "with_sales";
  if (k.id === "review") return r.person_id === me.id ? r.stage === "self_view" : hr || (me.reports.includes(r.person_id) && r.stage === "head_view");
  if (k.id === "content" && r.stage === "review") return r.owner_id !== me.id && (me.heads.includes("LND") || r.reviewer_id === me.id);
  return true;
}
/** Work a whole team shares: anyone in Logistics may take an approved need to its next step, anyone in Marketing a lead. Changing its details stays with its owner and head. */
export const queue = (me: Me, k: Kind, r: Row) => (k.id === "need" && r.stage !== "asked" && me.depts.includes("LOGI")) || (k.id === "lead" && r.stage !== "with_sales" && me.depts.includes("MKT"));
/** Doing the work, as opposed to having asked for it. Only these people move a record on or hand it over. */
export const works = (me: Me, k: Kind, r: Row) => runs(me, k, r) || queue(me, k, r) || k.dept === "HR" || r.owner_id === me.id || (k.id === "content" && r.reviewer_id === me.id);
/** Live updates carry only the names of what changed, and only to people who could open it. */
export const mayHear = (me: Me, topic: string) => (Object.hasOwn(KINDS, topic) ? mayRead(me, KINDS[topic]) : ["ledger", "invoice", "bill", "bank"].includes(topic) ? seesMoney(me) : topic === "payroll" ? seesMoney(me) || seesHr(me) : topic === "safety" ? me.admin : topic === "po" ? seesMoney(me) || me.depts.includes("LOGI") : true);
export const seesMoney = (me: Me) => me.ceo || me.heads.includes("FIN");
export const seesHr = (me: Me) => me.ceo || me.heads.includes("HR");
export const inDept = (me: Me, d: string) => me.ceo || me.depts.includes(d);
export const kindsFor = (me: Me) => Object.values(KINDS).filter((k) => mayRead(me, k));
