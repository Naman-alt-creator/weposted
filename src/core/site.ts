// The public pages of weposted.app: what search engines, AI answers and link previews are told about them.
import type { Metadata } from "next";
import { AGENT_PAGES } from "./ai-agents";
import { livePosts } from "./blog";
import { baseUrl } from "./media";
import { OUR_PAGES } from "./our-agents";
import { RIVAL_PAGES } from "./rivals";
import { SITE } from "./site-address";
import { TOOL_PAGES } from "./tools";

export { SITE };
/** Only the WePosted we host asks to be found. A copy on someone's own server, or a test address, stays out of search. */
export const isOurSite = () => baseUrl() === SITE;
export const REPO = "https://github.com/Naman-alt-creator/weposted";

/** `changed` is the day the page really changed. Search engines stop believing a site that says everything changed today. tests/search.test.ts compares it with the page. */
export const PAGES = {
  "/": { name: "WePosted", title: "Social and organic marketing done for you | WePosted", description: "WePosted’s agents write your posts and articles and help people find your site in Google and AI answers. Nothing goes out without your yes.", changed: "2027-01-02" },
  "/features": { name: "Features", title: "Features: social posts, SEO, GEO and articles | WePosted", description: "A strategy from your website, posts for every channel, SEO checks, a look at what AI says about you, and articles. You approve what goes out.", changed: "2027-01-02" },
  "/platforms": { name: "Platforms", title: "8 social media platforms and their limits | WePosted", description: "Every platform WePosted writes for: the longest post, the formats, what you need to connect it, and the numbers it gives back.", changed: "2027-01-02" },
  "/pricing": { name: "Pricing", title: "Pricing: free to self-host, or from $109 | WePosted", description: "Run WePosted yourself for $0, or let us run it for $109 or $199 a month. Compare channels, AI drafts, pictures and articles in each plan.", changed: "2027-01-01" },
  "/mcp": { name: "MCP server", title: "WePosted MCP server for ChatGPT, Claude and Grok", description: "Use WePosted from the AI you already have open. Paste one address into ChatGPT, Claude, Codex or 19 others, sign in, and ask for a post.", changed: "2027-01-01" },
  "/open-source": { name: "Open source", title: "Open source social and organic marketing | WePosted", description: "Read, change and run WePosted on your own server under AGPL-3.0. It has a REST API, a command line and an MCP server for AI assistants.", changed: "2026-12-30" },
  "/compare": { name: "Compare", title: "WePosted compared with 30 alternatives", description: "How WePosted differs from Postiz, Buffer, Hootsuite, ChatGPT, a freelancer and 25 others: prices, limits, and when each is the better choice.", changed: "2027-01-01" },
  "/tools": { name: "Free tools", title: "Free social media and SEO tools, no sign-up | WePosted", description: "Nine free tools: UTM builder, LinkedIn text formatter, character counter, engagement rate, Open Graph, robots.txt, schema, llms.txt and a post preview.", changed: "2027-01-02" },
  "/blog": { name: "Blog", title: "Blog: social and organic marketing | WePosted", description: "How to choose what to post, write it for each channel and get found without ads, by the people who make WePosted.", changed: "2026-12-30" },
  "/terms": { name: "Terms", title: "Terms of service | WePosted", description: "The terms for the WePosted we host: your account, your posts, payments and what isn't allowed. On your own server, only the AGPL-3.0 licence applies.", changed: "2026-12-31" },
  "/privacy": { name: "Privacy", title: "Privacy | WePosted", description: "What the WePosted we host keeps about you, who else handles it, how long we keep it and how to have it deleted.", changed: "2027-01-02" },
  "/refunds": { name: "Refunds", title: "Refunds and cancelling | WePosted", description: "Get a full refund within 7 days of your first WePosted payment. After that you can cancel any time and keep your plan until the paid month ends.", changed: "2027-01-01" },
} as const satisfies Record<string, { name: string; title: string; description: string; changed: string }>;
export type Path = keyof typeof PAGES | `/compare/${string}` | `/mcp/${string}` | `/agent/${string}` | `/tools/${string}`;
/** The pages above, one for each comparison in src/core/rivals.ts one for each AI agent in src/core/ai-agents.ts, one for each of our own in src/core/our-agents.ts and one for each free tool in src/core/tools.ts. */
export const EVERY: Record<string, { name: string; title: string; description: string; changed: string }> = { ...PAGES, ...OUR_PAGES, ...RIVAL_PAGES, ...AGENT_PAGES, ...TOOL_PAGES };

