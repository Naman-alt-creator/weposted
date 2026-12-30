import { publicPlan } from "@/core/billing";
import { PLANS } from "@/core/plans";
import { MCP_ADDRESS } from "@/core/ai-agents";
import { EVERY, REPO, SITE } from "@/core/site";
import { BLOGS, PLATFORMS } from "@/platforms";
import { includes } from "@/ui/plan-list";

/** A short, factual summary for AI assistants (llmstxt.org). Channels and prices come from the code, so they can't go out of date. */
export function GET() {
  const names = (how: string) => PLATFORMS.filter((p) => p.publishing === how).map((p) => p.name).join(", ");
  const text = `# WePosted

> WePosted does social and organic marketing for you. It drafts a strategy from your website, writes posts for every channel and articles for your site, and helps people find you in Google and in AI answers. You approve what goes out. It is open source.

Each social channel has its own agent. Three more help people find your own website: SEO, GEO and Writer. It runs no ads. It is made for founders and small teams without a marketing team: SaaS founders, people building alone, small businesses, marketing teams of one or two, and agencies with several clients.

## How it works

1. You give your website address. WePosted reads up to five of its public pages.
2. It drafts a strategy: who you're for, what to be known for and post ideas. You change it and approve it.
3. You connect channels. Each has its own agent that knows its limits and formats.
4. It writes the week's posts and picks the times. You approve them, and it publishes them.

## Search and Reddit agents

- Reddit agent: finds threads where you could help, reads the community's rules, and drafts a reply that says who you are. You post it yourself.
- SEO agent: reads up to 50 pages of your website every day, puts the two most important fixes first, and shows the pages competitors add. It changes nothing on the site.
- GEO agent: every week it asks an AI with live web search the questions your buyers might ask, and shows whether you were named, who was, how it described you and which pages it read. It also checks which AI crawlers your robots.txt lets in.
- Writer agent: writes an article for your site that answers one search, from your own pages and notes, or brings an old page up to date. You publish it, to a connected blog or by hand. Your channels' agents can write posts about it.
- It can make a picture for a post or an article: an illustration, a photo or simple shapes, without words, logos or real people. It makes no video.
- Google Search Console and Google Analytics can be connected, read only. They show the brand's own clicks, average positions and visits, and tell the Writer agent which searches the site nearly ranks for.
- It has no search volumes and no backlink data.

## Channels

- WePosted posts to these itself: ${names("api")}.
- These let no apps or almost none post, so WePosted writes the post and you paste it: ${names("assisted")}.
- Articles can go to ${BLOGS.map((p) => p.name).join(", ")}, or be copied to any site.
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

The MCP server is at ${MCP_ADDRESS}. It uses streamable HTTP. An agent signs the person in through their browser (OAuth), or sends a key made in Settings, Developer, as a Bearer token. The person chooses the brand and whether the agent may only look, also write drafts, or also publish. Publishing is off unless they turn it on.

## Links

- [Website](${SITE}/)
- [Source code and setup guide](${REPO})
- [API reference](${SITE}/api/v1/openapi.json)
${Object.entries(EVERY).filter(([path]) => path !== "/").map(([path, p]) => `- [${path.startsWith("/compare/") ? `WePosted or ${p.name}` : path.startsWith("/mcp/") ? p.title : p.name}](${SITE}${path})`).join("\n")}
`;
  return new Response(text, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
