// The strategy a brand works from: made from its website, then put to use.
import { eq } from "drizzle-orm";
import { draftPlan } from "@/ai/strategy";
import { getDb, schema } from "@/db";
import type { Plan } from "@/db/schema";
import { AppError } from "./errors";
import { readSite } from "./source";
import { getBrand } from "./versions";

const [s, b, w] = [schema.strategies, schema.brandVoices, schema.workspaces];
export type StrategyRow = typeof s.$inferSelect;
export const missingStrategy = () => new AppError("not_found", "There's no strategy yet. Make one from your website first.");

export const findStrategy = async (workspaceId: string): Promise<StrategyRow | undefined> => (await (await getDb()).select().from(s).where(eq(s.workspaceId, workspaceId)))[0];

/** Draft a strategy from pages that were read, and keep it. It replaces the one before. */
export async function makeStrategy(workspaceId: string, source: string, found: Awaited<ReturnType<typeof readSite>>): Promise<{ row: StrategyRow; name: string }> {
  const { name, ...plan } = await draftPlan(await getBrand(workspaceId), found.pages);
  const values = { source, link: found.link, pages: found.pages.map((p) => p.url).filter(Boolean), skipped: [], plan, approvedAt: null, createdAt: new Date(), updatedAt: new Date() };
  const [row] = await (await getDb()).insert(s).values({ workspaceId, ...values }).onConflictDoUpdate({ target: s.workspaceId, set: values }).returning();
  return { row, name };
}

/** Put a strategy to use: its description, audience and tone go in the brand voice, its topics in the content pillars, and every agent reads the rest. */
export async function applyStrategy(workspaceId: string): Promise<StrategyRow> {
  return (await getDb()).transaction(async (tx) => {
    const [row] = await tx.select().from(s).where(eq(s.workspaceId, workspaceId)).for("update");
    if (!row) throw missingStrategy();
    const { about, audience, tone, topics } = row.plan;
    // An empty field means the pages didn't say, so it must not erase what the person wrote.
    const voice = Object.fromEntries(Object.entries({ about, audience, tone }).filter(([, x]) => x.trim()));
    await tx.update(b).set({ ...voice, ...(row.link ? { website: row.link } : {}), updatedAt: new Date() }).where(eq(b.workspaceId, workspaceId));
    const [{ pillars }] = await tx.select().from(w).where(eq(w.id, workspaceId)).for("update");
    await tx.update(w).set({ pillars: [...new Set([...topics.map((t) => t.name), ...pillars])].slice(0, 20) }).where(eq(w.id, workspaceId));
    const [saved] = await tx.update(s).set({ approvedAt: new Date() }).where(eq(s.workspaceId, workspaceId)).returning();
    return saved;
  });
}

/** Add to the plan without asking for another yes: used for what the agents look up themselves. */
export async function addToPlan(workspaceId: string, more: Partial<Plan>) {
  await (await getDb()).transaction(async (tx) => {
    const [row] = await tx.select().from(s).where(eq(s.workspaceId, workspaceId)).for("update");
    if (row) await tx.update(s).set({ plan: { ...row.plan, ...more } }).where(eq(s.workspaceId, workspaceId));
  });
}
