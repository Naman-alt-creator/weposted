import { AppError } from "@/core/errors";
import { bluesky } from "./bluesky";
import { linkedin } from "./linkedin";
import { mastodon } from "./mastodon";
import { threads } from "./threads";
import type { OAuthApp, Platform } from "./types";
import { webhook } from "./webhook";
import { x } from "./x";

/** Every supported platform, in display order. Adding one here is all the wiring it needs. (`instagram.ts` and `substack.ts` are written but not offered for now.) */
export const PLATFORMS: Platform[] = [linkedin, x, threads, bluesky, mastodon, webhook];
const byId = new Map(PLATFORMS.map((p) => [p.id, p]));

/** Add a platform at startup, for private adapters and tests. */
export function registerPlatform(p: Platform) {
  if (byId.has(p.id)) throw new Error(`Platform "${p.id}" already exists.`);
  PLATFORMS.push(p);
  byId.set(p.id, p);
}

/** False for stored data from an adapter that was since removed. Anything that reads many rows must skip those. */
export const hasPlatform = (id: string) => byId.has(id);

export function platform(id: string): Platform {
  const p = byId.get(id);
  if (!p) throw new AppError("invalid", `Unknown platform "${id}". Use one of: ${[...byId.keys()].join(", ")}.`);
  return p;
}

export function formatOf(p: Platform, id: string) {
  const f = p.formats.find((x) => x.id === id);
  if (!f) throw new AppError("invalid", `${p.name} has no format "${id}". Use one of: ${p.formats.map((x) => x.id).join(", ")}.`);
  return f;
}

/** The app credentials the operator set for a platform, or null. */
export function oauthApp(p: Platform): OAuthApp | null {
  if (p.connect.type !== "oauth") return null;
  const clientId = process.env[`${p.connect.envPrefix}_CLIENT_ID`];
  const clientSecret = process.env[`${p.connect.envPrefix}_CLIENT_SECRET`];
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

/** Can people connect this platform on this server right now? */
export const isConfigured = (p: Platform) => p.connect.type === "fields" || Boolean(p.connect.perServer) || oauthApp(p) !== null;
