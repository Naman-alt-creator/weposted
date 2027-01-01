// What Pro adds: posts from releases, new versions of pages that lose clicks, someone's own OpenAI key and larger checks. And the wider first research.
import http from "node:http";
import type { AddressInfo } from "node:net";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const calls: { key: string; body: any }[] = [];
let spoken = "ok", say: (body: any) => object = () => ({}), refuse: (key: string) => Error | null = () => null;
/** The smallest answer a schema allows, with what the test wants to say filled in. */
const fill = (s: any, said: any): any => s.anyOf ? fill(s.anyOf[0], said) : s.type === "object" ? Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, said?.[k] ?? fill(v, undefined)])) : s.type === "array" ? [] : s.enum ? s.enum[0] : s.type === "integer" || s.type === "number" ? s.minimum ?? 0 : s.type === "boolean" ? false : "";
vi.mock("openai", () => {
  class APIError extends Error { status?: number; constructor(m: string, public code?: string, status?: number) { super(m); this.status = status; } }
  class OpenAI {
    static APIError = APIError; static AuthenticationError = class extends APIError {}; static RateLimitError = class extends APIError {};
    key: string;
    constructor(o: { apiKey?: string; organization?: null } = {}) { this.key = o.apiKey ?? "server"; }
    responses = { create: async (body: any) => {
      calls.push({ key: this.key, body });
      const no = refuse(this.key); if (no) throw no;
      const schema = body.text?.format?.schema, text = schema ? JSON.stringify(fill(schema, say(body))) : spoken;
      return { model: body.model, status: "completed", usage: { input_tokens: 1000, output_tokens: 1000 }, output: [{ type: "message", content: [{ type: "output_text", text }] }] };
    } };
  }
  return { default: OpenAI };
});
const { default: OpenAI } = await import("openai") as any;
const { ask } = await import("@/ai/ask");
const { z } = await import("zod");
const { accessOf, aiSpent, mayResearch, PLANS } = await import("@/core/plans");
const { newsIn, runReleases, sweepReleases } = await import("@/core/releases");
const { encrypt } = await import("@/core/crypto");
const { readSite } = await import("@/core/source");
const { makeStrategy } = await import("@/core/strategy");
const { findCompetitors, lookAround } = await import("@/ai/strategy");
const { getBrand } = await import("@/core/versions");
const { sweepAgents } = await import("@/core/auto");
const { turn } = await import("@/core/search");
const { addRelease } = await import("@/core/week");
const { getDb, schema } = await import("@/db");
const { ok, person, mockNetwork, work } = await import("./helpers");

const before = { ...process.env }, KEY = "sk-made-up-for-this-test-0000wxyz", DAY = 86400_000;
const LONG = "We run payroll for bakeries with fewer than ten people, because most payroll tools assume an office. ".repeat(6);
let web: http.Server, site = "", releases: object[] = [], tavily: (path: string, body: any) => object | null = () => null, falling: { url: string; now: number; before: number }[] = [];
let net: ReturnType<typeof mockNetwork>;
beforeAll(async () => {
  process.env.WEPOSTED_ALLOW_PRIVATE_HOSTS = "true";
  web = http.createServer((req, res) => {
    res.setHeader("content-type", "text/html");
    if (/^\/(gone|closed)/.test(req.url!)) { res.statusCode = 403; res.end("no"); return; }
    res.end(`<html><head><title>Acme ${req.url}</title><meta name="description" content="Payroll for small bakeries"></head><body><h1>Acme</h1><p>${LONG.repeat(3)}</p>${Array.from({ length: 70 }, (_, i) => `<a href="/p${i}">p${i}</a>`).join("")}</body></html>`);
  }).listen(0, "127.0.0.1");
  await new Promise((r) => web.once("listening", r));
  site = `http://127.0.0.1:${(web.address() as AddressInfo).port}`;
  net = mockNetwork((r) => {
    const u = new URL(r.url);
    if (u.pathname.endsWith("/releases")) return { json: releases };
    if (u.hostname === "api.tavily.com") { const a = tavily(u.pathname, JSON.parse(r.body)); return a ? { json: a } : { status: 500, json: { detail: { error: "down" } } }; }
    if (u.pathname.includes("/searchAnalytics/query")) {
      const b = JSON.parse(r.body), old = b.startDate < new Date(Date.now() - 40 * DAY).toISOString().slice(0, 10);
      return { json: { rows: b.dimensions.join() === "page" ? falling.map((f) => ({ keys: [f.url], clicks: old ? f.before : f.now, impressions: 500, ctr: 0.1, position: 6 })) : [] } };
    }
    return undefined;
  });
});
afterAll(() => { net.restore(); web.close(); process.env = before; });
beforeEach(() => { calls.length = 0; net.sent.length = 0; say = () => ({}); refuse = () => null; releases = []; falling = []; tavily = () => null; Object.assign(process.env, { WEPOSTED_AI: "openai", OPENAI_API_KEY: "server", DODO_PAYMENTS_API_KEY: "pretend" }); delete process.env.TAVILY_API_KEY; });

