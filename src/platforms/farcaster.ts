import { AppError } from "@/core/errors";
import { YEARS, firstLink } from "./blog";
import { call, published, query, refused } from "./http";
import type { Platform, Session } from "./types";

// Farcaster has no server of its own to post to. Neynar runs one, and its key and "signer" let WePosted post without the person's own keys.
// https://docs.neynar.com/reference/publish-cast
const NAME = "Farcaster";
const API = "https://api.neynar.com/v2/farcaster";
const EMBEDS = 2;
type Keys = { key: string; signer: string };
type User = { fid: number; username: string; display_name?: string; pfp_url?: string; follower_count?: number };
const keys = (s: Pick<Session, "token">) => JSON.parse(s.token) as Keys;
const get = async <T>(path: string, key: string, params: Record<string, string>) => (await call<T>(query(`${API}/${path}`, params), { platform: NAME, headers: { "x-api-key": key } })).data;
const userOf = async (fid: string, key: string) => (await get<{ users: User[] }>("user/bulk/", key, { fids: fid })).users[0];

export const farcaster: Platform = {
  id: "farcaster",
  name: NAME,
  maxText: 1024, // the protocol counts bytes, so an accent or an emoji takes more than one
  measure: (t) => new TextEncoder().encode(t).length,
  formats: [{ id: "post", name: "Cast", body: "single", media: { min: 0, max: EMBEDS, kinds: ["image"] } }],
  mediaRules: { imageMimes: ["image/jpeg", "image/png", "image/gif", "image/webp"], videoMimes: [], maxImageBytes: 10_000_000, maxVideoBytes: 0 },
  needsPublicMedia: true,
  advice: [
    { text: "Many people there build things themselves. Show the work and say what you learned." },
    { text: "Up to 320 bytes is a normal cast. Anything longer becomes a long cast.", from: "https://github.com/farcasterxyz/protocol/blob/main/docs/SPECIFICATION.md" },
  ],
  brief: `A cast on Farcaster, read mostly by developers and early adopters. Hard limit 1,024 bytes, best under 320 characters.
First person, lowercase is fine, no marketing words. Say what you made or noticed and why it matters. One link at most, written out in full. Plain text, no hashtags.`,
  metrics: ["likes", "comments", "shares"],
  tracksFollowers: true,
  publishing: "api",
  connect: {
    type: "fields",
    fields: [
      { key: "key", label: "Neynar API key", secret: true, help: "Neynar is the service that puts posts on Farcaster. Create an app there and copy its API key.", link: { label: "Open Neynar", url: "https://dev.neynar.com" } },
      { key: "signer", label: "Signer UUID", secret: true, help: "Create a signer in the same Neynar app and approve it in your Farcaster app. It can be taken back at any time." },
    ],
    async connect({ key, signer }) {
      const s = await get<{ status?: string; fid?: number }>("signer/", key, { signer_uuid: signer }).catch(refused("Neynar didn't accept this key and signer. Both must come from the same app."));
      if (s.status !== "approved" || !s.fid) throw new AppError("invalid", "This signer isn't approved yet. Approve it in your Farcaster app, then try again.");
      const user = await userOf(String(s.fid), key);
      return { profile: { externalId: String(s.fid), handle: user?.username ?? String(s.fid), name: user?.display_name || user?.username || String(s.fid), avatar: user?.pfp_url }, secret: JSON.stringify({ key, signer } satisfies Keys) };
    },
  },
  async publish(c) {
    const { key, signer } = keys(c);
    const link = firstLink(c.content.text);
    const embeds = [...c.media.map((m) => m.publicUrl({ hours: YEARS })), ...(link ? [link] : [])].slice(0, EMBEDS).map((url) => ({ url }));
    return c.commit("post", async () => {
      const { data } = await call<{ cast?: { hash?: string } }>(`${API}/cast/`, { platform: NAME, headers: { "x-api-key": key }, commit: true, json: { signer_uuid: signer, text: c.content.text, ...(embeds.length ? { embeds } : {}) } });
      const hash = published(NAME, data.cast?.hash);
      return { externalId: hash, url: `https://farcaster.xyz/${c.handle}/${hash.slice(0, 10)}` };
    });
  },
  async fetchMetrics(s, id) {
    const { cast } = await get<{ cast: { reactions?: { likes_count?: number; recasts_count?: number }; replies?: { count?: number } } }>("cast/", keys(s).key, { identifier: id, type: "hash" });
    return { likes: cast.reactions?.likes_count, shares: cast.reactions?.recasts_count, comments: cast.replies?.count };
  },
  fetchFollowers: async (s) => (await userOf(s.externalId, keys(s).key))?.follower_count ?? 0,
};
