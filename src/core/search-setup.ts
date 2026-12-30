// What the search agents know about a brand's website before they start.
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { websiteOf } from "./links";
import { getBrand } from "./versions";

const { searchSetups: setups } = schema;

export async function setupOf(workspaceId: string) {
  const db = await getDb();
  const [brand, [saved], [workspace]] = await Promise.all([getBrand(workspaceId), db.select().from(setups).where(eq(setups.workspaceId, workspaceId)), db.select({ name: schema.workspaces.name }).from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId))]);
  // Someone may have started from a profile on a network. That is not a site of theirs.
  const own = websiteOf(brand.website ?? "").link;
  return { brand, link: saved?.link || own, name: saved?.name || workspace.name, questions: saved?.questions ?? [], topics: saved?.topics ?? [], auto: saved?.auto ?? {}, rivals: saved?.rivals ?? [], words: saved?.words ?? [], asks: saved?.asks ?? [] };
}
export async function keep(workspaceId: string, change: Partial<Omit<typeof setups.$inferInsert, "workspaceId">>) {
  const set = { ...change, updatedAt: new Date() };
  await (await getDb()).insert(setups).values({ workspaceId, ...set }).onConflictDoUpdate({ target: setups.workspaceId, set });
}