async function on(name: string, plan: string | null) {
  const me = await person(name), db = await getDb();
  if (plan) await db.insert(schema.subscriptions).values({ userId: me.userId, providerId: `sub_${name}`, customerId: `cus_${name}`, plan, status: "active", startsAt: new Date(Date.now() - DAY), endsAt: new Date(Date.now() + 29 * DAY) });
  return { ...me, move: (to: string) => db.update(schema.subscriptions).set({ plan: to }).where(eq(schema.subscriptions.userId, me.userId)) };
}
const question = (workspaceId: string) => ask({ workspaceId, task: "chat", system: "s", prompt: "p", shape: z.object({ a: z.string() }), role: "writer" });
const told = async (workspaceId: string, type: string) => (await (await getDb()).select().from(schema.notifications).where(eq(schema.notifications.workspaceId, workspaceId))).filter((x) => x.type === type);

describe("their own OpenAI key", () => {
  it("is tried first, kept encrypted, and never shown", async () => {
    const me = await on("own-save", "pro");
    refuse = () => new OpenAI.AuthenticationError("bad key");
    expect(await me.web("PUT", "/billing/key", { key: KEY })).toMatchObject({ status: 400, data: { error: { message: "OpenAI didn't accept your key." } } });
    expect(await (await getDb()).select().from(schema.aiKeys).where(eq(schema.aiKeys.userId, me.userId))).toEqual([]);
    refuse = () => null; calls.length = 0;
    const b = ok(await me.web("PUT", "/billing/key", { key: KEY }));
    expect(calls.map((c) => [c.key, c.body.model]).sort()).toEqual([[KEY, "gpt-6-luna"], [KEY, "gpt-6.1-terra"]]);
    expect(b.key).toEqual({ allowed: true, saved: true, hint: "wxyz", problem: "", inUse: true });
    expect(JSON.stringify(b)).not.toContain(KEY);
    const [row] = await (await getDb()).select().from(schema.aiKeys).where(eq(schema.aiKeys.userId, me.userId));
    expect(row.key).not.toContain(KEY.slice(3));
    expect(await me.web("PUT", "/billing/key", { key: "not-a-key-at-all-but-long" })).toMatchObject({ status: 400 });
  });
  it("lifts the limits on AI work, costs this server nothing and leaves X's limit", async () => {
    const me = await on("own-use", "pro");
    ok(await me.web("PUT", "/billing/key", { key: KEY })); calls.length = 0;
    await question(me.workspaceId);
    expect(calls.map((c) => c.key)).toEqual([KEY]);
    expect(await aiSpent(me.userId, new Date(0))).toBe(0);
    const { plan, own } = await accessOf(me.workspaceId);
    expect([own, plan!.drafts, plan!.extras.fix, plan!.paidPosts, plan!.tracked, plan!.pages]).toEqual([true, Infinity, Infinity, 90, 30, 200]);
    // A job this server gives to another service would land on our bill.
    process.env.WEPOSTED_MODEL_CHAT = "claude-opus-5-6"; process.env.ANTHROPIC_API_KEY = "x"; calls.length = 0;
    try { await question(me.workspaceId); } finally { delete process.env.WEPOSTED_MODEL_CHAT; delete process.env.ANTHROPIC_API_KEY; }
    expect(calls).toMatchObject([{ key: KEY, body: { model: "gpt-6.1-terra" } }]);
  });
  it("gives way to the plan when it stops working, says so once, and can be tried again", async () => {
    const me = await on("own-fail", "pro");
    ok(await me.web("PUT", "/billing/key", { key: KEY }));
    refuse = (k) => (k === KEY ? new OpenAI.RateLimitError("no credit", "insufficient_quota") : null);
    await expect(question(me.workspaceId)).rejects.toThrow("Your OpenAI account is out of credit.");
    calls.length = 0;
    await question(me.workspaceId);
    expect(calls.map((c) => c.key)).toEqual(["server"]);
    expect((await accessOf(me.workspaceId)).plan!.drafts).toBe(90);
    expect(await told(me.workspaceId, "ai_key")).toHaveLength(1);
    refuse = () => null;
    expect(ok(await me.web("PUT", "/billing/key", {})).key).toMatchObject({ problem: "", inUse: true });
    // Being limited for a minute isn't a broken key.
    refuse = (k) => (k === KEY ? new OpenAI.RateLimitError("slow down", "rate_limit_exceeded") : null);
    await expect(question(me.workspaceId)).rejects.toThrow(/limiting your account/);
    expect((await accessOf(me.workspaceId)).own).toBe(true);
  });
  it("is for Pro, rests on Starter, and goes when they delete it", async () => {
    const small = await on("own-starter", "starter");
    expect((await small.web("PUT", "/billing/key", { key: KEY })).status).toBe(402);
    const me = await on("own-moves", "pro");
    ok(await me.web("PUT", "/billing/key", { key: KEY }));
    await me.move("starter");
    expect(ok(await me.web("GET", "/billing")).key).toMatchObject({ allowed: false, saved: true, inUse: false });
    expect((await accessOf(me.workspaceId)).plan!.drafts).toBe(60);
    expect(ok(await me.web("DELETE", "/billing/key")).key).toMatchObject({ saved: false });
    const key = await me.key("read", "write");
    const { asKey } = await import("./helpers");
    expect((await asKey(key)("PUT", "/billing/key", { key: KEY })).status).toBe(403);
  });
});

