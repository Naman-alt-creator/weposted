import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { feedOf } from "@/core/feed";
import { todo } from "@/core/home";
import { cropImage, fits, mediaSummary, usedIn } from "@/core/library";
import { loadMedia } from "@/core/media";
import { present } from "@/core/versions";
import { getDb, schema } from "@/db";
import { showMedia } from "./content";
import { op } from "./define";

const id = z.string();
const v = schema.versions;
const LISTS = { scheduled: ["scheduled", "publishing"], published: ["published"], attention: ["failed", "needs_action"] } as const;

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
