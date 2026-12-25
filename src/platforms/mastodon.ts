import { AppError, PlatformError, StillProcessing } from "@/core/errors";
import { normalizeUrl } from "@/core/safe-fetch";
import { call, query } from "./http";
import { countMastodon } from "./text";
import type { Platform, PublishContext, PublishMedia } from "./types";

const NAME = "Mastodon";
const SCOPES = "read:accounts read:statuses write:media write:statuses";

type Media = { id: string; url: string | null };
type Status = { id: string; url?: string; favourites_count?: number; replies_count?: number; reblogs_count?: number; quotes_count?: number };
type Me = { id: string; username: string; display_name?: string; avatar?: string; followers_count?: number };

/** Every request goes to a server a person named, so it is always https and never a private address. */
const api = <T>(server: string, path: string, o: Omit<Parameters<typeof call>[1], "platform" | "userHost"> = {}) => call<T>(`https://${server}${path}`, { platform: NAME, userHost: true, ...o });
const me = async (server: string, token: string) => (await api<Me>(server, "/api/v1/accounts/verify_credentials", { token })).data;

/** "mastodon.social", "https://mastodon.social/@ana" and "@ana@mastodon.social" all name the same server. */
const serverOf = (s: string) => normalizeUrl(s.trim().match(/^@?[^@\s/]+@([^@\s/]+)$/)?.[1] ?? s).host.toLowerCase();

async function uploadFile(c: PublishContext, m: PublishMedia) {
  const file = await m.read(m.kind === "image" ? { maxBytes: 16_000_000 } : undefined);
  const body = new FormData();
  body.set("file", new Blob([new Uint8Array(file.data)], { type: file.mime }), m.name);
  if (m.alt) body.set("description", m.alt.slice(0, 1500));
  const { data } = await api<Media>(c.meta.server, "/api/v2/media", { token: c.token, body, timeoutMs: 120_000 });
  return { id: data.id, ready: Boolean(data.url) };
}

export const mastodon: Platform = {
  id: "mastodon",
  name: NAME,
  maxText: 500, // the usual limit; a server may allow more
  measure: countMastodon,
  formats: [
    { id: "post", name: "Post", body: "single", media: { min: 0, max: 4, kinds: ["image", "video"] } },
    { id: "thread", name: "Thread", body: "thread", media: { min: 0, max: 4, kinds: ["image", "video"] } },
  ],
  mediaRules: {
    imageMimes: ["image/jpeg", "image/png", "image/webp", "image/gif"], videoMimes: ["video/mp4", "video/quicktime"],
    maxImageBytes: 30_000_000, maxVideoBytes: 99_000_000, videoAlone: true, gifAlone: true,
  },
  advice: [
    { text: "Hashtags are how people who don't follow you find a post.", from: "https://docs.joinmastodon.org/user/posting/" },
    { text: "The home feed is in order of time, so a clever hook gains nothing. Being useful does." },
  ],
  brief: `Mastodon post. Hard limit 500 characters per post; every link counts as 23. Written for a community that dislikes marketing: honest, useful, first person. Say plainly what you made or learned and what doesn't work yet.
People find posts through hashtags, so end with 1-3 specific ones in CamelCase (#OpenSource, #SelfHosted). Format "post": put everything in text. Format "thread": 2-5 posts in parts, only when the idea needs it. Don't number the posts.`,
  metrics: ["likes", "comments", "shares"],
  tracksFollowers: true,
  publishing: "api",
  connect: {
    type: "oauth",
    envPrefix: "MASTODON",
    refreshBeforeMs: 0, // access doesn't end by itself
    perServer: {
      fields: [{ key: "server", label: "Your Mastodon server or address", placeholder: "mastodon.social", help: "The part after the second @ in your address. You sign in there next." }],
      async register({ server: typed }, redirectUri) {
        const server = serverOf(typed);
        const { data } = await api<{ client_id?: string; client_secret?: string }>(server, "/api/v1/apps", {
          json: { client_name: "WePosted", redirect_uris: redirectUri, scopes: SCOPES, website: new URL(redirectUri).origin }, timeoutMs: 15_000,
        }).catch((e) => {
          if (e instanceof PlatformError && e.kind !== "rate_limit") throw new AppError("invalid", `WePosted couldn't reach a Mastodon server at ${server}. Check the address.`);
          throw e;
        });
        if (!data.client_id || !data.client_secret) throw new AppError("invalid", `${server} doesn't look like a Mastodon server. Check the address.`);
        return { app: { clientId: data.client_id, clientSecret: data.client_secret }, meta: { server } };
      },
    },
    authorizeUrl: (a) =>
      query(`https://${a.meta.server}/oauth/authorize`, {
        response_type: "code", client_id: a.clientId, redirect_uri: a.redirectUri, scope: SCOPES, state: a.state, code_challenge: a.challenge, code_challenge_method: "S256",
      }),
    async exchange(a) {
      const { data } = await api<{ access_token: string; scope?: string }>(a.meta.server, "/oauth/token", {
        form: { grant_type: "authorization_code", code: a.code, client_id: a.clientId, client_secret: a.clientSecret, redirect_uri: a.redirectUri, code_verifier: a.verifier },
      });
      return { accessToken: data.access_token, scopes: data.scope };
    },
    async destinations(token, meta) {
      const d = await me(meta.server, token);
      const address = `${d.username}@${meta.server}`;
      return [{ externalId: address, handle: address, name: d.display_name || d.username, avatar: d.avatar }];
    },
  },
  firstComment: true,
  async publish(c) {
    const { server } = c.meta;
    const ids: string[] = [];
    for (const [i, m] of c.media.entries()) {
      const up = await c.step(`media:${i}`, () => uploadFile(c, m));
      // A file has no address until the server has finished with it.
      if (!up.ready && !(await api<Media>(server, `/api/v1/media/${up.id}`, { token: c.token })).data.url) throw new StillProcessing(5_000, m.kind);
      ids.push(up.id);
    }
    const texts = [...(c.format === "thread" ? c.content.parts : [c.content.text]), ...(c.firstComment ? [c.firstComment] : [])];
    const posts: { id: string; url?: string }[] = [];
    for (const [i, status] of texts.entries()) {
      posts.push(
        await c.commit(`post:${i}`, async () => {
          const { data } = await api<Partial<Status>>(server, "/api/v1/statuses", {
            token: c.token, commit: true, json: { status, ...(i === 0 && ids.length ? { media_ids: ids } : {}), ...(i > 0 ? { in_reply_to_id: posts[i - 1].id } : {}) },
          });
          if (!data.id) throw new PlatformError("uncertain", "Mastodon accepted the post but returned no ID. Check Mastodon to see it.");
          return { id: data.id, url: data.url };
        }),
      );
    }
    return { externalId: posts[0].id, url: posts[0].url };
  },
  async fetchMetrics(s, id) {
    const { data } = await api<Status>(s.meta.server, `/api/v1/statuses/${id}`, { token: s.token });
    return { likes: data.favourites_count, comments: data.replies_count, shares: (data.reblogs_count ?? 0) + (data.quotes_count ?? 0) };
  },
  fetchFollowers: async (s) => (await me(s.meta.server, s.token)).followers_count ?? 0,
};
