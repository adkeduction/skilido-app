// Database access. Locally: PGlite (real PostgreSQL, embedded). Hosted: any PostgreSQL through DATABASE_URL. Same SQL for both.
import pg from "pg";
import { readdirSync, readFileSync, mkdirSync } from "node:fs";
import path from "node:path";

export type Row = Record<string, any>;
export interface Q { q(sql: string, p?: any[]): Promise<Row[]>; one(sql: string, p?: any[]): Promise<Row | undefined> }
export interface Db extends Q { /** Embedded database only: a full copy as a .tar.gz. */ copy?(): Promise<Buffer>; tx<T>(f: (t: Q) => Promise<T>): Promise<T>; exec(sql: string): Promise<void>; close(): Promise<void> }
const num = (v: string) => Number(v), same = (v: string) => v;
const wrap = (run: (s: string, p: any[]) => Promise<{ rows: Row[] }>): Q => ({ q: async (s, p = []) => (await run(s, p)).rows, one: async (s, p = []) => (await run(s, p)).rows[0] });

/** A database on another computer is reached only over a checked, encrypted connection. */
export function checkUrl(url: string) { const u = new URL(url), host = u.searchParams.get("host") || u.hostname; if (["localhost", "127.0.0.1", "[::1]"].includes(host) || host.startsWith("/")) return; if (u.searchParams.get("sslmode") !== "verify-full") throw new Error("DATABASE_URL must end with sslmode=verify-full, so the connection to the database is encrypted and checked. If your provider gives a certificate file, add sslrootcert=<its path> too."); }
export async function openDb(opts: { dir?: string; url?: string; from?: Blob; /** Hosted inside the database provider, where the connection is made for us. */ inside?: pg.PoolConfig } = {}): Promise<Db> {
  let db: Db;
  if (opts.url || opts.inside) {
    if (opts.url) checkUrl(opts.url);
    for (const t of [20, 1700]) pg.types.setTypeParser(t, num); pg.types.setTypeParser(1082, same);
    const pool = new pg.Pool({ connectionString: opts.url, max: Number(process.env.DB_POOL || 10), ...opts.inside }); pool.on("error", (e) => console.error("Database connection lost, reconnecting:", e.message));
    db = { ...wrap((s, p) => pool.query(s, p)), exec: async (s) => void (await pool.query(s)), close: () => pool.end(),
      tx: async (f) => { const c = await pool.connect(); let gone: Error | undefined; const lost = (e: Error) => { gone = e; console.error("Database connection lost during a change, which was undone:", e.message); }; c.on("error", lost); try { await c.query("begin"); const r = await f(wrap((s, p) => c.query(s, p))); await c.query("commit"); return r; } catch (e) { await c.query("rollback").catch(() => {}); throw e; } finally { c.off("error", lost); c.release(gone); } } };
  } else {
    if (opts.dir) mkdirSync(opts.dir, { recursive: true });
    const { PGlite } = await import("@electric-sql/pglite"), lite = await PGlite.create({ dataDir: opts.dir, loadDataDir: opts.from, parsers: { 20: num, 1700: num, 1082: same } });
    db = { ...wrap((s, p) => lite.query(s, p) as any), exec: async (s) => void (await lite.exec(s)), close: () => lite.close(), copy: async () => Buffer.from(await (await lite.dumpDataDir("gzip")).arrayBuffer()), tx: (f) => lite.transaction((t) => f(wrap((s, p) => t.query(s, p) as any))) as any };
  }
  return db;
}
/** Applies db/*.sql in order, each once, each in its own transaction. */
export async function migrate(db: Db) {
  await db.exec("create table if not exists migration(name text primary key, at timestamptz not null default now())");
  const dir = path.join(import.meta.dirname, "../db"), done = new Set((await db.q("select name from migration")).map((r) => r.name));
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) if (!done.has(f)) await db.exec(`begin;\n${readFileSync(path.join(dir, f), "utf8")}\ninsert into migration(name) values('${f}');\ncommit;`);
}
