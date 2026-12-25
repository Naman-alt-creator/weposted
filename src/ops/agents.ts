import { z } from "zod";
import { getAgent, listAgents, MAX_RULES, updateAgent } from "@/core/agents";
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
    name: "agents.update", summary: "Change the rules one channel's agent follows. Other channels keep theirs.", scope: "write", method: "PATCH", path: "/agents/{platform}",
    input: z.object({ platform, rules: z.string().max(MAX_RULES).optional().describe("Replaces this agent's rules. Empty removes them"), add: z.string().max(500).optional().describe("One more rule, added under the ones it has") }),
    run: (ctx, i) => updateAgent(ctx.workspaceId, i.platform, i),
  }),
];
