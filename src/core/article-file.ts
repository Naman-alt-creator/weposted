// An article as a file in the repository their website is made from, for sites that keep their articles as Markdown.
// It copies the way the articles already there are written, and proposes the change as a pull request.
import { and, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { slugOf } from "./article";
import { openPull, openRepo, pullState, type Snapshot } from "./code-host";
import { AppError } from "./errors";
import { loadMedia, readMedia } from "./media";

const { articles } = schema;
type Article = typeof articles.$inferSelect;
const MARKDOWN = /\.(md|mdx|markdown)$/i, HOME = /(^|\/)(blogs?|posts?|_posts|articles?|news|guides?|writing|content)(\/|$)/i, NOT = /(^|\/)(node_modules|\.[^/]+|docs?|changelogs?|test|tests|templates?|examples?)(\/|$)/i;
const DATED = /^\d{4}-\d{2}-\d{2}-/;
const dirOf = (p: string) => p.split("/").slice(0, -1).join("/");
const nameOf = (p: string) => p.split("/").at(-1)!;

/** Where their articles are, from the folder that holds the most of them. `own` means each one has a folder of its own. */
export function shelfOf(paths: string[]): { dir: string; own: string | null; files: string[] } | null {
  const shelves = new Map<string, { dir: string; own: string | null; files: string[] }>();
  for (const path of paths) {
    const dir = dirOf(path), name = nameOf(path);
    if (!MARKDOWN.test(name) || !HOME.test(dir) || NOT.test(path) || /^(readme|_index)\./i.test(name)) continue;
    const own = /^(index|page)\./i.test(name) ? name : null;
    const at = own ? dirOf(dir) : dir, key = `${at}|${own ?? ""}`;
    shelves.set(key, { dir: at, own, files: [...(shelves.get(key)?.files ?? []), path] });
  }
  const best = (s: { dir: string; files: string[] }) => s.files.length + (/blog|post|article/i.test(s.dir) ? 1000 : 0);
  return [...shelves.values()].sort((a, b) => best(b) - best(a))[0] ?? null;
}

/** The block of settings at the top of a Markdown file, one entry per key with everything under it. */
export function topOf(text: string): { fields: { key: string; raw: string; value: string }[]; body: string } | null {
  const m = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").match(/^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)([\s\S]*)$/);
  if (!m) return null;
  const fields: { key: string; raw: string; value: string }[] = [];
  for (const line of m[1].split("\n")) {
    const k = line.match(/^([A-Za-z_][\w-]*):(.*)$/);
    if (k) fields.push({ key: k[1], raw: line, value: k[2].trim().replace(/^(["'])([\s\S]*)\1$/, "$2") });
    else if (fields.length) fields.at(-1)!.raw += `\n${line}`;
  }
  return { fields, body: m[2] };
}

const IS = {
  title: /^(title|headline|name)$/i, description: /^(description|excerpt|summary|subtitle|deck|meta_?description|seo_?description)$/i, slug: /^(slug|permalink)$/i,
  created: /^(date|pub_?date|publish_?date|published_?(at|on)|date_?published|created(_?at)?)$/i, changed: /^(updated(_?(at|on|date))?|last_?mod(ified)?|modified|date_?modified)$/i,
  image: /^(image|cover|cover_?image|hero|hero_?image|thumbnail|og_?image|featured_?image)$/i, same: /^(layout|author|authors|lang|language|locale|type|template)$/i,
};
const quote = (s: string) => JSON.stringify(s.replace(/\s+/g, " ").trim());
const PICTURE = /^\/(.+)\/[^/]+\.(png|jpe?g|webp|avif)$/i;

/** In MDX, a bare < or { starts code. Outside code they are only meant as characters. */
const forMdx = (body: string) => body.split(/(```[\s\S]*?```|`[^`\n]*`)/).map((part, i) => (i % 2 ? part : part.replace(/[<{]/g, "\\$&"))).join("");
const bodyFor = (path: string, body: string) => (/\.mdx$/i.test(path) ? forMdx(body) : body).trim();

/** A new file written the way one of theirs is. Settings it has no answer for are left out and named. */
export function newFile(a: Pick<Article, "title" | "description" | "slug" | "body">, sample: string, path: string, now: string, picture: string | null) {
  const top = topOf(sample);
  if (!top?.fields.some((f) => IS.title.test(f.key))) return null;
  const left: string[] = [], lines: string[] = [];
  const day = (f: { raw: string; value: string }) => { const v = /T\d/.test(f.value) ? now : now.slice(0, 10); return /:\s*["']/.test(f.raw) ? `"${v}"` : v; };
  for (const f of top.fields) {
    const to = IS.title.test(f.key) ? quote(a.title) : IS.description.test(f.key) ? quote(a.description) : IS.created.test(f.key) || IS.changed.test(f.key) ? day(f)
      : IS.slug.test(f.key) ? quote(f.value.replace(/[^/]+(?=\/?$)/, a.slug)) : /^draft$/i.test(f.key) ? "false" : /^published$/i.test(f.key) ? (/^\d/.test(f.value) ? day(f) : "true")
      : IS.image.test(f.key) && picture ? quote(picture) : null;
    if (to !== null) lines.push(`${f.key}: ${to}`); else if (IS.same.test(f.key)) lines.push(f.raw); else left.push(f.key);
  }
  return { text: `---\n${lines.join("\n")}\n---\n\n${bodyFor(path, a.body)}\n`, left };
}

/** The same file with new words. Every setting that isn't about the words stays as it is. */
export function newText(a: Pick<Article, "title" | "description" | "body">, old: string, path: string, now: string) {
  const top = topOf(old);
  if (!top) return null;
  if (/\.mdx$/i.test(path) && /^(import|export)\s|<\/?[A-Z]/m.test(top.body.replace(/```[\s\S]*?```/g, ""))) throw new AppError("invalid", "That page has building blocks of its own between the words, and a new text would lose them. Copy the text in by hand.");
  const lines = top.fields.map((f) => {
    const to = IS.title.test(f.key) ? quote(a.title) : IS.description.test(f.key) ? quote(a.description) : IS.changed.test(f.key) ? now.slice(0, 10) : null;
    return to === null ? f.raw : `${f.key}: ${to}`;
  });
  return `---\n${lines.join("\n")}\n---\n\n${bodyFor(path, a.body)}\n`;
}
const slugAt = (path: string, own: string | null) => (own ? nameOf(dirOf(path)) : nameOf(path).replace(MARKDOWN, "").replace(DATED, "")).toLowerCase();

async function pictureFor(repo: Snapshot, workspaceId: string, a: Article, sample: string): Promise<{ path: string; data: Buffer; src: string } | null> {
  const had = topOf(sample)?.fields.find((f) => IS.image.test(f.key))?.value, src = had?.match(PICTURE);
  const root = src && ["public", "static"].find((r) => repo.files.some((f) => f.path === `${r}${had}`));
  if (!src || !root || !a.mediaId) return null;
  const [row] = await loadMedia(workspaceId, [a.mediaId]);
  const { data } = await readMedia(row, { jpeg: true, maxBytes: 1_500_000 });
  return { path: `${root}/${src[1]}/${a.slug}.jpg`, data, src: `/${src[1]}/${a.slug}.jpg` };
}

export async function proposeArticle(workspaceId: string, a: Article): Promise<{ url: string }> {
  if (!a.body.trim() || !a.title.trim()) throw new AppError("invalid", "The article needs a title and a text first.");
  const number = Number(a.pull.match(/\/pull\/(\d+)$/)?.[1]);
  const repo = await openRepo(workspaceId);
  if (number && a.pull.includes(`/${repo.repo}/pull/`) && (await pullState(workspaceId, repo.repo, number)) === "open") throw new AppError("conflict", "The pull request with this article is still open. Merge or close it first.");
  const shelf = shelfOf(repo.files.filter((f) => f.size < 400_000).map((f) => f.path));
  if (!shelf) throw new AppError("invalid", `There is no folder with Markdown articles in ${repo.repo}, so WePosted can't tell where this one belongs. Copy it in by hand.`);
  const article = { ...a, slug: a.slug || slugOf(a.title) }, now = new Date().toISOString();
  const has = shelf.files.find((p) => slugAt(p, shelf.own) === article.slug.toLowerCase());
  const read = async (path: string) => (await repo.read(repo.files.filter((f) => f.path === path)))[0].text;
  let files: { path: string; text: string | Buffer }[], left: string[] = [];
  if (has) {
    if (!a.url) throw new AppError("conflict", `Your site already has an article at ${article.slug}. Change the page address first.`);
    const text = newText(article, await read(has), has, now);
    if (!text) throw new AppError("invalid", `WePosted couldn't read how ${has} starts. Copy the text in by hand.`);
    files = [{ path: has, text }];
  } else {
    if (a.url) throw new AppError("invalid", `WePosted couldn't find the file for ${a.url} in ${repo.repo}. Copy the text in by hand.`);
    const from = [...shelf.files].sort().at(-1)!, sample = await read(from), end = nameOf(from).match(MARKDOWN)![0];
    const path = shelf.own ? `${shelf.dir}/${article.slug}/${shelf.own}` : `${shelf.dir}/${DATED.test(nameOf(from)) ? `${now.slice(0, 10)}-` : ""}${article.slug}${end}`;
    const picture = await pictureFor(repo, workspaceId, article, sample);
    const made = newFile(article, sample, path, now, picture?.src ?? null);
    if (!made) throw new AppError("invalid", `The articles in ${shelf.dir} don't start with a block of settings such as the title, so WePosted can't copy how they are made. Copy this one in by hand.`);
    left = made.left;
    files = [{ path, text: made.text }, ...(picture ? [{ path: picture.path, text: picture.data }] : [])];
  }
  const { url } = await openPull(workspaceId, repo, {
    files, branch: "article", title: `${has ? "Update" : "Add"} the article "${a.title.slice(0, 120)}"`,
    body: [`${has ? "New words for a page that is already online" : "A new article"}. It answers the search "${a.phrase}".`, `Nothing changes on the site until you merge this.`,
      left.length ? `Your other articles also have ${left.map((k) => `\`${k}\``).join(", ")}. They are left out here, so add them if your site needs them.` : "", `Proposed with [WePosted](https://weposted.app).`].filter(Boolean).join("\n\n"),
  });
  await (await getDb()).update(articles).set({ pull: url, updatedAt: sql`${articles.updatedAt}` }).where(and(eq(articles.id, a.id), eq(articles.workspaceId, workspaceId)));
  return { url };
}
