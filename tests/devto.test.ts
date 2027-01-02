// DEV's rules for articles AI helped write: https://dev.to/guidelines-for-ai-assisted-articles-on-dev
import { eq } from "drizzle-orm";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const answers: unknown[] = [], asked: any[] = [];
vi.mock("@anthropic-ai/sdk", () => {
  class APIError extends Error {}
  return { default: class { static APIError = APIError; static AuthenticationError = class extends APIError {}; static RateLimitError = class extends APIError {};
    beta = { messages: { stream: (body: any) => ({ finalMessage: async () => { asked.push(body); return { model: body.model, stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: "text", text: JSON.stringify(answers.shift()) }] }; } }) } }; } };
});
vi.mock("@/core/safe-fetch", async (original) => ({ ...(await original<object>()), publicRequest: vi.fn(), safeFetch: vi.fn(), assertPublicHost: vi.fn(async () => {}) }));

const { adapt } = await import("@/ai/writer");
const { getBrand } = await import("@/core/versions");
const { getDb, schema } = await import("@/db");
const { ADAPTERS, platform } = await import("@/platforms");
const { withAiLine } = await import("@/platforms/blog");
const { VersionPane } = await import("@/ui/editor/version-pane");
const { internet, publish } = await import("./channel-kit");
const { ok, person } = await import("./helpers");

const devto = platform("devto"), rule = devto.aiRule!, LINE = rule.line;
const mode = process.env.WEPOSTED_AI;
let net: ReturnType<typeof internet> | undefined;
beforeEach(() => { answers.length = 0; asked.length = 0; });
afterEach(() => { net?.restore(); net = undefined; if (mode === undefined) delete process.env.WEPOSTED_AI; else process.env.WEPOSTED_AI = mode; });
const count = (text: string) => text.split(LINE).length - 1;

describe("the line that says AI helped", () => {
  it("comes last, above the closing hashtags, and only once", () => {
    expect(withAiLine(devto, "What broke.\n\n#webdev #node")).toBe(`What broke.\n\n${LINE}\n\n#webdev #node`);
    expect(withAiLine(devto, "What broke.\n")).toBe(`What broke.\n\n${LINE}`);
    const once = withAiLine(devto, "What broke.\n\n#webdev");
    expect(withAiLine(devto, once)).toBe(once);
    expect(withAiLine(devto, " ")).toBe(" ");
  });
  it("is only for the platform that asks for it", () => {
    expect(ADAPTERS.filter((p) => p.aiRule).map((p) => p.id)).toEqual(["devto"]);
    expect(withAiLine(platform("hashnode"), "What broke.\n\n#webdev")).toBe("What broke.\n\n#webdev");
  });
  it("is added to what the AI wrote, after the check that compares it with the original", async () => {
    const me = await person("devto-ai");
    process.env.WEPOSTED_AI = "claude";
    answers.push({ format: "article", title: "Three steps", text: "We cut it.\n\n#webdev", parts: [] }, { added_claims: [], changed_meaning: [] });
    const r = await adapt(await getBrand(me.workspaceId), { platform: "devto", original: { title: "", body: "We cut it." }, media: [] });
    expect(r).toMatchObject({ notes: [], content: { text: `We cut it.\n\n${LINE}\n\n#webdev` } });
    expect(asked).toHaveLength(2);
    expect(JSON.stringify(asked[1])).not.toContain(LINE);
  });
});

it("the brief asks for a useful article and no pitch", () => {
  expect(devto.brief).toContain("useful to someone who never hears of the product");
  expect(devto.brief).toContain("no pitch, no call to action, and no links to the author's product");
  expect(devto.brief).not.toContain("mention the product once");
  expect(devto.advice).toContainEqual({ text: expect.stringContaining("may not promote a business"), from: rule.from });
  expect(rule.from).toBe("https://dev.to/guidelines-for-ai-assisted-articles-on-dev");
});

