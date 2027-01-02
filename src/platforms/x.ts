import { PlatformError, StillProcessing } from "@/core/errors";
import { call, inSeconds, query } from "./http";
import { countX } from "./text";
import type { OAuthApp, Platform, PublishContext, PublishMedia, Tokens } from "./types";

const NAME = "X";
const API = "https://api.x.com/2";
const CHUNK = 4 * 1024 * 1024;
type Upload = { data: { id: string; processing_info?: { state: string; check_after_secs?: number } } };

const basic = (a: OAuthApp) => ({ authorization: `Basic ${Buffer.from(`${encodeURIComponent(a.clientId)}:${encodeURIComponent(a.clientSecret)}`).toString("base64")}` });
const tokens = (d: Record<string, unknown>): Tokens => ({
  accessToken: String(d.access_token), refreshToken: d.refresh_token as string | undefined, expiresAt: inSeconds(d.expires_in ?? 7200), scopes: d.scope as string | undefined,
});

async function uploadImage(c: PublishContext, m: PublishMedia) {
  const file = await m.read({ maxBytes: 5_000_000 });
  const body = new FormData();
  body.set("media_category", "tweet_image");
  body.set("media", new Blob([new Uint8Array(file.data)], { type: file.mime }), "image");
  return (await call<Upload>(`${API}/media/upload`, { platform: NAME, token: c.token, body, timeoutMs: 120_000 })).data.data.id;
}

async function uploadChunked(c: PublishContext, m: PublishMedia, category: string) {
  const { data: file } = await m.read();
  const init = await call<Upload>(`${API}/media/upload/initialize`, {
    platform: NAME, token: c.token, json: { media_type: m.mime, total_bytes: file.length, media_category: category },
  });
  const id = init.data.data.id;
  for (let i = 0; i * CHUNK < file.length; i++) {
    const body = new FormData();
    body.set("segment_index", String(i));
    body.set("media", new Blob([new Uint8Array(file.subarray(i * CHUNK, (i + 1) * CHUNK))]), "part");
    await call(`${API}/media/upload/${id}/append`, { platform: NAME, token: c.token, body, timeoutMs: 120_000 });
  }
  await call(`${API}/media/upload/${id}/finalize`, { platform: NAME, method: "POST", token: c.token });
  return id;
}

async function waitUntilReady(c: PublishContext, id: string) {
  const { data } = await call<Upload>(query(`${API}/media/upload`, { command: "STATUS", media_id: id }), { platform: NAME, token: c.token });
  const info = data.data?.processing_info;
  if (!info || info.state === "succeeded") return;
  if (info.state === "failed") throw new PlatformError("invalid", "X could not process this video.");
  throw new StillProcessing(Math.max(5, info.check_after_secs ?? 10) * 1000, "video");
}

