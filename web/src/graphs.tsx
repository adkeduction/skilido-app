// Charts chosen by what the data is: a funnel for stages, a calendar for days, a grid for two kinds of thing at once, levels for stock.
// Every figure is also written out, so nothing depends on colour or on pointing at it.
import { useId, useState, type ReactNode } from "react"; import { ArrowRight, type LucideIcon } from "lucide-react";
import { big, day, s, val, type Any } from "./lib.tsx"; import { Empty, Seg, useGo } from "./ui.tsx"; import { Delta, steps } from "./viz.tsx"; import "./graphs.css"; import "./polish.css";

/** One row of the page: cells sit on twelve columns and always share a top and a bottom edge. */
export const Row = ({ children }: { children: ReactNode }) => <div className="gr-row">{children}</div>;
export const Cell = ({ w, children }: { w: number; children: ReactNode }) => <div className={"gr-cell w" + w}>{children}</div>;
/** A box with a title, an optional line under it and one thing on the right. */
export const Box = ({ title, note, act, children, cls = "" }: { title: string; note?: ReactNode; act?: ReactNode; children: ReactNode; cls?: string }) => <section className={"cardx gbox " + cls}><header><div><h2>{title}</h2>{note && <p className="small soft">{note}</p>}</div>{act}</header>{children}</section>;
export const More = ({ to, children }: { to: string; children: ReactNode }) => { const go = useGo(); return <button type="button" className="btn s" onClick={() => go(to)}>{children}</button>; };

/** Skilido's own staircase, blue up to yellow. Only behind the one leading card. */
const Climb = () => <span className="climb" aria-hidden>{[...Array(8)].map((_, i) => <i key={i} />)}</span>;
export type Top = { I: LucideIcon; title: string; sub: ReactNode; v: ReactNode; now?: any; was?: any; unit?: string; up?: boolean; vs?: string; note?: ReactNode; go: string; act: string };
/** The three figures this portal is run by. The first leads. */
export function Tops({ rows }: { rows: (Top | null | false | undefined)[] }) {
  const go = useGo(), all = rows.filter(Boolean) as Top[];
  return <div className={"tops n" + all.length}>{all.map((r, i) => <button type="button" key={r.title} className={"top1" + (i ? "" : " lead")} onClick={() => go(r.go)}><span className="tb">{!i && <Climb />}<span className="th"><i className="ti" aria-hidden><r.I /></i><span><b>{r.title}</b><span>{r.sub}</span></span></span><span className="tv"><strong className="num">{r.v}</strong>{r.was !== undefined ? <Delta v={r.now} was={r.was} unit={r.unit} up={r.up} vs={r.vs} /> : r.note && <span className="tn">{r.note}</span>}</span></span><span className="tf">{r.act}<ArrowRight aria-hidden /></span></button>)}</div>;
}

