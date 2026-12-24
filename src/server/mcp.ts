import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { AppError, PlatformError } from "@/core/errors";
import { OPERATIONS, runOperation, type Caller } from "@/ops";
import { errorResponse } from "./api";
import { callerFromKey } from "./caller";

const INSTRUCTIONS = `WePosted writes one post and adapts it for each social platform, then schedules and publishes it.
Usual flow: ai_generate or the person's own text -> posts_create -> posts_adapt -> show the person each version -> versions_update for changes -> posts_schedule.
Publishing is real and public. Before posts_schedule or versions_retry, show the person the exact text for each platform and get a clear yes.
Each version lists issues: "block" ones must be fixed before it can be scheduled, and "warn" ones, such as facts that aren't in the original, should be pointed out to the person.
Times without an offset are in the workspace timezone (workspace_get). Numbers that are null in analytics are not reported by that platform; don't treat them as zero.`;

/** Tools come straight from the operation registry, limited to what this key may do. */
export function buildMcpServer(caller: Caller): McpServer {
  const server = new McpServer({ name: "weposted", version: "1.0.0" }, { instructions: INSTRUCTIONS });
  for (const o of OPERATIONS) {
    if (!caller.scopes.includes(o.scope)) continue;
    server.registerTool(
      o.name.replace(".", "_"),
      {
        description: o.summary, inputSchema: o.input,
        annotations: { readOnlyHint: o.scope === "read", destructiveHint: Boolean(o.destructive) || o.scope === "publish", openWorldHint: o.scope === "publish" },
      },
      async (input: unknown) => {
        try {
          const result = (await runOperation(o, caller, input)) ?? {};
          return { content: [{ type: "text" as const, text: JSON.stringify(result) }] };
        } catch (e) {
          const known = e instanceof AppError || e instanceof PlatformError;
          if (!known) console.error("[mcp]", o.name, e);
          return { isError: true, content: [{ type: "text" as const, text: known ? e.message : "WePosted hit an unexpected error. Check whether the change was made before trying again." }] };
        }
      },
    );
  }
  return server;
}

/** MCP over HTTP. Only API keys are accepted, never browser sessions. */
export async function handleMcp(req: Request): Promise<Response> {
  try {
    const caller = await callerFromKey(req);
    if (!caller) throw new AppError("unauthorized", "Send a WePosted API key as a Bearer token.");
    return await createMcpHandler(() => buildMcpServer(caller)).fetch(req);
  } catch (e) {
    return errorResponse(e);
  }
}
