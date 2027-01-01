import Anthropic from "@anthropic-ai/sdk";
import { AppError } from "@/core/errors";
import type { Service } from "./ask";
import { hasKey } from "./mode";
import { report } from "@/core/trouble";

let client: Anthropic | null = null;

/** What went wrong, in words for the person. */
async function explain(e: unknown): Promise<never> {
  // A busy moment passes by itself. Anything else needs whoever runs this server.
  if (e instanceof Anthropic.APIError && !(e instanceof Anthropic.RateLimitError)) await report("Claude", `${e.status ?? ""} ${e.message}`);
  if (e instanceof Anthropic.AuthenticationError) throw new AppError("unavailable", "The server's Claude API key isn't working.");
  if (e instanceof Anthropic.RateLimitError) throw new AppError("unavailable", "The AI is busy. Try again in a minute.");
  if (e instanceof Anthropic.APIError) {
    if (/credit balance/i.test(e.message)) throw new AppError("unavailable", "The server's Claude account is out of credit.");
    if (/web search is not enabled/i.test(e.message)) throw new AppError("unavailable", "Web search is switched off for the server's Claude account.");
    throw new AppError("unavailable", "The AI request failed. Try again.");
  }
  throw e;
}

export const claude: Service = {
  name: "Claude",
  hasKey: () => hasKey("claude"),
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
    } catch (e) { return explain(e); }
  },
  async search(q) {
    try {
      client ??= new Anthropic();
      const messages: Anthropic.MessageParam[] = [{ role: "user", content: q.prompt }];
      const all = { model: q.model, inputTokens: 0, outputTokens: 0, searches: 0, text: "", sources: [] as { url: string; title: string }[] };
      // A long search can pause. Sending the answer back as it is lets it go on.
      for (let turn = 0; ; turn++) {
        const msg = await client.messages.stream({ model: q.model, max_tokens: 8000, system: q.system, messages, tools: [{ type: "web_search_20250305", name: "web_search", max_uses: q.maxSearches, ...(q.domains ? { allowed_domains: q.domains } : {}) }] }).finalMessage();
        all.model = msg.model;
        all.inputTokens += msg.usage.input_tokens + (msg.usage.cache_read_input_tokens ?? 0) + (msg.usage.cache_creation_input_tokens ?? 0);
        all.outputTokens += msg.usage.output_tokens;
        all.searches += msg.usage.server_tool_use?.web_search_requests ?? 0;
        for (const b of msg.content) {
          if (b.type === "web_search_tool_result") { all.text = ""; if (Array.isArray(b.content)) for (const r of b.content) all.sources.push({ url: r.url, title: r.title }); } // what came before was "let me look that up"
          if (b.type !== "text") continue;
          all.text += b.text;
          for (const c of b.citations ?? []) if (c.type === "web_search_result_location") all.sources.push({ url: c.url, title: c.title ?? "" });
        }
        if (msg.stop_reason === "pause_turn" && turn < 2) { messages.push({ role: "assistant", content: msg.content }); continue; }
        return { ...all, ended: msg.stop_reason === "end_turn" ? "complete" : msg.stop_reason === "refusal" ? "declined" : "cut-off" };
      }
    } catch (e) { return explain(e); }
  },
};
