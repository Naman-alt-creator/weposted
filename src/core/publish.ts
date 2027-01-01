import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { hasPlatform, platform } from "@/platforms";
import { sandboxPublish } from "@/platforms/sandbox";
import type { PublishContext } from "@/platforms/types";
import { freshAccount, markExpired, sessionFor } from "./accounts";
import { AppError, OutOfCredit, PlatformError, StillProcessing } from "./errors";
import { canRetry, type Job } from "./jobs";
import { loadMedia, publishable } from "./media";
import { notify } from "./notify";
import { assertCanPublish, ownApp } from "./plans";
import { progressTracker } from "./progress";
import { assertReady, getPost, type VersionRow } from "./versions";
import { report } from "./trouble";

async function attempt(v: VersionRow, outcome: string, code?: string, message?: string) {
  const db = await getDb();
  await db.insert(schema.publishAttempts).values({ workspaceId: v.workspaceId, versionId: v.id, outcome, code, message });
}

export async function runPublish(job: Job) {
  const db = await getDb();
  const [v] = await db.select().from(schema.versions).where(eq(schema.versions.id, String(job.payload.versionId)));
  if (!v || v.status !== "publishing") return; // deleted, or already handled
  if (!hasPlatform(v.platform)) {
    await db.update(schema.versions).set({ status: "failed", errorCode: "invalid", errorMessage: `This server no longer supports ${v.platform}.`, updatedAt: new Date() }).where(eq(schema.versions.id, v.id));
    return;
  }
  const p = platform(v.platform);
  const setStatus = (values: Partial<typeof schema.versions.$inferInsert>) =>
    db.update(schema.versions).set({ ...values, updatedAt: new Date() }).where(and(eq(schema.versions.id, v.id), eq(schema.versions.status, "publishing")));

  try {
    await assertReady(v.workspaceId, v);
    if (p.publishing === "assisted") {
      await setStatus({ status: "needs_action" });
      await attempt(v, "needs_action");
      await notify(v.workspaceId, {
        type: "needs_action", versionId: v.id, title: `Your ${p.name} post is ready to publish`,
        body: `${p.name} doesn't let apps publish. Copy the finished post, publish it there, then mark it as published.`,
      });
      return;
    }
    await assertCanPublish(v, new Date(), true);
    const account = await freshAccount(v.accountId!);
    const ctx: PublishContext = {
      ...sessionFor(account), ...progressTracker(v), format: v.format, content: v.content, settings: p.settings ? (p.settings.parse(v.settings) as Record<string, unknown>) : {}, media: (await loadMedia(v.workspaceId, v.mediaIds)).map(publishable),
      firstComment: p.firstComment ? (await getPost(v.workspaceId, v.postId)).firstComment.trim() || undefined : undefined,
    };
    const result = account.sandbox ? await sandboxPublish(p.id, ctx) : await p.publish!(ctx);
    await setStatus({ status: "published", publishedAt: new Date(), externalId: result.externalId, externalUrl: result.url ?? null, errorCode: null, errorMessage: null });
    await attempt(v, "published");
    // An article now has an address, so posts about it can link there.
    if (result.url && p.group === "blog" && !account.sandbox) await db.update(schema.articles).set({ url: result.url }).where(and(eq(schema.articles.workspaceId, v.workspaceId), eq(schema.articles.postId, v.postId), eq(schema.articles.url, ""))).catch((e) => console.error("[article address]", e));
  } catch (e) {
    if (e instanceof StillProcessing) throw e;
    const kind = e instanceof PlatformError ? e.kind : e instanceof AppError ? (e.code === "plan" ? "plan" : "invalid") : "temporary";
    const known = e instanceof PlatformError || e instanceof AppError;
    if (!known) await report(`publishing to ${v.platform}`, e);
    else if (e instanceof OutOfCredit && v.accountId) {
      const [a] = await db.select().from(schema.accounts).where(eq(schema.accounts.id, v.accountId));
      if (a && !ownApp(a)) await report(`publishing to ${v.platform}`, e); // with an app of their own, it is theirs to top up
    }
    const message = known ? (e as Error).message : "WePosted hit an unexpected error while publishing this. Look at the channel first, then retry if the post isn't there.";
    if (e instanceof PlatformError && e.kind === "auth" && v.accountId) {
      const [a] = await db.select().from(schema.accounts).where(eq(schema.accounts.id, v.accountId));
      if (a) await markExpired(a);
    }
    if (!(e instanceof AppError) && canRetry(job, e)) {
      await attempt(v, "retry", kind, message);
      throw e;
    }
    await setStatus({ status: "failed", errorCode: kind, errorMessage: message });
    await attempt(v, "failed", kind, message);
    await notify(v.workspaceId, {
      type: "publish_failed", versionId: v.id,
      title: kind === "uncertain" ? `Check ${p.name}: a post may or may not be live` : `Your ${p.name} post wasn't published`, body: message,
    });
    // The failure is recorded on the version, so the job itself is finished.
  }
}
