import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { adapt, eachLimited } from "@/ai/writer";
import { getDb, schema } from "@/db";
import { formatOf, hasPlatform, platform } from "@/platforms";
import type { MediaKind } from "@/platforms/types";
import { defaultAccount } from "./accounts";
import { AppError } from "./errors";
import { loadMedia } from "./media";
import { takeDraft, withoutLinks } from "./plans";
import { formatForMedia, getBrand, getPost, present, sourceHash, type PostRow } from "./versions";
import { report } from "./trouble";

const v = schema.versions;

/** The account a version should go to: the one asked for, or the platform's first. */
export async function pickAccount(workspaceId: string, platformId: string, accountId?: string | null) {
  if (!accountId) return (await defaultAccount(workspaceId, platformId))?.id ?? null;
  const [a] = await (await getDb()).select().from(schema.accounts).where(and(eq(schema.accounts.id, accountId), eq(schema.accounts.workspaceId, workspaceId), ne(schema.accounts.status, "disconnected")));
  if (!a) throw new AppError("not_found", "WePosted can\'t find that account. It may have been deleted.");
  if (a.platform !== platformId) throw new AppError("invalid", `That account is on ${platform(a.platform).name}, not ${platform(platformId).name}.`);
  return a.id;
}

/** What was chosen for the last post on this account, such as its board or category. Some choices must be made anew each time. */
export async function usualSettings(workspaceId: string, platformId: string, accountId: string | null): Promise<Record<string, unknown>> {
  const p = platform(platformId);
  if (!p.settings || !accountId) return {};
  const [last] = await (await getDb()).select({ settings: v.settings }).from(v)
    .where(and(eq(v.workspaceId, workspaceId), eq(v.accountId, accountId), ne(sql`${v.settings}::text`, "{}"))).orderBy(desc(v.updatedAt)).limit(1);
  return Object.fromEntries(Object.entries(last?.settings ?? {}).filter(([key]) => !p.askEachTime?.includes(key)));
}

/** The post's files that this format can carry, in their order. */
export function filesFor(platformId: string, format: string, media: { id: string; kind: MediaKind }[]) {
  const { kinds, max } = formatOf(platform(platformId), format).media;
  return media.filter((m) => kinds.includes(m.kind)).slice(0, max).map((m) => m.id);
}

/**
 * A change to the original reaches the drafts made from it: new or removed files everywhere they fit, and new words where a version is the person's own text.
 * Files someone chose for one version stay, and so does everything that was already approved.
 */
export async function followOriginal(workspaceId: string, before: PostRow, after: PostRow) {
  const filesChanged = before.mediaIds.join() !== after.mediaIds.join();
  if (!filesChanged && before.body === after.body && before.title === after.title) return;
  const db = await getDb();
  const rows = (await db.select().from(v).where(and(eq(v.postId, after.id), eq(v.workspaceId, workspaceId), eq(v.status, "draft")))).filter((row) => hasPlatform(row.platform));
  if (!rows.length) return;
  const ids = [...new Set([...before.mediaIds, ...after.mediaIds])];
  const known = ids.length ? await db.select({ id: schema.media.id, kind: schema.media.kind }).from(schema.media).where(and(eq(schema.media.workspaceId, workspaceId), inArray(schema.media.id, ids))) : [];
  const files = (of: string[]) => of.flatMap((id) => known.find((m) => m.id === id) ?? []);
  const old = files(before.mediaIds), now = files(after.mediaIds);
  for (const row of rows) {
    const p = platform(row.platform);
    let { format, mediaIds, content, sourceHash: hash } = row;
    if (filesChanged && row.mediaIds.join() === filesFor(p.id, row.format, old).join()) {
      const next = formatForMedia(p.id, now.map((m) => m.kind));
      if (row.format === formatForMedia(p.id, old.map((m) => m.kind)) && formatOf(p, next).body === formatOf(p, row.format).body) format = next;
      mediaIds = filesFor(p.id, format, now);
    }
    if (!row.written && !row.edited && row.content.text === before.body) {
      content = { ...row.content, text: after.body, title: row.content.title === before.title ? after.title : row.content.title };
      hash = sourceHash(after);
    }
    if (content === row.content && mediaIds.join() === row.mediaIds.join()) continue;
    await db.update(v).set({ format, mediaIds, content, sourceHash: hash, updatedAt: new Date() }).where(and(eq(v.id, row.id), eq(v.status, "draft"), eq(v.edited, row.edited)));
  }
}

