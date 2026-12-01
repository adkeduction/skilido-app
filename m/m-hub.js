/* Skilido One · phone app client for FLY, FLY Bazaar and Icons Family Club data (the hub).
 * m.js wires it: D.hub = await SkilidoHub.load(ctx); ctx.hubAct = SkilidoHub.act; and reloads D.hub on refresh.
 * Same-origin routes (staging/hub.mjs now; supabase/functions/hub once approved), authorised by the learn token.
 * load() returns null when nobody is signed in to the learn service, so the sample family keeps its demo look. */
(() => {
  "use strict";
  const token = () => { try { return localStorage.getItem("skilido.lt") || sessionStorage.getItem("skilido.lt") || ""; } catch { return ""; } };
  // production: set window.SKILIDO_HUB_URL to the deployed hub function (e.g. https://<ref>.supabase.co/functions/v1/hub)
  const base = () => (window.SKILIDO_HUB_URL || "/api/hub").replace(/\/$/, "");
  async function call(method, path, body) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 12000);
    try {
      const r = await fetch(base() + path, { method, signal: ctl.signal, credentials: "omit", headers: { "x-sk-learn": token(), ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const data = await r.json().catch(() => ({}));
      return { ok: r.ok, status: r.status, data, message: r.ok ? "" : data.message || (r.status === 403 ? "That isn't available on this profile." : "Couldn't save. Try again.") };
    } catch { return { ok: false, status: 0, data: {}, message: navigator.onLine === false ? "You're offline. Check your connection and try again." : "We couldn't reach Skilido. Please try again." }; }
    finally { clearTimeout(t); }
  }
  async function load(ctx = {}) {
    if (ctx.demo || ctx.introOnly || !token()) return null;
    const r = await call("GET", ctx.child ? `?child=${encodeURIComponent(ctx.child)}` : "");
    return r.ok && r.data && r.data.contract ? r.data : null;
  }
  const act = (type, payload = {}) => call("POST", "/act", { ...payload, type });
  window.SkilidoHub = { load, act };
})();
