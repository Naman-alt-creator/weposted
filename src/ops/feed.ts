import { z } from "zod";
import { analysisOf, startAnalysis } from "@/core/analysis";
import { answerItem, approveItem, feedOf, useItem } from "@/core/feed";
import { op } from "./define";

const id = z.string().min(3).max(200).describe("The id of the item, from feed.list");

export const feedOps = [
  op({
    name: "analysis.start", summary: "Give WePosted the person's own website. It reads the public pages, writes the strategy, voice guide and competitor comparison every agent works from, checks the site for search and AI answers, and puts the agents to work on their first drafts. Replaces the current strategy when a website is given. Without one, it tries again what failed or waited for a plan. Runs in the background for a few minutes, so look at analysis.get. Publishes nothing.", scope: "write", method: "POST", path: "/analysis",
    input: z.object({ link: z.string().trim().min(3).max(2000).optional().describe("The address of their website, like yourcompany.com"),
      wait: z.boolean().optional().describe("Check the site now, but write the strategy only when this is called again without a link. For asking the person about their goals meanwhile") }),
    run: (ctx, i) => startAnalysis(ctx.workspaceId, i.link, i.wait),
  }),
  op({
    name: "analysis.get", summary: "How far the website analysis is: each step with its state and what it found. Null until analysis.start.", scope: "read", method: "GET", path: "/analysis", input: z.object({}),
    run: async (ctx) => ({ analysis: await analysisOf(ctx.workspaceId) }),
  }),
  op({
    name: "feed.list", summary: "The Agents Feed: every draft and fix the agents made that waits for the person. Posts, articles, Reddit replies, SEO and GEO fixes to paste, and the open pull request. can says what may be done with each. state is held when the editor found a post not worth posting, and text then says why.", scope: "read", method: "GET", path: "/feed", input: z.object({}),
    run: async (ctx) => ({ items: await feedOf(ctx.workspaceId) }),
  }),
  op({
    name: "feed.approve", summary: "Approve one post from the feed. It goes out for real at its planned time on every channel it was written for, so only use it when the person has read it.", scope: "publish", method: "POST", path: "/feed/approve", input: z.object({ id }),
    run: (ctx, i) => approveItem(ctx.workspaceId, i.id),
  }),
  op({
    name: "feed.use", summary: "Use a post the editor set aside (state is held). It is written for each channel and comes back to the feed for a yes. Publishes nothing.", scope: "write", method: "POST", path: "/feed/use", input: z.object({ id }),
    run: async (ctx, i) => { await useItem(ctx.workspaceId, i.id); return { id: i.id, state: "writing" }; },
  }),
  op({
    name: "feed.done", summary: "Mark a fix, article or reply from the feed as done, once the person has used it.", scope: "write", method: "POST", path: "/feed/done", input: z.object({ id }),
    run: async (ctx, i) => { await answerItem(ctx.workspaceId, i.id, "done"); return { id: i.id, state: "done" }; },
  }),
  op({
    name: "feed.skip", summary: "Take something out of the feed because it isn't wanted. A post's text stays in the drafts.", scope: "write", method: "POST", path: "/feed/skip", input: z.object({ id }),
    run: async (ctx, i) => { await answerItem(ctx.workspaceId, i.id, "skipped"); return { id: i.id, state: "skipped" }; },
  }),
];
