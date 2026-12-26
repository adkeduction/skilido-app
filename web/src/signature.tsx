// The CEO's own signature, under Settings in their profile. The server gives it to the CEO alone, so for anyone else this card draws nothing.
import { useState } from "react"; import { PenLine, Upload } from "lucide-react";
import { day, refresh, toast, useGet, type Any } from "./lib.tsx"; import { Do, FormModal, Sect } from "./ui.tsx";
import "./signature.css";

const send = async (path: string, body?: Blob) => {
  let r: Response; try { r = await fetch("/api" + path, { method: "POST", headers: { "x-hq": "1", "content-type": body ? "application/octet-stream" : "application/json" }, body: body ?? "{}" }); } catch { throw new Error("HQ can't be reached. Check your connection and try again."); }
  const j = await r.json().catch(() => null); if (!r.ok) throw new Error(j?.error || "Something went wrong. Try again."); refresh(); return j;
};

export function SignatureCard() {
  const q = useGet("/signature"), d = q.data as Any, [drop, setDrop] = useState(false), [busy, setBusy] = useState(false);
  if (!d?.allowed) return null;
  const pick = async (file?: File) => { if (!file) return; setBusy(true); try { await send("/signature", file); toast(d.image ? "Signature replaced" : "Signature saved"); } catch (e: any) { toast(e.message, true); } finally { setBusy(false); } };
  return <Sect title="Your signature">
    <div className="sg">
      <div className={"sg-pad" + (d.image ? "" : " none")}>{d.image ? <img src={d.image} alt="Your signature as it will appear on letters" /> : <><PenLine aria-hidden /><span>No signature saved</span></>}</div>
      <p className="sg-note">{d.image ? <>Saved {day(d.at, true)}. It is added to a letter only when you press Approve on it.</> : <>Sign on white paper, photograph it, crop close to the ink and upload it. PNG or JPG, under 500 KB.</>} Nobody else can open it.</p>
      <div className="row wrap">
        <label className={"btn p sg-pick" + (busy ? " busy" : "")}><Upload />{busy ? "Saving" : d.image ? "Replace" : "Upload signature"}<input type="file" accept="image/png,image/jpeg" disabled={busy} onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} /></label>
        {d.image && <button type="button" className="btn q" onClick={() => setDrop(true)}>Remove</button>}
      </div>
    </div>
    {drop && <FormModal title="Remove your signature?" intro="Letters already issued keep it. Until you add it again, approved letters are signed by hand." bad go="Remove" fields={{}} close={() => setDrop(false)} send={async () => { await send("/signature/remove"); toast("Signature removed"); }} />}
  </Sect>;
}