export const x: Platform = {
  id: "x",
  name: NAME,
  maxText: 280,
  measure: countX,
  formats: [
    { id: "post", name: "Post", body: "single", media: { min: 0, max: 4, kinds: ["image", "video"] } },
    { id: "thread", name: "Thread", body: "thread", media: { min: 0, max: 4, kinds: ["image", "video"] } },
  ],
  mediaRules: {
    imageMimes: ["image/jpeg", "image/png", "image/gif", "image/webp"], videoMimes: ["video/mp4", "video/quicktime"],
    maxImageBytes: 30_000_000, maxVideoBytes: 512_000_000, videoMs: [500, 20 * 60_000], videoAlone: true, gifAlone: true,
  },
  advice: [
    { text: "X estimates how likely each reader is to reply, repost, quote, share, follow you or stop to read. Write something worth answering or passing on.", from: "https://github.com/xai-org/x-algorithm" },
    { text: "Posts people are likely to hide, mute or report are held back. Leave out bait and slogans.", from: "https://github.com/xai-org/x-algorithm" },
    { text: "Several posts by one person close together count for less each time, so leave room between them.", from: "https://github.com/xai-org/x-algorithm" },
  ],
  brief: `X post. Hard limit 280 characters per post; every link counts as 23. Say one sharp thing in plain, compact language. No hashtags unless essential, and never more than one.
Format "post": put everything in text. Format "thread": put each post in parts (3-8 posts), the first one a hook that stands alone, one idea per post, the last one a takeaway or call to action. Don't number the posts.
Write a single post: pick the one line of the original a reader would pass on, and leave the rest out. Use a thread only when the point can't be understood without its parts, and then as few as possible.`,
  metrics: ["impressions", "likes", "comments", "shares", "saves"],
  tracksFollowers: true,
  publishing: "api",
  connect: {
    type: "oauth",
    envPrefix: "X",
    usesRefreshToken: true,
    refreshBeforeMs: 15 * 60_000, // access tokens last two hours
    authorizeUrl: (a) =>
      query("https://x.com/i/oauth2/authorize", {
        response_type: "code", client_id: a.clientId, redirect_uri: a.redirectUri, state: a.state,
        code_challenge: a.challenge, code_challenge_method: "S256", scope: "tweet.read tweet.write users.read media.write offline.access",
      }),
    async exchange(a) {
      const { data } = await call(`${API}/oauth2/token`, {
        platform: NAME, headers: basic(a), form: { grant_type: "authorization_code", code: a.code, redirect_uri: a.redirectUri, code_verifier: a.verifier },
      });
      return tokens(data);
    },
    async refresh(a) {
      if (!a.refreshToken) throw new PlatformError("auth", "X access has ended. Reconnect the account.");
      const { data } = await call(`${API}/oauth2/token`, { platform: NAME, headers: basic(a), form: { grant_type: "refresh_token", refresh_token: a.refreshToken } });
      return tokens(data);
    },
    async destinations(token) {
      const { data } = await call<{ data: { id: string; username: string; name: string; profile_image_url?: string } }>(
        query(`${API}/users/me`, { "user.fields": "profile_image_url" }), { platform: NAME, token },
      );
      return [{ externalId: data.data.id, handle: data.data.username, name: data.data.name, avatar: data.data.profile_image_url }];
    },
  },
  firstComment: true,
  charges: { post: 1.5, link: 20, read: 0.5, followers: 1,
    ownApp: { help: "In the X developer portal, create an app and turn on user authentication with read and write access, as a web app. X bills that app for each post.", url: "https://developer.x.com/en/portal/dashboard" } }, // docs.x.com/x-api/getting-started/pricing, December 2026
  async publish(c) {
    const mediaIds: string[] = [];
    for (const [i, m] of c.media.entries()) {
      if (m.kind === "image" && m.mime !== "image/gif") mediaIds.push(await c.step(`media:${i}`, () => uploadImage(c, m)));
      else {
        const id = await c.step(`media:${i}`, () => uploadChunked(c, m, m.kind === "video" ? "tweet_video" : "tweet_gif"));
        await waitUntilReady(c, id);
        mediaIds.push(id);
      }
    }
    const texts = [...(c.format === "thread" ? c.content.parts : [c.content.text]), ...(c.firstComment ? [c.firstComment] : [])];
    const ids: string[] = [];
    for (const [i, text] of texts.entries()) {
      ids.push(
        await c.commit(`post:${i}`, async () => {
          const { data } = await call<{ data?: { id?: string } }>(`${API}/tweets`, {
            platform: NAME, token: c.token, commit: true,
            json: { ...(text ? { text } : {}), ...(i === 0 && mediaIds.length ? { media: { media_ids: mediaIds } } : {}), ...(i > 0 ? { reply: { in_reply_to_tweet_id: ids[i - 1] } } : {}) },
          });
          if (!data.data?.id) throw new PlatformError("uncertain", "X accepted the post but returned no ID. Check X to see it.");
          return data.data.id;
        }),
      );
    }
    return { externalId: ids[0], url: `https://x.com/${c.handle}/status/${ids[0]}` };
  },
  async fetchMetrics(s, id) {
    const { data } = await call<{ data?: { public_metrics?: Record<string, number> } }>(query(`${API}/tweets/${id}`, { "tweet.fields": "public_metrics" }), { platform: NAME, token: s.token });
    const m = data.data?.public_metrics;
    if (!m) return {};
    return { impressions: m.impression_count, likes: m.like_count, comments: m.reply_count, shares: (m.retweet_count ?? 0) + (m.quote_count ?? 0), saves: m.bookmark_count };
  },
  async fetchFollowers(s) {
    const { data } = await call<{ data: { public_metrics: { followers_count: number } } }>(query(`${API}/users/me`, { "user.fields": "public_metrics" }), { platform: NAME, token: s.token });
    return data.data.public_metrics.followers_count;
  },
};
