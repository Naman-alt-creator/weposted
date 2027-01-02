import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PLATFORMS } from "@/platforms";
import { OUR_AGENTS, ourPath } from "@/core/our-agents";
import { NOT_SITES } from "@/core/links";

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
  it("has six sizes in the app, one more for the number a page is about, and six on the landing page", () => {
    for (const [css, n] of [[read("src/app/globals.css"), 7], [landing, 6]] as const) expect(new Set(css.match(/--t-[a-z0-9]+(?=:)/g)).size).toBe(n);
  });
});

it("shows everyone the public page at the main address, signed in or not", async () => {
  const { default: config } = await import("../next.config");
  expect((await config.rewrites!() as { beforeFiles: unknown[] }).beforeFiles).toEqual([{ source: "/", destination: "/landing.html" }]);
  // The app's own way home is /home. A plain <a href="/">, or location.assign("/") after an account is deleted, goes to the public page on purpose.
  for (const f of files("src").filter((f) => /\.tsx?$/.test(f))) expect(read(f), f).not.toMatch(/<Link[^>]*href="\/"|(?:push|replace|redirect)\("\/"\)|redirectTo: "\/"/);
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
  it("has a setup prompt for every assistant it shows", () => {
    const offered = [...landing.matchAll(/data-for="(\w+)"/g)].map((m) => m[1]);
    const written = [...landing.match(/const prompts = \{\n([\s\S]*?)\n\};/)![1].matchAll(/^ {2}(\w+): /gm)].map((m) => m[1]);
    expect(offered).toEqual(written);
  });
  it("has a section that names an agent for each channel, links to it, and counts the channels right", () => {
    const top = landing.match(/<section class="plain" id="channels">[\s\S]*?<\/section>/)![0];
    const pills = [...top.matchAll(/<li><a href="([^"]+)">([\s\S]*?)<\/a><\/li>/g)].map(([, to, inside]) => ({ to, icon: inside.match(/platforms\/(\w+)\.svg/)?.[1], name: inside.match(/<b>(.*?)<\/b>/)![1], line: inside.match(/<span>(.*?)<\/span>/)![1] }));
    expect(pills).toHaveLength(PLATFORMS.length + OUR_AGENTS.filter((a) => !PLATFORMS.some((p) => p.id === a.id)).length);
    for (const p of pills) {
      expect(p.name).toMatch(/ agent$/);
      const own = OUR_AGENTS.find((a) => ourPath(a) === p.to);
      if (own) expect([own.name, own.line]).toEqual([p.name, p.line]); else expect(PLATFORMS.find((x) => `/platforms#${x.id}` === p.to && x.id === p.icon)!.name).toContain(p.name.replace(" agent", ""));
    }
    expect(top).toContain(`each of the ${PLATFORMS.length} channels`);
  });
  it("knows which addresses aren't a website of your own, like the app", () => {
    expect(JSON.parse(landing.match(/const notSites = (\{.*?\});/)![1])).toEqual(NOT_SITES);
  });
  it("leaves the plans to the Pricing page, and links to it", () => {
    expect(landing).not.toMatch(/id="(?:pricing|plan-)|\.plans/);
    expect(landing.match(/href="\/pricing"/g)!.length).toBeGreaterThan(2);
  });
  it("shows the same launch post as the demo pictures", async () => {
    // @ts-expect-error A plain script without types.
    const { POST, VERSIONS } = await import("../scripts/demo/launch-post.mjs");
    const plain = (s: string) => s.replace(/&amp;/g, "&").replace(/[’']/g, "'").replace(/[“”"]/g, '"').replace(/https:\/\//g, "").replace(/\s+/g, "");
    const page = plain(text);
    for (const v of [POST.body, ...Object.values(VERSIONS as Record<string, { text: string; parts?: string[] }>).flatMap((x) => x.parts ?? [x.text])]) expect(page).toContain(plain(v));
  });
  it("shows each version in the app's own post box for that network", async () => {
    const { written } = await import("../scripts/demo/composers");
    // Changed a composer, its look or the launch post? Run: npx tsx scripts/demo/composers.ts
    expect(written(landing.replace(/\r\n/g, "\n")) === landing.replace(/\r\n/g, "\n")).toBe(true);
    expect(landing.match(/<figure class="cx/g)).toHaveLength(4);
  });
  it("sends Vercel the bare address only, and counts visits only on public pages", async () => {
    for (const s of ["si", "va"]) expect(landing).toContain(`${s}("beforeSend", (e) => ({ ...e, url: e.url.split(/[?#]/)[0] }));`);
    const { bare, COUNTED, counted } = await import("@/ui/speed"), { EVERY, PAGES } = await import("@/core/site"), at = (p: string) => `https://weposted.app${p}`;
    expect([at("/home?idea=secret#x"), at("/approve/code123"), at("/join/code123?a")].map(bare)).toEqual([at("/home"), at("/approve"), at("/join")]);
    expect(COUNTED).toEqual(expect.arrayContaining(Object.keys(PAGES)));
    expect(counted({ url: at("/terms?x=1") })).toEqual({ url: at("/terms") });
    for (const p of Object.keys(EVERY)) expect(counted({ url: at(p) }), p).toEqual({ url: at(p) });
    for (const p of ["/home", "/approve/code123", "/compose/1", "/agents", "/tools/a/b"]) expect(counted({ url: at(p) })).toBeNull();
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

it("uses one font for text and one for code on the whole website", () => {
  for (const f of [...files("src").filter((x) => x.endsWith(".css")), "public/landing.html"]) expect((read(f).match(/ui-monospace/g) ?? []).length, f).toBeLessThanOrEqual(1);
  const stack = (s: string) => s.match(/--mono:\s*([^;]+)/)![1].replace(/\s/g, "");
  expect(stack(landing)).toBe(stack(read("src/app/globals.css")));
  const sizes = (s: string) => ["small", "body", "lead", "title", "h2", "h1"].map((k) => s.match(new RegExp(`--t-${k}:\\s*(\\d+px)`))![1]);
  expect(sizes(read("src/ui/site.module.css"))).toEqual(sizes(landing));
  // Two weights: 400 and 500. Only the post previews keep the weights of the apps they copy.
  const own = landing.replace(/\/\* composers \*\/[\s\S]*?\/\* \/composers \*\//, "");
  for (const css of [own, ...["site.module.css", "main-menu.css", "mcp.module.css", "tools/tools.module.css", "blog/blog.module.css"].map((f) => read(`src/ui/${f}`))]) expect(css).not.toMatch(/font-weight:\s*[6-9]00|font:\s*[6-9]00|wght@[^"]*600/);
  // Every public page gets its top, footer and sizes from the same place.
  for (const f of ["terms", "privacy", "refunds"]) expect(read(`src/app/${f}/page.tsx`)).toContain("<Legal ");
  expect(read("src/ui/legal.tsx")).toContain("<Frame ");
  for (const f of ["src/app/signin/page.tsx", "src/app/not-found.tsx"]) expect(read(f)).toMatch(/className="door[^"]* out"/);
});

describe("the dark theme", () => {
  const PALETTE = {
    dark: { "bg-base": "060605", "bg-surface": "0F0F0E", "bg-card": "191817", "bg-sidebar": "0A0A09", "nav-active": "24221F", border: "2B2927", "text-primary": "E9E6DF", "text-secondary": "A5A199", accent: "E9E6DF", "accent-hover": "CDC9C0", "on-accent": "060605", success: "6BBF8E", warning: "E3B95B", danger: "EE8A80" },
  };
  const css = read("src/app/globals.css"), style = landing.slice(landing.indexOf("<style>"), landing.indexOf("</style>"));
  const light = (hex: string) => {
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => { const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };

  it("is the only one, the same in the app and on the landing page, and all text can be read", () => {
    const p = PALETTE.dark;
    for (const sheet of [css, style]) {
      const block = sheet.match(/:root\s*\{([^}]*)\}/)![1];
      expect(block).toMatch(/color-scheme:\s*dark/); expect(sheet).not.toMatch(/data-theme|prefers-color-scheme/);
      for (const [name, hex] of Object.entries(p)) expect(block.match(new RegExp(`--${name}:\\s*#(\\w{6})`))?.[1], name).toBe(hex);
    }
    for (const text of ["text-primary", "text-secondary", "success", "warning", "danger"] as const) for (const under of ["bg-base", "bg-surface", "bg-card", "bg-sidebar", "nav-active"] as const) if (text !== "text-secondary" || under !== "nav-active") expect(contrast(p[text], p[under]), `${text} on ${under}`).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p["on-accent"], p.accent)).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps placeholders, notices and field edges easy to see", () => {
    const of = (name: string): string => { const v = css.match(new RegExp(`--${name}: (?:#(\\w{6})|var\\(--([a-z-]+)\\))`))!; return v[1] ?? of(v[2]); };
    const under = ["bg-sunken", "bg-base", "bg-sidebar", "bg-surface", "bg-hover", "bg-card"];
    for (const text of ["text-tertiary", "info", "state-draft", "state-review", "state-scheduled", "state-live", "state-failed", "agent-seo", "agent-orange", "agent-geo", "agent-writer", "agent-code"]) for (const b of under) expect(contrast(of(text), of(b)), `${text} on ${b}`).toBeGreaterThanOrEqual(4.5);
    for (const line of ["border-control", "chart-1", "chart-2", "chart-3", "chart-4", "chart-5", "chart-6"]) for (const b of ["bg-base", "bg-surface"]) expect(contrast(of(line), of(b)), `${line} on ${b}`).toBeGreaterThanOrEqual(3);
    // The landing page has its own copy, so every name it shares with the app has the same colour.
    for (const [, name, hex] of style.match(/:root\s*\{([^}]*)\}/)![1].matchAll(/--([a-z0-9-]+):#(\w{6})\b/g)) expect(of(name), name).toBe(hex);
  });

  it("keeps grey text off the selected colour, where it would be a hair too faint", () => {
    for (const sheet of [css, style]) for (const [rule] of sheet.matchAll(/\{[^{}]*background: ?var\(--nav-active\)[^{}]*\}/g)) expect(rule).not.toMatch(/[{; ]color: ?var\(--text-secondary\)/);
  });

  it("sets no colour outside the palette", () => {
    const rules = css.slice(css.indexOf("* { box-sizing"));
    expect(rules.match(/#[0-9a-f]{3,8}\b|rgba?\(/gi)).toBeNull();
    for (const f of files("src").filter((f) => f.endsWith(".tsx") && !f.endsWith("layout.tsx"))) expect(read(f), f).not.toMatch(/["'`:\s]#[0-9a-f]{6}\b|rgba?\(/i);
  });

  it("only uses names that exist", () => {
    const looks = read("src/ui/editor/looks.ts"); // the composers get each network's colours from here
    for (const sheet of [css, style]) for (const [, name] of sheet.matchAll(/var\(--([a-z0-9-]+)\)/g)) if (name.startsWith("c-")) expect(looks, name).toContain(`"--${name}":`); else if (!["font-inter", "i", "share"].includes(name)) // set where they are used
      expect(sheet, name).toContain(`--${name}:`);
    for (const f of files("src").filter((f) => f.endsWith(".tsx"))) for (const [, name] of read(f).matchAll(/var\(--([a-z0-9-]+)\)/g)) expect(css, `${name} in ${f}`).toContain(`--${name}:`);
  });

  it("lifts every nearly black icon tile on a dark page", () => {
    const black = readdirSync("public/platforms").filter((f) => { const hex = read(`public/platforms/${f}`).match(/rx="5\.5" fill="#(\w+)"/)?.[1]; return hex && light(hex.length === 3 ? hex.replace(/./g, "$&$&") : hex) < 0.02; }).map((f) => `[src$="/${f}"]`).sort();
    for (const sheet of [css, style]) expect(sheet.match(/\[src\$="\/\w+\.svg"\]/g)!.sort()).toEqual(black);
  });
});

describe("without a mouse or a screen", () => {
  const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const at = path.join(dir, f); return statSync(at).isDirectory() ? files(at) : /\.tsx$/.test(f) ? [at] : []; });
  const pages = files("src").map((file) => ({ file, text: read(file) }));

  it("lets people jump over the menu, in the app, on the public pages and on the front page", () => {
    for (const file of ["src/app/(app)/layout.tsx", "src/ui/site.tsx", "public/landing.html"]) {
      const text = read(file);
      expect(text.indexOf('href="#page-content"'), file).toBeGreaterThan(0);
      expect(text.indexOf('href="#page-content"'), file).toBeLessThan(text.search(/<main [^>]*id="page-content"/));
    }
    // A field with the same name would send people, and its label, to the wrong place.
    expect(pages.filter((p) => (p.text.match(/id="page-content"/g) ?? []).length && !/layout\.tsx$|site\.tsx$/.test(p.file)).map((p) => p.file)).toEqual([]);
  });
  it("moves between tabs with the arrow keys", () => {
    for (const { file, text } of pages) for (const [tag] of text.matchAll(/<[^<>]*role="tablist"[^\n]*?>/g)) expect(tag, file).toContain("onKeyDown={arrows}");
  });
  it("shows messages inside an open pop-up, where they can be read and heard", () => {
    const text = read("src/ui/feedback.tsx");
    expect(text).toMatch(/<Toasts \/>\s*<\/dialog>/);
    expect(text).toContain("<Toasts quiet={popups > 0} />");
  });
  it("describes every picture", () => {
    for (const { file, text } of pages) for (const [tag] of text.matchAll(/<img\b[\s\S]*?\/>/g)) expect(tag, file).toMatch(/\balt=/);
  });
});

/** The app's spacing, corners and weights. The rules are in CONTRIBUTING.md. */
describe("a calm app", () => {
  it("gives the plan list a class of its own, not the score bar's, which is 12 pixels high", () => {
    const css = read("src/app/globals.css"), name = read("src/ui/plan.tsx").match(/<ul className="([^"]+)">\{includes/)![1];
    expect(css.match(new RegExp(`\\n\\.${name} \\{[^}]*`, "g"))).toHaveLength(1);
    expect(css).not.toMatch(new RegExp(`\\.${name} \\{[^}]*height`));
  });
  // Post previews copy each network's own look, so they keep their own numbers.
  const rules = [...read("src/app/globals.css").replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]*)\{([^{}]*)\}/g)].map(([, on, body]) => ({ on: on.trim(), body })).filter(({ on }) => !/\.(cx|pv)\b/.test(on));
  const sizes = (body: string, name: RegExp) => [...body.matchAll(/(?<![\w-])([a-z-]+):\s*([^;]+)/g)].filter(([, k]) => name.test(k)).flatMap(([, , v]) => [...v.matchAll(/(?<![\w.])(\d+)px/g)].map((m) => +m[1]));

  it("uses eight gaps", () => {
    // Up to 3 px lines things up by eye. The others are the inside of a button (14), a menu (6) and a chip with a small button in it (10).
    const odd = rules.flatMap(({ on, body }) => sizes(body, /^((row|column)-)?gap$|^(padding|margin)/).filter((n) => n > 3 && ![4, 8, 12, 16, 24, 32, 48, 64].includes(n)).map((n) => `${on}: ${n}`));
    expect(odd.filter((x) => !/^\.btn: 14$|^\.pop.*: (6|10)$|^\.skip: 10$/.test(x))).toEqual([]);
  });
  it("uses the same corner for the same kind of thing", () => {
    // 8 and 13 are a 10 and a 14 with the padding or the border around them taken off.
    const odd = rules.flatMap(({ on, body }) => sizes(body, /radius/).filter((n) => ![6, 8, 10, 13, 14, 999].includes(n)).map((n) => `${on}: ${n}`));
    expect(odd).toEqual([]);
  });
  it("uses two weights", () => {
    expect(rules.filter(({ body }) => /font-weight:\s*[6-9]00|font:\s*[6-9]00/.test(body)).map((r) => r.on)).toEqual([]);
    for (const file of files("src/ui").filter((f) => /\.tsx$/.test(f) && !/preview\.tsx$|composer\.tsx$/.test(f))) expect(read(file), file).not.toMatch(/fontWeight:\s*[6-9]00/);
  });
  it("keeps one bright button on Home, for the next thing to approve", () => {
    expect(read("src/ui/feed.tsx")).toContain('x === next ? "btn small primary" : "btn small"');
    expect(read("src/ui/nav.tsx")).not.toMatch(/btn primary/);
  });
});
