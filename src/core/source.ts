// Reads what someone links to: a changelog, a GitHub repository, a public profile, a feed or any public page.
import { AppError } from "./errors";
import { MAX_LINKS, splitSource, walled } from "./links";
import { htmlParts, htmlToText, normalizeUrl, safeFetch } from "./safe-fetch";

const entities = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&");

/** The entries of an Atom or RSS feed as text, newest first. `only` keeps the entry that links to that address. */
export function feedText(xml: string, only?: string): string {
  return [...xml.matchAll(/<(entry|item)\b[^>]*>([\s\S]*?)<\/\1>/g)].map(([, , entry]) => {
    if (only && !entry.includes(`"${only}"`)) return "";
    const part = (tag: string) => {
      const raw = entry.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`))?.[1] ?? "";
      return htmlToText(entities(raw.replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, "")));
    };
    const [title, content] = [part("title"), part("content") || part("content:encoded") || part("description") || part("summary")];
    // A commit repeats its first line, and its trailers hold other people's email addresses.
    const lines = content.split("\n").filter((l) => l !== title && !/^[\w-]+-by: /i.test(l));
    return [title, ...lines].filter(Boolean).join("\n");
  }).filter(Boolean).join("\n\n");
}

type Place = { url: string; only?: string };

/** GitHub's own pages are mostly navigation, so read its public feeds and raw files instead. They need no key and have no hourly limit. */
export function githubPlaces(link: string): Place[] | null {
  const url = normalizeUrl(link);
  const [owner, name, kind, ...rest] = url.pathname.split("/").filter(Boolean);
  if (!/^(www\.)?github\.com$/i.test(url.hostname) || !name) return null;
  const repo = `https://github.com/${owner}/${name.replace(/\.git$/, "")}`;
  if (kind === "blob") return [{ url: `https://raw.githubusercontent.com/${owner}/${name}/${rest.join("/")}` }];
  if (kind === "releases" && rest[0] === "tag") return [{ url: `${repo}/releases.atom`, only: `${repo}/releases/tag/${rest.slice(1).join("/")}` }, { url: link }];
  if (kind === "commits") return [{ url: `${repo}/commits${rest.length ? `/${rest.join("/")}` : ""}.atom` }];
  if (!kind || kind === "releases" || kind === "tree") return [{ url: `${repo}/releases.atom` }, { url: `${repo}/commits.atom` }];
  return null;
}

const PAGES = ["about", "product", "feature", "pricing", "customer", "case-studies", "blog", "changelog", "release", "update", "story", "mission", "doc", "faq"];

/** Pages on the same site that say most about who someone is, best first. */
export function worthReading(html: string, home: string, max = 4): string[] {
  const at = new URL(home);
  const found = new Map<string, { url: string; rank: number }>(); // by path, so /about and /about/ are one page
  for (const [, href] of html.matchAll(/<a\b[^>]*\bhref=["']([^"'#]+)/gi)) {
    let url: URL;
    try { url = new URL(entities(href), at); } catch { continue; }
    const path = url.pathname.replace(/\/$/, "").toLowerCase();
    const parts = path.split("/").filter(Boolean);
    if (url.origin !== at.origin || !parts.length || path === at.pathname.replace(/\/$/, "").toLowerCase() || /\.(pdf|png|jpe?g|svg|zip|xml|json)$/.test(path)) continue;
    const rank = PAGES.findIndex((p) => new RegExp(`(^|-)${p}s?(-|$)`).test(parts[0]));
    // A section's front page says more than one page deep inside it.
    if (rank >= 0 && !found.has(path)) found.set(path, { url: url.origin + url.pathname, rank: rank + parts.length * 20 });
  }
  return [...found.values()].sort((a, b) => a.rank - b.rank).slice(0, max).map((p) => p.url);
}

type Page = { url: string; text: string };

// Sites where each person has one page, so the pages around it are about the site or about someone else.
const SHARED = ["github.com", "gitlab.com", "bsky.app", "youtube.com", "medium.com", "dev.to", "linktr.ee", "dribbble.com", "behance.net", "pinterest.com", "t.me", "substack.com", "indiehackers.com"];
const isProfile = (url: URL) => url.pathname.startsWith("/@") || (url.pathname !== "/" && SHARED.some((d) => url.hostname === d || url.hostname === `www.${d}`));

/** The feed a page offers, where someone's latest posts are. A comments feed is other people talking. */
export function feedOf(html: string, home: string): string | null {
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    if (!/application\/(rss|atom)\+xml/i.test(tag) || !/\brel=["']?alternate/i.test(tag)) continue;
    const href = entities(tag.match(/\bhref=["']([^"']+)/i)?.[1] ?? "");
    if (href && !/comments/i.test(href)) try { return new URL(href, home).toString(); } catch { /* not an address */ }
  }
  return null;
}

/** Read the page behind a link and a few more on the same site. For a profile: what it says and the latest posts. For a GitHub repository: its README and latest changes. */
export async function research(link: string): Promise<{ url: string; pages: Page[] }> {
  const network = walled(link);
  if (network) throw new AppError("invalid", `${network} doesn't let other apps read profiles.`);
  const url = normalizeUrl(link).toString();
  const quick = { maxBytes: 1_500_000, truncate: true, timeoutMs: 12_000 };
  const read = (list: { url: string; from: () => Promise<string> }[]) => Promise.all(list.map(async (p) => ({ url: p.url, text: (await p.from().catch(() => "")).slice(0, 6000).trim() })));
  const feed = async (from: string) => feedText((await safeFetch(from, quick)).body.toString("utf8"));
  let pages: Page[];
  const repo = githubPlaces(link)?.length === 2 ? new URL(url).pathname.split("/").filter(Boolean).slice(0, 2).join("/").replace(/\.git$/, "") : null;
  if (repo) {
    pages = await read([
      { url: `https://github.com/${repo}`, from: async () => (await safeFetch(`https://raw.githubusercontent.com/${repo}/HEAD/README.md`, quick)).body.toString("utf8") },
      { url: `https://github.com/${repo}/releases`, from: async () => (await readSource(`https://github.com/${repo}`)).text },
    ]);
  } else if (/^https?:\/\/(www\.)?medium\.com\/@/i.test(url)) {
    pages = await read([{ url, from: () => feed(url.replace(/medium\.com\//i, "medium.com/feed/").replace(/[?#].*$/, "")) }]); // the page itself refuses apps, its feed doesn't
  } else {
    const home = await safeFetch(url, { ...quick, timeoutMs: 20_000 }).catch((e) => {
      const status = e instanceof AppError && e.message.match(/^(\S+) answered (\d+)/);
      if (status && ["401", "403", "429"].includes(status[2])) throw new AppError("invalid", `${status[1]} doesn't let other apps read its pages.`);
      if (status && ["404", "410"].includes(status[2])) throw new AppError("invalid", `There's no page at that address on ${status[1]}.`);
      throw e;
    });
    const html = home.body.toString("utf8");
    const profile = isProfile(new URL(home.url));
    const from = feedOf(html, home.url);
    const posts = from ? await read([{ url: from, from: () => feed(from) }]) : [];
    const { title, description } = htmlParts(html);
    // Around someone's posts, a profile page is mostly the network's own buttons and links.
    const first = profile && posts[0]?.text ? [title && `Title: ${title}`, description && `Description: ${description}`, "Latest posts:", posts[0].text].filter(Boolean).join("\n") : /<(rss|feed)\b/i.test(html.slice(0, 1000)) ? feedText(html) : profile ? [title && `Title: ${title}`, description && `Description: ${description}`, htmlParts(html.match(/<main\b[\s\S]*<\/main>/i)?.[0] ?? html).body].filter(Boolean).join("\n") : htmlToText(html);
    pages = [
      { url: home.url, text: first.slice(0, 9000).trim() },
      ...(profile ? [] : [...(await read(worthReading(html, home.url, from ? 3 : 4).map((u) => ({ url: u, from: async () => htmlToText((await safeFetch(u, quick)).body.toString("utf8")) })))), ...posts]),
    ];
  }
  pages = pages.filter((p) => p.text.length >= ENOUGH);
  if (pages.reduce((n, p) => n + p.text.length, 0) < 200) throw new AppError("invalid", repo ? "GitHub has nothing public at that address, or too little to read." : "There isn't enough text on that page to plan from.");
  return { url: pages[0].url, pages };
}

/** Everything that can be read from what someone pasted: up to three links, their own words, or both. A link that can't be read is reported, and only stops things when there is nothing else. */
export async function gather(source: string): Promise<{ link: string; pages: Page[]; skipped: { link: string; why: string }[] }> {
  const { links, words } = splitSource(source);
  if (!links.length && !words) throw new AppError("invalid", /^@\S+$/.test(source.trim()) ? "Paste the full address of that profile, or say in a line or two what you do." : "Paste a link, or say in a line or two what you do and who it's for.");
  const found = await Promise.all(links.slice(0, MAX_LINKS).map((link) => research(link).then((r) => ({ link, ...r, why: "" }), (e) => {
    if (!(e instanceof AppError)) throw e;
    return { link, url: "", pages: [] as Page[], why: e.message };
  })));
  const skipped = [...found.filter((f) => f.why).map(({ link, why }) => ({ link, why })), ...links.slice(MAX_LINKS).map((link) => ({ link, why: `Only the first ${MAX_LINKS} links are read.` }))];
  const read = found.filter((f) => !f.why);
  if (!read.length && !words) throw new AppError("invalid", `${[...new Set(skipped.map((s) => s.why))].join(" ")} Add another link, or say in a line or two what you do.`);
  // Their own words come first: they are the best account of who this is.
  const room = Math.floor(36_000 / Math.max(1, read.length));
  const fit = (pages: Page[]) => { let left = room; return pages.flatMap((p) => { const text = p.text.slice(0, left); left -= text.length; return text ? [{ url: p.url, text }] : []; }); };
  return { link: read[0]?.url ?? "", pages: [...(words ? [{ url: "", text: words }] : []), ...read.flatMap((r) => fit(r.pages))], skipped };
}

const MAX = 15_000;
const ENOUGH = 40;

/** The text behind a link. Says why when there is nothing to read. */
export async function readSource(link: string): Promise<{ url: string; text: string }> {
  const network = walled(link);
  if (network) throw new AppError("invalid", `${network} doesn't let other apps read its pages. Paste the text instead.`);
  const github = githubPlaces(link);
  for (const place of github ?? [{ url: link } as Place]) {
    const page = await safeFetch(place.url, { maxBytes: 1_500_000, truncate: true }).catch((e) => {
      if (github && e instanceof AppError && /answered 404/.test(e.message)) throw new AppError("invalid", "GitHub has nothing public at that address. If the repository is private, paste the notes instead.");
      throw e;
    });
    const raw = page.body.toString("utf8");
    const text = (/<(feed|rss)\b/i.test(raw.slice(0, 1000)) ? feedText(raw, place.only) : /html/i.test(page.type) || /^\s*<(!doctype|html)/i.test(raw) ? htmlToText(raw) : raw).slice(0, MAX).trim();
    if (text.length >= ENOUGH) return { url: normalizeUrl(link).toString(), text };
  }
  throw new AppError("invalid", "There isn't enough text to read at that address. Paste the notes instead.");
}
