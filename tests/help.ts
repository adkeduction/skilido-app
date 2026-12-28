// Shared set-up for the tests: an in-memory HQ with the real starting people, plus the ones the plan says are still to come.
import assert from "node:assert/strict";
import { migrate, openDb, type Db, type Row } from "../server/db.ts";
import { seedOrg } from "../server/org.ts";
import { makeApi } from "../server/api.ts";
import { startSession } from "../server/people.ts";
import { act, loadMe, type Ctx } from "../server/ctx.ts";
import { setClock } from "../server/util.ts";

/** Sets HQ's clock to the middle of a working day in India. */
export const day = (d: string) => setClock(() => Date.parse(`${d}T11:00:00+05:30`));
export const LAKH = 1_00_000_00;
export type Reply = { status: number; body: any };
export type Person = { id: string; cookie: string; try: (method: string, path: string, body?: any) => Promise<Reply>; get: (path: string) => Promise<any>; post: (path: string, body?: any) => Promise<any>; patch: (path: string, body?: any) => Promise<any> };
export type World = { db: Db; app: ReturnType<typeof makeApi>; who: Record<string, Person>; hq: <T>(f: (c: Ctx) => Promise<T>) => Promise<T>; id: (sql: string, p?: any[]) => Promise<string> };

export async function call(app: World["app"], method: string, path: string, body?: any, headers: Record<string, string> = {}): Promise<Reply & { res: Response }> {
  const res = await app.request(`/api${path}`, { method, headers: { "x-hq": "1", "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text(); let out: any = text; try { out = JSON.parse(text); } catch {}
  return { status: res.status, body: out, res };
}
export function client(app: World["app"], id: string, token: string): Person {
  // A sale moves from the pipeline with its follow-up, as the screen sends it. A test leaves it out by naming next_on itself.
  const full = (p: string, b: any) => (/^\/r\/deal\/[^/]+\/move$/.test(p) && b && !("next_on" in b) && !["won", "lost", "on_hold"].includes(b.to) ? { next_step: "Call back", next_on: "2099-01-05", next_time: "11:00", ...b } : b);
  const cookie = `hq=${token}`, go = async (m: string, p: string, raw?: any) => { const b = full(p, raw); const { status, body } = await call(app, m, p, b, { cookie }); return { status, body }; };
  const must = (m: string) => async (p: string, b?: any) => { const r = await go(m, p, b); assert.equal(r.status, 200, `${m} ${p} answered ${r.status}: ${JSON.stringify(r.body).slice(0, 300)}`); return r.body; };
  return { id, cookie, try: go, get: must("GET"), post: must("POST"), patch: must("PATCH") };
}
/** Heads for Operations (ops) and Logistics (stores), two sales fellows, and one staff member in each department that has none. */
export const STAFF: [string, string, string, string?][] = [["ops", "Omar Ops", "OPS", "head"], ["stores", "Stella Stores", "LOGI", "head"], ["fellow1", "Farah Fellow", "SALES"], ["fellow2", "Gopal Fellow", "SALES"], ["mkt", "Mira Marketing", "MKT"], ["opsstaff", "Ojas Operations", "OPS"], ["loader", "Lalit Loader", "LOGI"], ["clerk", "Firoz Clerk", "FIN"], ["hrstaff", "Hema Records", "HR"]];
export async function world(on = "2026-09-15", staff = STAFF): Promise<World> {
  day(on); const db = await openDb(); await migrate(db); await seedOrg(db); await db.q("insert into setting(key,value) values('no_attendance','[]'),('delivery_on','false')"); await db.q(`insert into setting(key,value) values('won_rules','{"agreement":false,"advance":false,"spotlight":false,"proposal":false}')`); const app = makeApi(db, { demo: false }), who: World["who"] = {};
  const sign = async (id: string) => client(app, id, await startSession(db, id));
  for (const p of await db.q("select id, username from person")) who[p.username] = await sign(p.id);
  for (const [username, name, dept, head] of staff) { const { id } = await who.dileep.post("/people", { username, name, depts: [dept] }); if (head) await who.dileep.post(`/heads/${dept}`, { person_id: id }); who[username] = await sign(id); }
  const ceo = who.dileep.id;
  return { db, app, who, hq: async (f) => act(db, (await loadMe(db, ceo))!, f, { sys: true }), id: async (sql, p = []) => (await db.one(sql, p))?.id };
}
/** A small PDF this person has just added: a supplier's bill, or the proof of a payment. */
export const pdf = async (w: World, by: Person, name = "bill.pdf") => { const r = await w.app.request(`/api/files?name=${name}`, { method: "POST", headers: { "x-hq": "1", cookie: by.cookie }, body: "%PDF-1.4\n%%EOF" }); assert.equal(r.status, 200); return ((await r.json()) as any).id as string; };
/** Attaches the supplier's document to a bill that has none, as Finance does before approving. */
export const billDoc = async (w: World, by: Person, id: string) => by.post(`/fin/bills/${id}/files`, { files: [await pdf(w, by)] });
export const product = (w: World, name = "LEAP") => w.id("select id from product where name=$1", [name]);
/** A school and an open deal, added by a salesperson through the API. */
export async function deal(w: World, by: string, name: string, o: Row = {}) {
  const s = await w.who[by].post("/r/school", { name, city: "Hyderabad", students: 100, ...o.school });
  const d = await w.who[by].post("/r/deal", { title: `${name} deal`, school_id: s.id, product_id: o.product || (await product(w)), students: 100, value: LAKH, ...o.deal });
  return { school: s.id as string, deal: d.id as string };
}
export const win = (w: World, by: string, id: string) => w.who[by].post(`/r/deal/${id}/move`, { to: "won" });
export const balance = async (w: World, code: string) => { const r = (await w.who.dileep.get("/fin/trial")).find((x: Row) => x.code === code); return r.debit - r.credit; };
export const balanced = async (w: World) => assert.deepEqual(await w.db.q("select journal_id from journal_line group by 1 having sum(debit)<>sum(credit)"), []);
/** A refusal: the request was understood and turned down, and HQ did not fall over. */
export const refused = (r: Reply, why = "") => assert.ok(r.status >= 400 && r.status < 500, `${why || "should be refused"}, but HQ answered ${r.status}: ${JSON.stringify(r.body).slice(0, 200)}`);
