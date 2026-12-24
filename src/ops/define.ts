import type { z } from "zod";

/**
 * What a caller may do. API keys hold some of these; signed-in people hold all of them.
 * - read: look at anything
 * - write: create and change drafts, use the AI
 * - publish: schedule and publish, or change something already scheduled
 * - account: connect accounts and manage keys. Only for people in the app, never for API keys.
 */
export const KEY_SCOPES = ["read", "write", "publish"] as const;
export type Scope = (typeof KEY_SCOPES)[number] | "account";

export type Caller = { userId: string; workspaceId: string | null; via: "web" | "api"; scopes: Scope[] };
export type Context = Caller & { workspaceId: string };

/**
 * One thing WePosted can do. Everything in the registry is available from the REST API, the MCP server and
 * the CLI without further code: names, checks, help text and permissions all come from this definition.
 */
export type Operation = {
  /** group.action, which becomes the MCP tool group_action and the command `weposted group action`. */
  name: string;
  summary: string;
  scope: Scope;
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  /** {placeholders} are filled from the input fields of the same name. */
  path: string;
  input: z.ZodObject;
  /** Removes something or can't be undone. */
  destructive?: boolean;
  /** Works before the person has a workspace. */
  withoutWorkspace?: boolean;
  run(ctx: Context, input: never): Promise<unknown>;
};

export function op<T extends z.ZodObject>(o: Omit<Operation, "input" | "run"> & { input: T; run(ctx: Context, input: z.infer<T>): Promise<unknown> }): Operation {
  return o as unknown as Operation;
}
