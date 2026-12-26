import { PlatformError } from "@/core/errors";
import type { MetricValues, PublishContext, Published } from "./types";

/**
 * Pretend accounts for development and demos (WEPOSTED_SANDBOX=true, never in production). They follow each
 * platform's real rules but send nothing. Text containing [fail] or [uncertain] produces that failure.
 */
export const sandboxEnabled = () => process.env.WEPOSTED_SANDBOX === "true" && process.env.NODE_ENV !== "production";
/** The picture pretend accounts wear, in the app on a development server and in the landing page's post boxes. Connected accounts show their own. */
export const SHOWCASE_FACE = "/showcase-face.webp";

export async function sandboxPublish(platformId: string, c: PublishContext): Promise<Published> {
  const externalId = await c.commit("post", async () => {
    const text = [c.content.text, ...c.content.parts].join("\n");
    if (text.includes("[fail]")) throw new PlatformError("invalid", "Sandbox: the platform rejected this post.");
    if (text.includes("[uncertain]")) throw new PlatformError("uncertain", "Sandbox: no answer after the post was sent.");
    return `sandbox-${crypto.randomUUID()}`;
  });
  return { externalId, url: `https://example.com/${platformId}/${externalId}` };
}

const seed = (s: string) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
export function sandboxMetrics(id: string): MetricValues {
  const n = 200 + (seed(id) % 4000);
  return { impressions: n, reach: Math.round(n * 0.8), likes: Math.round(n * 0.04), comments: Math.round(n * 0.008), shares: Math.round(n * 0.005) };
}
export const sandboxFollowers = (id: string) => 500 + (seed(id) % 5000) + Math.floor(Date.now() / 86400_000) % 100;