describe("posts from releases", () => {
  const release = (tag: string, body: string, more = {}) => ({ tag_name: tag, name: tag, body, html_url: `https://github.com/acme/app/releases/tag/${tag}`, draft: false, prerelease: false, published_at: new Date(Date.now() + 1000).toISOString(), ...more });
  const github = async (name: string, plan: string | null) => {
    const me = await on(name, plan);
    await (await getDb()).insert(schema.codeLinks).values({ workspaceId: me.workspaceId, kind: "key", accessToken: encrypt("github_pat_x"), repos: [{ name: "acme/site" }, { name: "acme/app" }], repo: "acme/site", branch: "main" });
    return { ...me, look: () => runReleases({ workspace_id: me.workspaceId } as never), week: async () => (await getDb()).select().from(schema.weekPosts).where(eq(schema.weekPosts.workspaceId, me.workspaceId)) };
  };
  const NOTES = `<!-- made by a robot -->\n## What's new\n* **Export to CSV** by @ana in https://github.com/acme/app/pull/12\n* chore(deps): bump vite from 5.1 to 5.2 by @dependabot[bot]\n* Payslips open [twice as fast](https://acme.test) (#14)\n\n## New Contributors\n* @bo made their first contribution\n\n**Full Changelog**: https://github.com/acme/app/compare/v1...v2`;
  it("keeps what readers care about in the notes", () => {
    expect(newsIn(NOTES)).toEqual(["What's new", "Export to CSV", "Payslips open twice as fast"]);
    expect(newsIn("## Changes\n* chore: tidy up\n* Bump next from 15 to 16\n**Full Changelog**: https://x")).toEqual([]);
  });
  it("writes one post for what is new, with its link, and never twice", async () => {
    const me = await github("rel-new", "pro");
    expect(ok(await me.web("GET", "/releases"))).toMatchObject({ allowed: true, connected: true, repo: "acme/site", on: false, repos: ["acme/site", "acme/app"] });
    expect((await me.web("PUT", "/releases", { repo: "someone/else" })).status).toBe(400);
    expect(ok(await me.web("PUT", "/releases", { repo: "acme/app" }))).toMatchObject({ repo: "acme/app", on: true });
    releases = [release("v2.0", NOTES), release("v1.9", "* Old news", { published_at: "2020-01-01T00:00:00Z" }), release("v2.1-beta", "* Secret", { prerelease: true }), release("v3", "* Later", { draft: true })];
    say = () => ({ title: "", body: "Export to CSV is here." });
    await me.look();
    const [item, ...more] = await me.week();
    expect(more).toEqual([]);
    expect(item).toMatchObject({ title: "New in v2.0", lines: ["What's new", "Export to CSV", "Payslips open twice as fast"], link: "https://github.com/acme/app/releases/tag/v2.0" });
    expect(+item.at).toBeGreaterThan(Date.now());
    await me.look(); expect(await me.week()).toHaveLength(1);
    await addRelease(me.workspaceId, { title: "again", lines: ["x"], link: item.link }); expect(await me.week()).toHaveLength(1);
    await work();
    expect((await me.week())[0].status).toBe("written");
    expect(await told(me.workspaceId, "release_post")).toMatchObject([{ title: "A post is ready: New in v2.0" }]);
    const { items } = ok(await me.web("GET", "/feed"));
    expect(items.filter((x: any) => x.link === item.link)).toHaveLength(1);
    // The week it sits in can still be planned.
    expect(ok(await me.web("GET", "/week")).state).toBe("none");
    expect(ok(await me.web("GET", "/billing")).used.drafts).toBe(1);
  });
  it("says so when the notes hold nothing, and looks once an hour", async () => {
    const me = await github("rel-quiet", "pro");
    ok(await me.web("PUT", "/releases", { repo: "acme/app" }));
    releases = [release("v1.0.1", "* chore: tidy up")];
    expect(await sweepReleases()).toBeGreaterThan(0);
    await work();
    expect(await me.week()).toEqual([]);
    expect(ok(await me.web("GET", "/releases")).said).toBe("v1.0.1 came out, but its notes had nothing to post about.");
    net.sent.length = 0; await sweepReleases(); await work();
    expect(net.sent).toEqual([]);
  });
  it("is for Pro and people who run it themselves", async () => {
    const me = await github("rel-starter", "starter");
    expect((await me.web("PUT", "/releases", { repo: "acme/app" }))).toMatchObject({ status: 402 });
    await (await getDb()).insert(schema.releaseWatches).values({ workspaceId: me.workspaceId, repo: "acme/app" });
    releases = [release("v2", NOTES)];
    await me.look(); await sweepReleases(); await work();
    expect(await me.week()).toEqual([]);
    delete process.env.DODO_PAYMENTS_API_KEY;
    expect(ok(await me.web("GET", "/releases")).allowed).toBe(true);
  });
});

