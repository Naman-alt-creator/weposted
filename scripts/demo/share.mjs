/**
 * Draws the picture that appears when someone shares a link to WePosted, and the icons made from src/app/icon.svg.
 * Run it with:  node scripts/demo/share.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { openChrome, sleep } from "./chrome.mjs";

const ROOT = new URL("../../", import.meta.url), at = (p) => new URL(p, ROOT);
const icon = readFileSync(at("src/app/icon.svg"));

// Words on the left. On the right, channel icons as square tiles that touch each other and the edges.
const ICONS = ["linkedin", "x", "youtube", "bluesky", "instagram", "facebook", "threads", "reddit", "tiktok", "pinterest", "mastodon", "medium", "producthunt", "discord", "github", "telegram"];
const tile = (id) => `<img src="data:image/svg+xml;base64,${Buffer.from(readFileSync(at(`public/platforms/${id}.svg`), "utf8").replace('rx="5.5"', "")).toString("base64")}">`;

const page = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600&display=swap"><style>
*{box-sizing:border-box;margin:0}body{width:1200px;height:630px;overflow:hidden;background:#F7F6F3;color:#1F1E1C;font:400 26px/1.45 Inter,sans-serif;display:grid;grid-template-columns:600px 600px}
.words{padding:64px;display:flex;flex-direction:column}.brand{font-weight:600;font-size:32px;letter-spacing:-.02em}
h1{margin-top:auto;font-size:56px;line-height:1.06;letter-spacing:-.035em;font-weight:600}p:last-child{margin-top:24px;color:#66635D;text-wrap:balance}
.icons{height:630px;display:grid;grid-template:repeat(4,157.5px)/repeat(4,150px)}.icons img{width:100%;height:100%;object-fit:cover;display:block}</style>
<div class="words"><p class="brand">WePosted</p><h1>Your autonomous AI social media manager.</h1><p>You approve every post before it goes out.</p></div>
<div class="icons">${ICONS.map(tile).join("")}</div>`;

const c = await openChrome({ width: 1200, height: 630, scale: 1 });
try {
  await c.run(`document.open(); document.write(${JSON.stringify(page)}); document.close();`);
  await sleep(1500);
  await c.run(`const got = await Promise.all([document.fonts.load("600 56px Inter"), document.fonts.load("400 26px Inter")]); if (got.some((f) => !f.length)) throw new Error("Inter didn't load");`);
  writeFileSync(at("public/share.png"), await sharp(await c.shot()).png({ palette: true, quality: 90 }).toBuffer());
} finally { await c.close(); }

const png = (size) => sharp(icon, { density: 72 * (size / 32) * 2 }).resize(size, size).png().toBuffer();
writeFileSync(at("src/app/apple-icon.png"), await sharp(icon, { density: 810 }).resize(180, 180).flatten({ background: "#1F1E1C" }).png().toBuffer());
writeFileSync(at("public/logo.png"), await png(512));
// An .ico file can simply hold a PNG: a 6-byte header, one 16-byte entry, then the picture.
const small = await png(48), head = Buffer.alloc(22);
head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4); head.writeUInt8(48, 6); head.writeUInt8(48, 7); head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12); head.writeUInt32LE(small.length, 14); head.writeUInt32LE(22, 18);
writeFileSync(at("src/app/favicon.ico"), Buffer.concat([head, small]));
