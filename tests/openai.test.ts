import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

type Prepared = { status?: string; reason?: string; refusal?: string; json?: unknown; error?: Error };
const answers: Prepared[] = [];
const asked: any[] = [];
vi.mock("openai", () => {
  class APIError extends Error { status?: number; constructor(m: string, public code?: string) { super(m); } }
  class OpenAI {
    static APIError = APIError;
    static AuthenticationError = class extends APIError {};
    static RateLimitError = class extends APIError {};
    responses = { create: async (body: any) => {
      asked.push(body);
      const a = answers.shift();
      if (!a) throw new Error("No answer prepared");
      if (a.error) throw a.error;
      const content = a.refusal ? [{ type: "refusal", refusal: a.refusal }] : [{ type: "output_text", text: JSON.stringify(a.json) ?? '{"suggestions":["half' }];
      return { model: body.model, status: a.status ?? "completed", incomplete_details: a.reason ? { reason: a.reason } : null, usage: { input_tokens: 10, output_tokens: 5 }, output: [{ type: "reasoning", summary: [] }, { type: "message", content }] };
    } };
  }
  return { default: OpenAI };
});

const { default: OpenAI } = await import("openai") as any;
const { adapt, edit, generate, generateChecked, ideas } = await import("@/ai/writer");
const { draftPlan, moreIdeas } = await import("@/ai/strategy");
const { aiMode, modelFor } = await import("@/ai/ask");
const { getBrand } = await import("@/core/versions");
const { person } = await import("./helpers");

const me = await person("openai-writer");
const brand = { ...(await getBrand(me.workspaceId)), tone: "Dry and direct" };
const before = { ...process.env };

beforeEach(() => { answers.length = 0; asked.length = 0; process.env.WEPOSTED_AI = "openai"; });
afterAll(() => { process.env = before; });

describe("writing with OpenAI", () => {
  it("sends the brand voice, a strict schema, and asks for nothing to be kept", async () => {
    answers.push({ json: { title: "T", body: "B" } });
    expect(await generate(brand, { prompt: "onboarding", length: "short" })).toEqual({ title: "T", body: "B" });
    const [q] = asked;
    expect(q).toMatchObject({ model: "gpt-6.1-terra", store: false, reasoning: { effort: "high" }, text: { format: { type: "json_schema", strict: true } } });
    expect(q.instructions).toContain("Dry and direct");
    // Strict mode needs every object closed and every property required.
    const { schema } = q.text.format;
    expect(schema.additionalProperties).toBe(false);
    expect([...schema.required].sort()).toEqual(Object.keys(schema.properties).sort());
  });
  it("writes versions and checks the meaning with the small model", async () => {
    answers.push({ json: { format: "post", title: "", text: "9 steps to 3.", parts: [] } }, { json: { added_claims: [], changed_meaning: [] } });
    await adapt(brand, { platform: "x", original: { title: "", body: "We cut onboarding from 9 steps to 3." }, media: [] });
    expect(asked.map((a) => [a.model, a.reasoning.effort])).toEqual([["gpt-6-luna", "medium"], ["gpt-6-luna", "low"]]);
  });
  it("drops ideas and lines that aren't in the notes", async () => {
    const line = "Export works for workspaces with more than 10,000 posts";
    answers.push({ json: { ideas: [
      { title: "Big exports", angle: "They used to time out.", lines: [`**${line}**`, "Customers love it"] },
      { title: "We raised money", angle: "", lines: ["We raised $5M"] },
    ] } });
    const found = await ideas(brand, `## v2\n- ${line}\n- Bump eslint`);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ title: "Big exports", lines: [line] });
    expect(found[0].prompt).not.toContain("love");
  });
  it("keeps a strategy to what the pages say", async () => {
    const text = "Description: Payroll for bakeries. We started after a missed payday in 2019.";
    answers.push({ json: { name: "Loafly", category: "Payroll software", cta: "Start free", position: "For bakeries with changing shifts.", customers: [], messages: [], doubts: [], channels: [], month: [], about: "Payroll for bakeries.", audience: "", tone: "", message: "m".repeat(400), perWeek: 3, model: "They sell payroll.", features: ["Pays staff", " "], voice: ["Short  sentences."], marketing: ["f".repeat(400)], topics: [{ name: "Payday", why: "It matters." }], ideas: [
      { kind: "story", question: "", points: [], example: "", goal: "work", setting: "", topic: "payday", title: "A missed payday started it", angle: "", lines: ["We started after a missed payday in 2019."] },
      { kind: "story", question: "", points: [], example: "", goal: "work", setting: "", topic: "Growth", title: "We doubled revenue", angle: "", lines: ["Revenue doubled"] },
    ] } });
    const plan = await draftPlan(brand, [{ url: "https://acme.test/", text }]);
    expect(plan.ideas).toEqual([{ kind: "story", topic: "Payday", title: "A missed payday started it", angle: "", lines: ["We started after a missed payday in 2019."] }]);
    expect(plan.message).toHaveLength(300);
    expect(plan).toMatchObject({ name: "Loafly", model: "They sell payroll.", features: ["Pays staff"], voice: ["Short sentences."], marketing: ["f".repeat(300)] });
  });
  it("writes a planned post again when it claims something the pages don't say", async () => {
    answers.push({ json: { title: "A", body: "We cut payroll time by 40%." } }, { json: { claims: ["Payroll time fell by 40%"] } }, { json: { title: "B", body: "We started after a missed payday." } }, { json: { claims: [] } });
    expect(await generateChecked(brand, "We started after a missed payday.")).toEqual({ title: "B", body: "We started after a missed payday.", notes: [], weak: [] });
    expect(JSON.stringify(asked[2].input)).toContain("Payroll time fell by 40%");
    expect(asked).toHaveLength(4);
  });
  it("tries a planned post twice at most, and keeps the warning when it's still wrong", async () => {
    const bad = [{ json: { title: "A", body: "Customers love it." } }, { json: { claims: ["Customers love it"] } }];
    answers.push(...bad, ...bad);
    expect((await generateChecked(brand, "We started after a missed payday.")).notes.map((n) => n.message)).toEqual(["Not on your pages: Customers love it"]);
    expect(asked).toHaveLength(4);
  });
  it("finds new ideas on the same pages, without the ones already written", async () => {
    const line = "We started after a missed payday in 2019.";
    const idea = (title: string, lines = [line]) => ({ kind: "story", question: "", points: [], example: "", goal: "work", setting: "", topic: "payday", title, angle: "", lines });
    answers.push({ json: { ideas: [idea("A missed payday started it!"), idea("Revenue doubled", ["Revenue doubled"]), idea("Why bakeries pay weekly")] } });
    const plan = { about: "", audience: "", tone: "", message: "", perWeek: 3, topics: [{ name: "Payday", why: "" }], ideas: [] };
    const found = await moreIdeas(brand, plan, [{ url: "https://acme.test/", text: line }], ["A missed payday started it"], 3);
    expect(found).toEqual([{ kind: "story", topic: "Payday", title: "Why bakeries pay weekly", angle: "", lines: [line] }]);
  });
  const fails = (a: Prepared, message: RegExp) => { answers.push(a); return expect(edit(brand, { action: "improve", text: "Hi" })).rejects.toThrow(message); };
  it("never uses a declined or cut-off answer", async () => {
    await fails({ refusal: "No" }, /declined/);
    await fails({ status: "incomplete", reason: "content_filter" }, /declined/);
    await fails({ status: "incomplete", reason: "max_output_tokens" }, /incomplete/);
  });
  it("says which problem the server's key has", async () => {
    await fails({ error: new OpenAI.AuthenticationError("bad key") }, /OpenAI API key isn't working/);
    await fails({ error: new OpenAI.RateLimitError("quota", "insufficient_quota") }, /out of credit/);
    await fails({ error: new OpenAI.RateLimitError("slow down") }, /busy/);
  });
});

