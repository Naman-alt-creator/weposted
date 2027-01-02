// The Agents Feed: everything the agents made that waits for the person, in one place. Each thing stays where it was made; this only brings it together.
import { and, asc, desc, eq, gte, inArray, ne, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { AeoResult, GeoResult, SeoResult } from "@/db/schema";
import { hasPlatform, platform } from "@/platforms";
import { AppError } from "./errors";
import { changeThread } from "./reddit";
import { fixesOf, markFix } from "./search";
import { approveWeekPost, dropWeekPost, useWeekPost as writeAnyway } from "./week";

const [wp, v, a, t, f, c, m] = [schema.weekPosts, schema.versions, schema.articles, schema.threads, schema.codeFixes, schema.searchChecks, schema.feedMarks];
/** At most this many findings of one kind, so what matters first isn't buried. The rest is on the agent's own page. */
const EACH = 3;
const DAY = 86400_000;

export type FeedItem = {
  id: string; kind: "post" | "article" | "thread" | "fix" | "pull";
  /** Whose work it is: a channel's id, or seo, geo, writer or code. */
  agent: string; agentName: string; channels: { id: string; name: string }[];
  /** held: the editor found a post not worth posting, and `text` says why. */
  state: "writing" | "ready" | "failed" | "held";
  title: string; text: string;
  /** Ready to paste, and where it goes. */
  copy: string; where: string;
  /** The page it is about, when that is somewhere else. */
  link: string;
  /** Where it can be read in full and changed. */
  href: string; made: Date; /** When it goes out once approved. Empty when that time has passed: it then takes the next free one. */ goes: Date | null;
  can: ("approve" | "use" | "done" | "skip")[];
};

const clip = (s: string, n = 420) => { const x = s.trim(); return x.length > n ? `${x.slice(0, n).trimEnd()}…` : x; };
const bare = (md: string) => md.replace(/^#+\s*/gm, "").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_`>|]/g, "").replace(/\n{2,}/g, "\n");
const slug = (q: string) => q.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 80);
const page = (u: string) => { try { const x = new URL(u); return x.pathname === "/" ? x.host : x.pathname; } catch { return u; } };
async function last<T>(workspaceId: string, kind: "seo" | "aeo" | "geo") {
  const [row] = await (await getDb()).select({ result: c.result, at: c.createdAt }).from(c).where(and(eq(c.workspaceId, workspaceId), eq(c.kind, kind))).orderBy(desc(c.createdAt), desc(c.id)).limit(1);
  return row as { result: T; at: Date } | undefined;
}

async function posts(workspaceId: string): Promise<FeedItem[]> {
  const db = await getDb();
  const rows = await db.select().from(wp).where(and(eq(wp.workspaceId, workspaceId), gte(wp.at, new Date(Date.now() - 14 * DAY)))).orderBy(asc(wp.at)).limit(40);
  const ids = rows.flatMap((r) => r.postId ?? []);
  const versions = ids.length ? await db.select({ id: v.id, postId: v.postId, platform: v.platform, status: v.status, content: v.content }).from(v).where(and(eq(v.workspaceId, workspaceId), inArray(v.postId, ids))).orderBy(asc(v.createdAt)) : [];
  return rows.flatMap((r): FeedItem[] => {
    const mine = versions.filter((x) => x.postId === r.postId && x.status === "draft" && hasPlatform(x.platform));
    if (r.status === "written" && !mine.length) return []; // answered
    const channels = mine.map((x) => ({ id: x.platform, name: platform(x.platform).name })), first = mine[0]?.content, late = r.status === "written" && +r.at < Date.now();
    return [{
      id: `post:${r.id}`, kind: "post", agent: channels[0]?.id ?? "", agentName: channels.length === 1 ? `${channels[0].name} agent` : channels.length ? `${channels.map((x) => x.name).join(", ").replace(/, ([^,]*)$/, " and $1")} agents` : "Channel agents", channels,
      state: r.status === "written" ? "ready" : r.status, title: r.title, text: r.status === "failed" || r.status === "held" ? r.error : first ? clip(first.parts.length ? first.parts.join("\n\n") : first.text) : "", copy: "", where: late ? "Next free time" : "", link: r.link,
      href: r.postId ? `/compose/${r.postId}${mine[0] ? `?version=${mine[0].id}` : ""}` : "/week", made: r.createdAt, goes: late ? null : r.at, can: r.status === "writing" ? [] : r.status === "failed" ? ["skip"] : r.status === "held" ? ["use", "skip"] : ["approve", "skip"],
    }];
  });
}

export async function feedOf(workspaceId: string): Promise<FeedItem[]> {
  const db = await getDb();
  const [made, articles, threads, pulls, seo, geo, aeo, marks] = await Promise.all([
    posts(workspaceId),
    db.select({ id: a.id, title: a.title, description: a.description, body: a.body, url: a.url, why: a.why, at: a.createdAt }).from(a).where(and(eq(a.workspaceId, workspaceId), or(eq(a.url, ""), ne(a.why, "")), eq(a.pull, ""), sql`(${a.postId} IS NULL OR NOT EXISTS (SELECT 1 FROM versions x WHERE x.post_id = ${a.postId} AND x.status <> 'draft'))`)).orderBy(desc(a.createdAt)).limit(10),
    db.select().from(t).where(and(eq(t.workspaceId, workspaceId), eq(t.status, "new"))).orderBy(desc(ne(t.reply, "")), desc(t.createdAt)).limit(EACH),
    db.select().from(f).where(and(eq(f.workspaceId, workspaceId), eq(f.status, "open"))).limit(1),
    last<SeoResult>(workspaceId, "seo"), last<GeoResult>(workspaceId, "geo"), last<AeoResult>(workspaceId, "aeo"),
    db.select().from(m).where(eq(m.workspaceId, workspaceId)),
  ]);
  const mark = new Map(marks.map((x) => [x.item, x]));
  /** Skipped stays away. Done comes back when a later check still finds it. */
  const open = (item: string, found?: Date) => { const x = mark.get(item); return !x || (x.state === "done" && !!found && found > x.at); };
  const base = { channels: [], state: "ready" as const, copy: "", where: "", link: "", goes: null };
  const fix = (o: Pick<FeedItem, "id" | "agent" | "agentName" | "title" | "text" | "href" | "made"> & Partial<FeedItem>): FeedItem => ({ ...base, kind: "fix", can: ["done", "skip"], ...o });
  const busy = new Set(pulls[0]?.tasks.map((x) => x.id)); // already in the pull request that waits
  const heads = seo?.result.rewrites ?? [];
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  return [
    ...made,
    ...pulls.map((x): FeedItem => ({ ...base, kind: "pull", id: `pull:${x.id}`, agent: "code", agentName: "Coding agent", title: x.title, text: clip(x.changes.map((y) => `${y.path}: ${y.why}`).join("\n")), href: "/agents/code", made: x.createdAt, can: [] })),
    ...articles.filter((x) => open(`article:${x.id}`)).slice(0, EACH).map((x): FeedItem => ({ ...base, kind: "article", id: `article:${x.id}`, agent: "writer", agentName: "Writer agent", title: x.title, text: x.why || clip(bare(x.body), 300), where: x.why ? page(x.url) : "", link: x.why ? x.url : "", href: `/agents/writer/${x.id}`, made: x.at, can: ["done", "skip"] })),
    ...threads.map((x): FeedItem => ({ ...base, kind: "thread", id: `thread:${x.id}`, agent: "reddit", agentName: "Reddit agent", title: x.title, text: x.reply ? clip(x.reply) : x.why, copy: x.reply, where: x.community, link: x.url, href: "/agents/reddit", made: x.createdAt, can: x.reply ? ["done", "skip"] : ["skip"] })),
    ...(seo?.result.issues ?? []).filter((x) => !busy.has(x.id) && open(`seo:${x.id}`, seo!.at)).sort((x, y) => Number(y.level === "fix") - Number(x.level === "fix")).slice(0, EACH).map((x) => {
      const mine = /title|description/.test(x.id) ? heads.filter((h) => x.pages.some((p) => p.url === h.url)) : [];
      return fix({ id: `seo:${x.id}`, agent: "seo", agentName: "SEO agent", title: x.title, text: x.how, copy: mine.length ? mine.map((h) => `<!-- ${page(h.url)} -->\n<title>${esc(h.title)}</title>\n<meta name="description" content="${esc(h.description)}">`).join("\n\n") : x.code ?? "", where: x.pages.length === 1 ? page(x.pages[0].url) : x.pages.length ? `${x.pages.length} pages` : "", href: "/agents/seo", made: seo!.at });
    }),
    ...fixesOf(geo?.result.fixes).today.filter((x) => !busy.has(`geo-${x.id}`)).map((x) => fix({ id: `geo:${x.id}`, agent: "geo", agentName: "GEO agent", title: x.title, text: x.why, copy: x.text, where: [page(x.page), x.place].filter(Boolean).join(", "), href: "/agents/geo", made: geo!.at })),
    ...(aeo?.result.answers ?? []).filter((x) => x.fit !== "direct" && x.answer && open(`aeo:${slug(x.question)}`, aeo!.at)).slice(0, 2).map((x) => fix({ id: `aeo:${slug(x.question)}`, agent: "seo", agentName: "SEO agent", title: `Answer “${x.question}”`, text: x.fit === "buried" ? "The answer is on your site, but hard to find." : "None of your pages answers this yet.", copy: `${x.heading}\n\n${x.answer}`, where: x.page ? page(x.page) : "", href: "/agents/seo?part=answers", made: aeo!.at })),
  ];
}

const parts = (id: string) => { const at = id.indexOf(":"); return [id.slice(0, at), id.slice(at + 1)] as const; };
const gone = () => new AppError("not_found", "That isn't in the feed any more.");
/** Say yes to a post. It goes out at its time, on every channel it was written for. */
export async function approveItem(workspaceId: string, id: string) {
  const [kind, key] = parts(id);
  if (kind !== "post") throw new AppError("invalid", "Only posts go out from here. Put the rest on your site or in the thread yourself, then mark it as done.");
  return approveWeekPost(workspaceId, key);
}
/** Use a post the editor set aside. It is written for every channel, and still waits for a yes. */
export async function useItem(workspaceId: string, id: string) {
  const [kind, key] = parts(id);
  if (kind !== "post") throw gone();
  await writeAnyway(workspaceId, key);
}
/** Take something out of the feed: it is done, or not wanted. */
export async function answerItem(workspaceId: string, id: string, state: "done" | "skipped") {
  const [kind, key] = parts(id);
  if (kind === "post") { if (state === "done") throw new AppError("invalid", "Approve a post or skip it."); await dropWeekPost(workspaceId, key); return; }
  if (kind === "thread") { await changeThread(workspaceId, key, { status: state === "done" ? "replied" : "hidden" }); return; }
  if (kind === "geo") { await markFix(workspaceId, key, state); return; }
  if (!["article", "seo", "aeo"].includes(kind) || !(await feedOf(workspaceId)).some((x) => x.id === id)) throw gone();
  await (await getDb()).insert(m).values({ workspaceId, item: id, state }).onConflictDoUpdate({ target: [m.workspaceId, m.item], set: { state, at: new Date() } });
}
