// The boxes the overviews are made of: panels that slide, a gauge, blocks, a goal, one stack of cards, and slide to approve.
import { useEffect, useRef, useState, type ReactNode } from "react"; import { animate, motion, useMotionValue, useTransform } from "motion/react"; import { Check, ChevronsRight } from "lucide-react";
import { toast, val, type Any } from "./lib.tsx"; import { Seg, useGo } from "./ui.tsx";
const still = () => matchMedia("(prefers-reduced-motion:reduce)").matches;

export type Panel = { id: string; label: string; note?: ReactNode; body: ReactNode };
/** One box, several charts. A press on a name slides to it; on a touch screen it follows the finger. */
export function Slides({ title, panels }: { title: string; panels: (Panel | null | false | undefined)[] }) {
  const all = panels.filter(Boolean) as Panel[], [on, set] = useState(all[0]?.id), box = useRef<HTMLDivElement>(null), aim = useRef<number | null>(null), i = Math.max(0, all.findIndex((p) => p.id === on));
  const go = (id: string) => { const n = all.findIndex((p) => p.id === id), b = box.current!; aim.current = n; set(id); b.scrollTo({ left: n * b.clientWidth, behavior: still() ? "auto" : "smooth" }); };
  const moved = () => { const b = box.current!, n = Math.round(b.scrollLeft / b.clientWidth); if (aim.current != null) { if (Math.abs(b.scrollLeft - aim.current * b.clientWidth) < 2) aim.current = null; return; } if (all[n] && all[n].id !== on) set(all[n].id); };
  useEffect(() => { const b = box.current; if (!b) return; const o = new ResizeObserver(() => { b.scrollLeft = b.dataset.at ? +b.dataset.at * b.clientWidth : 0; }), free = () => { aim.current = null; }; o.observe(b); b.addEventListener("pointerdown", free); b.addEventListener("wheel", free, { passive: true }); return () => { o.disconnect(); b.removeEventListener("pointerdown", free); b.removeEventListener("wheel", free); }; }, []);
  if (!all.length) return null;
  return <section className="cardx slides"><header><div><h2>{title}</h2>{all[i].note && <p className="small soft">{all[i].note}</p>}</div>{all.length > 1 && <Seg label={title} v={all[i].id} set={go} o={all.map((p) => [p.id, p.label])} />}</header>
    <div className="track2" ref={box} data-at={i} onScroll={moved}>{all.map((p, n) => <div key={p.id} inert={n !== i} aria-hidden={n !== i || undefined}>{p.body}</div>)}</div></section>;
}

export type Part = { label: string; v: number; c?: string; href?: string };
const TRIO = ["var(--c1)", "var(--c2)", "var(--c3)"];
/** Up to three parts of a whole on a half circle. The figure in the middle is the part being looked at. */
export function Gauge({ title, note, parts, unit = "count", empty = "Nothing to show yet." }: { title: string; note?: ReactNode; parts: Part[]; unit?: string; empty?: string }) {
  const go = useGo(), some = parts.filter((p) => p.v > 0), sum = some.reduce((a, p) => a + p.v, 0), [on, set] = useState(""), one = some.find((p) => p.label === on) || some[0];
  // a very small part is still drawn wide enough to see; its figure is always written beside its name
  const raw = some.map((p) => Math.max(0.075, p.v / sum)), all = raw.reduce((a, x) => a + x, 0); let at = 0;
  return <section className="cardx gaugebox"><header><h2>{title}</h2>{note && <span className="small soft">{note}</span>}</header>{!sum ? <p className="soft small">{empty}</p> : <><div className="gauge"><svg viewBox="0 0 220 122" aria-hidden><path className="rail" d="M38 110A72 72 0 0 1 182 110" />{some.map((p, i) => { const w = (raw[i] / all) * 100, from = at; at += w; const cap = 2.4, a = from + (i ? cap + 0.9 : cap), len = Math.max(0.01, w - (i ? cap + 0.9 : cap) - (i < some.length - 1 ? cap + 0.9 : cap)); return <path key={p.label} className={one === p ? "arc" : "arc dim"} d="M20 110A90 90 0 0 1 200 110" pathLength={100} stroke={p.c || TRIO[parts.indexOf(p) % 3]} strokeDasharray={`${len} 200`} strokeDashoffset={-a} style={{ animationDelay: `${i * 90}ms` }} />; })}</svg><div aria-live="polite"><b className="num">{val(one.v, unit)}</b><span>{one.label}</span></div></div>
    <div className="gkey">{parts.map((p, i) => <button type="button" key={p.label} aria-pressed={one === p} disabled={!p.v} onPointerEnter={() => p.v && set(p.label)} onFocus={() => p.v && set(p.label)} onClick={() => (p.href ? go(p.href) : set(p.label))} title={p.href ? "Open these" : undefined}><i style={{ background: p.c || TRIO[i % 3] }} />{p.label} <b className="num">{val(p.v, unit)}</b></button>)}</div></>}</section>;
}

