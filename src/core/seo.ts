// The SEO agent: reads a site the way a search engine first sees it, and says what to fix. Fixed rules only, so it uses no AI.
import type { FrontPage, GeoReader, Rival, SeoIssue, SeoResult } from "@/db/schema";
import { AppError } from "./errors";
import { CHECKS } from "./site-score";
import { websiteOf } from "./links";
import { mayRead, sitemapsIn } from "./robots";
import { decode, htmlParts, meta, normalizeUrl, PageError, safeFetch } from "./safe-fetch";
import { worthReading } from "./source";

/** What someone without a plan gets. Plans say their own in src/core/plans.ts. */
export const MAX_PAGES = 50;
/** A slow site shouldn't keep the check going for ever. Pages it didn't get to are counted as more. */
const ENOUGH = 120_000;
/** Longer titles and descriptions are usually cut in results. Google sets no limit, so these are only guides. */
export const TITLE = 60, DESCRIPTION = 160;
const QUICK = { maxBytes: 1_500_000, truncate: true, timeoutMs: 12_000 };

export type Seen = {
  url: string; title: string; description: string; h1: string[]; noindex: boolean; canonical: string; words: number;
  images: number; unlabelled: number; share: boolean; phone: boolean; structured: boolean; links: string[];
};

const attr = (tag: string, name: string) => { const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i")); return m ? decode(m[1] ?? m[2] ?? m[3] ?? "") : null; };
const tags = (html: string, name: string) => [...html.matchAll(new RegExp(`<${name}\\b(?:[^>"']|"[^"]*"|'[^']*')*>`, "gi"))].map((m) => m[0]);
const bare = (url: string) => url.replace(/[#?].*$/, "").replace(/\/$/, "");

/** What one page says about itself. */
export function look(html: string, url: string, robotsHeader = ""): Seen {
  const code = html.replace(/<!--[\s\S]*?-->/g, " ");
  const shown = code.replace(/<(script|style|noscript|svg|template)\b[\s\S]*?(<\/\1>|$)/gi, " ");
  const { title, description: _, body } = htmlParts(html);
  const canonical = tags(code, "link").find((t) => /\bcanonical\b/i.test(attr(t, "rel") ?? ""));
  const pictures = tags(shown, "img");
  const at = (href: string | null) => { try { return href ? new URL(href, url).toString() : ""; } catch { return ""; } };
  return {
    url, title, description: meta(code, "description"),
    h1: [...shown.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => decode(m[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim()),
    noindex: /\b(noindex|none)\b/i.test(`${meta(code, "robots")},${meta(code, "googlebot")},${robotsHeader}`),
    canonical: canonical ? at(attr(canonical, "href")) : "",
    words: body.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length,
    images: pictures.length, unlabelled: pictures.filter((t) => attr(t, "alt") === null).length,
    share: Boolean(meta(code, "og:image")), phone: Boolean(meta(code, "viewport")), structured: /application\/ld\+json/i.test(code),
    links: tags(shown, "a").map((t) => at(attr(t, "href"))).filter((h) => /^https?:/.test(h)),
  };
}

const PROFILES: [id: string, name: string, at: RegExp][] = [
  ["linkedin", "LinkedIn", /^(?:[a-z]{2,3}\.)?linkedin\.com\/(company|in|school|showcase)\/[^/?#]+/i], ["x", "X", /^(x|twitter)\.com\/(?!intent\b|share\b|home\b|search\b|i\/)[^/?#]+/i], ["instagram", "Instagram", /^instagram\.com\/(?!p\/|reel\/)[^/?#]+/i],
  ["tiktok", "TikTok", /^tiktok\.com\/@[^/?#]+/i], ["facebook", "Facebook", /^facebook\.com\/(?!sharer\b|share\b|dialog\b|plugins\b|tr\b)[^/?#]+/i], ["reddit", "Reddit", /^reddit\.com\/(r|u|user)\/[^/?#]+/i],
];
/** How the home page looks when someone shares it, and which of the brand's profiles it points to: as a link, or as sameAs in its structured data. */
export function frontOf(html: string, url: string): FrontPage {
  const seen = look(html, url), code = html.replace(/<!--[\s\S]*?-->/g, " ");
  const same = [...code.matchAll(/"sameAs"\s*:\s*(\[[^\]]*\]|"[^"]*")/gi)].flatMap((m) => [...m[1].matchAll(/https?:[^"\s]+/g)].map((x) => x[0].replace(/\\\//g, "/")));
  const all = [...seen.links, ...same].map((l) => [l, l.replace(/^https?:\/\/(www\.)?/i, "")] as const);
  let image = meta(code, "og:image");
  try { image = image && new URL(image, url).toString(); } catch { image = ""; }
  return { title: (meta(code, "og:title") || seen.title).slice(0, 300), description: (meta(code, "og:description") || seen.description).slice(0, 500), image, card: meta(code, "twitter:card"),
    profiles: PROFILES.flatMap(([id, name, at]) => { const found = all.find(([, bareLink]) => at.test(bareLink)); return found ? [{ id, name, url: found[0] }] : []; }) };
}

/** Longer than this and people leave. Eight pages are read at once, so it is generous. */
const SLOW = 3000;
type Site = { https: boolean; robots: string | null; sitemap: number | null; pages: Seen[]; broken: { url: string; found: string }[]; slow?: { url: string; found: string }[] };

/** Pages nobody needs to find in search: signing in, an account, a basket. Keeping them out is right. */
const PRIVATE_PAGE = /\/(sign-?(in|up|out)|log-?(in|out)|register|(my-?)?account|auth|cart|checkout|(forgot|reset)-?password)(\.\w+)?(\/|$)/i;
export const isPrivate = (url: string) => PRIVATE_PAGE.test(new URL(url).pathname);
/** Everything wrong with what was read, most important first, and what is already right. */
export function judge(site: Site): { issues: SeoIssue[]; passed: string[] } {
  const issues: SeoIssue[] = [];
  const passed: string[] = [];
  const rule = (level: SeoIssue["level"], id: string, title: string, why: string, how: string, pages: { url: string; found: string }[], code?: (url: string) => string) => {
    if (pages.length) issues.push({ id, level, title, why, how, ...(code ? { code: code(pages[0].url) } : {}), pages }); else passed.push(CHECKS[id][1]);
  };
  const on = (test: (p: Seen) => boolean, found: (p: Seen) => string) => site.pages.filter(test).map((p) => ({ url: p.url, found: found(p) }));
  // A page kept out of search on purpose needs none of the rest.
  const open = (test: (p: Seen) => boolean) => (p: Seen) => !p.noindex && test(p);
  const same = (of: (p: Seen) => string) => { const seen = new Map<string, number>(); for (const p of site.pages) if (!p.noindex && of(p)) seen.set(of(p).toLowerCase(), (seen.get(of(p).toLowerCase()) ?? 0) + 1); return open((p) => (seen.get(of(p).toLowerCase()) ?? 0) > 1); };
  const home = site.pages[0]?.url ?? "";

  rule("fix", "blocked", "Your robots.txt keeps Google out", "Google can't read these pages, so it has little to show for them.", "Remove the Disallow line that covers them from robots.txt.", site.robots ? site.pages.filter((p) => !isPrivate(p.url) && !mayRead(site.robots!, "Googlebot", new URL(p.url).pathname)).map((p) => ({ url: p.url, found: "Blocked for Googlebot" })) : [], () => "User-agent: Googlebot\nAllow: /");
  rule("fix", "noindex", "Pages that ask not to be in search", "A noindex tag keeps a page out of results. That is right for sign-in or thank-you pages, and wrong for the rest.", "Remove the noindex tag from every page people should find.", on((p) => p.noindex && !isPrivate(p.url), () => "noindex"));
  rule("fix", "broken", "Pages that don't open", "People and search engines reach a dead end.", "Bring the page back, or change the link to one that works.", site.broken);
  rule("improve", "slow", "Pages that answer slowly", "People leave a page that keeps them waiting, and Google reads fewer pages of a slow site.", "Ask whoever hosts your site to turn on page caching, and check these pages first.", site.slow ?? []);
  rule("fix", "https", "The site isn't on HTTPS", "Browsers call it not secure, and Google prefers the secure address.", "Turn on HTTPS with your host, and send the old address to it.", site.https ? [] : [{ url: home, found: "http" }]);
  rule("fix", "title", "Pages without a title", "The title is the blue line people press in results.", "Give each page a title that says what is on it.", on(open((p) => !p.title), () => "No title"));
  rule("fix", "empty", "Almost no text without scripts", "The text appears only after a script runs. Some crawlers never run it, so they see an empty page.", "Send the text in the page's HTML, for example with server rendering.", on(open((p) => p.words < 50), (p) => `${p.words} words`));
  rule("fix", "canonical", "Pages that point to another address", "The canonical link tells Google to show a different page instead of this one.", "Make each page's canonical link its own address, unless it is a copy.", on(open((p) => Boolean(p.canonical) && bare(p.canonical) !== bare(p.url)), (p) => `Points to ${p.canonical}`), (url) => `<link rel="canonical" href="${bare(url)}">`);
  rule("fix", "description", "Pages without a description", "Google often shows it under the title. Without one it picks a sentence itself.", `Add a description of up to about ${DESCRIPTION} characters.`, on(open((p) => !p.description), () => "No description"));
  rule("fix", "same-title", "Pages with the same title", "People can't tell these pages apart in results.", "Name what is different about each one.", on(same((p) => p.title), (p) => p.title));
  rule("improve", "h1", "Pages without a main heading", "The main heading (h1) tells readers and search engines what the page is about.", "Make the page's headline an h1.", on(open((p) => !p.h1.some(Boolean)), () => "No h1"));
  rule("improve", "sitemap", "No sitemap found", "A sitemap lists your pages, so new ones are found sooner.", "Add a sitemap.xml and name it in robots.txt.", site.sitemap === null ? [{ url: home, found: "Nothing at /sitemap.xml or in robots.txt" }] : [], (url) => `Sitemap: ${new URL("/sitemap.xml", url)}`);
  rule("improve", "same-description", "Pages with the same description", "It then says little about any of them.", "Write one for each page.", on(same((p) => p.description), (p) => p.description));
  rule("improve", "long-title", "Long titles", `Results usually cut a title after about ${TITLE} characters.`, "Put the words that matter first, and shorten the rest.", on(open((p) => p.title.length > TITLE), (p) => `${p.title.length} characters: ${p.title}`));
  rule("improve", "share", "No picture when shared", "A link to these pages looks bare on LinkedIn, X and Facebook.", "Add an og:image of 1200 by 630 pixels.", on(open((p) => !p.share), () => "No og:image"), (url) => `<meta property="og:image" content="${new URL("/share.png", url)}">`);
  rule("improve", "phone", "Pages not set up for phones", "Google looks at the phone version of a page first.", "Add the viewport tag to the page's head.", on(open((p) => !p.phone), () => "No viewport tag"), () => `<meta name="viewport" content="width=device-width, initial-scale=1">`);
  rule("improve", "alt", "Pictures without a description", "People who can't see them, and image search, don't know what they show.", "Add alt text. For a picture that is only decoration, leave it empty: alt=\"\".", on(open((p) => p.unlabelled > 0), (p) => `${p.unlabelled} of ${p.images} pictures`));
  rule("improve", "structured", "No structured data on the home page", "It helps Google connect your name, logo and profiles. Results work without it.", "Add Organization data with your name, address and logo.", site.pages[0] && !site.pages[0].noindex && !site.pages[0].structured ? [{ url: home, found: "No JSON-LD" }] : [], (url) => `<script type="application/ld+json">\n${JSON.stringify({ "@context": "https://schema.org", "@type": "Organization", name: "Your name", url: new URL("/", url).toString(), logo: new URL("/logo.png", url).toString() }, null, 2)}\n</script>`);
  return { issues, passed };
}

const locations = (xml: string) => [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/gi)].map((m) => decode(m[1]));
const text = (url: string) => safeFetch(url, QUICK).then((r) => (/html/i.test(r.type) ? null : r.body.toString("utf8")), () => null);

/** One page from each part of a site before a second from any, so twelve pages show more than twelve blog posts. */
export function spread(urls: string[]): string[] {
  const parts = new Map<string, string[]>();
  for (const u of new Set(urls.map(bare))) { const part = new URL(u).pathname.split("/")[1] ?? ""; parts.set(part, [...(parts.get(part) ?? []), u]); }
  const lists = [...parts.values()];
  return Array.from({ length: Math.max(0, ...lists.map((l) => l.length)) }, (_, i) => lists.flatMap((l) => l[i] ?? [])).flat();
}

/** The address someone gave as their site, if it is one that can be read. */
export function siteOf(link: string): URL {
  const site = websiteOf(link);
  if (!site.link) throw new AppError("invalid", site.why);
  return normalizeUrl(site.link);
}

/** The crawlers that bring a site into AI answers. Names and purposes are from each company's own page. */
const READERS = [
  { id: "OAI-SearchBot", name: "ChatGPT search", what: "Finds pages to show in ChatGPT's answers" },
  { id: "Claude-SearchBot", name: "Claude search", what: "Finds pages for Claude's search results" },
  { id: "Claude-User", name: "Claude, on request", what: "Opens a page when someone asks Claude about it" },
  { id: "PerplexityBot", name: "Perplexity", what: "Finds pages to show and link in Perplexity" },
  { id: "Googlebot", name: "Google", what: "Google's AI answers use the pages it has in Search" },
];
export const readersOf = (robots: string | null): GeoReader[] => READERS.map((r) => ({ ...r, allowed: robots === null || mayRead(robots, r.id) }));

/** What an AI crawler can see: who may come in, and how much of the home page is text. */
export async function readable(link: string) {
  const home = siteOf(link);
  const [robots, page] = await Promise.all([text(new URL("/robots.txt", home).toString()), safeFetch(home.toString(), QUICK)]);
  return { link: page.url, readers: readersOf(robots), words: look(page.body.toString("utf8"), page.url).words };
}

/** Every address a site's own sitemap lists, or null without one. A sitemap can list others: a few of those are read too. */
async function listedBy(home: URL, robots: string | null, most = 1): Promise<string[] | null> {
  const inside = (u: string) => { try { return new URL(u).host.replace(/^www\./, "") === home.host.replace(/^www\./, ""); } catch { return false; } };
  for (const at of [...(robots ? sitemapsIn(robots) : []).filter(inside).slice(0, 2), new URL("/sitemap.xml", home).toString()]) {
    const xml = await text(at);
    if (!xml || !/<(urlset|sitemapindex)/i.test(xml)) continue;
    if (!/<sitemapindex/i.test(xml)) return locations(xml).filter(inside);
    const parts = await Promise.all(locations(xml).filter(inside).slice(0, most).map(text));
    return parts.flatMap((p) => (p ? locations(p).filter(inside) : []));
  }
  return null;
}
/** A few at a time, so nobody's site gets fifty requests at once. */
async function eachOf<T, R>(list: T[], most: number, run: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(most, list.length) }, async () => { while (next < list.length) { const i = next++; out[i] = await run(list[i]); } }));
  return out;
}

const KNOWN = 3000;
/** Look at another site's sitemap and say which pages weren't there last time. */
export async function watch(r: Rival): Promise<Rival> {
  const checkedAt = new Date().toISOString();
  const home = siteOf(r.link);
  const listed = await listedBy(home, await text(new URL("/robots.txt", home).toString()), 8);
  if (!listed) return { ...r, checkedAt, problem: "It has no sitemap to read, so new pages can't be seen." };
  const now = [...new Set(listed.map(bare))];
  const before = new Set(r.known);
  const fresh = r.known.length ? now.filter((u) => !before.has(u)).map((url) => ({ url, seen: checkedAt })) : [];
  return { link: r.link, known: now.slice(0, KNOWN), fresh: [...(now.length > KNOWN ? [] : fresh), ...r.fresh].slice(0, 20), checkedAt };
}

export async function checkSite(link: string, most = MAX_PAGES): Promise<SeoResult> {
  const start = siteOf(link);
  const began = Date.now();
  const front = await safeFetch(start.toString(), { ...QUICK, timeoutMs: 20_000 });
  const times = [Date.now() - began];
  const html = front.body.toString("utf8");
  if (!/html/i.test(front.type) && !/<html/i.test(html.slice(0, 2000))) throw new AppError("invalid", "That address isn't a web page. Add your site's home page.");
  const home = new URL(front.url);
  const inside = (u: string) => { try { return new URL(u).host.replace(/^www\./, "") === home.host.replace(/^www\./, ""); } catch { return false; } };
  const [robots, llms] = await Promise.all([text(new URL("/robots.txt", home).toString()), text(new URL("/llms.txt", home).toString())]);
  const listed = await listedBy(home, robots);
  const seen = new Set([bare(home.toString())]);
  const own = look(html, front.url, String(front.headers["x-robots-tag"] ?? ""));
  const pages: string[] = [];
  const every = [...worthReading(html, front.url, 6), ...spread([...own.links.filter(inside), ...(listed ?? [])])].filter((u) => !/\.(pdf|png|jpe?g|webp|gif|svg|zip|xml|json|txt|mp4|dmg|exe)$/i.test(bare(u)));
  let more = 0;
  for (const u of every) { const k = bare(u); if (seen.has(k)) continue; seen.add(k); if (pages.length < most - 1) pages.push(k); else more++; }
  const broken: Site["broken"] = [];
  const slow: { url: string; found: string }[] = [];
  const read = await eachOf(pages, 8, async (u) => { const from = Date.now(); if (from - began > ENOUGH) { more++; return null; } return safeFetch(u, QUICK).then((r) => { const ms = Date.now() - from; times.push(ms); if (ms > SLOW) slow.push({ url: u, found: `Took ${(ms / 1000).toFixed(1)} seconds` }); return r; }).then((r) => (/html/i.test(r.type) && inside(r.url) ? look(r.body.toString("utf8"), r.url, String(r.headers["x-robots-tag"] ?? "")) : null), (e: Error) => {
    const status = e instanceof PageError && e.status >= 400 ? e.status : undefined;
    // Pages that only refuse us (401, 403, 429) are not broken for everyone.
    if (status && ![401, 403, 429].includes(status)) broken.push({ url: u, found: `Answers ${status}` });
    return null;
  }); });
  // Two links can lead to one page.
  const all = [own, ...read.filter((p): p is Seen => p !== null)].filter((p, i, list) => list.findIndex((x) => bare(x.url) === bare(p.url)) === i);
  return { link: front.url, pages: all.map(({ url, title, description }) => ({ url, title, description })), more, files: { robots: Boolean(robots?.trim()), llms: Boolean(llms?.trim()) }, front: frontOf(html, front.url), arrive: [times.filter((t) => t <= 800).length, times.filter((t) => t > 800 && t <= 1800).length, times.filter((t) => t > 1800).length], ms: times.sort((a, b) => a - b)[Math.floor(times.length / 2)], sitemap: listed?.length ?? null, ...judge({ https: home.protocol === "https:", robots, sitemap: listed?.length ?? null, pages: all, broken, slow }) };
}
