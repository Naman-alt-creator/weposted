// What only the person can do, most pressing first: posts that got stuck, accounts to connect. What the agents made waits in the feed (feed.ts).
import { and, asc, desc, eq, gte, inArray, ne, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { hasPlatform, platform } from "@/platforms";
import { dayKey, monday } from "./time";

const [a, p, v, w] = [schema.accounts, schema.posts, schema.versions, schema.weeks];

export type Todo = {
  kind: "failed" | "needs_action" | "reconnect" | "strategy" | "approve_strategy" | "connect" | "plan_week";
  title: string; detail: string; platform?: string; postId?: string; versionId?: string;
};

export async function todo(workspaceId: string, now = new Date()): Promise<Todo[]> {
  const db = await getDb();
  const [[workspace], [strategy], accounts, stuck] = await Promise.all([
    db.select({ tz: schema.workspaces.timezone, autoPlan: schema.workspaces.autoPlan }).from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId)),
    db.select({ approvedAt: schema.strategies.approvedAt }).from(schema.strategies).where(eq(schema.strategies.workspaceId, workspaceId)),
    db.select({ platform: a.platform, handle: a.handle, status: a.status }).from(a).where(and(eq(a.workspaceId, workspaceId), ne(a.status, "disconnected"))).orderBy(asc(a.createdAt)),
    db.select({ id: v.id, postId: v.postId, platform: v.platform, status: v.status, error: v.errorMessage, title: p.title, body: sql<string>`left(${p.body}, 200)` }).from(v).innerJoin(p, eq(p.id, v.postId))
      .where(and(eq(v.workspaceId, workspaceId), inArray(v.status, ["failed", "needs_action"]))).orderBy(desc(v.updatedAt)).limit(20),
  ]);
  const list: Todo[] = [];
  const known = <T extends { platform: string }>(rows: T[]) => rows.filter((r) => hasPlatform(r.platform)).map((r) => ({ ...r, on: platform(r.platform).name }));
  const label = (r: { title: string; body: string }) => (r.title.trim() || r.body.trim().split("\n")[0]).slice(0, 80) || "Untitled";
  for (const s of known(stuck)) {
    const at = { platform: s.platform, postId: s.postId, versionId: s.id };
    if (s.status === "failed") list.push({ kind: "failed", title: `${label(s)} didn't go out on ${s.on}`, detail: s.error ?? "", ...at });
    else list.push({ kind: "needs_action", title: `Publish ${label(s)} on ${s.on}`, detail: `${s.on} doesn't let apps publish. The text is ready to copy.`, ...at });
  }
  for (const x of known(accounts)) if (x.status === "expired") list.push({ kind: "reconnect", title: `Reconnect ${x.on}`, detail: `${x.handle} was signed out. Nothing goes out there until you do.`, platform: x.platform });

  if (!strategy) list.push({ kind: "strategy", title: "Add your website", detail: "WePosted reads it, writes your strategy and puts the agents to work." });
  else if (!strategy.approvedAt) list.push({ kind: "approve_strategy", title: "Read and approve your strategy", detail: "You changed it. The agents follow it once you say yes." });
  if (!accounts.length) list.push({ kind: "connect", title: "Connect where you post", detail: "Approved posts can only go out on an account of yours." });
  if (strategy?.approvedAt && accounts.length && !workspace.autoPlan) {
    const current = monday(dayKey(now, workspace.tz));
    const [any] = await db.select({ starts: w.starts }).from(w).where(and(eq(w.workspaceId, workspaceId), gte(w.starts, current))).limit(1);
    if (!any) list.push({ kind: "plan_week", title: "Plan your week", detail: "WePosted picks the ideas and times, and writes the posts for you to read." });
  }
  return list;
}
