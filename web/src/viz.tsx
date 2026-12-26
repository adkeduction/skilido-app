// Numbers and charts. One way to show a figure, a change, a trend, a share and a warning, used by every department.
//   Green is good, yellow wants a look, red is critical, and a word or an arrow always says the same thing.
import { useId, useState, type ReactNode } from "react"; import { ArrowDownRight, ArrowUpRight, Check, ChevronLeft, ChevronRight, CircleAlert, Minus, TriangleAlert } from "lucide-react";
import { big, day, month, val, type Any } from "./lib.tsx"; import { DeptIcon, Empty, Pill, useGo } from "./ui.tsx";

/** A soft line through every point. It never swings past a real value, so a curve cannot invent a high or a low. */
function curve(p: number[][]) {
  if (p.length < 3) return "M" + p.map((q) => q.join(",")).join("L"); const n = p.length, k = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0])), m = p.map((_, i) => (!i ? k[0] : i === n - 1 ? k[n - 2] : k[i - 1] * k[i] <= 0 ? 0 : (2 * k[i - 1] * k[i]) / (k[i - 1] + k[i])));
  return `M${p[0]}` + p.slice(1).map((q, i) => { const h = (q[0] - p[i][0]) / 3; return `C${p[i][0] + h},${p[i][1] + m[i] * h} ${q[0] - h},${q[1] - m[i + 1] * h} ${q}`; }).join("");
}
const clamp = (n: number) => Math.max(0, Math.min(1, n || 0));
/** What changed, in words a person would use. Small moves stay grey, so colour means something when it appears. */
export function change(v: any, was: any, unit = "count", up = true) {
  if (v == null || was == null) return null; const d = v - was; if (!d) return { text: "No change", tone: "", dir: 0 };
  const points = unit === "pct", part = was > 0 && v >= 0 ? d / was : null, text = points ? `${Math.abs(d)} points` : part == null || Math.abs(part) > 3 ? (unit === "money" ? big(Math.abs(d)) : Math.abs(d).toLocaleString("en-IN")) : `${Math.max(1, Math.round(Math.abs(part) * 100))}%`;
  const size = points ? Math.abs(d) / 100 : part == null ? 1 : Math.abs(part), good = d > 0 === up; return { text, tone: size < 0.05 ? "" : good ? "ok" : size >= 0.3 ? "bad" : "warn", dir: d > 0 ? 1 : -1 };
}
export function Delta({ v, was, unit, up = true, vs }: { v: any; was: any; unit?: string; up?: boolean; vs?: string }) {
  const c = change(v, was, unit, up); if (!c) return vs ? <span className="delta faint">Nothing earlier to compare</span> : null; const I = c.dir > 0 ? ArrowUpRight : c.dir < 0 ? ArrowDownRight : Minus;
  return <span className="delta"><b className={c.tone}><I aria-hidden />{c.dir > 0 ? <span className="vh">Up </span> : c.dir < 0 ? <span className="vh">Down </span> : null}{c.dir || !vs ? c.text : "Same"}</b>{vs && <span className="soft">{c.dir ? vs : vs.replace(/^vs /, "as ")}</span>}</span>;
}
/** "vs 1–16 Nov": the period every monthly change on a screen is measured against. */
export const against = (to?: string) => (to ? `vs 1–${day(to).replace(/ \d{4}$/, "")}` : "");

/** The shape of the last few months, with today's point marked. */
export function Spark({ data, tone = "", part }: { data: (number | null)[]; tone?: string; part?: boolean }) {
  const d = data.map((v, i) => ({ v, i })).filter((x) => x.v != null) as { v: number; i: number }[]; if (d.length < 2) return null;
  const W = 100, H = 34, lo = Math.min(...d.map((x) => x.v)), hi = Math.max(...d.map((x) => x.v)), x = (i: number) => 2 + (i * (W - 5)) / (data.length - 1), y = (v: number) => (hi === lo ? H / 2 : H - 4 - ((v - lo) / (hi - lo)) * (H - 8)), at = (a: typeof d) => curve(a.map((q) => [x(q.i), y(q.v)])), z = d.at(-1)!;
  return <svg className={"spark " + tone} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden><path className="wash" d={`${at(d)}L${x(z.i)},${H}L${x(d[0].i)},${H}Z`} />{part && d.length > 2 ? <><path d={at(d.slice(0, -1))} /><path className="todate" d={at(d.slice(-2))} /></> : <path d={at(d)} />}<line x1={x(z.i)} x2={x(z.i)} y1={y(z.v)} y2={y(z.v)} /></svg>;
}
/** How far along, with a mark where it should be by now. */
export const Meter = ({ v, t = "", mark, label }: { v: number; t?: string; mark?: number; label?: string }) => <span className="meter" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}><i className={t} style={{ transform: `scaleX(${clamp(v)})` }} />{mark != null && mark > 0.02 && mark < 0.98 && <em style={{ left: `${mark * 100}%` }} />}</span>;

