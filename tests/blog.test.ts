import { readFileSync } from "node:fs";
import { eq, sql } from "drizzle-orm";
import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";

const who = vi.hoisted(() => ({ user: null as { id: string; email: string } | null, refreshed: [] as string[] }));
vi.mock("@/auth", () => ({ currentUser: async () => who.user }));
vi.mock("next/cache", () => ({ revalidatePath: (p: string) => { who.refreshed.push(p); } }));

import * as act from "@/app/blog-editor/act/route";
import * as image from "@/app/blog-editor/image/route";
import { GET as latest } from "@/app/blog/latest/[count]/route";
import { GET as media } from "@/app/blog/media/[file]/route";
import sitemap from "@/app/sitemap";
import { isFounder, maySignIn } from "@/core/access";
import { liveAddresses, livePost, livePosts } from "@/core/blog";
import { mediaOf, relatedTo, slugify, stageOf, type BlogPost } from "@/core/blog-shared";
import { SITE } from "@/core/site";
import { getDb, rowsOf, schema } from "@/db";

const FOUNDER = "founder@example.com", HERE = "https://weposted.example.com";
const post = (body: unknown, headers: Record<string, string> = {}) => act.POST(new Request(`${HERE}/blog-editor/act`, { method: "POST", headers: { origin: HERE, host: "weposted.example.com", "content-type": "application/json", ...headers }, body: JSON.stringify(body) }));
const ok = async (body: unknown) => { const r = await post(body), data = await r.json(); expect(r.status, JSON.stringify(data)).toBe(200); return data as BlogPost; };
const no = async (body: unknown) => { const r = await post(body), data = await r.json(); expect(r.status).toBeGreaterThanOrEqual(400); return data.error.message as string; };
const text = (x: Partial<BlogPost> & { auto?: boolean } = {}) => ({ title: "A first post", description: "", body: "Some text.", topic: "", cover: "", slug: "", auto: false, ...x });
const write = async (x: Partial<BlogPost> = {}) => { const p = await ok({ do: "create" }); return ok({ do: "save", id: p.id, post: text(x) }); };
const soon = (ms: number) => new Date(Date.now() + ms).toISOString();
/** As if the clock moved on: the database has its own clock, so the post's time moves instead. */
const wait = async (id: string, ms: number) => (await getDb()).update(schema.blogPosts).set({ publishedAt: sql`published_at - make_interval(secs => ${ms / 1000})` }).where(eq(schema.blogPosts.id, id));
const addresses = async () => (await sitemap()).map((x) => x.url);
const PNG = () => sharp({ create: { width: 900, height: 600, channels: 3, background: "teal" } }).png().toBuffer();

beforeEach(async () => {
  vi.stubEnv("FOUNDER_EMAIL", FOUNDER);
  who.user = { id: "f", email: FOUNDER };
  who.refreshed = [];
  await (await getDb()).delete(schema.blogPosts);
});