/** A few amounts side by side as solid blocks, from zero. `soft` is hatched: money or work that is left, not used. */
export function Blocks({ title, note, big, parts, unit = "money" }: { title: string; note?: ReactNode; big?: ReactNode; parts: { label: string; v: number; tag?: string; soft?: boolean; bad?: boolean; href?: string }[]; unit?: string }) {
  const go = useGo(), top = Math.max(1, ...parts.map((p) => Math.abs(p.v)));
  return <section className="cardx blockbox"><header><h2>{title}</h2>{note && <span className="small soft">{note}</span>}</header>{big != null && <b className="num bigfig">{big}</b>}
    <div className="blocks" style={{ gridTemplateColumns: `repeat(${parts.length},minmax(0,1fr))` }}>{parts.map((p, i) => { const X = p.href ? "button" : "div"; return <X key={p.label} {...(p.href ? { type: "button" as const, onClick: () => go(p.href!) } : {})}><span className="bt"><b className="num">{val(p.v, unit)}</b><span className="trunc">{p.label}</span></span><span className="bb">{p.v !== 0 && <i className={p.bad ? "bad" : p.soft ? "soft" : "k" + (i % 3)} style={{ height: `${(Math.abs(p.v) / top) * 100}%`, animationDelay: `${i * 60}ms` }}>{p.tag && <em className="num">{p.tag}</em>}</i>}</span></X>; })}</div></section>;
}

/** How far towards one goal, with one plain line under it. */
export function Goal({ title, v, of, at, foot, tone = "", href }: { title: string; v: ReactNode; of: ReactNode; /** 0 to 1, or nothing when it can't be worked out */ at: number | null; foot?: ReactNode; tone?: string; href?: string }) {
  const go = useGo(), body = <><header><h2>{title}</h2></header><b className="num bigfig">{v}</b><span className="soft">{of}</span>{at != null && <><span className="goalbar" aria-hidden><i style={{ transform: `translateX(${Math.min(1, Math.max(0, at)) * 100 - 100}%)` }} /></span>{v !== `${Math.round(at * 100)}%` && <span className="row goalrow"><span className="soft grow">Progress</span><b className="num">{Math.round(at * 100)}%</b></span>}</>}{foot && <span className={"goalfoot " + tone}>{foot}</span>}</>;
  return href ? <button type="button" className="cardx goalbox" onClick={() => go(href)}>{body}</button> : <section className="cardx goalbox">{body}</section>;
}

/** Used once, for the next renewals in Finance. The front card opens its record; a press on one behind brings it forward. */
export function Stack({ title, note, cards }: { title: string; note?: ReactNode; cards: { id: string; label: string; tag?: string; v: ReactNode; sub?: ReactNode; go: () => void }[] }) {
  const list = cards.slice(0, 3), rest = cards.slice(3, 7), [front, set] = useState(""), at = list.findIndex((c) => c.id === front), order = at < 0 ? list : [list[at], ...list.filter((_, i) => i !== at)], n = list.length;
  return <section className="cardx stackbox"><header><h2>{title}</h2>{note && <span className="small soft">{note}</span>}</header>{!n ? <p className="soft small">No renewal is due in the next 30 days.</p> : <div className="pile2" style={{ height: 176 + (n - 1) * 48 }}>{list.map((c) => { const d = order.indexOf(c); return <button type="button" key={c.id} className={"z" + d} style={{ transform: `translateY(${(n - 1 - d) * 48}px)`, zIndex: 3 - d }} onClick={() => (d ? set(c.id) : c.go())} aria-label={d ? `Show ${c.label}` : `Open ${c.label}`}><span className="row"><b className="grow trunc">{c.label}</b><span>{c.tag}</span></span><strong className="num">{c.v}</strong><span>{c.sub}</span></button>; })}</div>}{!!rest.length && <div className="inlist">{rest.map((c) => <button type="button" className="item go" key={c.id} onClick={c.go}><span className="grow trunc">{c.label}</span><span className="small soft">{c.tag}</span><b className="num">{c.v}</b></button>)}</div>}</section>;
}

