// The free tools on /tools: what they work out, and the one address that opens pages for them.
import { beforeEach, describe, expect, it, vi } from "vitest";

const { safeFetch } = vi.hoisted(() => ({ safeFetch: vi.fn() }));
vi.mock("@/core/safe-fetch", async (original) => ({ ...(await original<object>()), safeFetch }));

const { askRobots, channelGroup, checkLlms, engagement, judgeTags, listed, llmsText, percent, plain, ROBOTS, robotsProblems, SCHEMAS, schemaCode, shareTags, splitThread, styled, utmLink } = await import("@/core/tool-work");
const { TOOLS } = await import("@/core/tools");
const { PageError } = await import("@/core/safe-fetch");
const { getDb, schema } = await import("@/db");
const { POST } = await import("@/app/api/tools/route");
const { countX } = await import("@/platforms/text");
const { WORKS } = await import("@/ui/tools");

it("has a working tool behind every page", () => expect(Object.keys(WORKS).sort()).toEqual(TOOLS.map((t) => t.id).sort()));

describe("UTM builder", () => {
  it("adds the tags, and keeps what the address already had", () => {
    expect(utmLink("example.com/a?b=1#c", { source: "LinkedIn", medium: "social", campaign: " Spring Launch " })).toBe("https://example.com/a?b=1&utm_source=linkedin&utm_medium=social&utm_campaign=spring_launch#c");
    expect(utmLink("https://example.com/?utm_source=old", { source: "x" })).toBe("https://example.com/?utm_source=x");
    expect(utmLink("example.com", { source: "LinkedIn" }, false)).toContain("utm_source=LinkedIn");
    for (const bad of ["", "hello", "javascript:alert(1)"]) expect(utmLink(bad, { source: "x" })).toBeNull();
  });
  it("says where Analytics puts the visits", () => {
    expect(channelGroup({ source: "linkedin", medium: "social" })).toBe("Organic Social");
    expect(channelGroup({ source: "newsletter", medium: "email" })).toBe("Email");
  });
});

it("formats letters, leaves links alone and gives the plain text back", () => {
  const text = "Hello 2 https://example.com/A @sam #Tag é";
  for (const style of ["bold", "italic", "boldItalic", "serif", "mono", "strike", "underline"] as const) {
    const made = styled(text, style);
    expect(made, style).not.toBe(text);
    expect(made, style).toContain("https://example.com/A @sam #Tag");
    expect(plain(made).normalize("NFC"), style).toBe(text);
  }
  expect(listed("one\n\ntwo", "numbers")).toBe("1. one\n\n2. two");
});

it("splits a thread into posts that fit, without cutting a link or losing a word", () => {
  const link = `https://example.com/${"a".repeat(400)}`, text = `${"One short sentence here. ".repeat(40)}${link} ${"word ".repeat(100)}`.trim();
  const posts = splitThread(text, countX, 280, true);
  expect(posts.every((p) => countX(p) <= 280)).toBe(true);
  expect(posts.some((p) => p.includes(link))).toBe(true);
  expect(posts.map((p) => p.replace(/\s*\d+\/\d+$/, "")).join(" ").split(/\s+/)).toEqual(text.split(/\s+/));
});

it("works out the engagement rate both ways, and neither without its number", () => {
  const c = { reactions: 48, comments: 12, shares: 6, saves: 0, followers: 1200, views: 2400, posts: 1 }, r = engagement(c);
  expect([r.all, percent(r.byFollowers!), percent(r.byViews!)]).toEqual([66, "5.5%", "2.75%"]);
  expect(engagement({ ...c, posts: 2 }).byFollowers).toBeCloseTo(2.75);
  expect(engagement({ ...c, followers: 0, views: 0 })).toMatchObject({ byFollowers: null, byViews: null });
});

it("writes share tags that can't break out of the page, and finds what is missing", () => {
  const tags = shareTags({ title: `A "b" <c> & d`, description: "", url: "https://example.com/", image: "https://example.com/i.png" });
  expect(tags).toContain("&quot;b&quot;"); expect(tags).not.toContain("<c>"); expect(tags).not.toContain("og:description");
  const page = { url: "https://example.com/", title: "T", description: "", og: { title: "", description: "", image: "", url: "", site_name: "" }, card: "", rawImage: "" };
  expect(judgeTags(page, null).some((f) => f.level === "fix" && f.text.includes("og:image"))).toBe(true);
});

it("reads robots.txt the way the crawlers say they do", () => {
  const may = (txt: string, path: string) => Object.fromEntries(askRobots(txt, path).map((c) => [c.id, c.allowed]));
  expect(may("", "/a")).toMatchObject({ Googlebot: true, GPTBot: true });
  expect(may("User-agent: *\nDisallow: /a\nAllow: /a/b", "https://example.com/a/b").Googlebot).toBe(true);
  expect(may("User-agent: *\nDisallow: /\n\nUser-agent: Googlebot\nAllow: /", "/x")).toMatchObject({ Googlebot: true, Bingbot: false });
  const training = may(ROBOTS.noTraining.text, "/");
  expect(Object.keys(training).filter((id) => !training[id]).sort()).toEqual(["CCBot", "ClaudeBot", "GPTBot", "Google-Extended"]);
  expect(robotsProblems("Disallow: /a\nDissalow: /b").length).toBeGreaterThan(0);
  for (const r of Object.values(ROBOTS)) expect(robotsProblems(r.text), r.name).toEqual([]);
});

