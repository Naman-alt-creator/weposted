import { and, desc, eq, gte, ilike, inArray, lt, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { adapt, eachLimited, edit, EDIT_ACTIONS, generate, ideas, type EditAction } from "@/ai/writer";
import { defaultAccount } from "@/core/accounts";
import { bestTimes, overview, topPosts } from "@/core/analytics";
import { AppError } from "@/core/errors";
import { loadMedia, maxUploadBytes, saveMedia } from "@/core/media";
import { safeFetch } from "@/core/safe-fetch";
import { scheduleVersion, unschedule, type When } from "@/core/schedule";
import { isLink, readSource } from "@/core/source";
import { storage } from "@/core/storage";
import { fromZoned } from "@/core/time";
import { assertReady, EDITABLE, emptyContent, formatForMedia, getBrand, getPost, getVersion, present, sourceHash, validateShape, type VersionRow } from "@/core/versions";
import { getDb, schema } from "@/db";
import { formatOf, hasPlatform, platform } from "@/platforms";
import { op, type Context } from "./define";
import { getWorkspace } from "./workspace";

const id = z.string();
const mediaIds = z.array(z.string()).max(20);
const title = z.string().max(300);
const body = z.string().max(100_000);
const pillar = z.string().trim().max(60).describe("One of the workspace's content pillars");
const firstComment = z.string().max(2000).describe("Posted as a reply right after the post, on platforms where platforms.list says firstComment is true");
const v = schema.versions;

const folder = z.string().trim().max(60).describe("Folder name; empty for none");
const like = (q: string) => `%${q.replace(/[%_\\]/g, "\\$&")}%`;

const one = async (ctx: Context, row: VersionRow) => (await present(ctx.workspaceId, [row]))[0];

async function versionsOf(ctx: Context, postId: string) {
  const rows = await (await getDb()).select().from(v).where(and(eq(v.postId, postId), eq(v.workspaceId, ctx.workspaceId))).orderBy(v.createdAt);
  return present(ctx.workspaceId, rows);
}

/** "2027-01-05T09:00" means that time in the workspace's timezone; with Z or an offset it is exact. */
export function parseTime(input: string, timezone: string): Date {
  const local = input.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/);
  if (local) {
    const [y, mo, d, h, mi] = local.slice(1).map(Number);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= new Date(Date.UTC(y, mo, 0)).getUTCDate() && h < 24 && mi < 60) return fromZoned(y, mo, d, h, mi, timezone);
  } else if (/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:?\d{2})$/i.test(input) && !Number.isNaN(Date.parse(input))) return new Date(input);
  throw new AppError("invalid", `"${input}" isn't a time. Use a form like 2027-01-05T09:00.`);
}

/** The account a version should go to: the one asked for, or the platform's first. */
async function pickAccount(ctx: Context, platformId: string, accountId?: string | null) {
  if (!accountId) return (await defaultAccount(ctx.workspaceId, platformId))?.id ?? null;
  const [a] = await (await getDb()).select().from(schema.accounts).where(and(eq(schema.accounts.id, accountId), eq(schema.accounts.workspaceId, ctx.workspaceId), ne(schema.accounts.status, "disconnected")));
  if (!a) throw new AppError("not_found", "Account not found.");
  if (a.platform !== platformId) throw new AppError("invalid", `That account is on ${platform(a.platform).name}, not ${platform(platformId).name}.`);
  return a.id;
}

