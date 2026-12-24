// A small driver for a hidden Chrome window, using only what Node has built in.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const CHROME = process.env.CHROME ?? { win32: "C:/Program Files/Google/Chrome/Application/chrome.exe", darwin: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" }[process.platform] ?? "google-chrome";
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function openChrome({ width, height, scale }) {
  const profile = mkdtempSync(path.join(tmpdir(), "weposted-demo-"));
  const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, `--window-size=${width},${height}`, "--hide-scrollbars", "--no-first-run", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const browser = await new Promise((resolve, reject) => {
    chrome.on("error", reject);
    chrome.stderr.on("data", (d) => { const m = String(d).match(/ws:\/\/[^\s]+/); if (m) resolve(m[0]); });
  });
  const tabs = await (await fetch(`http://${new URL(browser).host}/json`)).json();
  const ws = new WebSocket(tabs.find((t) => t.type === "page").webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let id = 0;
  const waiting = new Map();
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (!m.id) return;
    const [ok, no] = waiting.get(m.id); waiting.delete(m.id);
    if (m.error) no(new Error(m.error.message)); else ok(m.result);
  };
  const send = (method, params = {}) => new Promise((ok, no) => { waiting.set(++id, [ok, no]); ws.send(JSON.stringify({ id, method, params })); });
  await send("Page.enable");
  const size = (w, h, s) => send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: s, mobile: false });
  await size(width, height, scale);
  /** Runs code in the page and returns its value. */
  const run = async (code) => {
    const r = await send("Runtime.evaluate", { expression: `(async () => { ${code} })()`, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  const until = async (test, what = test) => { for (let i = 0; i < 150; i++) { if (await run(`return Boolean(${test})`).catch(() => false)) return; await sleep(100); } throw new Error(`Waited too long for: ${what}`); };
  const go = async (url) => { await send("Page.navigate", { url }); await sleep(300); await until('document.readyState === "complete"', url); await sleep(500); };
  const shot = async (clip) => Buffer.from((await send("Page.captureScreenshot", { format: "png", ...(clip && { clip: { scale: 1, ...clip } }) })).data, "base64");
  const close = async () => {
    const gone = new Promise((r) => chrome.once("exit", r));
    await send("Browser.close").catch(() => {});
    await Promise.race([gone, sleep(3000)]);
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Windows may still hold a file; it's in the temp folder */ }
  };
  return { send, run, until, go, shot, size, close };
}
