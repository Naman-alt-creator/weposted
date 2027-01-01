import { and, asc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { Issue, Plan, VersionContent, VersionStatus } from "@/db/schema";
import { formatOf, hasPlatform, platform } from "@/platforms";
import { blocked, checkVersion, withA } from "@/platforms/check";
import { AppError } from "./errors";
import { inForce } from "./rules";
import { dayKey } from "./time";
import { hasPublicUrl, loadMedia } from "./media";
import { sha256 } from "./crypto";

export type VersionRow = typeof schema.versions.$inferSelect;
export type PostRow = typeof schema.posts.$inferSelect;

/** Statuses in which content, media and timing can still change. */
export const EDITABLE: VersionStatus[] = ["draft", "scheduled", "failed", "needs_action"];
export const emptyContent = (): VersionContent => ({ title: "", text: "", parts: [] });
export const sourceHash = (p: { title: string; body: string }) => sha256(`${p.title}\n${p.body}`).slice(0, 16);

export async function getPost(workspaceId: string, id: string): Promise<PostRow> {
  const db = await getDb();
  const [row] = await db.select().from(schema.posts).where(and(eq(schema.posts.id, id), eq(schema.posts.workspaceId, workspaceId)));
  if (!row) throw new AppError("not_found", "WePosted can\'t find that post. It may have been deleted.");
  return row;
}

export async function getVersion(workspaceId: string, id: string): Promise<VersionRow> {
  const db = await getDb();
  const [row] = await db.select().from(schema.versions).where(and(eq(schema.versions.id, id), eq(schema.versions.workspaceId, workspaceId)));
  if (!row) throw new AppError("not_found", "WePosted can\'t find that version. It may have been deleted.");
  return row;
}

const shared = ({ model, features, voice, marketing, rivals, position, messages }: Plan) => ({ model, features, voice, marketing, rivals, position, messages });
export async function getBrand(workspaceId: string) {
  const db = await getDb();
  const [row] = await db.select().from(schema.brandVoices).innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.brandVoices.workspaceId)).leftJoin(schema.strategies, eq(schema.strategies.workspaceId, schema.brandVoices.workspaceId)).where(eq(schema.brandVoices.workspaceId, workspaceId));
  if (!row) throw new AppError("not_found", "This brand has no voice yet. Add one in Brand voice.");
  const lessons = await db.select({ rule: schema.lessons.rule }).from(schema.lessons).where(and(eq(schema.lessons.workspaceId, workspaceId), eq(schema.lessons.active, true))).orderBy(asc(schema.lessons.createdAt), asc(schema.lessons.id));
  // The one thing to be known for guides writing only once the strategy is approved.
  return { ...row.brand_voices, channelRules: inForce(row.brand_voices, dayKey(new Date(), row.workspaces.timezone)), lessons: lessons.map((l) => l.rule), message: row.strategies?.approvedAt ? row.strategies.plan.message : "", ...(row.strategies?.approvedAt ? { plan: shared(row.strategies.plan) } : {}) };
}

/** What someone approves: exactly this text, format, files and first comment. A change makes it something else. */
const seenHash = (v: VersionRow, comment: string) => sha256(JSON.stringify([v.format, v.content, v.mediaIds, comment])).slice(0, 24);

type Lookup = { approvals: (typeof schema.approvals.$inferSelect)[];  bannedWords: string[]; accounts: (typeof schema.accounts.$inferSelect)[]; media: (typeof schema.media.$inferSelect)[]; posts: PostRow[] };
async function lookups(workspaceId: string, rows: VersionRow[]): Promise<Lookup> {
  const db = await getDb();
  const mediaIds = [...new Set(rows.flatMap((r) => r.mediaIds))];
  const postIds = [...new Set(rows.map((r) => r.postId))];
  return {
    approvals: rows.length ? await db.select().from(schema.approvals).where(inArray(schema.approvals.versionId, rows.map((r) => r.id))) : [],
    bannedWords: (await getBrand(workspaceId)).bannedWords,
    accounts: await db.select().from(schema.accounts).where(eq(schema.accounts.workspaceId, workspaceId)),
    media: mediaIds.length ? await db.select().from(schema.media).where(and(eq(schema.media.workspaceId, workspaceId), inArray(schema.media.id, mediaIds))) : [],
    posts: postIds.length ? await db.select().from(schema.posts).where(inArray(schema.posts.id, postIds)) : [],
  };
}

