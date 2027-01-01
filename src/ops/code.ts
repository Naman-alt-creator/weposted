import { z } from "zod";
import { MAX_ASKS, aeoOf, runAeo, suggestAsks } from "@/core/aeo";
import { briefOf, codeOf, PER_PULL, proposeFixes, refreshCode } from "@/core/code";
import { chooseRepo, connectKey, disconnectCode, startGithub } from "@/core/code-host";
import { releasesOf, setReleases } from "@/core/releases";
import { op } from "./define";

const link = z.string().trim().max(500).describe("The home page of the person's own website. Uses the one from last time, or the brand's website, when left out");
const ids = z.array(z.string().max(100)).min(1).max(30).optional();

export const codeOps = [
  // ---------- SEO agent: answers on the pages ----------
  op({
    name: "aeo.get", summary: "Get the SEO agent's last answer check: which of people's questions the brand's own pages answer directly, which answers are hard to find or missing, and a short answer to paste for each. Null until aeo.check has run.", scope: "read", method: "GET", path: "/aeo", input: z.object({}),
    run: (ctx) => aeoOf(ctx.workspaceId),
  }),
  op({
    name: "aeo.questions", summary: "Suggest the questions the brand's website should answer, from its own pages and, with Search Console connected, from searches Google showed it for. Replaces the saved questions. Next, use aeo.check.", scope: "write", method: "POST", path: "/aeo/questions",
    input: z.object({ link: link.optional() }), run: (ctx, i) => suggestAsks(ctx.workspaceId, i.link),
  }),
  op({
    name: "aeo.check", summary: "Read the brand's own pages and see whether they answer each question in a few plain sentences. Writes the answers that are missing, only from facts on the pages, and says what only the person can add. Changes nothing on the site. Counts toward the plan's answer checks. Takes up to a minute.", scope: "write", method: "POST", path: "/aeo/check",
    input: z.object({ link: link.optional(), questions: z.array(z.string().trim().max(200)).max(MAX_ASKS).optional().describe("Uses the saved ones when left out") }), run: (ctx, i) => runAeo(ctx.workspaceId, i),
  }),
  // ---------- Coding agent ----------
  op({
    name: "code.get", summary: "Get the Coding agent: the GitHub repository it may propose changes to, what the other agents found that code can fix (tasks), what a person has to do (byHand), and its pull requests with every change.", scope: "read", method: "GET", path: "/code", input: z.object({}),
    run: (ctx) => codeOf(ctx.workspaceId),
  }),
  op({
    name: "code.brief", summary: "Get the same fixes as one text to paste into a coding tool or send to a developer, for a site that isn't on GitHub. Uses no AI.", scope: "read", method: "POST", path: "/code/brief",
    input: z.object({ ids: ids.describe("Ids of tasks from code.get. All the picked ones when left out") }), run: async (ctx, i) => ({ text: await briefOf(ctx.workspaceId, i.ids) }),
  }),
  op({
    name: "code.fix", summary: `Read the connected repository, write the smallest changes that fix up to ${PER_PULL} tasks, and open one pull request on GitHub. The website changes only when the person merges it. On a public repository everyone can see it. Counts toward the plan's pull requests. Takes up to three minutes.`, scope: "publish", method: "POST", path: "/code/fix",
    input: z.object({ ids: ids.describe("Ids of tasks from code.get, the most important first. The first picked ones when left out") }), run: (ctx, i) => proposeFixes(ctx.workspaceId, i.ids),
  }),
  op({
    name: "code.refresh", summary: "Look up on GitHub whether the open pull request was merged or closed.", scope: "write", method: "POST", path: "/code/refresh", input: z.object({}),
    run: (ctx) => refreshCode(ctx.workspaceId),
  }),
  op({
    name: "code.connect", summary: "Start connecting GitHub through this server's GitHub App. Returns a GitHub address for the person to open, where they pick the repositories.", scope: "account", method: "POST", path: "/code/connect", input: z.object({}),
    run: (ctx) => startGithub(ctx.workspaceId, ctx.userId),
  }),
  op({
    name: "code.key", summary: "Connect one GitHub repository with a fine-grained key that has Contents and Pull requests set to read and write.", scope: "account", method: "POST", path: "/code/key",
    input: z.object({ repo: z.string().trim().min(3).max(300).describe("Such as yourname/website"), key: z.string().trim().min(20).max(500) }), run: async (ctx, i) => { await connectKey(ctx.workspaceId, i); return codeOf(ctx.workspaceId); },
  }),
  op({
    name: "code.choose", summary: "Pick which of the allowed repositories the brand's website is made from.", scope: "account", method: "PUT", path: "/code",
    input: z.object({ repo: z.string().max(300) }), run: async (ctx, i) => { await chooseRepo(ctx.workspaceId, i.repo); return codeOf(ctx.workspaceId); },
  }),
  op({
    name: "releases.get", summary: "Get which GitHub repository WePosted watches for releases, and what came of the last look. Each new release becomes one draft in the Agents Feed.", scope: "read", method: "GET", path: "/releases", input: z.object({}),
    run: (ctx) => releasesOf(ctx.workspaceId),
  }),
  op({
    name: "releases.set", summary: "Choose the repository whose releases become posts, or switch it on or off. Only releases published from then on count, and each post uses one AI draft. Nothing goes out without a yes.", scope: "write", method: "PUT", path: "/releases",
    input: z.object({ repo: z.string().max(300).optional().describe("One of the repositories from releases.get"), on: z.boolean().optional() }), run: (ctx, i) => setReleases(ctx.workspaceId, i),
  }),
  op({
    name: "code.disconnect", summary: "Disconnect GitHub and delete the stored key. Pull requests that are open stay on GitHub.", scope: "account", method: "DELETE", path: "/code", destructive: true, input: z.object({}),
    run: async (ctx) => { await disconnectCode(ctx.workspaceId); return { disconnected: true }; },
  }),
];
