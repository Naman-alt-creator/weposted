import { container, get, insights, metaOAuth, permalink, publishContainer, waitUntilReady, type Meta } from "./meta";
import { countChars } from "./text";
import type { Platform, PublishMedia } from "./types";

const root = "https://graph.instagram.com";
const meta: Meta = { name: "Instagram", graph: `${root}/${process.env.INSTAGRAM_API_VERSION || "v27.0"}`, statusField: "status_code" };
type Me = { id: string; user_id?: string; username: string; name?: string; profile_picture_url?: string; followers_count?: number };
/** Meta's examples show /me both plain and wrapped in a data array. */
const me = async (token: string, fields: string) => {
  const d = await get<Me & { data?: Me[] }>(meta, "me", token, { fields });
  return d.data?.[0] ?? d;
};
const source = (m: PublishMedia, inCarousel: boolean): Record<string, string> =>
  m.kind === "video" ? { media_type: inCarousel ? "VIDEO" : "REELS", video_url: m.publicUrl() } : { image_url: m.publicUrl({ jpeg: true }), ...(m.alt ? { alt_text: m.alt.slice(0, 1000) } : {}) };

export const instagram: Platform = {
  id: "instagram",
  name: "Instagram",
  maxText: 2200,
  measure: countChars,
  maxHashtags: 30,
  maxMentions: 20,
  formats: [
    { id: "image", name: "Image post", body: "single", media: { min: 1, max: 1, kinds: ["image"] } },
    { id: "carousel", name: "Carousel", body: "outline", media: { min: 2, max: 20, kinds: ["image", "video"] } },
    { id: "reel", name: "Reel", body: "outline", media: { min: 1, max: 1, kinds: ["video"] } },
  ],
  mediaRules: {
    // Other image types are converted to JPEG, the only one Instagram accepts.
    imageMimes: ["image/jpeg", "image/png", "image/webp"], videoMimes: ["video/mp4", "video/quicktime"],
    maxImageBytes: 30_000_000, maxVideoBytes: 300_000_000, videoMs: [3000, 15 * 60_000], aspect: [0.8, 1.91],
  },
  needsPublicMedia: true,
  advice: [
    { text: "In Explore, likes, saves and shares matter most. Make something people want to keep or send to a friend.", from: "https://about.instagram.com/blog/announcements/instagram-ranking-explained" },
    { text: "Keywords and hashtags that fit the subject help Instagram understand who the post is for.", from: "https://creators.instagram.com/meta-creator-boost/how-instagram-decides-who-sees-your-content/" },
    { text: "For reels, watch time and skips count, so the point has to be clear at once.", from: "https://creators.instagram.com/meta-creator-boost/how-instagram-decides-who-sees-your-content/" },
  ],
  brief: `Instagram caption. The first line (under 125 characters) must hook before "more". Warm, visual, personal. 50-150 words with short lines and line breaks.
End with a simple call to action such as save, share or comment. Links in captions can't be clicked, so say "link in bio" instead of writing a URL. 3-5 specific hashtags at the end.
Format "carousel": parts hold the short copy for each slide (5-8 slides, under 25 words each, the first a bold hook, the last a call to action); text is the caption.
Format "reel": parts hold the scenes of a 20-40 second script; text is the caption. Format "image": leave parts empty.
Choose carousel when the original has steps, a list or several points; image for one strong message.`,
  metrics: ["impressions", "reach", "likes", "comments", "shares", "saves"],
  tracksFollowers: true,
  publishing: "api",
  connect: metaOAuth({
    meta, root, envPrefix: "INSTAGRAM", grant: "ig",
    authorize: "https://www.instagram.com/oauth/authorize", tokenUrl: "https://api.instagram.com/oauth/access_token",
    scopes: ["instagram_business_basic", "instagram_business_content_publish", "instagram_business_manage_insights"],
    async profile(token) {
      const d = await me(token, "user_id,username,name,profile_picture_url");
      return { externalId: String(d.user_id ?? d.id), handle: d.username, name: d.name ?? d.username, avatar: d.profile_picture_url };
    },
  }),
  async publish(c) {
    const path = `${c.externalId}/media`;
    let creation: string;
    if (c.media.length === 1) {
      creation = await container(meta, c, "container", path, { ...source(c.media[0], false), caption: c.content.text });
    } else {
      const children: string[] = [];
      for (const [i, m] of c.media.entries()) children.push(await container(meta, c, `item:${i}`, path, { ...source(m, true), is_carousel_item: "true" }));
      for (const id of children) await waitUntilReady(meta, c, id);
      creation = await container(meta, c, "container", path, { media_type: "CAROUSEL", children: children.join(","), caption: c.content.text });
    }
    await waitUntilReady(meta, c, creation);
    const externalId = await publishContainer(meta, c, "post", `${c.externalId}/media_publish`, creation);
    return { externalId, url: await permalink(meta, c, externalId) };
  },
  fetchMetrics: (s, id) => insights(meta, s.token, id, { views: "impressions", reach: "reach", likes: "likes", comments: "comments", shares: "shares", saved: "saves" }),
  fetchFollowers: async (s) => Number((await me(s.token, "username,followers_count")).followers_count ?? 0),
};
