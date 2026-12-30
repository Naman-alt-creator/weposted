import { z } from "zod";
import { getAgent, listAgents, MAX_RULES, updateAgent } from "@/core/agents";
import { samplePost } from "@/core/sample";
import { op } from "./define";

const platform = z.string().describe("Platform id; see platforms.list");
export const agentOps = [
  op({
    name: "agents.list", summary: "List the agents at work, one for each connected channel, with the rules the person gave them. An agent writes every version for its channel.", scope: "read", method: "GET", path: "/agents", input: z.object({}),
    run: async (ctx) => ({ agents: await listAgents(ctx.workspaceId) }),
  }),
  op({
    name: "agents.get", summary: "Get one channel's agent: what it knows about the platform and where that comes from, the person's rules, its next posts and its best ones.", scope: "read", method: "GET", path: "/agents/{platform}", input: z.object({ platform }),
    run: (ctx, i) => getAgent(ctx.workspaceId, i.platform),
  }),
  op({
    name: "agents.update", summary: "Give one channel's agent an instruction, or change or remove one. It can apply always or until a day, and can take the place of an instruction for every channel. Other channels keep theirs.", scope: "write", method: "PATCH", path: "/agents/{platform}",
    input: z.object({
      platform,
      add: z.string().max(500).optional().describe("One instruction, added under the ones it has"),
      until: z.string().nullable().optional().describe("With add: the last day it applies, as YYYY-MM-DD. null means always"),
      instead: z.string().max(2000).optional().describe("With add: the instruction for every channel that this one takes the place of here, word for word"),
      replace: z.string().max(1000).optional().describe("With add: this agent's instruction to change, word for word"),
      remove: z.string().max(1000).optional().describe("This agent's instruction to remove, word for word"),
      rules: z.string().max(MAX_RULES).optional().describe("Replaces all of this agent's instructions, one per line. Empty removes them"),
    }),
    run: (ctx, i) => updateAgent(ctx.workspaceId, i.platform, i),
  }),
  op({
    name: "agents.sample", summary: "Write a sample post as one channel's agent, following its instructions. It is made from the latest post, or the best idea in the strategy. Uses one AI draft and saves nothing.", scope: "write", method: "POST", path: "/agents/{platform}/sample", input: z.object({ platform }),
    run: (ctx, i) => samplePost(ctx.workspaceId, i.platform),
  }),
];
