// The Reddit agent finds threads and drafts answers. The person posts them from their own account.
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { aiMode, aiName } from "@/ai/ask";
import { findThreads, searchWords, threadOf, writeReply } from "@/ai/reddit";
import { getDb, schema } from "@/db";
import { everyOf, ran } from "./auto";
import { AppError } from "./errors";
import { takeExtra } from "./plans";
import { keep, material, NOTHING, setupOf } from "./search";

const t = schema.threads;
const OFF = "Finding threads needs an AI key on the server.";
const show = ({ workspaceId: _, ...x }: typeof t.$inferSelect) => x;

export async function redditOf(workspaceId: string) {
  const [{ words, auto }, rows] = await Promise.all([setupOf(workspaceId), (await getDb()).select().from(t).where(and(eq(t.workspaceId, workspaceId), inArray(t.status, ["new", "replied"]))).orderBy(desc(t.createdAt), desc(t.fit)).limit(100)]);
  return { words, every: everyOf(auto, "reddit"), assistant: aiName(), threads: rows.map(show) };
}

/** Save what to look for, or work it out from their website. */
export async function setWords(workspaceId: string, words?: string[]) {
  if (words) await keep(workspaceId, { words: [...new Set(words.map((w) => w.replace(/\s+/g, " ").trim()).filter(Boolean))].slice(0, 10) });
  else {
    if (aiMode() === "demo") throw new AppError("unavailable", OFF);
    const m = await material(workspaceId);
    if (!m.pages.length) throw new AppError("invalid", NOTHING);
    await keep(workspaceId, { words: await searchWords(m.brand, m.name, m.pages) });
  }
  return redditOf(workspaceId);
}

/** Look once. Returns how many threads are new. */
export async function findNew(workspaceId: string): Promise<number> {
  if (aiMode() === "demo") throw new AppError("unavailable", OFF);
  let { words } = await setupOf(workspaceId);
  if (!words.length) ({ words } = await setWords(workspaceId));
  const { brand } = await setupOf(workspaceId);
  const db = await getDb();
  const had = (await db.select({ url: t.url }).from(t).where(eq(t.workspaceId, workspaceId))).map((r) => r.url);
  const giveBack = await takeExtra(workspaceId, "search");
  let found;
  try { found = await findThreads(brand, words, had); } catch (e) { await giveBack(); throw e; }
  if (found.length) await db.insert(t).values(found.map((f) => ({ workspaceId, ...f }))).onConflictDoNothing();
  await ran(workspaceId, "reddit");
  return found.length;
}

/** Look for threads and draft an answer to the best new one. Without a reply left in the plan, the threads are still worth having. */
export async function lookAndReply(workspaceId: string): Promise<{ found: number; drafted: string }> {
  const found = await findNew(workspaceId);
  if (!found) return { found, drafted: "" };
  const rows = await (await getDb()).select().from(t).where(and(eq(t.workspaceId, workspaceId), eq(t.status, "new"), eq(t.reply, ""))).orderBy(desc(t.createdAt)).limit(found);
  const best = rows.find((r) => r.fit === "strong") ?? rows[0];
  try { if (best) await draftReply(workspaceId, best.id); } catch (e) { if (!(e instanceof AppError)) throw e; return { found, drafted: "" }; }
  return { found, drafted: best?.title ?? "" };
}

async function one(workspaceId: string, id: string) {
  const [row] = await (await getDb()).select().from(t).where(and(eq(t.id, id), eq(t.workspaceId, workspaceId)));
  if (!row) throw new AppError("not_found", "WePosted can\'t find that thread. It may have been deleted.");
  return row;
}

/** Add a thread they found themselves. */
export async function addThread(workspaceId: string, url: string, title: string) {
  const at = threadOf(url.trim().replace(/^(?!https?:)/i, "https://"));
  if (!at) throw new AppError("invalid", "Paste the link of a Reddit thread, like reddit.com/r/startups/comments/…");
  const db = await getDb();
  await db.insert(t).values({ workspaceId, ...at, title: title || `A thread in ${at.community}` }).onConflictDoUpdate({ target: [t.workspaceId, t.url], set: { status: "new" } });
  const [row] = await db.select().from(t).where(and(eq(t.workspaceId, workspaceId), eq(t.url, at.url)));
  return show(row);
}

const REMEMBER = 90 * 86400_000;
/** What an earlier reply found out about a community. Rules change, so not from longer than three months ago. */
async function rulesOf(workspaceId: string, community: string): Promise<string[]> {
  const [known] = await (await getDb()).select({ rules: t.rules }).from(t).where(and(eq(t.workspaceId, workspaceId), eq(t.community, community), gte(t.createdAt, new Date(Date.now() - REMEMBER)), sql`jsonb_array_length(${t.rules}) > 0`)).orderBy(desc(t.createdAt)).limit(1);
  return known?.rules ?? [];
}

export async function draftReply(workspaceId: string, id: string, pasted?: string) {
  if (aiMode() === "demo") throw new AppError("unavailable", "Writing isn't switched on yet. It needs an AI key on the server.");
  const row = await one(workspaceId, id);
  const { brand, name } = await setupOf(workspaceId);
  const giveBack = await takeExtra(workspaceId, "reply");
  const known = row.rules.length ? row.rules : await rulesOf(workspaceId, row.community);
  // Reading a new community's rules is a search of its own. When the month has none left, the reply says to look at them first.
  const skip = known.length ? null : await takeExtra(workspaceId, "rules").catch((e) => { if (e instanceof AppError) return null; throw e; });
  try {
    const r = await writeReply(brand, { name, url: row.url, community: row.community, title: row.title, asks: row.asks, pasted, known, look: Boolean(skip) });
    const [saved] = await (await getDb()).update(t).set(r).where(eq(t.id, row.id)).returning();
    return show(saved);
  } catch (e) { await Promise.all([giveBack(), skip?.()]); throw e; }
}

export async function changeThread(workspaceId: string, id: string, change: { status?: "new" | "replied" | "hidden"; reply?: string }) {
  await one(workspaceId, id);
  const [row] = await (await getDb()).update(t).set(change).where(and(eq(t.id, id), eq(t.workspaceId, workspaceId))).returning();
  return show(row);
}
