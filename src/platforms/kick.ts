import { PlatformError } from "@/core/errors";
import { call, inSeconds, published, query } from "./http";
import { countGraphemes, oneLine } from "./text";
import type { Platform, Tokens } from "./types";

// https://docs.kick.com/apis/chat
const NAME = "Kick";
const API = "https://api.kick.com/public/v1";
const get = async <T>(path: string, token: string) => (await call<{ data: T[] }>(`${API}/${path}`, { platform: NAME, token })).data.data?.[0];
const token = async (form: Record<string, string>): Promise<Tokens> => {
  const { data: d } = await call("https://id.kick.com/oauth/token", { platform: NAME, form });
  return { accessToken: String(d.access_token), refreshToken: d.refresh_token as string | undefined, expiresAt: inSeconds(d.expires_in), scopes: d.scope as string | undefined };
};

export const kick: Platform = {
  id: "kick",
  name: NAME,
  group: "community",
  maxText: 500,
  measure: (t) => countGraphemes(oneLine(t)),
  formats: [{ id: "post", name: "Chat message", body: "single", media: { min: 0, max: 0, kinds: [] } }],
  mediaRules: { imageMimes: [], videoMimes: [], maxImageBytes: 0, maxVideoBytes: 0 },
  advice: [
    { text: "Only people in the chat at that moment see it, so time it for when you are live." },
    { text: "Say it the way you would say it out loud on stream." },
  ],
  brief: `A message in the person's own Kick chat, read by people watching the stream right now. Hard limit 500 characters, best under 200, on a single line: line breaks are lost.
Casual and quick, one point only, with the link last. Plain text, no hashtags, no Markdown.`,
  metrics: [],
  tracksFollowers: false,
  publishing: "api",
  connect: {
    type: "oauth",
    envPrefix: "KICK",
    usesRefreshToken: true,
    refreshBeforeMs: 15 * 60_000,
    authorizeUrl: (a) => query("https://id.kick.com/oauth/authorize", { response_type: "code", client_id: a.clientId, redirect_uri: a.redirectUri, state: a.state, scope: "user:read channel:read chat:write", code_challenge: a.challenge, code_challenge_method: "S256" }),
    exchange: (a) => token({ grant_type: "authorization_code", code: a.code, client_id: a.clientId, client_secret: a.clientSecret, redirect_uri: a.redirectUri, code_verifier: a.verifier }),
    refresh: (a) => token({ grant_type: "refresh_token", refresh_token: a.refreshToken ?? "", client_id: a.clientId, client_secret: a.clientSecret }),
    async destinations(t) {
      const user = await get<{ user_id: number; name: string; profile_picture?: string }>("users", t);
      const channel = await get<{ slug?: string }>("channels", t);
      return user ? [{ externalId: String(user.user_id), handle: channel?.slug || user.name, name: user.name, avatar: user.profile_picture }] : [];
    },
  },
  publish: (c) => c.commit("post", async () => {
    const { data } = await call<{ data?: { is_sent?: boolean; message_id?: string } }>(`${API}/chat`, {
      platform: NAME, token: c.token, commit: true, json: { broadcaster_user_id: Number(c.externalId), type: "user", content: oneLine(c.content.text) },
    });
    if (data.data?.is_sent === false) throw new PlatformError("invalid", "Kick didn't show this message. Your chat's settings may have stopped it.");
    return { externalId: published(NAME, data.data?.message_id), url: `https://kick.com/${c.handle}` };
  }),
};
