import OpenAI from "openai";
import { AppError } from "@/core/errors";
import type { Service, WebAnswer } from "./ask";

let client: OpenAI | null = null;

/** What went wrong, in words for the person. */
function explain(e: unknown): never {
  if (e instanceof OpenAI.AuthenticationError) throw new AppError("unavailable", "The server's OpenAI API key isn't working.");
  // Running out of credit arrives as a rate limit, but waiting a minute won't fix it.
  if (e instanceof OpenAI.APIError && e.code === "insufficient_quota") throw new AppError("unavailable", "The server's OpenAI account is out of credit.");
  if (e instanceof OpenAI.RateLimitError) throw new AppError("unavailable", "The AI is busy. Try again in a minute.");
  if (e instanceof OpenAI.APIError) {
    console.error("[ai]", e.status, e.message);
    throw new AppError("unavailable", "The AI request failed. Try again.");
  }
  throw e;
}

export const openai: Service = {
  name: "OpenAI",
  hasKey: () => Boolean(process.env.OPENAI_API_KEY),
  writer: "gpt-6.1-terra",
  checker: "gpt-6-luna",
  async ask(q) {
    try {
      client ??= new OpenAI();
      const r = await client.responses.create({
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
    } catch (e) { explain(e); }
  },
  async search(q) {
    try {
      client ??= new OpenAI();
      const r = await client.responses.create({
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
    } catch (e) { explain(e); }
  },
  async picture(prompt, shape) {
    try {
      client ??= new OpenAI();
      const model = process.env.WEPOSTED_MODEL_PICTURE || "gpt-image-2.5-flare";
      const r = await client.images.generate({ model, prompt, n: 1, quality: "medium", output_format: "jpeg", size: ({ square: "1024x1024", wide: "1536x1024", tall: "1024x1536" } as const)[shape] });
      const data = r.data?.[0]?.b64_json;
      if (!data) throw new AppError("unavailable", "The AI returned no picture. Try again.");
      return { data: Buffer.from(data, "base64"), model, inputTokens: r.usage?.input_tokens ?? 0, outputTokens: r.usage?.output_tokens ?? 0 };
    } catch (e) {
      if (e instanceof OpenAI.APIError && e.code === "moderation_blocked") throw new AppError("invalid", "The AI declined to draw this. Describe something else.");
      explain(e);
    }
  },
};
