// Reads what someone links to: a changelog, a GitHub repository, a feed or any public page.
import { AppError } from "./errors";
import { htmlToText, normalizeUrl, safeFetch } from "./safe-fetch";

// These show a sign-in page to anyone else, so reading one would describe the network instead of the person.
const WALLED: Record<string, string> = { "linkedin.com": "LinkedIn", "x.com": "X", "twitter.com": "X", "instagram.com": "Instagram", "threads.net": "Threads", "threads.com": "Threads", "facebook.com": "Facebook", "tiktok.com": "TikTok" };
export const walled = (site: string) => { const host = normalizeUrl(site).hostname.toLowerCase(); return Object.entries(WALLED).find(([d]) => host === d || host.endsWith(`.${d}`))?.[1]; };

/** True when the whole text is one web address, with or without https. */
export const isLink = (text: string) => !/\s/.test(text) && /^(https?:\/\/\S+|[\w-]+(\.[\w-]+)*\.[a-z]{2,}([/?#]\S*)?)$/i.test(text);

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

/** Read the page behind a link and a few more on the same site. For a GitHub repository: its README and latest changes. */
export async function research(link: string): Promise<{ url: string; pages: { url: string; text: string }[] }> {
  const network = walled(link);
  if (network) throw new AppError("invalid", `${network} doesn't let other apps read profiles. Use your website or a public GitHub repository instead.`);
  const url = normalizeUrl(link).toString();
  const quick = { maxBytes: 1_500_000, truncate: true, timeoutMs: 12_000 };
  const read = (list: { url: string; from: () => Promise<string> }[]) => Promise.all(list.map(async (p) => ({ url: p.url, text: (await p.from().catch(() => "")).slice(0, 6000).trim() })));
  let pages: { url: string; text: string }[];
  const repo = githubPlaces(link)?.length === 2 ? new URL(url).pathname.split("/").filter(Boolean).slice(0, 2).join("/").replace(/\.git$/, "") : null;
  if (repo) {
    pages = await read([
      { url: `https://github.com/${repo}`, from: async () => (await safeFetch(`https://raw.githubusercontent.com/${repo}/HEAD/README.md`, quick)).body.toString("utf8") },
      { url: `https://github.com/${repo}/releases`, from: async () => (await readSource(`https://github.com/${repo}`)).text },
    ]);
  } else {
    const home = await safeFetch(url, { ...quick, timeoutMs: 20_000 });
    const html = home.body.toString("utf8");
    pages = [{ url: home.url, text: htmlToText(html).slice(0, 9000) }, ...(await read(worthReading(html, home.url).map((u) => ({ url: u, from: async () => htmlToText((await safeFetch(u, quick)).body.toString("utf8")) }))))];
  }
  pages = pages.filter((p) => p.text.length >= ENOUGH);
  if (pages.reduce((n, p) => n + p.text.length, 0) < 200) throw new AppError("invalid", repo ? "GitHub has nothing public at that address, or too little to read." : "There isn't enough text on that site to plan from. Try another page, such as your about page or a public GitHub repository.");
  return { url: pages[0].url, pages };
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
