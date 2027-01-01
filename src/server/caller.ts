import { and, asc, eq, gt, isNull, lt, or } from "drizzle-orm";
import { mayUse } from "@/core/access";
import { sha256 } from "@/core/crypto";
import { AppError } from "@/core/errors";
import { countCall, countChange } from "@/core/limits";
import { baseUrl } from "@/core/media";
import { mayWorkIn } from "@/core/plans";
import { getDb, schema } from "@/db";
import type { Caller, Scope } from "@/ops/define";

export async function callerFromKey(req: Request): Promise<Caller | null> {
  const key = req.headers.get("authorization")?.match(/^Bearer\s+(wep_[\w-]+)$/i)?.[1];
  if (!key) return null;
  const k = schema.apiKeys;
  const db = await getDb();
  // The key stops working if its owner leaves the workspace or may no longer use this server.
  const [row] = await db.select({ key: k, email: schema.users.email, role: schema.members.role }).from(k)
    .innerJoin(schema.members, and(eq(schema.members.workspaceId, k.workspaceId), eq(schema.members.userId, k.userId)))
    .innerJoin(schema.users, eq(schema.users.id, k.userId))
    .where(and(eq(k.hash, sha256(key)), isNull(k.revokedAt), or(isNull(k.expiresAt), gt(k.expiresAt, new Date()))));
  if (!row || !mayUse(row.email) || !mayWorkIn(row.role)) throw new AppError("unauthorized", "This API key isn't valid.");
  await countCall(row.key.userId);
  await db.update(k).set({ lastUsedAt: new Date() }).where(and(eq(k.id, row.key.id), or(isNull(k.lastUsedAt), lt(k.lastUsedAt, new Date(Date.now() - 60_000)))));
  return { userId: row.key.userId, workspaceId: row.key.workspaceId, via: "api", scopes: row.key.scopes.filter((s): s is Scope => s !== "account") };
}

export async function callerFromUser(userId: string): Promise<Caller> {
  const [m, u] = [schema.members, schema.users];
  // The brand they have open, else their oldest one.
  const rows = await (await getDb()).select({ id: m.workspaceId, role: m.role, open: u.workspaceId }).from(m).innerJoin(u, eq(u.id, m.userId)).where(eq(m.userId, userId)).orderBy(asc(m.createdAt));
  const mine = rows.filter((r) => mayWorkIn(r.role)), workspaceId = (mine.find((r) => r.id === r.open) ?? mine[0])?.id ?? null;
  return { userId, workspaceId, via: "web", scopes: ["read", "write", "publish", "account"] };
}

/** Browsers send cookies with requests from other sites, so signed-in changes must come from our own pages. */
export function assertSameOrigin(req: Request) {
  if (req.method === "GET" || req.method === "HEAD") return;
  const origin = req.headers.get("origin");
  const allowed = [new URL(baseUrl()).host, req.headers.get("host")];
  let host: string | null = null;
  try { host = origin ? new URL(origin).host : null; } catch { /* "null" origins are refused below */ }
  if (!host || !allowed.includes(host)) throw new AppError("forbidden", "This request came from another site.");
}

/** Who is calling: an API key, or the person signed in to the web app. */
export async function getCaller(req: Request, signedInUser: () => Promise<string | null>): Promise<Caller> {
  const byKey = await callerFromKey(req);
  if (byKey) return byKey;
  const userId = await signedInUser();
  if (!userId) throw new AppError("unauthorized", "Sign in, or send an API key as a Bearer token.");
  assertSameOrigin(req);
  if (req.method !== "GET" && req.method !== "HEAD") await countChange(userId);
  return callerFromUser(userId);
}
