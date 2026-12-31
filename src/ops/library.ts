import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { AppError } from "@/core/errors";
import { feedOf } from "@/core/feed";
import { todo } from "@/core/home";
import { cropImage, fits, mediaSummary, usedIn } from "@/core/library";
import { loadMedia } from "@/core/media";
import { present } from "@/core/versions";
import { getDb, schema } from "@/db";
import { platform } from "@/platforms";
import { showMedia } from "./content";
import { op } from "./define";

const id = z.string();
const v = schema.versions;
const t = schema.templates;
const s = schema.postingSets;
const LISTS = { scheduled: ["scheduled", "publishing"], published: ["published"], attention: ["failed", "needs_action"] } as const;

const template = { name: z.string().trim().min(1).max(80), body: z.string().trim().min(1).max(20_000), pillar: z.string().trim().max(60).describe("One of the workspace's content pillars") };
const timing = z.discriminatedUnion("mode", [
  z.object({ mode: z.enum(["now", "queue"]) }),
  z.object({ mode: z.literal("at"), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour HH:MM."), weekday: z.int().min(0).max(6).nullish().describe("0 is Sunday; leave out for the next day that comes") }),
]).describe("When posts made from this set usually go out");
const set = {
  name: z.string().trim().min(1).max(80), platforms: z.array(z.string()).min(1).max(40), timing,
  firstComment: z.string().max(2000).describe("Posted as a reply where the platform allows it"), signature: z.string().max(60).describe("Name of one of the workspace's signatures"),
};
const hide = <T extends { workspaceId: string }>({ workspaceId: _, ...row }: T) => row;

export const libraryOps = [
  op({
    name: "home.counts", summary: "How many things wait in the Agents Feed and on the to-do list, and how many posts are queued, in draft and waiting for you.", scope: "read", method: "GET", path: "/counts", input: z.object({}),
    async run(ctx) {
      const db = await getDb();
      const rows = await db.select({ status: v.status, n: sql<number>`count(DISTINCT ${v.postId})::int` }).from(v).where(eq(v.workspaceId, ctx.workspaceId)).groupBy(v.status);
      const n = (list: readonly string[]) => rows.filter((r) => list.includes(r.status)).reduce((a, r) => a + r.n, 0);
      const [{ drafts }] = await db.select({ drafts: sql<number>`count(*)::int` }).from(schema.posts)
        .where(and(eq(schema.posts.workspaceId, ctx.workspaceId), sql`NOT EXISTS (SELECT 1 FROM versions x WHERE x.post_id = ${schema.posts.id} AND x.status <> 'draft')`));
      return { todo: (await todo(ctx.workspaceId)).length, feed: (await feedOf(ctx.workspaceId)).length, scheduled: n(LISTS.scheduled), attention: n(LISTS.attention), published: n(LISTS.published), drafts };
    },
  }),
  op({
    name: "versions.list", summary: "List platform versions that are coming up (soonest first), published (newest first) or need attention because they failed or wait for you.", scope: "read", method: "GET", path: "/versions",
    input: z.object({ list: z.enum(["scheduled", "published", "attention"]).default("scheduled"), platform: z.string().optional(), limit: z.int().min(1).max(200).default(100) }),
    async run(ctx, i) {
      const rows = await (await getDb()).select().from(v)
        .where(and(eq(v.workspaceId, ctx.workspaceId), inArray(v.status, [...LISTS[i.list]]), i.platform ? eq(v.platform, i.platform) : undefined))
        .orderBy(i.list === "scheduled" ? asc(v.scheduledAt) : i.list === "published" ? desc(v.publishedAt) : desc(v.updatedAt)).limit(i.limit);
      return present(ctx.workspaceId, rows);
    },
  }),

  // ---------- Templates and posting sets ----------
  op({
    name: "templates.list", summary: "List reusable post templates, most used first.", scope: "read", method: "GET", path: "/templates", input: z.object({ pillar: z.string().optional() }),
    run: async (ctx, i) => (await (await getDb()).select().from(t).where(and(eq(t.workspaceId, ctx.workspaceId), i.pillar ? eq(t.pillar, i.pillar) : undefined)).orderBy(desc(t.used), asc(t.name))).map(hide),
  }),
  op({
    name: "templates.create", summary: "Save a reusable post template.", scope: "write", method: "POST", path: "/templates", input: z.object({ ...template, pillar: template.pillar.default("") }),
    run: async (ctx, i) => hide((await (await getDb()).insert(t).values({ ...i, workspaceId: ctx.workspaceId }).returning())[0]),
  }),
  op({
    name: "templates.update", summary: "Change a template. Posts already made from it stay as they are.", scope: "write", method: "PATCH", path: "/templates/{id}", input: z.object({ id }).extend(z.object(template).partial().shape),
    async run(ctx, { id, ...change }) {
      const [row] = await (await getDb()).update(t).set({ ...change, updatedAt: new Date() }).where(and(eq(t.id, id), eq(t.workspaceId, ctx.workspaceId))).returning();
      if (!row) throw new AppError("not_found", "WePosted can\'t find that template. It may have been deleted.");
      return hide(row);
    },
  }),
  op({
    name: "templates.use", summary: "Start a new draft post from a template.", scope: "write", method: "POST", path: "/templates/{id}/use", input: z.object({ id }),
    async run(ctx, i) {
      const db = await getDb();
      const [row] = await db.update(t).set({ used: sql`${t.used} + 1` }).where(and(eq(t.id, i.id), eq(t.workspaceId, ctx.workspaceId))).returning();
      if (!row) throw new AppError("not_found", "WePosted can\'t find that template. It may have been deleted.");
      const [post] = await db.insert(schema.posts).values({ workspaceId: ctx.workspaceId, createdBy: ctx.userId, body: row.body, pillar: row.pillar }).returning();
      return { ...hide(post), versions: [] };
    },
  }),
  op({
    name: "templates.delete", summary: "Delete a template.", scope: "write", method: "DELETE", path: "/templates/{id}", destructive: true, input: z.object({ id }),
    async run(ctx, i) {
      const rows = await (await getDb()).delete(t).where(and(eq(t.id, i.id), eq(t.workspaceId, ctx.workspaceId))).returning({ id: t.id });
      if (!rows.length) throw new AppError("not_found", "WePosted can\'t find that template. It may have been deleted.");
      return { deleted: true };
    },
  }),
  op({
    name: "sets.list", summary: "List posting sets: the channels, timing, first comment and signature to reuse together.", scope: "read", method: "GET", path: "/sets", input: z.object({}),
    run: async (ctx) => (await (await getDb()).select().from(s).where(eq(s.workspaceId, ctx.workspaceId)).orderBy(asc(s.createdAt))).map(hide),
  }),
  op({
    name: "sets.create", summary: "Save a posting set.", scope: "write", method: "POST", path: "/sets", input: z.object({ ...set, firstComment: set.firstComment.default(""), signature: set.signature.default("") }),
    async run(ctx, i) {
      i.platforms.forEach(platform);
      return hide((await (await getDb()).insert(s).values({ ...i, platforms: [...new Set(i.platforms)], workspaceId: ctx.workspaceId }).returning())[0]);
    },
  }),
  op({
    name: "sets.update", summary: "Change a posting set.", scope: "write", method: "PATCH", path: "/sets/{id}", input: z.object({ id }).extend(z.object(set).partial().shape),
    async run(ctx, { id, ...change }) {
      change.platforms?.forEach(platform);
      const [row] = await (await getDb()).update(s).set({ ...change, updatedAt: new Date() }).where(and(eq(s.id, id), eq(s.workspaceId, ctx.workspaceId))).returning();
      if (!row) throw new AppError("not_found", "WePosted can\'t find that posting set. It may have been deleted.");
      return hide(row);
    },
  }),
  op({
    name: "sets.delete", summary: "Delete a posting set.", scope: "write", method: "DELETE", path: "/sets/{id}", destructive: true, input: z.object({ id }),
    async run(ctx, i) {
      const rows = await (await getDb()).delete(s).where(and(eq(s.id, i.id), eq(s.workspaceId, ctx.workspaceId))).returning({ id: s.id });
      if (!rows.length) throw new AppError("not_found", "WePosted can\'t find that posting set. It may have been deleted.");
      return { deleted: true };
    },
  }),

  // ---------- Media details ----------
  op({
    name: "media.summary", summary: "Count files by kind and folder, and the space they take.", scope: "read", method: "GET", path: "/media-summary", input: z.object({}),
    run: (ctx) => mediaSummary(ctx.workspaceId),
  }),
  op({
    name: "media.get", summary: "Get a file with the platforms it fits, why it doesn't fit the others, and the posts that use it.", scope: "read", method: "GET", path: "/media/{id}/details", input: z.object({ id }),
    async run(ctx, i) {
      const [row] = await loadMedia(ctx.workspaceId, [i.id]);
      return { ...showMedia(row), fits: fits(row), usedIn: await usedIn(ctx.workspaceId, row.id) };
    },
  }),
  op({
    name: "media.crop", summary: "Cut a part out of an image and save it as a new file. The original stays.", scope: "write", method: "POST", path: "/media/{id}/crop",
    input: z.object({ id, x: z.number().min(0).max(1), y: z.number().min(0).max(1), width: z.number().gt(0).max(1), height: z.number().gt(0).max(1) }).describe("The part to keep, as fractions of the image's size"),
    run: async (ctx, { id, ...area }) => showMedia(await cropImage(ctx.workspaceId, id, area)),
  }),
];
