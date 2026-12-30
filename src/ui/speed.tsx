"use client";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";

/** Only the bare address is sent: what follows ? or # can hold someone's idea or link, and approval and invite links end in a private code. */
export const bare = (url: string) => url.split(/[?#]/)[0].replace(/\/(approve|join)\/.*/, "/$1");
/** The pages anyone can open. Visits are counted on these and nowhere in the app. */
export const COUNTED = ["/", "/features", "/platforms", "/pricing", "/open-source", "/compare", "/mcp", "/blog", "/terms", "/privacy", "/refunds", "/signin"];
export const counted = <E extends { url: string }>(e: E): E | null => (COUNTED.includes(new URL(e.url).pathname.replace(/^\/(compare|blog|mcp)\/[a-z0-9-]+$/, "/$1")) ? { ...e, url: bare(e.url) } : null);

/** Page speed and visits, measured by Vercel without cookies. */
export const Speed = () => <><SpeedInsights beforeSend={(e) => ({ ...e, url: bare(e.url) })} /><Analytics beforeSend={counted} /></>;
