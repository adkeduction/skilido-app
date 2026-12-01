/* Skilido One + its ecosystems, locally. Zero dependencies (node >= 20).
 *   node ecosystems/serve.mjs            (PORT=4421 node ecosystems/serve.mjs to move all four)
 *     PORT     Skilido One (staging identity service + site, staging/server.mjs), default 4321
 *     PORT+1   FLY + FLY Bazaar   (copy in ecosystems/fly,       built to dist-showcase)
 *     PORT+2   Icons Club         (copy in ecosystems/club,      built to dist-showcase)
 *     PORT+3   Spotlight          (copy in ecosystems/spotlight, built to dist)
 * Frontend only: every world runs on its own sample data in the browser. The few server calls the originals make
 * (Spotlight's registration form, the Club's media worker) get a local answer here, so nothing reaches a live system.
 * Rebuild the copies with `node ecosystems/build.mjs`.
 */
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".webp": "image/webp", ".avif": "image/avif", ".gif": "image/gif", ".ico": "image/x-icon", ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf",
  ".mp4": "video/mp4", ".webm": "video/webm", ".mp3": "audio/mpeg", ".pdf": "application/pdf", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml" };
const BASE = +(process.env.PORT || 4321);
process.env.PORT = String(BASE);
const SKILIDO = [`http://localhost:${BASE}`, `http://127.0.0.1:${BASE}`];
process.env.ECO_FRAMES ||= [1, 2, 3].flatMap((i) => [`http://localhost:${BASE + i}`, `http://127.0.0.1:${BASE + i}`]).join(" ");

const SITES = [
  { name: "FLY + FLY Bazaar", port: BASE + 1, root: path.join(HERE, "fly/dist-showcase"), spa: true },
  { name: "Icons Club", port: BASE + 2, root: path.join(HERE, "club/dist-showcase"), spa: true,
    api: { "GET /api/health": { ok: true }, "POST /api/media": { error: "uploads_off", message: "Photo uploads are off in this preview." } } },
  { name: "Spotlight", port: BASE + 3, root: path.join(HERE, "spotlight/dist"), spa: false,
    api: { "POST /api/lead.php": { ok: true } } },
];

async function sendFile(res, abs, status = 200) {
  const ext = path.extname(abs).toLowerCase(), buf = await readFile(abs);
  res.writeHead(status, { "content-type": TYPES[ext] || "application/octet-stream", "cache-control": ext === ".html" ? "no-cache" : "public, max-age=3600",
    "x-content-type-options": "nosniff", "content-security-policy": `frame-ancestors 'self' ${SKILIDO.join(" ")}` });
  res.end(buf);
}
const isFile = async (p) => { try { return (await stat(p)).isFile(); } catch { return false; } };

function serve(site) {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://x"), key = `${req.method} ${url.pathname}`;
      if (site.api && site.api[key]) { req.resume(); res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify(site.api[key])); }
      if (url.pathname.startsWith("/api/")) { req.resume(); res.writeHead(404, { "content-type": "application/json" }); return res.end('{"error":"not_found"}'); }
      // no service workers in the embedded preview: a cached old build would hide new changes
      if (/^\/(sw|service-worker|firebase-messaging-sw)\.js$/.test(url.pathname)) { res.writeHead(404, { "content-type": "text/plain" }); return res.end("off"); }
      const rel = decodeURIComponent(url.pathname), abs = path.join(site.root, rel);
      if (!abs.startsWith(site.root)) { res.writeHead(403); return res.end(); }
      if (await isFile(abs)) return await sendFile(res, abs);
      if (await isFile(path.join(abs, "index.html"))) return await sendFile(res, path.join(abs, "index.html"));
      if (site.spa && !path.extname(rel)) return await sendFile(res, path.join(site.root, "index.html"));
      if (await isFile(path.join(site.root, "404.html"))) return await sendFile(res, path.join(site.root, "404.html"), 404);
      res.writeHead(404, { "content-type": "text/plain" }); res.end("Not found");
    } catch (e) { console.error(site.name, e.message); if (!res.headersSent) { res.writeHead(500); res.end(); } }
  }).listen(site.port, () => console.log(`${site.name.padEnd(17)} http://localhost:${site.port}`));
}

for (const s of SITES) { if (!(await isFile(path.join(s.root, "index.html")))) { console.error(`${s.name}: no build in ${path.relative(HERE, s.root)}. Run: node ecosystems/build.mjs`); process.exit(1); } serve(s); }
if (process.env.ECO_ONLY !== "1") {
  const { createApp } = await import("../staging/server.mjs");
  const { server } = await createApp(), port = BASE;
  server.listen(port, () => console.log(`Skilido One        http://localhost:${port}  (open this one)`));
}
