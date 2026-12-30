/**
 * Draws the picture that appears when someone shares a link to WePosted, and the icons made from src/app/icon.svg.
 * Run it with:  node scripts/demo/share.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { openChrome, sleep } from "./chrome.mjs";

const ROOT = new URL("../../", import.meta.url), at = (p) => new URL(p, ROOT);
const icon = readFileSync(at("src/app/icon.svg"));

// Words on the left. On the right, one tile for each agent: six for channels, five for the website. They touch each other and the edges.
const ICONS = ["platforms/linkedin", "platforms/x", "platforms/instagram", "platforms/tiktok", "platforms/reddit", "platforms/facebook", "agents/seo", "agents/aeo", "agents/geo", "agents/writer", "agents/code"];
// The mark sits in the middle of a tile that its background fills, so nothing is cut off.
const tile = (id) => {
  const svg = readFileSync(at(`public/${id}.svg`), "utf8"), square = svg.replace(/ rx="[\d.]+"/, "");
  const src = (s) => `url(data:image/svg+xml;base64,${Buffer.from(s).toString("base64")})`;
  const back = square.replace(/(<rect[^>]*\/>)[\s\S]*<\/svg>/, "$1</svg>").replace("<svg ", '<svg preserveAspectRatio="none" ');
  return `<i style="background-image:${src(square.replace(/<rect[^>]*\/>/, ""))},${src(back)}"></i>`;
};

const page = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600&display=swap"><style>
*{box-sizing:border-box;margin:0}body{width:1200px;height:630px;overflow:hidden;background:#161615;color:#E9E6DF;font:400 26px/1.45 Inter,sans-serif;display:grid;grid-template-columns:600px 600px}
.words{padding:64px;display:flex;flex-direction:column}
h1{margin-top:auto;font-size:56px;line-height:1.06;letter-spacing:-.035em;font-weight:600}p:last-child{margin-top:24px;color:#A5A199;text-wrap:balance}
.icons{height:630px;display:grid;grid-template:repeat(4,157.5px)/repeat(3,200px)}.icons i{background:center/138px 138px no-repeat,center/100% 100% no-repeat}.icons i:nth-child(6){background-position:center bottom,center}.icons i:last-child{grid-column:span 2}</style>
<div class="words"><h1>WePosted, that does social and organic marketing for you</h1><p>Agents for your channels, your search results and your articles. Nothing goes out without your yes.</p></div>
<div class="icons">${ICONS.map(tile).join("")}</div>`;

const c = await openChrome({ width: 1200, height: 630, scale: 1 });
try {
  await c.run(`document.open(); document.write(${JSON.stringify(page)}); document.close();`);
  await sleep(1500);
  await c.run(`const got = await Promise.all([document.fonts.load("600 56px Inter"), document.fonts.load("400 26px Inter")]); if (got.some((f) => !f.length)) throw new Error("Inter didn't load");`);
  writeFileSync(at("public/share.png"), await sharp(await c.shot()).png({ palette: true, quality: 90 }).toBuffer());
} finally { await c.close(); }

const png = (size) => sharp(icon, { density: 72 * (size / 32) * 2 }).resize(size, size).png().toBuffer();
writeFileSync(at("src/app/apple-icon.png"), await sharp(icon, { density: 810 }).resize(180, 180).flatten({ background: "#111110" }).png().toBuffer());
writeFileSync(at("public/logo.png"), await png(512));
// An .ico file can simply hold a PNG: a 6-byte header, one 16-byte entry, then the picture.
const small = await png(48), head = Buffer.alloc(22);
head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4); head.writeUInt8(48, 6); head.writeUInt8(48, 7); head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12); head.writeUInt32LE(small.length, 14); head.writeUInt32LE(22, 18);
writeFileSync(at("src/app/favicon.ico"), Buffer.concat([head, small]));
