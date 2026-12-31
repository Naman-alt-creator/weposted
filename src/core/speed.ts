// How fast a page is for people: Google's own Lighthouse test, on a phone and on a computer. Free, but it needs a key on the server.
import type { SpeedRun } from "@/db/schema";
import { AppError } from "./errors";

const API = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed";
export const canTestSpeed = () => Boolean(process.env.PAGESPEED_API_KEY?.trim());

async function once(link: string, on: "mobile" | "desktop"): Promise<SpeedRun> {
  const key = process.env.PAGESPEED_API_KEY?.trim();
  if (!key) throw new AppError("conflict", "Speed tests aren't set up on this server.");
  // In a header, so the key never ends up in a log of addresses.
  const res = await fetch(`${API}?${new URLSearchParams({ url: link, strategy: on, category: "performance" })}`, { headers: { "x-goog-api-key": key }, signal: AbortSignal.timeout(100_000) }).catch(() => null);
  if (!res) throw new AppError("unavailable", "Google's speed test took too long. Try again in a few minutes.");
  if (!res.ok) throw new AppError("unavailable", res.status === 429 ? "Google's speed test has reached its limit for today." : "Google couldn't test that page just now. Try again in a few minutes.");
  type Audit = { numericValue?: number };
  const { lighthouseResult: r } = (await res.json()) as { lighthouseResult?: { categories?: { performance?: { score?: number | null } }; audits?: Record<string, Audit> } };
  const score = r?.categories?.performance?.score, ms = (id: string) => Math.round(r?.audits?.[id]?.numericValue ?? 0);
  if (typeof score !== "number") throw new AppError("unavailable", "Google couldn't load that page, so it has no speed.");
  return { score: Math.round(score * 100), main: ms("largest-contentful-paint"), first: ms("first-contentful-paint"), blocked: ms("total-blocking-time"), shift: Math.round((r?.audits?.["cumulative-layout-shift"]?.numericValue ?? 0) * 1000) / 1000 };
}
export async function testSpeed(link: string) {
  const [phone, computer] = await Promise.all([once(link, "mobile"), once(link, "desktop")]);
  return { phone, computer, at: new Date().toISOString() };
}
