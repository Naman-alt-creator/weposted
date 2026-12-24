import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { getDb, rowsOf, schema } from "@/db";
import { hasPlatform, platform } from "@/platforms";
import { sandboxFollowers, sandboxMetrics } from "@/platforms/sandbox";
import { freshAccount, sessionFor } from "./accounts";
import { enqueue, type Job } from "./jobs";
import { zoned } from "./time";

const HOUR = 3600_000;
/** When to look at a post's numbers, in hours after publishing. Few and spread out because some platforms charge per read. */
export const CHECKPOINTS = [1, 6, 24, 72, 168, 336, 672];

/** Queue a metrics read for each post that passed a checkpoint since its last read, and a daily follower count. */
export async function sweepMetrics() {
  const db = await getDb();
  const rows = rowsOf<{ id: string; workspace_id: string; platform: string; published_at: string; last: string | null }>(await db.execute(sql`
    SELECT v.id, v.workspace_id, v.platform, v.published_at, (SELECT max(captured_at) FROM metrics m WHERE m.version_id = v.id) AS last
    FROM versions v JOIN accounts a ON a.id = v.account_id AND a.status = 'active'
    WHERE v.status = 'published' AND v.external_id IS NOT NULL AND v.published_at > now() - interval '30 days'`));
  for (const v of rows) {
    if (!hasPlatform(v.platform) || !platform(v.platform).metrics.length) continue;
    const start = +new Date(v.published_at);
    const due = CHECKPOINTS.map((h) => start + h * HOUR).filter((t) => t <= Date.now()).pop();
    if (due && (!v.last || +new Date(v.last) < due)) await enqueue(v.workspace_id, "metrics", { versionId: v.id }, `metrics:${v.id}`);
  }
  const accounts = await db.select().from(schema.accounts).where(eq(schema.accounts.status, "active"));
  const day = new Date().toISOString().slice(0, 10);
  const counted = new Set((await db.select({ id: schema.followerCounts.accountId }).from(schema.followerCounts).where(eq(schema.followerCounts.day, day))).map((r) => r.id));
  for (const a of accounts) if (hasPlatform(a.platform) && platform(a.platform).tracksFollowers && !counted.has(a.id)) await enqueue(a.workspaceId, "followers", { accountId: a.id }, `followers:${a.id}`);
}

export async function runMetrics(job: Job) {
  const db = await getDb();
  const [v] = await db.select().from(schema.versions).where(eq(schema.versions.id, String(job.payload.versionId)));
  if (!v?.externalId || !v.accountId) return;
  const a = await freshAccount(v.accountId);
  const values = a.sandbox ? sandboxMetrics(v.externalId) : ((await platform(v.platform).fetchMetrics?.(sessionFor(a), v.externalId)) ?? {});
  // Recorded even when empty, so an unsupported read isn't repeated until the next checkpoint.
  await db.insert(schema.metrics).values({ workspaceId: v.workspaceId, versionId: v.id, ...values });
}

export async function runFollowers(job: Job) {
  const a = await freshAccount(String(job.payload.accountId));
  const followers = a.sandbox ? sandboxFollowers(a.id) : await platform(a.platform).fetchFollowers?.(sessionFor(a));
  if (followers === undefined) return;
  const db = await getDb();
  const day = new Date().toISOString().slice(0, 10);
  await db.insert(schema.followerCounts).values({ accountId: a.id, workspaceId: a.workspaceId, day, followers })
    .onConflictDoUpdate({ target: [schema.followerCounts.accountId, schema.followerCounts.day], set: { followers } });
}

type Numbers = { impressions: number | null; reach: number | null; likes: number | null; comments: number | null; shares: number | null; saves: number | null; clicks: number | null };
const NAMES = ["impressions", "reach", "likes", "comments", "shares", "saves", "clicks"] as const;
const add = (a: number | null, b: number | null) => (a === null && b === null ? null : (a ?? 0) + (b ?? 0));
const engagements = (m: Numbers) => add(add(m.likes, m.comments), add(m.shares, m.saves));
/** Engagement per view, or null where the platform doesn't report enough to say. */
const rate = (m: Numbers) => {
  const views = m.impressions ?? m.reach;
  const e = engagements(m);
  return views && e !== null ? Math.round((e / views) * 10_000) / 100 : null;
};
const none = (): Numbers => ({ impressions: null, reach: null, likes: null, comments: null, shares: null, saves: null, clicks: null });

/** Posts published since a date, each with its latest numbers. */
async function publishedWithMetrics(workspaceId: string, since: Date) {
  const db = await getDb();
  const versions = await db.select().from(schema.versions)
    .where(and(eq(schema.versions.workspaceId, workspaceId), eq(schema.versions.status, "published"), gte(schema.versions.publishedAt, since))).orderBy(desc(schema.versions.publishedAt));
  if (!versions.length) return [];
  const rows = await db.selectDistinctOn([schema.metrics.versionId]).from(schema.metrics)
    .where(inArray(schema.metrics.versionId, versions.map((v) => v.id))).orderBy(schema.metrics.versionId, desc(schema.metrics.capturedAt));
  const latest = new Map(rows.map((m) => [m.versionId, m]));
  return versions.filter((v) => hasPlatform(v.platform)).map((v) => {
    const m = latest.get(v.id);
    const numbers: Numbers = m ? { impressions: m.impressions, reach: m.reach, likes: m.likes, comments: m.comments, shares: m.shares, saves: m.saves, clicks: m.clicks } : none();
    return { v, numbers, measuredAt: m?.capturedAt ?? null };
  });
}