function check(v: VersionRow, l: Lookup) {
  const media = v.mediaIds.flatMap((id) => l.media.find((m) => m.id === id) ?? []);
  const { issues, counts } = checkVersion({ platform: v.platform, format: v.format, content: v.content, media, settings: v.settings, bannedWords: l.bannedWords });
  if (media.length < v.mediaIds.length) issues.push({ level: "block", code: "media_gone", message: "An attached file was deleted. Remove it or attach another." });
  const p = platform(v.platform);
  const account = l.accounts.find((a) => a.id === v.accountId && a.status !== "disconnected");
  const setup: Issue[] = [];
  if (!account) setup.push({ level: "block", code: "no_account", message: `Connect ${withA(p.name).replace("A", "a")} account to publish this.` });
  else if (account.status === "expired") setup.push({ level: "block", code: "account_expired", message: `Reconnect your ${p.name} account to publish this.` });
  if (p.needsPublicMedia && media.length && account && !account.sandbox && !hasPublicUrl()) {
    setup.push({ level: "block", code: "no_public_url", message: `${p.name} downloads media from this server, so WEPOSTED_URL must be a public https address.` });
  }
  const comment = p.firstComment ? (l.posts.find((x) => x.id === v.postId)?.firstComment.trim() ?? "") : "";
  if (comment && p.measure(comment) > p.maxText) issues.push({ level: "block", code: "comment_long", message: `The first comment is ${p.measure(comment)} characters. ${p.name} allows ${p.maxText}.` });
  return { issues, setup, counts, media, account, comment };
}

/** Versions as the API returns them, with live checks and everything a preview needs. */
export async function present(workspaceId: string, rows: VersionRow[]) {
  const l = await lookups(workspaceId, rows);
  return rows.filter((v) => hasPlatform(v.platform)).map((v) => {
    const c = check(v, l);
    const p = platform(v.platform);
    const post = l.posts.find((x) => x.id === v.postId);
    const issues = [...c.issues, ...c.setup, ...v.notes];
    const seen = seenHash(v, c.comment);
    const said = l.approvals.find((a) => a.versionId === v.id && a.seen === seen);
    return {
      id: v.id, postId: v.postId, postTitle: post?.title ?? "", platform: v.platform, platformName: p.name, format: v.format, body: formatOf(p, v.format).body,
      account: c.account ? { id: c.account.id, handle: c.account.handle, name: c.account.name, avatar: c.account.avatar, status: c.account.status, sandbox: c.account.sandbox } : null,
      content: v.content,
      media: c.media.map((m) => ({ id: m.id, kind: m.kind, mime: m.mime, width: m.width, height: m.height, alt: m.alt, url: `/api/media/${m.id}` })),
      settings: v.settings, firstComment: c.comment, lengths: c.counts, issues, ready: !blocked(issues),
      own: !v.written, edited: v.edited, outdated: Boolean(post && v.sourceHash && v.sourceHash !== sourceHash(post)),
      seen, approval: said ? { decision: said.decision, by: said.byName, note: said.note, at: said.createdAt } : null,
      status: v.status, scheduledAt: v.scheduledAt, publishedAt: v.publishedAt, url: v.externalUrl,
      composeUrl: v.status === "needs_action" && c.account && p.composeUrl ? p.composeUrl(c.account, v.format) : null,
      error: v.errorMessage ? { code: v.errorCode, message: v.errorMessage } : null,
      createdAt: v.createdAt, updatedAt: v.updatedAt,
    };
  });
}

/** Throws unless a version can be published as it stands. */
export async function assertReady(workspaceId: string, v: VersionRow) {
  platform(v.platform);
  const [shown] = await present(workspaceId, [v]);
  const problems = shown.issues.filter((i) => i.level === "block");
  if (problems.length) throw new AppError("invalid", `${shown.platformName}: ${problems.map((i) => i.message).join(" ")}`, problems);
}

/** Every platform-format change goes through here so a version can't hold an unknown format or someone else's files. */
export async function validateShape(workspaceId: string, v: { platform: string; format: string; mediaIds: string[] }) {
  formatOf(platform(v.platform), v.format);
  await loadMedia(workspaceId, v.mediaIds);
}

/** The original decides the starting format: the first one its files fit, unless told otherwise. */
export function formatForMedia(platformId: string, kinds: string[]): string {
  const p = platform(platformId);
  const fits = p.formats.find((f) => kinds.length >= f.media.min && kinds.length <= f.media.max && kinds.every((k) => (f.media.kinds as string[]).includes(k)));
  return (fits ?? p.formats[0]).id;
}
