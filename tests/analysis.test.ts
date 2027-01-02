// From one website to a strategy, a checked site and drafts to approve: what happens in which order, and what happens when a step can't.
import http from "node:http";
import type { AddressInfo } from "node:net";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const asked: any[] = [];
let broken = false;
const PLAN = {
  name: "Loafly", category: "Payroll software", cta: "Start free", position: "For bakeries with changing shifts.", customers: [], messages: [], doubts: [], channels: [], month: [], about: "Payroll for small bakeries.", audience: "Bakery owners with fewer than ten people.", tone: "Plain and warm.", message: "Payday should take ten minutes.", perWeek: 5,
  model: "A monthly subscription for each bakery.", features: ["Pays staff on changing shifts"], voice: ["Say payday, not payroll run."], marketing: ["Write what bakers ask before the first payday."],
  topics: [{ name: "Payday", why: "It happens every month." }],
  ideas: ["Payday slips when shifts change", "An office payroll tool misses the night shift", "Ten people need ten different hours", "The bank opens after the bakers start", "Small teams get the big tools"].map((title) => ({ kind: "story", question: "", points: [], example: "", goal: "work", setting: "", topic: "Payday", title, angle: "Every baker with staff meets this.", lines: ["We run payroll for bakeries with fewer than ten people"] })),
};
const answer = (body: any): unknown => {
  const p = body.text.format.schema.properties, input = String(body.input);
  if (p.perWeek) return PLAN;
  if (p.companies) return { companies: [{ name: "Gusto", link: "https://gusto.com", about: "Payroll for offices.", differs: "Not made for shifts." }, { name: "Nobody Said This", link: "https://invented.example", about: "", differs: "" }] };
  if (p.questions) return { questions: ["best payroll for a small bakery"] };
  if (p.fixes) return { fixes: [] };
  if (p.pages) return { pages: [...input.matchAll(/<page url="([^"]+)"/g)].map((m) => ({ url: m[1], title: "Payroll for small bakeries | Loafly", description: "Pay a small bakery team on time, with shifts that change every week. See how it works." })) };
  if (p.answers && /<questions>/.test(input)) return { answers: [{ number: 1, fit: "missing", page: "", quote: "", heading: "Which payroll fits a small bakery?", answer: "One that handles changing shifts.", need: "" }] };
  if (p.answers) return { answers: [...input.matchAll(/number="(\d+)"/g)].map((m) => ({ number: +m[1], names: ["Gusto"] })) };
  if (p.words) return { words: ["bakery payroll"] };
  if (p.threads) return { threads: [] };
  if (p.topics) return { topics: [{ phrase: "how to run payroll for a bakery", title: "Payroll for a bakery", why: "They ask it every month.", page: "" }] };
  if (p.claims) return { claims: [] };
  if (p.title && p.body) return { title: "Payroll for a bakery, step by step", description: "What to do each month to pay a small bakery team on time.", body: "Collect the hours first.\n\n## What comes next?\n\nSend the pay.", gaps: [] };
  return Object.fromEntries(Object.entries<any>(p).map(([k, s]) => [k, s.type === "array" ? [] : s.type === "number" || s.type === "integer" ? 1 : "Bakers start before the bank opens."]));
};
vi.mock("openai", () => {
  class APIError extends Error { status?: number; }
  return { default: class {
    static APIError = APIError; static AuthenticationError = class extends APIError {}; static RateLimitError = class extends APIError {};
    responses = { create: async (body: any) => {
      asked.push(body);
      if (broken) throw new Error("no");
      const text = body.tools ? "Gusto (https://gusto.com) is payroll for offices." : body.text?.format?.schema ? JSON.stringify(answer(body)) : "Bakers start before the bank opens.";
      return { model: body.model, status: "completed", usage: { input_tokens: 1000, output_tokens: 100 }, output: [...(body.tools ? [{ type: "web_search_call", status: "completed", action: { type: "search", sources: [{ url: "https://gusto.com" }] } }] : []), { type: "message", content: [{ type: "output_text", text, annotations: [] }] }] };
    } };
  } };
});
const { getDb, schema } = await import("@/db");
const { ok, person, work } = await import("./helpers");
const { sweepAhead } = await import("@/core/week");
const { resumeAnalysis } = await import("@/core/analysis");

const TEXT = "We run payroll for bakeries with fewer than ten people, because most payroll tools assume an office. ".repeat(6);
let server: http.Server, site = "", other = "", down = false;
const before = { ...process.env };
beforeAll(async () => {
  process.env.WEPOSTED_ALLOW_PRIVATE_HOSTS = "true";
  server = http.createServer((req, res) => {
    if (down || !["/", "/pricing"].includes(req.url!)) { res.statusCode = 404; res.end("no"); return; }
    res.setHeader("content-type", "text/html"); res.end(`<html><head><title>Loafly</title></head><body><h1>Loafly</h1><p>${TEXT}</p><a href="/pricing">Pricing</a></body></html>`);
  }).listen(0);
  await new Promise((r) => server.once("listening", r));
  const { port } = server.address() as AddressInfo;
  site = `http://127.0.0.1:${port}`; other = `http://localhost:${port}`;
});
afterAll(() => { server.close(); process.env = before; });
beforeEach(() => { asked.length = 0; broken = down = false; process.env = { ...before, WEPOSTED_ALLOW_PRIVATE_HOSTS: "true", WEPOSTED_AI: "openai", OPENAI_API_KEY: "sk-test" }; });

const stateOf = async (web: any) => Object.fromEntries(ok(await web("GET", "/analysis")).analysis.steps.map((s: any) => [s.id, s.state]));

describe("the website analysis", () => {
  it("goes from an address to drafts, and nothing goes out", async () => {
    const { web, workspaceId } = await person("ana");
    expect(ok(await web("GET", "/analysis")).analysis).toBeNull();
    const started = ok(await web("POST", "/analysis", { link: site }));
    expect(started).toMatchObject({ running: true, link: expect.stringContaining(site) });
    expect(started.steps.map((s: any) => s.state)).toEqual(Array(10).fill("waiting"));
    await work();
    const { analysis } = ok(await web("GET", "/analysis"));
    expect(analysis).toMatchObject({ running: false, held: false, failed: false });
    expect(await stateOf(web)).toEqual({ plan: "done", seo: "done", rivals: "done", geo: "done", posts: "done", fixes: "done", aeo: "done", reddit: "done", writer: "done", code: "skipped" });
    expect(analysis.steps[0].said[0]).toMatch(/^Read 2 pages: \/ {2}\/pricing$/);

    // The documents every agent works from.
    const strategy = ok(await web("GET", "/strategy")).strategy;
    expect(strategy).toMatchObject({ model: PLAN.model, voice: PLAN.voice, rivals: [{ name: "Gusto", link: "https://gusto.com" }] }); // an invented one is left out
    expect(strategy.approvedAt).toBeTruthy(); expect(strategy.name).toBeUndefined();
    expect(ok(await web("GET", "/brand"))).toMatchObject({ about: PLAN.about, audience: PLAN.audience });
    for (const [name, text] of [["competitors", "Gusto"], ["marketing-strategy", PLAN.marketing[0]], ["product-information", PLAN.features[0]], ["brand-voice", PLAN.voice[0]]]) expect(ok(await web("GET", `/files/${name}`)).markdown).toContain(text);
    expect(asked.some((a) => /Say payday, not payroll run/.test(JSON.stringify(a)))).toBe(true);

    const items = ok(await web("GET", "/feed")).items;
    expect(new Set(items.map((x: any) => x.agent))).toEqual(new Set([...items.filter((x: any) => x.kind === "post").map((x: any) => x.agent), "writer", "seo"]));
    expect(items.filter((x: any) => x.kind === "post").length).toBeGreaterThan(0);
    expect(items.find((x: any) => x.kind === "fix" && /title/i.test(x.title)).copy).toContain("<title>Payroll for small bakeries | Loafly</title>");
    expect(ok(await web("GET", "/counts"))).toMatchObject({ scheduled: 0, published: 0, feed: items.length });
    expect(ok(await web("GET", "/notifications")).notifications).toContainEqual(expect.objectContaining({ type: "analysis" }));
    // The agents carry on by themselves.
    const [setup] = await (await getDb()).select().from(schema.searchSetups).where(eq(schema.searchSetups.workspaceId, workspaceId));
    expect(Object.keys(setup.auto).sort()).toEqual(["aeo", "geo", "reddit", "seo", "writer"]);
  });

  it("checks the site while someone answers setup, and writes the strategy from the answers", async () => {
    const { web } = await person("setup");
    const started = ok(await web("POST", "/analysis", { link: site, wait: true }));
    expect(started.steps.filter((s: any) => s.state === "asking").map((s: any) => s.id)).toEqual(["plan"]);
    await work();
    expect(await stateOf(web)).toMatchObject({ plan: "asking", seo: "done", rivals: "waiting" });
    expect(asked.some((a) => a.text?.format?.schema?.properties?.perWeek)).toBe(false);
    ok(await web("PATCH", "/brand", { role: "Founder", team: "Just me", market: "Germany and Austria", doesNow: "A newsletter", goals: ["Get more customers"] }));
    expect(ok(await web("POST", "/analysis", {})).steps[0].state).toBe("waiting");
    await work();
    expect(await stateOf(web)).toMatchObject({ plan: "done", rivals: "done", posts: "done" });
    const plan = JSON.stringify(asked.find((a) => a.text?.format?.schema?.properties?.perWeek));
    for (const said of ["Just me", "A newsletter", "Get more customers"]) expect(plan).toContain(said);
    expect(ok(await web("GET", "/files/product-information")).markdown).toContain("Germany and Austria");
  });

  it("takes the finds out of the feed when they're done or not wanted", async () => {
    const { web } = await person("bea");
    ok(await web("POST", "/analysis", { link: site })); await work();
    const items = ok(await web("GET", "/feed")).items, of = (kind: string, agent?: string) => items.find((x: any) => x.kind === kind && (!agent || x.agent === agent));
    const [article, seo, post] = [of("article"), of("fix", "seo"), of("post")];
    expect((await web("POST", "/feed/approve", { id: article.id })).status).toBe(400); // it isn't published from here
    expect((await web("POST", "/feed/done", { id: post.id })).status).toBe(400);
    expect((await web("POST", "/feed/done", { id: "seo:made-up" })).status).toBe(404);
    ok(await web("POST", "/feed/skip", { id: article.id })); ok(await web("POST", "/feed/done", { id: seo.id })); ok(await web("POST", "/feed/skip", { id: post.id }));
    const left = async () => ok(await web("GET", "/feed")).items.map((x: any) => x.id);
    for (const x of [article, seo, post]) expect(await left()).not.toContain(x.id);
    ok(await web("POST", "/seo/check", { link: site })); // still there at the next check, so it wasn't fixed
    expect(await left()).toContain(seo.id);
    expect(await left()).not.toContain(article.id);
    const stranger = await person("cleo");
    expect((await stranger.web("POST", "/feed/approve", { id: of("post").id })).status).toBe(404);
  });

  it("keeps what it can when the site can't be read, and tries again on request", async () => {
    const { web } = await person("dan");
    down = true;
    ok(await web("POST", "/analysis", { link: site })); await work();
    expect(await stateOf(web)).toMatchObject({ plan: "failed", geo: "skipped", posts: "skipped", writer: "skipped" });
    expect(ok(await web("GET", "/analysis")).analysis).toMatchObject({ running: false, failed: true });
    down = false;
    ok(await web("POST", "/analysis")); await work();
    expect(await stateOf(web)).toMatchObject({ plan: "done", seo: "done", geo: "done", posts: "done", writer: "done" });
  });

  it("drops the work for a website that was replaced", async () => {
    const { web } = await person("eve");
    ok(await web("POST", "/analysis", { link: site }));
    ok(await web("POST", "/analysis", { link: other }));
    await work();
    expect(ok(await web("GET", "/analysis")).analysis).toMatchObject({ link: expect.stringContaining("localhost"), running: false });
    expect(asked.filter((a) => a.text?.format?.schema?.properties?.perWeek)).toHaveLength(1);
    expect((await web("POST", "/analysis", { link: "https://linkedin.com/in/someone" })).status).toBe(400); // their own website only
  });

  it("does the reading for free and waits with the rest for a plan", async () => {
    process.env.DODO_PAYMENTS_API_KEY = "test";
    const { web, workspaceId, userId } = await person("fay") as any;
    ok(await web("POST", "/analysis", { link: site })); await work();
    expect(await stateOf(web)).toEqual({ plan: "done", seo: "done", rivals: "done", geo: "held", posts: "held", fixes: "held", aeo: "held", reddit: "held", writer: "held", code: "skipped" });
    expect(ok(await web("GET", "/feed")).items.every((x: any) => x.agent === "seo")).toBe(true);
    await sweepAhead(); // nobody pays, so nothing is written
    delete process.env.DODO_PAYMENTS_API_KEY; void userId;
    await resumeAnalysis(workspaceId); await work();
    expect(await stateOf(web)).toMatchObject({ geo: "done", posts: "done", writer: "done" });
  });

  it("says what needs an AI key when the server has none", async () => {
    process.env.WEPOSTED_AI = "demo";
    const { web } = await person("gus");
    ok(await web("POST", "/analysis", { link: site })); await work();
    expect(await stateOf(web)).toEqual({ plan: "done", seo: "done", rivals: "skipped", geo: "skipped", posts: "done", fixes: "skipped", aeo: "skipped", reddit: "skipped", writer: "skipped", code: "skipped" });
  });
});
