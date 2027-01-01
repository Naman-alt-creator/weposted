// What people can do with their own account and data: take a copy, or delete it all.
import { and, asc, eq, getTableColumns } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { getDb, schema, type DB } from "@/db";
import { stopPaying } from "./billing";
import { AppError } from "./errors";
import { signedMediaUrl } from "./media";
import { lockOwner } from "./plans";
import { storage } from "./storage";
import { assertOwner } from "./team";
import { report } from "./trouble";

const { users: u, members: m, workspaces: w, media } = schema;

/** What goes in a copy. A table that isn't named here stays out, so a new one with keys in it can't slip through. */
const COPIED = {
  strategies: schema.strategies, brandVoices: schema.brandVoices, posts: schema.posts, versions: schema.versions, templates: schema.templates, postingSets: schema.postingSets,
  queueSlots: schema.queueSlots, weeks: schema.weeks, lessons: schema.lessons, searchSetups: schema.searchSetups, searchChecks: schema.searchChecks,
  threads: schema.threads, articles: schema.articles, codeFixes: schema.codeFixes,
};
const rowsOf = async (db: DB, table: PgTable, workspaceId: string) => {
  const column = (getTableColumns(table) as Record<string, typeof schema.posts.workspaceId>).workspaceId;
  return db.select().from(table).where(eq(column, workspaceId));
};

/** Everything someone made in a brand, without keys or other people's details. Links to files work for a day. */
export async function exportBrand(workspaceId: string, userId: string) {
  await assertOwner(workspaceId, userId);
  const db = await getDb();
  const [brand] = await db.select({ name: w.name, timezone: w.timezone, pillars: w.pillars, signatures: w.signatures, createdAt: w.createdAt }).from(w).where(eq(w.id, workspaceId));
  const a = schema.accounts;
  const channels = await db.select({ platform: a.platform, name: a.name, status: a.status, createdAt: a.createdAt }).from(a).where(eq(a.workspaceId, workspaceId));
  const files = await db.select().from(media).where(eq(media.workspaceId, workspaceId)).orderBy(asc(media.createdAt));
  const made: Record<string, unknown[]> = {};
  for (const [name, table] of Object.entries(COPIED)) made[name] = await rowsOf(db, table, workspaceId);
  return {
    madeAt: new Date(), brand, channels, ...made,
    files: files.map((f) => ({ id: f.id, kind: f.kind, mime: f.mime, alt: f.alt, bytes: f.bytes, createdAt: f.createdAt, url: signedMediaUrl(f.id, { mime: f.mime }) })),
  };
}

/** Delete someone's account with every brand they own. What is already published stays up. */
export async function deleteAccount(userId: string, email: string) {
  const db = await getDb();
  const [me] = await db.select().from(u).where(eq(u.id, userId));
  if (!me) throw new AppError("not_found", "This account is already deleted.");
  if (me.email !== email.trim().toLowerCase()) throw new AppError("invalid", `Type ${me.email} to delete your account.`);
  // First, so nobody is ever charged for an account that is gone. If the payment service doesn't answer, nothing is deleted.
  await stopPaying(userId);
  const keys = await db.transaction(async (t) => {
    const tx = t as unknown as DB;
    await lockOwner(tx, userId);
    const owned = await tx.select({ id: m.workspaceId }).from(m).where(and(eq(m.userId, userId), eq(m.role, "owner")));
    const files: string[] = [];
    for (const b of owned) {
      files.push(...(await tx.select({ key: media.storageKey }).from(media).where(eq(media.workspaceId, b.id))).map((f) => f.key));
      await tx.delete(w).where(eq(w.id, b.id));
    }
    await tx.delete(u).where(eq(u.id, userId));
    return files;
  });
  for (const key of keys) await storage.remove(key).catch((e) => report("deleting a file", e));
  return { deleted: true };
}

/** Change your own name. */
export async function updateAccount(userId: string, to: { name?: string }) {
  const db = await getDb();
  if (Object.values(to).some((v) => v !== undefined)) await db.update(u).set(to).where(eq(u.id, userId));
  const [me] = await db.select({ name: u.name }).from(u).where(eq(u.id, userId));
  return me;
}