export type Bar = { label: string; long?: string; v: number; /** part of the month still to come */ part?: boolean; /** the whole that v is out of, drawn behind it */ of?: number; parts?: { label: string; v: number; c: string }[]; tip?: [string, ReactNode][]; href?: string };
export type View = { id: string; label: string; head: ReactNode; sub?: ReactNode; unit?: string; bars: Bar[]; legend?: { label: string; c: string }[] };
/** Wide columns under one headline. The newest full column is lit until you point at another; press to open what is behind it. */
export function Columns({ title, views, h = 232 }: { title: string; views: (View | null | false | undefined)[]; h?: number }) {
  const all = views.filter(Boolean) as View[], [on, set] = useState(all[0]?.id), [at, point] = useState<number | null>(null), go = useGo(), v = all.find((x) => x.id === on) || all[0]; if (!v) return null;
  const B = v.bars, n = B.length, unit = v.unit || "count", any = B.some((b) => b.v || b.of), t = any ? steps(0, Math.max(1, ...B.map((b) => Math.max(b.v, b.of || 0))), unit) : [0], top = t.at(-1) || 1, rest = Math.max(0, B.reduce((a, b, i) => (b.v ? i : a), 0)), lit = at ?? rest, one = at != null ? B[at] : null, tick = (x: number) => (unit === "money" ? big(x).replace("₹0", "0") : val(x, unit));
  return <section className="cardx gbox colbox"><header><div><h2>{title}</h2></div>{all.length > 1 && <Seg label={title} v={v.id} set={(x) => { set(x); point(null); }} o={all.map((x) => [x.id, x.label])} />}</header><div className="chead" key={v.id}><strong className="num">{v.head}</strong>{v.sub && <span className="soft">{v.sub}</span>}</div>
    {v.legend && <div className="legend">{v.legend.map((l) => <span key={l.label}><i style={{ background: l.c }} />{l.label}</span>)}</div>}
    {!any ? <Empty>Nothing recorded in this period.</Empty> : <div className="cplot" key={v.id + n} style={{ "--h": h + "px" } as Any}><div className="cy tiny faint num" aria-hidden>{t.map((x) => <span key={x} style={{ bottom: `${(x / top) * 100}%` }}>{tick(x)}</span>)}</div>
      <div className="cx" role="group" aria-label={title} onPointerLeave={() => point(null)} onKeyDown={(e) => { if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return; e.preventDefault(); const k = Math.max(0, Math.min(n - 1, lit + (e.key === "ArrowRight" ? 1 : -1))); (e.currentTarget.children[k] as HTMLElement)?.focus(); }}>{B.map((b, i) => { const say = `${b.long || b.label}${b.part ? " so far" : ""}: ${val(b.v, unit)}${b.of != null ? ` of ${val(b.of, unit)}` : ""}${(b.parts || []).filter((p) => p.v).map((p) => `, ${p.label} ${val(p.v, unit)}`).join("")}`;
        return <button type="button" key={b.label + i} className={"c1 " + (lit === i ? "on" : "") + (b.part ? " part" : "")} tabIndex={i === lit ? 0 : -1} aria-label={say} onPointerEnter={() => point(i)} onFocus={() => point(i)} onBlur={() => point(null)} onClick={() => (b.href ? go(b.href) : point(i))} style={{ cursor: b.href ? "pointer" : "default" }}><span className="cs">{b.of != null && b.of > 0 && <i className="whole" style={{ height: `${(b.of / top) * 100}%`, animationDelay: `${i * 35}ms` }} />}{b.v > 0 && <i className={"bar" + (b.parts ? " many" : "")} style={{ height: `max(4px,${(b.v / top) * 100}%)`, animationDelay: `${i * 35}ms` }}>{b.parts?.filter((p) => p.v).map((p) => <em key={p.label} style={{ flexGrow: p.v, background: p.c }} />)}</i>}{(lit === i || n <= 7) && b.v > 0 && at == null && <b className="cv num" style={{ bottom: `${(Math.max(b.v, b.of || 0) / top) * 100}%` }}>{val(b.v, unit)}</b>}</span><span className="cl">{b.label}</span></button>; })}</div>
      {one && <div className="dtip num" aria-hidden style={at! < n / 2 ? { left: `calc(var(--cy) + (100% - var(--cy)) * ${(at! + 1) / n} + 6px)` } : { right: `calc((100% - var(--cy)) * ${(n - at!) / n} + 6px)` }}><b>{one.long || one.label}{one.part && " so far"}</b>{(one.tip || [[v.label, val(one.v, unit)], ...(one.parts || []).filter((p) => p.v).map((p) => [p.label, val(p.v, unit)])] as [string, ReactNode][]).map(([l, x]) => <span key={l}><i>{l}</i>{x}</span>)}</div>}</div>}</section>;
}

