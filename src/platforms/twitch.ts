import { PlatformError } from "@/core/errors";
import { call, inSeconds, published, query } from "./http";
import { countChars, oneLine } from "./text";
import type { Platform, Tokens } from "./types";

// https://dev.twitch.tv/docs/api/reference/chat#send-chat-message
const NAME = "Twitch";
const API = "https://api.twitch.tv/helix";
const headers = () => ({ "client-id": process.env.TWITCH_CLIENT_ID ?? "" }); // must be the app the person signed in to
const get = async <T>(path: string, token: string, params: Record<string, string> = {}) => (await call<T>(query(`${API}/${path}`, params), { platform: NAME, token, headers: headers() })).data;
const token = async (form: Record<string, string>): Promise<Tokens> => {
  const { data: d } = await call<{ access_token: string; refresh_token?: string; expires_in?: number; scope?: string[] }>("https://id.twitch.tv/oauth2/token", { platform: NAME, form });
  return { accessToken: d.access_token, refreshToken: d.refresh_token, expiresAt: inSeconds(d.expires_in), scopes: d.scope?.join(" ") };
};
type User = { id: string; login: string; display_name: string; profile_image_url?: string };

export const twitch: Platform = {
  id: "twitch",
  name: NAME,
  group: "community",
  maxText: 500,
  measure: (t) => countChars(oneLine(t)),
  formats: [{ id: "post", name: "Chat message", body: "single", media: { min: 0, max: 0, kinds: [] } }],
  mediaRules: { imageMimes: [], videoMimes: [], maxImageBytes: 0, maxVideoBytes: 0 },
  advice: [
    { text: "Only people in the chat at that moment see it, so time it for when you are live." },
    { text: "Chat scrolls away fast. One message with one point does more than three." },
  ],
  brief: `A message in the person's own Twitch chat, read by people watching the stream right now. Hard limit 500 characters, best under 200, on a single line: line breaks are lost.
Talk to the viewers directly and say one thing: what is happening, or where to go. Put the link last. Plain text, no hashtags, no Markdown.`,
  metrics: [],
  tracksFollowers: true,
  publishing: "api",
  connect: {
    type: "oauth",
    envPrefix: "TWITCH",
    usesRefreshToken: true,
    refreshBeforeMs: 30 * 60_000, // access lasts about four hours
    authorizeUrl: (a) => query("https://id.twitch.tv/oauth2/authorize", { response_type: "code", client_id: a.clientId, redirect_uri: a.redirectUri, state: a.state, scope: "user:write:chat" }),
    exchange: (a) => token({ grant_type: "authorization_code", code: a.code, client_id: a.clientId, client_secret: a.clientSecret, redirect_uri: a.redirectUri }),
    refresh: (a) => token({ grant_type: "refresh_token", refresh_token: a.refreshToken ?? "", client_id: a.clientId, client_secret: a.clientSecret }),
    destinations: async (t) => (await get<{ data: User[] }>("users", t)).data.map((u) => ({ externalId: u.id, handle: u.login, name: u.display_name, avatar: u.profile_image_url })),
  },
  publish: (c) => c.commit("post", async () => {
    const { data } = await call<{ data?: { message_id?: string; is_sent?: boolean; drop_reason?: { code?: string; message?: string } | null }[] }>(`${API}/chat/messages`, {
      platform: NAME, token: c.token, headers: headers(), commit: true, json: { broadcaster_id: c.externalId, sender_id: c.externalId, message: oneLine(c.content.text) },
    });
    const sent = data.data?.[0];
    if (sent?.is_sent === false) {
      // A moderator can still let this one through, so sending it again could show it twice.
      if (sent.drop_reason?.code === "automod_held") throw new PlatformError("uncertain", "Twitch's AutoMod is holding this message. Approve it in your chat, or delete it there and send it again.");
      throw new PlatformError("invalid", `Twitch didn't show this message: ${sent.drop_reason?.message ?? "no reason given"}`);
    }
    return { externalId: published(NAME, sent?.message_id), url: `https://www.twitch.tv/${c.handle}` };
  }),
  fetchFollowers: async (s) => (await get<{ total?: number }>("channels/followers", s.token, { broadcaster_id: s.externalId, first: "1" })).total ?? 0,
};
