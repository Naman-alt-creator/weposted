import { eq } from "drizzle-orm";
import { z } from "zod";
import { draftPlan } from "@/ai/strategy";
import { ideaPrompt } from "@/ai/writer";
import { AppError } from "@/core/errors";
import { research } from "@/core/source";
import { getBrand } from "@/core/versions";
import { getDb, schema } from "@/db";
import { op } from "./define";

const s = schema.strategies;
const b = schema.brandVoices;
const w = schema.workspaces;

/** Workdays for each number of posts a week. 0 is Sunday. */
const DAYS: Record<number, number[]> = { 1: [2], 2: [2, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 4, 5] };

const find = async (workspaceId: string) => (await (await getDb()).select().from(s).where(eq(s.workspaceId, workspaceId)))[0];

export const showStrategy = ({ link, pages, plan, approvedAt, createdAt, updatedAt }: typeof s.$inferSelect) => ({
  link, pages, ...plan, approvedAt, createdAt, updatedAt,
  ideas: plan.ideas.map((i, n) => ({ ...i, weekday: DAYS[plan.perWeek]?.[n] ?? null, prompt: ideaPrompt(i) })),
});

const missing = () => new AppError("not_found", "There's no strategy yet. Make one from a link first.");
const topic = z.object({ name: z.string().trim().min(1).max(60), why: z.string().max(400).default("") });
const idea = z.object({ topic: z.string().max(60).default(""), title: z.string().trim().min(1).max(300), angle: z.string().max(400).default(""), lines: z.array(z.string().max(2000)).max(4).default([]), postId: z.string().optional().describe("The post written from this idea") });

export const strategyOps = [
  op({
    name: "strategy.get", summary: "Get the content strategy: audience, message, topics, posts a week and the first ideas. Null until one is made. weekday 0 is Sunday; null means a spare idea.", scope: "read", method: "GET", path: "/strategy", input: z.object({}),
    async run(ctx) { const row = await find(ctx.workspaceId); return { strategy: row ? showStrategy(row) : null }; },
  }),
  op({
    name: "strategy.create", summary: "Draft a content strategy from one link: a website or a public GitHub repository. Reads up to 5 public pages there. Replaces the current strategy, but changes no settings until strategy.approve.", scope: "write", method: "POST", path: "/strategy",
    input: z.object({ link: z.string().trim().min(3).max(500) }),
    async run(ctx, i) {
      const found = await research(i.link);
      const plan = await draftPlan(await getBrand(ctx.workspaceId), found.pages);
      const values = { link: found.url, pages: found.pages.map((p) => p.url), plan, approvedAt: null, createdAt: new Date(), updatedAt: new Date() };
      const [row] = await (await getDb()).insert(s).values({ workspaceId: ctx.workspaceId, ...values }).onConflictDoUpdate({ target: s.workspaceId, set: values }).returning();
      return { strategy: showStrategy(row) };
    },
  }),
  op({
    name: "strategy.update", summary: "Change the content strategy. Fields you leave out stay as they are; topics and ideas are replaced as a whole. Changing anything but the ideas or posts a week needs strategy.approve again.", scope: "write", method: "PATCH", path: "/strategy",
    input: z.object({ about: z.string().max(2000), audience: z.string().max(1000), tone: z.string().max(1000), message: z.string().max(300), topics: z.array(topic).max(8), perWeek: z.int().min(1).max(5), ideas: z.array(idea).max(20) }).partial(),
    run: async (ctx, i) => (await getDb()).transaction(async (tx) => {
      const [row] = await tx.select().from(s).where(eq(s.workspaceId, ctx.workspaceId)).for("update");
      if (!row) throw missing();
      // What the brand voice was given has changed, so it needs another yes.
      const again = i.about !== undefined || i.audience !== undefined || i.tone !== undefined || i.message !== undefined || i.topics !== undefined;
      const [saved] = await tx.update(s).set({ plan: { ...row.plan, ...i }, ...(again ? { approvedAt: null } : {}), updatedAt: new Date() }).where(eq(s.workspaceId, ctx.workspaceId)).returning();
      return { strategy: showStrategy(saved) };
    }),
  }),
  op({
    name: "strategy.approve", summary: "Approve the content strategy. Puts its description, audience and tone in the brand voice and adds its topics to the content pillars. New drafts also follow its message. Publishes nothing.", scope: "write", method: "POST", path: "/strategy/approve", input: z.object({}),
    run: async (ctx) => (await getDb()).transaction(async (tx) => {
      const [row] = await tx.select().from(s).where(eq(s.workspaceId, ctx.workspaceId)).for("update");
      if (!row) throw missing();
      const { about, audience, tone, topics } = row.plan;
      // An empty field means the pages didn't say, so it must not erase what the person wrote.
      const voice = Object.fromEntries(Object.entries({ about, audience, tone }).filter(([, x]) => x.trim()));
      await tx.update(b).set({ ...voice, website: row.link, updatedAt: new Date() }).where(eq(b.workspaceId, ctx.workspaceId));
      const [{ pillars }] = await tx.select().from(w).where(eq(w.id, ctx.workspaceId)).for("update");
      await tx.update(w).set({ pillars: [...new Set([...topics.map((t) => t.name), ...pillars])].slice(0, 20) }).where(eq(w.id, ctx.workspaceId));
      const [saved] = await tx.update(s).set({ approvedAt: new Date() }).where(eq(s.workspaceId, ctx.workspaceId)).returning();
      return { strategy: showStrategy(saved) };
    }),
  }),
];
