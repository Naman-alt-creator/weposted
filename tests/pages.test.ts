import { existsSync, readFileSync, statSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import Compare from "@/app/compare/page";
import { Comparison } from "@/app/compare/[tool]/page";
import Features from "@/app/features/page";
import Mcp from "@/app/mcp/page";
import { AgentPage } from "@/app/mcp/[agent]/page";
import { OurAgentPage } from "@/app/agent/[agent]/page";
import { OUR_AGENTS, ourPath } from "@/core/our-agents";
import FreeTools from "@/app/tools/page";
import { ToolPage } from "@/app/tools/[tool]/page";
import { toolPath, TOOLS } from "@/core/tools";
import OpenSource from "@/app/open-source/page";
import Platforms from "@/app/platforms/page";
import Pricing from "@/app/pricing/page";
import { GET as huntBadge } from "@/app/product-hunt/route";
import { agentPath, AGENTS } from "@/core/ai-agents";
import { PLANS } from "@/core/plans";
import { OURS, pathOf, RIVALS } from "@/core/rivals";
import { EVERY, REPO } from "@/core/site";
import { ADAPTERS, PLATFORMS } from "@/platforms";
import { namesIn } from "@/ui/named";
import { withMenu } from "../scripts/demo/menu";

const landing = readFileSync("public/landing.html", "utf8");
const plain = (html: string) => html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
const HTML: Record<string, string> = Object.fromEntries(([["/features", Features], ["/platforms", Platforms], ["/pricing", Pricing], ["/open-source", OpenSource], ["/compare", Compare], ["/mcp", Mcp], ["/tools", FreeTools]] as const).map(([p, Page]) => [p, renderToStaticMarkup(createElement(Page))]));
for (const a of AGENTS) HTML[agentPath(a)] = renderToStaticMarkup(createElement(AgentPage, { a }));
for (const a of OUR_AGENTS) HTML[ourPath(a)] = renderToStaticMarkup(createElement(OurAgentPage, { a }));
for (const t of TOOLS) HTML[toolPath(t)] = renderToStaticMarkup(createElement(ToolPage, { t }));
for (const r of RIVALS) HTML[pathOf(r)] = renderToStaticMarkup(createElement(Comparison, { r }));
const pages = Object.entries(HTML);
const menuOf = (html: string) => html.match(/<nav aria-label="Main" class="mm">[\s\S]*?<\/nav>/)![0];
const same = (menu: string) => menu.replace(/ (aria-current="page"|data-here="true")/g, "");

it("has the same menu on every page, the front page included", () => {
  for (const [path, html] of pages) expect(same(menuOf(html)), path).toBe(same(menuOf(landing)));
  // When this fails: npx tsx scripts/demo/menu.ts
  expect(withMenu(landing.replace(/\r/g, ""))).toBe(landing.replace(/\r/g, ""));
});

it("leads from the menu to every AI agent, and every button opens a part that is there", () => {
  const menu = menuOf(landing);
  for (const a of AGENTS) expect(menu).toContain(`href="${agentPath(a)}"`);
  for (const [, id] of menu.matchAll(/aria-controls="([^"]+)"/g)) expect(menu).toContain(`id="${id}"`);
  expect(new Set([...menu.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])).size).toBe([...menu.matchAll(/ id="/g)].length);
});

describe.each(pages)("%s", (path, html) => {
  it("has one main heading and marks itself in the menu", () => {
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(menuOf(html).match(/data-here="true"|href="\/pricing" aria-current="page"/g), path).toHaveLength(1);
  });
  it("only links to places and pictures that exist", () => {
    for (const [, to, id] of html.matchAll(/href="(\/[a-z0-9/-]*)(?:#([^"]+))?"/g)) {
      if (to === "/signin") continue;
      if (to !== "/" && !to.startsWith("/api") && !to.startsWith("/settings")) expect(Object.keys(EVERY), to).toContain(to);
      if (id) expect(to === "/" ? landing : HTML[to], `${to}#${id}`).toContain(`id="${id}"`);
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

it("puts an app's icon in front of its name, the right one, and never inside code", () => {
  for (const html of [landing, ...Object.values(HTML)]) {
    const named = [...html.matchAll(/<span class="appname"><img src="\/platforms\/(\w+)\.svg"[^>]*alt=""[^>]*>([^<]+)<\/span>/g)];
    expect(named.length).toBe([...html.matchAll(/class="appname"/g)].length);
    for (const [, id, name] of named) expect(ADAPTERS.find((p) => p.id === id)!.name.toLowerCase(), name).toContain(name.toLowerCase());
    for (const [code] of html.matchAll(/<pre[\s\S]*?<\/pre>/g)) expect(code).not.toContain("appname");
  }
  // The same sentence names it again without a second icon, and "Threads" inside another word is left alone.
  expect(namesIn("The X agent knows X. An X-ray.")).toEqual(["The ", { id: "x", name: "X" }, " agent knows ", "X", ". An X-ray."]);
});

it("adds up the cost table, starts at our real price, and tells search engines the same answers", () => {
  const costs = landing.match(/<section class="plain" id="costs">[\s\S]*?<\/section>/)![0], body = costs.match(/<tbody>[\s\S]*?<\/tbody>/)![0];
  const parts = [...body.matchAll(/\$([\d,]+) to \$([\d,]+)/g)].map((m) => [m[1], m[2]].map((n) => Number(n.replace(",", ""))));
  // The middle half of US pay for the job, for so many hours.
  const pay = (low: number, high: number, hours: number) => [low, high].map((x) => Math.round(x * hours / 5) * 5);
  expect(parts).toEqual([pay(27.05, 48.25, 20), pay(28, 49.01, 20), [4 * 1000 * 0.25, 4 * 1000 * 0.4], pay(27.05, 48.25, 5), [103, 139], [5 * 5, 5 * 10]]);
  const total = [0, 1].map((i) => "$" + (Math.round(parts.reduce((n, x) => n + x[i], 0) / 10) * 10).toLocaleString("en-US")).join(" to ");
  expect(costs).toContain(`${total}<`);
  expect(costs).toContain(`${PLANS.map((p) => `$${p.price / 100}`).join(" or ")}<`);
  expect(costs).toContain(`From $${Math.min(...PLANS.map((p) => p.price)) / 100}<`);
  expect(costs).toContain(`${PLANS.map((p) => p.extras.article).join(" or ")} a month, by plan`);
  expect(costs).toContain(`${PLANS.map((p) => p.extras.reply).join(" or ")} drafts a month, by plan`);
  const text = plain(landing.match(/<section class="plain" id="questions">[\s\S]*?<\/section>/)![0]);
  const faq = [...landing.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].flatMap((m) => JSON.parse(m[1])["@graph"] ?? []).find((x) => x["@type"] === "FAQPage").mainEntity as { name: string; acceptedAnswer: { text: string } }[];
  expect(faq).toHaveLength(8);
  for (const q of faq) expect(text).toContain(q.name + q.acceptedAnswer.text);
  expect(text).toContain(`works with ${PLATFORMS.length}`);
  expect(landing.indexOf('id="costs"')).toBeLessThan(landing.indexOf('id="questions"'));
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
  expect(ADAPTERS.filter((p) => p.measure("é") === 2).map((p) => p.id)).toEqual(["farcaster"]);
});

it("has the real prices and limits, and tells search engines the same questions and answers", () => {
  const html = HTML["/pricing"].replace(/<span class="appname"><img[^>]*>([^<]*)<\/span>/g, "$1"), text = plain(html);
  const cards = html.slice(html.indexOf(">Starter<")).split(/<\/ul><\/li>/).map(plain);
  PLANS.forEach((p, i) => {
    expect(cards[i]).toContain(p.name);
    for (const said of [`$${p.price / 100}a month`, `1 brand`, `One account on each of ${PLATFORMS.length} channels`, `${p.drafts} AI drafts a month`, `${p.paidPosts} X posts a month, without links`]) expect(cards[i], p.name).toContain(said);
    for (const [has, said] of [[true, `up to ${p.pages} pages`], [true, `${p.rivals} competitors’ sites watched`], [p.releases, "Posts from your GitHub releases"], [p.refresh, "pages that lose clicks"], [p.ownKey, "your own OpenAI key"], [p.learning, "Learns from your edits"], [false, "Approval links"], [false, "Instagram"]] as const) expect(cards[i].includes(said), `${p.name}: ${said}`).toBe(has);
  });
  const graph = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].flatMap((m) => JSON.parse(m[1])["@graph"] ?? []);
  const faq = graph.find((x) => x["@type"] === "FAQPage").mainEntity as { name: string; acceptedAnswer: { text: string } }[];
  expect(faq.length).toBeGreaterThan(4);
  for (const q of faq) expect(text).toContain(q.name + q.acceptedAnswer.text);
  expect(graph.find((x) => x["@type"] === "Service").offers.map((o: { price: string }) => o.price)).toEqual(["0", ...PLANS.map((p) => String(p.price / 100))]);
});

describe("the comparisons", () => {
  it("cover 30 choices, each once, in their own words", () => {
    expect(RIVALS).toHaveLength(30);
    for (const key of ["id", "name", "intro", "pickUs", "pickThem", "what"] as const) expect(new Set(RIVALS.map((r) => r[key])).size, key).toBe(30);
    for (const r of RIVALS) expect(HTML["/compare"]).toContain(`href="${pathOf(r)}"`);
  });
  it.each(RIVALS.map((r) => [r.id, r] as const))("%s: as many points for them as for us, a price, a logo and a source", (_, r) => {
    expect([r.us.length, r.them.length]).toEqual([3, 3]);
    expect(r.rows.Price).toBeTruthy();
    expect(r.from.length > 0 || !!r.note || r.id === "not-posting").toBe(true);
    for (const [, href] of r.from) expect(href).toMatch(/^https:/);
    if (r.group !== "people") expect(statSync(`public/compare/${r.id}.webp`).size).toBeGreaterThan(200);
  });
  it("say about us what the code says", () => {
    expect(OURS.Price).toBe(`From $${PLANS[0].price / 100} a month, with one account on each of ${PLATFORMS.length} channels`);
    const text = JSON.stringify(RIVALS), [starter, pro] = PLANS;
    expect(text).toContain(`${starter.drafts} a month on Starter`);
    expect(text).toContain(`${starter.drafts} or ${pro.drafts} drafts a month`);
    expect(OURS["Pictures and video"]).toContain(`${starter.extras.picture} a month on Starter`);
    for (const line of ["Our Starter is $109", "Ours start at $109"]) expect(text).toContain(line);
    expect([starter.price, pro.price]).toEqual([10900, 19900]);
  });
});

it("greets people who are signed in with their way back, on every public page", () => {
  for (const html of [landing, HTML["/pricing"]]) {
    expect(html).toMatch(/data-when="in" href="\/signin">Open WePosted</);
    expect([...html.matchAll(/data-when="out"/g)]).toHaveLength(2);
  }
  expect(readFileSync("public/menu.js", "utf8")).toContain('localStorage.getItem("weposted_in")');
  expect(landing).toContain("html[data-in] [data-when=out]");
});

it("keeps the Product Hunt badge away until the launch, and never shows a broken one", async () => {
  expect(landing).toMatch(/<a class="hunt" id="hunt" href="https:\/\/www\.producthunt\.com\/products\/weposted[^"]*" hidden><\/a>/);
  const code = landing.match(/<script>\s*(\/\/ Product Hunt's badge[\s\S]*?)<\/script>/)![1];
  const at = (when: string) => {
    const hunt = { hidden: true, append: vi.fn() }, badge = {} as { src?: string; onerror?: () => void };
    new Function("Date", "document", "Image", code)({ now: () => Date.parse(when), parse: Date.parse }, { getElementById: () => hunt }, function () { return badge; });
    return { hunt, badge };
  };
  expect(at("2027-01-27T08:00:59Z").hunt.hidden).toBe(true);
  const { hunt, badge } = at("2027-01-27T08:01:00Z");
  expect([hunt.hidden, badge.src]).toEqual([false, "/product-hunt"]);
  badge.onerror!();
  expect(hunt.hidden).toBe(true);

  const answer = vi.fn<typeof fetch>(async () => new Response("<svg></svg>"));
  vi.stubGlobal("fetch", answer);
  try {
    const good = await huntBadge();
    expect([good.status, good.headers.get("content-type"), good.headers.get("content-security-policy")]).toEqual([200, "image/svg+xml", expect.stringContaining("sandbox")]);
    for (const bad of [async () => new Response("<html>Just a moment</html>"), async () => new Response("<svg>", { status: 403 }), async () => { throw new Error("offline"); }]) {
      answer.mockImplementation(bad);
      expect((await huntBadge()).status).toBe(404);
    }
  } finally { vi.unstubAllGlobals(); }
});
