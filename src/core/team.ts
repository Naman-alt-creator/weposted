// Who else works in a brand, and what clients say about its posts.
import { and, asc, desc, eq, gt, inArray } from "drizzle-orm";
import { getDb, schema, type DB } from "@/db";
import { formatOf, platform } from "@/platforms";
import { linkToken, readLinkToken } from "./crypto";
import { AppError } from "./errors";
import { baseUrl, signedMediaUrl } from "./media";
import { notify } from "./notify";
import { assertTeam, billingOn, mayWorkIn, planFor } from "./plans";
import { storage } from "./storage";
import { present } from "./versions";

const DAY = 86400_000;
const { members: m, users: u, workspaces: w, invites: inv, approvalLinks: al, approvals: ap } = schema;

// ---------- Brands ----------
/** Every brand someone can open. `covered` is false when the plan doesn't reach it. */
export async function listBrands(userId: string, openId: string | null) {
  const rows = await (await getDb()).select({ id: w.id, name: w.name, role: m.role }).from(m).innerJoin(w, eq(w.id, m.workspaceId)).where(eq(m.userId, userId)).orderBy(asc(w.createdAt));
  return Promise.all(rows.map(async (b) => ({
    ...b, open: b.id === openId, canOpen: await mayWorkIn(b.id, b.role),
    covered: !billingOn() || (await planFor(b.id).then(() => true, (e) => { if (e instanceof AppError) return false; throw e; })),
  })));
}
export async function openBrand(userId: string, id: string) {
  const db = await getDb();
  const [row] = await db.select().from(m).where(and(eq(m.userId, userId), eq(m.workspaceId, id)));
  if (!row) throw new AppError("not_found", "WePosted can\'t find that brand. It may have been deleted.");
  if (!(await mayWorkIn(id, row.role))) throw new AppError("plan", "The owner's plan doesn't include teammates any more.");
  await db.update(u).set({ workspaceId: id }).where(eq(u.id, userId));
  return { id };
}
export async function assertOwner(workspaceId: string, userId: string) {
  const [row] = await (await getDb()).select().from(m).where(and(eq(m.workspaceId, workspaceId), eq(m.userId, userId)));
  if (row?.role !== "owner") throw new AppError("forbidden", "Only the brand's owner can do this.");
}
/** Delete a brand with everything in it. What it already published stays up. */
export async function deleteBrand(workspaceId: string, userId: string, name: string) {
  await assertOwner(workspaceId, userId);
  const db = await getDb();
  const [brand] = await db.select().from(w).where(eq(w.id, workspaceId));
  if (brand.name.trim() !== name.trim()) throw new AppError("invalid", `Type ${brand.name} to delete it.`);
  const files = await db.select({ key: schema.media.storageKey }).from(schema.media).where(eq(schema.media.workspaceId, workspaceId));
  await db.delete(w).where(eq(w.id, workspaceId));
  for (const f of files) await storage.remove(f.key).catch((e) => console.error("[media]", e instanceof Error ? e.message : e));
  return { deleted: true };
}

// ---------- Teammates ----------
export async function showTeam(workspaceId: string, userId: string) {
  const db = await getDb();
  const people = await db.select({ id: u.id, name: u.name, email: u.email, role: m.role, since: m.createdAt }).from(m).innerJoin(u, eq(u.id, m.userId)).where(eq(m.workspaceId, workspaceId)).orderBy(asc(m.createdAt));
  const owner = people.some((p) => p.id === userId && p.role === "owner");
  const included = await assertTeam(workspaceId, "").then(() => true, () => false);
  const invites = owner && included ? await db.select().from(inv).where(and(eq(inv.workspaceId, workspaceId), gt(inv.expiresAt, new Date()))).orderBy(desc(inv.createdAt)) : [];
  return { included, owner, people: people.map((p) => ({ ...p, you: p.id === userId })), invites: invites.map(showInvite) };
}
const showInvite = (i: typeof inv.$inferSelect) => ({ id: i.id, name: i.name, expiresAt: i.expiresAt, url: `${baseUrl()}/join/${linkToken("invite", i.id)}` });

