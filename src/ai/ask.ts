// One question to whichever AI the server is set up with. Each service has its own file; everything else calls ask().
import { z } from "zod";
import { getDb, schema } from "@/db";
import { AppError } from "@/core/errors";
import { aiModel, billingOn } from "@/core/plans";
import { claude } from "./claude";
import { openai } from "./openai";
import { perplexity } from "./perplexity";

export type Effort = "low" | "medium" | "high" | "xhigh" | "max";
export interface Question { model: string; effort: Effort; system: string; prompt: string; schema: Record<string, unknown> }
/** `ended` is how the answer finished: only "complete" is ever used. */
export interface Answer { model: string; inputTokens: number; outputTokens: number; ended: "complete" | "declined" | "cut-off"; text: string }
/** A question answered from the live web. `searches` is how many it made: each one is charged. */
export interface WebQuestion { model: string; system: string; prompt: string; maxSearches: number; /** Only pages on these sites. */ domains?: string[] }
export interface PictureAnswer { data: Buffer; model: string; inputTokens: number; outputTokens: number }
export type PictureShape = "square" | "wide" | "tall"
export interface WebAnswer extends Answer { searches: number; sources: { url: string; title: string }[] }
/** Someone to put a buyer's question to. `answers` is the model that does. */
export interface Asker { name: string; hasKey: () => boolean; answers: string; search: (q: WebQuestion) => Promise<WebAnswer> }
export interface Service extends Omit<Asker, "answers"> { writer: string; checker: string; ask: (q: Question) => Promise<Answer>; /** Not every service draws. */ picture?: (prompt: string, shape: PictureShape) => Promise<PictureAnswer> }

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

/**
 * What the AI does, by job. Writing something new and fixing code gets the strong model; turning a finished text into versions, chat and checks
 * get the light one, at a tenth of the price. WEPOSTED_MODEL_<JOB> gives a job a model of its own, from either service: "claude/claude-sonnet-5-6".
 */
const JOBS: { id: string; tasks: RegExp; light?: boolean }[] = [
  { id: "POSTS", tasks: /^(generate|week|ideas)$/ }, { id: "ARTICLES", tasks: /^article$/ }, { id: "STRATEGY", tasks: /^(strategy|learn)$/ }, { id: "CODE", tasks: /^code$/ },
  { id: "REPLIES", tasks: /^reddit$/ }, { id: "VERSIONS", tasks: /^(adapt|edit):/, light: true }, { id: "CHAT", tasks: /^chat$/, light: true },
];
/** The model for a job, and who runs it. A service without a key is passed over. */
export function modelFor(mode: ServiceId, task: string, role: "writer" | "checker"): { by: ServiceId; model: string; strong: boolean; light: string } {
  const job = role === "checker" ? undefined : JOBS.find((j) => j.tasks.test(task));
  const usual = { strong: process.env.WEPOSTED_MODEL_WRITER || SERVICES[mode].writer, light: process.env.WEPOSTED_MODEL_CHECKER || SERVICES[mode].checker };
  const [, named, model] = (job && process.env[`WEPOSTED_MODEL_${job.id}`]?.trim().match(/^(?:(claude|openai)\/)?(\S+)$/)) || [];
  const by = (named ?? (model?.startsWith("claude") ? "claude" : /^(gpt|o\d)/.test(model ?? "") ? "openai" : mode)) as ServiceId;
  if (model && (by === mode || SERVICES[by].hasKey())) return { by, model, strong: model !== usual.light, light: usual.light };
  const strong = role === "writer" && !job?.light;
  return { by: mode, model: strong ? usual.strong : usual.light, strong, light: usual.light };
}

