/* Install page: picks the phone's steps, offers one-tap install where the browser allows it, and carries on into Skilido once installed. */
(() => {
  const $ = (id) => document.getElementById(id);
  const ua = navigator.userAgent, isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1), isAndroid = /Android/i.test(ua);
  const show = (which) => {
    ["ios", "and"].forEach((k) => { const on = k === which; $("t-" + k).setAttribute("aria-selected", on); $("p-" + k).hidden = !on; });
    $("arrow").hidden = !(which === "ios" && isIOS && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua));   // Safari's Share button sits at the bottom
  };
  $("t-ios").onclick = () => show("ios"); $("t-and").onclick = () => show("and");
  show(isAndroid ? "and" : "ios");

  // Android/Chrome: a real one-tap install button when the browser offers it
  let ask = null;
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); ask = e; $("install").hidden = false; $("and-steps").style.opacity = ".55"; });
  $("install").onclick = async () => { if (!ask) return; ask.prompt(); const r = await ask.userChoice.catch(() => null); ask = null; $("install").hidden = true; $("and-steps").style.opacity = ""; if (r && r.outcome === "accepted") installed(); };
  const installed = () => { $("done").hidden = false; document.querySelectorAll(".panel,.tabs").forEach((x) => (x.hidden = true)); document.querySelector(".tabs").style.display = "none"; $("arrow").hidden = true; $("done").scrollIntoView({ behavior: "smooth", block: "center" }); };
  addEventListener("appinstalled", installed);

  // Installed app opened onto this page: carry straight on into Skilido
  matchMedia("(display-mode: standalone)").addEventListener?.("change", (e) => { if (e.matches) location.replace("/?source=app"); });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
})();