export async function overview(workspaceId: string, days: number) {
  const since = new Date(Date.now() - days * 24 * HOUR);
  const rows = await publishedWithMetrics(workspaceId, since);
  const sum = (list: typeof rows) => {
    const total = none();
    for (const r of list) for (const k of NAMES) total[k] = add(total[k], r.numbers[k]);
    return { posts: list.length, ...total, engagementRate: rate(total) };
  };
  const db = await getDb();
  const followers = await db.select().from(schema.followerCounts)
    .where(and(eq(schema.followerCounts.workspaceId, workspaceId), gte(schema.followerCounts.day, since.toISOString().slice(0, 10)))).orderBy(schema.followerCounts.day);
  const accounts = await db.select().from(schema.accounts).where(eq(schema.accounts.workspaceId, workspaceId));
  return {
    days,
    totals: sum(rows),
    platforms: [...new Set(rows.map((r) => r.v.platform))].map((id) => ({
      platform: id, name: platform(id).name, reports: platform(id).metrics, ...sum(rows.filter((r) => r.v.platform === id)),
    })),
    followers: accounts.flatMap((a) => {
      const series = followers.filter((f) => f.accountId === a.id).map((f) => ({ day: f.day, followers: f.followers }));
      return series.length ? [{ accountId: a.id, platform: a.platform, handle: a.handle, current: series.at(-1)!.followers, change: series.at(-1)!.followers - series[0].followers, series }] : [];
    }),
  };
}

export async function topPosts(workspaceId: string, o: { days: number; platform?: string; limit: number; sort: "engagements" | "impressions" | "engagementRate" | "recent" }) {
  const rows = (await publishedWithMetrics(workspaceId, new Date(Date.now() - o.days * 24 * HOUR))).filter((r) => !o.platform || r.v.platform === o.platform);
  const out = rows.map((r) => ({
    versionId: r.v.id, postId: r.v.postId, platform: r.v.platform, format: r.v.format, text: (r.v.content.title || r.v.content.text || r.v.content.parts[0] || "").slice(0, 200),
    url: r.v.externalUrl, publishedAt: r.v.publishedAt, measuredAt: r.measuredAt, ...r.numbers, engagements: engagements(r.numbers), engagementRate: rate(r.numbers),
  }));
  if (o.sort !== "recent") out.sort((a, b) => (b[o.sort as "engagements"] ?? -1) - (a[o.sort as "engagements"] ?? -1));
  return out.slice(0, o.limit);
}

/** Below this many measured posts, a "best time" would be noise. */
export const MIN_POSTS_FOR_TIMES = 20;

/** Suggested posting times, compared fairly by engagement rate. Says so when there isn't enough data. */
export async function bestTimes(workspaceId: string, platformId: string, tz: string) {
  const rows = (await publishedWithMetrics(workspaceId, new Date(Date.now() - 180 * 24 * HOUR)))
    // Numbers from the first day aren't comparable with older posts.
    .filter((r) => r.v.platform === platformId && r.measuredAt && +r.measuredAt - +r.v.publishedAt! >= 23 * HOUR && rate(r.numbers) !== null);
  if (rows.length < MIN_POSTS_FOR_TIMES) {
    return { platform: platformId, enoughData: false, measuredPosts: rows.length, neededPosts: MIN_POSTS_FOR_TIMES, times: [] };
  }
  const average = rows.reduce((n, r) => n + rate(r.numbers)!, 0) / rows.length;
  const groups = new Map<string, number[]>();
  for (const r of rows) {
    const z = zoned(r.v.publishedAt!, tz);
    const key = `${z.weekday}|${String(z.hour).padStart(2, "0")}:00`;
    groups.set(key, [...(groups.get(key) ?? []), rate(r.numbers)!]);
  }
  const times = [...groups].filter(([, g]) => g.length >= 2).map(([key, g]) => {
    const [weekday, time] = key.split("|");
    // Pull small groups toward the average so one lucky post doesn't win.
    const score = (g.reduce((a, b) => a + b, 0) + average * 3) / (g.length + 3);
    return { weekday: Number(weekday), time, posts: g.length, engagementRate: Math.round(score * 100) / 100 };
  }).filter((t) => t.engagementRate > average).sort((a, b) => b.engagementRate - a.engagementRate).slice(0, 5);
  return { platform: platformId, enoughData: times.length > 0, measuredPosts: rows.length, neededPosts: MIN_POSTS_FOR_TIMES, times };
}
