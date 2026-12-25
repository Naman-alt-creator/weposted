import { AppError, PlatformError } from "@/core/errors";
import { firstLink } from "./blog";
import { call, inSeconds, published, query } from "./http";
import { get, post, type Meta } from "./meta";
import { countChars } from "./text";
import type { MetricValues, Platform } from "./types";

// https://developers.facebook.com/docs/pages-api
const VERSION = process.env.FACEBOOK_API_VERSION || "v27.0";
const meta: Meta = { name: "Facebook", graph: `https://graph.facebook.com/${VERSION}`, statusField: "status" };
const SCOPES = ["pages_show_list", "pages_manage_posts", "pages_read_engagement", "pages_manage_engagement", "read_insights"];
type Page = { id: string; name: string; username?: string; access_token?: string; tasks?: string[]; picture?: { data?: { url?: string } } };
type Counts = { reactions?: { summary?: { total_count?: number } }; likes?: { summary?: { total_count?: number } }; comments?: { summary?: { total_count?: number } }; shares?: { count?: number } };

export const facebook: Platform = {
  id: "facebook",
  name: "Facebook Pages",
  maxText: 63_206,
  measure: countChars,
  formats: [
    { id: "post", name: "Post", body: "single", media: { min: 0, max: 10, kinds: ["image"] } },
    { id: "video", name: "Video", body: "single", media: { min: 1, max: 1, kinds: ["video"] } },
  ],
  mediaRules: { imageMimes: ["image/jpeg", "image/png", "image/webp"], videoMimes: ["video/mp4", "video/quicktime"], maxImageBytes: 10_000_000, maxVideoBytes: 1_000_000_000, videoMs: [1000, 4 * 3600_000] },
  needsPublicMedia: true,
  advice: [
    { text: "Facebook favours original posts and shows less of copied ones. Use your own words and your own pictures.", from: "https://about.fb.com/news/2026/03/rewarding-original-creators-on-facebook/" },
    { text: "Write for someone who doesn't know your trade: no jargon, and the point first." },
  ],
  brief: `A post on a business's Facebook Page. 40-120 words, friendly and plain, for customers and local or casual readers rather than specialists.
Put the point in the first two lines, before "See more". Explain technical words or leave them out. One question or one clear next step at the end. A link in the text shows a preview when no picture is attached. 0-2 hashtags. No Markdown.`,
  metrics: ["impressions", "reach", "likes", "comments", "shares", "clicks"],
  tracksFollowers: true,
  publishing: "api",
  connect: {
    type: "oauth",
    envPrefix: "FACEBOOK",
    refreshBeforeMs: 0, // a Page's own access has no end date
    authorizeUrl: (a) => query(`https://www.facebook.com/${VERSION}/dialog/oauth`, { client_id: a.clientId, redirect_uri: a.redirectUri, state: a.state, response_type: "code", scope: SCOPES.join(",") }),
    async exchange(a) {
      const swap = async (params: Record<string, string>) =>
        (await call<{ access_token: string; expires_in?: number }>(`${meta.graph}/oauth/access_token`, { platform: meta.name, form: { client_id: a.clientId, client_secret: a.clientSecret, ...params } })).data;
      const short = await swap({ redirect_uri: a.redirectUri, code: a.code });
      // Pages only get lasting access from a long-lived sign-in.
      const long = await swap({ grant_type: "fb_exchange_token", fb_exchange_token: short.access_token });
      return { accessToken: long.access_token, expiresAt: inSeconds(long.expires_in), scopes: SCOPES.join(" ") };
    },
    async destinations(token) {
      const { data = [] } = await get<{ data?: Page[] }>(meta, "me/accounts", token, { fields: "id,name,username,access_token,tasks,picture{url}", limit: "100" });
      const mine = data.filter((p) => p.access_token && (!p.tasks || p.tasks.includes("CREATE_CONTENT")));
      if (!mine.length) throw new AppError("invalid", "WePosted found no Facebook Page you can post to. Connect again and tick the Page on Facebook's screen. Personal profiles can't be used.");
      return mine.map((p) => ({ externalId: p.id, handle: p.name, name: p.username ? `facebook.com/${p.username}` : "Facebook Page", avatar: p.picture?.data?.url, accessToken: p.access_token }));
    },
  },
  firstComment: true,
  async publish(c) {
    const { text } = c.content;
    let externalId: string;
    if (c.format === "video") {
      externalId = await c.commit("post", async () =>
        published(meta.name, (await post(meta, `${c.externalId}/videos`, c.token, { file_url: c.media[0].publicUrl(), description: text, ...(c.content.title ? { title: c.content.title.slice(0, 255) } : {}) }, true)).id));
    } else {
      const photos: string[] = [];
      for (const [i, m] of c.media.entries()) {
        photos.push(await c.step(`photo:${i}`, async () => {
          const { id } = await post(meta, `${c.externalId}/photos`, c.token, { url: m.publicUrl({ jpeg: m.mime === "image/webp" }), published: "false", ...(m.alt ? { alt_text_custom: m.alt.slice(0, 1000) } : {}) });
          if (!id) throw new PlatformError("temporary", "Facebook returned no photo ID.");
          return String(id);
        }));
      }
      const link = photos.length ? undefined : firstLink(text);
      externalId = await c.commit("post", async () =>
        published(meta.name, (await post(meta, `${c.externalId}/feed`, c.token, {
          message: text, ...(link ? { link } : {}), ...Object.fromEntries(photos.map((id, i) => [`attached_media[${i}]`, JSON.stringify({ media_fbid: id })])),
        }, true)).id));
    }
    if (c.firstComment) await c.commit("comment", async () => (await post(meta, `${externalId}/comments`, c.token, { message: c.firstComment! }, true)).id ?? "");
    return { externalId, url: `https://www.facebook.com/${externalId}` };
  },
  async fetchMetrics(s, id) {
    const video = !id.includes("_");
    const n = await get<Counts>(meta, id, s.token, { fields: `${video ? "likes" : "shares,reactions"}.summary(true).limit(0),comments.summary(true).limit(0)` });
    const out: MetricValues = { likes: (n.reactions ?? n.likes)?.summary?.total_count, comments: n.comments?.summary?.total_count, shares: n.shares?.count };
    if (video) return out;
    const names: Record<string, keyof MetricValues> = { post_media_view: "impressions", post_total_media_view_unique: "reach", post_clicks: "clicks" };
    // Small Pages get no insights at all. The counts above still count.
    const { data } = await get<{ data?: { name: string; values?: { value?: unknown }[] }[] }>(meta, `${id}/insights`, s.token, { metric: Object.keys(names).join(",") })
      .catch((e) => { if (e instanceof PlatformError && e.kind === "invalid") return { data: [] }; throw e; });
    for (const row of data ?? []) { const v = row.values?.[0]?.value; if (names[row.name] && typeof v === "number") out[names[row.name]] = v; }
    return out;
  },
  fetchFollowers: async (s) => (await get<{ followers_count?: number }>(meta, s.externalId, s.token, { fields: "followers_count" })).followers_count ?? 0,
};
