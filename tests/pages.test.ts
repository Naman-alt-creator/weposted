import { existsSync, readFileSync, statSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import Features from "@/app/features/page";
import OpenSource from "@/app/open-source/page";
import Platforms from "@/app/platforms/page";
import Pricing from "@/app/pricing/page";
import { publicPlan } from "@/core/billing";
import { PLANS } from "@/core/plans";
import { PAGES, REPO } from "@/core/site";
import { PLATFORMS } from "@/platforms";
import { includes } from "@/ui/plan-list";
import { MENU } from "@/ui/site";

const landing = readFileSync("public/landing.html", "utf8");
const plain = (html: string) => html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
const HTML: Record<string, string> = Object.fromEntries(([["/features", Features], ["/platforms", Platforms], ["/pricing", Pricing], ["/open-source", OpenSource]] as const).map(([p, Page]) => [p, renderToStaticMarkup(createElement(Page))]));
const pages = Object.entries(HTML);
const menuOf = (html: string) => [...html.match(/<nav aria-label="Main">(.*?)<\/nav>/)![1].matchAll(/href="([^"]+)"[^>]*>([^<]+)</g)].map((m) => [m[1], m[2]]);

it("has the same menu on every page, the front page included", () => {
  for (const html of [landing, ...Object.values(HTML)]) expect(menuOf(html)).toEqual(MENU.map((m) => [...m]));
});

describe.each(pages)("%s", (path, html) => {
  it("has one main heading and marks itself in the menu", () => {
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html.match(/<nav aria-label="Main">.*?<\/nav>/)![0].match(/<a[^>]*aria-current="page"[^>]*>/g)!.join()).toContain(`href="${path}"`);
  });
  it("only links to places and pictures that exist", () => {
    for (const [, to, id] of html.matchAll(/href="(\/[a-z-]*)(?:#([^"]+))?"/g)) {
      if (to === "/signin") continue;
      if (to !== "/" && !to.startsWith("/api") && !to.startsWith("/settings")) expect(Object.keys(PAGES), to).toContain(to);
      if (id) expect(HTML[to], `${to}#${id}`).toContain(`id="${id}"`);
    }
    for (const [, file] of html.matchAll(/ src="(\/[^"]+)"/g)) expect(statSync(`public${file}`).size, file).toBeGreaterThan(0);
    for (const [, file] of html.matchAll(new RegExp(`href="${REPO}/blob/main/([^"]+)"`, "g"))) expect(existsSync(file), file).toBe(true);
  });
  it("shows nothing unfinished", () => expect(plain(html)).not.toMatch(/undefined|Infinity|NaN|null|\[object/));
});

it("sends people from the front page to parts that exist", () => {
  const links = [...landing.matchAll(/href="(\/(?:features|platforms|pricing|open-source))#([^"]+)"/g)];
  expect(links.length).toBeGreaterThan(0);
  for (const [, to, id] of links) expect(HTML[to], `${to}#${id}`).toContain(`id="${id}"`);
});

it("lists every platform once, with its real limit, numbers and way of posting", () => {
  for (const p of PLATFORMS) {
    const rows = HTML["/platforms"].match(new RegExp(`<tr id="${p.id}">.*?</tr>`, "g"))!;
    expect(rows, p.id).toHaveLength(1);
    const text = plain(rows[0]);
    expect(text).toContain(p.maxText.toLocaleString("en-US"));
    expect(text).toContain(p.publishing === "assisted" ? "You paste it" : "WePosted posts it");
    expect(text.toLowerCase()).toContain(p.metrics.length ? p.metrics.join(", ") : "not shared");
  }
  expect(plain(HTML["/platforms"])).toMatch(/1,024 bytes/); // Farcaster counts bytes
  expect(PLATFORMS.filter((p) => p.measure("é") === 2).map((p) => p.id)).toEqual(["farcaster"]);
});

it("has the real prices and limits, and tells search engines the same questions and answers", () => {
  const html = HTML["/pricing"], text = plain(html);
  for (const p of PLANS) {
    expect(html).toContain(`<b>$${p.price / 100}</b> a month`);
    for (const line of includes(publicPlan(p))) expect(html).toContain(`<li>${line}</li>`);
  }
  const graph = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].flatMap((m) => JSON.parse(m[1])["@graph"] ?? []);
  const faq = graph.find((x) => x["@type"] === "FAQPage").mainEntity as { name: string; acceptedAnswer: { text: string } }[];
  expect(faq.length).toBeGreaterThan(4);
  for (const q of faq) expect(text).toContain(q.name + q.acceptedAnswer.text);
  expect(graph.find((x) => x["@type"] === "Service").offers.map((o: { price: string }) => o.price)).toEqual(["0", ...PLANS.map((p) => String(p.price / 100))]);
});
