// hq.skilido.com: the screens, a doorway to the HQ function, and the live connections (one per open screen, all kept in one place).
import { DurableObject } from "cloudflare:workers";
const hub = (env) => env.LIVE.get(env.LIVE.idFromName("hq"), { locationHint: "apac" });
async function backend(env, path, init) {
  const once = () => fetch(env.API + path, { ...init, redirect: "manual" }), read = !init.method || init.method === "GET"; let r = await once().catch((e) => { if (!read) throw e; return null; }); if (read && (!r || r.status >= 500)) { await new Promise((x) => setTimeout(x, 300)); r = await once(); }   // reading again is safe; a change is never sent twice
  if (r.headers.get("x-hq-live") !== "1") return { r };
  const { body, live } = await r.json(), h = new Headers(r.headers); h.delete("x-hq-live"); h.delete("content-length"); h.delete("content-encoding"); return { r: new Response(JSON.stringify(body), { status: r.status, headers: h }), live };
}
const ask = (req, env) => { const h = new Headers(); for (const k of ["accept", "content-type", "cookie", "x-hq", "user-agent"]) if (req.headers.get(k)) h.set(k, req.headers.get(k)); h.set("x-hq-relay", "1"); const from = req.headers.get("cf-connecting-ip"); if (env.RELAY_KEY) { h.set("x-hq-key", env.RELAY_KEY); if (from) h.set("x-hq-ip", from); } h.set("x-region", "ap-south-1"); return h; };
/** The test HQ asks for a passcode before anything is shown. With no passcode set it stays shut. The live HQ has no gate. */
async function gate(req, env) {
  if (!env.GATE) return null;
  if (!env.PASSCODE) return new Response("The test HQ is not set up yet.", { status: 503 });
  // once the passcode has been given, the device is remembered for a year and is not asked again
  const pass = "__Host-gate=" + [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("gate:" + env.PASSCODE)))].map((x) => x.toString(16).padStart(2, "0")).join("");
  if ((req.headers.get("cookie") || "").split("; ").includes(pass)) return null;
  const given = (req.headers.get("authorization") || "").replace(/^Basic /, ""), hash = (s) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  let typed = ""; try { typed = atob(given).split(":").slice(1).join(":"); } catch {}
  const [a, b] = await Promise.all([hash(typed), hash(env.PASSCODE)]); if (typed && crypto.subtle.timingSafeEqual(a, b)) return req.method === "GET" && (req.headers.get("accept") || "").includes("text/html") ? new Response(null, { status: 302, headers: { Location: req.url, "Set-Cookie": pass + "; Path=/; Max-Age=31536000; Secure; HttpOnly; SameSite=Lax", "Cache-Control": "no-store" } }) : null;
  if (typed && env.SIGNIN && !(await env.SIGNIN.limit({ key: "gate:" + (req.headers.get("cf-connecting-ip") || "?") })).success) return new Response("Too many tries. Wait a minute.", { status: 429 });
  return new Response("Passcode needed.", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="Skilido HQ test", charset="UTF-8"', "Cache-Control": "no-store" } });
}
/** Sealed files in R2. Only the HQ function, which holds the shared key, can reach them. */
async function files(req, env, key) {
  const no = (status) => new Response(null, { status }); if (!env.FILES || !env.RELAY_KEY || req.headers.get("x-hq-key") !== env.RELAY_KEY || !/^[0-9a-f-]{36}$/.test(key)) return no(404);
  if (req.method === "PUT") { await env.FILES.put(key, req.body); return no(204); }
  if (req.method === "DELETE") { await env.FILES.delete(key); return no(204); }
  const f = req.method === "GET" && (await env.FILES.get(key)); return f ? new Response(f.body, { headers: { "Cache-Control": "no-store" } }) : no(404);
}
/** A link pasted into LinkedIn or WhatsApp is read by a robot that runs no scripts, so the job's name and summary are written into the page here. */
async function applyPage(req, env, u) {
  const page = await env.ASSETS.fetch(req), token = u.pathname.slice(7); if (req.method !== "GET" || !/^[A-Za-z0-9_-]{20,64}$/.test(token)) return page;
  const r = await fetch(env.API + "/api/apply/" + token, { headers: ask(req, env) }).catch(() => null), o = r?.ok ? await r.json().catch(() => null) : null; if (!o) return page;
  const title = `We're hiring: ${o.title}`, about = [[o.location, o.job_type, o.experience && `${o.experience} experience`].filter(Boolean).join(", "), String(o.description || "").replace(/\s+/g, " ").trim()].filter(Boolean).join(". ").slice(0, 200) || "Apply to work at Skilido.";
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]), url = u.origin + u.pathname, image = u.origin + "/og-hiring.png";
  const tags = [["og:type", "website"], ["og:site_name", "Skilido"], ["og:title", title], ["og:description", about], ["og:url", url], ["og:image", image], ["og:image:width", "1200"], ["og:image:height", "627"]].map(([k, v]) => `<meta property="${k}" content="${esc(v)}">`).join("") + `<meta name="description" content="${esc(about)}"><meta name="twitter:card" content="summary_large_image">`;
  const out = new HTMLRewriter().on("title", { element: (e) => e.setInnerContent(`${o.title}, Skilido`) }).on("head", { element: (e) => e.append(tags, { html: true }) }).transform(page);
  const h = new Headers(out.headers); h.delete("etag"); h.set("Cache-Control", "no-cache"); return new Response(out.body, { status: out.status, headers: h });
}
export default {
  async fetch(req, env, ctx) {
    const u = new URL(req.url); if (u.pathname.startsWith("/_files/")) return files(req, env, u.pathname.slice(8));
    const shut = await gate(req, env); if (shut) return shut;
    if (u.pathname.startsWith("/apply/")) return applyPage(req, env, u);
    // While a release rolls out, a server may not have a new file yet. The home page must never be saved in its place, or that browser stays broken.
    if (/^\/(static|assets)\//.test(u.pathname)) { const f = await env.ASSETS.fetch(req); return (f.headers.get("content-type") || "").startsWith("text/html") ? new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } }) : f; }
    if (/^\/api\/(signin|login|join)/.test(u.pathname) && env.SIGNIN && !(await env.SIGNIN.limit({ key: req.headers.get("cf-connecting-ip") || "?" })).success) return Response.json({ error: "Too many tries. Wait a minute." }, { status: 429 });
    if (u.pathname !== "/api" && !u.pathname.startsWith("/api/")) return env.ASSETS.fetch(req); if (u.pathname === "/api/tick" || u.pathname === "/api/live-who" || u.pathname === "/api/mirror") return Response.json({ error: "Not found." }, { status: 404 });
    if (u.pathname === "/api/live") { const { r } = await backend(env, "/api/live-who", { headers: ask(req, env) }); return r.ok ? hub(env).fetch("https://live/open", { method: "POST", body: await r.text(), signal: req.signal }) : new Response(r.body, r); }
    const { r, live } = await backend(env, u.pathname + u.search, { method: req.method, headers: ask(req, env), body: ["GET", "HEAD"].includes(req.method) ? undefined : req.body }); if (live) ctx.waitUntil(hub(env).send(live));
    const h = new Headers(r.headers); for (const k of [...h.keys()]) if (/^(x-sb-|sb-|x-served-by|x-deno|access-control-|server$|alt-svc$|cf-|strict-transport)/.test(k)) h.delete(k); h.set("Strict-Transport-Security", "max-age=31536000"); return new Response(r.body, { status: r.status, headers: h });
  },
  async scheduled(_e, env, ctx) { ctx.waitUntil((async () => { const { r, live } = await backend(env, "/api/tick", { method: "POST", headers: { "x-hq": "1", "x-hq-relay": "1", "x-region": "ap-south-1", "x-hq-key": env.RELAY_KEY || "" } }); if (!r.ok) console.error("Timed jobs answered", r.status); if (live) await hub(env).send(live); })()); },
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
