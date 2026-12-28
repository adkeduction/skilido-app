// Data and formatting. One cache, live updates, optimistic writes.
import { QueryClient, useQuery, useMutation, keepPreviousData } from "@tanstack/react-query";
import { useEffect, useSyncExternalStore } from "react";
export type Any = Record<string, any>;
export class ApiError extends Error { status: number; field?: string; constructor(s: number, m: string, f?: string) { super(m); this.status = s; this.field = f; } }
export async function api<T = any>(path: string, body?: Any, method = body ? "POST" : "GET"): Promise<T> {
  let r: Response; try { r = await fetch("/api" + path, { method, headers: method === "GET" ? {} : { "content-type": "application/json", "x-hq": "1" }, body: body ? JSON.stringify(body) : undefined }); } catch { throw new ApiError(0, "HQ can't be reached. Check your connection and try again."); }
  const j = await r.json().catch(() => null); if (!r.ok) { if (r.status === 401 && !["/login", "/join", "/boot"].includes(path) && !path.startsWith("/signin")) qc.invalidateQueries({ queryKey: ["boot"] }); throw new ApiError(r.status, j?.error || "Something went wrong. Try again.", j?.field); } return j;
}
export const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, gcTime: 30 * 60_000, retry: (n, e) => n < 2 && !((e as ApiError).status >= 400), refetchOnWindowFocus: true } } });
const pathOf = (key: any[]) => key.join("");
/** The key is the path split so that live updates can find it: ["/r/", "deal", "?open=1"]. */
export const useGet = <T = any>(...key: (string | null)[]) => useQuery<T>({ queryKey: key, queryFn: () => api<T>(pathOf(key)), enabled: !key.includes(null), placeholderData: keepPreviousData });
export const warm = (...key: string[]) => void qc.prefetchQuery({ queryKey: key, queryFn: () => api(pathOf(key)) });
/** Moving within HQ by loading a page again: the next load is not someone coming back, so it does not ask for the PIN. */
export const stay = () => sessionStorage.setItem("hq-stay", "1");
let unlocked: Promise<unknown> | undefined;
const lockOnLoad = () => (unlocked ??= sessionStorage.getItem("hq-stay") ? Promise.resolve(sessionStorage.removeItem("hq-stay")) : api("/signin/lock", {}).catch(() => {}));
/** Every screen loads the sign-in state through this, so none can skip the PIN. */
export const boot = () => lockOnLoad().then(() => api<Any>("/boot"));
export const useBoot = () => useQuery<Any>({ queryKey: ["boot"], queryFn: boot, staleTime: 5 * 60_000, retry: false }).data as Any;
/** Changes that only some screens show. Anything not listed refreshes every open screen, which is safe but costs more. */
const ONLY: Record<string, string[]> = { announcement: ["/announcements", "/announcements/"], safety: ["/chat/safety"], paper: ["/docs", "/docs/", "/today", "/command", "/notes", "/onboarding", "/hr/home"], attendance: ["/attendance", "/attendance/mine", "/today", "/team", "/person/", "/command", "/payroll", "/hr/home", "/punch", "/punch/report", "/holidays"] };
export const refresh = (topics?: string[]) => qc.invalidateQueries({ predicate: (q) => { const [a, b] = q.queryKey as string[]; if (a === "chat") return false; if (a === "boot") return !topics || topics.some((t) => ["person", "setting", "product", "vertical", "announcement"].includes(t)); if (topics?.length && topics.every((t) => ONLY[t])) return topics.some((t) => ONLY[t].includes(a)); return a === "/r/" && topics ? topics.includes(b) || (b === "item" && topics.includes("need")) || (b === "launch" && topics.some((t) => ["invoice", "session", "need"].includes(t))) : true; } });
export function useLive(on: boolean, chat?: (e: Any) => void) { useEffect(() => { if (!on) return; let t: any, set = new Set<string>(), lost = false; const s = new EventSource("/api/live"); s.addEventListener("change", (e) => { const m = JSON.parse((e as MessageEvent).data); m.topics.forEach((x: string) => set.add(x)); if (m.you) { qc.invalidateQueries({ queryKey: ["/notes"] }); qc.invalidateQueries({ queryKey: ["boot"] }); } clearTimeout(t); t = setTimeout(() => { if (set.size) refresh([...set]); set = new Set(); }, 120 + Math.random() * 900); }   // spread out, so every open screen does not ask at the same instant
); s.addEventListener("chat", (e) => chat?.(JSON.parse((e as MessageEvent).data))); s.onerror = () => { lost = true; }; s.addEventListener("ready", () => { if (lost) { lost = false; refresh(); void qc.invalidateQueries({ queryKey: ["chat"] }); } }); return () => { s.close(); clearTimeout(t); }; }, [on]); }
/** A write. Shows the server's own message when it fails, and refreshes what changed. */
export const useDo = <T = any>(path: string | ((b: any) => string), o: { done?: string | ((r: any, b: any) => string | void); after?: (r: T, b: any) => void; method?: string; quiet?: boolean } = {}) => useMutation<T, ApiError, any>({ mutationFn: (b = {}) => api<T>(typeof path === "function" ? path(b) : path, b || {}, o.method || "POST"), onSuccess: (r, b) => { refresh(); const m = typeof o.done === "function" ? o.done(r, b) : o.done; if (m) toast(m); o.after?.(r, b); }, onError: (e) => { if (!o.quiet) toast(e.message, true); } });
/** Change a record on screen at once; put it back if the server says no. */
export async function patchRecord(kind: string, id: string, change: Any, send: () => Promise<any>) {
  const keep = qc.getQueriesData({ queryKey: ["/r/", kind] }); await qc.cancelQueries({ queryKey: ["/r/", kind] }); const { rev, ...c } = change;
  qc.setQueriesData({ queryKey: ["/r/", kind] }, (d: any) => !d ? d : d.rows ? { ...d, rows: d.rows.map((r: Any) => (r.id === id ? { ...r, ...c } : r)) } : d.row?.id === id ? { ...d, row: { ...d.row, ...c } } : d);
  try { return await send(); } catch (e) { for (const [k, v] of keep) qc.setQueryData(k, v); throw e; } finally { refresh(); }
}
/* toast */
let msg: { text: string; bad?: boolean; n: number } | null = null, timer: any; const subs = new Set<() => void>(), tell = () => subs.forEach((f) => f());
export function toast(text: string, isBad = false) { msg = { text, bad: isBad, n: Date.now() }; tell(); clearTimeout(timer); timer = setTimeout(() => { msg = null; tell(); }, isBad ? 6000 : 3200); }
export const useToast = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => msg);
/* format */
export const inr = (p: any, paise = false) => p == null ? "–" : (p < 0 ? "−" : "") + "₹" + (Math.abs(p) / 100).toLocaleString("en-IN", { minimumFractionDigits: paise ? 2 : 0, maximumFractionDigits: paise ? 2 : 0 });
export const big = (p: any) => { if (p == null) return "–"; const r = Math.abs(p) / 100, s = p < 0 ? "−" : "", f = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: n < 10 ? 2 : 1 }); return r >= 1e7 ? `${s}₹${f(r / 1e7)} Cr` : r >= 1e5 ? `${s}₹${f(r / 1e5)} L` : `${s}₹${Math.round(r).toLocaleString("en-IN")}`; };
export const D = (d: any) => new Date(String(d).length === 10 ? d + "T00:00:00Z" : d), iso = (d = new Date()) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
export const day = (d: any, y = false) => !d ? "–" : D(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(y || String(d).slice(0, 4) !== iso().slice(0, 4) ? { year: "numeric" } : {}), timeZone: String(d).length === 10 ? "UTC" : "Asia/Kolkata" });
export const month = (m: string, long = false) => new Date(m.slice(0, 7) + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: long ? "long" : "short", ...(long ? { year: "numeric" } : {}), timeZone: "UTC" });
export const when = (t: any) => { const s = (Date.now() - new Date(t).getTime()) / 1000; return s < 60 ? "just now" : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86400 && iso(new Date(t)) === iso() ? `${Math.floor(s / 3600)} h ago` : day(t); };
export const gap = (d: string) => Math.round((Date.parse(d) - Date.parse(iso())) / 864e5), plus = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
export const due = (d: any) => { if (!d) return "–"; const n = gap(d); return n === 0 ? "Today" : n === 1 ? "Tomorrow" : n < 0 ? (n === -1 ? "1 day late" : `${-n} days late`) : n < 7 ? D(d).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" }) : day(d); };
export const val = (v: any, unit: string) => v == null ? "No data" : unit === "money" ? big(v) : unit === "pct" ? `${v}%` : Number(v).toLocaleString("en-IN"), initials = (n = "") => n.split(/\s+/).map((x) => x[0]).slice(0, 2).join("").toUpperCase(), s = (n: number, w: string, p = w + "s") => `${n.toLocaleString("en-IN")} ${n === 1 ? w : p}`;

/* moving between schools: the order of the list you came from, and the last few you opened */
export const neighbours: { ids: string[] } = { ids: [] }, trail: string[] = [];
const seenKey = (me: string) => "hq:schools:" + me;
export const recentSchools = (me: string): { id: string; name: string; city?: string }[] => { try { return JSON.parse(localStorage.getItem(seenKey(me)) || "[]"); } catch { return []; } };
export const sawSchool = (me: string, r: Any) => { try { localStorage.setItem(seenKey(me), JSON.stringify([{ id: r.id, name: r.name, city: r.city }, ...recentSchools(me).filter((x) => x.id !== r.id)].slice(0, 6))); } catch {} };
export const forgetSchools = (me: string) => { try { localStorage.removeItem(seenKey(me)); } catch {} };
/** A filing's period in words: "2026-11" is "Nov 2026"; anything else (a quarter, a year) is shown as it is. */
export const period = (p: any) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(String(p || "")) ? new Date(p + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }) : String(p || ""));
/** The usual reasons, so finishing a late piece of work is one press and not a sentence to type. */
export const REASONS = ["Waiting for the school", "Waiting for Finance", "Material not ready", "Team member away"];
