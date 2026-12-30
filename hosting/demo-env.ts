// Runs before any server code in the test function. Function secrets are shared by the whole Supabase project, so the test
// server is handed only its own: no email key, no attendance key, none of the live file or relay keys.
import process from "node:process";
declare const Deno: any;
const e = (k: string) => Deno.env.get(k) as string | undefined;
const clean: Record<string, string> = {};
for (const [to, from] of [["HQ_FILE_KEY", "HQ_DEMO_FILE_KEY"], ["HQ_RELAY_KEY", "HQ_DEMO_RELAY_KEY"]]) if (e(from)) clean[to] = e(from)!;
clean.HQ_BLOB_URL = "https://test.skilido.com/_files";
Object.defineProperty(process, "env", { value: clean, configurable: true, writable: true });
if (process.env.BREVO_API_KEY || !clean.HQ_FILE_KEY || !clean.HQ_RELAY_KEY) throw new Error("The test server's own settings are missing.");