it("writes structured data that is valid JSON, leaves out what is empty and can't close its own tag", () => {
  for (const kind of SCHEMAS) {
    const code = schemaCode(kind, Object.fromEntries(kind.fields.map((f) => [f.id, f.many ? "A </script> | b" : ""])));
    expect(code.match(/<\/script>/g), kind.id).toHaveLength(1);
    const data = JSON.parse(code.replace(/^<script[^>]*>|<\/script>$/g, ""));
    expect(data["@context"]).toBe("https://schema.org"); expect(JSON.stringify(data)).not.toMatch(/:""|null|undefined/);
  }
});

it("writes an llms.txt its own check accepts", () => {
  const txt = llmsText({ name: "Example", summary: "A planner.", details: "", links: [{ name: "Pricing", url: "https://example.com/pricing", note: "What it costs" }, { name: "", url: "", note: "" }] });
  expect(txt).toBe("# Example\n\n> A planner.\n\n## Pages\n\n- [Pricing](https://example.com/pricing): What it costs\n");
  expect(checkLlms(txt).filter((f) => f.level === "fix")).toEqual([]);
  expect(checkLlms("No heading").some((f) => f.level === "fix")).toBe(true);
});

describe("opening a page for a tool", () => {
  const ask = (body: unknown, headers: Record<string, string> = { "sec-fetch-site": "same-origin" }) => POST(new Request("https://weposted.test/api/tools", { method: "POST", headers: { host: "weposted.test", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) }));
  const page = (html: string, type = "text/html") => safeFetch.mockResolvedValue({ url: "https://example.com/", type, headers: {}, body: Buffer.from(html) });
  beforeEach(async () => { safeFetch.mockReset(); await (await getDb()).delete(schema.rateLimits); });

  it("gives a page's own tags, with the picture's address in full", async () => {
    page(`<title>T</title><meta property="og:title" content="O"><meta property="og:image" content="/i.png">`);
    expect(await (await ask({ do: "tags", url: "example.com" })).json()).toMatchObject({ title: "T", og: { title: "O", image: "https://example.com/i.png" }, rawImage: "/i.png" });
  });
  it("starts an llms.txt with the main pages, not the deepest or other sites", async () => {
    page(`<title>Example | Plans for teams</title><a href="/a/b/c">Deep</a><a href="/pricing"><img><b>Pricing</b><small>What it costs</small></a><a href="/login">Log in</a><a href="https://other.com/">Other</a><a href="/about#team">About <b>us</b></a>`);
    expect(await (await ask({ do: "site", url: "example.com" })).json()).toMatchObject({ name: "Example", links: [{ name: "Pricing", url: "https://example.com/pricing", note: "What it costs" }, { name: "About us", url: "https://example.com/about", note: "" }, { name: "Deep" }] });
  });
  it("tells a missing file from a site that failed", async () => {
    safeFetch.mockRejectedValue(new PageError(404, "example.com"));
    expect(await (await ask({ do: "robots", url: "example.com/a" })).json()).toEqual({ url: "https://example.com/robots.txt", text: null });
    safeFetch.mockRejectedValue(new PageError(500, "example.com"));
    expect((await ask({ do: "robots", url: "example.com" })).status).toBeGreaterThanOrEqual(400);
  });
  it("answers only our own pages, and only what it was made for", async () => {
    page("x");
    expect((await ask({ do: "tags", url: "example.com" }, { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await ask({ do: "tags", url: "example.com" }, { origin: "https://evil.test" })).status).toBe(403);
    expect((await ask({ do: "tags", url: "example.com" }, {})).status).toBe(403);
    for (const bad of ["{", "x".repeat(5000), { do: "tags" }, { do: "other", url: "example.com" }, { do: "tags", url: "https://me:secret@example.com" }, { do: "tags", url: "https://example.com:8080" }]) expect((await ask(bad)).status).toBe(400);
    expect(safeFetch).not.toHaveBeenCalled();
  });
  it("stops after ten in a minute from one address, and keeps no address", async () => {
    page("<title>T</title>");
    const from = { "sec-fetch-site": "same-origin", "x-forwarded-for": "203.0.113.7" };
    for (let i = 0; i < 10; i++) expect((await ask({ do: "tags", url: "example.com" }, from)).status).toBe(200);
    expect((await ask({ do: "tags", url: "example.com" }, from)).status).toBe(429);
    expect((await ask({ do: "tags", url: "example.com" }, { ...from, "x-forwarded-for": "203.0.113.8" })).status).toBe(200);
    expect(JSON.stringify(await (await getDb()).select().from(schema.rateLimits))).not.toContain("203.0.113");
  });
});
