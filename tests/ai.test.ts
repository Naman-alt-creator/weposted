import { beforeEach, describe, expect, it, vi } from "vitest";

const answers: { stop_reason?: string; json?: unknown; text?: string; model?: string }[] = [];
const asked: any[] = [];
vi.mock("@anthropic-ai/sdk", () => {
  class APIError extends Error {}
  class Anthropic {
    static APIError = APIError;
    static AuthenticationError = class extends APIError {};
    static RateLimitError = class extends APIError {};
    beta = { messages: { stream: (body: any) => ({ finalMessage: async () => {
      asked.push(body);
      const a = answers.shift();
      if (!a) throw new Error("No answer prepared");
      return { model: body.model, stop_reason: a.stop_reason ?? "end_turn", usage: { input_tokens: 10, output_tokens: 5 }, content: [{ type: "text", text: a.text ?? JSON.stringify(a.json) }] };
    } }) } };
  }
  return { default: Anthropic };
});

const { adapt, edit, generate } = await import("@/ai/writer");
const { getBrand } = await import("@/core/versions");
const { person } = await import("./helpers");

const me = await person("writer");
const brand = { ...(await getBrand(me.workspaceId)), tone: "Dry and direct", bannedWords: ["leverage"] };
const clean = { json: { added_claims: [], changed_meaning: [] } };
const original = { title: "", body: "We cut onboarding from 9 steps to 3. Signups doubled." };

beforeEach(() => { answers.length = 0; asked.length = 0; process.env.WEPOSTED_AI = "claude"; });

describe("writing with Claude", () => {
  it("uses Opus 5.6 at high effort, with the brand voice and a closed schema", async () => {
    answers.push({ json: { title: "T", body: "B" } });
    expect(await generate(brand, { prompt: "onboarding", length: "short" })).toEqual({ title: "T", body: "B" });
    const [q] = asked;
    expect(q.model).toBe("claude-opus-5-6");
    expect(q.output_config.effort).toBe("high");
    expect(q.output_config.format.schema.additionalProperties).toBe(false);
    expect(q.fallbacks).toBe("default");
    expect(q).not.toHaveProperty("thinking");
    expect(q.system[0].text).toContain("Dry and direct");
    expect(q.system[0].text).toContain("leverage");
  });
  it("turns a finished text into a version with the small model, and checks the meaning with it", async () => {
    answers.push({ json: { format: "post", title: "", text: "9 steps to 3. Signups doubled.", parts: [] } }, clean);
    const r = await adapt(brand, { platform: "x", original, media: [] });
    expect(r).toMatchObject({ format: "post", notes: [] });
    expect(asked.map((a) => a.model)).toEqual(["claude-haiku-5-5", "claude-haiku-5-5"]);
    expect(asked[1]).not.toHaveProperty("fallbacks");
  });
  it("leaves links out where the plan has none, and says so when one stays", async () => {
    const linked = { json: { format: "post", title: "", text: "Signups doubled. https://a.co", parts: [] } };
    answers.push(linked, clean, { json: { format: "post", title: "", text: "Signups doubled.", parts: [] } }, clean);
    expect((await adapt(brand, { platform: "x", original, media: [], noLinks: true })).content.text).toBe("Signups doubled.");
    expect(JSON.stringify(asked[0].system)).toContain("Leave every link and web address out");
    expect(asked[2].messages[0].content).toContain("It has a link or a web address in it");
    asked.length = 0;
    answers.push(linked, clean);
    expect((await adapt(brand, { platform: "x", original: { title: "", body: `${original.body} https://a.co` }, media: [] })).content.text).toContain("https://a.co");
    expect(asked).toHaveLength(2);
  });
  it("tries again when a version is too long or adds facts, and keeps the better one", async () => {
    answers.push({ json: { format: "post", title: "", text: `${"long ".repeat(80)} 40% more`, parts: [] } }, clean, { json: { format: "post", title: "", text: "9 steps became 3.", parts: [] } }, clean);
    const r = await adapt(brand, { platform: "x", original, media: [] });
    expect(r.content.text).toBe("9 steps became 3.");
    expect(asked[2].messages[0].content).toMatch(/280[\s\S]*numbers that aren't in your original: 40/);
  });
  it("tells the person about facts it could not remove", async () => {
    const bad = { json: { format: "post", title: "", text: "Signups grew 40%.", parts: [] } };
    answers.push(bad, clean, bad, clean);
    expect((await adapt(brand, { platform: "x", original, media: [] })).notes).toMatchObject([{ level: "warn", code: "new_number" }]);
  });
  it("says so when the meaning check could not run", async () => {
    answers.push({ json: { format: "post", title: "", text: "9 steps became 3.", parts: [] } }, { text: "not json" });
    expect((await adapt(brand, { platform: "x", original, media: [] })).notes).toMatchObject([{ code: "unchecked" }]);
  });
  it.each([["refusal", /declined/], ["max_tokens", /incomplete/], ["schema_enforcement_failed", /incomplete/]])("never uses a %s answer", async (stop_reason, message) => {
    answers.push({ stop_reason, text: '{"suggestions":["half' });
    await expect(edit(brand, { action: "improve", text: "Hi" })).rejects.toThrow(message);
  });
  it("only offers formats that fit the attached files", async () => {
    answers.push({ json: { format: "reel", title: "", text: "Watch", parts: [] } }, clean);
    await adapt(brand, { platform: "instagram", original, media: [{ kind: "video", mime: "video/mp4", bytes: 1, width: null, height: null, durationMs: 9000 }] });
    expect(asked[0].output_config.format.schema.properties.format.enum).toEqual(["carousel", "reel"]);
  });
});
