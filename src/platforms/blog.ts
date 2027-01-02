// For places that take articles: Markdown to HTML, and the small things articles need besides their text.
import { Marked } from "marked";
import { z } from "zod";
import { links } from "./text";
import type { Platform, PublishContext } from "./types";

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const web = (href: string) => /^(https?:|mailto:)/i.test(href);

const marked = new Marked({
  gfm: true, async: false,
  renderer: {
    // HTML in a post is shown as the characters someone typed, never run.
    html: ({ text }) => escape(text),
    link({ href, tokens }) { const label = this.parser.parseInline(tokens); return web(href) ? `<a href="${escape(href)}">${label}</a>` : label; },
    image: ({ href, text }) => (web(href) ? `<img src="${escape(href)}" alt="${escape(text)}">` : escape(text)),
  },
});
export const toHtml = (markdown: string) => (marked.parse(markdown) as string).trim();
export const figure = (url: string, alt: string) => `<figure><img src="${escape(url)}" alt="${escape(alt)}"></figure>`;

/** A closing line of nothing but hashtags is meant as the article's tags, so it leaves the text and becomes a list. */
export function splitTags(text: string, max: number): { text: string; tags: string[] } {
  const lines = text.trimEnd().split("\n");
  const last = lines.at(-1)?.trim() ?? "";
  if (!last || last.split(/[\s,]+/).some((w) => !/^#[\p{L}\p{N}_-]+$/u.test(w))) return { text: text.trimEnd(), tags: [] };
  return { text: lines.slice(0, -1).join("\n").trimEnd(), tags: [...new Set(last.split(/[\s,]+/).map((t) => t.slice(1)))].slice(0, max) };
}
/** A text an agent wrote, with the platform's line about AI at the end, above any closing hashtags. Other platforms' texts stay as they are. */
export function withAiLine({ aiRule }: Pick<Platform, "aiRule">, text: string): string {
  if (!aiRule || !text.trim() || text.includes(aiRule.line)) return text;
  const body = splitTags(text, 0).text;
  return [body, aiRule.line, text.trimEnd().slice(body.length).trim()].filter(Boolean).join("\n\n");
}
/** The first web address in a text, without the punctuation of the sentence around it. */
export const firstLink = (text: string) => links(text)[0]?.replace(/[.,;:!?]+$/, "");

/** What a page of its own has besides its text. Never carried over to the next article. */
export const PAGE_SETTINGS = z.object({ slug: z.string().max(100).optional().meta({ title: "Page address" }), description: z.string().max(500).optional().meta({ title: "Description for search results" }) });

/** Articles stay online for years, so links to their pictures must too. */
export const YEARS = 10 * 365 * 24;

/** Upload every picture once and return where each one now is. */
export async function uploadAll<T>(c: PublishContext, upload: (m: PublishContext["media"][number]) => Promise<T>): Promise<T[]> {
  const out: T[] = [];
  for (const [i, m] of c.media.entries()) out.push(await c.step(`media:${i}`, () => upload(m)));
  return out;
}

/** For places that show a picture from a link: Markdown for each one. */
export const pictures = (media: PublishContext["media"]) => media.map((m) => `![${m.alt.replace(/[[\]\n]/g, " ").trim()}](${m.publicUrl({ hours: YEARS })})`).join("\n\n");

export const ARTICLE_MEDIA = {
  imageMimes: ["image/jpeg", "image/png", "image/gif", "image/webp"], videoMimes: [], maxImageBytes: 30_000_000, maxVideoBytes: 0,
};
export const ARTICLE_BRIEF = `An article of 400-900 words in Markdown. The title says plainly what the reader gets. Open with the problem or what happened, then 2-4 short sections with ## headings, code blocks only where the original has code, and a plain ending.
Expand by explaining the reasoning already in the original. Never pad, and never invent examples, numbers, quotes or events to reach a length: a shorter honest article is better.
Don't repeat the title inside the text.`;
