// One question to whichever AI the server is set up with. Each service has its own file; everything else calls ask().
import { z } from "zod";
import { getDb, schema } from "@/db";
import { AppError } from "@/core/errors";
import { aiModel } from "@/core/plans";
import { claude } from "./claude";
import { openai } from "./openai";

export type Effort = "low" | "medium" | "high" | "xhigh" | "max";
export interface Question { model: string; effort: Effort; system: string; prompt: string; schema: Record<string, unknown> }
/** `ended` is how the answer finished: only "complete" is ever used. */
export interface Answer { model: string; inputTokens: number; outputTokens: number; ended: "complete" | "declined" | "cut-off"; text: string }
export interface Service { hasKey: () => boolean; writer: string; checker: string; ask: (q: Question) => Promise<Answer> }

const SERVICES = { claude, openai } satisfies Record<string, Service>;
type ServiceId = keyof typeof SERVICES;

/** WEPOSTED_AI names the service. On "auto" the first one with a key is used, and with no key the app gives sample text. */
export function aiMode(): ServiceId | "demo" {
  const m = (process.env.WEPOSTED_AI ?? "auto").trim().toLowerCase();
  if (m === "demo" || m in SERVICES) return m as ServiceId | "demo";
  return (Object.keys(SERVICES) as ServiceId[]).find((id) => SERVICES[id].hasKey()) ?? "demo";
}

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

/** One structured answer. Refused, cut-off or mismatched answers throw instead of returning half a result. */
export async function ask<T extends z.ZodType>(o: {
  workspaceId: string; task: string; role: "writer" | "checker"; system: string; prompt: string; shape: T; effort?: Effort;
}): Promise<z.infer<T>> {
  const mode = aiMode();
  if (mode === "demo") throw new AppError("unavailable", "Writing help isn't switched on yet.");
  const service = SERVICES[mode];
  const best = (await aiModel(o.workspaceId, o.task)) === "best" && o.role === "writer";
  const a = await service.ask({
    model: (best ? process.env.WEPOSTED_MODEL_WRITER : process.env.WEPOSTED_MODEL_CHECKER) || service[best ? "writer" : "checker"],
    effort: o.effort ?? (best ? ((process.env.WEPOSTED_WRITER_EFFORT || "high") as Effort) : o.role === "writer" ? "medium" : "low"),
    system: o.system, prompt: o.prompt, schema: toOutputSchema(o.shape),
  });
  const db = await getDb();
  await db.insert(schema.aiCalls).values({ workspaceId: o.workspaceId, task: o.task, model: a.model, inputTokens: a.inputTokens, outputTokens: a.outputTokens });
  if (a.ended === "declined") throw new AppError("invalid", "The AI declined to write this.");
  if (a.ended !== "complete") throw new AppError("unavailable", "The AI's answer was incomplete. Try again.");
  try {
    return o.shape.parse(JSON.parse(a.text));
  } catch {
    throw new AppError("unavailable", "The AI's answer could not be read. Try again.");
  }
}