async function adaptPost(ctx: Context, i: { id: string; platforms?: string[]; instruction?: string; overwrite: boolean }) {
  const db = await getDb();
  const post = await getPost(ctx.workspaceId, i.id);
  if (!post.body.trim()) throw new AppError("invalid", "Write something first.");
  const brand = await getBrand(ctx.workspaceId);
  const media = await loadMedia(ctx.workspaceId, post.mediaIds);
  let targets = [...new Set(i.platforms ?? [])];
  if (!targets.length) {
    const accounts = await db.select().from(schema.accounts).where(and(eq(schema.accounts.workspaceId, ctx.workspaceId), ne(schema.accounts.status, "disconnected")));
    targets = [...new Set(accounts.map((a) => a.platform).filter(hasPlatform))];
    if (!targets.length) throw new AppError("invalid", "Choose platforms, or connect an account first.");
  }
  targets.forEach(platform);
  const existing = await db.select().from(v).where(and(eq(v.postId, post.id), eq(v.workspaceId, ctx.workspaceId))).orderBy(v.createdAt);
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
  const results = await eachLimited(work, 5, async ({ p, replace }) => {
    const a = await adapt(brand, { platform: p, original: post, media, instruction: i.instruction });
    const values = { format: a.format, content: a.content, notes: a.notes, mediaIds: post.mediaIds.slice(0, formatOf(platform(p), a.format).media.max), sourceHash: sourceHash(post), edited: false, updatedAt: new Date() };
    if (replace) {
      // Only replace the draft that was there when we started, in case the person edited it meanwhile.
      const [row] = await db.update(v).set(values).where(and(eq(v.id, replace.id), eq(v.status, "draft"), i.overwrite ? undefined : eq(v.edited, false))).returning();
      if (!row) throw new AppError("conflict", "This version changed while it was being written, so your changes were kept.");
      return row;
    }
    const [row] = await db.insert(v).values({ ...values, workspaceId: ctx.workspaceId, postId: post.id, platform: p, accountId: await pickAccount(ctx, p) }).returning();
    return row;
  });
  const failed = results.flatMap((r, n) => {
    if (r.status === "fulfilled") return [];
    if (!(r.reason instanceof AppError)) console.error("[adapt]", r.reason);
    return [{ platform: work[n].p, reason: r.reason instanceof AppError ? r.reason.message : "Something went wrong. Try again." }];
  });
  return { versions: await present(ctx.workspaceId, results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []))), skipped, failed };
}

