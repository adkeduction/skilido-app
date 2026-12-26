// One unit of work: who is acting, the open transaction, and what changed (sent to open screens after commit).
import type { Db, Q, Row } from "./db.ts";
import { Fail, clockSet, now } from "./util.ts";
export type Me = { punches: boolean; id: string; name: string; username: string; title: string; depts: string[]; heads: string[]; ceo: boolean; admin: boolean; superAdmin?: boolean; reports: string[] };   // admin: the CEO and Super Admins. reports: for a head, the people in their department; for the CEO, everyone
export type Ctx = Q & { me: Me; sys: boolean; touched: Set<string>; people: Set<string>; sends: Send[]; sample: boolean };
/** Something to show at once on the open screens of some people, or on their phones. It leaves only after the change is saved. */
export type Send = { to: string[]; event: "chat" | "push" | "mail"; data: any };
type Listener = (topics: string[], people: string[], sends: Send[]) => void;
const listeners = new Set<Listener>();
export const listen = (f: Listener) => { listeners.add(f); return () => void listeners.delete(f); };
export async function act<T>(db: Db, me: Me, f: (c: Ctx) => Promise<T>, o: { sys?: boolean; sample?: boolean } = {}): Promise<T> {
  let c!: Ctx; const r = await db.tx(async (t) => { c = { ...t, me, sys: !!o.sys, touched: new Set(), people: new Set(), sends: [], sample: !!o.sample }; await c.q("select set_config('hq.actor',$1,true)", [o.sys ? "" : me.id]); if (clockSet()) await c.q("select set_config('hq.now',$1,true)", [now().toISOString()]); return f(c); })
    .catch((e: any) => { if (e?.code === "23505") throw new Fail(409, "That already exists."); if (e?.code === "23514") throw new Fail(400, "One of the values isn't allowed."); if (e?.code === "23503") throw new Fail(400, "A linked record no longer exists."); throw e; });
  if (c.touched.size || c.people.size || c.sends.length) for (const l of listeners) l([...c.touched], [...c.people], c.sends);
  return r;
}
/** Teams that neither punch in nor ask for leave. LEAD is the CEO. Changing the setting changes it, with no new release. */
export const noAttendance = async (q: Q): Promise<string[]> => (await setting<string[]>(q, "no_attendance")) ?? ["LEAD", "SALES", "MKT"];
export async function loadMe(q: Q, id: string): Promise<Me | null> {
  const p = await q.one("select id, name, username, title, depts, status, super_admin from person where id=$1", [id]); if (!p || p.status !== "active") return null;
  const heads = (await q.q("select code from department where head_id=$1", [id])).map((r) => r.code), all = heads.includes("LEAD") || p.super_admin, reports = all ? (await q.q("select id from person where id<>$1 and manager_id=(select head_id from department where code='LEAD')", [id])).map((r) => r.id) : heads.length ? (await q.q("select id from person p where status='active' and id<>$1 and depts && $2::text[] and not exists(select 1 from department where head_id=p.id)", [id, heads])).map((r) => r.id) : [];
  const own = [...new Set([...p.depts, ...heads])] as string[], off = await noAttendance(q), punches = !own.some((d) => off.includes(d));
  // A Super Admin has every portal, the CEO's included, to test and change HQ. What they do is recorded under their own name; the CEO stays the CEO.
  if (p.super_admin) { const every = (await q.q("select code from department")).map((r) => r.code as string); heads.push(...every.filter((d) => !heads.includes(d))); }
  const depts = [...new Set([...p.depts, ...heads])] as string[];
  return { punches, id: p.id, name: p.name, username: p.username, title: p.title, depts, heads, ceo: heads.includes("LEAD"), admin: heads.includes("LEAD") || p.super_admin, superAdmin: !!p.super_admin, reports };
}
/** Who looks after a person's daily work: their department head, or the CEO. Formally everyone reports to the CEO. */
export const leadOf = async (q: Q, person: string) => (await q.one("select lead_of($1) id", [person]))?.id as string;
export const ceoId = async (q: Q) => (await q.one("select head_id from department where code='LEAD'"))!.head_id as string;
/** The person responsible for a department. While a department has no head, its work goes to the CEO. */
export const headOf = async (q: Q, dept: string) => ((await q.one("select head_id from department where code=$1", [dept]))?.head_id as string) || ceoId(q);
export async function nextKey(q: Q, pre: string) { const r = await q.one("insert into counter(name,n) values($1,101) on conflict(name) do update set n=counter.n+1 returning n", [pre]); return `${pre}-${r!.n}`; }
export const audit = (c: Ctx, action: string, kind: string | null, id: string | null, label = "", detail: any = null) => c.q("insert into audit(actor_id,action,kind,record_id,label,detail) values($1,$2,$3,$4,$5,$6)", [c.sys ? null : c.me.id, action, kind, id, label, detail && JSON.stringify(detail)]);
export async function notify(c: Ctx, person: string | null | undefined, text: string, o: { detail?: string; href?: string; level?: "info" | "act" | "warn"; key?: string; self?: boolean } = {}) {
  if (!person || (person === c.me.id && !c.sys && !o.self)) return;
  await c.q("insert into notification(person_id,text,detail,href,level,dedupe) values($1,$2,$3,$4,$5,$6) on conflict(dedupe) do nothing returning id", [person, text, o.detail || "", o.href || "/", o.level || "info", o.key ? `${o.key}:${person}` : null]).then((r) => { if (r.length) c.sends.push({ to: [person], event: "push", data: { title: text, body: o.detail || "", href: o.href || "/" } }); }); c.people.add(person);
}
export async function setting<T = any>(q: Q, key: string): Promise<T> { return (await q.one("select value from setting where key=$1", [key]))?.value as T; }
export const names = async (q: Q, ids: string[]): Promise<Row> => Object.fromEntries((await q.q("select id, name from person where id = any($1::uuid[])", [ids])).map((r) => [r.id, r.name]));
