import { z } from "zod";
import { PlatformError } from "@/core/errors";
import { googleOAuth } from "./google";
import { call, published, query } from "./http";
import { countChars } from "./text";
import type { Platform } from "./types";

// https://developers.google.com/youtube/v3
const NAME = "YouTube";
const API = "https://www.googleapis.com/youtube/v3";
type Channel = { id: string; snippet: { title: string; customUrl?: string; thumbnails?: { default?: { url: string } } }; statistics?: { subscriberCount?: string } };
const channels = async (token: string) => (await call<{ items?: Channel[] }>(query(`${API}/channels`, { part: "snippet,statistics", mine: "true" }), { platform: NAME, token })).data.items ?? [];
const plain = (t: string) => t.replace(/</g, "‹").replace(/>/g, "›"); // YouTube refuses angle brackets

export const youtube: Platform = {
  id: "youtube",
  name: "YouTube Shorts",
  maxText: 5000,
  measure: countChars,
  maxTitle: 100,
  formats: [{ id: "short", name: "Short", body: "outline", media: { min: 1, max: 1, kinds: ["video"] } }],
  titleRequired: ["short"],
  mediaRules: { imageMimes: [], videoMimes: ["video/mp4", "video/quicktime"], maxImageBytes: 0, maxVideoBytes: 500_000_000, videoMs: [1000, 3 * 60_000] },
  advice: [
    { text: "The title, description and first picture should show what the video really is.", from: "https://support.google.com/youtube/answer/11908409" },
    { text: "Up to three hashtags from the description appear by the title, so choose ones that say something.", from: "https://support.google.com/youtube/answer/6390658" },
  ],
  brief: `A YouTube Short: a vertical video of up to 3 minutes, best at 20-45 seconds. Title: under 60 characters, says what the viewer sees or learns, no clickbait.
parts hold the scenes of the script, one each: what is on screen and what is said. The first shows the result or the problem within 2 seconds.
text is the description: 1-3 plain sentences with the link if there is one, then at most 3 hashtags. Don't use < or >.`,
  metrics: ["impressions", "likes", "comments"],
  tracksFollowers: true,
  publishing: "api",
  connect: googleOAuth({
    name: NAME, envPrefix: "YOUTUBE", scopes: ["https://www.googleapis.com/auth/youtube.upload", "https://www.googleapis.com/auth/youtube.readonly"],
    destinations: async (token) => (await channels(token)).map((c) => ({ externalId: c.id, handle: c.snippet.customUrl ?? c.snippet.title, name: c.snippet.title, avatar: c.snippet.thumbnails?.default?.url })),
  }),
  settings: z.object({
    madeForKids: z.enum(["no", "yes"]).meta({ title: "Made for children?", description: "The law asks you to say. Most business videos are not." }),
    visibility: z.enum(["public", "unlisted", "private"]).default("public").meta({ title: "Who can watch" }),
  }),
  async publish(c) {
    const [video] = c.media;
    const upload = await c.step("session", async () => {
      const { headers } = await call(`https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status`, {
        platform: NAME, token: c.token, headers: { "x-upload-content-length": String(video.bytes), "x-upload-content-type": video.mime },
        json: { snippet: { title: plain(c.content.title), description: plain(c.content.text) }, status: { privacyStatus: c.settings.visibility, selfDeclaredMadeForKids: c.settings.madeForKids === "yes" } },
      });
      const at = headers.get("location");
      if (!at) throw new PlatformError("temporary", "YouTube didn't open an upload.");
      return at;
    });
    const { data: file } = await video.read();
    const externalId = await c.commit("post", async () => {
      const { data } = await call<{ id?: string }>(upload, { platform: NAME, method: "PUT", token: c.token, headers: { "content-type": video.mime }, body: new Uint8Array(file), commit: true, timeoutMs: 280_000 });
      return published(NAME, data.id);
    });
    return { externalId, url: `https://www.youtube.com/shorts/${externalId}` };
  },
  async fetchMetrics(s, id) {
    const { data } = await call<{ items?: { statistics: Record<string, string> }[] }>(query(`${API}/videos`, { part: "statistics", id }), { platform: NAME, token: s.token });
    const n = data.items?.[0]?.statistics;
    const read = (v?: string) => (v === undefined ? undefined : Number(v)); // hidden counts are left out
    return { impressions: read(n?.viewCount), likes: read(n?.likeCount), comments: read(n?.commentCount) };
  },
  fetchFollowers: async (s) => Number((await channels(s.token)).find((c) => c.id === s.externalId)?.statistics?.subscriberCount ?? 0),
};
