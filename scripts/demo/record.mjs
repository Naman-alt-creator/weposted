/**
 * Photographs the real app, step by step: WePosted's own website, what its agents make of it, and its launch post. The landing page plays the steps in order.
 * Start the words, then a throwaway server:
 *   node scripts/demo/words.mjs
 *   WEPOSTED_PGLITE_DIR=memory:// AUTH_DEV_NAME=WePosted WEPOSTED_AI=openai OPENAI_API_KEY=demo OPENAI_BASE_URL=http://127.0.0.1:4300/v1 npm run dev
 * Then:  node scripts/demo/record.mjs
 * It needs Chrome (set CHROME to its path if it isn't found) and writes to public/demo/.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { openChrome, sleep } from "./chrome.mjs";
import { POST, VERSIONS } from "./launch-post.mjs";

const SITE = process.env.WEPOSTED_URL ?? "http://localhost:3000";
const OUT = new URL("../../public/demo/", import.meta.url);
const SIZE = { width: 1440, height: 900, scale: 1.5 }; // wide enough for the chat beside the page
mkdirSync(OUT, { recursive: true });

const c = await openChrome(SIZE);
const press = (test) => `[...document.querySelectorAll("button, a, label")].find((b) => b.offsetParent && (${test})(b.textContent.trim(), b))`;
const API = `const api = async (method, path, body) => {
  const form = body instanceof FormData;
  const r = await fetch("/api/v1" + path, { method, headers: form ? {} : { "content-type": "application/json" }, body: form ? body : body && JSON.stringify(body) });
  const out = await r.json(); if (!r.ok) throw new Error(path + " " + JSON.stringify(out)); return out; };`;
const save = async (name, png) => writeFileSync(new URL(name, OUT), await sharp(png).webp({ quality: 84 }).toBuffer());
const shoot = async (name) => save(`${name}.webp`, await c.shot());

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

const write = (sel, text) => c.run(`const i = ${sel}; i.focus(); Object.getOwnPropertyDescriptor(Object.getPrototypeOf(i), "value").set.call(i, ${JSON.stringify(text)}); i.dispatchEvent(new Event("input", { bubbles: true }));`);
const chip = (text) => `[...document.querySelectorAll(".chip, .picks button, .picks label")].find((b) => b.textContent.trim() === "${text}")`;
const go = async (path, ready) => { await c.go(SITE + path); await c.until(ready); await c.run(TIDY); await sleep(700); };
const phone = async (n, before) => { await c.size(390, 640, 2); await sleep(500); if (before) await c.run(before); await sleep(300); await shoot(`phone-${n}`); await c.size(SIZE.width, SIZE.height, SIZE.scale); await sleep(400); };
const steps = [];
const step = async (label, at) => { await c.run(TIDY); await sleep(700); await shoot(`step-${steps.length}`); steps.push({ label, ...(at && { at }) }); console.log(label); };
const NEXT = press(`(t) => /^(Continue|Skip)$/.test(t)`);

try {
  await c.go(`${SITE}/signin`);
  await c.until(press(`(t) => /dev user/i.test(t)`));
  await c.run(`${press(`(t) => /dev user/i.test(t)`)}.click();`);

  // Setup, the way a new person meets it.
  await c.until(`document.querySelector("#source")`, "setup");
  await sleep(800);
  await write(`document.querySelector("#source")`, "weposted.app");
  await step("Start with your website");
  await phone(0);
  await click(NEXT);
  await c.until(`/step=goals/.test(location.search) && ${chip("Get more customers")}`);
  await c.run(`${chip("Get more customers")}.click();`);
  await c.run(`${chip("Launch something")}.click();`);
  await step("Say what you want from it");
  await click(NEXT);
  await c.until(`/step=posts/.test(location.search) && ${chip("How-tos and tips")}`);
  await c.run(`${chip("How-tos and tips")}.click();`);
  await c.run(`${chip("Product updates")}.click();`);
  await sleep(300);
  await c.run(`${API} for (const platform of ${JSON.stringify(Object.keys(VERSIONS))}) await api("POST", "/accounts/sandbox", { platform, name: "WePosted" });`);
  await click(NEXT);
  await c.until(`location.pathname === "/home"`, "home");
  for (let n = 0; ; n++) { // the agents work through the site
    const a = await c.run(`${API} return (await api("GET", "/analysis")).analysis;`);
    if (!a.running) { console.log(a.steps.map((s) => `${s.id} ${s.state}`).join(", ")); if (a.failed) throw new Error("A step failed: is words.mjs running?"); break; }
    if (n > 90) throw new Error("The analysis never finished");
    await sleep(2000);
  }
  const FEED = `[...document.querySelectorAll("h2")].find((h) => h.textContent.startsWith("Agents Feed"))`;
  for (let n = 0; n < 40 && (await c.run(`${API} return (await api("GET", "/feed")).items.some((i) => i.state === "writing");`)); n++) await sleep(1000);
  if (await c.run(`${API} return (await api("GET", "/feed")).items.some((i) => i.kind === "post" && !i.can.includes("approve"));`)) throw new Error("A post in the feed can't be approved");
  await go("/home", FEED);
  await step("A few minutes later: your documents, your site and your drafts");
  await c.run(`${FEED}.closest("section").scrollIntoView(); scrollBy(0, -32);`);
  await step("Approve, edit or skip each draft");
  await go("/context/marketing-strategy", `document.querySelector("h1")`);
  await step("The strategy every agent works from");
  await phone(1);
  await go("/analytics", `document.querySelector(".score.big")`);
  await step("What to fix on your site");

  // The launch post, with a version for each channel.
  const id = await c.run(`${API} const post = await api("POST", "/posts", ${JSON.stringify(POST)}); await api("POST", "/posts/" + post.id + "/adapt", {}); return post.id;`);
  await c.run(`${API} const words = ${JSON.stringify(VERSIONS)}, format = { x: "thread" };
    for (const v of (await api("GET", "/posts/${id}")).versions) await api("PATCH", "/versions/" + v.id, { ...words[v.platform], format: format[v.platform] ?? "post" });`);
  const tab = (name) => `[...document.querySelectorAll("[role=tab]")].find((t) => t.textContent.trim().startsWith("${name}"))`;
  const open = async (name) => { await go(`/compose/${id}`, `document.querySelectorAll("[role=tab]").length === ${Object.keys(VERSIONS).length}`); await c.run(`${tab(name)}.click();`); await sleep(600); };
  const TOP = `const w = document.querySelector(".window"); w.scrollBy(0, document.querySelector("[role=tablist]").getBoundingClientRect().top - document.querySelector(".window-head").offsetHeight - 16);`;
  await open("LinkedIn"); await phone(2, TOP); await open("X"); await phone(3, TOP);
  await open("LinkedIn");
  await step("One post, and the LinkedIn version beside it");
  await step("The X version, as a thread", await click(tab("X")));
  await step("Check what goes out", await click(press(`(t, b) => t === "Approve" && !b.closest("dialog")`)));
  await click(press(`(t) => t === "Pick a time"`));
  await sleep(400);
  await click(press(`(t, b) => /^Approve 4/.test(t) && b.closest("dialog")`));
  await sleep(1500);
  await go("/calendar", `document.querySelector(".entry")`);
  await step("Approved, and on the calendar");

  // The chat, last: it knows everything above.
  await go("/home", `document.querySelector(".chat-box textarea")`);
  await write(`document.querySelector(".chat-box textarea")`, "What needs me today?");
  await c.run(`document.querySelector(".chat-box").requestSubmit();`);
  await c.until(`document.querySelector(".chat .answer")`, "an answer");
  await c.run(`document.activeElement?.blur();`);
  await step("Ask about any of it");
  await phone(4, `document.querySelector(".chat").dataset.state === "open" || document.querySelector(".chat-open")?.click();`);
  writeFileSync(new URL("steps.json", OUT), JSON.stringify(steps));
  console.log(steps.length, "steps");
} finally { await c.close(); }