export async function invite(workspaceId: string, userId: string, name: string) {
  await assertOwner(workspaceId, userId);
  await assertTeam(workspaceId, "Teammates");
  const [row] = await (await getDb()).insert(inv).values({ workspaceId, createdBy: userId, name, expiresAt: new Date(Date.now() + 7 * DAY) }).returning();
  return showInvite(row);
}
export async function uninvite(workspaceId: string, userId: string, id: string) {
  await assertOwner(workspaceId, userId);
  const rows = await (await getDb()).delete(inv).where(and(eq(inv.id, id), eq(inv.workspaceId, workspaceId))).returning();
  if (!rows.length) throw new AppError("not_found", "WePosted can\'t find that invite. It may have been deleted.");
  return { revoked: true };
}
const GONE = "This link no longer works. Ask for a new one.";
export async function readInvite(token: string) {
  const id = readLinkToken("invite", token);
  const [row] = id ? await (await getDb()).select({ id: inv.id, workspaceId: inv.workspaceId, brand: w.name }).from(inv).innerJoin(w, eq(w.id, inv.workspaceId)).where(and(eq(inv.id, id), gt(inv.expiresAt, new Date()))) : [];
  return row && (await mayWorkIn(row.workspaceId, "member")) ? row : null;
}
/** Join with an invite. It works once. */
export async function join(userId: string, token: string) {
  const found = await readInvite(token);
  if (!found) throw new AppError("not_found", GONE);
  const db = await getDb();
  await db.transaction(async (t) => {
    const tx = t as unknown as DB;
    const [has] = await tx.select().from(m).where(and(eq(m.workspaceId, found.workspaceId), eq(m.userId, userId)));
    if (!has) {
      if (!(await tx.delete(inv).where(eq(inv.id, found.id)).returning()).length) throw new AppError("not_found", GONE);
      await tx.insert(m).values({ workspaceId: found.workspaceId, userId, role: "member" });
    }
    await tx.update(u).set({ workspaceId: found.workspaceId }).where(eq(u.id, userId));
  });
  return { id: found.workspaceId, brand: found.brand };
}
/** The owner removes someone, or a teammate leaves. */
export async function removeMember(workspaceId: string, userId: string, who: string) {
  if (who !== userId) await assertOwner(workspaceId, userId);
  const db = await getDb();
  const [row] = await db.select().from(m).where(and(eq(m.workspaceId, workspaceId), eq(m.userId, who)));
  if (!row) throw new AppError("not_found", "That person isn't in this brand.");
  if (row.role === "owner") throw new AppError("invalid", "The owner can't leave their own brand.");
  await db.delete(m).where(and(eq(m.workspaceId, workspaceId), eq(m.userId, who)));
  return { removed: true };
}

// ---------- Client approval ----------
const showLink = (l: typeof al.$inferSelect) => ({ id: l.id, name: l.name, postIds: l.postIds, expiresAt: l.expiresAt, createdAt: l.createdAt, url: `${baseUrl()}/approve/${linkToken("approve", l.id)}` });
const versionsOf = async (workspaceId: string, postIds: string[]) => {
  const v = schema.versions;
  const rows = postIds.length ? await (await getDb()).select().from(v).where(and(eq(v.workspaceId, workspaceId), inArray(v.postId, postIds))).orderBy(asc(v.createdAt)) : [];
  return present(workspaceId, rows);
};