describe("pages that lose clicks", () => {
  const google = async (name: string, plan: string) => {
    const me = await on(name, plan), db = await getDb();
    vi.stubEnv("GOOGLE_DATA", "true"); vi.stubEnv("AUTH_GOOGLE_ID", "g"); vi.stubEnv("AUTH_GOOGLE_SECRET", "s");
    await db.insert(schema.searchSetups).values({ workspaceId: me.workspaceId, link: site, name: "Acme" });
    await db.insert(schema.googleLinks).values({ workspaceId: me.workspaceId, accessToken: encrypt("at"), refreshToken: encrypt("rt"), expiresAt: new Date(Date.now() + 3600_000), sites: [site], site });
    return me;
  };
  const drop = () => { falling = [{ url: `${site}/`, now: 1, before: 90 }, { url: `${site}/closed`, now: 5, before: 60 }, { url: `${site}/guide`, now: 22, before: 40 }, { url: `${site}/small`, now: 1, before: 9 }, { url: `${site}/fine`, now: 38, before: 40 }]; };
  it("are listed, and the one that lost most and can be read gets a new version, once", async () => {
    const me = await google("fall-pro", "pro"); drop();
    say = () => ({ title: "A guide to bakery payroll", description: "d", body: `${LONG}\n\n## More\n\n${LONG}`, slug: "guide" });
    const said = await turn(me.workspaceId, "refresh");
    const g = ok(await me.web("GET", "/google"));
    expect(g.numbers.search.falling.map((p: any) => [p.name, p.clicks, p.before])).toEqual([[`${site}/closed`, 5, 60], [`${site}/guide`, 22, 40]]);
    expect(g.refresh).toEqual({ allowed: true, every: "week" });
    expect(said!.title).toContain("A guide to bakery payroll");
    const { items } = ok(await me.web("GET", "/feed")), [item] = items.filter((x: any) => x.link === `${site}/guide`);
    expect(item.text).toBe("This page got 22 clicks from Google in the last four weeks, down from 40 in the four before. Here is a new version to read.");
    expect(ok(await me.web("GET", "/billing")).used.articles).toBe(1);
    expect(await turn(me.workspaceId, "refresh")).toBeNull();
  });
  it("are only listed on Starter", async () => {
    const me = await google("fall-starter", "starter"); drop();
    expect(await turn(me.workspaceId, "refresh")).toBeNull();
    ok(await me.web("POST", "/google/check"));
    const g = ok(await me.web("GET", "/google"));
    expect([g.numbers.search.falling.length, g.refresh.allowed]).toEqual([2, false]);
    expect((await me.web("PUT", "/schedules/refresh", { every: "week" })).status).toBe(402);
    await sweepAgents(Date.now() + 9 * DAY);
    expect((await (await getDb()).select().from(schema.jobs).where(eq(schema.jobs.workspaceId, me.workspaceId))).filter((j) => JSON.stringify(j.payload).includes("refresh"))).toEqual([]);
  });
});

