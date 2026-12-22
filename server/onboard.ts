// Onboarding, the employee document checklist and the People profile. Stub: see docs/HR-FINANCE-OPS.md.
import type { Ctx, Me } from "./ctx.ts"; import type { Q, Row } from "./db.ts"; import type { Get, Post } from "./mod.ts";
export function onboardRoutes(_db: Q, _get: Get, _post: Post, _app: any) {}
/** Daily follow-ups. Safe to run any number of times. */
export async function onboardJobs(_c: Ctx) {}
/** What this module knows about one person, for the People profile. Null when there is nothing or the reader may not see it. */
export async function onboardForPerson(_q: Q, _me: Me, _person: string): Promise<Row | null> { return null; }
/** Opens the joining checklist for a new person. Stub until the onboarding module is merged: hiring calls it when a candidate is marked joined. */
export async function startOnboarding(_c: Ctx, _person: string, _o: { candidate_id?: string } = {}) {}
