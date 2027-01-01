// The agents that look after search and Reddit work by themselves, as often as the person wants. What they find waits to be read: nothing is posted or changed.
import { and, eq, gte, sql } from "drizzle-orm";
import { aiMode } from "@/ai/ask";
import { getDb, schema } from "@/db";
import type { Auto, AutoAgent } from "@/db/schema";
import { AppError } from "./errors";
import { enqueue, type Job } from "./jobs";
import { notify } from "./notify";
import { accessOf, up } from "./plans";
import { report } from "./trouble";

const s = schema.searchSetups;
const HOUR = 3600_000;
/** A little under the real time, so a run never slips to the next day. */
const EVERY = { day: 23 * HOUR, often: 55 * HOUR, week: 166 * HOUR, twice: 374 * HOUR, off: Infinity }; // twice: twice a month, and never a third time in a long one
export type Every = keyof typeof EVERY;
export const CHOICES: Record<AutoAgent, Every[]> = { seo: ["day", "week", "off"], aeo: ["twice", "off"], geo: ["twice", "off"], reddit: ["often", "week", "off"], writer: ["day", "often", "week", "off"], refresh: ["week", "off"], code: ["day", "week", "off"] };
/** How often each one works once it has been used by hand. The Writer waits to be asked, unless the site analysis started it. */
const FIRST: Record<AutoAgent, Every> = { seo: "day", aeo: "twice", geo: "twice", reddit: "week", writer: "off", refresh: "week", code: "day" };
const NAMES: Record<AutoAgent, string> = { seo: "SEO agent", aeo: "SEO agent", geo: "GEO agent", reddit: "Reddit agent", writer: "Writer agent", refresh: "Writer agent", code: "Coding agent" };

const put = async (workspaceId: string, agent: AutoAgent, change: { every?: Every; last?: string }) => {
  const first = { every: FIRST[agent] };
  await (await getDb()).insert(s).values({ workspaceId, auto: { [agent]: { ...first, ...change } } }).onConflictDoUpdate({
    target: s.workspaceId, set: { auto: sql`${s.auto} || jsonb_build_object(${agent}::text, ${JSON.stringify(first)}::jsonb || coalesce(${s.auto} -> ${agent}::text, '{}'::jsonb) || ${JSON.stringify(change)}::jsonb)` },
  });
};
/** Remember that an agent just worked, so it doesn't start again too soon. */
export const ran = (workspaceId: string, agent: AutoAgent) => put(workspaceId, agent, { last: new Date().toISOString() });
export async function setEvery(workspaceId: string, agent: AutoAgent, every: Every) {
  if (!CHOICES[agent].includes(every)) throw new AppError("invalid", `The ${NAMES[agent]} can work: ${CHOICES[agent].join(", ")}.`);
  const { plan } = await accessOf(workspaceId);
  if (agent === "refresh" && every !== "off" && plan && !plan.refresh) throw new AppError("plan", `${plan.name} doesn't update pages by itself.${up(plan)}`);
  const need = { day: 30, often: 13, week: 0, twice: 0, off: 0 }[every], has = agent === "reddit" ? plan?.extras.search : agent === "writer" ? plan?.extras.article : undefined;
  if (has !== undefined && has < need) throw new AppError("plan", `${plan!.name} includes ${has} ${agent === "writer" ? "articles" : "Reddit searches"} a month, enough for ${has >= 13 ? "three" : "one"} a week.${up(plan!)}`);
  await put(workspaceId, agent, { every });
}
/** Put an agent to work by itself, as often as the plan has room for. Whoever chose for themselves keeps their choice. */
export async function begin(workspaceId: string, agent: AutoAgent) {
  const [row] = await (await getDb()).select({ auto: s.auto }).from(s).where(eq(s.workspaceId, workspaceId));
  if (row?.auto[agent]) return;
  const { plan } = await accessOf(workspaceId), has = agent === "writer" ? plan?.extras.article : agent === "reddit" ? plan?.extras.search : undefined;
  const every = has === undefined ? FIRST[agent] : agent === "writer" && has >= 30 ? "day" : has >= 13 ? "often" : "week";
  // The Coding agent starts as soon as it has a repository, and updating pages as soon as there are numbers. The others are put to work by hand first.
  await put(workspaceId, agent, { every, ...(agent === "code" || agent === "refresh" ? {} : { last: new Date().toISOString() }) });
}
/** AI answers and the answers on their pages used to be checked every week. Someone who left it at that now gets twice a month. */
export const everyOf = (auto: Auto, agent: AutoAgent): Every => { const every = auto[agent]?.every ?? "off"; return (agent === "geo" || agent === "aeo") && every !== "off" ? "twice" : every; };

/** Start every agent whose turn it is. */
export async function sweepAgents(now = Date.now()): Promise<number> {
  const rows = await (await getDb()).select({ workspaceId: s.workspaceId, auto: s.auto }).from(s).where(sql`${s.auto} <> '{}'::jsonb`);
  let started = 0;
  for (const { workspaceId, auto } of rows) {
    const due = (Object.keys(auto) as AutoAgent[]).filter((a) => everyOf(auto, a) !== "off" && now - +new Date(auto[a]!.last ?? 0) >= EVERY[everyOf(auto, a)] && (a === "seo" || aiMode() !== "demo"));
    const { plan } = due.length ? await accessOf(workspaceId) : { plan: null };
    if (!plan) continue;
    for (const agent of due.filter((a) => a !== "refresh" || plan.refresh)) { await enqueue(workspaceId, "agent_run", { agent }, `agent:${workspaceId}:${agent}`); started++; }
  }
  return started;
}

/** The month's amount is used up, which isn't a failure. Said once a month, not on every turn that is left. */
async function usedUp(workspaceId: string, agent: AutoAgent, body: string) {
  const n = schema.notifications, title = `The ${NAMES[agent]} has done what your plan includes this month`;
  const [said] = await (await getDb()).select({ id: n.id }).from(n).where(and(eq(n.workspaceId, workspaceId), eq(n.type, `agent:${agent}`), eq(n.title, title), gte(n.createdAt, new Date(Date.now() - 27 * 24 * HOUR)))).limit(1);
  if (!said) await notify(workspaceId, { type: `agent:${agent}`, title, body });
}

/** One agent's turn. It says something only when there is something to read. */
export async function runAgent(job: Job) {
  const { workspace_id: workspaceId } = job;
  const agent = String(job.payload.agent) as AutoAgent;
  const [row] = await (await getDb()).select({ auto: s.auto }).from(s).where(eq(s.workspaceId, workspaceId));
  if (!row || everyOf(row.auto, agent) === "off") return; // switched off while it waited
  await ran(workspaceId, agent); // first, so a failure isn't paid for again every hour
  const tell = (title: string, body = "") => notify(workspaceId, { type: `agent:${agent}`, title, body });
  try {
    const found = await (await import("./search")).turn(workspaceId, agent);
    if (found) await tell(found.title, found.body);
  } catch (e) {
    if (e instanceof AppError && e.code === "plan") return usedUp(workspaceId, agent, e.message);
    if (!(e instanceof AppError)) await report(`${agent} agent`, e);
    await tell(`The ${NAMES[agent]} couldn't finish`, e instanceof AppError ? e.message : "Something went wrong. It tries again next time.");
  }
}