export type Figure = { label: string; v: ReactNode; /** plain numbers, for the change and the line */ now?: any; was?: any; unit?: string; up?: boolean; vs?: string; spark?: (number | null)[]; /** the last point is a month still under way */ part?: boolean; sub?: ReactNode; state?: string; mark?: ReactNode; href?: string; lead?: boolean; meter?: { v: number; t?: string; mark?: number } };
/** One figure: what it is, how much, how it moved and whether that is good. Opens the detail behind it. */
export function Kpi({ f }: { f: Figure }) {
  const go = useGo(), c = change(f.now, f.was, f.unit, f.up), line = f.spark && f.spark.some((x) => x), word = f.state && { ok: "On track", warn: "Watch", bad: "Behind" }[f.state], body = <><span className="kl"><span className="trunc" title={f.label}>{f.label}</span>{word && (f.state === "ok" ? <span className="vh">{word}</span> : <i className={"dotw " + f.state}>{word}</i>)}</span><span className="kr"><b className="kv">{f.v}</b>{line && <Spark data={f.spark!} part={f.part} tone={c && c.tone !== "" ? c.tone : ""} />}</span>{f.was !== undefined ? <Delta v={f.now} was={f.was} unit={f.unit} up={f.up} vs={f.vs} /> : null}{f.sub && <span className="small soft ks">{f.sub}</span>}{f.meter && <Meter {...f.meter} />}</>;
  const kind = "kpi" + (f.lead ? " lead" : f.state === "bad" ? " is-bad" : f.state === "warn" ? " is-warn" : "");
  return f.href ? <a className={kind + " go"} href={f.href} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); go(f.href!); }}>{body}</a> : <div className={kind}>{body}</div>;
}
export const Kpis = ({ rows, cls = "" }: { rows: (Figure | null | false | undefined)[]; cls?: string }) => <div className={`kpis n${rows.filter(Boolean).length} ${cls}`}>{rows.filter(Boolean).map((f) => <Kpi key={(f as Figure).label} f={f as Figure} />)}</div>;

