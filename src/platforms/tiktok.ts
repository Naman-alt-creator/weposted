import { z } from "zod";
import { PlatformError, StillProcessing } from "@/core/errors";
import { call, inSeconds, published, query } from "./http";
import type { Platform, PublishContext, Tokens } from "./types";

// https://developers.tiktok.com/doc/content-posting-api-reference-direct-post
const NAME = "TikTok";
const API = "https://open.tiktokapis.com/v2";
const MB = 1024 * 1024;
const CHUNK = 32 * MB; // parts must be 5-64 MB, and a file up to 64 MB can go in one
// Reading numbers needs permissions TikTok grants separately, so it is off unless the app has them.
const analytics = () => process.env.TIKTOK_ANALYTICS === "true";
const tokens = (d: Record<string, unknown>): Tokens => ({ accessToken: String(d.access_token), refreshToken: d.refresh_token as string | undefined, expiresAt: inSeconds(d.expires_in), scopes: d.scope as string | undefined });
const api = <T>(path: string, token: string, json?: object, commit = false) =>
  call<{ data: T }>(`${API}${path}`, { platform: NAME, token, commit, ...(json ? { json } : {}) }).then((r) => r.data.data);

type Creator = { creator_username: string; creator_nickname: string; creator_avatar_url?: string; privacy_level_options: string[] };
type Status = { status: string; fail_reason?: string; publicaly_available_post_id?: (string | number)[] }; // spelled this way by TikTok
const creator = (token: string) => api<Creator>("/post/publish/creator_info/query/", token, {});
const PRIVACY: Record<string, string> = { PUBLIC_TO_EVERYONE: "Everyone", MUTUAL_FOLLOW_FRIENDS: "Friends who follow each other", FOLLOWER_OF_CREATOR: "Followers", SELF_ONLY: "Only me" };

const Settings = z.object({
  privacy: z.string().min(1).meta({ title: "Who can see this", description: "TikTok asks you to choose this for every post." }),
  comments: z.boolean().default(false).meta({ title: "Allow comments" }),
  duet: z.boolean().default(false).meta({ title: "Allow Duet (videos)" }),
  stitch: z.boolean().default(false).meta({ title: "Allow Stitch (videos)" }),
  ownBrand: z.boolean().default(false).meta({ title: "It promotes my own business" }),
  paidPartnership: z.boolean().default(false).meta({ title: "It is a paid partnership" }),
  aiGenerated: z.boolean().default(false).meta({ title: "The video is AI-generated" }),
});

async function sendVideo(c: PublishContext, info: object): Promise<string> {
  const [video] = c.media;
  const { data: file } = await video.read();
  const whole = file.length <= 64 * MB;
  const size = whole ? file.length : CHUNK;
  const count = whole ? 1 : Math.floor(file.length / CHUNK); // the last part also takes what is left over
  const up = await c.step("init", () => api<{ publish_id: string; upload_url: string }>("/post/publish/video/init/", c.token, {
    post_info: info, source_info: { source: "FILE_UPLOAD", video_size: file.length, chunk_size: size, total_chunk_count: count },
  }));
  const put = (i: number, commit: boolean) => {
    const [from, to] = [i * size, i === count - 1 ? file.length : (i + 1) * size];
    return call(up.upload_url, {
      platform: NAME, method: "PUT", commit, timeoutMs: 180_000, body: new Uint8Array(file.subarray(from, to)),
      headers: { "content-type": video.mime, "content-range": `bytes ${from}-${to - 1}/${file.length}` },
    }).then(() => true);
  };
  for (let i = 0; i < count - 1; i++) await c.step(`part:${i}`, () => put(i, false));
  // TikTok publishes as soon as it has the last part.
  return c.commit("post", async () => { await put(count - 1, true); return up.publish_id; });
}

