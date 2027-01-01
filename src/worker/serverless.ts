// Background work on Vercel, where nothing runs between requests. After each change, WePosted does the work that is due,
// then asks Vercel Queues to wake it at the moment something else is. A schedule in vercel.json also wakes it every 15 minutes, in case a message is lost.
import { sql } from "drizzle-orm";
import { releaseDue } from "@/core/schedule";
import { getDb, rowsOf } from "@/db";
import { hourly, runNext } from "./loop";
import { report } from "@/core/trouble";

export const TOPIC = "weposted-wake";
const DAY = 86_400;

/** Release due posts and run jobs until none are left or time runs short. Several can run at once. */
export async function drain({ budgetMs = 150_000, concurrency = 3 } = {}) {
  const stop = Date.now() + budgetMs;
  await releaseDue();
  // One job can start others, so a worker with nothing to do waits while another is still busy.
  let busy = 0;
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (Date.now() < stop) {
      busy++;
      const did = await runNext().finally(() => { busy--; });
      if (did) continue;
      if (!busy) return;
      await new Promise((r) => setTimeout(r, 300));
    }
  }));
}

/** When the next post, job or check on an interrupted job is due. */
export async function nextDue(): Promise<Date | null> {
  const [row] = rowsOf<{ at: string | Date | null }>(await (await getDb()).execute(sql`
    SELECT min(at) AS at FROM (
      SELECT min(scheduled_at) AS at FROM versions WHERE status = 'scheduled'
      UNION ALL SELECT min(run_at) FROM jobs WHERE status = 'queued'
      UNION ALL SELECT min(locked_at) + interval '5 minutes 5 seconds' FROM jobs WHERE status = 'running') t`));
  return row?.at ? new Date(row.at) : null;
}

type Send = (topic: string, message: unknown, options: { delaySeconds: number; retentionSeconds: number; idempotencyKey: string }) => Promise<unknown>;

/** Ask to be woken when the next thing is due. Anything further away is picked up by the 15-minute schedule. */
export async function planWake(send: Send, now = Date.now()) {
  const at = await nextDue();
  if (!at) return;
  const delaySeconds = Math.max(1, Math.ceil((+at - now) / 1000));
  if (delaySeconds > DAY) return;
  // One message per second is enough, however many requests ask for it.
  await send(TOPIC, {}, { delaySeconds, retentionSeconds: delaySeconds + DAY, idempotencyKey: `wake-${Math.ceil(now / 1000) + delaySeconds}` });
}

/** Do what is due now, then plan the next wake-up. */
export async function wake({ sweep = false } = {}) {
  // By default a message returns to the deployment that sent it, so an old one would keep working with old code and old keys.
  const { Queue } = await import("@vercel/queue");
  const { send } = new Queue({ routing: "follow" });
  try {
    await drain(); // first, so nobody's post waits for the hourly work
    if (sweep) { await hourly(); await drain({ budgetMs: 60_000 }); }
  } finally {
    await planWake(send);
  }
}

/** Runs after a response is sent, so a failure here must not affect the request. The schedule retries it. */
export const wakeQuietly = () => wake().catch((e) => report("background work", e));