/** How far things get. Each step counts everything that reached it, so a step is never bigger than the one before. */
export function Funnel({ steps: S, unit = "count" }: { steps: { id: string; label: string; v: number; sub?: ReactNode; href?: string }[]; unit?: string }) {
  const go = useGo(), id = useId(), top = Math.max(1, S[0]?.v || 0), n = S.length, y = (v: number) => Math.max(1.5, (v / top) * 46); if (!S[0]?.v) return <Empty>Nothing has started yet.</Empty>;
  const edge = (sgn: number) => S.map((x, i) => { const a = 50 + sgn * y(x.v), b = 50 + sgn * y(S[i + 1]?.v ?? x.v), X = i * 100; return `L${X + 62},${a}C${X + 82},${a} ${X + 82},${b} ${X + 100},${b}`; });
  const up = `M0,${50 - y(S[0].v)}${edge(-1).join("")}`, back = S.map((x, i) => ({ a: 50 + y(x.v), b: 50 + y(S[i + 1]?.v ?? x.v), X: i * 100 })).reverse().map((p) => `L${p.X + 100},${p.b}C${p.X + 82},${p.b} ${p.X + 82},${p.a} ${p.X + 62},${p.a}L${p.X},${p.a}`).join("");
  return <div className="fun" style={{ "--n": n } as Any}><svg viewBox={`0 0 ${n * 100} 100`} preserveAspectRatio="none" aria-hidden><defs><linearGradient id={id}><stop offset="0" stopColor="#4a6cf0" /><stop offset=".35" stopColor="#54a5c4" /><stop offset=".68" stopColor="#7dc67b" /><stop offset="1" stopColor="#e6d05f" /></linearGradient></defs><path d={`${up}${back}Z`} fill={`url(#${id})`} /></svg>
    {S.map((x, i) => { const X = x.href ? "button" : "div"; return <X key={x.id} {...(x.href ? { type: "button" as const, onClick: () => go(x.href!) } : {})} className="f1"><span className="fl">{x.label}</span><b className="num">{val(x.v, unit)}</b><span className="fb" aria-hidden><i style={{ width: `${Math.max(3, (x.v / top) * 100)}%`, animationDelay: `${i * 60}ms` }} /></span><span className="fp num">{i ? `${Math.round((100 * x.v) / top)}%` : "100%"}</span>{x.sub && <span className="fs num">{x.sub}</span>}</X>; })}</div>;
}

const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** Five weeks of days. Darker means more; the number says how many. */
export function Days({ from, to, today, days, what, whats, pct }: { from: string; to: string; today: string; days: { d: string; n: number }[]; what: string; whats?: string; pct?: boolean }) {
  const [on, set] = useState(""), top = Math.max(4, ...days.map((x) => x.n)), list: string[] = []; for (let x = Date.parse(from); x <= Date.parse(to); x += 864e5) list.push(new Date(x).toISOString().slice(0, 10));
  const get = (d: string) => days.find((x) => x.d === d)?.n, sum = days.reduce((a, x) => a + x.n, 0), said = (d: string) => { const n = get(d); return `${day(d)}: ${pct ? (n == null ? "nothing recorded" : `${n}% ${what}`) : n ? s(n, what, whats) : `no ${whats || what + "s"}`}`; };
  // attendance sits near the top of the scale, so its shades start at half
  const shade = (n?: number) => (!n ? 0 : pct ? (n >= 95 ? 4 : n >= 85 ? 3 : n >= 70 ? 2 : 1) : Math.max(1, Math.ceil((n / top) * 4)));
  return <div className="days"><div className="dg" role="group" aria-label={`${whats || what + "s"} by day`} onPointerLeave={() => set("")}>{DOW.map((d) => <span key={d} className="dh">{d}</span>)}{list.map((d, i) => { const n = get(d); return <button type="button" key={d} className={`d1 s${shade(n)}${d === today ? " now" : ""}${on === d ? " on" : ""}`} aria-label={said(d)} onPointerEnter={() => set(d)} onFocus={() => set(d)} onClick={() => set(d)} style={{ animationDelay: `${i * 10}ms` }}><small>{+d.slice(8)}</small>{!!n && <b className="num">{n}{pct && "%"}</b>}</button>; })}</div><p className="dsay small soft" aria-live="polite">{on ? said(on) : pct ? "Choose a day to read it" : `${s(sum, what, whats)} in these five weeks`}</p></div>;
}

