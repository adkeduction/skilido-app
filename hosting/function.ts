// The entry Supabase runs. It answers "starting" problems plainly instead of crashing, and tries again on the next request.
import { hosted } from "../server/hosted.ts";
declare const Deno: any, EdgeRuntime: any;
let ready: ReturnType<typeof hosted> | null = null;
Deno.serve(async (req: Request) => {
  const sorry = (e: any) => { console.error("HQ could not answer:", e?.code || "", e?.message); return Response.json({ error: "HQ can't reach its records right now. Try again in a moment." }, { status: 503, headers: { "cache-control": "no-store" } }); };
  let hq: Awaited<ReturnType<typeof hosted>>; try { hq = await (ready ||= hosted({ url: Deno.env.get("SUPABASE_DB_URL"), later: (p) => EdgeRuntime.waitUntil(p) })); } catch (e) { ready = null; return sorry(e); }   // only a failed start is tried again
  return hq(req).catch(sorry);
});
