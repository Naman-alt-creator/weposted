// Tavily searches the web and reads pages for the first research about a brand. Optional, with a key: without it WePosted reads only their own site.
import { getDb, schema } from "@/db";
import { call } from "@/platforms/http";
import { mayResearch } from "./plans";
import { htmlToText } from "./safe-fetch";

export const hasTavily = () => Boolean(process.env.TAVILY_API_KEY);
type Page = { url: string; text: string };
type Used = { usage?: { credits?: number } };

/** One request. Trouble never stops the research: it goes on with what it has. Its credits are kept with the AI costs, so a plan's money covers them. */
async function request<T extends Used>(workspaceId: string, path: "search" | "extract", json: object, credits: (r: T) => number): Promise<T | null> {
  if (!hasTavily() || !(await mayResearch(workspaceId))) return null;
  try {
    const { data } = await call<T>(`https://api.tavily.com/${path}`, { platform: "Tavily", token: process.env.TAVILY_API_KEY, timeoutMs: 45_000, json: { ...json, include_usage: true } });
    const spent = Math.max(credits(data), data.usage?.credits ?? 0);
    if (spent) await (await getDb()).insert(schema.aiCalls).values({ workspaceId, task: "strategy", model: `tavily/${path}`, searches: Math.ceil(spent) });
    return data;
  } catch (e) { console.error(`[tavily] ${path}`, e instanceof Error ? e.message : e); return null; }
}
const plain = (md: string) => htmlToText(md.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")).trim();

export type Found = { url: string; title: string; text: string };
/** Where people describe their problem in their own words. */
export const FORUMS = ["reddit.com", "news.ycombinator.com", "indiehackers.com", "quora.com", "stackexchange.com", "producthunt.com"];
/** Where buyers say what they chose and what let them down. */
export const REVIEWS = ["g2.com", "capterra.com", "trustpilot.com", "producthunt.com", "reddit.com", "news.ycombinator.com", "indiehackers.com"];
/** Below this, a result shares words with the search but is about something else. */
const CLOSE = 0.45;
/** What other sites say, the best match first. With `only`, it looks there first, and on the rest of the web when those sites say too little. */
export async function searchWeb(workspaceId: string, query: string, o: { not?: string[]; only?: string[] } = {}): Promise<Found[]> {
  const look = async (where: object, credits: number) => {
    const r = await request<Used & { results?: { url?: string; title?: string; content?: string; score?: number }[] }>(workspaceId, "search", { query: query.slice(0, 300), max_results: 6, ...where }, () => credits);
    return (r?.results ?? []).flatMap((x) => (x.url && /^https?:/.test(x.url) && x.content ? [{ url: x.url, title: (x.title ?? "").trim().slice(0, 200), text: plain(x.content).slice(0, 1500), score: x.score ?? 1 }] : []));
  };
  const deep = { search_depth: "advanced", chunks_per_source: 3 }, strip = (l: (Found & { score: number })[]): Found[] => l.map(({ url, title, text }) => ({ url, title, text }));
  if (!o.only) return strip(await look({ ...deep, exclude_domains: o.not ?? [] }, 2));
  const close = (await look({ ...deep, include_domains: o.only }, 2)).filter((x) => x.score >= CLOSE);
  return strip(close.length > 1 ? close : [...close, ...(await look({ search_depth: "basic", exclude_domains: o.not ?? [] }, 1))]);
}

/** The text of up to 20 pages. Those that can't be read are left out and cost nothing. */
export async function readPages(workspaceId: string, urls: string[], depth: "basic" | "advanced" = "basic"): Promise<Page[]> {
  const r = await request<Used & { results?: { url?: string; raw_content?: string }[] }>(workspaceId, "extract",
    { urls: urls.slice(0, 20), extract_depth: depth, format: "markdown", timeout: 30 }, (x) => Math.ceil((x.results?.length ?? 0) / 5) * (depth === "basic" ? 1 : 2));
  return (r?.results ?? []).flatMap((x) => (x.url && x.raw_content ? [{ url: x.url, text: plain(x.raw_content).slice(0, 9000) }] : []));
}

/** Where a small site usually says what it does. */
const MAIN = ["", "/pricing", "/about", "/features", "/product"];
/** A site's main pages, for when our own reader is turned away or finds only scripts. */
export async function readWholeSite(workspaceId: string, link: string): Promise<Page[]> {
  const bare = (u: string) => u.replace(/\/$/, ""), host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
  const urls = [...new Set([link, ...MAIN.map((p) => new URL(link).origin + p)].map(bare))].slice(0, 5);
  const pages = (await readPages(workspaceId, urls, "advanced")).filter((p) => host(p.url) === host(link));
  // A site that answers every address with the same page is one page.
  return pages.sort((a, b) => urls.indexOf(bare(a.url)) - urls.indexOf(bare(b.url))).filter((p, i, all) => all.findIndex((x) => x.text === p.text) === i);
}
