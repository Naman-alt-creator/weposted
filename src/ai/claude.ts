import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { AppError } from "@/core/errors";

export function aiMode(): "claude" | "demo" {
  const m = (process.env.WEPOSTED_AI ?? "auto").toLowerCase();
  if (m === "claude" || m === "demo") return m;
  return process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN ? "claude" : "demo";
}

type Effort = "low" | "medium" | "high" | "xhigh" | "max";
export const MODELS = {
  writer: () => process.env.WEPOSTED_MODEL_WRITER || "claude-opus-5-6",
  checker: () => process.env.WEPOSTED_MODEL_CHECKER || "claude-haiku-5-5",
  effort: () => (process.env.WEPOSTED_WRITER_EFFORT || "high") as Effort,
};

let client: Anthropic | null = null;
const anthropic = () => (client ??= new Anthropic());

/** JSON Schema for structured outputs: every object closed, no $schema key. */
export function toOutputSchema(shape: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(shape) as Record<string, unknown>;
  const close = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(close);
    if (!node || typeof node !== "object") return;
    const obj = node as Record<string, unknown>;
    if (obj.type === "object") obj.additionalProperties = false;
    Object.values(obj).forEach(close);
  };
  delete json.$schema;
  close(json);
  return json;
}

/** One structured Claude call. Refused, cut-off or mismatched answers throw instead of returning half a result. */
export async function askClaude<T extends z.ZodType>(o: {
  workspaceId: string; task: string; role: "writer" | "checker"; system: string; prompt: string; shape: T;
}): Promise<z.infer<T>> {
  const model = MODELS[o.role]();
  // Haiku has no server-side refusal fallback; the larger models retry a declined request on another model.
  const fallback = model.includes("haiku") ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const };
  let msg;
  try {
    msg = await anthropic().beta.messages.stream({
      model,
      max_tokens: 32000,
      ...fallback,
      output_config: { effort: o.role === "writer" ? MODELS.effort() : "low", format: { type: "json_schema", schema: toOutputSchema(o.shape) } },
      system: [{ type: "text", text: o.system, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: o.prompt }],
    }).finalMessage();
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new AppError("unavailable", "The server's Claude API key isn't working.");
    if (e instanceof Anthropic.RateLimitError) throw new AppError("unavailable", "The AI is busy. Try again in a minute.");
    if (e instanceof Anthropic.APIError) {
      console.error("[ai]", e.status, e.message);
      throw new AppError("unavailable", "The AI request failed. Try again.");
    }
    throw e;
  }
  const db = await getDb();
  await db.insert(schema.aiCalls).values({
    workspaceId: o.workspaceId, task: o.task, model: msg.model,
    inputTokens: msg.usage.input_tokens + (msg.usage.cache_read_input_tokens ?? 0) + (msg.usage.cache_creation_input_tokens ?? 0), outputTokens: msg.usage.output_tokens,
  });
  if (msg.stop_reason === "refusal") throw new AppError("invalid", "The AI declined to write this.");
  if (msg.stop_reason !== "end_turn") throw new AppError("unavailable", "The AI's answer was incomplete. Try again.");
  const text = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  try {
    return o.shape.parse(JSON.parse(text));
  } catch {
    throw new AppError("unavailable", "The AI's answer could not be read. Try again.");
  }
}
