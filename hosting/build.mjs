// Puts the two hosted parts together: hosting/site (screens) and hosting/supabase/functions/hq/index.js (one file with the whole server).
import { rolldown } from "rolldown"; import { cpSync, rmSync, writeFileSync } from "node:fs"; import path from "node:path"; import { builtinModules } from "node:module";
const root = path.join(import.meta.dirname, ".."), here = (...p) => path.join(import.meta.dirname, ...p); rmSync(here("site"), { recursive: true, force: true }); cpSync(path.join(root, "web/dist"), here("site"), { recursive: true });
writeFileSync(here("site/_headers"), `/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: same-origin
  Strict-Transport-Security: max-age=31536000
  X-Robots-Tag: noindex, nofollow
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self'; connect-src 'self'; frame-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'
/assets/*
  Cache-Control: public, max-age=31536000, immutable
`); writeFileSync(here("site/robots.txt"), "User-agent: *\nDisallow: /\n");
const bare = new Set(builtinModules), b = await rolldown({ input: here("function.ts"), platform: "node", resolve: { alias: { "@electric-sql/pglite": here("stub/none.js"), "pg-native": here("stub/none.js"), pdfkit: path.join(root, "node_modules/pdfkit/js/pdfkit.standalone.js") } }, plugins: [{ name: "node", resolveId: (id) => (bare.has(id) ? { id: "node:" + id, external: true } : null) }] });
await b.write({ file: here("supabase/functions/hq/hq.js"), format: "esm", codeSplitting: false, minify: true, banner: 'import process from "node:process"; import { Buffer } from "node:buffer"; import * as __timers from "node:timers"; globalThis.global ??= globalThis; globalThis.process ??= process; globalThis.Buffer ??= Buffer; globalThis.setImmediate ??= __timers.setImmediate; globalThis.clearImmediate ??= __timers.clearImmediate;' }); console.log("Built hosting/site and the hq function.");