/** Two kinds of thing at once: where they meet, how many. */
export function Matrix({ rows, cols, data, what, whats, tone, go }: { rows: string[]; cols: { id: string; label: string }[]; data: { a: string; b: string; n: number }[]; what: string; whats?: string; /** shades by column, for how serious it is */ tone?: Record<string, string>; go?: (a: string, b: string) => string }) {
  const nav = useGo(), top = Math.max(3, ...data.map((x) => x.n));
  return <div className="mx" style={{ gridTemplateColumns: `minmax(76px,auto) repeat(${cols.length},minmax(0,1fr))` }} role="group" aria-label={whats || what + "s"}><span />{cols.map((c) => <span key={c.id} className="mh">{c.label}</span>)}{rows.map((r, i) => [<span key={r} className="mr">{r}</span>, ...cols.map((c, j) => { const n = data.find((x) => x.a === r && x.b === c.id)?.n || 0, X = n && go ? "button" : "span"; return <X key={r + c.id} className={"m1 " + (n ? (tone?.[c.id] || "") : "nil")} style={{ "--k": `${18 + Math.round((n / top) * 62)}%`, animationDelay: `${(i + j) * 30}ms` } as Any} aria-label={`${r}, ${c.label}: ${n ? s(n, what, whats) : "none"}`} {...(X === "button" ? { onClick: () => nav(go!(r, c.id)) } : {})}><b className="num">{n || ""}</b></X>; })])}</div>;
}

/** Stock against the level where more is ordered. All bars share one scale: how many times that level is left. */
export function Levels({ rows }: { rows: { id: string; label: string; v: number; at: number | null; href: string }[] }) {
  const go = useGo(); return <div className="lev">{rows.map((r, i) => { const x = r.at ? r.v / r.at : null, t = x == null ? "" : x <= 1 ? "bad" : x <= 1.5 ? "warn" : ""; return <button type="button" key={r.id} onClick={() => go(r.href)}><span className="row"><span className="grow trunc">{r.label}</span><b className={"num " + t}>{r.v.toLocaleString("en-IN")}</b><span className="small soft num">{r.at ? `order at ${r.at.toLocaleString("en-IN")}` : "no order level"}</span></span><span className="lb" aria-hidden><i className={t} style={{ width: `${x == null ? 100 : Math.max(2, Math.min(1, x / 5) * 100)}%`, opacity: x == null ? 0.25 : 1, animationDelay: `${i * 45}ms` }} />{x != null && <em />}</span></button>; })}</div>;
}

/** Steps in a line, with how many are at each and how many of those are late. */
export function Track({ steps: S }: { steps: { id: string; label: string; n: number; late?: number; href: string }[] }) {
  const go = useGo(), top = Math.max(1, ...S.map((x) => x.n)); return <div className="trk" style={{ gridTemplateColumns: `repeat(${S.length},minmax(0,1fr))` }}>{S.map((x, i) => <button type="button" key={x.id} disabled={!x.n} onClick={() => go(x.href)}><span className="tk"><i style={{ "--z": `${x.n ? 38 + Math.round((x.n / top) * 26) : 30}px`, animationDelay: `${i * 60}ms` } as Any} className={x.n ? "" : "nil"}><b className="num">{x.n}</b></i></span><span className="tl">{x.label}</span><span className={"small " + (x.late ? "bad" : "faint")}>{x.late ? `${x.late} late` : x.n ? "on time" : "none"}</span></button>)}</div>;
}

