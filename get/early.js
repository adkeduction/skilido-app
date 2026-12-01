/* Opened from the home-screen icon already? Go straight into the app. */
if (matchMedia("(display-mode: standalone)").matches || navigator.standalone) location.replace("/?source=app");
