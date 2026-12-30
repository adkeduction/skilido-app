// Puts the two hosted parts together: hosting/site (screens) and hosting/supabase/functions/hq/index.js (one file with the whole server).
import { rolldown } from "rolldown"; import { cpSync, rmSync, writeFileSync } from "node:fs"; import path from "node:path"; import { builtinModules } from "node:module";
const root = path.join(import.meta.dirname, ".."), here = (...p) => path.join(import.meta.dirname, ...p); rmSync(here("site"), { recursive: true, force: true }); cpSync(path.join(root, "web/dist"), here("site"), { recursive: true });
writeFileSync(here("site/_headers"), `/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: same-origin
  Permissions-Policy: camera=(self), geolocation=(self), microphone=(), payment=(), usb=()
  Strict-Transport-Security: max-age=31536000
  X-Robots-Tag: noindex, nofollow
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob: https://skilido-sales-files.icons-family-club-web.workers.dev; worker-src 'self'; connect-src 'self' https://skilido-sales-files.icons-family-club-web.workers.dev; frame-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'
/static/*
  Cache-Control: public, max-age=31536000, immutable
`); writeFileSync(here("site/robots.txt"), "User-agent: *\nAllow: /apply/\nAllow: /og-hiring.png\nDisallow: /\n");
const BANNER = 'import process from "node:process"; import { Buffer } from "node:buffer"; import * as __timers from "node:timers"; globalThis.global ??= globalThis; globalThis.process ??= process; globalThis.Buffer ??= Buffer; globalThis.setImmediate ??= __timers.setImmediate; globalThis.clearImmediate ??= __timers.clearImmediate;';
const bare = new Set(builtinModules), b = await rolldown({ input: here("function.ts"), platform: "node", resolve: { alias: { "@electric-sql/pglite": here("stub/none.js"), "pg-native": here("stub/none.js"), pdfkit: path.join(root, "node_modules/pdfkit/js/pdfkit.standalone.js") } }, plugins: [{ name: "node", resolveId: (id) => (bare.has(id) ? { id: "node:" + id, external: true } : null) }] });
await b.write({ file: here("supabase/functions/hq/hq.js"), format: "esm", codeSplitting: false, minify: true, banner: BANNER }); 
// The host's parser refuses a bundle that waits while it loads, and says so only at deploy. A classic function body can't hold a top-level await, so one is found here.
{ const { readFileSync } = await import("node:fs"), { parseSync } = await import("rolldown/experimental"), t = readFileSync(here("supabase/functions/hq/hq.js"), "utf8"), top = (parseSync("hq.js", t).program?.body || []).filter((n) => { let found = false; const walk = (x, d = 0) => { if (found || !x || typeof x !== "object") return; if (Array.isArray(x)) return x.forEach((y) => walk(y, d)); if (/Function/.test(x.type || "") || x.type === "PropertyDefinition") return; if (x.type === "AwaitExpression") { found = true; return; } for (const k in x) if (k !== "type") walk(x[k], d + 1); }; walk(n); return found; }); if (top.length) { console.error("The server bundle has a top-level await, which the host can't run."); process.exit(1); } }
// The test server is the same code behind its own doorway (hosting/demo-function.ts).
const t = await rolldown({ input: here("demo-function.ts"), platform: "node", resolve: { alias: { "@electric-sql/pglite": here("stub/none.js"), "pg-native": here("stub/none.js"), pdfkit: path.join(root, "node_modules/pdfkit/js/pdfkit.standalone.js") } }, plugins: [{ name: "node", resolveId: (id) => (bare.has(id) ? { id: "node:" + id, external: true } : null) }] });
await t.write({ file: here("supabase/functions/hq-demo/hq.js"), format: "esm", codeSplitting: false, minify: true, banner: BANNER });
console.log("Built hosting/site, the hq function and the hq-demo function.");
