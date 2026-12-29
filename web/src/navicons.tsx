// The icons on the phone's bottom bar. Each is drawn twice: thin lines when resting, and one solid shape with its details cut out in white when chosen.
// Nothing is filled over lines, so a chosen icon never smudges.
import type { ReactNode } from "react";
export type NavName = "home" | "pipeline" | "schools" | "commissions" | "more" | "today" | "team" | "requests" | "punch" | "chat";
const line = (d: string) => <path d={d} />, cut = (d: string) => <path d={d} fill="none" stroke="#fff" />, solid = (d: string) => <path d={d} fill="currentColor" stroke="currentColor" />;
const box = (x: number, y: number, w: number, h: number, r: number, on = false) => <rect key={`${x}${y}`} x={x} y={y} width={w} height={h} rx={r} fill={on ? "currentColor" : "none"} />;
const four = (on: boolean) => <>{[[3.5, 3.5], [13.5, 3.5], [3.5, 13.5], [13.5, 13.5]].map(([x, y]) => box(x, y, 7, 7, 2.4, on))}</>;
const CARD = "M7 5h10a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3Z", RINGS = "M8.5 3v3.5M15.5 3v3.5", BUBBLE = "M12 4c4.7 0 8.5 3.3 8.5 7.4s-3.8 7.4-8.5 7.4c-1 0-2-.15-2.9-.43L4.6 20l1.2-3.6c-1.4-1.3-2.3-3-2.3-5C3.500 7.300 7.300 4 12 4Z";
const RUPEE = "M9 8.200h6M9 11.200h6M10.300 8.200c3.700 0 3.700 5.400 0 5.400H9.200l4.300 3.400";
const ART: Record<NavName, [ReactNode, ReactNode]> = {
  home: [four(false), four(true)],
  pipeline: [<>{box(3.5, 4, 17, 16, 3.5)}{line("M8 8.500v7M12 8.500v4M16 8.500v5.500")}</>, <>{box(3.5, 4, 17, 16, 3.5, true)}{cut("M8 8.500v7M12 8.500v4M16 8.500v5.500")}</>],
  schools: [line("M4 20h16M5.500 20V9.500L12 4.500l6.500 5V20M10 20v-4.500a2 2 0 0 1 4 0V20M9.500 11.200h5"), <>{solid("M5.500 20V9.500L12 4.500l6.500 5V20Z")}{line("M4 20h16")}{cut("M10.200 19.500v-4a1.800 1.800 0 0 1 3.600 0v4M9.500 11.200h5")}</>],
  commissions: [<><circle cx="12" cy="12" r="8.700" />{line(RUPEE)}</>, <><circle cx="12" cy="12" r="8.700" fill="currentColor" />{cut(RUPEE)}</>],
  more: [<>{line("M4.500 7h15M4.500 12h15M4.500 17h9")}</>, <>{box(3, 3.5, 18, 17, 4, true)}{cut("M7.500 8.500h9M7.500 12h9M7.500 15.500h5")}</>],
  today: [<>{line(CARD)}{line(RINGS)}{line("M8 11h8M8 15h5")}</>, <>{solid(CARD)}{line(RINGS)}{cut("M8 11h8M8 15h5")}</>],
  punch: [<>{line(CARD)}{line(RINGS)}{line("m8.700 13 2.300 2.300 4.300-4.600")}</>, <>{solid(CARD)}{line(RINGS)}{cut("m8.700 13 2.300 2.300 4.300-4.600")}</>],
  team: [<>{box(3.5, 7.5, 17, 12, 3)}{line("M9 7.500V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.500M3.500 12.500h17")}</>, <>{box(3.5, 7.5, 17, 12, 3, true)}{line("M9 7.500V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.500")}{cut("M4.500 12.700h15")}</>],
  requests: [line("M4 13.500 6.400 6a2 2 0 0 1 1.900-1.400h7.400A2 2 0 0 1 17.600 6L20 13.500V17a2.500 2.500 0 0 1-2.500 2.500h-11A2.500 2.500 0 0 1 4 17v-3.500Zm0 0h4.500l1.300 2.300h4.400l1.300-2.300H20"), <>{solid("M4 13.500 6.400 6a2 2 0 0 1 1.900-1.400h7.400A2 2 0 0 1 17.600 6L20 13.500V17a2.500 2.500 0 0 1-2.500 2.500h-11A2.500 2.500 0 0 1 4 17Z")}{cut("M5.200 13.200h3.500l1.300 2.300h4l1.300-2.300h3.500")}</>],
  chat: [<>{line(BUBBLE)}{line("M8.500 10h7M8.500 13h4")}</>, <>{solid(BUBBLE)}{cut("M8.500 10h7M8.500 13h4")}</>],
};
export const NavIcon = ({ name, on }: { name: NavName; on: boolean }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden>{ART[name][on ? 1 : 0]}</svg>;
