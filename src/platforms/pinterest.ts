import { z } from "zod";
import { PlatformError, StillProcessing } from "@/core/errors";
import { firstLink } from "./blog";
import { call, fileOf, inSeconds, published, query } from "./http";
import { countChars } from "./text";
import type { MetricValues, OAuthApp, Platform, PublishContext, Tokens } from "./types";

// https://developers.pinterest.com/docs/api/v5
const NAME = "Pinterest";
const API = "https://api.pinterest.com/v5";
const api = <T>(path: string, token: string, o: Omit<Parameters<typeof call>[1], "platform" | "token"> = {}) => call<T>(`${API}${path}`, { platform: NAME, token, ...o }).then((r) => r.data);
const tokens = (d: Record<string, unknown>): Tokens => ({ accessToken: String(d.access_token), refreshToken: d.refresh_token as string | undefined, expiresAt: inSeconds(d.expires_in), scopes: d.scope as string | undefined });
const swap = async (a: OAuthApp, form: Record<string, string>) =>
  tokens((await call(`${API}/oauth/token`, { platform: NAME, headers: { authorization: `Basic ${Buffer.from(`${a.clientId}:${a.clientSecret}`).toString("base64")}` }, form: { ...form, continuous_refresh: "true" } })).data);
type User = { id?: string; username: string; business_name?: string; profile_image?: string; follower_count?: number };
const me = (token: string) => api<User>("/user_account", token);
const day = (ago: number) => new Date(Date.now() - ago * 86400_000).toISOString().slice(0, 10);

async function videoSource(c: PublishContext) {
  const [video] = c.media;
  const id = await c.step("video", async () => {
    const up = await api<{ media_id: string; upload_url: string; upload_parameters: Record<string, string> }>("/media", c.token, { json: { media_type: "video" } });
    const f = await fileOf(video);
    const body = new FormData();
    for (const [k, v] of Object.entries(up.upload_parameters)) body.set(k, v);
    body.set("file", f.blob, f.name); // storage ignores anything after the file
    await call(up.upload_url, { platform: NAME, body, timeoutMs: 280_000 });
    return up.media_id;
  });
  const { status } = await api<{ status: string }>(`/media/${id}`, c.token);
  if (status === "failed") throw new PlatformError("invalid", "Pinterest could not process this video.");
  if (status !== "succeeded") throw new StillProcessing(10_000, "video");
  return { source_type: "video_id", media_id: id, cover_image_key_frame_time: 1 };
}

async function imageSource(c: PublishContext) {
  const items = await Promise.all(c.media.map(async (m) => {
    const { data, mime } = await m.read({ maxBytes: 8_000_000, jpeg: m.mime === "image/webp" });
    return { content_type: mime, data: data.toString("base64") };
  }));
  return items.length === 1 ? { source_type: "image_base64", ...items[0] } : { source_type: "multiple_image_base64", items };
}

export const pinterest: Platform = {
  id: "pinterest", pictures: "tall",
  name: NAME,
  maxText: 800,
  measure: countChars,
  maxTitle: 100,
  formats: [
    { id: "pin", name: "Pin", body: "single", media: { min: 1, max: 1, kinds: ["image", "video"] } },
    { id: "carousel", name: "Carousel", body: "outline", media: { min: 2, max: 5, kinds: ["image"] } },
  ],
  titleRequired: ["pin", "carousel"],
  mediaRules: { imageMimes: ["image/jpeg", "image/png", "image/webp"], videoMimes: ["video/mp4", "video/quicktime"], maxImageBytes: 20_000_000, maxVideoBytes: 500_000_000, videoMs: [4000, 15 * 60_000] },
  advice: [
    { text: "Use a vertical picture, two parts wide to three parts high.", from: "https://business.pinterest.com/creative-best-practices/" },
    { text: "Useful Pins do well: show how something is done or what it leads to.", from: "https://business.pinterest.com/creative-best-practices/" },
  ],
  brief: `A Pinterest Pin, found through search for months after it is posted. Title: under 60 characters, the words someone would type to find this. Text: 2-3 plain sentences under 300 characters that say what the picture shows and how it helps, using those same words naturally. No hashtags and no emoji.
If the original has a link, leave it in the text: it becomes the Pin's link. Format "carousel": parts hold the few words on each of 2-5 pictures.`,
  metrics: ["impressions", "clicks", "saves", "likes", "comments"],
  tracksFollowers: true,
  publishing: "api",
  connect: {
    type: "oauth",
    envPrefix: "PINTEREST",
    usesRefreshToken: true,
    refreshBeforeMs: 7 * 86400_000, // access lasts 30 days
    authorizeUrl: (a) => query("https://www.pinterest.com/oauth/", { client_id: a.clientId, redirect_uri: a.redirectUri, response_type: "code", scope: "boards:read,boards:write,pins:read,pins:write,user_accounts:read", state: a.state }),
    exchange: (a) => swap(a, { grant_type: "authorization_code", code: a.code, redirect_uri: a.redirectUri }),
    refresh: (a) => swap(a, { grant_type: "refresh_token", refresh_token: a.refreshToken ?? "" }),
    async destinations(token) {
      const u = await me(token);
      return [{ externalId: u.id ?? u.username, handle: u.username, name: u.business_name || u.username, avatar: u.profile_image }];
    },
  },
  settings: z.object({ board: z.string().min(1).meta({ title: "Board" }) }),
  choices: { board: async (s) => (await api<{ items: { id: string; name: string }[] }>("/boards?page_size=250", s.token)).items.map((b) => ({ id: b.id, name: b.name })) },
  async publish(c) {
    const media_source = c.media[0].kind === "video" ? await videoSource(c) : await imageSource(c);
    const link = firstLink(c.content.text);
    const externalId = await c.commit("post", async () => {
      const made = await api<{ id?: string }>("/pins", c.token, {
        commit: true, timeoutMs: 120_000,
        json: {
          board_id: c.settings.board, title: c.content.title, description: c.content.text, media_source,
          ...(link && link.length <= 2048 ? { link } : {}), ...(c.media[0].alt ? { alt_text: c.media[0].alt.slice(0, 500) } : {}),
        },
      });
      return published(NAME, made.id);
    });
    return { externalId, url: `https://www.pinterest.com/pin/${externalId}/` };
  },
  async fetchMetrics(s, id) {
    const names: Record<string, keyof MetricValues> = { IMPRESSION: "impressions", OUTBOUND_CLICK: "clicks", SAVE: "saves", TOTAL_REACTIONS: "likes", TOTAL_COMMENTS: "comments" };
    type Numbers = { summary_metrics?: Record<string, number>; lifetime_metrics?: Record<string, number> };
    const data = await api<Record<string, Numbers>>(`/pins/${id}/analytics?start_date=${day(89)}&end_date=${day(0)}&metric_types=${Object.keys(names).join(",")}`, s.token);
    const all = { ...data.all?.summary_metrics, ...data.all?.lifetime_metrics };
    return Object.fromEntries(Object.entries(names).flatMap(([theirs, ours]) => (typeof all[theirs] === "number" ? [[ours, all[theirs]]] : [])));
  },
  fetchFollowers: async (s) => (await me(s.token)).follower_count ?? 0,
};