describe("who may write", () => {
  it("is one person, and nobody when the setting is missing", () => {
    expect([isFounder(FOUNDER), isFounder("Founder@Example.com "), isFounder("other@example.com"), isFounder(""), isFounder(null), isFounder(undefined)]).toEqual([true, true, false, false, false, false]);
    for (const empty of ["", "  "]) { vi.stubEnv("FOUNDER_EMAIL", empty); expect([isFounder(FOUNDER), isFounder(""), isFounder(null)]).toEqual([false, false, false]); }
  });
  it("needs an address the sign-in service has confirmed", () => {
    expect(maySignIn("google", FOUNDER, false)).toBe(false);
    expect(maySignIn("google", FOUNDER, undefined)).toBe(false);
    expect(maySignIn("google", FOUNDER, true)).toBe(true);
  });
  const p = "11111111-1111-4111-8111-111111111111";
  const actions = [{ do: "create" }, { do: "save", id: p, post: text() }, { do: "publish", id: p }, { do: "schedule", id: p, at: soon(9e6) }, { do: "unpublish", id: p }, { do: "delete", id: p }, { do: "nonsense" }];
  it.each([["signed out", null, FOUNDER], ["someone else", { id: "x", email: "customer@example.com" }, FOUNDER], ["the setting is missing", { id: "f", email: FOUNDER }, ""]] as const)("%s: every action is refused as if nothing were there", async (_, user, setting) => {
    const mine = await write();
    who.user = user;
    vi.stubEnv("FOUNDER_EMAIL", setting);
    for (const a of actions.map((x) => ("id" in x ? { ...x, id: mine.id } : x))) { const r = await post(a); expect([r.status, await r.text()], a.do).toEqual([404, "Not found"]); }
    for (const body of [JSON.stringify({ bytes: 10 }), JSON.stringify({ id: p })]) expect((await image.POST(new Request(`${HERE}/blog-editor/image`, { method: "POST", headers: { origin: HERE, "content-type": "application/json" }, body }))).status).toBe(404);
    expect((await image.POST(new Request(`${HERE}/blog-editor/image`, { method: "POST", headers: { origin: HERE }, body: new Uint8Array(await PNG()) }))).status).toBe(404);
    const rows = await (await getDb()).select().from(schema.blogPosts);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ title: "A first post", status: "draft" });
  });
  it("answers other ways of asking the same way", async () => {
    for (const route of [act, image]) for (const m of ["GET", "PUT", "DELETE", "OPTIONS"] as const) expect((await route[m]()).status).toBe(404);
  });
  it("refuses a request sent from another website", async () => {
    expect((await post({ do: "create" }, { origin: "https://evil.example" })).status).toBe(403);
    expect(await (await getDb()).select().from(schema.blogPosts)).toHaveLength(0);
  });
  it("checks on every page too, and keeps the words out of code sent to other people", () => {
    for (const f of ["layout", "page", "[id]/page"]) expect(readFileSync(`src/app/blog-editor/${f}.tsx`, "utf8")).toMatch(/if \(!\(await signedInAsFounder\(\)\)\) notFound\(\);/);
    expect(readFileSync("src/ui/nav.tsx", "utf8")).not.toMatch(/blog/i);
    expect(readFileSync("src/app/(app)/layout.tsx", "utf8")).toContain('isFounder(user.email) ? <a className="opt" href="/blog-editor">');
    for (const f of ["public/landing.html", "public/robots.txt", "src/app/robots.ts", "src/core/site.ts", "README.md", "src/app/llms.txt/route.ts"]) { let s = ""; try { s = readFileSync(f, "utf8"); } catch { /* there is none */ } expect(s, f).not.toMatch(/blog-editor/); }
  });
});

describe("a post", () => {
  it("is written, published, changed, taken down and deleted", async () => {
    const p = await write({ body: "Hello.", topic: "Writing" });
    expect([p.slug, stageOf(p), who.refreshed]).toEqual(["a-first-post", "draft", []]);
    expect(await livePost("a-first-post")).toBeNull();
    const out = await ok({ do: "publish", id: p.id });
    expect(stageOf(out)).toBe("live");
    expect(who.refreshed).toContain("/blog/[slug]");
    expect((await livePost("a-first-post"))?.body).toBe("Hello.");
    who.refreshed = [];
    await ok({ do: "save", id: p.id, post: text({ body: "Hello again.", slug: p.slug }) });
    expect((await livePost("a-first-post"))?.body).toBe("Hello again.");
    expect(who.refreshed).toContain("/blog/[slug]");
    const back = await ok({ do: "unpublish", id: p.id });
    expect([stageOf(back), back.publishedAt, await livePosts()]).toEqual(["draft", out.publishedAt, []]);
    expect((await ok({ do: "publish", id: p.id })).publishedAt).toBe(out.publishedAt); // keeps its first date
    await ok({ do: "delete", id: p.id });
    expect(await livePosts()).toEqual([]);
    expect(await no({ do: "publish", id: p.id })).toContain("no longer exists");
  });
  it("never changes by itself once people can read it", async () => {
    const p = await write();
    await ok({ do: "publish", id: p.id });
    expect(await no({ do: "save", id: p.id, post: text({ body: "x", auto: true }) })).toContain("Press Update");
    expect((await livePost(p.slug))?.body).toBe("Some text.");
  });
  it("needs a title and text before it goes out", async () => {
    for (const x of [{ title: "" }, { title: "  " }, { body: "" }, { body: " \n " }]) { const p = await write(x); expect(await no({ do: "publish", id: p.id })).toContain("title and some text"); expect(await no({ do: "schedule", id: p.id, at: soon(9e6) })).toContain("title and some text"); }
    const p = await write();
    await ok({ do: "publish", id: p.id });
    expect(await no({ do: "save", id: p.id, post: text({ body: "" }) })).toContain("needs a title and text");
  });
  it("can't go out under an address made for nothing", async () => {
    const p = await write({ title: "你好" });
    expect(await no({ do: "publish", id: p.id })).toContain("Post settings");
  });
});

