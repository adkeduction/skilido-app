// How things move. Everything here starts from where it is on screen, never blocks a click, and switches off with "reduce motion".
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react"; import { animate, motion, useMotionValue, useTransform } from "motion/react";
const still = () => matchMedia("(prefers-reduced-motion:reduce)").matches;
/** The highlight that glides to whichever item is chosen. Put it first inside a positioned box. */
export function Glide({ on }: { on: string }) {
  const r = useRef<HTMLSpanElement>(null), place = () => { const g = r.current, box = g?.parentElement; if (!g || !box) return; const a = box.querySelector<HTMLElement>(on); if (!a || !a.offsetWidth) { g.style.opacity = "0"; delete g.dataset.set; return; } const first = !g.dataset.set; if (first) g.style.transition = "none"; g.style.width = a.offsetWidth + "px"; g.style.height = a.offsetHeight + "px"; let x = 0, y = 0; for (let n: HTMLElement | null = a; n && n !== box; n = n.offsetParent as HTMLElement | null) { x += n.offsetLeft; y += n.offsetTop; } g.style.transform = `translate(${x}px,${y}px)`; g.style.opacity = "1"; if (first) { void g.offsetWidth; g.style.transition = ""; g.dataset.set = "1"; } };
  useLayoutEffect(place); useEffect(() => { const o = new ResizeObserver(place); o.observe(r.current!.parentElement!); return () => o.disconnect(); }, []);
  return <span ref={r} className="glide" aria-hidden />;
}
/* where the last press was, so a dialog can grow from the button that opened it */
let press = { x: 0, y: 0, t: 0 }; addEventListener("pointerdown", (e) => { press = { x: e.clientX, y: e.clientY, t: Date.now() }; }, true);
export const growFrom = (el: HTMLElement) => { if (Date.now() - press.t > 900) return; const b = el.getBoundingClientRect(); el.style.transformOrigin = `${Math.round(press.x - b.left)}px ${Math.round(press.y - b.top)}px`; };
/** A picture of something that has just closed, fading where it stood. The real one is already gone, so nothing waits for it. */
export function ghost(el: HTMLElement, b: DOMRect, scrim = false) {
  if (still() || !b.width) return; const g = document.createElement("div"); g.className = el.className + " ghost"; g.setAttribute("aria-hidden", "true"); g.inert = true; Object.assign(g.style, { left: b.left + "px", top: b.top + "px", width: b.width + "px", height: b.height + "px", transformOrigin: el.style.transformOrigin });
  for (const n of el.childNodes) g.append(n.cloneNode(true)); g.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id")); g.querySelectorAll("[role]").forEach((n) => n.removeAttribute("role"));
  const was = el.querySelectorAll<HTMLInputElement>("input,textarea,select"); g.querySelectorAll<HTMLInputElement>("input,textarea,select").forEach((n, i) => { if (n.type === "password" || n.type === "file") n.remove(); else if (was[i]) n.value = was[i].value; });
  const o = { duration: 180, easing: "cubic-bezier(.3,0,.8,.15)", fill: "forwards" as const }; if (scrim) { const s = document.createElement("div"); s.className = "ghost-scrim"; document.body.append(s); s.animate([{ opacity: 1 }, { opacity: 0 }], { ...o, duration: 220 }).finished.finally(() => s.remove()); }
  document.body.append(g); g.animate([{ opacity: 1 }, { opacity: 0, transform: "scale(.95)" }], o).finished.finally(() => g.remove());
}
/** On a touch screen the tab follows the finger, resists at the ends, and goes where the flick was heading. */
export function Swipe({ at, prev, next, children }: { at: string; prev?: () => void; next?: () => void; children: ReactNode }) {
  const x = useMotionValue(0), fade = useTransform(x, (v) => Math.max(0.3, 1 - Math.abs(v) / (innerWidth * 1.1))), d = useRef<{ id: number; x: number; y: number; go: boolean; log: [number, number][] } | null>(null), moved = useRef(false), el = useRef<HTMLDivElement>(null);
  // the browser would otherwise take a sideways drag that starts on a list
  useEffect(() => { const f = (e: TouchEvent) => { const s = d.current, t = e.touches[0]; if (s && e.cancelable && e.touches.length === 1 && (s.go || Math.abs(t.clientX - s.x) > Math.abs(t.clientY - s.y))) e.preventDefault(); }, n = el.current!; n.addEventListener("touchmove", f, { passive: false }); return () => n.removeEventListener("touchmove", f); }, []);
  useLayoutEffect(() => { x.stop(); x.set(0); }, [at]); const back = () => animate(x, 0, { type: "spring", bounce: 0, duration: 0.36 });
  const busy = (t: HTMLElement | null, box: HTMLElement) => { for (; t && t !== box; t = t.parentElement) if (/^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName) || (t.scrollWidth > t.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(t).overflowX))) return true; return false; };
  return <motion.div ref={el} className="swipe" style={{ x, opacity: fade }}
    onPointerDown={(e) => { moved.current = false; if (e.pointerType !== "touch" || !e.isPrimary || e.clientX < 24 || e.clientX > innerWidth - 24 || (!prev && !next) || busy(e.target as HTMLElement, e.currentTarget)) return; x.stop(); d.current = { id: e.pointerId, x: e.clientX - x.get(), y: e.clientY, go: false, log: [[e.clientX, e.timeStamp]] }; }}
    onPointerMove={(e) => { const s = d.current; if (!s || e.pointerId !== s.id) return; let n = e.clientX - s.x; if (!s.go) { if (Math.abs(e.clientY - s.y) > 12) { d.current = null; return; } if (Math.abs(n) < 10) return; s.go = moved.current = true; s.x += Math.sign(n) * 10; n = e.clientX - s.x; e.currentTarget.setPointerCapture(s.id); } s.log.push([e.clientX, e.timeStamp]); if (s.log.length > 5) s.log.shift(); const wall = n > 0 ? !prev : !next; x.set(wall ? (n * innerWidth * 0.35) / (innerWidth + 0.55 * Math.abs(n)) : n); }}
    onPointerUp={(e) => { const s = d.current; d.current = null; if (!s?.go) return; const a = s.log[0], b = s.log.at(-1)!, v = e.timeStamp - b[1] > 80 ? 0 : (b[0] - a[0]) / Math.max(1, b[1] - a[1]), end = x.get() + v * 160, go = end > innerWidth * 0.3 ? prev : end < -innerWidth * 0.3 ? next : undefined; go ? go() : back(); }}
    onPointerCancel={() => { if (d.current?.go) back(); d.current = null; }} onClickCapture={(e) => { if (moved.current) { e.preventDefault(); e.stopPropagation(); moved.current = false; } }}>{children}</motion.div>;
}
