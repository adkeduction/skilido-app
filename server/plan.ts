// Work plans: department calendars, plan import and KPI tracking. Stub: see docs/HR-FINANCE-OPS.md.
import type { Ctx, Me } from "./ctx.ts"; import type { Q, Row } from "./db.ts"; import type { Get, Post } from "./mod.ts";
export function planRoutes(_db: Q, _get: Get, _post: Post, _app: any) {}
/** Daily follow-ups. Safe to run any number of times. */
export async function planJobs(_c: Ctx) {}
/** What this module knows about one person, for the People profile. Null when there is nothing or the reader may not see it. */
export async function planForPerson(_q: Q, _me: Me, _person: string): Promise<Row | null> { return null; }
