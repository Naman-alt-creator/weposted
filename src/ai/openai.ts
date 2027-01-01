import OpenAI from "openai";
import { AppError } from "@/core/errors";
import type { Service, WebAnswer } from "./ask";
import { hasKey } from "./mode";
import { report } from "@/core/trouble";

let client: OpenAI | null = null;
/** This server's own account, or the person's when they gave a key. Theirs never takes this server's organisation along. */
const at = (key?: string) => (key ? new OpenAI({ apiKey: key, organization: null, project: null }) : (client ??= new OpenAI()));

/** The person's own key can't be used any more. Whoever asked goes back to this server's. */
export class KeyError extends AppError { constructor(message: string) { super("unavailable", message); } }

/** What went wrong, in words for the person. */
async function explain(e: unknown, own = false): Promise<never> {
  if (own && e instanceof OpenAI.APIError) {
    if (e instanceof OpenAI.AuthenticationError) throw new KeyError("OpenAI didn't accept your key.");
    if (e.code === "insufficient_quota") throw new KeyError("Your OpenAI account is out of credit.");
    if (e.status === 403 || e.status === 404) throw new AppError("unavailable", "Your OpenAI account isn't allowed to use the model for this yet. Check the key's permissions and your account's limits at OpenAI.");
    if (e instanceof OpenAI.RateLimitError) throw new AppError("unavailable", "OpenAI is limiting your account right now. Try again in a minute.");
  }
  // A busy moment passes by itself. Anything else needs whoever runs this server.
  if (!own && e instanceof OpenAI.APIError && (!(e instanceof OpenAI.RateLimitError) || e.code === "insufficient_quota")) await report("OpenAI", `${e.status ?? ""} ${e.message}`);
  if (e instanceof OpenAI.AuthenticationError) throw new AppError("unavailable", "The server's OpenAI API key isn't working.");
  // Running out of credit arrives as a rate limit, but waiting a minute won't fix it.
  if (e instanceof OpenAI.APIError && e.code === "insufficient_quota") throw new AppError("unavailable", "The server's OpenAI account is out of credit.");
  if (e instanceof OpenAI.RateLimitError) throw new AppError("unavailable", "The AI is busy. Try again in a minute.");
  if (e instanceof OpenAI.APIError) {
    throw new AppError("unavailable", "The AI request failed. Try again.");
  }
  throw e;
}

export const openai: Service = {
  name: "OpenAI",
  hasKey: () => hasKey("openai"),
  writer: "gpt-6.1-terra",
  checker: "gpt-6-luna",
  async ask(q, key) {
    try {
      const r = await at(key).responses.create({
        model: q.model,
        max_output_tokens: 32000,
        reasoning: { effort: q.effort },
        // Drafts are private until someone publishes them, so OpenAI is asked not to keep the response.
        store: false,
        text: { format: { type: "json_schema", name: "answer", strict: true, schema: q.schema } },
        instructions: q.system,
        input: q.prompt,
      });
      const parts = r.output.flatMap((item) => (item.type === "message" ? item.content : []));
      return {
        model: r.model,
        inputTokens: r.usage?.input_tokens ?? 0,
        outputTokens: r.usage?.output_tokens ?? 0,
        ended: parts.some((p) => p.type === "refusal") || r.incomplete_details?.reason === "content_filter" ? "declined" : r.status === "completed" ? "complete" : "cut-off",
        text: parts.flatMap((p) => (p.type === "output_text" ? [p.text] : [])).join(""),
      };
    } catch (e) { return explain(e, Boolean(key)); }
  },
  async search(q, key) {
    try {
      const r = await at(key).responses.create({
        model: q.model, max_output_tokens: 8000, reasoning: { effort: "low" }, store: false,
        tools: [{ type: "web_search", search_context_size: "low", ...(q.domains ? { filters: { allowed_domains: q.domains } } : {}) }], tool_choice: "auto", max_tool_calls: q.maxSearches,
        include: ["web_search_call.action.sources"],
        instructions: q.system, input: q.prompt,
      });
      const parts = r.output.flatMap((item) => (item.type === "message" ? item.content : []));
      const sources: WebAnswer["sources"] = parts.flatMap((p) => (p.type === "output_text" ? (p.annotations ?? []).flatMap((a) => (a.type === "url_citation" ? [{ url: a.url, title: a.title }] : [])) : []));
      // Everything it looked at, after what it quoted.
      const calls = r.output.flatMap((item) => (item.type === "web_search_call" ? [item.action as { type?: string; url?: string | null; sources?: { url?: string }[] } | undefined] : []));
      for (const a of calls) for (const url of [a?.url, ...(a?.sources ?? []).map((x) => x.url)]) if (url) sources.push({ url, title: "" });
      return {
        model: r.model, inputTokens: r.usage?.input_tokens ?? 0, outputTokens: r.usage?.output_tokens ?? 0,
        searches: r.output.filter((item) => item.type === "web_search_call").length, sources,
        ended: parts.some((p) => p.type === "refusal") ? "declined" : r.status === "completed" ? "complete" : "cut-off",
        text: parts.flatMap((p) => (p.type === "output_text" ? [p.text] : [])).join(""),
      };
    } catch (e) { return explain(e, Boolean(key)); }
  },
  async picture(prompt, shape, key) {
    try {
      const model = process.env.WEPOSTED_MODEL_PICTURE || "gpt-image-2.5-flare";
      const r = await at(key).images.generate({ model, prompt, n: 1, quality: "medium", output_format: "jpeg", size: ({ square: "1024x1024", wide: "1536x1024", tall: "1024x1536" } as const)[shape] });
      const data = r.data?.[0]?.b64_json;
      if (!data) throw new AppError("unavailable", "The AI returned no picture. Try again.");
      return { data: Buffer.from(data, "base64"), model, inputTokens: r.usage?.input_tokens ?? 0, outputTokens: r.usage?.output_tokens ?? 0 };
    } catch (e) {
      if (e instanceof OpenAI.APIError && e.code === "moderation_blocked") throw new AppError("invalid", "The AI declined to draw this. Describe something else.");
      return explain(e, Boolean(key));
    }
  },
};

/** One tiny question to each model WePosted writes with, to see that a key works and has credit. */
export async function tryKey(key: string) {
  try {
    await Promise.all([openai.writer, openai.checker].map((model) => at(key).responses.create({ model, input: "Say ok.", max_output_tokens: 16, reasoning: { effort: "low" }, store: false })));
  } catch (e) { return explain(e, true); }
}
