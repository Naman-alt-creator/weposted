// Opens and closes the menu at the top of the public pages (src/ui/main-menu.tsx). It listens on the whole page, so it also works after moving between pages.
(() => {
  if (window.wepostedMenu) return;
  window.wepostedMenu = true;
  // Set by the app in this browser (src/ui/remember.tsx). Someone who is signed in gets "Open WePosted" instead of "Log in".
  try { if (localStorage.getItem("weposted_in")) document.documentElement.dataset.in = ""; } catch { /* storage is switched off */ }
  const heads = () => [...document.querySelectorAll(".mm > ul > li > button")], phone = matchMedia("(max-width: 820px)");
  let timer, opened = 0;
  const set = (button, on) => {
    if ((button.getAttribute("aria-expanded") === "true") === on) return;
    button.setAttribute("aria-expanded", on);
    const panel = document.getElementById(button.getAttribute("aria-controls"));
    if (panel?.matches(".mm-panel")) panel.hidden = !on;
    if (on) opened = Date.now();
  };
  const close = () => { clearTimeout(timer); heads().forEach((b) => set(b, false)); };
  const closeAll = () => { close(); document.querySelectorAll(".mm-open").forEach((b) => set(b, false)); };
  const open = (button) => { clearTimeout(timer); heads().forEach((b) => set(b, b === button)); };

  document.addEventListener("click", (e) => {
    const button = e.target.closest?.(".mm-open, .mm > ul > li > button");
    if (!button) { if (!e.target.closest?.(".mm") || e.target.closest(".mm a")) closeAll(); return; }
    const on = button.getAttribute("aria-expanded") === "true";
    if (button.matches(".mm-open")) { if (on) closeAll(); else set(button, true); }
    else if (!on) open(button);
    // A click right after the mouse opened it means "open", not "close again".
    else if (phone.matches || Date.now() - opened > 500) set(button, false);
  });
  document.addEventListener("pointerover", (e) => {
    if (e.pointerType !== "mouse" || phone.matches) return;
    const item = e.target.closest?.(".mm > ul > li"), button = item?.querySelector(":scope > button");
    clearTimeout(timer);
    if (button) { if (button.getAttribute("aria-expanded") !== "true") timer = setTimeout(() => open(button), heads().some((b) => b.getAttribute("aria-expanded") === "true") ? 60 : 120); }
    else if (heads().some((b) => b.getAttribute("aria-expanded") === "true" && !b.contains(document.activeElement))) timer = setTimeout(close, 260);
  });
  document.addEventListener("keydown", (e) => {
    const button = heads().find((b) => b.getAttribute("aria-expanded") === "true"), top = e.target.closest?.(".mm > ul > li > button");
    if (e.key === "Escape") {
      const big = document.querySelector('.mm-open[aria-expanded="true"]'), back = button ?? big;
      if (back) { const inside = back.closest(".mm").contains(document.activeElement); if (button) close(); else closeAll(); if (inside) back.focus(); }
    } else if (e.key === "ArrowDown" && top) { e.preventDefault(); open(top); document.getElementById(top.getAttribute("aria-controls"))?.querySelector("a")?.focus(); }
  });
  document.addEventListener("focusin", (e) => { if (!e.target.closest?.(".mm")) closeAll(); });
  phone.addEventListener("change", closeAll);
})();
