import Anthropic from "@anthropic-ai/sdk";
import { AppError } from "@/core/errors";
import type { Service } from "./ask";

let client: Anthropic | null = null;

export const claude: Service = {
  hasKey: () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN),
  writer: "claude-opus-5-6",
  checker: "claude-haiku-5-5",
  async ask(q) {
    // Haiku has no server-side refusal fallback; the larger models retry a declined request on another model.
    const fallback = q.model.includes("haiku") ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const };
    try {
      client ??= new Anthropic();
      const msg = await client.beta.messages.stream({
        model: q.model,
        max_tokens: 32000,
        ...fallback,
        output_config: { effort: q.effort, format: { type: "json_schema", schema: q.schema } },
        system: [{ type: "text", text: q.system, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: q.prompt }],
      }).finalMessage();
      return {
        model: msg.model,
        inputTokens: msg.usage.input_tokens + (msg.usage.cache_read_input_tokens ?? 0) + (msg.usage.cache_creation_input_tokens ?? 0),
        outputTokens: msg.usage.output_tokens,
        ended: msg.stop_reason === "end_turn" ? "complete" : msg.stop_reason === "refusal" ? "declined" : "cut-off",
        text: msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join(""),
      };
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) throw new AppError("unavailable", "The server's Claude API key isn't working.");
      if (e instanceof Anthropic.RateLimitError) throw new AppError("unavailable", "The AI is busy. Try again in a minute.");
      if (e instanceof Anthropic.APIError) {
        console.error("[ai]", e.status, e.message);
        if (/credit balance/i.test(e.message)) throw new AppError("unavailable", "The server's Claude account is out of credit.");
        throw new AppError("unavailable", "The AI request failed. Try again.");
      }
      throw e;
    }
  },
};
