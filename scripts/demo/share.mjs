/**
 * Draws the picture that appears when someone shares a link to WePosted, and the icons made from src/app/icon.svg.
 * Run it after record.mjs, with the app running:  node scripts/demo/share.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { openChrome, sleep } from "./chrome.mjs";

const ROOT = new URL("../../", import.meta.url), at = (p) => new URL(p, ROOT);
const shot = readFileSync(at("public/demo/step-0.webp")).toString("base64"), icon = readFileSync(at("src/app/icon.svg"));

const page = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600&display=swap"><style>
*{box-sizing:border-box;margin:0}body{width:1200px;height:630px;overflow:hidden;background:#F7F6F3;color:#1F1E1C;font:400 26px/1.45 Inter,sans-serif;position:relative}
.words{position:absolute;left:64px;top:64px;width:470px}.brand{display:flex;align-items:center;gap:14px;font-weight:600;font-size:28px}.brand img{width:44px;border-radius:8px}
h1{margin-top:104px;font-size:56px;line-height:1.06;letter-spacing:-.035em;font-weight:600}p{margin-top:28px;color:#66635D;text-wrap:balance}
.shot{position:absolute;left:656px;top:64px;width:544px;height:620px;border:1px solid #D9D6CF;border-radius:20px 0 0 0;overflow:hidden;background:#FCFBF9}
.shot img{position:absolute;width:1360px;left:-676px;top:-134px}</style>
<div class="words"><div class="brand"><img src="data:image/svg+xml;base64,${icon.toString("base64")}">WePosted</div><h1>Your autonomous AI social media manager.</h1><p>You approve every post before it goes out.</p></div>
<div class="shot"><img src="data:image/webp;base64,${shot}"></div>`;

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
