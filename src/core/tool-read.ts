// The free tools that open a page or file someone names. They read it once, give back only what the tool shows, and keep nothing.
import { z } from "zod";
import { AppError } from "./errors";
import { decode, htmlParts, meta, normalizeUrl, PageError, safeFetch } from "./safe-fetch";
import type { LlmsLink, PageTags } from "./tool-work";

const QUICK = { maxBytes: 1_500_000, truncate: true, timeoutMs: 10_000 };
export const ToolRead = z.object({ do: z.enum(["tags", "robots", "llms", "site"]), url: z.string().trim().min(3, "Type a web address first.").max(2000, "That address is too long.") }).strict();

/** Only ordinary web addresses: an address with a name, password or odd port in it is not someone's website. */
function site(input: string) {
  const url = normalizeUrl(input);
  if (url.username || url.password || url.port) throw new AppError("invalid", "Use the plain address of the page, without a name, password or port in it.");
  return url;
}
async function page(input: string) {
  const res = await safeFetch(site(input).toString(), QUICK);
  if (!/html/i.test(res.type)) throw new AppError("invalid", "That address opens a file, not a web page.");
  return { url: res.url, html: res.body.toString("utf8") };
}
/** A text file at the root of a site, or null when there is none. A web page at that address isn't the file. */
async function file(input: string, path: string) {
  const url = new URL(path, site(input)).toString();
  const res = await safeFetch(url, { ...QUICK, maxBytes: 600_000 }).catch((e) => { if (e instanceof PageError && e.status >= 400 && e.status < 500 && e.status !== 429) return null; throw e; });
  return { url, text: !res || /html/i.test(res.type) ? null : res.body.toString("utf8") };
}

async function tags(input: string): Promise<PageTags> {
  const { url, html } = await page(input), code = html.replace(/<!--[\s\S]*?-->/g, " "), { title } = htmlParts(html);
  const at = (link: string) => { try { const u = new URL(link, url); return /^https?:$/.test(u.protocol) ? u.toString() : ""; } catch { return ""; } };
  const og = (name: string) => meta(code, `og:${name}`).slice(0, 1000), rawImage = og("image") || og("image:url") || og("image:secure_url");
  return { url, title: title.slice(0, 1000), description: meta(code, "description").slice(0, 1000), og: { title: og("title"), description: og("description"), image: rawImage && at(rawImage), url: og("url"), site_name: og("site_name") }, card: meta(code, "twitter:card").slice(0, 100), rawImage };
}

/** How many folders down a page is. The main pages are usually one. */
const deep = (l: LlmsLink) => new URL(l.url).pathname.split("/").filter(Boolean).length;
/** What a first llms.txt needs: the name, the summary the site gives itself, and the pages its home page leads to. */
async function start(input: string): Promise<{ name: string; summary: string; links: LlmsLink[] }> {
  const { url, html } = await page(input), home = new URL(url), shown = html.replace(/<!--[\s\S]*?-->/g, " ").replace(/<(script|style|noscript|svg|template)\b[\s\S]*?(<\/\1>|$)/gi, " ");
  const { title, description } = htmlParts(html), links = new Map<string, LlmsLink>();
  for (const [, href, inside] of shown.matchAll(/<a\b[^>]*?\bhref\s*=\s*("[^"]*"|'[^']*')[^>]*>([\s\S]{0,2000}?)<\/a>/gi)) {
    let to: URL;
    try { to = new URL(decode(href.slice(1, -1)), home); } catch { continue; }
    const words = (x: string) => decode(x.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    // Menus often put a bold name over a line about the page: that line makes a good note.
    const two = inside.match(/^(?:\s|<(?!\/?(?:b|strong|h[1-6])\b)[^>]*>)*<(b|strong|h[1-6])\b[^>]*>([\s\S]*?)<\/\1>([\s\S]*)$/i);
    const name = words(two?.[2] ?? inside).slice(0, 80), note = two ? words(two[3]).slice(0, 160) : "";
    to.hash = ""; to.search = "";
    if (to.host !== home.host || !/^https?:$/.test(to.protocol) || to.pathname === home.pathname || !name || /\/(sign-?(in|up)|log-?in|register|account|cart|checkout)(\/|$)/i.test(to.pathname) || /\.(png|jpe?g|svg|webp|gif|zip|css|js|xml)$/i.test(to.pathname)) continue;
    if (!links.has(to.toString())) links.set(to.toString(), { name, url: to.toString(), note });
    if (links.size >= 300) break;
  }
  return { name: (meta(html, "og:site_name") || title.split(/\s[|–—·:-]\s/).sort((a, b) => a.length - b.length)[0] || home.hostname.replace(/^www\./, "")).slice(0, 200), summary: description.slice(0, 500), links: [...links.values()].sort((a, b) => deep(a) - deep(b)).slice(0, 12) };
}

export async function readForTool(input: unknown) {
  const ask = ToolRead.safeParse(input);
  if (!ask.success) throw new AppError("invalid", ask.error.issues[0].message);
  const { url } = ask.data;
  switch (ask.data.do) {
    case "tags": return tags(url);
    case "site": return start(url);
    case "robots": return file(url, "/robots.txt");
    case "llms": return file(url, "/llms.txt");
  }
}
