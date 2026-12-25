// Sets light or dark before anything is drawn, on the landing page and in the app alike.
// Light is the default. "device" follows the computer or phone. The choice stays in this browser.
(() => {
  const root = document.documentElement, device = matchMedia("(prefers-color-scheme: dark)");
  let now = "light";
  try { now = localStorage.getItem("weposted_theme") || now; } catch { /* storage is off: the choice lasts until the page closes */ }
  const show = () => {
    const dark = now === "dark" || (now === "device" && device.matches);
    if (dark) root.dataset.theme = "dark"; else delete root.dataset.theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#161615" : "#F7F6F3");
  };
  show();
  document.addEventListener("DOMContentLoaded", show);
  device.addEventListener("change", show);
  addEventListener("storage", (e) => { if (e.key === "weposted_theme") { now = e.newValue || "light"; show(); } });
  window.wepostedTheme = { get: () => now, show, set: (to) => { now = to; try { localStorage.setItem("weposted_theme", to); } catch { /* as above */ } show(); } };
})();
