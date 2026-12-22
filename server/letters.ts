// Branded documents and HR letters. Stub: see docs/HR-FINANCE-OPS.md.
import type { Ctx, Me } from "./ctx.ts"; import type { Q, Row } from "./db.ts"; import type { Get, Post } from "./mod.ts";
export function lettersRoutes(_db: Q, _get: Get, _post: Post, _app: any) {}
/** Daily follow-ups. Safe to run any number of times. */
export async function lettersJobs(_c: Ctx) {}
/** What this module knows about one person, for the People profile. Null when there is nothing or the reader may not see it. */
export async function lettersForPerson(_q: Q, _me: Me, _person: string): Promise<Row | null> { return null; }
/** Makes a draft letter from an approved template and returns its id. Stub until the letters module is merged: hiring calls it when the CEO approves an offer. */
export async function draftLetter(_c: Ctx, _o: { type: string; person_id?: string; candidate_id?: string; fields: Row }): Promise<{ id: string | null }> { return { id: null }; }
