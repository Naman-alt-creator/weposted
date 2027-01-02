/**
 * Draws the picture that appears when someone shares a link to WePosted, and the icons made from src/app/icon.svg.
 * Run it with:  node scripts/demo/share.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { openChrome, sleep } from "./chrome.mjs";

const ROOT = new URL("../../", import.meta.url), at = (p) => new URL(p, ROOT);
const icon = readFileSync(at("src/app/icon.svg"));

// The name, the headline in a light weight, and a chip for each agent: eight for channels, four for the website, each with its small coloured icon.
const AGENTS = [["LinkedIn", "platforms/linkedin"], ["X", "platforms/x"], ["Facebook", "platforms/facebook"], ["Reddit", "platforms/reddit"], ["Bluesky", "platforms/bluesky"], ["Mastodon", "platforms/mastodon"], ["Dev.to", "platforms/devto"], ["Product Hunt", "platforms/producthunt"], ["SEO", "agents/seo"], ["GEO", "agents/geo"], ["Writer", "agents/writer"], ["Coding", "agents/code"]];
// Nearly black tiles would disappear here, so they are lifted to charcoal, as in the app.
const icon64 = (id) => `data:image/svg+xml;base64,${Buffer.from(readFileSync(at(`public/${id}.svg`), "utf8").replace(/(<rect[^>]*fill=")#(?:000|000000|161616|0A0A0A)"/, `$1#3E3C39"`)).toString("base64")}`;

const page = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400&display=swap"><style>
*{box-sizing:border-box;margin:0}body{width:1200px;height:630px;overflow:hidden;background:#060605;color:#E9E6DF;font:300 26px/1 Inter,sans-serif;padding:72px;display:flex;flex-direction:column;justify-content:space-between}
p{font-size:30px;letter-spacing:-.02em;font-weight:400}h1{font-size:64px;line-height:1.14;letter-spacing:-.04em;font-weight:300}
ul{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:12px}li{display:flex;align-items:center;gap:11px;padding:11px 20px 11px 12px;font-size:23px;border:1px solid #2B2927;border-radius:99px;background:#0F0F0E;color:#CDC9C0;font-weight:400;letter-spacing:-.01em}img{width:30px;height:30px;border-radius:8px}</style>
<p>WePosted</p>
<h1>Your AI growth team for content,<br>social media and organic distribution</h1>
<ul>${AGENTS.map(([name, id]) => `<li><img src="${icon64(id)}">${name} agent</li>`).join("")}</ul>`;

const c = await openChrome({ width: 1200, height: 630, scale: 1 });
try {
  await c.run(`document.open(); document.write(${JSON.stringify(page)}); document.close();`);
  await sleep(1500);
  await c.run(`const got = await Promise.all([document.fonts.load("300 76px Inter"), document.fonts.load("400 26px Inter")]); if (got.some((f) => !f.length)) throw new Error("Inter didn't load");`);
  writeFileSync(at("public/share.png"), await sharp(await c.shot()).png({ palette: true, quality: 90 }).toBuffer());
} finally { await c.close(); }

const png = (size) => sharp(icon, { density: 72 * (size / 32) * 2 }).resize(size, size).png().toBuffer();
writeFileSync(at("src/app/apple-icon.png"), await sharp(icon, { density: 810 }).resize(180, 180).flatten({ background: "#111110" }).png().toBuffer());
writeFileSync(at("public/logo.png"), await png(512));
// An .ico file can simply hold a PNG: a 6-byte header, one 16-byte entry, then the picture.
const small = await png(48), head = Buffer.alloc(22);
head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4); head.writeUInt8(48, 6); head.writeUInt8(48, 7); head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12); head.writeUInt32LE(small.length, 14); head.writeUInt32LE(22, 18);
writeFileSync(at("src/app/favicon.ico"), Buffer.concat([head, small]));
