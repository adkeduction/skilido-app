// Marketing, part two: whether a post went out on the day, the history of its date, and the month's on-time rate.
import { useState } from "react"; import { api, day, iso, refresh, toast, useGet, type Any } from "./lib.tsx"; import { FormModal, Pill } from "./ui.tsx"; import "./marketing.css";

const SAID: Any = { on_time: ["On time", "ok"], late: ["Published late", "warn"], missed: ["Missed", "bad"], upcoming: ["Upcoming", ""] };
/** The status the server worked out for a post: on time, published late, missed or upcoming. */
export const PostStatus = ({ s }: { s?: string }) => (SAID[s || ""] ? <Pill t={SAID[s!][1]}>{SAID[s!][0]}</Pill> : <span className="faint">–</span>);
const soon = (d?: string) => !!d && Date.parse(d) - Date.parse(iso()) <= 2 * 864e5;

/** On a post: its status, a way to move its date with a reason, and every earlier move. */
export function PostDates({ r, edit }: { r: Any; edit: boolean }) {
  const q = useGet<Any[]>("/marketing/post/", r.id, "/moves"), [on, set] = useState(false), need = soon(r.on_date), moves = q.data || [];
  return <section className="sect pd"><header><h2>Publishing</h2><span className="acts"><PostStatus s={r.status} />{edit && r.on_date && r.stage !== "published" && <button className="btn s" onClick={() => set(true)}>Move date</button>}</span></header>
    {moves.length ? <ol className="pd-log">{moves.map((m) => <li key={m.id}><span className="num">{day(m.from_date)} → {m.to_date ? day(m.to_date) : "no date"}</span><span className="small soft">{m.by_name || "HQ"}, {day(m.at)}{m.reason ? `: ${m.reason}` : ""}</span></li>)}</ol> : <p className="small faint">{r.on_date ? "The date hasn't moved." : "No date set yet."}</p>}
    {on && <FormModal title="Move date" intro={need ? (r.on_date < iso() ? `It was due on ${day(r.on_date)}, so say why it is moving.` : "It is due within 2 days, so say why it is moving.") : undefined} go="Move date" fields={{ on_date: { t: "date", label: "New date", req: true }, reason: { t: "text", label: need ? "Why it is moving" : "Why it is moving (optional)", req: need, big: true } }} init={{ on_date: r.on_date }} close={() => set(false)}
      send={async (v) => { if (v.on_date === r.on_date) return; await api(`/r/post/${r.id}`, { on_date: v.on_date, reason: v.reason || "", rev: r.rev }, "PATCH"); refresh(); toast(`Moved to ${day(v.on_date)}`); }} />}</section>;
}

/** The month's posts that were due by today, and how many went out on the day. */
export function OnTime({ t }: { t?: Any }) {
  if (!t) return null; const tone = t.rate == null ? "" : t.rate >= 90 ? "ok" : t.rate >= 70 ? "warn" : "bad";
  return <div className="ontime" role="group" aria-label="Posts on time this month"><span className="small soft">On time this month</span><b className={"num " + tone}>{t.rate == null ? "–" : `${t.rate}%`}</b><span className="small soft">{t.due ? `${t.on_time} of ${t.due} due so far${t.late ? `, ${t.late} late` : ""}${t.missed ? `, ${t.missed} missed` : ""}` : "Nothing due yet"}</span></div>;
}
