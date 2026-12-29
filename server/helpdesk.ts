// Help between departments, tracked in four steps (docs/REQUEST-ROUTING.md). It is a request of type 'help':
// waiting = Open, working = In progress, resolved, closed. 'rejected' is declined. History and notes are the audit trail.
import { audit, headOf, notify, type Ctx, type Me } from "./ctx.ts";
import type { Q, Row } from "./db.ts";
import { bad, denied, isId, missing, today } from "./util.ts";

const receiving = (me: Me, r: Row) => r.requester_id !== me.id && (me.ceo || me.heads.includes(r.for_dept) || r.assignee_id === me.id || r.approver_id === me.id);
/** Who may say it is done: the person who asked, or the head of their department (the CEO while it has none). Never the one who resolved it for them. */
const confirms = async (q: Q, me: Me, r: Row) => r.requester_id === me.id || (r.resolved_by !== me.id && !!r.from_dept && (await headOf(q, r.from_dept)) === me.id);
const sees = (me: Me, r: Row) => me.ceo || r.requester_id === me.id || r.assignee_id === me.id || (r.seen_as_approver as boolean) || me.depts.includes(r.for_dept) || me.heads.includes(r.from_dept);
const PICK = "select r.*, (select approver_id from request_step where request_id=r.id and decision is null order by seq limit 1) approver_id from request r where r.type='help'";

async function load(c: Ctx, id: string) {
  const r = isId(id) ? await c.one(`${PICK} and r.id=$1 for update of r`, [id]) : null;
  if (!r) throw missing();
  r.seen_as_approver = !!(await c.one("select 1 from request_step where request_id=$1 and approver_id=$2", [id, c.me.id]));
  if (!sees(c.me, r)) throw missing();
  return r;
}
const said = (v: unknown, need: string, field = "note") => { const s = String(v || "").trim().slice(0, 2000); if (need && s.length < 3) throw bad(need, field); return s; };
const log = async (c: Ctx, r: Row, action: string, note = "", more: Row = {}) => { await audit(c, action, "request", r.id, r.title, note || Object.keys(more).length ? { ...(note ? { note } : {}), ...more } : null); c.touched.add("request"); };
const tell = (c: Ctx, people: (string | null | undefined)[], text: string, o: { detail?: string; level?: "info" | "act" | "warn" } = {}) => Promise.all([...new Set(people)].map((p) => notify(c, p, text, { ...o, href: "/requests?show=team" })));
const receiver = (r: Row, f: boolean, why: string) => { if (!f) throw denied(why); };
const theirs = "The head of the receiving department, or whoever they give it to, does this.";

export async function assign(c: Ctx, id: string, b: Row) {
  const r = await load(c, id);
  receiver(r, r.requester_id !== c.me.id && (c.me.ceo || c.me.heads.includes(r.for_dept)), "The head of the receiving department gives it to someone.");
  if (!["waiting", "working"].includes(r.stage)) throw bad("It can't be given to someone now.");
  const p = isId(b.person_id) ? await c.one("select id, name from person where id=$1 and status='active' and $2=any(depts)", [b.person_id, r.for_dept]) : null;
  if (!p || p.id === r.requester_id) throw bad("Choose someone in that department.", "person_id");
  await c.q("update request set assignee_id=$2 where id=$1", [id, p.id]);
  if (r.stage === "waiting") await c.q("update request_step set approver_id=$2 where request_id=$1 and decision is null", [id, p.id]);   // it waits in their list now
  await log(c, r, "assigned", "", { to: p.name });
  await tell(c, [p.id], `Yours to handle: ${r.title}`, { detail: `Given to you by ${c.me.name}`, level: "act" });
}