export const tiktok: Platform = {
  id: "tiktok", pictures: "tall",
  name: NAME,
  maxText: 2200,
  measure: (t) => t.length,
  maxTitle: 90,
  formats: [
    { id: "video", name: "Video", body: "outline", media: { min: 1, max: 1, kinds: ["video"] } },
    { id: "photos", name: "Photo post", body: "outline", media: { min: 1, max: 35, kinds: ["image"] }, maxText: 4000 },
  ],
  mediaRules: { imageMimes: ["image/jpeg", "image/png", "image/webp"], videoMimes: ["video/mp4", "video/quicktime"], maxImageBytes: 20_000_000, maxVideoBytes: 1_000_000_000, videoMs: [3000, 10 * 60_000] },
  needsPublicMedia: true,
  advice: [
    { text: "How long people watch weighs most, so show the problem or the result in the first seconds.", from: "https://support.tiktok.com/en/using-tiktok/exploring-videos/how-tiktok-recommends-content" },
    { text: "Captions, sounds and hashtags tell TikTok what a video is about. Use the words people would search for.", from: "https://newsroom.tiktok.com/en-us/how-tiktok-recommends-videos-for-you" },
    { text: "The number of followers isn't a direct factor. Write for someone who has never heard of you.", from: "https://newsroom.tiktok.com/en-us/how-tiktok-recommends-videos-for-you" },
  ],
  brief: `TikTok. text is the caption: 1-3 short sentences in a spoken, unpolished voice with words people would search for, then 2-4 specific hashtags.
Format "video": parts hold the scenes of a 20-45 second script, one each: what is on screen and what is said. The first makes someone stop scrolling within 2 seconds by showing the problem or the result.
Format "photos": parts hold the few words on each picture, 4-8 of them, under 15 words each.`,
  get metrics(): Platform["metrics"] {
    return analytics() ? ["impressions", "likes", "comments", "shares"] : [];
  },
  get tracksFollowers() {
    return analytics();
  },
  publishing: "api",
  connect: {
    type: "oauth",
    envPrefix: "TIKTOK",
    usesRefreshToken: true,
    refreshBeforeMs: 2 * 3600_000, // access lasts a day
    authorizeUrl: (a) =>
      query("https://www.tiktok.com/v2/auth/authorize/", {
        client_key: a.clientId, response_type: "code", redirect_uri: a.redirectUri, state: a.state,
        scope: ["user.info.basic", "video.publish", ...(analytics() ? ["user.info.stats", "video.list"] : [])].join(","),
      }),
    async exchange(a) {
      return tokens((await call(`${API}/oauth/token/`, { platform: NAME, form: { client_key: a.clientId, client_secret: a.clientSecret, code: a.code, grant_type: "authorization_code", redirect_uri: a.redirectUri } })).data);
    },
    async refresh(a) {
      return tokens((await call(`${API}/oauth/token/`, { platform: NAME, form: { client_key: a.clientId, client_secret: a.clientSecret, grant_type: "refresh_token", refresh_token: a.refreshToken ?? "" } })).data);
    },
    async destinations(token) {
      const { user } = await api<{ user: { open_id: string; display_name?: string; avatar_url?: string } }>("/user/info/?fields=open_id,display_name,avatar_url", token);
      const who = await creator(token).catch(() => null); // fails when the account has reached its daily limit
      const name = who?.creator_nickname ?? user.display_name ?? "TikTok account";
      return [{ externalId: user.open_id, handle: who ? `@${who.creator_username}` : name, name, avatar: user.avatar_url }];
    },
  },
  settings: Settings,
  askEachTime: ["privacy"],
  choices: { privacy: async (s) => (await creator(s.token)).privacy_level_options.map((id) => ({ id, name: PRIVACY[id] ?? id })) },
  async publish(c) {
    const s = Settings.parse(c.settings);
    const shared = { privacy_level: s.privacy, disable_comment: !s.comments, brand_content_toggle: s.paidPartnership, brand_organic_toggle: s.ownBrand };
    const id = c.format === "video"
      ? await sendVideo(c, { ...shared, title: c.content.text, disable_duet: !s.duet, disable_stitch: !s.stitch, is_aigc: s.aiGenerated })
      : await c.commit("post", async () =>
          published(NAME, (await api<{ publish_id?: string }>("/post/publish/content/init/", c.token, {
            media_type: "PHOTO", post_mode: "DIRECT_POST", post_info: { ...shared, title: c.content.title, description: c.content.text, auto_add_music: true },
            source_info: { source: "PULL_FROM_URL", photo_cover_index: 0, photo_images: c.media.map((m) => m.publicUrl({ jpeg: true })) },
          }, true)).publish_id));
    const since = await c.step("checking", async () => Date.now());
    const now = await api<Status>("/post/publish/status/fetch/", c.token, { publish_id: id });
    if (now.status === "FAILED") {
      await c.forget("post"); // TikTok says nothing went live, so the person may try again
      throw new PlatformError("invalid", `TikTok refused this post${now.fail_reason ? ` (${now.fail_reason.replace(/_/g, " ")})` : ""}.`);
    }
    if (now.status !== "PUBLISH_COMPLETE") {
      if (Date.now() - since > 60 * 60_000) throw new PlatformError("uncertain", "TikTok is still working on this post after an hour. Check TikTok to see whether it went out.");
      throw new StillProcessing(15_000, c.format === "video" ? "video" : "photos");
    }
    // Only public posts that passed TikTok's review get a public ID.
    const live = now.publicaly_available_post_id?.[0];
    return live ? { externalId: String(live), ...(c.handle.startsWith("@") ? { url: `https://www.tiktok.com/${c.handle}/video/${live}` } : {}) } : { externalId: id };
  },
  async fetchMetrics(s, id) {
    if (!analytics() || !/^\d+$/.test(id)) return {};
    const { videos } = await api<{ videos?: Record<string, number>[] }>("/video/query/?fields=id,like_count,comment_count,share_count,view_count", s.token, { filters: { video_ids: [id] } });
    const n = videos?.[0];
    return n ? { impressions: n.view_count, likes: n.like_count, comments: n.comment_count, shares: n.share_count } : {};
  },
  fetchFollowers: async (s) => (analytics() ? ((await api<{ user: { follower_count?: number } }>("/user/info/?fields=follower_count", s.token)).user.follower_count ?? 0) : 0),
};
