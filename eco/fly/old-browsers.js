/* FLY on older phones. Runs first, before any style or app code. Written in old JavaScript on purpose so every browser can read it.
   1. crypto.randomUUID (missing before iOS 15.4 / Chrome 92): FLY uses it when saving chats, tasks and work.
   2. Browsers without cascade layers, `translate`, or dvh get the `.legacy.css` twin of every stylesheet (see scripts/legacy-css.ts).
      Modern browsers do nothing here and keep the normal files. */
(function () {
  /* Test switch: add ?oldphone=1 to any FLY address to make a modern browser act like an old phone for this tab
     (newer functions removed, old-phone styles used). ?oldphone=0 turns it off. Nothing changes for anyone else. */
  var sim = false;
  try {
    if (/[?&]oldphone=1/.test(location.search)) sessionStorage.setItem("fly-oldphone", "1");
    if (/[?&]oldphone=0/.test(location.search)) sessionStorage.removeItem("fly-oldphone");
    sim = sessionStorage.getItem("fly-oldphone") === "1";
  } catch (e) { /* storage blocked */ }
  if (sim) {
    try {
      var gone = [[Array.prototype, "at"], [Array.prototype, "findLast"], [Array.prototype, "findLastIndex"], [String.prototype, "at"], [Object, "hasOwn"], [window, "structuredClone"], [window, "CSSLayerBlockRule"]];
      if (window.Crypto) gone.push([window.Crypto.prototype, "randomUUID"]);
      if (window.HTMLDialogElement) gone.push([window.HTMLDialogElement.prototype, "showModal"], [window.HTMLDialogElement.prototype, "close"]);
      for (var g = 0; g < gone.length; g++) { try { delete gone[g][0][gone[g][1]]; } catch (e) { /* not removable */ } }
    } catch (e) { /* keep going */ }
  }
  /* Polyfills (missing JavaScript functions) only for phones that lack them. Modern phones skip this file entirely, so they
     load exactly what they loaded before. document.write keeps it in order: it runs before the app starts. */
  try {
    var me = document.currentScript, poly = me && me.getAttribute("data-polyfills");
    var AP = Array.prototype;
    var needs = sim || !AP.at || !AP.findLast || !AP.toSorted || !AP.flatMap || !Object.hasOwn || typeof window.structuredClone !== "function" || typeof window.AggregateError !== "function"
      || !window.CSS || !window.CSS.supports || typeof window.CSSLayerBlockRule === "undefined";
    if (poly && needs) document.write('<script type="module" crossorigin src="' + poly + '"><\/script>');
  } catch (e) { /* keep going */ }
  try {
    var c = window.crypto;
    if (c && c.getRandomValues && !c.randomUUID) {
      c.randomUUID = function () {
        var b = c.getRandomValues(new Uint8Array(16)), h = [], i;
        b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
        for (i = 0; i < 16; i++) h.push((b[i] + 256).toString(16).slice(1));
        return h.slice(0, 4).join("") + "-" + h.slice(4, 6).join("") + "-" + h.slice(6, 8).join("") + "-" + h.slice(8, 10).join("") + "-" + h.slice(10).join("");
      };
    }
  } catch (e) { /* keep going */ }
  try {
    var css = window.CSS, ok = css && css.supports;
    var old = sim || !ok || typeof window.CSSLayerBlockRule === "undefined" || !css.supports("translate", "1px") || !css.supports("height", "1dvh");
    if (!old) return;
    document.documentElement.setAttribute("data-old-browser", "1");
    // iOS before 15.4 does not know <dialog>: keep closed dialogs hidden
    var st = document.createElement("style");
    st.textContent = "dialog:not([open]){display:none!important}";
    (document.head || document.documentElement).appendChild(st);
    var swap = function (el) {
      if (!el || el.tagName !== "LINK" || !/stylesheet/i.test(el.rel || "")) return;
      var href = el.getAttribute("href") || "";
      if (/\/static\/[^?#]+\.css$/.test(href) && !/\.legacy\.css$/.test(href)) el.setAttribute("href", href.replace(/\.css$/, ".legacy.css"));
    };
    var links = document.getElementsByTagName("link");
    for (var i = 0; i < links.length; i++) swap(links[i]);
    new MutationObserver(function (records) {
      for (var r = 0; r < records.length; r++) {
        var added = records[r].addedNodes;
        for (var n = 0; n < added.length; n++) swap(added[n]);
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) { /* if anything here fails the normal styles stay */ }
})();
