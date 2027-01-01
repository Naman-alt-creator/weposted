// The strategy a brand works from: made from its website, then put to use.
import { eq } from "drizzle-orm";
import { draftPlan, lookAround } from "@/ai/strategy";
import { getDb, schema } from "@/db";
import type { Plan } from "@/db/schema";
import { AppError } from "./errors";
import { hostOf } from "./links";
import { readSite } from "./source";
import { getBrand } from "./versions";
import { report } from "./trouble";

const [s, b, w] = [schema.strategies, schema.brandVoices, schema.workspaces];
export type StrategyRow = typeof s.$inferSelect;
export const missingStrategy = () => new AppError("not_found", "There's no strategy yet. Make one from your website first.");

export const findStrategy = async (workspaceId: string): Promise<StrategyRow | undefined> => (await (await getDb()).select().from(s).where(eq(s.workspaceId, workspaceId)))[0];

/** Draft a strategy from pages that were read, and keep it. It replaces the one before. */
export async function makeStrategy(workspaceId: string, source: string, found: Awaited<ReturnType<typeof readSite>>, say: (line: string) => Promise<unknown> = async () => {}): Promise<{ row: StrategyRow; name: string }> {
  const brand = await getBrand(workspaceId);
  // A wider look makes the strategy better, but it can do without.
  const elsewhere = await lookAround(brand, found.link, found.pages).catch(async (e) => { await report("first research", e); return []; });
  if (elsewhere.length) await say(`Searched the web and read ${elsewhere.length} ${elsewhere.length === 1 ? "page" : "pages"} about your market: ${[...new Set(elsewhere.map((e) => hostOf(e.url).replace(/^www\./, "")))].slice(0, 6).join("  ")}`);
  const { name, ...plan } = await draftPlan(brand, found.pages, elsewhere);
  const values = { source, link: found.link, pages: found.pages.map((p) => p.url).filter(Boolean), skipped: [], plan, approvedAt: null, createdAt: new Date(), updatedAt: new Date() };
  const [row] = await (await getDb()).insert(s).values({ workspaceId, ...values }).onConflictDoUpdate({ target: s.workspaceId, set: values }).returning();
  return { row, name };
}

/** Put a strategy to use: its description, audience and tone go in the brand voice, and every agent reads the rest. */
export async function applyStrategy(workspaceId: string): Promise<StrategyRow> {
  return (await getDb()).transaction(async (tx) => {
    const [row] = await tx.select().from(s).where(eq(s.workspaceId, workspaceId)).for("update");
    if (!row) throw missingStrategy();
    const { about, audience, tone } = row.plan;
    // An empty field means the pages didn't say, so it must not erase what the person wrote.
    const voice = Object.fromEntries(Object.entries({ about, audience, tone }).filter(([, x]) => x.trim()));
    await tx.update(b).set({ ...voice, ...(row.link ? { website: row.link } : {}), updatedAt: new Date() }).where(eq(b.workspaceId, workspaceId));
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
