import { and, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { getDb, rowsOf, schema } from "@/db";
import { hasPlatform, platform } from "@/platforms";
import { sandboxFollowers, sandboxMetrics } from "@/platforms/sandbox";
import { freshAccount, sessionFor } from "./accounts";
import { enqueue, type Job } from "./jobs";
import { billingOn, ownApp } from "./plans";
import { zoned, type Slot } from "./time";

const HOUR = 3600_000;
/** When to look at a post's numbers, in hours after publishing. Few and spread out because some platforms charge per read. */
export const CHECKPOINTS = [1, 6, 24, 72, 168, 336, 672];
/** On a server with paying customers, for a network that charges us for each read: once, after three days, when most of what a post gets has come in. */
export const PAID_CHECKPOINTS = [72];
const paidByUs = (a: { platform: string; app: string | null }) => billingOn() && hasPlatform(a.platform) && Boolean(platform(a.platform).charges) && !ownApp(a);

/** Queue a metrics read for each post that passed a checkpoint since its last read, and a daily follower count. */
export async function sweepMetrics() {
  const db = await getDb();
  const rows = rowsOf<{ id: string; workspace_id: string; platform: string; app: string | null; published_at: string; last: string | null }>(await db.execute(sql`
    SELECT v.id, v.workspace_id, v.platform, a.app, v.published_at, (SELECT max(captured_at) FROM metrics m WHERE m.version_id = v.id) AS last
    FROM versions v JOIN accounts a ON a.id = v.account_id AND a.status = 'active'
    WHERE v.status = 'published' AND v.external_id IS NOT NULL AND v.published_at > now() - interval '30 days'`));
  for (const v of rows) {
    if (!hasPlatform(v.platform) || !platform(v.platform).metrics.length) continue;
    const start = +new Date(v.published_at);
    const due = (paidByUs(v) ? PAID_CHECKPOINTS : CHECKPOINTS).map((h) => start + h * HOUR).filter((t) => t <= Date.now()).pop();
    if (due && (!v.last || +new Date(v.last) < due)) await enqueue(v.workspace_id, "metrics", { versionId: v.id }, `metrics:${v.id}`);
  }
  const accounts = await db.select().from(schema.accounts).where(eq(schema.accounts.status, "active"));
  const day = new Date().toISOString().slice(0, 10);
  const counted = new Set((await db.select({ id: schema.followerCounts.accountId }).from(schema.followerCounts).where(eq(schema.followerCounts.day, day))).map((r) => r.id));
  const monday = new Date().getUTCDay() === 1;
  for (const a of accounts) if (hasPlatform(a.platform) && platform(a.platform).tracksFollowers && !counted.has(a.id) && (monday || !paidByUs(a))) await enqueue(a.workspaceId, "followers", { accountId: a.id }, `followers:${a.id}`);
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

/** Posts published since a date, each with its latest numbers, or the latest as of a moment. */
export async function publishedWithMetrics(workspaceId: string, since: Date, until?: Date, asOf?: Date) {
  const db = await getDb();
  const versions = await db.select().from(schema.versions)
    .where(and(eq(schema.versions.workspaceId, workspaceId), eq(schema.versions.status, "published"), gte(schema.versions.publishedAt, since), until ? lt(schema.versions.publishedAt, until) : undefined)).orderBy(desc(schema.versions.publishedAt));
  if (!versions.length) return [];
  const rows = await db.selectDistinctOn([schema.metrics.versionId]).from(schema.metrics)
    .where(and(inArray(schema.metrics.versionId, versions.map((v) => v.id)), asOf ? lt(schema.metrics.capturedAt, asOf) : undefined)).orderBy(schema.metrics.versionId, desc(schema.metrics.capturedAt));
  const latest = new Map(rows.map((m) => [m.versionId, m]));
  return versions.filter((v) => hasPlatform(v.platform)).map((v) => {
    const m = latest.get(v.id);
    const numbers: Numbers = m ? { impressions: m.impressions, reach: m.reach, likes: m.likes, comments: m.comments, shares: m.shares, saves: m.saves, clicks: m.clicks } : none();
    return { v, numbers, measuredAt: m?.capturedAt ?? null };
  });
}

type Row = Awaited<ReturnType<typeof publishedWithMetrics>>[number];
/** Everything the posts got together. Null where no platform reported it. */
export function totalsOf(list: Row[]) {
  const total = none();
  for (const r of list) for (const k of NAMES) total[k] = add(total[k], r.numbers[k]);
  return { posts: list.length, ...total, engagementRate: rate(total) };
}

const dayIn = (at: Date, tz: string) => { const z = zoned(at, tz); return `${z.year}-${String(z.month).padStart(2, "0")}-${String(z.day).padStart(2, "0")}`; };

/** New views per day. Each reading is a running total, so a day gets the difference since the reading before it. */
async function viewsPerDay(workspaceId: string, days: number, tz: string, platformId?: string) {
  const db = await getDb();
  const since = new Date(Date.now() - days * 24 * HOUR);
  const m = schema.metrics;
  // Readings stop 28 days after publishing, so older posts can't add anything.
  const rows = await db.select({ id: m.versionId, at: m.capturedAt, views: sql<number | null>`coalesce(${m.impressions}, ${m.reach})` }).from(m)
    .innerJoin(schema.versions, eq(schema.versions.id, m.versionId))
    .where(and(eq(m.workspaceId, workspaceId), gte(schema.versions.publishedAt, new Date(+since - 30 * 24 * HOUR)), platformId ? eq(schema.versions.platform, platformId) : undefined)).orderBy(m.capturedAt);
  const perDay = new Map<string, number>();
  for (let t = +since + 24 * HOUR; t <= Date.now(); t += 24 * HOUR) perDay.set(dayIn(new Date(t), tz), 0);
  perDay.set(dayIn(new Date(), tz), 0);
  const last = new Map<string, number>();
  let known = false;
  for (const r of rows) {
    if (r.views === null) continue;
    const gained = Math.max(0, r.views - (last.get(r.id) ?? 0));
    last.set(r.id, Math.max(r.views, last.get(r.id) ?? 0));
    const day = dayIn(r.at, tz);
    if (perDay.has(day)) { perDay.set(day, perDay.get(day)! + gained); known = true; }
  }
  return known ? [...perDay].map(([day, views]) => ({ day, views })) : [];
}

export const BANDS = ["Early", "Morning", "Midday", "Evening"] as const;
const band = (hour: number) => (hour < 9 ? 0 : hour < 12 ? 1 : hour < 17 ? 2 : 3);

/** Posts with at least a day of numbers. `score` compares each with its platform's average, so platforms can be mixed: 1 is an average post. */
async function scoredPosts(workspaceId: string, platformId?: string) {
  const rows = (await publishedWithMetrics(workspaceId, new Date(Date.now() - 180 * 24 * HOUR)))
    .filter((r) => (!platformId || r.v.platform === platformId) && r.measuredAt && +r.measuredAt - +r.v.publishedAt! >= 23 * HOUR && rate(r.numbers) !== null);
  const average = new Map([...new Set(rows.map((r) => r.v.platform))].map((p) => { const mine = rows.filter((r) => r.v.platform === p); return [p, mine.reduce((n, r) => n + rate(r.numbers)!, 0) / mine.length]; }));
  return rows.map((r) => ({ ...r, score: rate(r.numbers)! / (average.get(r.v.platform) || 1) }));
}
/** A group's score. Small groups are pulled toward the average so one lucky post doesn't win. */
const pulled = (g: number[]) => Math.round(((g.reduce((a, x) => a + x, 0) + 3) / (g.length + 3)) * 100) / 100;

export const MIN_POSTS_FOR_TOPICS = 10;
/** How each topic does against the average post. A topic needs three measured posts to be judged. */
export async function topicResults(workspaceId: string) {
  const rows = await scoredPosts(workspaceId);
  const enoughData = rows.length >= MIN_POSTS_FOR_TOPICS;
  const ids = [...new Set(rows.map((r) => r.v.postId))];
  const posts = enoughData ? await (await getDb()).select({ id: schema.posts.id, topic: schema.posts.pillar }).from(schema.posts).where(inArray(schema.posts.id, ids)) : [];
  const groups = new Map<string, number[]>();
  for (const r of rows) {
    const topic = posts.find((p) => p.id === r.v.postId)?.topic;
    if (topic) groups.set(topic, [...(groups.get(topic) ?? []), r.score]);
  }
  const topics = [...groups].filter(([, g]) => g.length >= 3).map(([topic, g]) => ({ topic, posts: g.length, score: pulled(g) })).sort((a, b) => b.score - a.score);
  return { enoughData: enoughData && topics.length > 1, measuredPosts: rows.length, neededPosts: MIN_POSTS_FOR_TOPICS, topics };
}

/** Times that did better than average across all channels, best first. Empty until there is enough to go on. */
export async function provenTimes(workspaceId: string, tz: string): Promise<Slot[]> {
  const rows = await scoredPosts(workspaceId);
  if (rows.length < MIN_POSTS_FOR_TIMES) return [];
  const groups = new Map<string, number[]>();
  for (const r of rows) {
    const z = zoned(r.v.publishedAt!, tz);
    const key = `${z.weekday}|${String(z.hour).padStart(2, "0")}:00`;
    groups.set(key, [...(groups.get(key) ?? []), r.score]);
  }
  return [...groups].filter(([, g]) => g.length >= 2 && pulled(g) > 1).sort((a, b) => pulled(b[1]) - pulled(a[1])).map(([key]) => { const [weekday, time] = key.split("|"); return { weekday: Number(weekday), time }; });
}

/** How each part of the week does. */
async function bestGrid(workspaceId: string, tz: string, platformId?: string) {
  const rows = await scoredPosts(workspaceId, platformId);
  const cells = new Map<string, number[]>();
  for (const r of rows) {
    const z = zoned(r.v.publishedAt!, tz);
    const key = `${z.weekday}|${band(z.hour)}`;
    cells.set(key, [...(cells.get(key) ?? []), r.score]);
  }
  const scored = [...cells].map(([key, g]) => { const [weekday, b] = key.split("|").map(Number); return { weekday, band: b, posts: g.length, score: pulled(g) }; });
  const enoughData = rows.length >= MIN_POSTS_FOR_TIMES;
  const best = scored.filter((c) => c.posts >= 2 && c.score > 1).sort((a, b) => b.score - a.score)[0];
  return { enoughData, measuredPosts: rows.length, neededPosts: MIN_POSTS_FOR_TIMES, cells: enoughData ? scored : [], best: enoughData ? (best ?? null) : null };
}

export async function overview(workspaceId: string, days: number, tz: string, platformId?: string) {
  const since = new Date(Date.now() - days * 24 * HOUR);
  const mine = (list: Awaited<ReturnType<typeof publishedWithMetrics>>) => list.filter((r) => !platformId || r.v.platform === platformId);
  const rows = mine(await publishedWithMetrics(workspaceId, since));
  const before = mine(await publishedWithMetrics(workspaceId, new Date(+since - days * 24 * HOUR), since));
  const db = await getDb();
  const followers = await db.select().from(schema.followerCounts)
    .where(and(eq(schema.followerCounts.workspaceId, workspaceId), gte(schema.followerCounts.day, since.toISOString().slice(0, 10)))).orderBy(schema.followerCounts.day);
  const accounts = await db.select().from(schema.accounts).where(and(eq(schema.accounts.workspaceId, workspaceId), platformId ? eq(schema.accounts.platform, platformId) : undefined));
  const [{ failed }] = await db.select({ failed: sql<number>`count(DISTINCT ${schema.publishAttempts.versionId})::int` }).from(schema.publishAttempts).innerJoin(schema.versions, eq(schema.versions.id, schema.publishAttempts.versionId))
    .where(and(eq(schema.publishAttempts.workspaceId, workspaceId), eq(schema.publishAttempts.outcome, "failed"), gte(schema.publishAttempts.createdAt, since), platformId ? eq(schema.versions.platform, platformId) : undefined));
  return {
    days,
    totals: { ...totalsOf(rows), failed },
    /** The same totals for the period before, or null when nothing was published then. */
    previous: before.length ? totalsOf(before) : null,
    perDay: await viewsPerDay(workspaceId, days, tz, platformId),
    times: await bestGrid(workspaceId, tz, platformId),
    topics: await topicResults(workspaceId),
    platforms: [...new Set(rows.map((r) => r.v.platform))].map((id) => ({
      platform: id, name: platform(id).name, reports: platform(id).metrics, ...totalsOf(rows.filter((r) => r.v.platform === id)),
    })),
    followers: accounts.flatMap((a) => {
      const series = followers.filter((f) => f.accountId === a.id).map((f) => ({ day: f.day, followers: f.followers }));
      return series.length ? [{ accountId: a.id, platform: a.platform, handle: a.handle, current: series.at(-1)!.followers, change: series.at(-1)!.followers - series[0].followers, series }] : [];
    }),
  };
}

export const postResult = (r: Row) => ({
  versionId: r.v.id, postId: r.v.postId, platform: r.v.platform, format: r.v.format, text: (r.v.content.title || r.v.content.text || r.v.content.parts[0] || "").slice(0, 200),
  url: r.v.externalUrl, publishedAt: r.v.publishedAt, measuredAt: r.measuredAt, ...r.numbers, engagements: engagements(r.numbers), engagementRate: rate(r.numbers),
});

export async function topPosts(workspaceId: string, o: { days: number; platform?: string; limit: number; sort: "engagements" | "impressions" | "engagementRate" | "recent" }) {
  const rows = (await publishedWithMetrics(workspaceId, new Date(Date.now() - o.days * 24 * HOUR))).filter((r) => !o.platform || r.v.platform === o.platform);
  const out = rows.map(postResult);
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