/** Slide to approve, for a phone. Letting go early springs back. A keyboard press works too; a plain tap only shows which way to slide. */
export function SlideTo({ label, run }: { label: string; run: () => Promise<any> }) {
  const x = useMotionValue(0), box = useRef<HTMLDivElement>(null), d = useRef<{ x: number; id: number } | null>(null), [st, set] = useState<"" | "busy" | "done">(""), room = () => box.current!.clientWidth - 58, fade = useTransform(x, (v) => 1 - Math.min(1, v / 130)), back = () => animate(x, 0, { type: "spring", bounce: 0, duration: 0.4 });
  const go = async () => { if (st) return; set("busy"); animate(x, room(), { duration: 0.16 }); try { await run(); set("done"); } catch (e: any) { set(""); back(); if (e?.message) toast(e.message, true); } };
  return <div className={"slideto " + st} ref={box}><motion.span style={{ opacity: st ? 1 : fade }}>{st === "done" ? "Done" : st ? "Saving" : label}</motion.span><motion.button type="button" aria-label={label} style={{ x }} disabled={!!st}
    onPointerDown={(e) => { x.stop(); d.current = { x: e.clientX - x.get(), id: e.pointerId }; e.currentTarget.setPointerCapture(e.pointerId); e.stopPropagation(); }} onPointerMove={(e) => { if (d.current) x.set(Math.max(0, Math.min(room(), e.clientX - d.current.x))); }} onPointerUp={() => { if (!d.current) return; d.current = null; if (x.get() > room() * 0.86) void go(); else back(); }} onPointerCancel={() => { d.current = null; back(); }}
    onClick={(e) => { if (e.detail === 0) void go(); else if (x.get() < 6 && !still()) animate(x, [0, 26, 0], { duration: 0.42 }); }}>{st === "done" ? <Check /> : <ChevronsRight />}</motion.button></div>;
}
export type { Any };
/** True on a phone, where one hand slides and there is no room for a row of buttons. */
export function usePhone() { const q = "(max-width:700px)", [on, set] = useState(() => matchMedia(q).matches); useEffect(() => { const m = matchMedia(q), f = () => set(m.matches); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, []); return on; }
/** A bill set out like the paper one: who it is from, the lines, a tear, and what is left to pay. */
export const Receipt = ({ name, sub, lines, total, shares, paid }: { name: string; sub?: ReactNode; lines: [string, ReactNode][]; total: [string, ReactNode]; shares?: { label: string; v: ReactNode }[]; paid?: boolean }) => <section className="receipt"><span className="seal" aria-hidden>{name.slice(0, 1)}</span><h2>{name}</h2>{sub && <p className="soft small">{sub}</p>}<dl>{lines.map(([l, v]) => <div key={l}><dt>{l}</dt><dd className="num">{v}</dd></div>)}</dl>{!!shares?.length && <dl className="shares">{shares.map((x) => <div key={x.label}><dt>{x.label}</dt><dd className="num">{x.v}</dd></div>)}</dl>}<span className="tear" aria-hidden /><p className={"sum" + (paid ? " ok" : "")}><span>{total[0]}</span><b className="num">{total[1]}</b></p></section>;
/** An amount in equal parts, the same way the server splits it. */
export const equal = (total: number, n: number) => { const each = Math.trunc(total / n), odd = Math.abs(total - each * n), one = Math.sign(total); return Array.from({ length: n }, (_, i) => each + (i < odd ? one : 0)); };
