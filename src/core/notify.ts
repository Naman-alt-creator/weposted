import { getDb, schema } from "@/db";

export async function notify(workspaceId: string, n: { type: string; title: string; body?: string; versionId?: string; accountId?: string }) {
  const db = await getDb();
  await db.insert(schema.notifications).values({ workspaceId, ...n });
}
