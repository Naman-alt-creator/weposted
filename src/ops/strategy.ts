import { eq } from "drizzle-orm";
import { z } from "zod";
import { ideaPrompt } from "@/ai/writer";
import { readSite } from "@/core/source";
import { findStrategy, makeStrategy, missingStrategy, applyStrategy } from "@/core/strategy";
import { getDb, schema } from "@/db";
import { op } from "./define";

const s = schema.strategies;

export const showStrategy = ({ source, link, pages, skipped, plan, approvedAt, createdAt, updatedAt }: typeof s.$inferSelect) => ({
  source: source || link, link, pages, skipped, model: "", features: [], voice: [], marketing: [], rivals: [], category: "", cta: "", position: "", customers: [], messages: [], doubts: [], channels: [], month: [], sources: [], ...plan, approvedAt, createdAt, updatedAt,
  ideas: plan.ideas.map((i) => ({ ...i, prompt: ideaPrompt(i) })),
});

const topic = z.object({ name: z.string().trim().min(1).max(60), why: z.string().max(400).default("") });
const competitor = z.object({ name: z.string().trim().min(1).max(80), link: z.string().trim().max(500).default(""), about: z.string().max(400).default(""), differs: z.string().max(400).default(""), price: z.string().max(200).optional().describe("What it costs, as its own pages say") });
const said = (max: number) => z.string().trim().max(max).default("");
const plans = {
  category: z.string().max(100).describe("What kind of product it is"), cta: z.string().max(100).describe("What their pages ask a visitor to do"), position: z.string().max(1000).describe("Who it is for, what it is and why this one"),
  customers: z.array(z.object({ who: z.string().trim().min(1).max(200), now: said(400), trigger: said(400) })).max(6).describe("Each kind of customer, what they do today and what makes them start looking"),
  messages: z.array(z.object({ who: said(200), say: z.string().trim().min(1).max(300), proof: said(400) })).max(8).describe("What to say to each of them, and what backs it up"),
  doubts: z.array(z.object({ doubt: z.string().trim().min(1).max(300), answer: said(500) })).max(8).describe("What makes a buyer hesitate, and the answer"),
  channels: z.array(z.object({ name: z.string().trim().min(1).max(60), why: said(400), effort: z.enum(["low", "medium", "high"]).default("medium") })).max(10).describe("Where to spend the time, best first"),
  month: z.array(z.object({ focus: z.string().trim().min(1).max(120), steps: z.array(z.string().trim().min(1).max(300)).max(8).default([]) })).max(6).describe("The first weeks, in order"),
};
const idea = z.object({ topic: z.string().max(60).default(""), title: z.string().trim().min(1).max(300), angle: z.string().max(400).default(""), lines: z.array(z.string().max(2000)).max(4).default([]), postId: z.string().optional().describe("The post written from this idea"),
  kind: z.enum(["help", "story", "product"]).optional().describe("help teaches the reader something, story tells what happened, product shows what they sell"), question: z.string().max(300).optional().describe("The reader's question a help post answers"), points: z.array(z.string().max(300)).max(5).optional().describe("What a help post teaches"), example: z.string().max(600).optional().describe("A made-up case a help post can show"), setting: z.string().max(60).optional().describe("The kind of business or person in that case"), goal: z.enum(["result", "work", "tool"]).optional().describe("What a help post is about: what readers are after, doing the work well, or running a tool") });

export const strategyOps = [
  op({
    name: "strategy.get", summary: "Get the strategy: product, audience, message, voice rules, positioning, customers, what to say to each, competitors, where to spend the time, the first four weeks, topics, posts a week and post ideas, best first. Null until one is made.", scope: "read", method: "GET", path: "/strategy", input: z.object({}),
    async run(ctx) { const row = await findStrategy(ctx.workspaceId); return { strategy: row ? showStrategy(row) : null }; },
  }),
  op({
    name: "strategy.create", summary: "Draft a content strategy from the person's own website. Reads up to 5 of its public pages, and pages elsewhere about its market where the server can search the web. Takes one website address: not a social profile, a GitHub page or a page on another network. Replaces the current strategy, but changes no settings until strategy.approve.", scope: "write", method: "POST", path: "/strategy",
    input: z.object({ link: z.string().trim().min(3).max(2000).describe("The address of their website, like yourcompany.com") }),
    async run(ctx, i) {
      const { row } = await makeStrategy(ctx.workspaceId, i.link, await readSite(i.link, ctx.workspaceId));
      return { strategy: showStrategy(row) };
    },
  }),
  op({
    name: "strategy.update", summary: "Change the content strategy. Fields you leave out stay as they are; topics and ideas are replaced as a whole. Changing anything but the ideas or posts a week needs strategy.approve again.", scope: "write", method: "PATCH", path: "/strategy",
    input: z.object({ about: z.string().max(2000), audience: z.string().max(1000), tone: z.string().max(1000), message: z.string().max(300), topics: z.array(topic).max(8), perWeek: z.int().min(1).max(7), ideas: z.array(idea).max(20),
      model: z.string().max(1000).describe("What they sell and how they charge"), features: z.array(z.string().max(200)).max(20), voice: z.array(z.string().max(300)).max(20).describe("Rules for sounding like them"), marketing: z.array(z.string().max(400)).max(10).describe("What to do first and why, in order"),
      rivals: z.array(competitor).max(10).describe("Who buyers compare them with"), ...plans }).partial(),
    run: async (ctx, i) => (await getDb()).transaction(async (tx) => {
      const [row] = await tx.select().from(s).where(eq(s.workspaceId, ctx.workspaceId)).for("update");
      if (!row) throw missingStrategy();
      // What the brand voice was given has changed, so it needs another yes.
      const again = i.about !== undefined || i.audience !== undefined || i.tone !== undefined || i.message !== undefined || i.topics !== undefined || i.model !== undefined || i.features !== undefined || i.voice !== undefined || i.position !== undefined || i.messages !== undefined;
      const [saved] = await tx.update(s).set({ plan: { ...row.plan, ...i }, ...(again ? { approvedAt: null } : {}), updatedAt: new Date() }).where(eq(s.workspaceId, ctx.workspaceId)).returning();
      return { strategy: showStrategy(saved) };
    }),
  }),
  op({
    name: "strategy.approve", summary: "Approve the content strategy. Puts its description, audience and tone in the brand voice. New drafts also follow its message. Publishes nothing. Next, use week.plan.", scope: "write", method: "POST", path: "/strategy/approve", input: z.object({}),
    run: async (ctx) => ({ strategy: showStrategy(await applyStrategy(ctx.workspaceId)) }),
  }),
];
