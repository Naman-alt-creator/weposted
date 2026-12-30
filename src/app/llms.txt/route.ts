import { publicPlan } from "@/core/billing";
import { PLANS } from "@/core/plans";
import { MCP_ADDRESS } from "@/core/ai-agents";
import { EVERY, REPO, SITE } from "@/core/site";
import { PLATFORMS } from "@/platforms";
import { includes } from "@/ui/plan-list";

/** A short, factual summary for AI assistants (llmstxt.org). Channels and prices come from the code, so they can't go out of date. */
export function GET() {
  const names = (how: string) => PLATFORMS.filter((p) => p.publishing === how).map((p) => p.name).join(", ");
  const text = `# WePosted

> WePosted is an open source, autonomous AI social media manager. It drafts a strategy from a link that says who you are, writes each post for every channel you connect, and publishes the ones you approve.

WePosted does social media only. It is made first for software founders and people who work alone, and creators and agencies can use it too.

## How it works

1. You paste a link: a website, a public profile, a GitHub page or a blog. A few words about what you do also work.
2. It drafts a strategy: who you're for, what to be known for and post ideas. You change it and approve it.
3. You connect channels. Each has its own agent that knows its limits and formats.
4. It writes the week's posts and picks the times. You approve them, and it publishes them.

## Channels

- WePosted posts to these itself: ${names("api")}.
- These let no apps or almost none post, so WePosted writes the post and you paste it: ${names("assisted")}.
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
