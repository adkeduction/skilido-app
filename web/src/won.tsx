// The one chart that leads the Sales overview: money won month by month, over a span you choose. Press a month to read it.
import { useState } from "react";
import { big, inr, month, s, type Any } from "./lib.tsx";
import { useParam } from "./ui.tsx";
import "./salesapp.css";
const SPANS: [string, string][] = [["3", "3 months"], ["6", "6 months"], ["12", "Year"]];
export function WonCard({ months, spans, today }: { months: Any[]; spans: Any[]; today: string }) {
  const [span, setSpan] = useParam("span", "6"), [at, point] = useState(-1), n = Number(span) || 6, sum = spans.find((x) => x.n === n) || spans[1];
  const list = Array.from({ length: n }, (_, i) => { const d = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1 - (n - 1 - i), 1)).toISOString().slice(0, 7), x = months.find((m) => m.m === d); return { m: d, v: Number(x?.v || 0), n: x?.n || 0 }; });
  const top = Math.max(1, ...list.map((x) => x.v)), best = list.reduce((a, x, i) => (x.v && x.v >= list[a].v ? i : a), 0), on = at >= 0 && at < n ? at : best, one = list[on], was = Number(sum.was), pct = was ? Math.round(((sum.v - was) / was) * 100) : null;
  return <section className="wn" aria-label="Won">
    <div className="wn-tabs" role="group" aria-label="Period">{SPANS.map(([v, l]) => <button type="button" key={v} aria-pressed={String(n) === v} onClick={() => { setSpan(v); point(-1); }}>{l}</button>)}</div>
    <div className="wn-top"><span>Won in {n === 12 ? "a year" : `${n} months`}</span><strong className="num">{big(sum.v)}</strong><p>{pct != null && <b className={pct < 0 ? "down" : "up"}>{pct > 0 ? "+" : ""}{pct}%</b>}{s(sum.won, "school")}{pct != null ? `, against ${big(was)} in the ${n} months before` : ""}</p></div>
    <div className="wn-bars" style={{ "--n": n } as Any}>{list.map((x, i) => <button type="button" key={x.m} aria-pressed={i === on} aria-label={`${month(x.m, true)}: ${inr(x.v)}, ${s(x.n, "school")}`} onClick={() => point(i)}><i style={{ height: x.v ? `max(6px,${(x.v / top) * 100}%)` : "3px" }} /><small>{n === 12 ? month(x.m).slice(0, 1) : month(x.m).slice(0, 3)}</small></button>)}</div>
    <p className="wn-one" aria-live="polite"><span>{month(one.m, true)}</span><b className="num">{one.v ? big(one.v) : "Nothing won"}</b></p>
  </section>;
}