describe("a model for each job", () => {
  const with_ = (env: Record<string, string>, task: string, role: "writer" | "checker" = "writer") => {
    for (const k of Object.keys(process.env)) if (/^WEPOSTED_MODEL_|^(ANTHROPIC|OPENAI)_/.test(k)) delete process.env[k];
    Object.assign(process.env, env);
    const { by, model, strong } = modelFor("openai", task, role);
    return [by, model, strong];
  };
  it("gives new writing and code to the strong one, and versions, chat and checks to the light one", () => {
    for (const task of ["generate", "week", "article", "strategy", "code", "reddit"]) expect(with_({}, task), task).toEqual(["openai", "gpt-6.1-terra", true]);
    for (const task of ["adapt:x", "edit:shorten", "chat"]) expect(with_({}, task), task).toEqual(["openai", "gpt-6-luna", false]);
    for (const task of ["check", "code", "strategy"]) expect(with_({}, task, "checker"), task).toEqual(["openai", "gpt-6-luna", false]);
  });
  it("takes the one named for a job, also from the other service when it has a key", () => {
    const own = { WEPOSTED_MODEL_ARTICLES: "claude/claude-sonnet-5-6" };
    expect(with_({ ...own, ANTHROPIC_API_KEY: "x" }, "article")).toEqual(["claude", "claude-sonnet-5-6", true]);
    expect(with_({ ...own, ANTHROPIC_API_KEY: "x" }, "generate")).toEqual(["openai", "gpt-6.1-terra", true]);
    expect(with_(own, "article")).toEqual(["openai", "gpt-6.1-terra", true]); // no key for it
    expect(with_({ WEPOSTED_MODEL_ARTICLES: "claude-sonnet-5-6", ANTHROPIC_API_KEY: "x" }, "article")[0]).toBe("claude");
    expect(with_({ WEPOSTED_MODEL_VERSIONS: "gpt-6.1-terra" }, "adapt:x")).toEqual(["openai", "gpt-6.1-terra", true]);
    expect(with_({ WEPOSTED_MODEL_WRITER: "gpt-6.2-sol" }, "article")).toEqual(["openai", "gpt-6.2-sol", true]);
  });
});

describe("choosing the service", () => {
  const mode = (env: Record<string, string>) => {
    for (const k of ["WEPOSTED_AI", "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "OPENAI_API_KEY"]) delete process.env[k];
    Object.assign(process.env, env);
    return aiMode();
  };
  it("uses whichever key is there, and the named one when there are two", () => {
    expect(mode({})).toBe("demo");
    expect(mode({ OPENAI_API_KEY: "x" })).toBe("openai");
    expect(mode({ ANTHROPIC_API_KEY: "x" })).toBe("claude");
    expect(mode({ ANTHROPIC_API_KEY: "x", OPENAI_API_KEY: "x", WEPOSTED_AI: "openai" })).toBe("openai");
    expect(mode({ OPENAI_API_KEY: "x", WEPOSTED_AI: "demo" })).toBe("demo");
  });
});
