import type { MetadataRoute } from "next";
import { isOurSite, PRIVATE, SITE } from "@/core/site";

export const dynamic = "force-dynamic"; // the address is set on the server

/** AI assistants that read the web to answer questions. The rule for everyone already lets them in; naming them says it's on purpose. */
const AI = ["GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-User", "Claude-SearchBot", "PerplexityBot", "Perplexity-User", "Google-Extended", "Applebot-Extended", "CCBot", "Meta-ExternalAgent"];

export default function robots(): MetadataRoute.Robots {
  if (!isOurSite()) return { rules: { userAgent: "*", disallow: "/" } };
  return { rules: ["*", AI].map((userAgent) => ({ userAgent, allow: ["/", "/api/v1/openapi.json"], disallow: PRIVATE })), sitemap: `${SITE}/sitemap.xml` };
}
