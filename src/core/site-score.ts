// The checks of a website, the part of it each one is about, and one number for all of them. No server code, so any page can use it.
import type { SeoIssue, SeoResult } from "@/db/schema";

export const AREAS = { technical: "Technical", content: "Content", speed: "Speed", sharing: "Sharing" } as const;
export type Area = keyof typeof AREAS;

/** What each check says when nothing is wrong. */
export const CHECKS: Record<string, readonly [Area, string]> = {
  blocked: ["technical", "Search engines may read your pages"],
  noindex: ["technical", "No page people should find is kept out of search"],
  broken: ["technical", "Every page it opened works"],
  https: ["technical", "The site uses HTTPS"],
  canonical: ["technical", "Pages don't point search engines elsewhere"],
  sitemap: ["technical", "There is a sitemap"],
  structured: ["technical", "The home page describes your business to search engines"],
  title: ["content", "Every page has a title"],
  "same-title": ["content", "Every title is different"],
  "long-title": ["content", "Titles are short enough to show in full"],
  description: ["content", "Every page has a description"],
  "same-description": ["content", "Every description is different"],
  h1: ["content", "Every page has a main heading"],
  empty: ["content", "The text is in the page itself"],
  alt: ["content", "Pictures are described"],
  slow: ["speed", "Pages answer quickly"],
  phone: ["speed", "Pages fit a phone"],
  share: ["sharing", "Links to your pages show a picture on social media"],
};

const bare = (url: string) => url.replace(/[#?].*$/, "").replace(/\/$/, "");
type Read = Pick<SeoResult, "pages" | "issues">;

/**
 * 100, less something for every problem: 4 to 12 for one to fix and 1 to 4 for one that could be better, more when more pages have it.
 * A front page that search engines can't show makes the rest matter little, so then it is never above 40.
 */
export function scoreOf({ pages, issues }: Read): number {
  const share = (i: SeoIssue) => Math.min(1, new Set(i.pages.map((p) => bare(p.url))).size / Math.max(1, pages.length));
  const off = issues.reduce((n, i) => n + (i.level === "fix" ? 4 + 8 * share(i) : 1 + 3 * share(i)), 0);
  const home = pages[0] && bare(pages[0].url);
  const hidden = issues.some((i) => (i.id === "blocked" || i.id === "noindex") && i.pages.some((p) => bare(p.url) === home));
  return Math.max(0, Math.min(hidden ? 40 : 100, Math.round(100 - off)));
}
/** Pages that no check found anything on. */
export const cleanOf = ({ pages, issues }: Read) => { const bad = new Set(issues.flatMap((i) => i.pages.map((p) => bare(p.url)))); return pages.filter((p) => !bad.has(bare(p.url))).length; };
/** The checks by the part of the site they are about: which found something, and which are right. */
export const areasOf = ({ issues, passed }: Pick<SeoResult, "issues" | "passed">) => (Object.keys(AREAS) as Area[]).map((id) => ({
  id, name: AREAS[id], issues: issues.filter((i) => (CHECKS[i.id]?.[0] ?? "technical") === id).map((i) => i.id), passed: Object.values(CHECKS).flatMap(([area, ok]) => (area === id && passed.includes(ok) ? [ok] : [])),
}));
export const shapeOf = (score: number) => (score >= 90 ? "Your site is in good shape" : score >= 70 ? "Your site has a few things to fix" : "Your site needs some work");
