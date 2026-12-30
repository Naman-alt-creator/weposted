import { and, desc, eq, sql } from "drizzle-orm";
import { adapt } from "@/ai/writer";
import { getDb, schema } from "@/db";
import { formatOf, platform } from "@/platforms";
import { accountsOf, shown } from "./agents";
import { AppError } from "./errors";
import { takeDraft } from "./plans";
import { lookOf } from "./team";
import { getBrand } from "./versions";

/** A sample of how this agent writes under its rules: the latest post, or the best idea, rewritten for its channel. Saves nothing. */
export async function samplePost(workspaceId: string, platformId: string) {
  const p = platform(platformId);
  const db = await getDb();
  const [brand, [post], [strategy], accounts] = await Promise.all([
    getBrand(workspaceId),
    db.select({ title: schema.posts.title, body: schema.posts.body }).from(schema.posts).where(and(eq(schema.posts.workspaceId, workspaceId), sql`length(trim(${schema.posts.body})) > 0`)).orderBy(desc(schema.posts.updatedAt)).limit(1),
    db.select({ plan: schema.strategies.plan }).from(schema.strategies).where(eq(schema.strategies.workspaceId, workspaceId)),
    accountsOf(workspaceId),
  ]);
  const idea = strategy?.plan.ideas.find((x) => !x.postId);
  const [from, original] = post ? ["post" as const, post] : idea ? ["idea" as const, { title: idea.title, body: [idea.angle, ...idea.lines].filter(Boolean).join("\n\n") }] : ["about" as const, { title: "", body: brand.about }];
  if (!original.body.trim()) throw new AppError("invalid", "Write a post first, or say what you do in Brand voice. The sample is written from that.");
  const giveBack = await takeDraft(workspaceId);
  try {
    const { format, content } = await adapt(brand, { platform: p.id, original, media: [] });
    const account = accounts.find((x) => x.platform === p.id);
    return { platform: p.id, platformName: p.name, from, title: original.title, format, body: formatOf(p, format).body, content, look: lookOf(p.id, format), account: account ? shown(account) : null };
  } catch (e) { await giveBack(); throw e; }
}
