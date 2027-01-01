import { z } from "zod";
import { AppError } from "@/core/errors";
import { getDb, schema } from "@/db";
import { accountOps } from "./accounts";
import { agentOps } from "./agents";
import { billingOps } from "./billing";
import { codeOps } from "./code";
import { chatOps } from "./chat";
import { contentOps } from "./content";
import { fileOps } from "./files";
import { lessonOps } from "./lessons";
import { libraryOps } from "./library";
import { approvalLinksOn } from "@/core/plans";
import type { Caller, Context, Operation } from "./define";
import { searchOps } from "./search";
import { strategyOps } from "./strategy";
import { teamOps } from "./team";
import { feedOps } from "./feed";
import { weekOps } from "./week";
import { workspaceOps } from "./workspace";

export const OPERATIONS: Operation[] = [...workspaceOps, ...feedOps, ...strategyOps, ...fileOps, ...weekOps, ...lessonOps, ...agentOps, ...searchOps, ...codeOps, ...chatOps, ...accountOps, ...contentOps, ...libraryOps, ...teamOps, ...billingOps].filter((o) => approvalLinksOn() || !o.name.startsWith("approvals."));
export type { Caller, Operation } from "./define";

export const inputSchema = (o: Operation) => {
  const { $schema: _, ...json } = z.toJSONSchema(o.input, { io: "input" }) as Record<string, unknown>;
  return json as { type: "object"; properties: Record<string, Record<string, unknown>>; required?: string[] };
};

/** Text pasted from some programs holds invisible zero characters, which the database can't store. */
const withoutZeros = (input: unknown) => (JSON.stringify(input)?.includes("\\u0000") ? JSON.parse(JSON.stringify(input), (_k, v) => (typeof v === "string" ? v.replaceAll("\0", "") : v)) : input);

/** The one way to run an operation. Every interface goes through these permission, input and audit steps. */
export async function runOperation(o: Operation, caller: Caller, rawInput: unknown): Promise<unknown> {
  if (!caller.scopes.includes(o.scope)) {
    throw new AppError("forbidden", o.scope === "account" ? "This can only be done by signing in to WePosted." : `This API key doesn't have the ${o.scope} permission.`);
  }
  if (!caller.workspaceId && !o.withoutWorkspace) throw new AppError("conflict", "Set up your brand first.");
  const parsed = o.input.safeParse(withoutZeros(rawInput ?? {}));
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => ({ field: i.path.join("."), message: i.message }));
    throw new AppError("invalid", details.map((d) => (d.field ? `${d.field}: ${d.message}` : d.message)).join(" "), details);
  }
  const result = await o.run(caller as Context, parsed.data as never);
  const workspaceId = caller.workspaceId ?? (result as { id?: string } | null)?.id;
  if (o.scope !== "read" && o.method !== "GET" && workspaceId && !["workspace.delete", "account.delete"].includes(o.name)) {
    const target = (parsed.data as { id?: string }).id ?? (result as { id?: string } | null)?.id;
    await (await getDb()).insert(schema.auditLog).values({ workspaceId, userId: caller.userId, via: caller.via, action: o.name, target });
  }
  return result;
}