/** The platforms with a connected account. */
export async function connectedPlatforms(workspaceId: string): Promise<string[]> {
  const accounts = await (await getDb()).select().from(schema.accounts).where(and(eq(schema.accounts.workspaceId, workspaceId), ne(schema.accounts.status, "disconnected")));
  return [...new Set(accounts.map((a) => a.platform).filter(hasPlatform))];
}

/** Write a version of a post for each platform, all at once. Reports what was skipped and what failed. */
export async function adaptPost(workspaceId: string, i: { id: string; platforms?: string[]; instruction?: string; overwrite: boolean; lean?: boolean }) {
  const db = await getDb();
  const post = await getPost(workspaceId, i.id);
  if (!post.body.trim()) throw new AppError("invalid", "Write something first.");
  const brand = await getBrand(workspaceId);
  const media = await loadMedia(workspaceId, post.mediaIds);
  let targets = [...new Set(i.platforms ?? [])];
  if (!targets.length) {
    targets = await connectedPlatforms(workspaceId);
    if (!targets.length) throw new AppError("invalid", "Choose a channel, or connect one first.");
  }
  targets.forEach(platform);
  const existing = await db.select().from(v).where(and(eq(v.postId, post.id), eq(v.workspaceId, workspaceId))).orderBy(v.createdAt);
  const skipped: { platform: string; reason: string }[] = [];
  const work = targets.flatMap((p) => {
    const mine = existing.filter((x) => x.platform === p);
    const replace = mine.find((x) => x.status === "draft" && (i.overwrite || !x.edited));
    if (!replace && mine.length) {
      const why = mine.some((x) => x.status === "draft") ? "You edited this version. Set overwrite to replace it." : `This version is already ${mine.at(-1)!.status.replace("_", " ")}.`;
      skipped.push({ platform: p, reason: why });
      return [];
    }
    return [{ p, replace }];
  });
  const written = new Set([...existing.filter((x) => x.written).map((x) => x.id), ...work.map((x, n) => x.replace?.id ?? `new-${n}`)]);
  const giveBack = work.length ? await takeDraft(workspaceId, { id: post.id, channels: written.size }) : null;
  const results = await eachLimited(work, 5, async ({ p, replace }) => {
    const a = await adapt(brand, { platform: p, original: post, media, instruction: i.instruction, lean: i.lean, noLinks: await withoutLinks(workspaceId, p) });
    const values = { format: a.format, content: a.content, written: a.content, learnedAt: null, notes: a.notes, mediaIds: filesFor(p, a.format, media), sourceHash: sourceHash(post), edited: false, updatedAt: new Date() };
    if (replace) {
      // Only replace the draft that was there when we started, in case the person edited it meanwhile.
      const [row] = await db.update(v).set(values).where(and(eq(v.id, replace.id), eq(v.status, "draft"), i.overwrite ? undefined : eq(v.edited, false))).returning();
      if (!row) throw new AppError("conflict", "This version changed while it was being written, so your changes were kept.");
      return row;
    }
    const accountId = await pickAccount(workspaceId, p);
    const [row] = await db.insert(v).values({ ...values, workspaceId, postId: post.id, platform: p, accountId, settings: await usualSettings(workspaceId, p, accountId) }).returning();
    return row;
  });
  if (giveBack && results.every((r) => r.status === "rejected")) await giveBack();
  for (const r of results) if (r.status === "rejected" && !(r.reason instanceof AppError)) await report("channel versions", r.reason);
  const failed = results.flatMap((r, n) => {
    if (r.status === "fulfilled") return [];
    return [{ platform: work[n].p, reason: r.reason instanceof AppError ? r.reason.message : "Something went wrong. Try again." }];
  });
  return { versions: await present(workspaceId, results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []))), skipped, failed };
}