/** How much of what was agreed has been met. Below 80 is yellow, below 50 red. */
export const Score = ({ v, none = "No data yet", t }: { v: number | null; none?: string; t?: string }) => v == null ? <span className="faint">{none}</span> : <span className="row"><span style={{ width: 84 }}><Meter v={v / 100} t={t || (v < 50 ? "bad" : v < 80 ? "warn" : "ok")} /></span><span className="num small soft">{v}%</span></span>;
/* ── charts ── */
/** Round steps for the lines behind a chart, whatever the size of the numbers. */
export function steps(lo: number, hi: number, unit = "count") { const k = unit === "money" ? 100 : 1, span = Math.max((hi - lo) / k, unit === "money" ? 1 : 3), raw = span / 3, p = 10 ** Math.floor(Math.log10(raw)), by = Math.max([1, 2, 2.5, 5, 10].find((x) => x * p >= raw)! * p, unit === "count" ? 1 : 0) * k, out: number[] = []; for (let t = Math.floor(lo / by) * by; t < hi + by * 0.999; t += by) out.push(Math.round(t)); return out; }
export type Series = { k: string; label: string; c?: string; dash?: boolean };
const INK = ["var(--s1)", "var(--s2)"];
const Legend = ({ series, line }: { series: Series[]; line?: string }) => series.length > 1 || line ? <div className="legend">{series.length > 1 && series.map((s, i) => <span key={s.k}><i style={{ background: s.c || INK[i] }} />{s.label}</span>)}{line && <span><i className="dash" />{line}</span>}</div> : null;
const Tip = ({ n, at, children }: { n: number; at: number; children: ReactNode }) => <div className="tip num" style={{ top: 2, ...(at < n / 2 ? { left: `calc(${((at + 1) / n) * 100}% + 4px)` } : { right: `calc(${((n - at) / n) * 100}% + 4px)` }) }}>{children}</div>;
/** Columns or a line over time, with a quiet grid, the exact figure under the pointer or finger, and arrow keys for the keyboard. */
export function Chart({ data, series, unit = "money", kind = "bars", target, h = 176, go, plain }: { data: Any[]; series: Series[]; unit?: string; kind?: "bars" | "line"; target?: { v: number; label: string } | null; h?: number; go?: (d: Any) => void; plain?: boolean }) {
  const [at, set] = useState<number | null>(null), id = useId(), n = data.length, all = data.flatMap((d) => series.map((s) => d[s.k])).filter((v) => v != null) as number[], fmt = (v: any) => val(v, unit);
  if (!all.length) return <div className={plain ? "" : "chart"}><Empty>Nothing recorded in this period.</Empty></div>;
  const t = unit === "pct" ? [0, 50, 100] : steps(Math.min(0, ...all), Math.max(1, ...all, target?.v || 0), unit), lo = t[0], hi = t.at(-1)!, y = (v: number) => ((hi - v) / (hi - lo)) * 100, every = n > 16 ? Math.ceil(n / 8) : 1, move = (d: number) => set(Math.max(0, Math.min(n - 1, (at ?? (d > 0 ? -1 : n)) + d))), one = at != null ? data[at] : null;
  const newest = kind === "line" ? [...data].reverse().find((d) => d[series[0].k] != null)?.[series[0].k] : null, tall = newest != null && (y(newest) / 100) * h < 44;
  return <div className={(plain ? "plain" : "chart") + (tall ? " headroom" : "")}><Legend series={series} line={target?.label} />
    <div className="plot" style={{ height: h }}><div className="ticks tiny faint num" aria-hidden>{t.map((v) => <span key={v} style={{ top: `${y(v)}%` }}>{unit === "money" ? big(v).replace("₹0", "0") : fmt(v)}</span>)}</div>
      <div className="field2" role="img" tabIndex={0} aria-label={data.map((d) => `${d.label}: ${series.map((s) => `${series.length > 1 ? s.label + " " : ""}${fmt(d[s.k])}`).join(", ")}`).join("; ")} onPointerLeave={() => set(null)} onBlur={() => set(null)} onKeyDown={(e) => { if (e.key === "ArrowRight") { e.preventDefault(); move(1); } if (e.key === "ArrowLeft") { e.preventDefault(); move(-1); } if (e.key === "Enter" && one && go) go(one); }} onPointerMove={(e) => { const b = e.currentTarget.getBoundingClientRect(); set(Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - b.left) / b.width) * n)))); }} onClick={() => one && go?.(one)} style={{ cursor: go ? "pointer" : undefined }}>
        {t.map((v) => <hr key={v} className={v === 0 ? "zero" : ""} style={{ top: `${y(v)}%` }} />)}{at != null && <span className="band" style={{ left: `${(at / n) * 100}%`, width: `${100 / n}%` }} />}
        {kind === "line" && at == null && n > 1 && (() => { const i = data.reduce((a, d, j) => (d[series[0].k] != null ? j : a), -1); if (i < 0) return null; const v = data[i][series[0].k], was = data[i - 1]?.[series[0].k], c = was != null && !data[i].part ? change(v, was, unit) : null; return <span className={"vbub num" + (i > n - 2 ? " r" : i < 1 ? " l" : "")} style={{ left: `${((i + 0.5) / n) * 100}%`, top: `${y(v)}%` }} aria-hidden><b>{fmt(v)}</b>{c && c.dir !== 0 && <small>{c.dir > 0 ? "+" : "−"}{c.text}</small>}{data[i].part && <small>so far</small>}</span>; })()}
        {kind === "bars" ? <div className="cols" style={{ gridTemplateColumns: `repeat(${n},minmax(0,1fr))` }}>{data.map((d, i) => <div key={i}>{series.map((s, j) => { const v = d[s.k] || 0, a = y(Math.max(v, 0)), z = y(Math.min(v, 0)); return <span key={s.k} className={v < 0 ? "neg" : ""} style={{ top: `${a}%`, height: v ? `max(2px,${z - a}%)` : 0, width: `min(24px,${64 / series.length}%)`, marginLeft: j ? 2 : 0, background: d.part ? `repeating-linear-gradient(135deg,${s.c || INK[j]} 0 3px,color-mix(in srgb,${s.c || INK[j]} 45%,white) 3px 6px)` : s.c || INK[j], animationDelay: `${Math.min(i * 22, 260)}ms` }} />; })}</div>)}</div>
          : <svg className="drawn" viewBox={`0 0 ${n * 10} 100`} preserveAspectRatio="none" aria-hidden><defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={series[0].c || "var(--s1)"} stopOpacity=".34" /><stop offset="1" stopColor={series[0].c || "var(--s1)"} stopOpacity=".03" /></linearGradient></defs>{series.map((s, j) => { const p = data.map((d, i) => (d[s.k] == null ? null : [i * 10 + 5, y(d[s.k])])).filter(Boolean) as number[][]; return <g key={s.k}>{!j && p.length > 1 && <path d={`${curve(p)}L${p.at(-1)![0]},${y(0)}L${p[0][0]},${y(0)}Z`} fill={`url(#${id})`} />}<path d={p.length ? curve(p) : ""} strokeDasharray={s.dash ? "4 4" : undefined} fill="none" stroke={s.c || INK[j]} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />{data.map((d, i) => d[s.k] != null && (at === i || i === n - 1 || d[s.k] < 0 || p.length === 1) && <line key={i} x1={i * 10 + 5} x2={i * 10 + 5} y1={y(d[s.k])} y2={y(d[s.k])} stroke={d[s.k] < 0 ? "var(--bad-dot)" : s.c || INK[j]} strokeWidth={at === i ? 11 : 8} strokeLinecap="round" vectorEffect="non-scaling-stroke" />)}</g>; })}</svg>}
        {target && target.v >= lo && target.v <= hi && <hr className="goal" style={{ top: `${y(target.v)}%` }} />}
        {one && <Tip n={n} at={at!}><b>{one.long || one.label}{one.part && " so far"}</b>{series.map((s) => <div key={s.k}>{series.length > 1 && <span className="soft">{s.label} </span>}{fmt(one[s.k])}</div>)}{one.note && <div className="soft">{one.note}</div>}</Tip>}
      </div></div>
    <div className="labels tiny faint" aria-hidden style={{ gridTemplateColumns: `repeat(${n},minmax(0,1fr))` }}>{data.map((d, i) => <span key={i} className={at === i ? "on" : ""}>{i % every ? "" : d.label}</span>)}</div></div>;
}
/** Months from the server, ready for a chart. The current month is drawn as unfinished. */
export const months = (rows: Any[], map: (r: Any) => Any = (r) => ({ v: r.v })) => rows.map((r, i) => ({ label: month(r.m), long: month(r.m, true), m: r.m, part: i === rows.length - 1 && r.m === new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 7), ...map(r) }));

