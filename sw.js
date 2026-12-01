/* Skilido One web app: makes the site installable from the browser.
 * It caches nothing that could go stale: every request goes to the network as before (the site's ?v= versioning keeps working).
 * The only thing it adds is a friendly offline page when a screen is opened with no connection. */
const OFFLINE = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Skilido · offline</title>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0E1365;color:#fff;font:16px system-ui,sans-serif;text-align:center;padding:24px">
<div><img src="/assets/app/icon-192.png" width="96" height="96" style="border-radius:24px" alt=""><h1 style="font-size:24px;margin:20px 0 8px">You're offline</h1><p style="opacity:.8;margin:0 0 20px">Skilido needs the internet. Check your connection and try again.</p>
<button onclick="location.reload()" style="font:600 16px system-ui;padding:14px 28px;border:0;border-radius:999px;background:#FFD233;color:#0B1043">Try again</button></div></body></html>`;
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(fetch(e.request).catch(() => new Response(OFFLINE, { headers: { "content-type": "text/html; charset=utf-8" } })));
});