/** One structured answer. Refused, cut-off or mismatched answers throw instead of returning half a result. */
export async function ask<T extends z.ZodType>(o: {
  workspaceId: string; task: string; role: "writer" | "checker"; system: string; prompt: string; shape: T; effort?: Effort;
}): Promise<z.infer<T>> {
  const mode = aiMode();
  if (mode === "demo") throw new AppError("unavailable", "Writing isn't switched on yet. It needs an AI key on the server.");
  const pick = modelFor(mode, o.task, o.role);
  const room = (await aiModel(o.workspaceId, o.task, pick.model)) === "best", best = room && pick.strong;
  const a = await SERVICES[room ? pick.by : mode].ask({
    model: room ? pick.model : pick.light,
    effort: o.effort ?? (best ? ((process.env.WEPOSTED_WRITER_EFFORT || "high") as Effort) : o.role === "writer" ? "medium" : "low"),
    system: o.system, prompt: o.prompt, schema: toOutputSchema(o.shape),
  });
  const db = await getDb();
  await db.insert(schema.aiCalls).values({ workspaceId: o.workspaceId, task: o.task, model: a.model, inputTokens: a.inputTokens, outputTokens: a.outputTokens });
  if (a.ended === "declined") throw new AppError("invalid", "The AI declined to write this. Change what you asked for and try again.");
  if (a.ended !== "complete") throw new AppError("unavailable", "The AI's answer was incomplete. Try again.");
  try {
    return o.shape.parse(JSON.parse(a.text));
  } catch {
    throw new AppError("unavailable", "The AI's answer couldn't be read. Try again.");
  }
}

const ASKERS: Record<ServiceId | "perplexity", Asker> = { openai: { ...openai, answers: openai.checker }, claude: { ...claude, answers: claude.checker }, perplexity };
export type AskerId = keyof typeof ASKERS;
/**
 * The assistants the GEO agent asks: the one that writes, and Perplexity when it has a key. WEPOSTED_GEO_ASK names others, such as "openai, claude, perplexity".
 * A plan's money covers one, so a server that charges asks only the one that writes. To ask more there, raise EXTRA_CENTS.question in src/core/plans.ts first.
 */
export function askers(): { id: AskerId; name: string }[] {
  const mode = aiMode();
  if (mode === "demo") return [];
  const named = (process.env.WEPOSTED_GEO_ASK ?? "").toLowerCase().split(/[\s,;]+/).filter((x): x is AskerId => x in ASKERS);
  const ids = [...new Set<AskerId>(billingOn() ? [mode] : named.length ? named : [mode, "perplexity"])].filter((id) => id === mode || ASKERS[id].hasKey());
  return (ids.length ? ids : [mode]).map((id) => ({ id, name: ASKERS[id].name }));
}

/** Which AI answers, for the person to read. */
export const aiName = () => { const mode = aiMode(); return mode === "demo" ? "" : SERVICES[mode].name; };

/** Put a question to the AI with live web search on. Uses the light model, and one search unless told otherwise: each one is charged. */
export async function askWeb(o: { workspaceId: string; system: string; prompt: string; task?: "geo" | "reddit" | "strategy"; /** Who to ask. The AI that writes, when left out. */ by?: AskerId; domains?: string[]; maxSearches?: number }): Promise<WebAnswer> {
  const mode = aiMode();
  if (mode === "demo") throw new AppError("unavailable", "Asking an AI isn't switched on yet.");
  const task = o.task ?? "geo";
  await aiModel(o.workspaceId, task); // refuses when this month's share is used
  const service = ASKERS[o.by ?? mode];
  const a = await service.search({ model: ((o.by ?? mode) === mode && process.env.WEPOSTED_MODEL_CHECKER) || service.answers, system: o.system, prompt: o.prompt, maxSearches: o.maxSearches ?? 1, domains: o.domains });
  await (await getDb()).insert(schema.aiCalls).values({ workspaceId: o.workspaceId, task, model: a.model, inputTokens: a.inputTokens, outputTokens: a.outputTokens, searches: a.searches });
  if (a.ended !== "complete" || !a.text.trim()) throw new AppError("unavailable", "The AI didn't answer this one. Try again.");
  return a;
}

/** The service that writes draws too when it can. Otherwise any other one with a key does. */
const artist = (): Service | undefined => { const mode = aiMode(), all: Service[] = Object.values(SERVICES); return mode === "demo" ? undefined : SERVICES[mode as "openai"].picture ? SERVICES[mode] : all.find((s) => s.picture && s.hasKey()); };
export const canDraw = () => Boolean(artist());
/** Draw one picture. */
export async function draw(workspaceId: string, prompt: string, shape: PictureShape): Promise<Buffer> {
  const service = artist();
  if (!service?.picture) throw new AppError("unavailable", "Making pictures needs an OpenAI key on the server.");
  await aiModel(workspaceId, "picture"); // refuses without a plan
  const a = await service.picture(prompt, shape);
  await (await getDb()).insert(schema.aiCalls).values({ workspaceId, task: "picture", model: a.model, inputTokens: a.inputTokens, outputTokens: a.outputTokens });
  return a.data;
}
