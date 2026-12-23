// hq.skilido.com: the screens, a doorway to the HQ function, and the live connections (one per open screen, all kept in one place).
import { DurableObject } from "cloudflare:workers";
const hub = (env) => env.LIVE.get(env.LIVE.idFromName("hq"), { locationHint: "apac" });
async function backend(env, path, init) {
  const once = () => fetch(env.API + path, { ...init, redirect: "manual" }), read = !init.method || init.method === "GET"; let r = await once().catch((e) => { if (!read) throw e; return null; }); if (read && (!r || r.status >= 500)) { await new Promise((x) => setTimeout(x, 300)); r = await once(); }   // reading again is safe; a change is never sent twice
  if (r.headers.get("x-hq-live") !== "1") return { r };
  const { body, live } = await r.json(), h = new Headers(r.headers); h.delete("x-hq-live"); h.delete("content-length"); h.delete("content-encoding"); return { r: new Response(JSON.stringify(body), { status: r.status, headers: h }), live };
}
const ask = (req, env) => { const h = new Headers(); for (const k of ["accept", "content-type", "cookie", "x-hq", "user-agent"]) if (req.headers.get(k)) h.set(k, req.headers.get(k)); h.set("x-hq-relay", "1"); const from = req.headers.get("cf-connecting-ip"); if (env.RELAY_KEY && from) { h.set("x-hq-ip", from); h.set("x-hq-key", env.RELAY_KEY); } h.set("x-region", "ap-south-1"); return h; };
export default {
  async fetch(req, env, ctx) {
    const u = new URL(req.url); if (u.pathname !== "/api" && !u.pathname.startsWith("/api/")) return env.ASSETS.fetch(req); if (u.pathname === "/api/tick" || u.pathname === "/api/live-who") return Response.json({ error: "Not found." }, { status: 404 });
    if (u.pathname === "/api/live") { const { r } = await backend(env, "/api/live-who", { headers: ask(req, env) }); return r.ok ? hub(env).fetch("https://live/open", { method: "POST", body: await r.text(), signal: req.signal }) : new Response(r.body, r); }
    const { r, live } = await backend(env, u.pathname + u.search, { method: req.method, headers: ask(req, env), body: ["GET", "HEAD"].includes(req.method) ? undefined : req.body }); if (live) ctx.waitUntil(hub(env).send(live));
    const h = new Headers(r.headers); for (const k of [...h.keys()]) if (/^(x-sb-|sb-|x-served-by|x-deno|access-control-|server$|alt-svc$|cf-|strict-transport)/.test(k)) h.delete(k); h.set("Strict-Transport-Security", "max-age=31536000"); return new Response(r.body, { status: r.status, headers: h });
  },
  async scheduled(_e, env, ctx) { ctx.waitUntil((async () => { const { r, live } = await backend(env, "/api/tick", { method: "POST", headers: { "x-hq": "1", "x-hq-relay": "1", "x-region": "ap-south-1" } }); if (!r.ok) console.error("Timed jobs answered", r.status); if (live) await hub(env).send(live); })()); },
};
export class Live extends DurableObject {
  open = new Set();
  async fetch(req) {
    const who = await req.json(), { readable, writable } = new TransformStream(), w = writable.getWriter(), enc = new TextEncoder(), me = { id: who.id, deaf: new Set(who.deaf) }; let beat, end;
    const stop = () => { if (!this.open.delete(me)) return; clearInterval(beat); clearTimeout(end); w.close().catch(() => {}); }; me.say = (event, data) => w.write(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)).catch(stop);
    this.open.add(me); me.say("ready", {}); beat = setInterval(() => me.say("beat", {}), 20_000); end = setTimeout(stop, 15 * 60_000);   // the browser opens a new one, and is checked again
    req.signal?.addEventListener("abort", stop); return new Response(readable, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  }
  send(all) { for (const { topics, people, sends } of all) for (const me of this.open) { for (const s of sends) if (s.to.includes(me.id)) me.say("chat", s.data); const t = topics.filter((x) => !me.deaf.has(x)), you = people.includes(me.id); if (t.length || you) me.say("change", { topics: t, you }); } }
}
