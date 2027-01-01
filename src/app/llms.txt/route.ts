import { publicPlan } from "@/core/billing";
import { PLANS } from "@/core/plans";
import { MCP_ADDRESS } from "@/core/ai-agents";
import { EVERY, REPO, SITE } from "@/core/site";
import { PLATFORMS, TAKE_ARTICLES } from "@/platforms";
import { includes } from "@/ui/plan-list";

/** A short, factual summary for AI assistants (llmstxt.org). Channels and prices come from the code, so they can't go out of date. */
export function GET() {
  const names = (how: string) => PLATFORMS.filter((p) => p.publishing === how).map((p) => p.name).join(", ");
  const text = `# WePosted

> WePosted does social and organic marketing for you. It drafts a strategy from your website, writes posts for every channel and articles for your site, and helps people find you in Google and in AI answers. You approve what goes out. It is open source.

Each social channel has its own agent. Four more help people find your own website: SEO, GEO, Writer and Coding. It runs no ads. It is made for solo founders and small teams with a website, who know they should post and keep putting it off. It also suits a young SaaS company before its first marketing hire, and consultants who want to be on LinkedIn and X without giving it their week. It works for one person and one brand, with one account on each channel, so it isn't made for agencies.

## How it works

1. You give your website address. WePosted reads its public pages and checks the site for search and AI answers. You watch each step.
2. Within a few minutes it writes the files every agent works from: a product profile, a brand voice guide, a competitor comparison, a marketing strategy and a content strategy. You can change every line.
3. You connect channels. Each has its own agent that knows its limits and formats.
4. The agents draft posts, articles, Reddit replies and site fixes, and add new ones every day. Everything lands in one Agents Feed, where you approve, edit or skip it. Nothing goes out without a yes.

## Search and Reddit agents

- Reddit agent: finds threads where you could help, reads the community's rules, and drafts a reply that says who you are. You post it yourself.
- SEO agent: reads your website every day, up to 50 pages on Starter and 200 on Pro and on your own server, puts the two most important fixes first, and shows the pages competitors add. It also checks whether the site's own pages answer what people ask, quotes the sentence it found, and writes the short answers that are missing, only from facts on the site.
- GEO agent: twice a month it asks an AI with live web search the questions your buyers might ask, scores how often you are named, and shows who was named instead, how it described you and which pages it read. It writes two changes a day for your own pages, ready to paste, only from facts on them. It also checks which AI crawlers your robots.txt lets in.
- Writer agent: writes articles for your site, each for one search, from your own pages and notes, with links to your other pages and a picture. It can do so by itself once a week, or every day on Pro and on your own server, and brings old pages up to date. On Pro and on your own server it also writes a new version of a page that loses clicks in Google, once a week at most. You publish them: now or at a set time to a connected blog, as a pull request if your articles are Markdown files on GitHub, or by hand. Your channels' agents can write posts about it.
- Coding agent: reads the website's code on GitHub, fixes up to five things the other agents found, and opens one pull request. It never merges; the site changes when the person does. Without GitHub, the same fixes can be copied for another coding tool. On Pro and on your own server, a new GitHub release also becomes a post to approve.
- It can make a picture for a post or an article: an illustration, a photo or simple shapes, without words, logos or real people. It makes no video.
- Google Search Console and Google Analytics can be connected, read only. They show the brand's own clicks, average positions and visits, and tell the Writer agent which searches the site nearly ranks for.
- It has no search volumes and no backlink data.

## Channels

- WePosted posts to these itself: ${names("api")}.
- These let no apps or almost none post, so WePosted writes the post and you paste it: ${names("assisted")}.
- Articles can go to ${TAKE_ARTICLES.map((p) => p.name).join(", ")}, to a GitHub repository in a pull request, or be copied to any site.
- Some networks must approve an app before anyone can connect through it.

## Prices

In US dollars, before any sales tax.

- Self-hosted: $0 on your own server, with every feature, your own AI key and your own API keys.
${PLANS.map((p) => `- ${p.name}: $${p.price / 100} a month. ${includes(publicPlan(p)).join(", ")}.`).join("\n")}

A first payment is refunded in full within 7 days. After that you can cancel any time and keep the plan until the paid month ends.

## Questions

**Does it post without asking?** No. Nothing goes out until a person approves it.

**Does it answer comments or send messages?** No.

**What if a network is down?** It tries again up to three times. When a network doesn't confirm a post, WePosted stops and asks a person to look, so nothing goes out twice.

**Can I run it myself?** Yes. The code is public under AGPL-3.0.

**Can other software use it?** Yes, through a REST API, a command line and an MCP server for AI assistants.

## Use it from an AI agent

The MCP server is at ${MCP_ADDRESS}. It uses streamable HTTP. An agent signs the person in through their browser (OAuth), or sends a key made in Settings, Developer, as a Bearer token. The person chooses whether the agent may only look, also write drafts, or also publish. Publishing is off unless they turn it on.

## Links

- [Website](${SITE}/)
- [Source code and setup guide](${REPO})
- [API reference](${SITE}/api/v1/openapi.json)
${Object.entries(EVERY).filter(([path]) => path !== "/").map(([path, p]) => `- [${path.startsWith("/compare/") ? `WePosted or ${p.name}` : path.startsWith("/mcp/") ? p.title : p.name}](${SITE}${path})`).join("\n")}
`;
  return new Response(text, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
