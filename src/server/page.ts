import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { currentUser } from "@/auth";
import { AppError } from "@/core/errors";
import { OPERATIONS, runOperation } from "@/ops";
import { callerFromUser } from "./caller";

/** The signed-in person and their workspace. Sends them to sign in or finish setup when either is missing. */
export const viewer = cache(async () => {
  const user = await currentUser();
  if (!user) redirect("/signin");
  const caller = await callerFromUser(user.id);
  if (!caller.workspaceId) redirect("/onboarding");
  return { user, caller };
});

/** Run an operation for a page. Screens use the same operations, checks and JSON as the API. */
export async function load<T>(name: string, input: Record<string, unknown> = {}): Promise<T> {
  const { caller } = await viewer();
  const o = OPERATIONS.find((x) => x.name === name);
  if (!o) throw new Error(`Unknown operation ${name}`);
  try {
    return JSON.parse(JSON.stringify(await runOperation(o, caller, input))) as T;
  } catch (e) {
    if (e instanceof AppError && e.code === "not_found") notFound();
    throw e;
  }
}
