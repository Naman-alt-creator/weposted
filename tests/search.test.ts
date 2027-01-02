import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as llms } from "@/app/llms.txt/route";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { PLANS } from "@/core/plans";
import { announce, announceChanges, breadcrumbs, EVERY, INDEXNOW_KEY, pageMetadata, PRIVATE, SHARE, SITE, type Path } from "@/core/site";
import { PLATFORMS } from "@/platforms";

const read = (file: string) => readFileSync(file, "utf8");
const landing = read("public/landing.html"), head = landing.slice(0, landing.indexOf("</head>"));
const pages = Object.entries(EVERY) as [Path, (typeof EVERY)[string]][];
const versusPage = (p: string) => p.startsWith("/compare/"), agentPage = (p: string) => p.startsWith("/mcp/"), ourPage = (p: string) => p.startsWith("/agent/"), toolPage = (p: string) => p.startsWith("/tools/");
const file = (p: Path) => (p === "/" ? "public/landing.html" : versusPage(p) ? "src/core/rivals.ts" : agentPage(p) ? "src/core/ai-agents.ts" : ourPage(p) ? "src/core/our-agents.ts" : toolPage(p) ? "src/core/tools.ts" : `src/app${p}/page.tsx`);
const onOurSite = () => vi.stubEnv("WEPOSTED_URL", SITE);
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("public pages", () => {
  it("have titles and descriptions that fit in a search result, and none twice", () => {
    for (const [p, { title, description }] of pages) {
      expect(title.length, `${p} title`).toBeLessThanOrEqual(60);
      expect(description.length, `${p} description`).toBeLessThanOrEqual(160);
    }
    for (const key of ["title", "description"] as const) expect(new Set(pages.map(([, x]) => x[key])).size).toBe(pages.length);
  });
  it.each(pages.map(([p]) => [p]))("%s names its own address and has a share card", (p) => {
    const m = pageMetadata(p);
    expect(m.alternates!.canonical).toBe(SITE + p);
    expect(m.openGraph).toMatchObject({ url: SITE + p, images: [SHARE] });
    if (p === "/blog") expect(read(file(p))).toContain('pageMetadata("/blog")'); // asks to stay out of search while it is empty
    else if (p !== "/" && !versusPage(p) && !agentPage(p) && !ourPage(p) && !toolPage(p)) expect(read(file(p))).toContain(`export const metadata = pageMetadata("${p}");`);
  });
  it("the front page says the same as the list, in its own file", () => {
    const { title, description } = EVERY["/"], tag = (name: string) => head.match(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`))?.[1];
    expect(head).toContain(`<title>${title}</title>`);
    expect(head).toContain(`<link rel="canonical" href="${SITE}/">`);
    expect([tag("description"), tag("og:title"), tag("og:description"), tag("og:url"), tag("og:image"), tag("og:image:alt"), tag("twitter:card")])
      .toEqual([description, title, description, `${SITE}/`, SITE + SHARE.url, SHARE.alt, "summary_large_image"]);
    expect(landing.match(/<h1[ >]/g)).toHaveLength(1);
  });
  it("the share picture and icons exist at the size they claim", async () => {
    expect(await sharp("public/share.png").metadata()).toMatchObject({ width: SHARE.width, height: SHARE.height });
    for (const f of ["public/logo.png", "src/app/icon.svg", "src/app/apple-icon.png", "src/app/favicon.ico"]) expect(statSync(f).size).toBeGreaterThan(0);
  });
  it("don't claim a change date that is in the future or older than the page's last commit", () => {
    const today = new Date(Date.now() + 14 * 3600_000).toISOString().slice(0, 10); // it's already tomorrow in some places
    for (const [p, { changed }] of pages) {
      expect(changed <= today, `${p} is dated ${changed}`).toBe(true);
      if (p === "/" || !existsSync(".git")) continue; // the front page's list of changes is touched by every release
      const last = execFileSync("git", ["log", "-1", "--format=%as", "--", file(p)], { encoding: "utf8" }).trim();
      if (last) expect(changed >= last, `${p} changed on ${last}: update PAGES in src/core/site.ts`).toBe(true);
    }
  });
});

it("sends the old address of every public page to its one true address", async () => {
  const { default: config } = await import("../next.config");
  const old = (await config.redirects!()).filter((r) => r.has?.some((h) => h.type === "host" && h.value === "weposted.vercel.app"));
  expect(old.map((r) => [r.source, r.destination, "permanent" in r && r.permanent])).toEqual(pages.map(([p]) => p as string).filter((p) => !versusPage(p) && !agentPage(p) && !ourPage(p) && !toolPage(p)).flatMap((p) => (p === "/compare" ? [p, "/compare/:tool"] : p === "/mcp" ? [p, "/mcp/:agent"] : p === "/tools" ? [p, "/tools/:tool"] : p === "/blog" ? [p, "/blog/:post"] : [p])).map((p) => [p, SITE + p, true]));
});

it("sends an address with a stray backslash to the real page, and leaves the others alone", async () => {
  const { pathToRegexp } = createRequire(import.meta.url)("next/dist/compiled/path-to-regexp");
  const { default: config } = await import("../next.config");
  const rule = (await config.redirects!()).find((r) => r.source.includes(":slash"))!;
  const match = (path: string) => pathToRegexp(rule.source, [], { strict: true, sensitive: false }).exec(path)?.[1];
  for (const path of ["/privacy%5C", "/privacy%5C%5C%5C", "/privacy\\"]) expect(match(path)).toBe("privacy");
  expect(match("/settings/developer%5C")).toBe("settings/developer");
  for (const path of ["/", "/privacy", "/api/v1/openapi.json", "//evil.com%5C", "/%5Cevil.com", "/%5C"]) expect(match(path)).toBeUndefined();
});

describe("structured data", () => {
  const data = JSON.parse(head.match(/<script type="application\/ld\+json">(.*)<\/script>/)![1])["@graph"] as { "@type": string; offers?: { name: string; price: string }[]; logo?: string }[];
  it("says what this is, and leaves prices to the Pricing page", () => {
    expect(data.map((x) => x["@type"])).toEqual(["Organization", "WebSite", "WebPage", "Service", "FAQPage"]);
    expect(data[3].offers).toBeUndefined(); // The plans and their prices are on /pricing, which tests/pages.test.ts checks.
  });
  it("never claims ratings or reviews, because there are none", () => {
    for (const text of [landing, read("src/core/site.ts"), read("src/ui/legal.tsx")]) expect(text).not.toMatch(/aggregateRating|ratingValue|"Review"|reviewCount/);
  });
  it("shows where an inner page belongs", () => {
    expect(breadcrumbs("/terms").itemListElement.map((x) => [x.position, x.name, x.item])).toEqual([[1, "WePosted", `${SITE}/`], [2, "Terms", `${SITE}/terms`]]);
  });
});

describe("robots and sitemap", () => {
  it("lets robots read the public pages and nothing that belongs to one person", () => {
    onOurSite();
    const r = robots(), rules = r.rules as { userAgent: string | string[]; disallow: string[] }[];
    expect(r.sitemap).toBe(`${SITE}/sitemap.xml`);
    expect(rules[0].userAgent).toBe("*");
    for (const bot of ["GPTBot", "ChatGPT-User", "ClaudeBot", "PerplexityBot", "Google-Extended"]) expect(rules[1].userAgent).toContain(bot);
    for (const { disallow } of rules) {
      for (const [p] of pages) expect(disallow.some((d) => p.startsWith(d)), p).toBe(false);
      expect(disallow).toEqual(PRIVATE);
    }
  });
  it("forgets no page of the app", () => {
    const app = readdirSync("src/app/(app)").filter((d) => !d.startsWith("@") && statSync(path.join("src/app/(app)", d)).isDirectory()).map((d) => `/${d}`);
    expect(PRIVATE).toEqual(expect.arrayContaining(app));
    expect(read("src/app/(app)/layout.tsx")).toContain("robots: { index: false }");
    for (const p of ["signin", "onboarding"]) expect(read(`src/app/${p}/page.tsx`)).toContain("robots: { index: false }");
  });
  it("keeps other people's copies and test addresses out of search", () => {
    vi.stubEnv("WEPOSTED_URL", "https://posts.example.com");
    expect(robots()).toEqual({ rules: { userAgent: "*", disallow: "/" } });
  });
  it("lists every public page once, with the day it changed", async () => {
    expect(await sitemap()).toEqual(pages.filter(([p]) => p !== "/blog").map(([p, x]) => ({ url: SITE + p, lastModified: x.changed })));
    for (const [p] of pages) expect(existsSync(file(p)), p).toBe(true);
  });
  it("links every public page from the front page", () => {
    for (const [p] of pages) if (p !== "/" && !versusPage(p)) expect(landing).toContain(`href="${p}"`);
  });
});

it("tells AI assistants the real channels and prices", async () => {
  const r = llms(), text = await r.text();
  expect(r.headers.get("content-type")).toContain("text/plain");
  for (const p of PLATFORMS) expect(text).toContain(p.name);
  for (const p of PLANS) expect(text).toContain(`${p.name}: $${p.price / 100} a month`);
  expect(text).not.toMatch(/undefined|Infinity|null/);
});

describe("telling Bing about changes", () => {
  const listen = () => { const f = vi.fn<typeof fetch>(async () => new Response(null, { status: 202 })); vi.stubGlobal("fetch", f); return f; };
  const sent = (f: ReturnType<typeof listen>) => JSON.parse(f.mock.calls[0][1]!.body as string);
  it("has its key where they look for it", () => {
    expect(INDEXNOW_KEY).toMatch(/^[0-9a-f]{32}$/);
    expect(read(`public/${INDEXNOW_KEY}.txt`)).toBe(INDEXNOW_KEY);
  });
  it("sends the full addresses, and only from the real site", async () => {
    const f = listen();
    vi.stubEnv("WEPOSTED_URL", "http://localhost:3000");
    expect(await announce()).toBeNull();
    expect(f).not.toHaveBeenCalled();
    onOurSite();
    expect(await announce()).toBe(202);
    expect(sent(f)).toEqual({ host: "weposted.app", key: INDEXNOW_KEY, keyLocation: `${SITE}/${INDEXNOW_KEY}.txt`, urlList: pages.map(([p]) => SITE + p) });
  });
  it("reports a change once a day for two days, then stays quiet", async () => {
    onOurSite();
    const f = listen(), last = pages.map(([, x]) => x.changed).sort().at(-1)!, at = (days: number, hour: number) => new Date(Date.parse(`${last}T00:00:00Z`) + days * 86400_000 + hour * 3600_000);
    await announceChanges(at(0, 4));
    expect(f).not.toHaveBeenCalled(); // only at 3 in the morning
    await announceChanges(at(1, 3));
    expect(f).toHaveBeenCalledTimes(1);
    expect(sent(f).urlList).toEqual(pages.filter(([, x]) => x.changed === last).map(([p]) => SITE + p));
    await announceChanges(at(2, 3));
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("doesn't stop the hourly work when they can't be reached", async () => {
    onOurSite();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await announceChanges(new Date(`${EVERY["/"].changed}T03:00:00Z`));
    expect(log).toHaveBeenCalledWith("[indexnow]", "offline");
    log.mockRestore();
  });
});
