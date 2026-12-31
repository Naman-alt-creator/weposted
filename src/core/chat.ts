// Talking with WePosted or with one channel's agent. It sees this brand's own work, and everything it suggests waits for the person.
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { chat as answer, type Turn } from "@/ai/chat";
import { unsupported } from "@/ai/meaning";
import { getDb, schema } from "@/db";
import type { ChatDraft, ChatFile, ChatRule, Issue } from "@/db/schema";
import { hasPlatform, platform } from "@/platforms";
import { checkVersion } from "@/platforms/check";
import { connectedPlatforms } from "./adapt";
import { agentName } from "./agents";
import { overview, topPosts } from "./analytics";
import { AppError } from "./errors";
import { feedOf } from "./feed";
import { todo } from "./home";
import { dayKey, zoned } from "./time";
import { getBrand } from "./versions";

const [c, m, p, v] = [schema.chats, schema.chatMessages, schema.posts, schema.versions];
type Who = { workspaceId: string; userId: string };

/** How much of a chat the AI is given: enough to follow it, without the cost growing with every message. */
const TURNS = 12;
const TURN_LENGTH = 2000;
/** Files stay with a chat, so people can ask about them again. The newest ones win when there are too many. */
const MAX_FILES = 3;
/** One chat's length. A new one starts fresh and is cheaper to answer. */
const MAX_MESSAGES = 200;

const showMessage = (x: typeof m.$inferSelect) => ({
  id: x.id, role: x.role, text: x.text, createdAt: x.createdAt, files: x.files.map((f) => f.name),
  drafts: x.drafts.map((d) => ({ ...d, by: d.platform && hasPlatform(d.platform) ? agentName(d.platform) : null })),
  rules: x.rules.map((r) => ({ ...r, by: hasPlatform(r.platform) ? agentName(r.platform) : r.platform })),
});
const showChat = (x: typeof c.$inferSelect) => ({ id: x.id, title: x.title, platform: x.platform, updatedAt: x.updatedAt });

/** Someone's own chat. Anyone else's reads as not found. */
async function mine(who: Who, id: string) {
  const [row] = await (await getDb()).select().from(c).where(and(eq(c.id, id), eq(c.workspaceId, who.workspaceId), eq(c.userId, who.userId)));
  if (!row) throw new AppError("not_found", "WePosted can\'t find that chat. It may have been deleted.");
  return row;
}

export async function listChats(who: Who) {
  return (await (await getDb()).select().from(c).where(and(eq(c.workspaceId, who.workspaceId), eq(c.userId, who.userId))).orderBy(desc(c.updatedAt)).limit(30)).map(showChat);
}

export async function getChat(who: Who, id: string) {
  const row = await mine(who, id);
  const messages = await (await getDb()).select().from(m).where(eq(m.chatId, id)).orderBy(asc(m.createdAt), asc(m.id));
  return { ...showChat(row), messages: messages.map(showMessage) };
}

export async function deleteChat(who: Who, id: string) {
  await mine(who, id);
  await (await getDb()).delete(c).where(eq(c.id, id));
}

const line = (t: string, max = 140) => { const s = t.replace(/\s+/g, " ").trim(); return s.length > max ? `${s.slice(0, max)}…` : s; };

/** What the agent can see: the strategy, what is planned, what went out and how it did, and what is waiting. */
async function known(workspaceId: string, agent: string | null) {
  const db = await getDb();
  const only = agent ? eq(v.platform, agent) : undefined;
  const [[workspace], [strategy]] = await Promise.all([db.select().from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId)), db.select().from(schema.strategies).where(eq(schema.strategies.workspaceId, workspaceId))]);
  const tz = workspace.timezone;
  const at = (d: Date) => { const z = zoned(d, tz); return `${dayKey(d, tz)} ${String(z.hour).padStart(2, "0")}:${String(z.minute).padStart(2, "0")}`; };
  const first = (x: { content: { title: string; text: string; parts: string[] } }) => line(x.content.title || x.content.text || x.content.parts[0] || "");
  const [next, drafts, results, best, waiting, feed] = await Promise.all([
    db.select().from(v).where(and(eq(v.workspaceId, workspaceId), eq(v.status, "scheduled"), only)).orderBy(asc(v.scheduledAt)).limit(12),
    db.select({ title: p.title, body: sql<string>`left(${p.body}, 200)` }).from(p).where(and(eq(p.workspaceId, workspaceId), sql`NOT EXISTS (SELECT 1 FROM versions x WHERE x.post_id = ${p.id} AND x.status <> 'draft')`)).orderBy(desc(p.updatedAt)).limit(8),
    overview(workspaceId, 28, tz, agent ?? undefined),
    topPosts(workspaceId, { days: 90, platform: agent ?? undefined, limit: 5, sort: "engagements" }),
    todo(workspaceId), feedOf(workspaceId),
  ]);
  const plan = strategy?.plan;
  const list = (title: string, rows: string[], none: string) => `${title}:\n${rows.length ? rows.map((r) => `- ${r}`).join("\n") : none}`;
  return [
    `Brand: ${workspace.name}. Now: ${at(new Date())} (${tz}).`,
    plan ? `Strategy (${strategy.approvedAt ? "approved" : "not approved yet"}): for ${plan.audience || "an audience not described yet"}. Wants to be known for: ${plan.message}. ${plan.perWeek} posts a week.\n${list("Topics", plan.topics.map((t) => `${t.name}: ${t.why}`), "none")}\n${list("Ideas not written yet", plan.ideas.filter((i) => !i.postId).slice(0, 8).map((i) => i.title), "none")}` : "Strategy: none yet.",
    workspace.pillars.length ? `Content pillars: ${workspace.pillars.join(", ")}.` : "",
    list("Waiting for the person", waiting.map((t) => `${t.title}. ${t.detail}`), "nothing"),
    list("In the Agents Feed on the Home page, waiting for a yes", feed.map((x) => `${x.agentName}: ${line(x.title)}${x.state === "writing" ? " (being written)" : ""}`), "nothing"),
    list("Coming up", next.filter((x) => hasPlatform(x.platform)).map((x) => `${at(x.scheduledAt!)}, ${platform(x.platform).name}: ${first(x)}`), "nothing"),
    list("Latest drafts", drafts.map((d) => line(d.title || d.body)), "none"),
    `Last 28 days${agent ? ` on ${platform(agent).name}` : ""}: ${JSON.stringify(results.totals)}. The 28 days before: ${results.previous ? JSON.stringify(results.previous) : "nothing published"}. A null means the platform didn't report it.`,
    list("Posts that did best in 90 days", best.filter((x) => x.engagements).map((x) => `${platform(x.platform).name}, ${x.publishedAt ? at(x.publishedAt) : ""}: ${line(x.text)} (${x.engagements} reactions, ${x.impressions ?? "unknown"} views)`), "no results yet"),
  ].filter(Boolean).join("\n\n");
}