/** Parts of the site that belong to one person, so robots have nothing to read there. tests/search.test.ts checks that no page of the app is forgotten. */
export const PRIVATE = ["/api/", "/approve/", "/oauth/", "/onboarding", "/agents", "/analytics", "/calendar", "/channels", "/compose", "/context", "/drafts", "/home", "/media", "/settings", "/status", "/strategy", "/week"];

export const SHARE = { url: "/share.png", width: 1200, height: 630, alt: "WePosted: your AI growth team for content, social media and organic distribution. Its twelve agents: LinkedIn, X, Facebook, Reddit, Bluesky, Mastodon, Dev.to, Product Hunt, SEO, GEO, Writer and Coding." };

/** Title, description, one true address and share card for a public page. */
export function pageMetadata(path: Path): Metadata {
  const { title, description } = EVERY[path];
  return {
    title: { absolute: title }, description, alternates: { canonical: SITE + path },
    openGraph: { type: "website", siteName: "WePosted", url: SITE + path, title, description, images: [SHARE] },
    twitter: { card: "summary_large_image", title, description, images: [SHARE] },
  };
}

/** The "WePosted > Compare > Buffer" trail that search results can show. `last`: a page that isn't in the list above, such as a post. */
export const breadcrumbs = (path: Path, last?: { name: string; path: string }) => ({
  "@context": "https://schema.org", "@type": "BreadcrumbList",
  itemListElement: [...["/", ...["/compare", "/mcp", "/tools"].filter((p) => path.startsWith(`${p}/`)), ...(path.startsWith("/agent/") ? ["/features"] : []), path].map((p) => ({ name: EVERY[p].name, path: p })), ...(last ? [last] : [])].map((p, i) => ({ "@type": "ListItem", position: i + 1, name: p.name, item: SITE + p.path })),
});

/** Proves to Bing and the others that a notice about weposted.app comes from us. It's meant to be public: they read it at /<key>.txt. */
export const INDEXNOW_KEY = "2d6b3aeac14a63cde18190d98313342a";
const DAY = 86400_000;

/** Tells Bing, Yandex and others which pages changed, so they don't have to notice by themselves. Google doesn't take part. */
export async function announce(paths: readonly string[] = Object.keys(EVERY)): Promise<number | null> {
  if (!isOurSite() || !paths.length) return null;
  const r = await fetch("https://api.indexnow.org/indexnow", {
    method: "POST", headers: { "content-type": "application/json; charset=utf-8" }, signal: AbortSignal.timeout(15_000),
    body: JSON.stringify({ host: new URL(SITE).host, key: INDEXNOW_KEY, keyLocation: `${SITE}/${INDEXNOW_KEY}.txt`, urlList: paths.map((p) => SITE + p) }),
  });
  return r.status;
}

/** Once a day, about pages that changed today or yesterday. Runs with the hourly work and never gets in its way. */
export async function announceChanges(now = new Date()) {
  if (now.getUTCHours() !== 3) return;
  const since = new Date(+now - DAY).toISOString().slice(0, 10);
  const posts = async () => (await livePosts()).filter((p) => p.updatedAt >= since || p.publishedAt! >= since).map((p) => `/blog/${p.slug}`);
  await posts().then((blog) => announce([...Object.entries(EVERY).filter(([, p]) => p.changed >= since).map(([path]) => path), ...blog])).catch((e) => console.error("[indexnow]", e instanceof Error ? e.message : e));
}
