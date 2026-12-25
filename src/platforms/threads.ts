import { container, get, insights, metaOAuth, permalink, publishContainer, waitUntilReady, type Meta } from "./meta";
import { countThreads } from "./text";
import type { Platform, PublishMedia } from "./types";

const root = "https://graph.threads.com";
const meta: Meta = { name: "Threads", graph: `${root}/v1.0`, statusField: "status" };
const source = (m: PublishMedia): Record<string, string> =>
  m.kind === "video" ? { media_type: "VIDEO", video_url: m.publicUrl() } : { media_type: "IMAGE", image_url: m.publicUrl({ jpeg: true }) };

export const threads: Platform = {
  id: "threads",
  name: "Threads",
  maxText: 500,
  measure: countThreads,
  maxLinks: 5,
  formats: [
    { id: "post", name: "Post", body: "single", media: { min: 0, max: 20, kinds: ["image", "video"] } },
    { id: "thread", name: "Thread", body: "thread", media: { min: 0, max: 20, kinds: ["image", "video"] } },
  ],
  mediaRules: {
    imageMimes: ["image/jpeg", "image/png", "image/webp"], videoMimes: ["video/mp4", "video/quicktime"],
    maxImageBytes: 30_000_000, maxVideoBytes: 1_000_000_000, videoMs: [1, 5 * 60_000], aspect: [0.1, 10],
  },
  needsPublicMedia: true,
  advice: [
    { text: "Share your own opinion or experience. Meta names it first among the things that help a post find its audience.", from: "https://about.fb.com/news/2026/12/how-to-make-your-posts-go-further-on-threads/" },
    { text: "Be specific. A post that a small, interested group answers early can be shown more widely.", from: "https://about.fb.com/news/2026/12/how-to-make-your-posts-go-further-on-threads/" },
    { text: "Use one topic tag that fits, and write about a subject while people are talking about it.", from: "https://about.fb.com/news/2026/12/how-to-make-your-posts-go-further-on-threads/" },
  ],
  brief: `Threads post. Hard limit 500 characters. Conversational and unpolished, like talking to people you know: an observation, a small story or an honest question that invites replies.
No corporate tone, no hashtag lists (one topic tag at most). Format "post": everything in text, usually under 300 characters.
Format "thread": 2-5 posts in parts, only when the idea really needs it.`,
  metrics: ["impressions", "likes", "comments", "shares"],
  tracksFollowers: true,
  publishing: "api",
  connect: metaOAuth({
    meta, root, envPrefix: "THREADS", grant: "th",
    authorize: "https://threads.com/oauth/authorize", tokenUrl: `${root}/oauth/access_token`,
    scopes: ["threads_basic", "threads_content_publish", "threads_manage_replies", "threads_manage_insights"],
    async profile(token) {
      const d = await get<{ id: string; username: string; name?: string; threads_profile_picture_url?: string }>(meta, "me", token, { fields: "id,username,name,threads_profile_picture_url" });
      return { externalId: String(d.id), handle: d.username, name: d.name ?? d.username, avatar: d.threads_profile_picture_url };
    },
  }),
  firstComment: true,
  async publish(c) {
    const path = `${c.externalId}/threads`;
    const texts = [...(c.format === "thread" ? c.content.parts : [c.content.text]), ...(c.firstComment ? [c.firstComment] : [])];
    const ids: string[] = [];
    for (const [i, text] of texts.entries()) {
      const base: Record<string, string> = { ...(text ? { text } : {}), ...(i > 0 ? { reply_to_id: ids[i - 1] } : {}) };
      const media = i === 0 ? c.media : [];
      let creation: string;
      if (media.length > 1) {
        const children: string[] = [];
        for (const [j, m] of media.entries()) children.push(await container(meta, c, `item:${j}`, path, { ...source(m), is_carousel_item: "true" }));
        for (const id of children) await waitUntilReady(meta, c, id);
        creation = await container(meta, c, `container:${i}`, path, { ...base, media_type: "CAROUSEL", children: children.join(",") });
      } else {
        creation = await container(meta, c, `container:${i}`, path, { ...base, ...(media[0] ? source(media[0]) : { media_type: "TEXT" }) });
      }
      await waitUntilReady(meta, c, creation);
      ids.push(await publishContainer(meta, c, `post:${i}`, `${c.externalId}/threads_publish`, creation));
    }
    return { externalId: ids[0], url: await permalink(meta, c, ids[0]) };
  },
  fetchMetrics: (s, id) => insights(meta, s.token, id, { views: "impressions", likes: "likes", replies: "comments", reposts: "shares", quotes: "shares", shares: "shares" }),
  async fetchFollowers(s) {
    const { data } = await get<{ data?: { total_value?: { value?: number } }[] }>(meta, `${s.externalId}/threads_insights`, s.token, { metric: "followers_count" });
    return data?.[0]?.total_value?.value ?? 0;
  },
};