/** Acknowledge (it is now in progress) or decline with a reason. */
export async function answer(c: Ctx, id: string, yes: boolean, note = "") {
  const r = await load(c, id);
  receiver(r, receiving(c.me, r), theirs);
  if (r.stage !== "waiting") throw bad("This has already been answered.");
  const why = said(note, yes ? "" : "Say why, so they know what to change.");
  await c.q("update request_step set decision=$2, note=$3, at=hq_now(), approver_id=$4 where request_id=$1 and decision is null", [id, yes ? "approved" : "rejected", why, c.me.id]);
  await c.q("update request set stage=$2, assignee_id=$3, decided_at=hq_now() where id=$1", [id, yes ? "working" : "rejected", yes ? r.assignee_id || c.me.id : r.assignee_id]);
  await log(c, r, yes ? "acknowledged" : "declined", why);
  await tell(c, [r.requester_id], `${yes ? "In progress" : "Declined"}: ${r.title}`, { detail: yes ? `${c.me.name} is on it` : why });
}

export async function resolve(c: Ctx, id: string, b: Row) {
  const r = await load(c, id);
  receiver(r, receiving(c.me, r), theirs);
  if (r.stage !== "working") throw bad(r.stage === "waiting" ? "Acknowledge it first." : "This isn't in progress.");
  const note = said(b.note, "Say what was done. The person who asked reads this.");
  await c.q("update request set stage='resolved', resolution=$2, resolved_at=hq_now(), resolved_by=$3, assignee_id=coalesce(assignee_id,$3) where id=$1", [id, note, c.me.id]);
  await log(c, r, "resolved", note);
  await tell(c, [r.requester_id], `Resolved, please confirm: ${r.title}`, { detail: note, level: "act" });
  if (r.from_dept) await tell(c, [await headOf(c, r.from_dept)], `Resolved: ${r.title}`, { detail: note });
}

/** The asking side closes it, or reopens it with a reason. */
export async function confirm(c: Ctx, id: string, yes: boolean, note = "") {
  const r = await load(c, id);
  if (!(await confirms(c, c.me, r))) throw denied("Whoever asked, or the head of their department, confirms this.");
  if (r.stage !== "resolved") throw bad("This isn't waiting to be confirmed.");
  const why = said(note, yes ? "" : "Say what still needs doing.");
  if (yes) await c.q("update request set stage='closed', closed_at=hq_now() where id=$1", [id]);
  else await c.q("update request set stage='working', resolved_at=null, resolved_by=null where id=$1", [id]);
  await log(c, r, yes ? "closed" : "reopened", why);
  await tell(c, [r.assignee_id, r.resolved_by, await headOf(c, r.for_dept)], `${yes ? "Closed" : "Reopened"}: ${r.title}`, { detail: why || `Confirmed by ${c.me.name}`, level: yes ? "info" : "act" });
}

export async function addNote(c: Ctx, id: string, b: Row) {
  const r = await load(c, id);
  const mine = receiving(c.me, r), asked = r.requester_id === c.me.id || (r.from_dept && (await headOf(c, r.from_dept)) === c.me.id);
  if (!mine && !asked) throw denied("The two sides of this request add notes.");
  const note = said(b.note, "Write the note first.");
  await log(c, r, "added a note", note);
  const other = mine && !asked ? [r.requester_id] : [r.assignee_id || r.approver_id || (await headOf(c, r.for_dept))];
  await tell(c, other, `Note on: ${r.title}`, { detail: note });
}

