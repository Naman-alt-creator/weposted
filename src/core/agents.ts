// Every channel has an agent: what WePosted knows about that platform, plus what the person told it, applied to everything written for it.
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { hasPlatform, platform } from "@/platforms";
import { topPosts } from "./analytics";
import { AppError } from "./errors";
import { present } from "./versions";

const [a, b, v] = [schema.accounts, schema.brandVoices, schema.versions];
export const agentName = (platformId: string) => `${platform(platformId).name} agent`;
/** How long the person's own rules for one channel may be. */
export const MAX_RULES = 1000;

const rulesOf = async (workspaceId: string) => (await (await getDb()).select({ rules: b.channelRules }).from(b).where(eq(b.workspaceId, workspaceId)))[0]?.rules ?? {};
const accountsOf = async (workspaceId: string) => (await (await getDb()).select().from(a).where(and(eq(a.workspaceId, workspaceId), ne(a.status, "disconnected"))).orderBy(asc(a.createdAt), asc(a.id))).filter((x) => hasPlatform(x.platform));
const shown = (x: typeof a.$inferSelect) => ({ id: x.id, handle: x.handle, name: x.name, avatar: x.avatar, status: x.status });

/** The agents at work: one for each platform with a connected account. */
export async function listAgents(workspaceId: string) {
  const [accounts, rules] = await Promise.all([accountsOf(workspaceId), rulesOf(workspaceId)]);
  return [...new Set(accounts.map((x) => x.platform))].map((id) => ({
    platform: id, platformName: platform(id).name, name: agentName(id), rules: rules[id] ?? "", accounts: accounts.filter((x) => x.platform === id).map(shown),
  }));
}

/** One agent with everything it works from. Platforms without an account have one too, ready for when it is connected. */
export async function getAgent(workspaceId: string, platformId: string) {
  const p = platform(platformId);
  const db = await getDb();
  const [accounts, rules, next, best] = await Promise.all([
    accountsOf(workspaceId), rulesOf(workspaceId),
    db.select().from(v).where(and(eq(v.workspaceId, workspaceId), eq(v.platform, p.id), eq(v.status, "scheduled"))).orderBy(asc(v.scheduledAt)).limit(5),
    topPosts(workspaceId, { days: 90, platform: p.id, limit: 3, sort: "engagements" }),
  ]);
  return {
    platform: p.id, platformName: p.name, name: agentName(p.id), rules: rules[p.id] ?? "", advice: p.advice ?? [], maxText: p.maxText, formats: p.formats.map((f) => f.name), publishing: p.publishing,
    accounts: accounts.filter((x) => x.platform === p.id).map(shown), upcoming: await present(workspaceId, next), best: best.filter((x) => x.engagements),
  };
}

/** Change one agent's rules and leave the others alone. `add` puts a line under the rules it has. */
export async function updateAgent(workspaceId: string, platformId: string, i: { rules?: string; add?: string }) {
  platform(platformId);
  await (await getDb()).transaction(async (tx) => {
    const [row] = await tx.select({ rules: b.channelRules }).from(b).where(eq(b.workspaceId, workspaceId)).for("update");
    const { [platformId]: had = "", ...others } = row.rules;
    const lines = (i.rules ?? had).trim().split("\n").filter((l) => l.trim());
    const add = i.add?.trim();
    if (add && !lines.some((l) => l.trim().toLowerCase() === add.toLowerCase())) lines.push(add);
    const next = lines.join("\n");
    if (next.length > MAX_RULES) throw new AppError("invalid", `Rules for one channel can be ${MAX_RULES} characters. Shorten them first.`);
    await tx.update(b).set({ channelRules: next ? { ...others, [platformId]: next } : others, updatedAt: sql`now()` }).where(eq(b.workspaceId, workspaceId));
  });
  return getAgent(workspaceId, platformId);
}
