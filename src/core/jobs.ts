import { sql } from "drizzle-orm";
import { getDb, rowsOf, schema, type DB } from "@/db";
import { StillProcessing, PlatformError } from "./errors";

export type JobType = "publish" | "metrics" | "followers" | "refresh_token" | "plan_week" | "write_post" | "learn" | "agent_run" | "write_ahead" | "site_step" | "releases";
export type Job = { id: string; workspace_id: string; type: JobType; payload: Record<string, unknown>; attempts: number };
export const MAX_ATTEMPTS = 4;

/** Queue a job. With a dedupe key, nothing happens if the same job is already waiting or running. */
export async function enqueue(workspaceId: string, type: JobType, payload: Record<string, unknown>, dedupeKey?: string, tx?: DB) {
  const db = tx ?? (await getDb());
  await db.insert(schema.jobs).values({ workspaceId, type, payload, dedupeKey }).onConflictDoNothing();
}

/** Take the next due job of these types, publishing before writing, which can wait. Types this version doesn't know wait for one that does. SKIP LOCKED lets several workers share one queue safely. */
export async function claimJob(types: string[]): Promise<Job | null> {
  const db = await getDb();
  // Workers refresh locked_at every minute, so a job untouched for 5 minutes belongs to a dead worker.
  await db.execute(sql`UPDATE jobs SET status = 'queued', locked_at = NULL WHERE status = 'running' AND locked_at < now() - interval '5 minutes'`);
  const rows = rowsOf<Job>(
    await db.execute(sql`
      UPDATE jobs SET status = 'running', locked_at = now(), attempts = attempts + 1
      WHERE id = (SELECT id FROM jobs WHERE status = 'queued' AND run_at <= now() AND type IN (${sql.join(types.map((t) => sql`${t}`), sql`, `)}) ORDER BY type IN ('plan_week', 'write_post', 'learn', 'agent_run', 'write_ahead', 'site_step', 'releases'), run_at LIMIT 1 FOR UPDATE SKIP LOCKED)
      RETURNING id, workspace_id, type, payload, attempts`),
  );
  return rows[0] ?? null;
}

export async function heartbeat(jobId: string) {
  await (await getDb()).execute(sql`UPDATE jobs SET locked_at = now() WHERE id = ${jobId} AND status = 'running'`);
}

export const canRetry = (job: Job, e: unknown) =>
  job.attempts < MAX_ATTEMPTS && !(e instanceof PlatformError && ["auth", "invalid", "uncertain"].includes(e.kind));

export async function finishJob(job: Job, error?: unknown) {
  const db = await getDb();
  if (!error) {
    await db.execute(sql`UPDATE jobs SET status = 'done', locked_at = NULL, last_error = NULL WHERE id = ${job.id}`);
    return;
  }
  const waiting = error instanceof StillProcessing;
  const message = (error instanceof Error ? error.message : String(error)).slice(0, 2000);
  const status = waiting || canRetry(job, error) ? "queued" : "failed";
  const backoff = 30 * 4 ** (job.attempts - 1); // 30s, 2min, 8min
  const seconds = waiting ? error.delayMs / 1000 : Math.max(backoff, error instanceof PlatformError ? (error.retryAfterMs ?? 0) / 1000 : 0);
  await db.execute(sql`
    UPDATE jobs SET status = ${status}, locked_at = NULL, last_error = ${message}, attempts = attempts - ${waiting ? 1 : 0},
      run_at = now() + make_interval(secs => ${seconds})
    WHERE id = ${job.id}`);
}
