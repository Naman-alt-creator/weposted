import { and, asc, desc, eq, gte, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { learnVoice } from "@/ai/writer";
import { MAX_AIMS } from "@/core/aims";
import { sha256, token } from "@/core/crypto";
import { AppError } from "@/core/errors";
import { assertRoomForBrand, lockOwner } from "@/core/plans";
import { htmlToText, safeFetch } from "@/core/safe-fetch";
import { websiteOf } from "@/core/links";
import { isTimeZone, upcomingSlots } from "@/core/time";
import { MAX_RULES, todayFor } from "@/core/agents";
import { keepNotes } from "@/core/rules";
import { todo } from "@/core/home";
import { getBrand, present } from "@/core/versions";
import { DEFAULT_SLOTS } from "@/core/week";
import { getDb, schema, type DB } from "@/db";
import { platform } from "@/platforms";
import { KEY_SCOPES, op } from "./define";

const timezone = z.string().refine(isTimeZone, "Use a timezone name such as Europe/London.").describe("IANA timezone, e.g. Europe/London");
const voiceFields = {
  website: z.string().max(500).nullable(),
  about: z.string().max(2000).describe("Who you are and what you do"),
  audience: z.string().max(1000).describe("Who you write for"),
  tone: z.string().max(1000).describe("How you sound"),
  bannedWords: z.array(z.string().min(1).max(60)).max(100).describe("Words to avoid"),
  samples: z.array(z.string().min(1).max(5000)).max(10).describe("Posts you wrote that sound like you"),
  callToAction: z.string().max(300).describe("What you usually ask readers to do"),
  tones: z.array(z.string().trim().min(1).max(40)).max(12).describe("Tone words, e.g. candid, warm"),
  useWords: z.array(z.string().trim().min(1).max(60)).max(100).describe("Words you like to use"),
  instructions: z.string().max(2000).describe("General instructions every agent follows, on every channel"),
  goals: z.array(z.string().trim().min(1).max(120)).max(MAX_AIMS).describe("What you want from posting, e.g. Get more customers"),
  contentTypes: z.array(z.string().trim().min(1).max(120)).max(MAX_AIMS).describe("Kinds of posts you want to publish, e.g. How-tos and tips"),
  role: z.string().trim().max(80).describe("What the person who posts does there, e.g. Founder"),
  team: z.string().trim().max(40).describe("How many people work there, e.g. Just me"),
  market: z.string().trim().max(200).describe("Where the customers are, e.g. Germany and Austria"),
  doesNow: z.string().trim().max(500).describe("The marketing they do already"),
  channelRules: z.record(z.string(), z.string().max(MAX_RULES)).describe("Extra writing rules for a platform, by platform id. Replaces all of them; agents.update changes one"),
};

export async function getWorkspace(id: string) {
  const db = await getDb();
  const [w] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, id));
  if (!w) throw new AppError("not_found", "WePosted can\'t find that brand. It may have been deleted.");
  return w;
}

