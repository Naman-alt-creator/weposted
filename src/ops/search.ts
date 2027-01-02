import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { checkArticle, slugOf, wordCount } from "@/core/article";
import { usualSettings } from "@/core/adapt";
import { proposeArticle } from "@/core/article-file";
import { linkOf } from "@/core/code-host";
import { AppError } from "@/core/errors";
import { accountsOf } from "@/core/agents";
import { CHOICES, everyOf, setEvery } from "@/core/auto";
import { chooseGoogle, disconnectGoogle, googleOf, refreshGoogle, startGoogle } from "@/core/google";
import { addThread, changeThread, draftReply, findNew, redditOf, setWords } from "@/core/reddit";
import { changePart, drawFor, geoOf, llmsFor, markFix, MAX_QUESTIONS, MAX_RIVALS, newArticle, refreshArticle, rewriteSeo, runGeo, runSeo, runSpeed, seoOf, setRivals, setupOf, suggestQuestions, suggestTopics, writePitch } from "@/core/search";
import type { AutoAgent } from "@/db/schema";
import { platform } from "@/platforms";
import { toHtml, withAiLine } from "@/platforms/blog";
import { getDb, schema } from "@/db";
import { addPost, addVersion, showMedia } from "./content";
import { op, type Context } from "./define";

const a = schema.articles;
const v = schema.versions;
const id = z.string();
const link = z.string().trim().max(500).describe("The home page of the person's own website. Uses the one from last time, or the brand's website, when left out");

const name = z.string().trim().min(2).max(80).describe("The name to look for in the answers");

const show = ({ workspaceId: _, ...x }: typeof a.$inferSelect) => ({ ...x, words: wordCount(x.body), checks: checkArticle(x) });
async function find(ctx: Context, articleId: string) {
  const [row] = await (await getDb()).select().from(a).where(and(eq(a.id, articleId), eq(a.workspaceId, ctx.workspaceId)));
  if (!row) throw new AppError("not_found", "WePosted can\'t find that article. It may have been deleted.");
  return row;
}

/** The one post about an article. */
async function postFor(ctx: Context, row: typeof a.$inferSelect) {
  if (row.postId) return { postId: row.postId };
  const post = await addPost(ctx, { title: row.title, body: `${row.body.trim()}${row.url ? `\n\nRead it here: ${row.url}` : ""}`, mediaIds: row.mediaId ? [row.mediaId] : [], pillar: "", firstComment: "" });
  await (await getDb()).update(a).set({ postId: post.id }).where(eq(a.id, row.id));
  return { postId: post.id };
}
const blogsOf = async (ctx: Context) => (await accountsOf(ctx.workspaceId)).filter((x) => platform(x.platform).group === "blog").map((x) => ({ accountId: x.id, platform: x.platform, name: platform(x.platform).name, handle: x.handle, aiRule: platform(x.platform).aiRule ?? null }));
/** Each connected blog, and how far this article got there. */
async function outOf(ctx: Context, row: typeof a.$inferSelect) {
  const [blogs, versions] = await Promise.all([blogsOf(ctx), row.postId ? (await getDb()).select().from(v).where(and(eq(v.postId, row.postId), eq(v.workspaceId, ctx.workspaceId))) : []]);
  return blogs.map((b) => { const x = versions.find((y) => y.accountId === b.accountId); return { ...b, status: x?.status ?? null, at: x?.publishedAt ?? x?.scheduledAt ?? null, url: x?.externalUrl ?? null, error: x?.errorMessage ?? null }; });
}
const tone = z.enum(["authoritative", "conversational", "direct"]).optional().describe("How it should sound. The brand's own voice, when left out");

