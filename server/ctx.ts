// One unit of work: who is acting, the open transaction, and what changed (sent to open screens after commit).
import type { Db, Q, Row } from "./db.ts";
import { Fail, clockSet, now } from "./util.ts";
export type Me = { punches: boolean; id: string; name: string; username: string; title: string; depts: string[]; heads: string[]; ceo: boolean; admin: boolean; superAdmin?: boolean; reports: string[]; by?: { id: string; name: string } };   // by: the Super Admin really at the keyboard, acting on this person's screens   // admin: the CEO and Super Admins. reports: for a head, the people in their department; for the CEO, everyone
export type Ctx = Q & { me: Me; sys: boolean; touched: Set<string>; people: Set<string>; sends: Send[]; sample: boolean };
/** Something to show at once on the open screens of some people, or on their phones. It leaves only after the change is saved. */
export type Send = { to: string[]; event: "chat" | "push" | "mail"; data: any };
type Listener = (topics: string[], people: string[], sends: Send[]) => void;
const listeners = new Set<Listener>();
export const listen = (f: Listener) => { listeners.add(f); return () => void listeners.delete(f); };
export async function act<T>(db: Db, me: Me, f: (c: Ctx) => Promise<T>, o: { sys?: boolean; sample?: boolean } = {}): Promise<T> {
  let c!: Ctx; const r = await db.tx(async (t) => { c = { ...t, me, sys: !!o.sys, touched: new Set(), people: new Set(), sends: [], sample: !!o.sample }; await c.q("select set_config('hq.actor',$1,true)", [o.sys ? "" : me.by?.id ?? me.id]); if (clockSet()) await c.q("select set_config('hq.now',$1,true)", [now().toISOString()]); return f(c); })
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
export const audit = (c: Ctx, action: string, kind: string | null, id: string | null, label = "", detail: any = null) => c.q("insert into audit(actor_id,action,kind,record_id,label,detail) values($1,$2,$3,$4,$5,$6)", [c.sys ? null : c.me.by?.id ?? c.me.id, action, kind, id, label, (detail || c.me.by) && JSON.stringify(c.me.by ? { ...detail, as: c.me.name } : detail)]);
/* ───────── which alerts reach a phone or computer. The notification itself is always written; these choices only hold back the alert. */
export const CATEGORIES = ["approval", "due", "team", "chat", "reminder", "announcement", "dept"] as const;
export type Category = (typeof CATEGORIES)[number];
export type Pref = { alerts?: { off?: string[]; quiet?: { from: string; to: string } | null }; dept?: { off?: string[]; home?: string } };
type Said = { text: string; href: string; level: string; key: string };
const at = (re: RegExp, words?: RegExp) => (x: Said) => re.test(x.href) && (!words || words.test(x.text));
/** A department's own subjects. Each one matches notices HQ already sends. */
export const TOPICS: Record<string, [id: string, label: string, is: (x: Said) => boolean][]> = {
  SALES: [["followups", "Follow-ups due", (x) => /^\?r=(deal|visit|lead):/.test(x.href) && (/^(due|quiet):/.test(x.key) || /^(Due |No next step)/.test(x.text))], ["leads", "New leads and deals", at(/^\?r=(lead|deal):/, /^(Lead|Deal) (for you|is now yours)/)]],
  MKT: [["posts", "Posts due", at(/^\?r=post:/)], ["creative", "Creative requests", at(/^\?r=creative:/)]],
  OPS: [["late", "Late steps", at(/^\?r=launch:/, /late|held up|^Due (today|tomorrow)/i)], ["critical", "Critical and open issues", at(/^\?r=issue:/, /^(Critical:|Issue left open|Issue still open)/)]],
  LOGI: [["stock", "Low stock", at(/^\/w\/LOGI\//, /^Reorder /)], ["deliveries", "Deliveries due", at(/^(\?r=need:|\/delivery)/, /^(Due |\d+ days late|Did it arrive)/)]],
  LND: [["reviews", "Content to review", at(/^\?r=content:/, /^Please review/)], ["trainings", "Trainings", at(/^\?r=session:/)]],
  TECH: [["critical", "Critical issues", at(/^\?r=issue:/, /^Critical:/)], ["incidents", "Incidents", at(/^\?r=incident:/)]],
  FIN: [["bills", "Bills due", at(/^\/w\/FIN\/bills/, /^Bill (due|past)/)], ["late", "Late payments", at(/^\/w\/FIN\/invoices/, /late|past its due date/)]],
  HR: [["candidates", "Candidates and interviews", at(/^\/w\/HR\/(candidate|interview)/)], ["documents", "Expiring documents", (x) => /(expires on|has expired)/.test(x.text)]],
};
/** Which choice governs a notice. `topic` is set when it is one of the person's own department subjects. */
export function categoryOf(x: Said, depts: string[] = []): { cat: Category; topic?: string } {
  if (x.href.startsWith("/announcements")) return { cat: "announcement" };
  if (x.href.startsWith("/chat") && x.href !== "/chat/safety") return { cat: "chat" };
  if (/^(Approve\b|To decide|Still waiting for you|Also needs you|Clear for packing|Asked again|KPI target proposed)|\bto approve\b/i.test(x.text) || (x.href === "/requests" && x.level === "act" && !/paid|sent back/i.test(x.text))) return { cat: "approval" };
  if (/^(reminder|routine):/.test(x.key)) return { cat: "reminder" };
  for (const d of depts) for (const [id, , is] of TOPICS[d] || []) if (is(x)) return { cat: "dept", topic: `${d}.${id}` };
  return { cat: /^(Due |Bill due|Bill past)|\blate\b|overdue|past due|expires|expired/i.test(x.text) ? "due" : "team" };
}
const clockNow = () => new Date(now().getTime() + 330 * 60_000).toISOString().slice(11, 16);
/** Approvals waiting for the person, and announcements they must confirm (`must`), always alert. */
export function mayAlert(pref: Pref | null | undefined, category: Category, time = clockNow(), o: { topic?: string; must?: boolean } = {}) {
  if (!pref || category === "approval" || o.must) return true;
  if (pref.alerts?.off?.includes(category) || (o.topic && pref.dept?.off?.includes(o.topic))) return false;
  const q = pref.alerts?.quiet; if (!q?.from || !q.to) return true;
  return !(q.from < q.to ? time >= q.from && time < q.to : time >= q.from || time < q.to);   // quiet hours may run over midnight
}
/** Whether this notice should also reach their devices. */
async function alerts(q: Q, person: string, x: Said, cat?: Category) {
  const p = await q.one("select f.alerts, f.dept, x.depts || array(select code from department where head_id=x.id) depts from person_pref f join person x on x.id=f.person_id where f.person_id=$1", [person]); if (!p) return true;
  const found = cat ? { cat } : categoryOf(x, [...new Set<string>(p.depts)]), id = found.cat === "announcement" ? x.href.split("/")[2] : null;
  const must = !!id && /^[0-9a-f-]{36}$/i.test(id) && !!(await q.one("select 1 from announcement where id=$1 and needs_ack", [id]));
  return mayAlert(p as Pref, found.cat, clockNow(), { topic: (found as { topic?: string }).topic, must });
}
export async function notify(c: Ctx, person: string | null | undefined, text: string, o: { detail?: string; href?: string; level?: "info" | "act" | "warn"; key?: string; self?: boolean; cat?: Category } = {}) {
  if (!person || (person === c.me.id && !c.sys && !o.self)) return;
  await c.q("insert into notification(person_id,text,detail,href,level,dedupe) values($1,$2,$3,$4,$5,$6) on conflict(dedupe) do nothing returning id", [person, text, o.detail || "", o.href || "/", o.level || "info", o.key ? `${o.key}:${person}` : null]).then(async (r) => { if (r.length && (await alerts(c, person, { text, href: o.href || "/", level: o.level || "info", key: o.key || "" }, o.cat))) c.sends.push({ to: [person], event: "push", data: { title: text, body: o.detail || "", href: o.href || "/" } }); }); c.people.add(person);
}
export async function setting<T = any>(q: Q, key: string): Promise<T> { return (await q.one("select value from setting where key=$1", [key]))?.value as T; }
export const names = async (q: Q, ids: string[]): Promise<Row> => Object.fromEntries((await q.q("select id, name from person where id = any($1::uuid[])", [ids])).map((r) => [r.id, r.name]));