describe("the web address", () => {
  it("follows the title until the post is out, then stays", async () => {
    const p = await write();
    expect((await ok({ do: "save", id: p.id, post: text({ title: "Another name" }) })).slug).toBe("another-name");
    await ok({ do: "publish", id: p.id });
    expect((await ok({ do: "save", id: p.id, post: text({ title: "Third name" }) })).slug).toBe("another-name");
  });
  it("is never used twice", async () => {
    await write();
    const second = await write();
    expect(second.slug).toBe("a-first-post-2");
    expect(await no({ do: "save", id: second.id, post: text({ slug: "a-first-post" }) })).toContain("Another post uses");
    for (const slug of ["media", "latest"]) expect(await no({ do: "save", id: second.id, post: text({ slug }) })).toContain("Another post uses");
  });
  it("leads from the old one to the new one", async () => {
    const p = await write();
    await ok({ do: "publish", id: p.id });
    await ok({ do: "save", id: p.id, post: text({ slug: "better" }) });
    expect((await livePost("a-first-post"))?.slug).toBe("better");
    expect(liveAddresses(await livePosts()).sort()).toEqual(["a-first-post", "better"]);
    const other = await write({ title: "Other" });
    expect(await no({ do: "save", id: other.id, post: text({ slug: "a-first-post" }) })).toContain("Another post uses");
    expect((await ok({ do: "save", id: p.id, post: text({ slug: "a-first-post" }) })).slug).toBe("a-first-post"); // and back again
    expect((await livePost("better"))?.slug).toBe("a-first-post");
  });
  it("still leads there after the post was planned again", async () => {
    const p = await write();
    await ok({ do: "publish", id: p.id });
    await ok({ do: "unpublish", id: p.id });
    await ok({ do: "schedule", id: p.id, at: soon(3600_000) });
    expect((await ok({ do: "save", id: p.id, post: text({ title: "New name" }) })).slug).toBe("a-first-post");
    await ok({ do: "save", id: p.id, post: text({ slug: "moved" }) });
    await wait(p.id, 3601_000);
    expect((await livePost("a-first-post"))?.slug).toBe("moved");
  });
  it("is made of plain letters", () => expect([slugify("What's Café 24/7?"), slugify("--"), slugify("a".repeat(99)).length]).toEqual(["whats-cafe-24-7", "", 80]));
});

