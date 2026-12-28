// One school's 30 days of onboarding on a single line: what is done, what is late and where today falls.
import type { CSSProperties } from "react";
import { s } from "./lib.tsx";
import "./operations.css";

export type TrackData = { launch_id: string; start: string; target_on: string | null; day: number; of: number; over: number; done: number; total: number; late: number; next: { title: string; due_on: string; owner: string | null } | null; marks: { day: number; state: "done" | "open" | "late" }[] };
const WORST = { done: 0, open: 1, late: 2 };
export const dayWords = (t: TrackData) => t.over > 0 ? `Day ${t.day}, ${s(t.over, "day")} over` : t.day === 0 ? "Starts today" : `Day ${t.day} of ${t.of}`;
/** "row" is the small one in the school list and says nothing by itself, so words beside it must. "full" is the one in the school's panel, where each day with a step can be pressed. */
export function Track({ t, size = "row", pick }: { t: TrackData; size?: "row" | "full"; pick?: { label: (day: number) => string; go: (day: number) => void } }) {
  const of = t.of || 30, part = (d: number) => Math.max(0, Math.min(1, d / of)), at = (d: number): CSSProperties => ({ left: `${part(d) * 100}%` }), days = new Map<number, keyof typeof WORST>();
  for (const m of t.marks) { const was = days.get(m.day); if (!was || WORST[m.state] > WORST[was]) days.set(m.day, m.state); }
  const line = <span className={`tk-line tk-${size}` + (t.over > 0 ? " tk-over" : "")} aria-hidden={size === "row" || undefined}>
    <span className="tk-in"><span className="tk-base" /><span className="tk-fill" style={{ transform: `scaleX(${part(t.day)})` }} />
      {t.over <= 0 && <span className="tk-now" style={at(t.day)} />}
      {[...days].map(([d, state]) => pick ? <button type="button" key={d} className={"tk-dot tk-" + state} style={at(d)} aria-label={pick.label(d)} title={pick.label(d)} onClick={() => pick.go(d)} /> : <span key={d} className={"tk-dot tk-" + state} style={at(d)} />)}</span>
    {t.over > 0 && <span className="tk-end" />}
  </span>;
  if (size === "row") return line;
  return <div>{line}<div className={"tk-days tiny num" + (t.over > 0 ? " tk-over" : "")} aria-hidden>{[0, 1, 2, 3].map((i) => <span key={i} style={at((of * i) / 3)}>{i ? `Day ${Math.round((of * i) / 3)}` : "Start"}</span>)}</div></div>;
}
