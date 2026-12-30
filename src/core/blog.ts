// The public blog's posts. Reading here shows only posts whose time has come; the database says the same for anyone reading it another way (migrations/0011_blog.sql).
import { and, desc, eq, lte, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { addressIsFixed, everLive, mediaOf, slugify, stageOf, TOPICS, type BlogPost } from "./blog-shared";
import { AppError } from "./errors";

const b = schema.blogPosts;
const live = and(eq(b.status, "published"), lte(b.publishedAt, sql`now()`));
const has = (slug: string) => sql`${slug} = ANY(${b.oldSlugs})`;
const out = (r: typeof b.$inferSelect): BlogPost => ({ ...r, publishedAt: r.publishedAt?.toISOString() ?? null, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() });

/** Newest first. */
export async function livePosts(limit = 1000): Promise<BlogPost[]> {
  return (await (await getDb()).select().from(b).where(live).orderBy(desc(b.publishedAt)).limit(limit)).map(out);
}
/** A post by its address, or by one it used to have. */
export async function livePost(slug: string): Promise<BlogPost | null> {
  const rows = await (await getDb()).select().from(b).where(and(live, or(eq(b.slug, slug), has(slug)))).limit(2);
  const row = rows.find((r) => r.slug === slug) ?? rows[0];
  return row ? out(row) : null;
}
/** The addresses a post may link to: of posts that are out, with the ones they used to have. */
export const liveAddresses = (posts: BlogPost[]) => posts.flatMap((p) => [...new Set([p.slug, ...p.oldSlugs])]);

// ---------- Below: only for the person who writes. src/server/founder.ts checks who that is before any of it runs. ----------

export async function allPosts(): Promise<BlogPost[]> {
  return (await (await getDb()).select().from(b).orderBy(desc(b.updatedAt))).map(out);
}
export async function postById(id: string): Promise<BlogPost | null> {
  const row = await (await getDb()).query.blogPosts.findFirst({ where: eq(b.id, id) });
  return row ? out(row) : null;
}
const mustFind = async (id: string) => (await postById(id)) ?? (() => { throw new AppError("not_found", "That post no longer exists."); })();
const change = async (id: string, set: Partial<typeof b.$inferInsert>) => out((await (await getDb()).update(b).set(set).where(eq(b.id, id)).returning())[0]);

/** What a post is called until it has a title. It can't be published under it. */
const UNNAMED = /^draft-[0-9a-f]{8}$/;
/** Addresses under /blog that belong to something else. */
const RESERVED = ["media", "latest"];

export async function createPost(): Promise<BlogPost> {
  const [row] = await (await getDb()).insert(b).values({ slug: `draft-${crypto.randomUUID().slice(0, 8)}` }).returning();
  return out(row);
}

async function taken(slug: string, id: string) {
  if (RESERVED.includes(slug)) return true;
  return (await (await getDb()).select({ id: b.id }).from(b).where(and(ne(b.id, id), or(eq(b.slug, slug), has(slug)))).limit(1)).length > 0;
}

export const PostInput = z.object({
  title: z.string().max(300), description: z.string().max(1000), body: z.string().max(400_000), topic: z.string(), cover: z.string(),
  /** Empty: made from the title. */
  slug: z.string().max(200),
  /** Saved by itself, not by pressing a button. A post people can read never changes that way. */
  auto: z.boolean(),
});

export async function savePost(id: string, input: z.infer<typeof PostInput>): Promise<BlogPost> {
  const post = await mustFind(id);
  if (input.auto && stageOf(post) === "live") throw new AppError("conflict", "This post is live now. Press Update to change it.");
  const title = input.title.trim(), fixed = addressIsFixed(post);
  if (stageOf(post) !== "draft" && (!title || !input.body.trim())) throw new AppError("invalid", "A published post needs a title and text. Unpublish it first if you want to start over.");
  let slug = slugify(input.slug);
  if (slug) { if (slug !== post.slug && (await taken(slug, id))) throw new AppError("conflict", `Another post uses the address /blog/${slug}. Pick a different one.`); }
  else if (fixed || !slugify(title)) slug = post.slug;
  else {
    const base = slugify(title);
    slug = base;
    for (let n = 2; await taken(slug, id); n++) slug = `${base}-${n}`;
  }
  // People may have the old address, so it leads to the new one from now on.
  const oldSlugs = [...post.oldSlugs, ...(fixed && slug !== post.slug ? [post.slug] : [])].filter((s, i, all) => all.indexOf(s) === i);
  return change(id, {
    title, slug, oldSlugs, description: input.description.trim(), body: input.body, updatedAt: new Date(),
    topic: (TOPICS as readonly string[]).includes(input.topic) ? input.topic : "", cover: mediaOf(input.cover) ? input.cover : "",
  });
}

function assertReady(post: BlogPost) {
  if (!post.title.trim() || !post.body.trim()) throw new AppError("invalid", "Add a title and some text first.");
  if (UNNAMED.test(post.slug)) throw new AppError("invalid", "This title can't be turned into a web address. Type one in Post settings.");
}

/** A post that was out before keeps its date. One that was only planned goes out today. */
export async function publishPost(id: string): Promise<BlogPost> {
  const post = await mustFind(id);
  assertReady(post);
  return change(id, { status: "published", publishedAt: everLive(post) ? new Date(post.publishedAt!) : new Date() });
}

const YEAR = 366 * 86400_000;
export async function schedulePost(id: string, at: string): Promise<BlogPost> {
  const post = await mustFind(id), when = Date.parse(at);
  assertReady(post);
  if (stageOf(post) === "live") throw new AppError("conflict", "This post is already live. Unpublish it first.");
  if (!Number.isFinite(when)) throw new AppError("invalid", "Pick a date and a time.");
  if (when <= Date.now()) throw new AppError("invalid", "That time has passed. Pick one that's still ahead.");
  if (when > Date.now() + YEAR) throw new AppError("invalid", "Pick a time within the next year.");
  const oldSlugs = everLive(post) && !post.oldSlugs.includes(post.slug) ? [...post.oldSlugs, post.slug] : post.oldSlugs; // people know this address, whatever its next date is
  return change(id, { status: "published", publishedAt: new Date(when), oldSlugs });
}

/** Back to a draft. Its date is kept only if people could read it. */
export async function unpublishPost(id: string): Promise<BlogPost> {
  const post = await mustFind(id);
  return change(id, { status: "draft", publishedAt: everLive(post) ? new Date(post.publishedAt!) : null });
}

export async function deletePost(id: string): Promise<BlogPost> {
  const post = await mustFind(id);
  await (await getDb()).delete(b).where(eq(b.id, id));
  return post;
}
