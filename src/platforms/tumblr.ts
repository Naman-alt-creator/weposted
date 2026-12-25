import { splitTags } from "./blog";
import { call, fileOf, inSeconds, published, query } from "./http";
import { countChars } from "./text";
import type { Platform, Tokens } from "./types";

// https://www.tumblr.com/docs/en/api/v2
const NAME = "Tumblr";
const API = "https://api.tumblr.com/v2";
const tokens = (d: Record<string, unknown>): Tokens => ({ accessToken: String(d.access_token), refreshToken: d.refresh_token as string | undefined, expiresAt: inSeconds(d.expires_in), scopes: d.scope as string | undefined });
type Blog = { uuid?: string; name: string; title?: string; url?: string; followers?: number };
const blogs = async (token: string) => (await call<{ response: { user: { blogs: Blog[] } } }>(`${API}/user/info`, { platform: NAME, token })).data.response.user.blogs;
const BLOCK = 4096;

/** One block for each paragraph, as Tumblr's own editor makes them. */
const blocks = (text: string) => text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
  .flatMap((p) => { const chars = [...p]; return Array.from({ length: Math.ceil(chars.length / BLOCK) }, (_, i) => ({ type: "text", text: chars.slice(i * BLOCK, (i + 1) * BLOCK).join("") })); });

export const tumblr: Platform = {
  id: "tumblr",
  name: NAME,
  maxText: 20_000,
  measure: countChars,
  formats: [{ id: "post", name: "Post", body: "single", media: { min: 0, max: 10, kinds: ["image", "video"] } }],
  mediaRules: { imageMimes: ["image/jpeg", "image/png", "image/gif", "image/webp"], videoMimes: ["video/mp4", "video/quicktime"], maxImageBytes: 20_000_000, maxVideoBytes: 100_000_000, videoAlone: true },
  advice: [
    { text: "Tags are how posts are found, and readers enjoy a tag with some personality." },
    { text: "Posts travel when people reblog them with a comment, so leave something to add to." },
  ],
  brief: `A Tumblr post, read by people who enjoy personality and dislike brands that try too hard. 30-150 words, first person, dry or curious rather than cheerful. Plain text, no Markdown.
End with one line of 3-8 hashtags, which can be longer than one word written together. They become the post's tags and leave the text.`,
  metrics: ["likes", "comments", "shares"],
  tracksFollowers: true,
  publishing: "api",
  connect: {
    type: "oauth",
    envPrefix: "TUMBLR",
    usesRefreshToken: true,
    refreshBeforeMs: 10 * 60_000, // access lasts about 40 minutes
    authorizeUrl: (a) => query("https://www.tumblr.com/oauth2/authorize", { response_type: "code", client_id: a.clientId, redirect_uri: a.redirectUri, state: a.state, scope: "basic write offline_access" }),
    async exchange(a) {
      return tokens((await call(`${API}/oauth2/token`, { platform: NAME, form: { grant_type: "authorization_code", code: a.code, client_id: a.clientId, client_secret: a.clientSecret, redirect_uri: a.redirectUri } })).data);
    },
    async refresh(a) {
      return tokens((await call(`${API}/oauth2/token`, { platform: NAME, form: { grant_type: "refresh_token", refresh_token: a.refreshToken ?? "", client_id: a.clientId, client_secret: a.clientSecret } })).data);
    },
    destinations: async (token) => (await blogs(token)).map((b) => ({ externalId: b.uuid ?? b.name, handle: b.name, name: b.title || b.name, avatar: `${API}/blog/${b.name}.tumblr.com/avatar/64` })),
  },
  async publish(c) {
    const { text, tags } = splitTags(c.content.text, 20);
    const files = await Promise.all(c.media.map((m) => fileOf(m, m.kind === "image" ? { maxBytes: 18_000_000 } : undefined)));
    const json = {
      content: [
        ...files.map((f, i) => {
          const m = c.media[i];
          const media = { type: f.mime, identifier: `file${i}`, ...(m.width && m.height ? { width: m.width, height: m.height } : {}) };
          return m.kind === "video" ? { type: "video", media } : { type: "image", media: [media], ...(m.alt ? { alt_text: m.alt.slice(0, 4096) } : {}) };
        }),
        ...blocks(text),
      ],
      state: "published", ...(tags.length ? { tags: tags.join(",") } : {}),
    };
    let body: FormData | undefined;
    if (files.length) {
      body = new FormData();
      body.set("json", new Blob([JSON.stringify(json)], { type: "application/json" }));
      files.forEach((f, i) => body!.set(`file${i}`, f.blob, f.name));
    }
    const externalId = await c.commit("post", async () => {
      const { data } = await call<{ response?: { id?: string | number } }>(`${API}/blog/${encodeURIComponent(c.externalId)}/posts`, { platform: NAME, token: c.token, commit: true, timeoutMs: 180_000, ...(body ? { body } : { json }) });
      return published(NAME, data.response?.id);
    });
    return { externalId, url: `https://www.tumblr.com/${c.handle}/${externalId}` };
  },
  async fetchMetrics(s, id) {
    const { data } = await call<{ response: { total_likes?: number; total_reblogs?: number; notes?: { type: string }[] } }>(query(`${API}/blog/${encodeURIComponent(s.externalId)}/notes`, { id, mode: "conversation" }), { platform: NAME, token: s.token });
    const n = data.response;
    return { likes: n.total_likes, shares: n.total_reblogs, comments: n.notes?.filter((x) => x.type === "reply").length };
  },
  fetchFollowers: async (s) => (await blogs(s.token)).find((b) => (b.uuid ?? b.name) === s.externalId)?.followers ?? 0,
};
