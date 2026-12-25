/**
 * Photographs the real app, step by step, scheduling WePosted's own launch post. The landing page plays the steps in order.
 * Start a throwaway server first:  WEPOSTED_PGLITE_DIR=memory:// AUTH_DEV_NAME=WePosted npm run dev
 * Then:                            node scripts/demo/record.mjs
 * It needs Chrome (set CHROME to its path if it isn't found) and writes to public/demo/.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { openChrome, sleep } from "./chrome.mjs";
import { POST, VERSIONS } from "./launch-post.mjs";

const SITE = process.env.WEPOSTED_URL ?? "http://localhost:3000";
const OUT = new URL("../../public/demo/", import.meta.url);
const SIZE = { width: 1360, height: 850, scale: 1.5 };
mkdirSync(OUT, { recursive: true });

const c = await openChrome(SIZE);
const press = (test) => `[...document.querySelectorAll("button, a, label")].find((b) => b.offsetParent && (${test})(b.textContent.trim(), b))`;
const API = `const api = async (method, path, body) => {
  const form = body instanceof FormData;
  const r = await fetch("/api/v1" + path, { method, headers: form ? {} : { "content-type": "application/json" }, body: form ? body : body && JSON.stringify(body) });
  const out = await r.json(); if (!r.ok) throw new Error(path + " " + JSON.stringify(out)); return out; };`;
const save = async (name, png) => writeFileSync(new URL(name, OUT), await sharp(png).webp({ quality: 88 }).toBuffer());
/** Every picture is taken twice: light, then dark. */
const shoot = async (name) => {
  await save(`${name}.webp`, await c.shot());
  await c.run(`wepostedTheme.set("dark");`); await sleep(300);
  await save(`${name}-dark.webp`, await c.shot());
  await c.run(`wepostedTheme.set("light");`); await sleep(300);
};

// The writing-help notice belongs to a server without a key, not to the product being shown.
const TIDY = `if (!document.getElementById("tidy")) { const s = document.createElement("style"); s.id = "tidy"; s.textContent = "p.strip{display:none!important} *{caret-color:transparent!important}"; document.head.append(s); }`;
/** Clicks something the way a person would, and says where it was as a share of the screen. */
const click = async (target) => {
  await c.until(target);
  const { x, y } = await c.run(`const b = ${target}.getBoundingClientRect(); return { x: b.x + b.width * .55, y: b.y + b.height * .6 };`);
  for (const type of ["mousePressed", "mouseReleased"]) { await c.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 }); await sleep(60); }
  await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: SIZE.height - 1 });
  return [x / SIZE.width, y / SIZE.height].map((n) => Math.round(n * 1000) / 10);
};

try {
  await c.go(`${SITE}/signin`);
  await c.until(press(`(t) => /dev user/i.test(t)`));
  await c.run(`${press(`(t) => /dev user/i.test(t)`)}.click();`);
  await c.until(`location.pathname !== "/signin"`, "sign-in");
  await sleep(2500);
  await c.run(`${API} const named = { name: "WePosted", timezone: "UTC" }; await api("POST", "/workspace", named).catch(() => {}); await api("PATCH", "/workspace", named); // onboarding may have made it first
    const { accounts } = await api("GET", "/accounts").then((r) => ({ accounts: r.accounts ?? r }));
    for (const platform of ${JSON.stringify(Object.keys(VERSIONS))}) if (!accounts.some((a) => a.platform === platform)) await api("POST", "/accounts/sandbox", { platform, name: "WePosted" });`);
  const id = await c.run(`${API} const post = await api("POST", "/posts", ${JSON.stringify(POST)}); await api("POST", "/posts/" + post.id + "/adapt", {}); return post.id;`);
  await c.run(`${API} const words = ${JSON.stringify(VERSIONS)}, format = { x: "thread" };
    const { versions } = await api("GET", "/posts/${id}");
    for (const v of versions) await api("PATCH", "/versions/" + v.id, { ...words[v.platform], format: format[v.platform] ?? "post" });
    return (await api("GET", "/posts/${id}")).versions.map((v) => [v.platform, v.lengths, v.ready]);`);

  const open = async () => { await c.go(`${SITE}/compose/${id}`); await c.until(`document.querySelectorAll("[role=tab]").length === 5`); await c.run(TIDY); await sleep(600); };
  const tab = (name) => `[...document.querySelectorAll("[role=tab]")].find((t) => t.textContent.trim().startsWith("${name}"))`;
  await open();
  await c.run(`${tab("LinkedIn")}.click();`);
  await sleep(600);

  // Phones get the same steps photographed at phone size, while the post is still a draft.
  await c.size(390, 640, 2);
  await sleep(500);
  const names = ["LinkedIn", "X", "Threads", "Bluesky", "Mastodon"];
  await c.run(`document.querySelector(".window").scrollTo(0, 0);`);
  await shoot("phone-0");
  for (const [i, name] of names.entries()) {
    await c.run(`${tab(name)}.click();`);
    await sleep(500);
    await c.run(`const w = document.querySelector(".window"); w.scrollBy(0, document.querySelector("[role=tablist]").getBoundingClientRect().top - document.querySelector(".window-head").offsetHeight - 16);`);
    await sleep(150);
    await shoot(`phone-${i + 1}`);
  }
  await c.size(SIZE.width, SIZE.height, SIZE.scale);
  await open();
  await c.run(`${tab("LinkedIn")}.click();`);
  await sleep(600);

  const steps = [];
  const step = async (label, at) => { await sleep(700); await shoot(`step-${steps.length}`); steps.push({ label, ...(at && { at }) }); };
  await step("One post, and the LinkedIn version beside it");
  for (const name of names.slice(1)) await step(name === "X" ? "The X version, as a thread" : `The ${name} version`, await click(tab(name)));
  await step("Check what goes out", await click(press(`(t, b) => t === "Schedule" && !b.closest("dialog")`)));
  await step("Pick a time", await click(press(`(t) => t === "Pick a time"`)));
  await step("All five scheduled", await click(press(`(t, b) => /^Schedule 5/.test(t) && b.closest("dialog")`)));
  await c.run(`document.querySelector(".toast button")?.click();`);
  // A click beside the post window only closes it, so it has to be gone before the menu can be used.
  await c.run(`document.querySelector(".window-head button[aria-label=Close], .window-head [aria-label=Close]")?.click();`);
  await c.until(`!document.querySelector(".window")`, "the post window to close");
  await sleep(1500);
  const at = await click(press(`(t, b) => t === "Calendar" && b.closest("aside")`));
  await c.until(`location.pathname === "/calendar" && document.querySelector(".entry")`);
  await c.run(TIDY);
  await step("On the calendar", at);
  writeFileSync(new URL("steps.json", OUT), JSON.stringify(steps));
  console.log(steps.length, "steps");
} finally { await c.close(); }
