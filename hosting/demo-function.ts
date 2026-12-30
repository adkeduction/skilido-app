// The test server (test.skilido.com). It signs in to the database as hq_demo_app, which can reach the hq_demo area and nothing else.
import "./demo-env.ts";
import { hosted } from "../server/hosted.ts";
declare const Deno: any, EdgeRuntime: any;
let ready: ReturnType<typeof hosted> | null = null;
const login = () => { const u = new URL(Deno.env.get("SUPABASE_DB_URL")), p = Deno.env.get("HQ_DEMO_DB_PASSWORD"); if (!p) throw new Error("HQ_DEMO_DB_PASSWORD is missing."); u.username = "hq_demo_app"; u.password = p; return u.toString(); };
Deno.serve(async (req: Request) => {
  const sorry = (e: any) => { console.error("Test HQ could not answer:", e?.code || "", e?.message); return Response.json({ error: "The test HQ can't reach its records right now. Try again in a moment." }, { status: 503, headers: { "cache-control": "no-store" } }); };
  let hq: Awaited<ReturnType<typeof hosted>>; try { hq = await (ready ||= hosted({ url: login(), area: "hq_demo", login: "hq_demo_app", later: (p) => EdgeRuntime.waitUntil(p) })); } catch (e) { ready = null; return sorry(e); }
  return hq(req).catch(sorry);
});
