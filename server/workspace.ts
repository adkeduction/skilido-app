// HQ's door into the Sales Workspace. The `sales` function stays the only owner of the rules, the tables and the files:
// HQ says who is asking, signs the request, and passes the answer on. Nothing is copied or saved here.
import { createHash, createHmac } from "node:crypto";
import type { Db } from "./db.ts";
import type { Me } from "./ctx.ts";
import { setting } from "./ctx.ts";

export type WsOpts = { demo?: boolean; base?: string; key?: string; call?: (url: string, init: RequestInit) => Promise<Response> };
export const FILES_ORIGIN = "https://skilido-sales-files.icons-family-club-web.workers.dev";

const DEPTS = ["SALES", "MKT", "OPS", "LND", "LOGI", "TECH", "FIN", "HR"];
const SOON = "Files will appear here once the workspace is connected.", DOWN = "Files can't be reached right now.";
/** Everything HQ may ask for. The sales function keeps the same list and checks it again. */
const ROUTES = new Set([...["home", "folder", "node", "search", "recent", "favourites", "books", "notices", "pdf", "media", "cover"].map((x) => `GET /${x}`), ...["fav", "seen", "download", "print", "share", "signal", "describe", "upload/start", "upload/finish"].map((x) => `POST /${x}`),
  ...["tree", "perm", "versions", "events"].map((x) => `GET /admin/${x}`), ...["folder", "rename", "meta", "move", "status", "delete", "restore", "purge", "perm", "cover", "version/restore"].map((x) => `POST /admin/${x}`)]);

/** `x-sw-hq`: the request written out as JSON, and a keyed signature of that text. */
export function signHq(secret: string, who: { id: string; email: string; name: string; depts: string[]; admin: boolean }, method: string, path: string, body = "", exp = Date.now() + 30_000) {
  const text = Buffer.from(JSON.stringify({ v: 1, id: who.id, email: who.email, name: who.name, depts: who.depts, admin: who.admin, m: method, p: path, b: createHash("sha256").update(body).digest("hex"), exp })).toString("base64url");
  return `${text}.${createHmac("sha256", createHash("sha256").update("sk-hq-door-v1:" + secret).digest()).update(text).digest("hex")}`;
}

/** The mock on this computer hands out links without a host; they belong to it, not to HQ. */
const absolute = (v: any, base: string): any => Array.isArray(v) ? v.map((x) => absolute(x, base)) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === "url" && typeof x === "string" && x.startsWith("/") ? new URL(x, base).href : absolute(x, base)])) : v;

export function workspaceRoutes(db: Db, app: any, o: WsOpts = {}) {
  // read at the time of asking, so a new setting or a test's stand-in applies at once
  const base = () => (o.base || process.env.HQ_WS_URL || (process.env.SUPABASE_URL ? `${process.env.SUPABASE_URL}/functions/v1/sales` : "")).replace(/\/$/, "");
  const key = () => o.key || process.env.HQ_WS_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  const call = o.call || ((url: string, init: RequestInit) => fetch(url, init));

  /** Who is asking, or why this screen may not reach the workspace at all. */
  async function person(c: any): Promise<{ no: string; status: number } | { who: Parameters<typeof signHq>[1] }> {
    const me = (c.get("real") || c.get("me")) as Me;
    if (o.demo || (await setting(db, "sample_only")) === true) return { no: "Files aren't connected in the sample workspace.", status: 403 };
    const email = String((await db.one("select email from person where id=$1", [me.id]))?.email || "").trim().toLowerCase();
    if (!email.endsWith("@skilido.com")) return { no: "Ask HR to add your Skilido email to your record.", status: 403 };
    if (!base() || !key()) return { no: SOON, status: 503 };
    return { who: { id: me.id, email, name: me.name, depts: me.depts.filter((d) => DEPTS.includes(d)), admin: me.admin } };
  }

  async function ask(c: any, who: Parameters<typeof signHq>[1], method: string, path: string, body?: string) {
    const headers: Record<string, string> = { "x-sw-hq": signHq(key(), who, method, path, body), "user-agent": (c.req.header("user-agent") || "HQ").slice(0, 160) };
    if (body !== undefined) headers["content-type"] = "application/json";
    return call(base() + path, { method, headers, body, signal: AbortSignal.timeout(25_000) });
  }

  app.get("/ws/state", async (c: any) => {
    const me = (c.get("real") || c.get("me")) as Me, p = await person(c), say = (on: boolean, reason = "", email = "") => c.json({ on, reason, ...(c.get("real") ? { viewing: (c.get("me") as Me).name } : {}), admin: me.admin && !c.get("real"), depts: (c.get("me") as Me).depts.filter((d) => DEPTS.includes(d)), email });
    if ("no" in p) return say(false, p.no);
    try {
      const r = await ask(c, p.who, "GET", "/hq/ping");
      if (r.ok && (await r.json().catch(() => null))?.ok) return say(true, "", p.who.email);
      // an older function doesn't know the door and answers like any stranger's call
      return say(false, r.status >= 500 ? DOWN : SOON);
    } catch (e) { console.error("Workspace:", (e as Error).message); return say(false, DOWN); }
  });

  app.all("/ws/*", async (c: any) => {
    const url = new URL(c.req.url), sub = url.pathname.replace(/^.*?\/ws(?=\/)/, ""), method = c.req.method;
    if (!ROUTES.has(`${method} ${sub}`)) return c.json({ error: "Not found." }, 404);
    // only head office adds or changes files
    if (/^\/(admin\/|upload\/|describe$)/.test(sub) && !((c.get("real") || c.get("me")) as Me).admin) return c.json({ error: "Administrators only." }, 403);
    const p = await person(c); if ("no" in p) return c.json({ error: p.no }, p.status);
    let r: Response;
    try { r = await ask(c, p.who, method, sub + url.search, method === "POST" ? await c.req.text() : undefined); }
    catch (e) { console.error("Workspace:", (e as Error).message); return c.json({ error: DOWN }, 502); }
    const type = r.headers.get("content-type") || "";
    if (r.ok && !type.startsWith("application/json")) {   // a page of a PDF, a picture or a cover: passed straight through, never kept
      const h = new Headers({ "content-type": type || "application/octet-stream", "cache-control": "no-store", "content-disposition": "inline", "x-content-type-options": "nosniff" });
      r.headers.forEach((v, k) => { if (k.startsWith("x-sw-")) h.set(k, v); });
      return new Response(r.body, { status: 200, headers: h });
    }
    const j: any = await r.json().catch(() => null);
    // a refused signature is HQ's own trouble, not the person being signed out of HQ
    if (!j || r.status === 401 || r.status >= 500) return c.json({ error: DOWN }, 502);
    if (!r.ok) return c.json({ error: j.message || (j.error === "not_found" ? "We couldn't find that." : j.error) || DOWN, code: j.error }, r.status as any);
    return c.json(absolute(j, base()));
  });
}