/** Parts of a whole in one bar. At most six parts, each named with its figure, so nothing depends on colour. */
const SHADES = ["#14347f", "#2b62d0", "#2f95de", "#8fc4ee", "#8b97b3", "#c9d2e3"], AGE = ["#2b62d0", "#ffc94d", "#e39a2d", "#d2632f", "#b3261a"];
export function Split({ parts, unit = "money", age, go }: { parts: { label: string; v: number; href?: string }[]; unit?: string; age?: boolean; go?: (p: Any) => void }) {
  const sum = parts.reduce((a, p) => a + p.v, 0), nav = useGo(); if (!sum) return <p className="soft small">Nothing here right now.</p>; const c = age ? AGE : SHADES;
  return <div className="split"><div className="sb" aria-hidden>{parts.map((p, i) => p.v > 0 && <i key={p.label} title={`${p.label}: ${val(p.v, unit)}`} style={{ flexGrow: p.v, background: c[i % c.length] }} />)}</div><div className="sl">{parts.map((p, i) => { if (!p.v) return null; const X = p.href || go ? "button" : "div"; return <X key={p.label} {...(X === "button" ? { onClick: () => (go ? go(p) : nav(p.href!)) } : {})} className={p.v ? "" : "nil"}><i style={{ background: c[i % c.length] }} /><span className="grow trunc">{p.label}</span><b className="num">{val(p.v, unit)}</b><span className="num faint small">{Math.round((100 * p.v) / sum)}%</span></X>; })}</div></div>;
}
/** A whole and its parts, for at most six. Every part is named with its figure beside the ring; pointing at one picks it out. */
const RING = ["#2b62d0", "#8fb4f0", "#ffc94d", "#d97706", "#b3261a", "#b4bfd2"];
export function Ring({ parts, unit = "count", total, label, age }: { parts: { label: string; v: number; href?: string; c?: string }[]; unit?: string; total?: ReactNode; label: string; age?: boolean }) {
  const go = useGo(), [on, set] = useState(-1), sum = parts.reduce((a, p) => a + p.v, 0), c = (p: Any, i: number) => p.c || (age ? AGE : RING)[i % 6], some = parts.filter((p) => p.v > 0).length; let at = 0; if (!sum) return <p className="soft small">Nothing here right now.</p>; const one = parts[on];
  return <div className="ringbox"><div className="ring"><svg viewBox="0 0 42 42" aria-hidden>{parts.map((p, i) => { const w = (100 * p.v) / sum, from = at; at += w; return p.v > 0 && <circle key={p.label} className={on === i ? "on" : ""} cx="21" cy="21" r="15.9155" stroke={c(p, i)} strokeDasharray={`${Math.max(0.6, w - (some > 1 ? 0.9 : 0))} 100`} strokeDashoffset={-from} style={{ animationDelay: `${i * 60}ms` }} />; })}</svg><span><b className="num">{one ? `${Math.round((100 * one.v) / sum)}%` : total ?? val(sum, unit)}</b><span className="tiny soft">{one ? one.label : label}</span></span></div>
    <div className="sl">{parts.map((p, i) => { if (!p.v) return null; const X = p.href ? "button" : "div"; return <X key={p.label} className={p.v ? "" : "nil"} onPointerEnter={() => set(p.v ? i : -1)} onPointerLeave={() => set(-1)} {...(p.href ? { onClick: () => go(p.href!) } : {})}><i style={{ background: c(p, i) }} /><span className="grow trunc">{p.label}</span><b className="num">{val(p.v, unit)}</b><span className="num faint small" style={{ minWidth: 32, textAlign: "right" }}>{Math.round((100 * p.v) / sum)}%</span></X>; })}</div></div>;
}
/** Work laid over the weeks it spans, with a line for today. Colour says whether the next step is late, and the bar says it in words. */
export function Plan({ rows, weeks = 8 }: { rows: { id: string; label: string; sub?: string; from: string; to: string; tone: string; text: string; more?: string; href: string }[]; weeks?: number }) {
  const go = useGo(), DAY = 864e5, now = Date.parse(new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10)), mon = now - ((new Date(now).getUTCDay() + 6) % 7) * DAY - 14 * DAY, span = weeks * 7 * DAY, pos = (t: number) => Math.max(0, Math.min(100, ((t - mon) / span) * 100)), W = [...Array(weeks)].map((_, i) => new Date(mon + i * 7 * DAY)), name = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
  return <div className="plan" tabIndex={0} role="group" aria-label="Plan by week"><div className="in2"><div className="pr top"><span>School</span><div className="lane wk">{W.map((d, i) => <span key={i}>{name(d)}{i === 2 && <> <small>this week</small></>}</span>)}</div></div>
    {rows.map((r, i) => { const a = pos(Date.parse(r.from)), z = Math.max(a + 11, pos(Date.parse(r.to) + DAY)), left = Math.min(a, 100 - (z - a)); return <div className="pr" key={r.id}><span className="trunc"><span style={{ fontWeight: 560 }}>{r.label}</span>{r.sub && <><br /><span className="small soft sub0">{r.sub}</span></>}</span><div className="lane">{W.map((_, j) => <i key={j} />)}<button className={"bk " + r.tone} title={`${r.text}${r.more ? `, ${r.more}` : ""}`} style={{ left: `calc(${left}% + 3px)`, width: `calc(${z - a}% - 6px)`, animationDelay: `${Math.min(i * 28, 280)}ms` }} onClick={() => go(r.href)}>{r.text}{r.more && <em>{r.more}</em>}</button></div></div>; })}
    <span className="nowl" aria-hidden style={{ left: `calc(var(--pc) + (100% - var(--pc)) * ${(pos(now + DAY / 2) / 100).toFixed(4)})` }} /></div></div>;
}
/** The largest few, side by side. */
export function Rank({ rows, unit = "money", go, empty = "Nothing here yet." }: { rows: { id?: string; label: ReactNode; v: number; sub?: ReactNode; tone?: string; right?: ReactNode }[]; unit?: string; go?: (r: Any) => (() => void) | undefined; empty?: ReactNode }) {
  const top = Math.max(1, ...rows.map((r) => Math.abs(r.v))); return rows.length ? <div className="rank">{rows.map((r, i) => { const f = go?.(r), X = f ? "button" : "div"; return <X key={r.id || i} {...(f ? { onClick: f } : {})} className={f ? "go" : ""}><span className="rt"><span className="grow trunc">{r.label}</span>{r.sub && <span className="small soft">{r.sub}</span>}<b className="num">{r.right ?? val(r.v, unit)}</b></span><Meter v={Math.abs(r.v) / top} t={r.tone} /></X>; })}</div> : <p className="soft small" style={{ padding: "8px 0" }}>{empty}</p>;
}
/* ── what needs attention ── */
const MARK: Any = { bad: [CircleAlert, "Critical"], warn: [TriangleAlert, "Needs a look"], ok: [Check, "Going well"] };
export const Mark = ({ t }: { t: string }) => { const I = MARK[t][0]; return <span className={"mark " + t} role="img" aria-label={MARK[t][1]}><I /></span>; };
/** What is wrong, why, and the one place to act on it. */
export const Insight = ({ r, dept }: { r: Any; dept?: string }) => { const go = useGo(); return <button className="item go insight" title={r.act} onClick={() => go(r.href)}><Mark t={r.tone} /><span className="grow"><span className="it">{r.title}</span><span className="sub">{r.why}</span></span>{dept && <span className="small soft hidephone">{dept}</span>}<span className="act"><span className="vh">{r.act}</span><ChevronRight aria-hidden /></span></button>; };
export function Insights({ rows, most = 5, names, empty = "Nothing needs your attention. HQ checks late work, results, money and waiting items." }: { rows: Any[]; most?: number; names?: Any; empty?: string }) {
  const [all, show] = useState(false), list = all ? rows : rows.slice(0, most); return <div className="list">{list.map((r) => <Insight key={r.id} r={r} dept={names?.[r.dept]} />)}{!rows.length && <Empty>{empty}</Empty>}{rows.length > most && <button className="item go more" onClick={() => show(!all)}>{all ? "Show fewer" : `Show all ${rows.length}`}</button>}</div>;
}
/** A check with a plain answer, used where a school, person or department is summed up. */
export const Check1 = ({ t, l, v, go }: { t: string; l: string; v: ReactNode; go?: () => void }) => { const X = go ? "button" : "div"; return <X className={"check1" + (go ? " go" : "")} onClick={go}><i className={"dotc " + t} aria-hidden /><span className="ck-l">{l}</span><span className={"ck-v " + (t === "bad" ? "bad" : t === "warn" ? "warn" : "")}>{v}</span></X>; };
/** The way back up from a detail page, named for where it goes. */
export const Back = ({ to, children }: { to: string; children: ReactNode }) => { const go = useGo(); return <button className="back" onClick={() => go(to)}><ChevronLeft aria-hidden />{children}</button>; };
export { DeptIcon, Pill };