describe("planning", () => {
  const everywhere = async (slug: string) => {
    vi.stubEnv("WEPOSTED_URL", SITE);
    const shown = await (await latest(new Request(HERE), { params: Promise.resolve({ count: "3" }) })).json() as { slug: string }[];
    const asVisitor = await (await getDb()).transaction(async (tx) => {
      await tx.execute(sql`CREATE ROLE blog_visitor`);
      await tx.execute(sql`GRANT USAGE ON SCHEMA public TO blog_visitor`);
      await tx.execute(sql`GRANT ALL ON ALL TABLES IN SCHEMA public TO blog_visitor`);
      await tx.execute(sql`SET LOCAL ROLE blog_visitor`);
      const seen = rowsOf(await tx.execute(sql`SELECT slug FROM blog_posts`)) as { slug: string }[];
      const changed = rowsOf(await tx.execute(sql`UPDATE blog_posts SET title = 'hacked' RETURNING id`)).length + rowsOf(await tx.execute(sql`DELETE FROM blog_posts RETURNING id`)).length;
      expect(changed).toBe(0);
      throw Object.assign(new Error("undo"), { seen });
    }).catch((e: Error & { seen?: { slug: string }[] }) => { if (e.message !== "undo") throw e; return e.seen!; });
    return [Boolean(await livePost(slug)), (await livePosts()).some((p) => p.slug === slug), shown.some((p) => p.slug === slug), (await addresses()).includes(`${SITE}/blog/${slug}`), asVisitor.some((p) => p.slug === slug)];
  };
  it("hides a post everywhere until its time, the database included, then shows it without anyone doing anything", async () => {
    const p = await write(), planned = await ok({ do: "schedule", id: p.id, at: soon(5 * 60_000) });
    expect(stageOf(planned)).toBe("scheduled");
    expect(await everywhere(p.slug)).toEqual([false, false, false, false, false]);
    expect((await addresses()).some((a) => a.includes("/blog"))).toBe(false); // an empty blog isn't listed either
    await wait(p.id, 5 * 60_000 + 1000);
    expect(await everywhere(p.slug)).toEqual([true, true, true, true, true]);
    expect(await addresses()).toContain(`${SITE}/blog`);
  });
  it("lets nobody add a post through a host's own web API", async () => {
    const add = (await getDb()).transaction(async (tx) => {
      await tx.execute(sql`CREATE ROLE blog_visitor`);
      await tx.execute(sql`GRANT ALL ON ALL TABLES IN SCHEMA public TO blog_visitor`);
      await tx.execute(sql`SET LOCAL ROLE blog_visitor`);
      await tx.execute(sql`INSERT INTO blog_posts (id, slug, status, published_at) VALUES ('x', 'x', 'published', now())`);
    });
    await expect(add).rejects.toThrow();
    expect(await (await getDb()).select().from(schema.blogPosts)).toEqual([]);
  });
  it("takes only a time that is ahead, within a year", async () => {
    const p = await write();
    expect(await no({ do: "schedule", id: p.id, at: soon(-60_000) })).toContain("has passed");
    expect(await no({ do: "schedule", id: p.id, at: soon(400 * 86400_000) })).toContain("next year");
    expect(await no({ do: "schedule", id: p.id, at: "whenever" })).toContain("Pick a date");
  });
  it("can be moved, called off or cut short", async () => {
    const p = await write(), later = soon(48 * 3600_000);
    await ok({ do: "schedule", id: p.id, at: soon(3600_000) });
    expect((await ok({ do: "save", id: p.id, post: text({ body: "Changed.", auto: true }) })).publishedAt).not.toBeNull(); // still planned
    expect((await ok({ do: "schedule", id: p.id, at: later })).publishedAt).toBe(later);
    expect(await ok({ do: "unpublish", id: p.id })).toMatchObject({ status: "draft", publishedAt: null });
    await ok({ do: "schedule", id: p.id, at: later });
    expect(stageOf(await ok({ do: "publish", id: p.id }))).toBe("live");
    expect(await no({ do: "schedule", id: p.id, at: later })).toContain("already live");
  });
});

describe("pictures", () => {
  const send = (body: BodyInit) => image.POST(new Request(`${HERE}/blog-editor/image`, { method: "POST", headers: { origin: HERE, host: "weposted.example.com" }, body }));
  const show = (src: string) => { const u = new URL(src, HERE); return media(new Request(u), { params: Promise.resolve({ file: u.pathname.split("/").at(-1)! }) }); };
  it("are served from this site, resized and kept", async () => {
    const r = await send(new Uint8Array(await PNG())), { src } = await r.json() as { src: string };
    expect(r.status).toBe(200);
    expect(mediaOf(src)).toMatchObject({ width: 900, height: 600 });
    const small = await show(`${src}?w=640`), card = await show(`${src}?share`);
    expect([small.status, small.headers.get("cache-control"), small.headers.get("x-content-type-options")]).toEqual([200, expect.stringContaining("immutable"), "nosniff"]);
    expect((await sharp(Buffer.from(await small.arrayBuffer())).metadata()).width).toBe(640);
    expect(await sharp(Buffer.from(await card.arrayBuffer())).metadata()).toMatchObject({ width: 1200, height: 630, format: "jpeg" });
    expect((await show(`/blog/media/${crypto.randomUUID()}-10x10`)).status).toBe(404);
  });
  it("must really be pictures of up to 5 MB, whatever they are called", async () => {
    for (const bad of ["<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>", "<html><script>alert(1)</script></html>", "GIF89a but not really"]) expect((await send(bad)).status).toBe(400);
    expect((await send(new Uint8Array(await sharp(await PNG()).tiff().toBuffer()))).status).toBe(400);
    expect((await send(new Uint8Array(5_000_001))).status).toBe(400);
  });
});

it("suggests up to three others, the same topic first", () => {
  const c = (slug: string, topic: string) => ({ slug, topic, title: slug, cover: "", publishedAt: null });
  expect(relatedTo({ slug: "a", topic: "Writing" }, [c("a", "Writing"), c("b", "Results"), c("c", "Writing"), c("d", ""), c("e", "Results")]).map((x) => x.slug)).toEqual(["c", "b", "d"]);
});
