import { AppError } from "@/core/errors";
import { beehiiv } from "./beehiiv";
import { bluesky } from "./bluesky";
import { devto } from "./devto";
import { discord } from "./discord";
import { dribbble } from "./dribbble";
import { facebook } from "./facebook";
import { farcaster } from "./farcaster";
import { ghost } from "./ghost";
import { github } from "./github";
import { googlebusiness } from "./googlebusiness";
import { hashnode } from "./hashnode";
import { instagram } from "./instagram";
import { kick } from "./kick";
import { lemmy } from "./lemmy";
import { linkedin } from "./linkedin";
import { linkedinpages } from "./linkedinpages";
import { listmonk } from "./listmonk";
import { mastodon } from "./mastodon";
import { medium } from "./medium";
import { mewe } from "./mewe";
import { nostr } from "./nostr";
import { pinterest } from "./pinterest";
import { producthunt } from "./producthunt";
import { reddit } from "./reddit";
import { skool } from "./skool";
import { slack } from "./slack";
import { substack } from "./substack";
import { telegram } from "./telegram";
import { threads } from "./threads";
import { tiktok } from "./tiktok";
import { tumblr } from "./tumblr";
import { twitch } from "./twitch";
import { vk } from "./vk";
import { webhook } from "./webhook";
import { whop } from "./whop";
import { wordpress } from "./wordpress";
import { x } from "./x";
import { youtube } from "./youtube";
import type { OAuthApp, Platform } from "./types";

/** The channels that matter most, best first. They get the attention, and come first wherever channels are listed. */
const MAIN: Platform[] = [
  linkedin, x, instagram, youtube, tiktok, facebook, threads, reddit, googlebusiness, pinterest,
  telegram, discord, substack, medium, producthunt, github, devto, hashnode, bluesky, mastodon,
];
export const MAIN_IDS = MAIN.map((p) => p.id);

/** Every supported platform, in display order. Adding one here is all the wiring it needs. */
export const PLATFORMS: Platform[] = [
  ...MAIN,
  linkedinpages, tumblr, farcaster, nostr, vk, mewe, dribbble,
  ghost, wordpress, beehiiv, listmonk,
  skool, whop, twitch, kick, lemmy, slack,
  webhook,
];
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