export const workspaceOps = [
  op({
    name: "workspace.create", summary: "Create the workspace for your brand. It is the first step of onboarding, and each person has one.", scope: "account", method: "POST", path: "/workspace", withoutWorkspace: true,
    input: z.object({ name: z.string().trim().min(1).max(80), timezone: timezone.default("UTC") }),
    async run(ctx, i) {
      const db = await getDb();
      return db.transaction(async (t) => {
        const tx = t as unknown as DB;
        // Locking the person's row means pressing the button twice can't make two brands.
        await lockOwner(tx, ctx.userId);
        await assertRoomForBrand(ctx.userId, tx);
        const [w] = await tx.insert(schema.workspaces).values(i).returning();
        await tx.insert(schema.members).values({ workspaceId: w.id, userId: ctx.userId });
        await tx.update(schema.users).set({ workspaceId: w.id }).where(eq(schema.users.id, ctx.userId));
        await tx.insert(schema.brandVoices).values({ workspaceId: w.id });
        await tx.insert(schema.queueSlots).values(DEFAULT_SLOTS.map((s) => ({ ...s, workspaceId: w.id })));
        return w;
      });
    },
  }),
  op({
    name: "workspace.get", summary: "Get the workspace's name, timezone, content pillars and signatures.", scope: "read", method: "GET", path: "/workspace",
    input: z.object({}), run: (ctx) => getWorkspace(ctx.workspaceId),
  }),
  op({
    name: "workspace.update", summary: "Change the workspace's name, timezone, content pillars, signatures or automatic weekly planning. Posts already approved keep their exact time.", scope: "write", method: "PATCH", path: "/workspace",
    input: z.object({ name: z.string().trim().min(1).max(80).optional(), timezone: timezone.optional(),
      pillars: z.array(z.string().trim().min(1).max(60)).max(20).optional().describe("Content pillars: the topics you keep coming back to"),
      signatures: z.array(z.object({ name: z.string().trim().min(1).max(60), text: z.string().trim().min(1).max(500) })).max(20).optional().describe("Sign-offs to add to posts"),
      autoPlan: z.boolean().optional().describe("Write posts for the free days of the coming week by itself, every day, into the Agents Feed. It stops while five wait for an answer. Nothing goes out until the person approves"),
    }),
    async run(ctx, i) {
      if (Object.values(i).some((v) => v !== undefined)) await (await getDb()).update(schema.workspaces).set(i).where(eq(schema.workspaces.id, ctx.workspaceId));
      return getWorkspace(ctx.workspaceId);
    },
  }),
  op({
    name: "home.get", summary: "Daily overview: the to-do list, what's coming up, what needs attention, recent drafts and setup progress.", scope: "read", method: "GET", path: "/home",
    input: z.object({}),
    async run(ctx) {
      const db = await getDb();
      const v = schema.versions;
      const mine = eq(v.workspaceId, ctx.workspaceId);
      const upcoming = await db.select().from(v).where(and(mine, eq(v.status, "scheduled"))).orderBy(asc(v.scheduledAt)).limit(30);
      const attention = await db.select().from(v).where(and(mine, inArray(v.status, ["failed", "needs_action"]))).orderBy(desc(v.updatedAt)).limit(20);
      const [{ n: publishedThisWeek }] = await db.select({ n: sql<number>`count(*)::int` }).from(v).where(and(mine, eq(v.status, "published"), gte(v.publishedAt, new Date(Date.now() - 7 * 86400_000))));
      const drafts = await db.select({ id: schema.posts.id, title: schema.posts.title, body: sql<string>`left(${schema.posts.body}, 200)`, updatedAt: schema.posts.updatedAt }).from(schema.posts)
        .where(and(eq(schema.posts.workspaceId, ctx.workspaceId), sql`NOT EXISTS (SELECT 1 FROM versions x WHERE x.post_id = ${schema.posts.id} AND x.status NOT IN ('draft'))`)).orderBy(desc(schema.posts.updatedAt)).limit(5);
      const accounts = await db.select().from(schema.accounts).where(eq(schema.accounts.workspaceId, ctx.workspaceId));
      const brand = await getBrand(ctx.workspaceId);
      return {
        todo: await todo(ctx.workspaceId), upcoming: await present(ctx.workspaceId, upcoming), attention: await present(ctx.workspaceId, attention), drafts, publishedThisWeek,
        expiredAccounts: accounts.filter((a) => a.status === "expired").map((a) => ({ id: a.id, platform: a.platform, handle: a.handle })),
        setup: { accountConnected: accounts.some((a) => a.status === "active"), voiceSet: Boolean(brand.about || brand.tone || brand.samples.length), firstPost: upcoming.length + attention.length + drafts.length + publishedThisWeek > 0 },
      };
    },
  }),
  op({ name: "brand.get", summary: "Get the brand voice used for all AI writing.", scope: "read", method: "GET", path: "/brand", input: z.object({}), run: (ctx) => getBrand(ctx.workspaceId) }),
  op({
    name: "brand.update", summary: "Change the brand voice. Fields you leave out stay as they are.", scope: "write", method: "PATCH", path: "/brand",
    input: z.object(voiceFields).partial(),
    async run(ctx, i) {
      for (const p of Object.keys(i.channelRules ?? {})) platform(p);
      const had = i.channelRules && (await getBrand(ctx.workspaceId));
      const ruleNotes = had && keepNotes(had, i.channelRules!, await todayFor(ctx.workspaceId));
      await (await getDb()).update(schema.brandVoices).set({ ...i, ...(ruleNotes && { ruleNotes }), updatedAt: new Date() }).where(eq(schema.brandVoices.workspaceId, ctx.workspaceId));
      return getBrand(ctx.workspaceId);
    },
  }),
  op({
    name: "brand.learn", summary: "Read a website and suggest brand voice settings. Saves nothing: apply what you like with brand.update.", scope: "write", method: "POST", path: "/brand/learn",
    input: z.object({ website: z.string().min(3).max(500) }),
    async run(ctx, i) {
      const site = websiteOf(i.website);
      if (!site.link) throw new AppError("invalid", site.why);
      const page = await safeFetch(i.website, { maxBytes: 1_500_000, truncate: true });
      return { website: page.url, ...(await learnVoice(await getBrand(ctx.workspaceId), htmlToText(page.body.toString("utf8")).slice(0, 15_000))) };
    },
  }),
  op({
    name: "queue.get", summary: "Get the weekly queue times and the next free openings.", scope: "read", method: "GET", path: "/queue",
    input: z.object({ platform: z.string().optional() }),
    async run(ctx, i) {
      const db = await getDb();
      const w = await getWorkspace(ctx.workspaceId);
      const slots = await db.select().from(schema.queueSlots).where(eq(schema.queueSlots.workspaceId, ctx.workspaceId)).orderBy(schema.queueSlots.weekday, schema.queueSlots.time);
      const scheduled = await db.select().from(schema.versions).where(and(eq(schema.versions.workspaceId, ctx.workspaceId), eq(schema.versions.status, "scheduled")));
      const openings: Date[] = [];
      const taken = new Set(scheduled.filter((v) => !i.platform || v.platform === i.platform).map((v) => +v.scheduledAt!));
      for (const at of upcomingSlots(slots.filter((s) => !i.platform || !s.platform || s.platform === i.platform), w.timezone, new Date(), 60)) {
        if (!taken.has(+at)) openings.push(at);
        if (openings.length >= 10) break;
      }
      return { timezone: w.timezone, slots: slots.map(({ weekday, time, platform }) => ({ weekday, time, platform })), openings };
    },
  }),
  op({
    name: "queue.set", summary: "Replace the weekly queue times. Times are in the workspace timezone; weekday 0 is Sunday. Leave out platform for times shared by every platform.", scope: "write", method: "PUT", path: "/queue",
    input: z.object({ slots: z.array(z.object({ weekday: z.int().min(0).max(6), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour HH:MM."), platform: z.string().nullish() })).max(200) }),
    async run(ctx, i) {
      for (const s of i.slots) if (s.platform) platform(s.platform);
      const unique = [...new Map(i.slots.map((s) => [`${s.weekday}${s.time}${s.platform ?? ""}`, s])).values()];
      const db = await getDb();
      await db.transaction(async (tx) => {
        await tx.delete(schema.queueSlots).where(eq(schema.queueSlots.workspaceId, ctx.workspaceId));
        if (unique.length) await tx.insert(schema.queueSlots).values(unique.map((s) => ({ ...s, platform: s.platform ?? null, workspaceId: ctx.workspaceId })));
      });
      return { slots: unique };
    },
  }),
  op({
    name: "notifications.list", summary: "List notifications, newest first: failed posts, posts waiting for you, accounts to reconnect.", scope: "read", method: "GET", path: "/notifications",
    input: z.object({ show: z.enum(["all", "unread"]).default("all"), limit: z.int().min(1).max(100).default(30) }),
    async run(ctx, i) {
      const n = schema.notifications;
      const db = await getDb();
      const mine = eq(n.workspaceId, ctx.workspaceId);
      const [{ unread }] = await db.select({ unread: sql<number>`count(*)::int` }).from(n).where(and(mine, isNull(n.readAt)));
      const rows = await db.select({ n, postId: schema.versions.postId }).from(n).leftJoin(schema.versions, eq(schema.versions.id, n.versionId)).where(i.show === "unread" ? and(mine, isNull(n.readAt)) : mine).orderBy(desc(n.createdAt)).limit(i.limit);
      return { unread, notifications: rows.map((r) => ({ ...r.n, postId: r.postId })) };
    },
  }),
  op({
    name: "notifications.read", summary: "Mark notifications as read. Leave out ids to mark all of them.", scope: "write", method: "POST", path: "/notifications/read",
    input: z.object({ ids: z.array(z.string()).max(500).optional() }),
    async run(ctx, i) {
      const n = schema.notifications;
      const rows = await (await getDb()).update(n).set({ readAt: new Date() })
        .where(and(eq(n.workspaceId, ctx.workspaceId), isNull(n.readAt), i.ids ? inArray(n.id, i.ids.length ? i.ids : [""]) : undefined)).returning({ id: n.id });
      return { marked: rows.length };
    },
  }),
  op({
    name: "keys.list", summary: "List API keys and the AI agents that signed in. The keys themselves are never shown again.", scope: "account", method: "GET", path: "/keys", input: z.object({}),
    async run(ctx) {
      const k = schema.apiKeys;
      return (await getDb()).select({ id: k.id, name: k.name, prefix: k.prefix, scopes: k.scopes, lastUsedAt: k.lastUsedAt, createdAt: k.createdAt, sentTo: k.sentTo }).from(k)
        .where(and(eq(k.workspaceId, ctx.workspaceId), isNull(k.revokedAt), or(isNull(k.refreshExpiresAt), gte(k.refreshExpiresAt, new Date())))).orderBy(desc(k.createdAt));
    },
  }),
  op({
    name: "keys.create", summary: "Create an API key for the API, CLI or MCP server. The key is shown once.", scope: "account", method: "POST", path: "/keys",
    input: z.object({ name: z.string().trim().min(1).max(80), scopes: z.array(z.enum(KEY_SCOPES)).min(1).default(["read", "write"]).describe("Add publish only if this key may approve and publish posts") }),
    async run(ctx, i) {
      const key = `wep_${token(32)}`;
      const [row] = await (await getDb()).insert(schema.apiKeys)
        .values({ workspaceId: ctx.workspaceId, userId: ctx.userId, name: i.name, scopes: [...new Set<string>([...i.scopes, "read"])], prefix: key.slice(0, 10), hash: sha256(key) }).returning();
      return { id: row.id, name: row.name, scopes: row.scopes, key };
    },
  }),
  op({
    name: "keys.revoke", summary: "Turn off an API key, or disconnect an AI agent, immediately.", scope: "account", method: "DELETE", path: "/keys/{id}", destructive: true,
    input: z.object({ id: z.string() }),
    async run(ctx, i) {
      const k = schema.apiKeys;
      const rows = await (await getDb()).update(k).set({ revokedAt: new Date() }).where(and(eq(k.id, i.id), eq(k.workspaceId, ctx.workspaceId), isNull(k.revokedAt))).returning();
      if (!rows.length) throw new AppError("not_found", "WePosted can\'t find that key. It may have been deleted.");
      return { revoked: true };
    },
  }),
];