describe("a Dev.to version", () => {
  it("has the line from its agent, and goes out with the words the person made of it", async () => {
    const { web } = await person("devto-edit");
    const post = ok(await web("POST", "/posts", { title: "Three steps", body: "We cut onboarding to three steps." }));
    const { versions: [v] } = ok(await web("POST", `/posts/${post.id}/adapt`, { platforms: ["devto"] }));
    expect(count(v.content.text)).toBe(1);
    const mine = v.content.text.replace(LINE, "An AI helped me write this, and I checked every step.");
    const saved = ok(await web("PATCH", `/versions/${v.id}`, { text: mine }));
    expect(saved.content.text).toBe(mine);
    net = internet({ "POST /api/articles": { json: { id: 1, url: "https://dev.to/mia/a" } } });
    await publish("devto", { text: `${mine}\n\n#webdev` });
    expect(net.json("/api/articles").article).toMatchObject({ body_markdown: mine, tags: "webdev" }); // nothing is put back behind their back
  });
  it("keeps the person's own text unchanged, and other channels don't get the line", async () => {
    const { web } = await person("devto-own");
    const post = ok(await web("POST", "/posts", { title: "Mine", body: "I wrote this myself." }));
    expect(ok(await web("POST", `/posts/${post.id}/versions`, { platform: "devto" })).content.text).toBe("I wrote this myself.");
    const { versions } = ok(await web("POST", `/posts/${post.id}/adapt`, { platforms: ["linkedin"] }));
    expect(count(versions[0].content.text)).toBe(0);
  });
  it("has the line when it comes from a chat with an agent", async () => {
    const { web } = await person("devto-chat");
    const chat = ok(await web("POST", "/chats/messages", { message: "Write about our onboarding", platform: "devto" }));
    const { postId } = ok(await web("POST", `/chats/messages/${chat.messages.at(-1).id}/accept`, { draft: 0 }));
    expect(count(ok(await web("GET", `/posts/${postId}`)).versions[0].content.text)).toBe(1);
  });
  it("has the line when it comes from the Writer agent, also after the article changed", async () => {
    const { web, workspaceId } = await person("devto-writer");
    const [a] = await (await getDb()).insert(schema.articles).values({ workspaceId, phrase: "bakery payroll", title: "Pay day", body: "First." }).returning();
    ok(await web("POST", "/accounts/sandbox", { platform: "devto" })); ok(await web("POST", "/accounts/sandbox", { platform: "ghost" }));
    const { blogs } = ok(await web("GET", `/articles/${a.id}`));
    const at = (id: string) => blogs.find((b: { platform: string }) => b.platform === id);
    expect([at("devto").aiRule, at("ghost").aiRule]).toEqual([rule, null]);
    const send = async (id: string) => { const { versionId } = ok(await web("POST", `/articles/${a.id}/publish`, { accountId: at(id).accountId })); return ok(await web("GET", `/versions/${versionId}`)).content.text; };
    expect(await send("devto")).toBe(`First.\n\n${LINE}`);
    expect(await send("ghost")).toBe("First.");
    ok(await web("PATCH", `/articles/${a.id}`, { body: "Second." }));
    expect(await send("devto")).toBe(`Second.\n\n${LINE}`);
    const [row] = await (await getDb()).select().from(schema.articles).where(eq(schema.articles.id, a.id));
    expect(row.body).toBe("Second."); // the article for their own site stays clean
  });
});

it("the rule, with its link, is shown beside a Dev.to version and nowhere else", async () => {
  const { web } = await person("devto-pane");
  const { platforms } = ok(await web("GET", "/platforms"));
  const post = ok(await web("POST", "/posts", { title: "T", body: "What broke." }));
  const { versions } = ok(await web("POST", `/posts/${post.id}/adapt`, { platforms: ["devto", "linkedin"] }));
  const show = (id: string, text?: string) => {
    const v = versions.find((x: { platform: string }) => x.platform === id);
    return renderToStaticMarkup(createElement(VersionPane, { v: text === undefined ? v : { ...v, content: { ...v.content, text } }, original: "What broke.", platform: platforms.find((p: { id: string }) => p.id === id), accounts: [], timezone: "UTC", rewriting: false, flushRef: { current: async () => {} }, onSaved() {}, onDeleted() {}, onSchedule() {} }));
  };
  expect(show("devto")).toContain(`href="${rule.from}"`);
  expect(show("devto")).toContain("The text has a line that says AI helped.");
  expect(show("devto", "My own words.")).toContain(`for example: “${LINE}”`);
  expect(show("linkedin")).not.toContain(rule.from);
});
