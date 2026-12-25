import { beforeAll, expect, it, vi } from "vitest";
import { getDb } from "@/db";
import { drain, nextDue, planWake, TOPIC, wake } from "@/worker/serverless";
import { sql } from "drizzle-orm";
import { ok, person } from "./helpers";

let web: Awaited<ReturnType<typeof person>>["web"];
beforeAll(async () => {
  ({ web } = await person("host"));
  ok(await web("POST", "/accounts/sandbox", { platform: "threads" }));
});

const scheduleIn = async (ms: number) => {
  const post = ok(await web("POST", "/posts", { body: "We close on Mondays." }));
  ok(await web("POST", `/posts/${post.id}/adapt`, { platforms: ["threads"] }));
  ok(await web("POST", `/posts/${post.id}/schedule`, { mode: "at", at: new Date(Date.now() + ms).toISOString() }));
  return post.id as string;
};
const status = async (id: string) => ok(await web("GET", `/posts/${id}`)).versions[0].status;

it("asks to be woken when the next post is due, and publishes it then", async () => {
  const send = vi.fn(async () => {});
  await planWake(send);
  expect(send).not.toHaveBeenCalled(); // nothing is waiting

  const later = await scheduleIn(3 * 86400_000);
  await planWake(send);
  expect(send).not.toHaveBeenCalled(); // too far away: the regular schedule finds it

  const soon = await scheduleIn(3600_000);
  await planWake(send);
  const [topic, , options] = send.mock.calls[0] as unknown as [string, unknown, { delaySeconds: number; retentionSeconds: number }];
  expect(topic).toBe(TOPIC);
  expect(options.delaySeconds).toBeGreaterThan(3590);
  expect(options.delaySeconds).toBeLessThanOrEqual(3601);
  expect(options.retentionSeconds).toBeGreaterThan(options.delaySeconds);

  await drain();
  expect(await status(soon)).toBe("scheduled");
  await (await getDb()).execute(sql`UPDATE versions SET scheduled_at = now() - interval '1 second' WHERE scheduled_at < now() + interval '2 hours'`);
  await Promise.all([drain(), drain()]); // two wake-ups at once
  expect(await status(soon)).toBe("published");
  expect(await status(later)).toBe("scheduled");
  expect(+(await nextDue())!).toBeGreaterThan(Date.now() + 2 * 86400_000);
});

it("wakes for a job whose server stopped", async () => {
  const db = await getDb();
  await db.execute(sql`UPDATE jobs SET status = 'running', locked_at = now() - interval '6 minutes' WHERE id = (SELECT id FROM jobs LIMIT 1)`);
  expect(+(await nextDue())!).toBeLessThan(Date.now());
  const send = vi.fn(async () => {});
  await planWake(send);
  expect(send).toHaveBeenCalledWith(TOPIC, {}, expect.objectContaining({ delaySeconds: 1 }));
});

it("sends wake-ups to whichever version is live, not back to this one", async () => {
  const made: unknown[] = [];
  const send = vi.fn(async () => {});
  vi.doMock("@vercel/queue", () => ({ Queue: class { send = send; constructor(o: unknown) { made.push(o); } } }));
  await scheduleIn(3600_000);
  await wake();
  expect(made).toEqual([{ routing: "follow" }]);
  expect(send).toHaveBeenCalledOnce();
  vi.doUnmock("@vercel/queue");
});

it("leaves work it doesn't know to a version that does", async () => {
  const db = await getDb();
  await db.execute(sql`INSERT INTO jobs (id, workspace_id, type, payload) SELECT 'later', id, 'from_the_future', '{}' FROM workspaces LIMIT 1`);
  await drain();
  const [job] = ((await db.execute(sql`SELECT status, attempts FROM jobs WHERE id = 'later'`)) as unknown as { rows: unknown[] }).rows;
  expect(job).toEqual({ status: "queued", attempts: 0 });
});
