import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PLATFORMS } from "@/platforms";
import { publicPlan } from "@/core/billing";
import { PLANS } from "@/core/plans";
import { includes } from "@/ui/plan-list";

const read = (file: string) => readFileSync(file, "utf8");
const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const file = path.join(dir, name);
  return statSync(file).isDirectory() ? files(file) : /\.(tsx?|css)$/.test(name) ? [file] : [];
});
const landing = read("public/landing.html");
const text = landing.replace(/<style>[\s\S]*?<\/style>|<script>[\s\S]*?<\/script>|<[^>]+>/g, " ");

describe("text sizes", () => {
  const raw = /font-size:\s*[\d.]+(px|rem|em)|font:[^;}]*\d(px|rem|em)|fontSize:\s*["'`]?\d/;
  it.each([...files("src"), "public/landing.html"].map((f) => [f]))("%s uses only the named sizes", (file) => {
    expect(read(file).split("\n").filter((line) => raw.test(line))).toEqual([]);
  });
  it("has six sizes in the app and six on the landing page", () => {
    for (const css of [read("src/app/globals.css"), landing]) expect(new Set(css.match(/--t-[a-z0-9]+(?=:)/g)).size).toBe(6);
  });
});

it("closes the post window on every other page", () => {
  const APP = path.join("src", "app", "(app)"), MODAL = path.join(APP, "@modal");
  const pages = (dir: string) => files(dir).filter((f) => path.basename(f) === "page.tsx").map((f) => path.relative(dir, f)).filter((f) => !/^(@modal|compose|\(\.\)compose)/.test(f)).sort();
  expect(pages(MODAL), "add src/app/(app)/@modal/<page>/page.tsx, like the ones there").toEqual(pages(APP));
});

describe("the landing page tells the truth", () => {
  it("has no made-up company and no AI badges", () => {
    for (const file of [...files("src"), "public/landing.html"]) expect(read(file), file).not.toMatch(/northwind|✦|✨/i);
  });
  it.each(PLATFORMS.map((p) => [p.id, p] as const))("states the real limits and numbers for %s", (id, p) => {
    const row = landing.match(new RegExp(`<tr id="for-${id}">.*`))![0];
    expect(row).toContain(p.maxText.toLocaleString("en-US"));
    if (p.maxHashtags) expect(row).toContain(`${p.maxHashtags} hashtags`);
    expect(row).toContain(p.publishing === "assisted" ? "You paste it" : "WePosted posts it");
    const numbers = p.metrics.length ? p.metrics.join(", ") : "Not shared";
    expect(row.toLowerCase()).toContain(`>${numbers.toLowerCase()}</td>`);
  });
  it.each(PLANS.map((p) => [p.id, p] as const))("has the real price and limits of %s", (id, p) => {
    const card = landing.match(new RegExp(`<li id="plan-${id}">.*`))![0];
    expect(card).toContain(`<b>$${p.price / 100}</b>`);
    for (const line of includes(publicPlan(p))) expect(card).toContain(`<li>${line}</li>`);
  });
  it("shows the same launch post as the demo pictures", async () => {
    // @ts-expect-error A plain script without types.
    const { POST, VERSIONS } = await import("../scripts/demo/launch-post.mjs");
    const plain = (s: string) => s.replace(/&amp;/g, "&").replace(/[’']/g, "'").replace(/[“”"]/g, '"').replace(/https:\/\//g, "").replace(/\s+/g, "");
    const page = plain(text);
    for (const v of [POST.body, ...Object.values(VERSIONS as Record<string, { text: string; parts?: string[] }>).flatMap((x) => x.parts ?? [x.text])]) expect(page).toContain(plain(v));
  });
  it("sends Speed Insights the bare address only", () => {
    for (const s of [landing, read("src/ui/speed.tsx")]) expect(s).toContain("url: e.url.split(/[?#]/)[0]");
  });
  it("only links to places that exist on the page", () => {
    for (const [, id] of landing.matchAll(/href="#([^"]+)"/g)) expect(landing, id).toContain(`id="${id}"`);
  });
  it("has every picture it asks for", () => {
    for (const [, file] of landing.matchAll(/(?:src|srcset)="(\/(?:demo|platforms)\/[^"]+)"/g)) expect(statSync(`public${file}`).size).toBeGreaterThan(0);
    const steps = JSON.parse(landing.match(/data-steps='([^']+)'/)![1]) as unknown[];
    expect(steps, "copy public/demo/steps.json into data-steps after a new recording").toEqual(JSON.parse(read("public/demo/steps.json")));
    steps.forEach((_, i) => expect(statSync(`public/demo/step-${i}.webp`).size).toBeGreaterThan(0));
  });
});

it("says an X post and an Instagram post, but a LinkedIn post", async () => {
  const { withA } = await import("@/platforms/check");
  expect(["X post", "Instagram account", "LinkedIn post"].map(withA)).toEqual(["An X post", "An Instagram account", "A LinkedIn post"]);
});

it("draws every channel's icon as a tile filled with its own colour, without an outline", () => {
  for (const f of files("public/platforms")) expect(read(f), f).toMatch(/^<svg [^>]*viewBox="0 0 24 24">(<defs>.*<\/defs>)?<rect width="24" height="24" rx="5\.5" fill="(?!#fff|white|none)[^"]+"\/>/);
  expect(read("src/app/globals.css").match(/\.glyph[^{]*\{[^}]*\}/g)!.join("")).not.toContain("border:");
});