export const contentOps = [
  // ---------- Writing help ----------
  op({
    name: "ai.generate", summary: "Write an original post in the brand voice from an idea or notes. Saves nothing: pass the result to posts.create.", scope: "write", method: "POST", path: "/ai/generate",
    input: z.object({ prompt: z.string().trim().min(3).max(20_000), length: z.enum(["short", "medium", "long"]).default("medium") }),
    run: async (ctx, i) => generate(await getBrand(ctx.workspaceId), i),
  }),
  op({
    name: "ai.ideas", summary: "Find up to 5 post ideas in what someone shipped or finished: release notes, a changelog, or a link to one. Each idea lists the lines it came from. To write one, pass its prompt to ai.generate. Saves nothing.", scope: "write", method: "POST", path: "/ai/ideas",
    input: z.object({ source: z.string().trim().min(3).max(20_000).describe("The notes themselves, or only a link: a changelog page, a public GitHub repository, release or file, or a feed") }),
    async run(ctx, i) {
      const page = isLink(i.source) ? await readSource(i.source) : null;
      return { link: page?.url ?? null, ideas: await ideas(await getBrand(ctx.workspaceId), page?.text ?? i.source) };
    },
  }),
  op({
    name: "ai.edit", summary: "Suggest changes to a text: rewrite, improve, shorten, expand, hook, hooks, grammar, captions, hashtags, or tone and custom with an instruction. Saves nothing.", scope: "write", method: "POST", path: "/ai/edit",
    input: z.object({ action: z.enum(Object.keys(EDIT_ACTIONS) as [EditAction, ...EditAction[]]), text: z.string().trim().min(1).max(50_000), instruction: z.string().max(2000).optional(), platform: z.string().optional() }),
    run: async (ctx, i) => ({ suggestions: await edit(await getBrand(ctx.workspaceId), i) }),
  }),

  // ---------- Posts: the originals ----------
  op({
    name: "posts.list", summary: "List posts, most recently changed first, each with the status of its versions.", scope: "read", method: "GET", path: "/posts",
    input: z.object({
      status: z.enum(["draft", "scheduled", "published", "failed", "needs_action"]).optional().describe("Posts with a version in this status. draft means nothing is scheduled or published yet"),
      search: z.string().max(200).optional(), limit: z.int().min(1).max(100).default(30), before: z.iso.datetime({ offset: true }).optional().describe("nextBefore from the previous page"),
    }),
    async run(ctx, i) {
      const p = schema.posts;
      const where: (SQL | undefined)[] = [eq(p.workspaceId, ctx.workspaceId)];
      if (i.before) where.push(lt(p.updatedAt, new Date(i.before)));
      if (i.search) { const q = like(i.search); where.push(or(ilike(p.title, q), ilike(p.body, q))); }
      if (i.status === "draft") where.push(sql`NOT EXISTS (SELECT 1 FROM versions x WHERE x.post_id = ${p.id} AND x.status <> 'draft')`);
      else if (i.status) where.push(sql`EXISTS (SELECT 1 FROM versions x WHERE x.post_id = ${p.id} AND x.status = ${i.status})`);
      const db = await getDb();
      const rows = await db.select().from(p).where(and(...where)).orderBy(desc(p.updatedAt)).limit(i.limit + 1);
      const page = rows.slice(0, i.limit);
      const all = page.length ? await db.select({ id: v.id, postId: v.postId, platform: v.platform, status: v.status, scheduledAt: v.scheduledAt }).from(v).where(inArray(v.postId, page.map((r) => r.id))) : [];
      return {
        posts: page.map((r) => ({ id: r.id, title: r.title, body: r.body.slice(0, 280), pillar: r.pillar, mediaIds: r.mediaIds, updatedAt: r.updatedAt, versions: all.filter((x) => x.postId === r.id).map(({ postId: _, ...x }) => x) })),
        nextBefore: rows.length > i.limit ? page.at(-1)!.updatedAt : null,
      };
    },
  }),
  op({
    name: "posts.get", summary: "Get a post and all its platform versions, with checks and preview data.", scope: "read", method: "GET", path: "/posts/{id}", input: z.object({ id }),
    async run(ctx, i) {
      const { workspaceId: _, ...post } = await getPost(ctx.workspaceId, i.id);
      const files = post.mediaIds.length ? await (await getDb()).select().from(schema.media).where(and(eq(schema.media.workspaceId, ctx.workspaceId), inArray(schema.media.id, post.mediaIds))) : [];
      return { ...post, media: post.mediaIds.flatMap((m) => files.filter((f) => f.id === m).map(showMedia)), versions: await versionsOf(ctx, i.id) };
    },
  }),
  op({
    name: "posts.create", summary: "Save an original post as a draft. Next, use posts.adapt to create a version for each platform.", scope: "write", method: "POST", path: "/posts",
    input: z.object({ title: title.default(""), body: body.default(""), mediaIds: mediaIds.default([]), pillar: pillar.default(""), firstComment: firstComment.default("") }),
    async run(ctx, i) {
      await loadMedia(ctx.workspaceId, i.mediaIds);
      const [{ workspaceId: _, ...post }] = await (await getDb()).insert(schema.posts).values({ ...i, workspaceId: ctx.workspaceId, createdBy: ctx.userId }).returning();
      return { ...post, versions: [] };
    },
  }),
  op({
    name: "posts.update", summary: "Change an original post. Existing versions don't change; they are marked outdated until adapted again.", scope: "write", method: "PATCH", path: "/posts/{id}",
    input: z.object({ id, title: title.optional(), body: body.optional(), mediaIds: mediaIds.optional(), pillar: pillar.optional(), firstComment: firstComment.optional() }),
    async run(ctx, { id, ...change }) {
      const before = await getPost(ctx.workspaceId, id);
      if (change.firstComment !== undefined && change.firstComment !== before.firstComment) {
        // The first comment goes out with every version, so it follows the same rules as changing a scheduled version.
        const waiting = (await (await getDb()).select().from(v).where(and(eq(v.postId, id), inArray(v.status, ["scheduled", "publishing"])))).filter((x) => hasPlatform(x.platform) && platform(x.platform).firstComment);
        if (waiting.length && !ctx.scopes.includes("publish")) throw new AppError("forbidden", "This post is scheduled. Changing its first comment needs the publish permission.");
        for (const x of waiting) {
          const p = platform(x.platform);
          if (p.measure(change.firstComment.trim()) > p.maxText) throw new AppError("invalid", `${p.name} allows ${p.maxText} characters in the first comment, and this post is scheduled there.`);
        }
      }
      if (change.mediaIds) await loadMedia(ctx.workspaceId, change.mediaIds);
      const [{ workspaceId: _, ...post }] = await (await getDb()).update(schema.posts).set({ ...change, updatedAt: new Date() }).where(eq(schema.posts.id, id)).returning();
      return { ...post, versions: await versionsOf(ctx, id) };
    },
  }),
  op({
    name: "posts.duplicate", summary: "Copy a post's original text and media into a new draft, to use it again.", scope: "write", method: "POST", path: "/posts/{id}/duplicate", input: z.object({ id }),
    async run(ctx, i) {
      const p = await getPost(ctx.workspaceId, i.id);
      const [{ workspaceId: _, ...post }] = await (await getDb()).insert(schema.posts).values({ workspaceId: ctx.workspaceId, createdBy: ctx.userId, title: p.title, body: p.body, mediaIds: p.mediaIds, pillar: p.pillar, firstComment: p.firstComment }).returning();
      return { ...post, versions: [] };
    },
  }),
  op({
    name: "posts.delete", summary: "Delete a post, its versions and their analytics from WePosted. Anything already published stays live on the platforms.", scope: "write", method: "DELETE", path: "/posts/{id}", destructive: true, input: z.object({ id }),
    async run(ctx, i) {
      await getPost(ctx.workspaceId, i.id);
      const rows = await (await getDb()).delete(schema.posts)
        .where(and(eq(schema.posts.id, i.id), sql`NOT EXISTS (SELECT 1 FROM versions x WHERE x.post_id = ${schema.posts.id} AND x.status = 'publishing')`)).returning({ id: schema.posts.id });
      if (!rows.length) throw new AppError("conflict", "Part of this post is being published right now. Try again in a moment.");
      return { deleted: true };
    },
  }),
  op({
    name: "posts.adapt", summary: "Smart crossposting: write a native version of a post for each platform. Uses connected platforms unless you name some. Never replaces versions a person edited unless overwrite is true.", scope: "write", method: "POST", path: "/posts/{id}/adapt",
    input: z.object({ id, platforms: z.array(z.string()).max(50).optional(), instruction: z.string().max(2000).optional().describe("Extra direction, e.g. 'make the X version a thread'"), overwrite: z.boolean().default(false) }),
    run: adaptPost,
  }),
  op({
    name: "posts.schedule", summary: "Schedule, queue or publish a post's versions. Publishes for real, so only use it when the person has approved the content.", scope: "publish", method: "POST", path: "/posts/{id}/schedule",
    input: z.object({
      id, versionIds: z.array(z.string()).max(50).optional().describe("Leave out for every version that is a draft or already scheduled"),
      mode: z.enum(["at", "queue", "now"]).describe("at: a set time. queue: each platform's next free queue time. now: publish immediately"),
      at: z.string().optional().describe("For mode 'at': 2027-01-05T09:00 in the workspace timezone, or a time with an offset"),
    }),
    async run(ctx, i) {
      const post = await getPost(ctx.workspaceId, i.id);
      if (i.mode === "at" && !i.at) throw new AppError("invalid", "Say when to publish.");
      const when: When = i.mode === "at" ? { mode: "at", at: parseTime(i.at!, (await getWorkspace(ctx.workspaceId)).timezone) } : { mode: i.mode };
      const rows = (await (await getDb()).select().from(v).where(and(eq(v.postId, post.id), eq(v.workspaceId, ctx.workspaceId))).orderBy(v.createdAt))
        .filter((x) => (i.versionIds ? i.versionIds.includes(x.id) : x.status === "draft" || x.status === "scheduled"));
      if (i.versionIds && rows.length < new Set(i.versionIds).size) throw new AppError("not_found", "Some of those versions don't belong to this post.");
      if (!rows.length) throw new AppError("invalid", "There are no versions to schedule. Adapt the post first.");
      const done: VersionRow[] = [];
      const failed: { versionId: string; platform: string; reason: string }[] = [];
      for (const row of rows) {
        try {
          done.push(await scheduleVersion(row, when));
        } catch (e) {
          if (!(e instanceof AppError)) throw e;
          failed.push({ versionId: row.id, platform: row.platform, reason: e.message });
        }
      }
      if (!done.length) throw new AppError("invalid", failed.map((f) => f.reason).join(" "), failed);
      return { scheduled: await present(ctx.workspaceId, done), failed };
    },
  }),

  // ---------- Versions: one per platform and account ----------
  op({ name: "versions.get", summary: "Get one platform version with its checks, preview data and publishing history.", scope: "read", method: "GET", path: "/versions/{id}", input: z.object({ id }),
    async run(ctx, i) {
      const row = await getVersion(ctx.workspaceId, i.id);
      platform(row.platform);
      const a = schema.publishAttempts;
      const attempts = await (await getDb()).select({ outcome: a.outcome, code: a.code, message: a.message, at: a.createdAt }).from(a).where(eq(a.versionId, row.id)).orderBy(desc(a.createdAt)).limit(20);
      return { ...(await one(ctx, row)), attempts };
    },
  }),
  op({
    name: "versions.create", summary: "Add a version by hand, for example for a second account on the same platform. Starts from the original text unless you give your own.", scope: "write", method: "POST", path: "/posts/{postId}/versions",
    input: z.object({ postId: id, platform: z.string(), accountId: id.optional(), format: z.string().optional(), title: title.optional(), text: body.optional(), parts: z.array(body).max(50).optional(), mediaIds: mediaIds.optional(), settings: z.record(z.string(), z.unknown()).optional() }),
    async run(ctx, i) {
      const post = await getPost(ctx.workspaceId, i.postId);
      const p = platform(i.platform);
      const files = i.mediaIds ?? post.mediaIds;
      const format = i.format ?? formatForMedia(p.id, (await loadMedia(ctx.workspaceId, files)).map((m) => m.kind));
      await validateShape(ctx.workspaceId, { platform: p.id, format, mediaIds: files });
      const own = i.text !== undefined || i.parts !== undefined;
      const [row] = await (await getDb()).insert(v).values({
        workspaceId: ctx.workspaceId, postId: post.id, platform: p.id, accountId: await pickAccount(ctx, p.id, i.accountId), format, mediaIds: files, settings: i.settings ?? {}, edited: own, sourceHash: sourceHash(post),
        content: { ...emptyContent(), title: i.title ?? post.title, text: i.text ?? (own ? "" : post.body), parts: i.parts ?? [] },
      }).returning();
      return one(ctx, row);
    },
  }),
  op({
    name: "versions.update", summary: "Edit one platform version without touching the others. Changing a scheduled version needs the publish permission.", scope: "write", method: "PATCH", path: "/versions/{id}",
    input: z.object({ id, title: title.optional(), text: body.optional(), parts: z.array(body).max(50).optional().describe("Thread posts, or carousel slide copy"), format: z.string().optional(), mediaIds: mediaIds.optional(), accountId: id.optional(), settings: z.record(z.string(), z.unknown()).optional().describe("Platform settings; see platforms.list") }),
    async run(ctx, i) {
      const row = await getVersion(ctx.workspaceId, i.id);
      if (!EDITABLE.includes(row.status)) throw new AppError("conflict", `This version is ${row.status} and can't be changed.`);
      if (row.status === "scheduled" && !ctx.scopes.includes("publish")) throw new AppError("forbidden", "This version is scheduled. Changing it needs the publish permission.");
      const wrote = i.title !== undefined || i.text !== undefined || i.parts !== undefined;
      const next = {
        content: { title: i.title ?? row.content.title, text: i.text ?? row.content.text, parts: i.parts ?? row.content.parts },
        format: i.format ?? row.format, mediaIds: i.mediaIds ?? row.mediaIds, settings: i.settings ?? row.settings,
        accountId: i.accountId ? await pickAccount(ctx, row.platform, i.accountId) : row.accountId,
        edited: row.edited || wrote, notes: wrote ? [] : row.notes, // the notes described the text that was there before
      };
      await validateShape(ctx.workspaceId, { platform: row.platform, ...next });
      if (row.status === "scheduled") await assertReady(ctx.workspaceId, { ...row, ...next });
      const [saved] = await (await getDb()).update(v).set({ ...next, updatedAt: new Date() }).where(and(eq(v.id, row.id), eq(v.status, row.status))).returning();
      if (!saved) throw new AppError("conflict", "This version just started publishing, so it wasn't changed.");
      return one(ctx, saved);
    },
  }),
  op({
    name: "versions.unschedule", summary: "Take a version off the schedule and turn it back into a draft.", scope: "write", method: "POST", path: "/versions/{id}/unschedule", input: z.object({ id }),
    run: async (ctx, i) => one(ctx, await unschedule(await getVersion(ctx.workspaceId, i.id))),
  }),
  op({
    name: "versions.retry", summary: "Publish a failed version again. If the failure says the post may already be live, check the platform first and set notLive to true.", scope: "publish", method: "POST", path: "/versions/{id}/retry",
    input: z.object({ id, notLive: z.boolean().default(false).describe("Confirms you checked and the post is not on the platform") }),
    async run(ctx, i) {
      const row = await getVersion(ctx.workspaceId, i.id);
      if (row.status !== "failed") throw new AppError("conflict", "Only failed versions can be retried.");
      if (row.errorCode === "uncertain" && !i.notLive) throw new AppError("conflict", `This post may already be on ${platform(row.platform).name}. Check first, then retry with notLive set, or mark it as published.`);
      return one(ctx, await scheduleVersion({ ...row, errorCode: null }, { mode: "now" }));
    },
  }),
  op({
    name: "versions.mark_published", summary: "Record that you published a version yourself, for platforms without a publishing API or after an uncertain failure.", scope: "publish", method: "POST", path: "/versions/{id}/published",
    input: z.object({ id, url: z.url({ protocol: /^https$/ }).optional() }),
    async run(ctx, i) {
      const row = await getVersion(ctx.workspaceId, i.id);
      const [saved] = await (await getDb()).update(v).set({ status: "published", publishedAt: new Date(), externalUrl: i.url ?? null, errorCode: null, errorMessage: null, updatedAt: new Date() })
        .where(and(eq(v.id, row.id), or(eq(v.status, "needs_action"), and(eq(v.status, "failed"), eq(v.errorCode, "uncertain"))))).returning();
      if (!saved) throw new AppError("conflict", "Only versions waiting for you can be marked as published.");
      return one(ctx, saved);
    },
  }),
  op({
    name: "versions.delete", summary: "Delete one platform version from WePosted. If it was published, it stays live on the platform.", scope: "write", method: "DELETE", path: "/versions/{id}", destructive: true, input: z.object({ id }),
    async run(ctx, i) {
      const row = await getVersion(ctx.workspaceId, i.id);
      const gone = await (await getDb()).delete(v).where(and(eq(v.id, row.id), ne(v.status, "publishing"))).returning({ id: v.id });
      if (!gone.length) throw new AppError("conflict", "This version is being published right now.");
      return { deleted: true };
    },
  }),
  op({
    name: "calendar.list", summary: "List everything scheduled or published between two times, across platforms.", scope: "read", method: "GET", path: "/calendar",
    input: z.object({ from: z.string().describe("e.g. 2027-01-01T00:00"), to: z.string(), platform: z.string().optional() }),
    async run(ctx, i) {
      const tz = (await getWorkspace(ctx.workspaceId)).timezone;
      const [from, to] = [parseTime(i.from, tz), parseTime(i.to, tz)];
      if (+to - +from > 100 * 86400_000 || to < from) throw new AppError("invalid", "Ask for a range of up to 100 days.");
      const at = sql`coalesce(${v.publishedAt}, ${v.scheduledAt})`;
      const rows = await (await getDb()).select().from(v)
        .where(and(eq(v.workspaceId, ctx.workspaceId), ne(v.status, "draft"), gte(at, from.toISOString()), lte(at, to.toISOString()), i.platform ? eq(v.platform, i.platform) : undefined)).orderBy(at).limit(1000);
      return { timezone: tz, items: await present(ctx.workspaceId, rows) };
    },
  }),

  // ---------- Media ----------
  op({
    name: "media.list", summary: "List uploaded images, videos and documents, newest first.", scope: "read", method: "GET", path: "/media",
    input: z.object({ kind: z.enum(["image", "video", "document"]).optional(), folder: folder.optional(), search: z.string().max(200).optional(), limit: z.int().min(1).max(100).default(50) }),
    async run(ctx, i) {
      const m = schema.media;
      const rows = await (await getDb()).select().from(m).where(and(eq(m.workspaceId, ctx.workspaceId), i.kind ? eq(m.kind, i.kind) : undefined, i.folder ? eq(m.folder, i.folder) : undefined, i.search ? or(ilike(m.name, like(i.search)), ilike(m.alt, like(i.search))) : undefined)).orderBy(desc(m.createdAt)).limit(i.limit);
      return rows.map(showMedia);
    },
  }),
  op({
    name: "media.import", summary: "Add an image, video or PDF from a public web address. To upload a file, use the CLI or POST it to /api/v1/media.", scope: "write", method: "POST", path: "/media/import",
    input: z.object({ url: z.string().max(4000), alt: z.string().max(1000).default("").describe("Describe the image for people who can't see it") }),
    async run(ctx, i) {
      const file = await safeFetch(i.url, { maxBytes: Math.min(maxUploadBytes(), 100_000_000) });
      return showMedia(await saveMedia(ctx.workspaceId, file.body, decodeURIComponent(new URL(file.url).pathname.split("/").pop() || "file"), i.alt));
    },
  }),
  op({
    name: "media.update", summary: "Change a file's description (alt text), name or folder.", scope: "write", method: "PATCH", path: "/media/{id}",
    input: z.object({ id, alt: z.string().max(1000).optional(), name: z.string().trim().min(1).max(200).optional(), folder: folder.optional() }),
    async run(ctx, { id, ...change }) {
      if (!Object.values(change).some((x) => x !== undefined)) throw new AppError("invalid", "Say what to change.");
      const [row] = await (await getDb()).update(schema.media).set(change).where(and(eq(schema.media.id, id), eq(schema.media.workspaceId, ctx.workspaceId))).returning();
      if (!row) throw new AppError("not_found", "File not found.");
      return showMedia(row);
    },
  }),
  op({
    name: "media.delete", summary: "Delete a file. Refused while a scheduled or publishing version uses it.", scope: "write", method: "DELETE", path: "/media/{id}", destructive: true, input: z.object({ id }),
    async run(ctx, i) {
      const [row] = await loadMedia(ctx.workspaceId, [i.id]);
      const db = await getDb();
      const [used] = await db.select({ id: v.id }).from(v).where(and(eq(v.workspaceId, ctx.workspaceId), inArray(v.status, ["scheduled", "publishing"]), sql`${v.mediaIds} @> ${JSON.stringify([row.id])}::jsonb`)).limit(1);
      if (used) throw new AppError("conflict", "A scheduled post uses this file.");
      await db.delete(schema.media).where(eq(schema.media.id, row.id));
      await storage.remove(row.storageKey);
      return { deleted: true };
    },
  }),

  // ---------- Analytics ----------
  op({
    name: "analytics.overview", summary: "Totals next to the period before, views per day, the best times to post, a comparison of platforms and follower growth. A number is null when the platform doesn't report it.", scope: "read", method: "GET", path: "/analytics",
    input: z.object({ days: z.int().min(1).max(365).default(30), platform: z.string().optional() }),
    run: async (ctx, i) => overview(ctx.workspaceId, i.days, (await getWorkspace(ctx.workspaceId)).timezone, i.platform),
  }),
  op({
    name: "analytics.posts", summary: "Published posts ranked by performance.", scope: "read", method: "GET", path: "/analytics/posts",
    input: z.object({ days: z.int().min(1).max(365).default(30), platform: z.string().optional(), sort: z.enum(["engagements", "impressions", "engagementRate", "recent"]).default("engagements"), limit: z.int().min(1).max(100).default(10) }),
    run: (ctx, i) => topPosts(ctx.workspaceId, i),
  }),
  op({
    name: "analytics.best_times", summary: "Suggested posting times for a platform, based on your own results. Says so when there isn't enough data yet.", scope: "read", method: "GET", path: "/analytics/best-times",
    input: z.object({ platform: z.string() }),
    run: async (ctx, i) => bestTimes(ctx.workspaceId, platform(i.platform).id, (await getWorkspace(ctx.workspaceId)).timezone),
  }),
];

export const showMedia = (m: typeof schema.media.$inferSelect) => ({
  id: m.id, kind: m.kind, mime: m.mime, name: m.name, bytes: m.bytes, width: m.width, height: m.height, durationMs: m.durationMs, alt: m.alt, folder: m.folder, url: `/api/media/${m.id}`, createdAt: m.createdAt,
});