describe("larger checks", () => {
  it("read as many pages and watch as many competitors as the plan says", async () => {
    const [small, big] = [await on("size-starter", "starter"), await on("size-pro", "pro")];
    const [a, b] = [ok(await small.web("POST", "/seo/check", { link: site })), ok(await big.web("POST", "/seo/check", { link: site }))];
    expect([a.check.pages.length, a.pages, a.watches]).toEqual([50, 50, 3]);
    expect([b.check.pages.length, b.pages, b.watches]).toEqual([71, 200, 10]);
    const links = Array.from({ length: 4 }, (_, i) => `https://rival${i}.example`);
    expect(await small.web("PUT", "/seo/rivals", { links })).toMatchObject({ status: 402, data: { error: { message: expect.stringContaining("Starter watches up to 3 competitors") } } });
  });
});

describe("the wider first research", () => {
  const RESULT = (url: string, content: string) => ({ url, title: `About ${url}`, content });
  const look = (path: string, b: any) => {
    if (path === "/extract") return { results: b.urls.filter((u: string) => !u.includes("/about")).map((u: string) => ({ url: u, raw_content: u.includes("rival") ? `# Rival\n${"Payroll for restaurants. ".repeat(20)} [Plans](https://x) from $19 a month` : `# Acme\n${u}\n${LONG}` })) };
    if (b.query.includes("Acme")) return { results: [RESULT("https://reviews.example/acme", `People at 127.0.0.1 like it`), RESULT("https://other.example/acme", "Another Acme that makes anvils")] };
    return { results: [1, 2].map((n) => ({ ...RESULT(`https://forum.example/${b.query.replace(/ /g, "-")}/${n}`, "Shift changes make payday a mess."), score: 0.6 })) };
  };
  const words = { name: "Acme", buyers: "bakery payroll complaints", market: "choose payroll software" };
  it("asks what others say, leaves out namesakes, and lists what it read", async () => {
    const me = await on("wide", null); process.env.TAVILY_API_KEY = "tvly"; tavily = look;
    say = (b) => ("buyers" in (b.text.format.schema.properties) ? words : { about: "Payroll for bakeries.", perWeek: 3 });
    const lines: string[] = [];
    const { row } = await makeStrategy(me.workspaceId, site, await readSite(site, me.workspaceId), async (l) => { lines.push(l); });
    expect(row.plan.sources!.map((s) => s.url)).toEqual(["https://reviews.example/acme", "https://forum.example/bakery-payroll-complaints/1", "https://forum.example/bakery-payroll-complaints/2", "https://forum.example/choose-payroll-software/1", "https://forum.example/choose-payroll-software/2"]);
    expect(lines).toEqual(["Searched the web and read 5 pages about your market: reviews.example  forum.example"]);
    const last = calls.at(-1)!.body;
    expect(JSON.stringify(last)).toContain("Shift changes make payday a mess."); expect(JSON.stringify(last)).not.toContain("anvils");
    // Three deep searches, two credits each. The site itself was read without Tavily.
    expect(net.sent.map((s) => new URL(s.url).pathname)).toEqual(["/search", "/search", "/search"]);
    expect((await (await getDb()).select().from(schema.aiCalls).where(eq(schema.aiCalls.workspaceId, me.workspaceId))).filter((c) => c.model.startsWith("tavily/")).reduce((n, c) => n + c.searches, 0)).toBe(6);
  });
  it("looks in forums and reviews first, and on the whole web only when those say too little", async () => {
    const me = await on("wide-where", null), asked: any[] = []; process.env.TAVILY_API_KEY = "tvly";
    tavily = (path, b) => { asked.push(b);
      if (b.include_domains) return { results: b.query === words.market ? [1, 2, 3].map((n) => ({ ...RESULT(`https://www.g2.com/${n}`, "It broke on the first payday."), score: 0.7 })) : [{ ...RESULT("https://www.quora.com/bakery", "What is it like to work at a bakery?"), score: 0.22 }, { ...RESULT("https://www.reddit.com/r/bakery", "Payroll eats my Sunday."), score: 0.6 }] };
      return { results: b.query === words.buyers ? [{ ...RESULT("https://baker.example/blog", "Payday takes me an evening."), score: 0.3 }] : [] }; };
    say = () => words;
    const found = await lookAround({ ...(await getBrand(me.workspaceId)), audience: "Owners of very small bakeries" }, site, [{ url: site, text: LONG }]);
    // The far-off match is left out. One close one is too few, so the rest of the web is asked too, for one credit.
    expect(found.map((f) => f.url)).toEqual(["https://www.reddit.com/r/bakery", "https://baker.example/blog", "https://www.g2.com/1", "https://www.g2.com/2", "https://www.g2.com/3"]);
    expect(Object.keys(found[0]).sort()).toEqual(["text", "title", "url"]);
    const of = (q: string) => asked.filter((b) => b.query === q).map((b) => [b.search_depth, Boolean(b.include_domains)]);
    expect([of(words.buyers), of(words.market)]).toEqual([[["advanced", true], ["basic", false]], [["advanced", true]]]);
    expect(asked.find((b) => b.query === words.buyers).include_domains).toContain("indiehackers.com");
    expect(asked.find((b) => b.query === words.market).include_domains).toContain("capterra.com");
    expect(asked.every((b) => b.include_domains || b.exclude_domains.length === 1)).toBe(true);
    expect(JSON.stringify(calls[0].body)).toContain("Owners of very small bakeries");
  });
  it("reads a site that turns us away, and goes on without Tavily when it is down", async () => {
    const me = await on("wide-closed", null), closed = `${site}/closed`;
    await expect(readSite(closed, me.workspaceId)).rejects.toThrow();
    process.env.TAVILY_API_KEY = "tvly";
    await expect(readSite(closed, me.workspaceId)).rejects.toThrow();
    tavily = look;
    const { pages } = await readSite(closed, me.workspaceId);
    expect(pages.length).toBeGreaterThan(2); expect(pages[0].url).toBe(closed);
    tavily = () => null; say = () => words;
    expect(await lookAround(await getBrand(me.workspaceId), site, pages)).toEqual([]);
  });
  it("compares from competitors' own pages, and keeps only prices that are on them", async () => {
    const me = await on("wide-rivals", null); process.env.TAVILY_API_KEY = "tvly"; tavily = look;
    const list = [{ name: "Rival One", link: "https://rival1.example", about: "a", differs: "d" }, { name: "Rival Two", link: "https://rival2.example", about: "a", differs: "d" }];
    say = (b) => ("price" in (b.text.format.schema.properties.companies?.items.properties ?? {}) ? { companies: [{ name: "Rival One", about: "Payroll for restaurants.", price: "From $19 a month", differs: "It is for restaurants." }, { name: "Rival Two", about: "x", price: "From $7 a month", differs: "y" }] } : { companies: list });
    const plan = { about: "", audience: "", tone: "", message: "", perWeek: 3, topics: [], ideas: [] };
    spoken = "Rival One rival1.example and Rival Two rival2.example";
    const found = await findCompetitors(await getBrand(me.workspaceId), { name: "Acme", site, plan }); 
    expect(found.map((c) => [c.name, c.about, c.price])).toEqual([["Rival One", "Payroll for restaurants.", "From $19 a month"], ["Rival Two", "x", undefined]]);
  });
  it("is paid from money nothing else needs", async () => {
    const free = await on("wide-free", null), db = await getDb();
    expect(await mayResearch(free.workspaceId)).toBe(true);
    await db.insert(schema.aiCalls).values({ workspaceId: free.workspaceId, task: "strategy", model: "tavily/search", searches: 20 });
    expect(await mayResearch(free.workspaceId)).toBe(false);
    // With a plan, drafts and articles come first: once the rest of the money is spent, it stops looking around.
    for (const p of PLANS) {
      const me = await on(`wide-${p.id}`, p.id);
      expect(await mayResearch(me.workspaceId), p.name).toBe(true);
      await db.insert(schema.aiCalls).values({ workspaceId: me.workspaceId, task: "strategy", model: "tavily/search", searches: Math.round(p.costs.ai / 0.8 / 2) });
      expect(await mayResearch(me.workspaceId), p.name).toBe(false);
    }
  });
});