const ORDER = "array_position(array['waiting','working','resolved','closed','rejected','withdrawn'], r.stage)";
/** The two queues: what has come in, and what was asked for. With a department it is that department's portal; without, it is the person's own. */
export async function desk(q: Q, me: Me, dept?: string) {
  if (dept && !me.ceo && !me.depts.includes(dept)) throw denied("This is for that department.");
  const rows = await q.q(`select r.*, p.name who, a.name assignee, (select approver_id from request_step where request_id=r.id and decision is null order by seq limit 1) approver_id,
      exists(select 1 from request_step s where s.request_id=r.id and s.approver_id=$1) seen_as_approver
    from request r join person p on p.id=r.requester_id left join person a on a.id=r.assignee_id
    where r.type='help' and ($2::text is null or r.for_dept=$2 or r.from_dept=$2) and (r.stage in ('waiting','working','resolved') or coalesce(r.closed_at, r.decided_at, r.created_at)>$6::date-90)
      and ($3::boolean or r.requester_id=$1 or r.assignee_id=$1 or r.for_dept=any($4::text[]) or r.from_dept=any($5::text[]) or exists(select 1 from request_step s where s.request_id=r.id and s.approver_id=$1))
    order by ${ORDER}, r.created_at desc limit 200`, [me.id, dept || null, me.ceo, me.depts, me.heads, today()]);
  const ids = rows.map((r) => r.id);
  const trail = ids.length ? await q.q("select a.record_id, a.at, a.action, a.detail, p.name by from audit a left join person p on p.id=a.actor_id where a.kind='request' and a.record_id=any($1::uuid[]) order by a.id", [ids]) : [];
  const names = Object.fromEntries((await q.q("select code, name, head_id from department")).map((d) => [d.code, d]));
  const staff = await q.q("select id, name, depts from person where status='active' order by name");
  const view = async (r: Row) => {
    const act = receiving(me, r), lead = r.requester_id !== me.id && (me.ceo || me.heads.includes(r.for_dept));
    return {
      id: r.id, key: r.key, title: r.title, detail: r.detail, stage: r.stage, who: r.who, assignee: r.assignee, assignee_id: r.assignee_id, resolution: r.resolution,
      for_dept: r.for_dept, to: names[r.for_dept]?.name || r.for_dept, from: names[r.from_dept]?.name || null, created_at: r.created_at,
      history: trail.filter((x) => x.record_id === r.id).map((x) => ({ at: x.at, action: x.action, by: x.by, note: x.detail?.note || "", to: x.detail?.to || "" })),
      can: { assign: lead && ["waiting", "working"].includes(r.stage), answer: act && r.stage === "waiting", resolve: act && r.stage === "working", confirm: r.stage === "resolved" && (await confirms(q, me, r)), note: act || r.requester_id === me.id || names[r.from_dept]?.head_id === me.id },
      people: lead ? staff.filter((p) => p.depts.includes(r.for_dept) && p.id !== r.requester_id).map((p) => [p.id, p.name]) : [],
    };
  };
  const inbound = (r: Row) => (dept ? r.for_dept === dept : r.requester_id !== me.id && (me.ceo || me.depts.includes(r.for_dept) || r.assignee_id === me.id || r.seen_as_approver));
  const outbound = (r: Row) => (dept ? r.from_dept === dept : r.requester_id === me.id || me.heads.includes(r.from_dept));
  return {
    incoming: await Promise.all(rows.filter((r) => sees(me, r) && inbound(r)).map(view)),
    outgoing: await Promise.all(rows.filter((r) => sees(me, r) && outbound(r)).map(view)),
  };
}

/** What waits on this person to close: help they asked for that is marked resolved. Shown beside the other decisions. */
export const toConfirm = async (q: Q, me: Me): Promise<Row[]> => (await q.q("select r.id, r.title, r.resolution, r.resolved_at, d.name dept from request r left join department d on d.code=r.for_dept where r.type='help' and r.stage='resolved' and r.requester_id=$1 order by r.resolved_at", [me.id]))
  .map((r) => ({ from: "request", id: r.id, title: r.title, who: r.dept, detail: r.resolution, type: "help", at: r.resolved_at, act: `/help/${r.id}/confirm`, yes: "Confirm closed", no: "Reopen", ask: "What still needs doing", said: ["Closed", "Reopened"] }));

type Get = (path: string, f: (me: Me, c: any) => Promise<any>) => any; type Post = (path: string, f: (x: Ctx, b: Row, c: any) => Promise<any>) => any;
export function helpRoutes(db: Q, get: Get, post: Post) {
  const id = (c: any) => String(c.req.param("id")).toLowerCase();
  get("/help", (me, c) => desk(db, me, c.req.query("dept") || undefined));
  post("/help/:id/assign", (x, b, c) => assign(x, id(c), b));
  post("/help/:id/answer", (x, b, c) => answer(x, id(c), b.yes === true, String(b.note || "")));
  post("/help/:id/resolve", (x, b, c) => resolve(x, id(c), b));
  post("/help/:id/confirm", (x, b, c) => confirm(x, id(c), b.yes === true, String(b.note || "")));
  post("/help/:id/note", (x, b, c) => addNote(x, id(c), b));
}
