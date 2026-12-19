// Keeps company chat decent. A short list of plainly abusive words in English, Hindi and Telugu (as typed in English letters), plus words the CEO or a Super Admin adds.
// Whole words only, so ordinary words that happen to contain one are never blocked.
const BAD = "fuck fucker fucking fucked motherfucker mf fck fuk shit shitty bullshit bitch bastard asshole arsehole dickhead cunt slut whore prick wanker twat faggot nigger nigga retard chutiya chutiye chutya madarchod maderchod behenchod bhenchod bhenchodd bsdk bhosdike bhosadike gandu gaandu harami haramkhor kutta kuttiya kutiya randi lund lauda lavda jhatu kamina kamine lanja lanjakodaka lanjodka dengey dengu dengeyra puka pooka modda gudda erripuka erripook nakodaka vedhava".split(" ");
const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s", "!": "i" };
const base = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ​-‏⁠﻿]/g, "").toLowerCase(), leet = (s: string) => s.replace(/[013457@$!]/g, (x) => LEET[x]), squeeze = (s: string) => s.replace(/(.)\1+/g, "$1");
export const cleanWords = (v: any): string[] => [...new Set((Array.isArray(v) ? v : []).map((x) => base(String(x)).replace(/[^\p{L}\p{N} ]/gu, "").trim()).filter((x) => x.length > 1 && x.length < 40))].slice(0, 300);
export function foul(text: string, extra: string[] = []): string | null {
  const t = base(text), list = new Set([...BAD, ...extra]), tight = new Set([...list].map(squeeze)), plain = t.split(/[^\p{L}\p{N}@$!*]+/u).filter(Boolean);
  for (const w of plain) { const a = w.replace(/^[!*]+|[!*]+$/g, ""), b = leet(a); if (list.has(a) || (/[a-z]/.test(a) && list.has(b))) return a; const s = squeeze(b); if (s !== b && s.length > 3 && /(.)\1\1/.test(b) && tight.has(s)) return a; if (/[a-z]\*+[a-z]/.test(a)) { const re = new RegExp(`^${a.replace(/[^a-z*]/g, "").replace(/\*/g, "[a-z]")}$`); if (a.replace(/\*/g, "").length > 1 && ["fuck", "shit", "bitch", "fucking", "cunt"].some((x) => re.test(x))) return a; } }
  for (const m of t.matchAll(/(?:^|[^\p{L}])((?:\p{L}[\s.\-_*]){3,}\p{L})(?=$|[^\p{L}])/gu)) { const j = m[1].replace(/[^\p{L}]/gu, ""); if (list.has(j)) return j; }   // f u c k
  for (const x of extra) if (x.includes(" ") && (" " + t.replace(/\s+/g, " ") + " ").includes(` ${x} `)) return x; return null;
}
