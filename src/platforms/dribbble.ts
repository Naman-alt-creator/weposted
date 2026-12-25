import sharp from "sharp";
import { AppError, PlatformError } from "@/core/errors";
import { splitTags } from "./blog";
import { call, query } from "./http";
import { countChars } from "./text";
import type { Platform } from "./types";

// https://developer.dribbble.com/v2
const NAME = "Dribbble";
const API = "https://api.dribbble.com/v2";
type User = { id: number; login: string; name?: string; avatar_url?: string; followers_count?: number; can_upload_shot?: boolean };
const me = async (token: string) => (await call<User>(`${API}/user`, { platform: NAME, token })).data;

export const dribbble: Platform = {
  id: "dribbble",
  name: NAME,
  maxText: 2000,
  measure: countChars,
  maxTitle: 80,
  formats: [{ id: "shot", name: "Shot", body: "single", media: { min: 1, max: 1, kinds: ["image"] } }],
  titleRequired: ["shot"],
  mediaRules: { imageMimes: ["image/jpeg", "image/png", "image/webp"], videoMimes: [], maxImageBytes: 30_000_000, maxVideoBytes: 0, aspect: [4 / 3, 4 / 3] },
  advice: [
    { text: "The picture is judged first. Words explain the choice behind it." },
    { text: "Tags name what is in the picture: the kind of screen, the style, the tool." },
  ],
  brief: `The title and description of a Dribbble shot, one picture of design work seen by designers. Title: 2-6 words naming what is shown.
Text: 1-3 sentences on the design problem and the choice made, not on the product's benefits. End with one line of 3-8 lowercase hashtags such as #dashboard #typography. They become the shot's tags.`,
  metrics: [], // Dribbble doesn't share numbers with apps
  tracksFollowers: true,
  publishing: "api",
  connect: {
    type: "oauth",
    envPrefix: "DRIBBBLE",
    refreshBeforeMs: 0, // access doesn't end by itself
    authorizeUrl: (a) => query("https://dribbble.com/oauth/authorize", { client_id: a.clientId, redirect_uri: a.redirectUri, scope: "public upload", state: a.state }),
    async exchange(a) {
      const { data } = await call("https://dribbble.com/oauth/token", { platform: NAME, form: { client_id: a.clientId, client_secret: a.clientSecret, code: a.code, redirect_uri: a.redirectUri } });
      return { accessToken: String(data.access_token), scopes: data.scope as string | undefined };
    },
    async destinations(token) {
      const u = await me(token);
      if (u.can_upload_shot === false) throw new AppError("invalid", "Dribbble doesn't let this account upload shots yet. Check your account there first.");
      return [{ externalId: String(u.id), handle: u.login, name: u.name || u.login, avatar: u.avatar_url }];
    },
  },
  async publish(c) {
    const { text, tags } = splitTags(c.content.text, 12);
    const { data } = await c.media[0].read();
    // Dribbble takes exactly these two sizes. The shape was checked before, so nothing is cropped away.
    const [width, height] = (c.media[0].width ?? 0) >= 800 ? [800, 600] : [400, 300];
    const image = await sharp(data).rotate().resize(width, height, { fit: "cover" }).png().toBuffer();
    const body = new FormData();
    body.set("image", new Blob([new Uint8Array(image)], { type: "image/png" }), "shot.png");
    body.set("title", c.content.title);
    if (text) body.set("description", text);
    for (const t of tags) body.append("tags[]", t);
    const externalId = await c.commit("post", async () => {
      const { headers } = await call(`${API}/shots`, { platform: NAME, token: c.token, body, commit: true, timeoutMs: 120_000 });
      const id = headers.get("location")?.match(/\/shots\/(\d+)/)?.[1];
      if (!id) throw new PlatformError("uncertain", "Dribbble accepted the shot but didn't say where it is. Check your profile there.");
      return id;
    });
    return { externalId, url: `https://dribbble.com/shots/${externalId}` };
  },
  fetchFollowers: async (s) => (await me(s.token)).followers_count ?? 0,
};
