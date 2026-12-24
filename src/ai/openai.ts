import OpenAI from "openai";
import { AppError } from "@/core/errors";
import type { Service } from "./ask";

let client: OpenAI | null = null;

export const openai: Service = {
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
    } catch (e) {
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
  },
};
