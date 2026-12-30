/**
 * The post boxes in the landing page's "What goes out" section are the app's own (ui/editor/composer.tsx), written into the page as plain HTML.
 * After changing a composer, its look or the launch post, run:  npx tsx scripts/demo/composers.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { platform } from "../../src/platforms";
import { SHOWCASE_FACE } from "../../src/platforms/sandbox";
import { Composer } from "../../src/ui/editor/composer";
// @ts-expect-error A plain script without types.
import { POST, VERSIONS } from "./launch-post.mjs";

const PAGE = "public/landing.html";
const FIRST = "x"; // the one that is open when the page loads
const WHY: Record<string, string> = {
  linkedin: "Opens with why it matters to the reader, lists the limits, and ends on a question.",
  x: `Split into three posts, because the original is ${POST.body.length} characters and X allows 280. The link sits alone at the end.`,
  threads: "Starts with one thing we learned instead of the announcement.",
  facebook: "Says the news first, because Facebook folds long posts behind “See more”.",
  reddit: "Says it’s our own project, names what’s missing, and asks a question people there can answer.",
};
const versions = Object.entries(VERSIONS as Record<string, { text: string; title?: string; parts?: string[] }>);
const n = (x: number) => x.toLocaleString("en-US");
const curly = (s: string) => s.replace(/(\w)'(\w)/g, "$1’$2").replace(/"([^"]*)"/g, "“$1”");

/** Pictures of a post box: nothing in them scrolls or takes focus. */
const box = (id: string, title: string, text: string, parts: string[] | undefined, length: { length: number; max: number }) => renderToStaticMarkup(createElement(Composer, {
  v: { platform: id, platformName: platform(id).name, format: parts ? "thread" : "post", body: parts ? "thread" : "single", content: { title: curly(title), text: curly(text), parts: (parts ?? []).map(curly) }, files: [], account: { name: "WePosted", avatar: SHOWCASE_FACE } as never, titled: false }, length,
})).replace(/^(<link[^>]*>)+| tabindex="0"| referrerPolicy="no-referrer"/g, "").replace(/^<div class="cx-wrap">|<\/div>$/g, "").replaceAll(`<img class="face"`, `<img class="face" width="40" height="40" loading="lazy"`);

export function panels() {
  return versions.map(([id, { text, title = "", parts }]) => {
    const p = platform(id), format = p.formats.find((f) => f.id === (parts ? "thread" : "post"))!;
    const lengths = (parts ?? [text]).map((t) => p.measure(t)), max = format.maxText ?? p.maxText;
    const said = parts ? `<small>${["", "One post", "Two posts", "Three posts"][parts.length]}<span>${lengths.map(n).join(", ")} / ${n(max)}</span></small>` : `<small>One post<span>${n(lengths[0])} / ${n(max)}</span></small>`;
    return `   <article class="version" data-panel="${id}"${id === FIRST ? "" : " hidden"}>${box(id, title, text, parts, { length: lengths[0], max })}${said}<p class="why"><b>What changed.</b> ${WHY[id]}</p></article>`;
  }).join("\n");
}

/** Only the composer rules these boxes use, in the page's own text sizes. */
export function styles() {
  const css = readFileSync("src/app/globals.css", "utf8"), used = new Set([...panels().matchAll(/class="([^"]+)"/g)].flatMap((m) => m[1].split(" ")));
  const part = css.slice(css.indexOf(".cx {"), css.indexOf(".cx-reply")).replace(/@media \(hover: hover\) \{.*?\}\s*\}/g, "");
  const sizes: Record<string, string> = { meta: "small", lead: "body", title: "lead", display: "title" };
  return [...part.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, selectors, rules]) => {
    const kept = selectors.trim().split(/,(?![^(]*\))/).map((s) => s.trim()).filter((s) => !/:(focus-visible|active)|button|video|\.shots|h4|\bul\b|\bol\b|blockquote|\bpre\b/.test(s) && [...s.matchAll(/\.([a-z-]+)/g)].every((m) => used.has(m[1])));
    const said = rules.trim().replace(/;$/, "").replace(/--t-(meta|lead|title|display)\b/g, (_, t: string) => `--t-${sizes[t]}`).replace(/max-height: \d+px; ?|(; )?overflow: auto/g, "").replace(/;$/, "").replace(/([:;]) /g, "$1");
    return kept.length && said ? [`${kept.join(",")}{${said}}`] : [];
  }).join("\n");
}

const between = (page: string, start: string, end: string, inside: string) => {
  const a = page.indexOf(start), b = page.indexOf(end);
  if (a < 0 || b < a) throw new Error(`${start} is missing from ${PAGE}`);
  return `${page.slice(0, a + start.length)}\n${inside}\n${page.slice(b)}`;
};
export const written = (page: string) => between(between(page, "/* composers */", "/* /composers */", styles()), "<!-- composers -->", "<!-- /composers -->", panels());

if (process.argv[1]?.endsWith("composers.ts")) writeFileSync(PAGE, written(readFileSync(PAGE, "utf8")));
