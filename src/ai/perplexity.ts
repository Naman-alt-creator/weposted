import { AppError, PlatformError } from "@/core/errors";
import { call } from "@/platforms/http";
import type { Asker, WebAnswer } from "./ask";
import { report } from "@/core/trouble";

type Item = { type: string; content?: { type: string; text?: string; annotations?: { type?: string; url?: string; title?: string }[] }[]; results?: { url?: string; title?: string }[] };
type Reply = { model?: string; status: string; output?: Item[]; usage?: { input_tokens?: number; output_tokens?: number } };

/** Perplexity only answers questions here, to see whom it names. It never writes anything for the person. */
export const perplexity: Asker = {
  name: "Perplexity",
  hasKey: () => Boolean(process.env.PERPLEXITY_API_KEY),
  answers: "perplexity/hydra-1-flash",
  async search(q) {
    try {
      const { data: r } = await call<Reply>("https://api.perplexity.ai/v1/agent", {
        platform: "Perplexity", token: process.env.PERPLEXITY_API_KEY, timeoutMs: 90_000,
        // The limits keep one question within what src/core/plans.ts sets aside for it.
        json: { model: q.model, instructions: q.system, input: q.prompt, tools: [{ type: "web_search", search_type: "fast", max_results: 8 }], reasoning: { effort: "low" }, max_steps: 1, max_output_tokens: 1500, store: false },
      });
      const out = r.output ?? [], parts = out.flatMap((x) => (x.type === "message" ? x.content ?? [] : [])).filter((p) => p.type === "output_text");
      const sources: WebAnswer["sources"] = [...parts.flatMap((p) => p.annotations ?? []), ...out.flatMap((x) => x.results ?? [])].flatMap((s) => (s.url ? [{ url: s.url, title: s.title ?? "" }] : []));
      return {
        model: r.model || q.model, inputTokens: r.usage?.input_tokens ?? 0, outputTokens: r.usage?.output_tokens ?? 0, searches: 1, sources,
        ended: r.status === "completed" ? "complete" : "cut-off", text: parts.map((p) => p.text ?? "").join(""),
      };
    } catch (e) {
      if (!(e instanceof PlatformError)) throw e;
      await report("Perplexity", e);
      throw new AppError("unavailable", e.kind === "auth" ? "The server's Perplexity key isn't working." : "Perplexity didn't answer. Try again later.");
    }
  },
};
