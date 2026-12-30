import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { getDb, rowsOf, schema, type DB } from "@/db";
import { platform } from "@/platforms";
import { AppError } from "./errors";
import { enqueue } from "./jobs";
import { assertCanPublish } from "./plans";
import { progressForRetry } from "./progress";
import { upcomingSlots } from "./time";
import { assertReady, type VersionRow } from "./versions";

export type When = { mode: "now" } | { mode: "queue" } | { mode: "at"; at: Date };

async function nextSlot(tx: DB, workspaceId: string, platformId: string): Promise<Date> {
  // Lock the workspace so two requests can't take the same slot.
  const [ws] = await tx.select().from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId)).for("update");
  const slots = (await tx.select().from(schema.queueSlots).where(eq(schema.queueSlots.workspaceId, workspaceId))).filter((s) => !s.platform || s.platform === platformId);
  if (!slots.length) throw new AppError("invalid", `Your queue has no times for ${platform(platformId).name}. Add queue times first.`);
  const taken = await tx.select({ at: schema.versions.scheduledAt }).from(schema.versions)
    .where(and(eq(schema.versions.workspaceId, workspaceId), eq(schema.versions.platform, platformId), eq(schema.versions.status, "scheduled"), isNotNull(schema.versions.scheduledAt)));
  const used = new Set(taken.map((t) => +t.at!));
  for (const at of upcomingSlots(slots, ws.timezone, new Date())) if (!used.has(+at)) return at;
  throw new AppError("invalid", "Every queue time for the next six months is taken.");
}

/** Where a version stands, as the middle of a sentence about it. */
export const STANDS: Record<string, string> = { draft: "is still a draft", scheduled: "is approved", publishing: "is being published right now", published: "is already published", needs_action: "is waiting for you to publish it by hand", failed: "didn't go out" };

/** Schedule, queue or immediately publish one version. Calling it again on a scheduled version moves it. */
export async function scheduleVersion(v: VersionRow, when: When): Promise<VersionRow> {
  if (!["draft", "scheduled", "failed"].includes(v.status)) throw new AppError("conflict", `This version ${STANDS[v.status]}, so its time can't change.`);
  if (v.errorCode === "uncertain") throw new AppError("conflict", "This post may already be live. Check the platform, then mark it as published or try again.");
  if (when.mode === "at" && +when.at < Date.now() - 60_000) throw new AppError("invalid", "Choose a time in the future.");
  await assertReady(v.workspaceId, v);
  await assertCanPublish(v, when.mode === "at" ? when.at : new Date());
  const db = await getDb();
  return db.transaction(async (t) => {
    const tx = t as unknown as DB;
    const at = when.mode === "at" ? when.at : when.mode === "now" ? new Date() : await nextSlot(tx, v.workspaceId, v.platform);
    const [row] = await tx.update(schema.versions)
      .set({ status: when.mode === "now" ? "publishing" : "scheduled", scheduledAt: at, progress: progressForRetry(v.progress), errorCode: null, errorMessage: null, updatedAt: new Date() })
      // The updated_at check stops a version that changed since it was checked from being published.
      .where(and(eq(schema.versions.id, v.id), eq(schema.versions.status, v.status), sql`date_trunc('milliseconds', ${schema.versions.updatedAt}) = ${v.updatedAt.toISOString()}::timestamptz`))
      .returning();
    if (!row) throw new AppError("conflict", "This version just changed. Look at it again before approving it.");
    if (when.mode === "now") await enqueue(v.workspaceId, "publish", { versionId: v.id }, `publish:${v.id}`, tx);
    return row;
  });
}

export async function unschedule(v: VersionRow): Promise<VersionRow> {
  const db = await getDb();
  const [row] = await db.update(schema.versions).set({ status: "draft", scheduledAt: null, updatedAt: new Date() })
    .where(and(eq(schema.versions.id, v.id), inArray(schema.versions.status, ["scheduled", "needs_action"]))).returning();
  if (!row) throw new AppError("conflict", "Only approved versions that haven't gone out can move back to drafts.");
  return row;
}

/** Hand every due version to the publisher. Changing the row and queuing the job happen together or not at all. */
export async function releaseDue(): Promise<number> {
  const db = await getDb();
  return db.transaction(async (t) => {
    const tx = t as unknown as DB;
    const due = rowsOf<{ id: string; workspace_id: string }>(await tx.execute(sql`
      UPDATE versions SET status = 'publishing', updated_at = now()
      WHERE id IN (SELECT id FROM versions WHERE status = 'scheduled' AND scheduled_at <= now() ORDER BY scheduled_at LIMIT 50 FOR UPDATE SKIP LOCKED)
      RETURNING id, workspace_id`));
    // Also pick up anything left "publishing" without a job behind it, so nothing can get stuck.
    due.push(...rowsOf<{ id: string; workspace_id: string }>(await tx.execute(sql`
      SELECT id, workspace_id FROM versions v WHERE status = 'publishing' AND updated_at < now() - interval '1 minute'
        AND NOT EXISTS (SELECT 1 FROM jobs j WHERE j.dedupe_key = 'publish:' || v.id AND j.status IN ('queued', 'running'))`)));
    for (const v of due) await enqueue(v.workspace_id, "publish", { versionId: v.id }, `publish:${v.id}`, tx);
    return due.length;
  });
}