export type TileRow = { id: string; I?: LucideIcon; label: string; v: ReactNode; sub?: ReactNode; state?: string; word?: string; /** 0 to 1 */ ring?: number | null; of?: string; href?: string };
/** Small figures of the same kind, side by side. */
export function Tiles({ rows, cols = 2 }: { rows: TileRow[]; cols?: number }) {
  const go = useGo(); return <div className="tiles" style={{ "--cols": cols } as Any}>{rows.map((r, i) => { const X = r.href ? "button" : "div"; return <X key={r.id} {...(r.href ? { type: "button" as const, onClick: () => go(r.href!) } : {})} className="tile1" style={{ animationDelay: `${i * 30}ms` }}><span className="tt">{r.I && <i aria-hidden><r.I /></i>}<span className="grow trunc">{r.label}</span></span><strong className="num">{r.v}</strong>{r.sub && <span className="ts">{r.sub}</span>}{r.ring != null && <span className="tmeter"><span><i className={(r.ring ?? 0) >= 1 ? "ok" : ""} style={{ clipPath: `inset(0 ${(1 - Math.max(0, Math.min(1, r.ring))) * 100}% 0 0 round 99px)` }} /></span><small className="num">{Math.round(Math.max(0, Math.min(1, r.ring)) * 100)}% {r.of || "of targets met"}</small></span>}{r.word && <span className={"tw " + (r.state || "")}>{r.word}</span>}</X>; })}</div>;
}

/** From what came in to what is left: the share kept as one bar, then each cost by size. */
export function Bridge({ start, less, end, unit = "money" }: { start: { label: string; v: number; href?: string }; less: { label: string; v: number; href?: string }[]; end: { label: string; v: number; href?: string }; unit?: string }) {
  const go = useGo(), spent = less.reduce((a, x) => a + x.v, 0), most = Math.max(1, ...less.map((x) => x.v)), kept = start.v > 0 ? Math.max(0, Math.min(1, end.v / start.v)) : 0, pct = (v: number) => (start.v ? `${Math.round((1000 * v) / start.v) / 10}%` : "");
  if (!start.v && !less.length) return <Empty>Nothing is recorded for this month yet.</Empty>;
  return <div className="flowb">
    <button type="button" className="fl-top" onClick={() => end.href && go(end.href)}><b className={"num" + (end.v < 0 ? " bad" : "")}>{val(Math.abs(end.v), unit)}</b><span>{end.v < 0 ? "short, after spending " : "left of "}<em className="num">{val(end.v < 0 ? spent : start.v, unit)}</em>{end.v < 0 ? ` against ${val(start.v, unit)} income` : " income"}</span></button>
    <div className="fl-bar" role="img" aria-label={`${pct(end.v)} of income left`}>{kept > 0 && <i className="kept" style={{ flexGrow: kept }} />}<i className="cost" style={{ flexGrow: Math.max(0.01, 1 - kept) }} /></div>
    <div className="fl-rows">{less.map((x) => <button type="button" key={x.label} onClick={() => x.href && go(x.href)}><span className="trunc">{x.label}</span><span className="fl-track" aria-hidden><i style={{ width: `${Math.max(2, (100 * x.v) / most)}%` }} /></span><b className="num">{val(x.v, unit)}</b><small className="num">{pct(x.v)}</small></button>)}</div>
  </div>;
}
/** Money that will go out, one line each, with the total first. */
export function Outgoing({ rows, total }: { rows: TileRow[]; total: string }) {
  const go = useGo(); return <div className="outg"><p className="og-total"><b className="num">{total}</b><span>to pay in all</span></p>{rows.map((r) => <button type="button" key={r.id} onClick={() => r.href && go(r.href)}>{r.I && <i aria-hidden><r.I /></i>}<span className="grow"><span>{r.label}</span><small>{r.sub}</small></span><b className="num">{r.v}</b></button>)}</div>;
}

/** A run of days with today marked: how much time has gone, without calling it progress. */
export const Pips = ({ n, at }: { n: number; at: number }) => <div className="pips" role="img" aria-label={`Day ${at} of ${n}`}>{[...Array(n)].map((_, i) => <i key={i} className={i + 1 < at ? "gone" : i + 1 === at ? "now" : ""} style={{ animationDelay: `${i * 25}ms` }} />)}</div>;