/** Problems with a suggested post, shown under it: claims that come from nowhere, and limits it breaks. */
async function look(workspaceId: string, source: string, d: { platform: string | null; title: string; text: string }): Promise<Issue[]> {
  const notes = await unsupported(workspaceId, source, d.text);
  const from = notes.map((n) => ({ ...n, message: n.message.replace("Not on your pages:", "I can't find this in your notes:").replace("aren't in your pages", "aren't in your notes") }));
  if (!d.platform) return from;
  const f = platform(d.platform).formats.find((x) => x.body === "single") ?? platform(d.platform).formats[0];
  const { issues } = checkVersion({ platform: d.platform, format: f.id, content: { title: d.title, text: d.text, parts: [] }, media: [], bannedWords: (await getBrand(workspaceId)).bannedWords });
  return [...from, ...issues.filter((i) => i.code === "too_long" || i.code === "banned_word")];
}

export async function sendMessage(who: Who, i: { chatId?: string; platform?: string; message: string; files?: ChatFile[] }) {
  const db = await getDb();
  const old = i.chatId ? await getChat(who, i.chatId) : null;
  if (old && old.messages.length >= MAX_MESSAGES) throw new AppError("conflict", "This chat has become very long. Start a new one.");
  const agent = old ? old.platform : i.platform ? platform(i.platform).id : null;
  if (agent && !hasPlatform(agent)) throw new AppError("invalid", "This channel isn't available any more. Start a new chat.");
  const [brand, connected, sees] = await Promise.all([getBrand(who.workspaceId), connectedPlatforms(who.workspaceId), known(who.workspaceId, agent)]);
  const before: Turn[] = (old?.messages ?? []).slice(-TURNS).map((x) => ({ role: x.role, text: [x.text, ...x.drafts.map((d) => `[Draft for ${d.by ?? "every channel"}]\n${d.text}`)].join("\n\n").slice(0, TURN_LENGTH) }));
  const earlier = old ? await db.select({ files: m.files }).from(m).where(and(eq(m.chatId, old.id), sql`${m.files} <> '[]'::jsonb`)).orderBy(desc(m.createdAt)).limit(MAX_FILES) : [];
  const files = [...(i.files ?? []), ...earlier.flatMap((x) => x.files)].slice(0, MAX_FILES);
  const said = await answer(brand, { agent, connected, known: sees, before, message: i.message, files });
  const source = [brand.about, brand.audience, brand.message, sees, ...(old?.messages ?? []).filter((x) => x.role === "person").map((x) => x.text), ...files.map((f) => f.text), i.message].filter(Boolean).join("\n\n");
  const drafts: ChatDraft[] = await Promise.all(said.drafts.map(async (d) => ({ ...d, notes: await look(who.workspaceId, source, d) })));
  // Saved only now, so a message that got no answer can simply be sent again.
  return db.transaction(async (tx) => {
    const now = Date.now();
    const [chat] = old ? await tx.update(c).set({ updatedAt: new Date(now) }).where(eq(c.id, old.id)).returning()
      : await tx.insert(c).values({ ...who, platform: agent, title: line(i.message, 60) }).returning();
    if (!chat) throw new AppError("not_found", "WePosted can\'t find that chat. It may have been deleted.");
    const rows = await tx.insert(m).values([
      { chatId: chat.id, role: "person" as const, text: i.message, files: i.files ?? [], createdAt: new Date(now) },
      { chatId: chat.id, role: "agent" as const, text: said.reply, drafts, rules: said.rules satisfies ChatRule[], createdAt: new Date(now + 1) },
    ]).returning();
    return { ...showChat(chat), messages: rows.sort((x, y) => +x.createdAt - +y.createdAt).map(showMessage) };
  });
}

/** A suggestion in one of the person's own chats, and a way to note that it was used. */
export async function suggestion(who: Who, messageId: string) {
  const db = await getDb();
  const [row] = await db.select({ message: m }).from(m).innerJoin(c, eq(c.id, m.chatId)).where(and(eq(m.id, messageId), eq(c.workspaceId, who.workspaceId), eq(c.userId, who.userId)));
  if (!row) throw new AppError("not_found", "WePosted can\'t find that message. It may have been deleted.");
  return { ...row.message, save: (x: { drafts?: ChatDraft[]; rules?: ChatRule[] }) => db.update(m).set(x).where(eq(m.id, messageId)) };
}
