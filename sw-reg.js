/* Registers the web-app service worker (sw.js) so phones can install Skilido. */
if ("serviceWorker" in navigator) addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
