// Put HQ on a phone: a QR code to open this page there, and three steps for each kind of phone, with an arrow on the button to press.
import { useEffect, useState } from "react"; import "./install.css";

const ua = navigator.userAgent, APPLE = /iPhone|iPad|iPod/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1), DROID = /Android/.test(ua);

/** A small drawing of the phone's browser, with the button to press ringed and an arrow on it. */
function Phone({ apple }: { apple: boolean }) {
  return <svg className="ph" viewBox="0 0 180 236" role="img" aria-label={apple ? "The Share button is at the bottom of Safari" : "The menu button is at the top right of Chrome"}>
    <rect className="body" x="3" y="3" width="174" height="230" rx="30" />
    {apple ? <>
      <rect className="island" x="66" y="13" width="48" height="13" rx="6.5" />
      <rect className="line" x="20" y="44" width="92" height="10" rx="5" /><rect className="line" x="20" y="64" width="140" height="8" rx="4" /><rect className="line" x="20" y="80" width="118" height="8" rx="4" />
      <rect className="bar" x="14" y="186" width="152" height="34" rx="17" />
      <rect className="line" x="28" y="198" width="70" height="10" rx="5" />
      <circle className="ring" cx="140" cy="203" r="17" />
      <path className="icon" d="M140 196v13M135 200l5-5 5 5M134 203h-2v9h16v-9h-2" />
      <path className="arrow" d="M92 118C128 120 142 142 140 176M130 165l10 13 10-13" />
    </> : <>
      <circle className="island" cx="90" cy="17" r="5" />
      <rect className="bar" x="14" y="32" width="152" height="34" rx="17" />
      <rect className="line" x="28" y="44" width="86" height="10" rx="5" />
      <circle className="ring" cx="145" cy="49" r="16" />
      <path className="dots" d="M145 41.5h.01M145 49h.01M145 56.5h.01" />
      <path className="arrow" d="M86 140C122 138 144 114 145 78M135 89l10-13 10 13" />
      <rect className="line" x="20" y="164" width="140" height="8" rx="4" /><rect className="line" x="20" y="180" width="118" height="8" rx="4" /><rect className="line" x="20" y="196" width="92" height="10" rx="5" />
    </>}
  </svg>;
}

const STEPS = {
  apple: { name: "iPhone", app: "Open this page in Safari", steps: [<>Tap <b>Share</b> at the bottom. No button? Tap <b>•••</b> first.</>, <>Tap <b>Add to Home Screen</b>.</>, <>Tap <b>Add</b>. Open HQ from the new icon.</>] },
  droid: { name: "Android", app: "Open this page in Chrome", steps: [<>Tap <b>⋮</b> at the top right.</>, <>Tap <b>Add to Home screen</b> or <b>Install app</b>.</>, <>Tap <b>Install</b>. Open HQ from the new icon.</>] },
};

export default function Install() {
  const [ask, setAsk] = useState<any>(null), [done, setDone] = useState(() => matchMedia("(display-mode: standalone)").matches), phone = APPLE || DROID;
  useEffect(() => {
    document.title = "Get Skilido HQ on your phone";
    const a = (e: Event) => { e.preventDefault(); setAsk(e); }, b = () => setDone(true); addEventListener("beforeinstallprompt", a); addEventListener("appinstalled", b); return () => { removeEventListener("beforeinstallprompt", a); removeEventListener("appinstalled", b); };
  }, []);
  const card = (k: "apple" | "droid") => { const s = STEPS[k]; return <section className="kind" key={k}><header><h2>{s.name}</h2><p>{s.app}</p></header><Phone apple={k === "apple"} />
    <ol>{s.steps.map((x, i) => <li key={i}><span>{x}</span></li>)}</ol>
    {k === "droid" && ask && <button type="button" className="btn p" onClick={() => void ask.prompt()}>Install HQ now</button>}</section>; };
  return <main className="get">
    <div className="top"><a className="brand" href="/"><img src="/skilido.webp" alt="Skilido" width="134" height="40" /><b>HQ</b></a><a className="btn" href="/">Open HQ</a></div>
    {done ? <div className="ok"><h1>HQ is on this phone</h1><p>Open it from your home screen.</p></div> : <>
      <header className="hero"><div><h1>Get Skilido HQ on your phone</h1><p>{phone ? "Three taps. No app store needed." : "Point your phone's camera at the code, then follow the steps for your phone."}</p></div>
        <figure className="qr"><span><img src="/install-qr.svg" alt="QR code for hq.skilido.com/install" width="220" height="220" /><img className="mark" src="/mark.png?v=2" alt="" /></span><figcaption>hq.skilido.com/install</figcaption></figure></header>
      <div className={"kinds" + (phone ? " mine" : "")}>{(DROID ? ["droid", "apple"] as const : ["apple", "droid"] as const).map(card)}</div>
    </>}
  </main>;
}