export async function askClient(workspaceId: string, userId: string, i: { name: string; postIds: string[]; days: number }) {
  await assertTeam(workspaceId, "Approval links");
  const postIds = [...new Set(i.postIds)];
  const shown = await versionsOf(workspaceId, postIds);
  const empty = postIds.filter((id) => !shown.some((v) => v.postId === id));
  if (empty.length) throw new AppError("invalid", "Make the versions for each post first, so there is something to approve.");
  const [row] = await (await getDb()).insert(al).values({ workspaceId, createdBy: userId, name: i.name, postIds, expiresAt: new Date(Date.now() + i.days * DAY) }).returning();
  return showLink(row);
}
export async function listLinks(workspaceId: string) {
  const rows = await (await getDb()).select().from(al).where(and(eq(al.workspaceId, workspaceId), gt(al.expiresAt, new Date()))).orderBy(desc(al.createdAt)).limit(50);
  const shown = await versionsOf(workspaceId, [...new Set(rows.flatMap((r) => r.postIds))]);
  return rows.map((r) => {
    const mine = shown.filter((v) => r.postIds.includes(v.postId));
    return { ...showLink(r), versions: mine.length, approved: mine.filter((v) => v.approval?.decision === "approved").length, changes: mine.filter((v) => v.approval?.decision === "changes").length };
  });
}
export async function closeLink(workspaceId: string, id: string) {
  const rows = await (await getDb()).delete(al).where(and(eq(al.id, id), eq(al.workspaceId, workspaceId))).returning();
  if (!rows.length) throw new AppError("not_found", "WePosted can\'t find that link. It may have been deleted.");
  return { revoked: true };
}

async function openLink(token: string) {
  const id = readLinkToken("approve", token);
  const [row] = id ? await (await getDb()).select({ link: al, brand: w.name, timezone: w.timezone }).from(al).innerJoin(w, eq(w.id, al.workspaceId)).where(and(eq(al.id, id), gt(al.expiresAt, new Date()))) : [];
  return row && (await mayWorkIn(row.link.workspaceId, "member")) ? row : null;
}
export const lookOf = (id: string, format: string) => {
  const [p, f] = [platform(id), formatOf(platform(id), format)];
  return { folds: (f.maxText ?? p.maxText) > 500, mediaFirst: f.media.min > 0, article: Boolean(p.titleRequired?.includes(f.id)) && f.body === "single" };
};
/** What a client sees: the posts as they will look, and nothing else about the brand's account. */
export async function readForClient(token: string) {
  const row = await openLink(token);
  if (!row) return null;
  const versions = await versionsOf(row.link.workspaceId, row.link.postIds);
  return {
    name: row.link.name, brand: row.brand, timezone: row.timezone,
    posts: row.link.postIds.flatMap((id) => {
      const mine = versions.filter((v) => v.postId === id).map((v) => ({
        look: lookOf(v.platform, v.format), id: v.id, platform: v.platform, platformName: v.platformName, format: v.format, body: v.body, content: v.content, firstComment: v.firstComment, seen: v.seen, approval: v.approval, status: v.status, scheduledAt: v.scheduledAt,
        account: v.account ? { ...v.account, id: "" } : null, media: v.media.map((x) => ({ ...x, url: signedMediaUrl(x.id, { hours: 24 }) })),
      }));
      return mine.length ? [{ id, title: versions.find((v) => v.postId === id)!.postTitle, versions: mine }] : [];
    }),
  };
}
export async function decide(token: string, i: { versionId: string; seen: string; decision: "approved" | "changes"; name: string; note: string }) {
  const row = await openLink(token);
  if (!row) throw new AppError("not_found", GONE);
  const version = (await versionsOf(row.link.workspaceId, row.link.postIds)).find((v) => v.id === i.versionId);
  if (!version) throw new AppError("not_found", "This post was removed.");
  if (["published", "publishing"].includes(version.status)) throw new AppError("conflict", "This post is already out.");
  if (version.seen !== i.seen) throw new AppError("conflict", "This post changed while you were reading. Reload the page to see the latest text.");
  if (i.decision === "changes" && !i.note.trim()) throw new AppError("invalid", "Say what should change.");
  const values = { workspaceId: row.link.workspaceId, linkId: row.link.id, decision: i.decision, byName: i.name, note: i.note.trim(), seen: i.seen, createdAt: new Date() };
  await (await getDb()).insert(ap).values({ versionId: version.id, ...values }).onConflictDoUpdate({ target: ap.versionId, set: values });
  await notify(row.link.workspaceId, i.decision === "approved"
    ? { type: "client_approved", title: `${i.name} approved the ${version.platformName} post`, body: version.postTitle, versionId: version.id }
    : { type: "client_changes", title: `${i.name} asked for changes on ${version.platformName}`, body: values.note.slice(0, 300), versionId: version.id });
  return { decision: i.decision, by: i.name, note: values.note, at: values.createdAt };
}
