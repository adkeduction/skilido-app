// What each department receives of a school. This file decides; records, the school page, lists, search and ASK only ask it.
// It cuts what comes back from rows a person may already open. Which rows they may open is still scope.ts.
import type { Me } from "./ctx.ts";
import type { Q, Row } from "./db.ts";

export type SchoolView = { full: boolean; fields: Set<string>; parts: Set<string>; depts: string[] };

const lit = (id: string) => `'${id.replace(/[^0-9a-f-]/gi, "")}'::uuid`;
const CONTACT = ["SALES", "FIN", "LOGI", "LND"], MONEY = ["SALES", "FIN"], ANY = ["SALES", "FIN", "LOGI", "LND", "TECH", "MKT", "HR"];
/** Fields of the school record that not every department receives. Everything else on it is basic. */
export const FIELDS: Record<string, string[]> = { contact_name: CONTACT, contact_role: CONTACT, phone: CONTACT, email: CONTACT, address: CONTACT, gstin: MONEY, renewal_on: MONEY, fee_range: ["SALES"] };
/** Sections of the school page. Rows inside a section are still limited by scopeSql, and `steps` and `delivery` to the department's own. */
export const PARTS: Record<string, string[]> = {
  deal: ["SALES", "FIN", "MKT"], visit: ["SALES"], quote: MONEY, proposals: MONEY, papers: MONEY, invoices: MONEY, contact: CONTACT,
  launch: ["SALES", "FIN", "LOGI", "LND", "TECH"], steps: ["SALES", "FIN", "LOGI", "LND", "TECH"], delivery: ANY, opsvisit: ANY, risk: ANY, issue: ANY,
  service: ["SALES", "LND", "TECH"], need: ["SALES", "LOGI", "LND"], session: ["LND"], feedback: ["SALES", "LND"], commitment: ["SALES", "LND"], health: ["SALES"], history: ["SALES"],
};

const top = (me: Me) => me.ceo || !!me.superAdmin;
const ops = (me: Me) => me.depts.includes("OPS") || me.heads.includes("OPS");
const inAny = (me: Me, depts: string[]) => depts.some((d) => me.depts.includes(d) || me.heads.includes(d));
/** The school's own sales owner or operations owner. */
const own = (me: Me, row?: Row) => !!row && (row.owner_id === me.id || row.cs_id === me.id);

export function schoolView(me: Me, row?: Row): SchoolView {
  const full = top(me) || ops(me) || own(me, row), typed = !!row && row.created_by === me.id && row.stage === "prospect";   // whoever added a prospect keeps seeing what they typed
  const pick = (t: Record<string, string[]>, all: boolean) => new Set(Object.keys(t).filter((k) => all || inAny(me, t[k])));
  return { full, fields: pick(FIELDS, full || typed), parts: pick(PARTS, full), depts: me.depts };
}
/** Hidden fields become null, and `hidden` names them. */
export function cutSchool(me: Me, row: Row): Row {
  const { fields } = schoolView(me, row), hidden = Object.keys(FIELDS).filter((f) => !fields.has(f));
  if (!hidden.length) return row;
  const out: Row = { ...row, hidden }; for (const f of hidden) if (f in out) out[f] = null;
  return out;
}
/** SQL for "this person may see this field on this school row", so a hidden value can't be searched, filtered or sorted by. */
export function fieldSql(me: Me, field: string, a = "r"): string {
  if (!FIELDS[field] || schoolView(me).fields.has(field)) return "true";
  const id = lit(me.id);
  return `(${a}.owner_id=${id} or ${a}.cs_id=${id} or (${a}.created_by=${id} and ${a}.stage='prospect'))`;
}

/** Every department's onboarding steps: Operations, Sales and the leadership. */
export const allSteps = (me: Me) => top(me) || ops(me) || inAny(me, ["SALES"]);
/** Which launch steps this person receives. `s` is the step's alias and `school` the SQL for its school's id. */
export function stepSql(me: Me, s: string, school: string): string {
  if (allSteps(me)) return "true";
  const id = lit(me.id), depts = [...new Set([...me.depts, ...me.heads])].filter((d) => d !== "MKT").map((d) => `'${d.replace(/[^A-Z]/g, "")}'`);
  return `(${s}.owner_id=${id}${depts.length ? ` or ${s}.dept in (${depts.join(",")})` : ""} or exists(select 1 from school sz where sz.id=${school} and (sz.owner_id=${id} or sz.cs_id=${id})))`;
}
/** The ids of a launch's steps this person receives. */
export const stepIds = async (q: Q, me: Me, launch: string): Promise<string[]> => (await q.q(`select s.id from launch_step s join launch l on l.id=s.launch_id where l.id=$1 and ${stepSql(me, "s", "l.school_id")}`, [launch])).map((r) => r.id as string);

/** Marketing follows where a deal came from and how far it got, not what was said or agreed about it. */
export const marketingOnly = (me: Me) => !top(me) && me.depts.includes("MKT") && !inAny(me, ["SALES", "FIN", "OPS"]);
/** Operations staff follow every deal and quotation, without the prices. */
export const noPrices = (me: Me) => !top(me) && me.depts.includes("OPS") && !me.heads.includes("OPS") && !inAny(me, ["SALES", "FIN"]);
const secrets = (me: Me, kind: string): string[] => {
  const out = new Set<string>();
  if (kind === "deal" && marketingOnly(me)) for (const f of ["value", "terms", "notes", "requirements", "lost_reason"]) out.add(f);
  if (noPrices(me)) for (const f of kind === "deal" ? ["value", "terms", "advance_pct"] : kind === "quote" ? ["total", "discount_pct", "terms"] : []) out.add(f);
  return [...out];
};
/** Deal and quotation fields this person doesn't receive, unless the record is theirs. */
export function cutSale(me: Me, kind: "deal" | "quote", row: Row): Row {
  const hidden = row.owner_id === me.id ? [] : secrets(me, kind);
  if (!hidden.length) return row;
  const out: Row = { ...row, hidden }; for (const f of hidden) if (f in out) out[f] = null;
  return out;
}