export const searchOps = [
  // ---------- SEO agent ----------
  op({
    name: "seo.get", summary: "Get the SEO agent's last check of the brand's website: a score out of 100, what to fix, what could be better, and what is already right. Null until seo.check has run.", scope: "read", method: "GET", path: "/seo", input: z.object({}),
    run: (ctx) => seoOf(ctx.workspaceId),
  }),
  op({
    name: "seo.check", summary: "Read the brand's website, up to 50 pages or as many as the plan says, and list what keeps people from finding it in search, with the pages and how to fix each. Changes nothing on the site and uses no AI draft.", scope: "write", method: "POST", path: "/seo/check",
    input: z.object({ link: link.optional() }), run: (ctx, i) => runSeo(ctx.workspaceId, i.link),
  }),
  op({
    name: "seo.speed", summary: "Test how fast the home page is on a phone and on a computer, with Google's Lighthouse. Takes up to a minute and is kept with the last check. Only where seo.get says canTestSpeed.", scope: "write", method: "POST", path: "/seo/speed", input: z.object({}),
    run: (ctx) => runSpeed(ctx.workspaceId),
  }),
  op({
    name: "seo.rewrite", summary: "Write titles and descriptions for the pages the last check found without one of their own, or with one that is too long. The person puts them on the site. Uses 1 AI draft.", scope: "write", method: "POST", path: "/seo/rewrite", input: z.object({}),
    run: (ctx) => rewriteSeo(ctx.workspaceId),
  }),
  op({
    name: "seo.rivals", summary: `Set up to ${MAX_RIVALS} competitors' websites to watch, or as many as the plan says. Each SEO check says which pages they added since the last one, from their sitemaps.`, scope: "write", method: "PUT", path: "/seo/rivals",
    input: z.object({ links: z.array(z.string().trim().max(500)).max(MAX_RIVALS) }), run: (ctx, i) => setRivals(ctx.workspaceId, i.links),
  }),
  // ---------- Google Search Console and Analytics ----------
  op({
    name: "google.get", summary: "Get the brand's own numbers from Google for the last 28 days: from Search Console the clicks, impressions, average position, top searches and pages, searches just below the first results (near) and pages shown often but hardly opened (quiet); from Analytics the visits by channel, social network and AI assistant. Null until Google is connected.", scope: "read", method: "GET", path: "/google", input: z.object({}),
    run: (ctx) => googleOf(ctx.workspaceId),
  }),
  op({
    name: "google.connect", summary: "Start connecting Google Search Console and Google Analytics, read only. Returns a Google sign-in address for the person to open.", scope: "account", method: "POST", path: "/google/connect",
    input: z.object({ from: z.enum(["seo", "analytics"]).default("seo").describe("The page to come back to, and what to ask for: `seo` is Search Console, `analytics` is Search Console and Analytics. Google warns people about Analytics until it has verified the server's Google app.") }), run: (ctx, i) => startGoogle(ctx.workspaceId, ctx.userId, i.from),
  }),
  op({
    name: "google.choose", summary: "Pick which Search Console site and Analytics property belong to this brand, from `sites` and `properties` in google.get. Empty turns one off.", scope: "account", method: "PUT", path: "/google",
    input: z.object({ site: z.string().max(500).optional(), property: z.string().max(100).optional() }), run: (ctx, i) => chooseGoogle(ctx.workspaceId, i),
  }),
  op({
    name: "google.check", summary: "Read the numbers from Google again. Every SEO check does this too.", scope: "write", method: "POST", path: "/google/check", input: z.object({}),
    run: (ctx) => refreshGoogle(ctx.workspaceId),
  }),
  op({
    name: "google.disconnect", summary: "Disconnect Google and delete the stored access and numbers.", scope: "account", method: "DELETE", path: "/google", destructive: true, input: z.object({}),
    run: (ctx) => disconnectGoogle(ctx.workspaceId),
  }),
  // ---------- GEO agent ----------
  op({
    name: "geo.get", summary: "Get the GEO agent's last check: a visibility score out of 100, overall and for each AI assistant, with the change since the check before; for each question who was named and what was read; which AI crawlers may read the site; and changes to the brand's own pages with text ready to paste (`fixes`: today's two and the rest). Null until geo.check has run.", scope: "read", method: "GET", path: "/geo", input: z.object({}),
    run: (ctx) => geoOf(ctx.workspaceId),
  }),
  op({
    name: "geo.questions", summary: `Suggest the questions buyers might ask an AI before they know the brand, from its own pages. As many as the plan tracks each week. Replaces the saved questions. Next, use geo.check.`, scope: "write", method: "POST", path: "/geo/questions",
    input: z.object({ link: link.optional(), name: name.optional() }), run: (ctx, i) => suggestQuestions(ctx.workspaceId, i),
  }),
  op({
    name: "geo.check", summary: "Ask each AI assistant this server has a key for (`asks` in geo.get), with live web search, every question, and see whether it names or links the brand. They aren't told whose questions they are. Also reads which AI crawlers the site lets in, and writes changes for the brand's own pages. Each question answered counts once toward the plan's questions. Takes up to a minute.", scope: "write", method: "POST", path: "/geo/check",
    input: z.object({ link: link.optional(), name: name.optional(), questions: z.array(z.string().trim().max(200)).max(MAX_QUESTIONS).optional().describe("Questions that don't name the brand. Uses the saved ones when left out") }),
    run: (ctx, i) => runGeo(ctx.workspaceId, i),
  }),
  op({
    name: "geo.fix", summary: "Mark one of the changes from geo.get as done, skipped or open again. The person makes the change on their own site.", scope: "write", method: "PATCH", path: "/geo/fixes/{id}",
    input: z.object({ id, state: z.enum(["done", "skipped", "open"]) }), run: (ctx, i) => markFix(ctx.workspaceId, i.id, i.state),
  }),
  op({
    name: "geo.pitch", summary: "Write a short message to whoever runs a page the AI answers were read from, asking them to consider mentioning the brand. `url` is one of the places from geo.get. The person sends it themselves. Uses 1 AI draft.", scope: "write", method: "POST", path: "/geo/pitch",
    input: z.object({ url: z.url({ protocol: /^https?$/ }).max(2000) }), run: (ctx, i) => writePitch(ctx.workspaceId, i.url),
  }),
  op({
    name: "geo.llms", summary: "Make an llms.txt for the brand's website from the titles and descriptions of its own pages. The person puts it on the site. Uses no AI.", scope: "read", method: "GET", path: "/geo/llms", input: z.object({}),
    run: async (ctx) => ({ text: await llmsFor(ctx.workspaceId) }),
  }),
  // ---------- Reddit agent ----------
  op({
    name: "reddit.get", summary: "Get what the Reddit agent looks for, and the threads it found: what each person asks, why an answer would help, the community's rules on promotion where they could be read, and the reply drafted for it.", scope: "read", method: "GET", path: "/reddit", input: z.object({}),
    run: (ctx) => redditOf(ctx.workspaceId),
  }),
  op({
    name: "reddit.words", summary: "Set the words and phrases the Reddit agent looks for. Without `words` it works them out from the brand's website.", scope: "write", method: "PUT", path: "/reddit/words",
    input: z.object({ words: z.array(z.string().trim().max(80)).max(10).optional() }), run: (ctx, i) => setWords(ctx.workspaceId, i.words),
  }),
  op({
    name: "reddit.find", summary: "Search Reddit for threads where the brand could really help, with live web search. Only threads the search opened are kept. Counts toward the plan's Reddit searches. Takes up to a minute.", scope: "write", method: "POST", path: "/reddit/find", input: z.object({}),
    run: async (ctx) => ({ found: await findNew(ctx.workspaceId), ...(await redditOf(ctx.workspaceId)) }),
  }),
  op({
    name: "reddit.add", summary: "Add a Reddit thread by its link, to draft a reply for it.", scope: "write", method: "POST", path: "/reddit/threads",
    input: z.object({ url: z.string().trim().min(1).max(500), title: z.string().trim().max(300).default("") }), run: (ctx, i) => addThread(ctx.workspaceId, i.url, i.title),
  }),
  op({
    name: "reddit.reply", summary: "Read a thread and its community's rules, then draft a reply in the brand's voice that says who it is from. Nothing is posted: the person posts it from their own Reddit account. Counts toward the plan's Reddit replies. Takes up to a minute.", scope: "write", method: "POST", path: "/reddit/threads/{id}/reply",
    input: z.object({ id, pasted: z.string().trim().max(10_000).optional().describe("The thread's text, when the person copied it. Helps when Reddit can't be opened") }), run: (ctx, i) => draftReply(ctx.workspaceId, i.id, i.pasted),
  }),
  op({
    name: "reddit.update", summary: "Change a drafted reply, or mark a thread as replied or hidden.", scope: "write", method: "PATCH", path: "/reddit/threads/{id}",
    input: z.object({ id, status: z.enum(["new", "replied", "hidden"]).optional(), reply: z.string().max(10_000).optional() }),
    run: (ctx, { id: threadId, ...change }) => { if (!Object.values(change).some((x) => x !== undefined)) throw new AppError("invalid", "Say what to change."); return changeThread(ctx.workspaceId, threadId, change); },
  }),
  // ---------- Working by themselves ----------
  op({
    name: "schedules.set", summary: `Set how often an agent works by itself. ${(Object.keys(CHOICES) as AutoAgent[]).map((x) => `${x}: ${CHOICES[x].join(", ")}`).join(". ")}. refresh is the Writer agent writing a new version of a page that loses clicks in Google search. often is about three times a week, twice is twice a month. What it finds waits to be read, and counts toward the plan as if the person had asked.`, scope: "write", method: "PUT", path: "/schedules/{agent}",
    input: z.object({ agent: z.enum(["seo", "aeo", "geo", "reddit", "writer", "refresh", "code"]), every: z.enum(["day", "often", "week", "twice", "off"]) }),
    run: async (ctx, i) => { if (i.agent === "code" && i.every !== "off" && !ctx.scopes.includes("publish")) throw new AppError("forbidden", "This API key doesn't have the publish permission."); await setEvery(ctx.workspaceId, i.agent, i.every); return i; },
  }),
  // ---------- Writer agent ----------
  op({
    name: "articles.list", summary: "List the articles the Writer agent has written, newest first, and its suggestions for the next ones.", scope: "read", method: "GET", path: "/articles", input: z.object({}),
    async run(ctx) {
      const [rows, { topics, auto }] = await Promise.all([(await getDb()).select().from(a).where(eq(a.workspaceId, ctx.workspaceId)).orderBy(desc(a.updatedAt)).limit(200), setupOf(ctx.workspaceId)]);
      return { articles: rows.map((x) => ({ id: x.id, phrase: x.phrase, title: x.title, url: x.url, words: wordCount(x.body), postId: x.postId, createdAt: x.createdAt, updatedAt: x.updatedAt })), topics, every: everyOf(auto, "writer") };
    },
  }),
  op({
    name: "articles.topics", summary: "Suggest searches the brand could answer with an article, from its own pages, the questions where an AI didn't name it and, with Search Console connected, the searches it nearly ranks for. No search volumes are known, so none are given. Replaces the last suggestions.", scope: "write", method: "POST", path: "/articles/topics", input: z.object({}),
    run: async (ctx) => ({ topics: await suggestTopics(ctx.workspaceId) }),
  }),
  op({
    name: "articles.write", summary: `Write an article for the brand's own website that answers one search, from its own pages and the notes given, with links to other pages of theirs and a picture for the top. Saves it as a draft with the claims to check and what only the person can add. Counts toward the plan's articles. Takes up to three minutes.`, scope: "write", method: "POST", path: "/articles",
    input: z.object({ phrase: z.string().trim().min(3).max(200).describe("What someone types into Google or asks an AI"), notes: z.string().trim().max(20_000).default("").describe("Facts, examples and links to use. Nothing is made up, so what isn't here or on their pages is left out"), tone, picture: z.boolean().default(true).describe("Also make the picture for the top. Uses 1 picture") }),
    run: async (ctx, i) => show(await newArticle(ctx.workspaceId, i)),
  }),
  op({
    name: "articles.refresh", summary: "Bring a page that is already online up to date: keep what helps, fix what is thin or old, and answer its search better. With Search Console connected it also looks at what Google already shows the page for. Saves it as a new article; the live page changes only when the person puts it there. Counts toward the plan's articles. Takes up to two minutes.", scope: "write", method: "POST", path: "/articles/refresh",
    input: z.object({ url: z.string().trim().min(3).max(500).describe("A page on the brand's own website"), phrase: z.string().trim().max(200).default("").describe("The search it should answer. The one it is already found with most, when left out"), notes: z.string().trim().max(20_000).default("").describe("What has changed since it was written"), tone }),
    run: async (ctx, i) => show(await refreshArticle(ctx.workspaceId, i)),
  }),
  op({
    name: "articles.rewrite", summary: "Change one part of an article: its opening (part 0) or a section under a ## heading, counted from the top. Uses no AI draft.", scope: "write", method: "POST", path: "/articles/{id}/rewrite",
    input: z.object({ id, part: z.int().min(0).max(100), how: z.string().trim().min(3).max(500).describe("What to change, such as: make it shorter") }),
    run: async (ctx, i) => show(await changePart(ctx.workspaceId, await find(ctx, i.id), i)),
  }),
  op({
    name: "articles.picture", summary: "Make a wide picture for the top of an article. Uses 1 picture.", scope: "write", method: "POST", path: "/articles/{id}/picture",
    input: z.object({ id, about: z.string().trim().max(500).default("").describe("What it should show. Worked out from the article when left out"), change: z.string().trim().max(300).default("").describe("With `about`: what to do differently this time, such as: at night"), look: z.enum(["illustration", "photo", "simple"]).default("illustration") }),
    async run(ctx, i) {
      const row = await find(ctx, i.id);
      const file = await drawFor(ctx.workspaceId, { ...i, text: `${row.title}\n\n${row.body}`, shape: "wide" });
      await (await getDb()).update(a).set({ mediaId: file.id, updatedAt: new Date() }).where(eq(a.id, row.id));
      return showMedia(file);
    },
  }),
  op({
    name: "media.draw", summary: "Make a picture from a description, or from the text of a post, and add it to the brand's files. Attach it to a post with mediaIds. Uses 1 picture.", scope: "write", method: "POST", path: "/media/draw",
    input: z.object({ about: z.string().trim().max(500).default("").describe("What it shows"), text: z.string().max(100_000).default("").describe("The post it goes with. Used to work out what to show when `about` is empty"), change: z.string().trim().max(300).default("").describe("With `about`: what to do differently this time, such as: at night"), look: z.enum(["illustration", "photo", "simple"]).default("illustration"), shape: z.enum(["square", "wide", "tall"]).default("square") }), run: async (ctx, i) => showMedia(await drawFor(ctx.workspaceId, i)),
  }),
  op({
    name: "articles.publish", summary: "Get an article ready for a connected blog, word for word, with its picture, page address and description. Where the platform wants to be told that AI helped, a line that says so is added. Changes made since are taken over until it is approved. Returns the version; next, use posts.approve now or for a set time, once the person says yes.", scope: "write", method: "POST", path: "/articles/{id}/publish", input: z.object({ id, accountId: z.string().describe("One of the blogs from articles.get") }),
    async run(ctx, i) {
      const row = await find(ctx, i.id);
      if (!row.body.trim()) throw new AppError("invalid", "The article is empty.");
      const account = (await blogsOf(ctx)).find((x) => x.accountId === i.accountId);
      if (!account) throw new AppError("not_found", "That blog isn't connected.");
      const { postId } = await postFor(ctx, row);
      const p = platform(account.platform), text = withAiLine(p, row.body.trim()), keys = Object.keys(p.settings?.shape ?? {}), mediaIds = row.mediaId && p.formats[0].media.max ? [row.mediaId] : [];
      const page = Object.fromEntries(Object.entries({ slug: row.slug, description: row.description }).filter(([k, x]) => x && keys.includes(k)));
      const db = await getDb();
      const [had] = await db.select().from(v).where(and(eq(v.postId, postId), eq(v.accountId, i.accountId)));
      if (had) {
        // What the person changed on the post itself stays, unless the article is newer.
        if (["draft", "failed"].includes(had.status) && row.updatedAt > had.updatedAt) await db.update(v).set({ content: { ...had.content, title: row.title, text }, mediaIds, settings: { ...had.settings, ...page }, updatedAt: new Date() }).where(eq(v.id, had.id));
        return { postId, versionId: had.id };
      }
      const made = await addVersion(ctx, { postId, platform: account.platform, accountId: account.accountId, title: row.title, text, mediaIds, settings: { ...(await usualSettings(ctx.workspaceId, account.platform, account.accountId)), ...page } });
      return { postId, versionId: made.id };
    },
  }),
  op({
    name: "articles.pull", summary: "Propose an article to the GitHub repository the person's website is made from, as a Markdown file written like the ones already there, in a pull request. An update of a page changes that page's file. The site changes only when the person merges it. On a public repository everyone can see it.", scope: "publish", method: "POST", path: "/articles/{id}/pull", input: z.object({ id }),
    run: async (ctx, i) => proposeArticle(ctx.workspaceId, await find(ctx, i.id)),
  }),
  op({
    name: "articles.get", summary: "Get one article with its checks, as Markdown and HTML, and where it was or can be published.", scope: "read", method: "GET", path: "/articles/{id}", input: z.object({ id }),
    async run(ctx, i) {
      const row = await find(ctx, i.id), code = await linkOf(ctx.workspaceId);
      const [file] = row.mediaId ? await (await getDb()).select().from(schema.media).where(eq(schema.media.id, row.mediaId)) : [];
      return { ...show(row), html: toHtml(row.body), picture: file ? showMedia(file) : null, blogs: await outOf(ctx, row), repo: code?.repo ? { name: code.repo, public: code.public } : null };
    },
  }),
  op({
    name: "articles.update", summary: "Change an article. `url` is where the person published it, so posts about it can link there.", scope: "write", method: "PATCH", path: "/articles/{id}",
    input: z.object({ id, phrase: z.string().trim().min(3).max(200).optional(), title: z.string().trim().max(200).optional(), slug: z.string().trim().max(100).optional(), description: z.string().trim().max(500).optional(), body: z.string().max(100_000).optional(), url: z.union([z.literal(""), z.url({ protocol: /^https?$/ }).max(500)]).optional() }),
    async run(ctx, { id: articleId, slug, ...change }) {
      await find(ctx, articleId);
      const [row] = await (await getDb()).update(a).set({ ...change, ...(slug !== undefined ? { slug: slugOf(slug) } : {}), updatedAt: new Date() }).where(and(eq(a.id, articleId), eq(a.workspaceId, ctx.workspaceId))).returning();
      return show(row);
    },
  }),
  op({
    name: "articles.share", summary: "Start a post about an article, with the link to it when its url is known. Next, use posts.adapt so each channel's agent writes its own version. Returns the post it already has, if there is one.", scope: "write", method: "POST", path: "/articles/{id}/share", input: z.object({ id }),
    async run(ctx, i) {
      const row = await find(ctx, i.id);
      if (!row.postId && !row.body.trim()) throw new AppError("invalid", "The article is empty.");
      return postFor(ctx, row);
    },
  }),
  op({
    name: "articles.delete", summary: "Delete an article. A post made from it stays.", scope: "write", method: "DELETE", path: "/articles/{id}", destructive: true, input: z.object({ id }),
    async run(ctx, i) { await find(ctx, i.id); await (await getDb()).delete(a).where(and(eq(a.id, i.id), eq(a.workspaceId, ctx.workspaceId))); return { deleted: true }; },
  }),
];
