/* Install page: picks the phone's steps, offers one-tap install where the browser allows it, and carries on into Skilido once installed. */
(() => {
  const $ = (id) => document.getElementById(id);
  const ua = navigator.userAgent;
  const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const iosSafari = isIOS && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|GSA|Instagram|FBAN|FBAV/.test(ua);
  const seg = document.querySelector(".seg");

  const show = (which, first) => {
    seg.dataset.on = which;
    ["ios", "and"].forEach((k) => {
      const on = k === which, p = $("p-" + k);
      $("t-" + k).setAttribute("aria-selected", on);
      p.hidden = !on;
      if (on && !first) { p.classList.remove("in"); void p.offsetWidth; }
      if (on) p.classList.add("in");
    });
    $("arrow").hidden = !(which === "ios" && iosSafari);
  };
  $("t-ios").onclick = () => show("ios");
  $("t-and").onclick = () => show("and");
  show(isAndroid ? "and" : "ios", true);

  // Android/Chrome: a real one-tap install button when the browser offers it
  let ask = null;
  addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); ask = e;
    $("install").hidden = false; $("p-and").classList.add("has-install");
    $("and-lead").textContent = "Or do it from Chrome's menu";
    if (!isIOS) show("and");
  });
  $("install").onclick = async () => {
    if (!ask) return;
    ask.prompt();
    const r = await ask.userChoice.catch(() => null);
    ask = null;
    if (r && r.outcome === "accepted") installed();
  };

  const installed = () => {
    document.querySelectorAll(".panel").forEach((p) => (p.hidden = true));
    seg.hidden = true; seg.style.display = "none"; $("arrow").hidden = true;
    $("done").hidden = false;
    $("done").scrollIntoView({ behavior: "smooth", block: "center" });
  };
  addEventListener("appinstalled", installed);

  // Installed app opened onto this page: carry straight on into Skilido
  const sa = matchMedia("(display-mode: standalone)");
  sa.addEventListener && sa.addEventListener("change", (e) => { if (e.matches) location.replace("/?source=app"); });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
})();
