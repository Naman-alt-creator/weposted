import { ARTICLE_BRIEF, ARTICLE_MEDIA, pictures, splitTags, YEARS } from "./blog";
import { call, published, query, refused } from "./http";
import { countChars } from "./text";
import type { Platform } from "./types";

// https://developers.forem.com/api/v1
const AI_RULES = "https://dev.to/guidelines-for-ai-assisted-articles-on-dev"; // read on 2 January 2027
const NAME = "Dev.to";
const API = "https://dev.to/api";
const api = <T>(path: string, key: string, o: Omit<Parameters<typeof call>[1], "platform" | "headers"> = {}) =>
  call<T>(`${API}${path}`, { platform: NAME, headers: { accept: "application/vnd.forem.api-v1+json", "api-key": key }, ...o }).then((r) => r.data);
type Total = { total?: number };

export const devto: Platform = {
  id: "devto",
  name: NAME,
  group: "blog",
  maxText: 100_000,
  measure: countChars,
  maxTitle: 128,
  formats: [{ id: "article", name: "Article", body: "single", media: { min: 0, max: 10, kinds: ["image"] } }],
  titleRequired: ["article"],
  mediaRules: ARTICLE_MEDIA,
  needsPublicMedia: true,
  advice: [
    { text: "An article AI helped write must say so, and may not promote a business, including your own.", from: AI_RULES },
    { text: "Readers follow tags, so the four you choose decide who sees the article." },
    { text: "Code that runs and an honest account of what broke earn more than a polished announcement." },
  ],
  brief: `Dev.to, read by software developers. ${ARTICLE_BRIEF}
Write as one developer to another: what you tried, what broke, what you would do differently. The article has to be useful to someone who never hears of the product.
DEV doesn't let articles AI helped write promote a business, including the author's own. So no pitch, no call to action, and no links to the author's product, website or pricing, even if the original or the brand voice has them. Leave the product out. If the article makes no sense without it, name it once as plain context, without praise. If the original only announces something, write about the problem behind it and how it was solved, using only what the original says.
WePosted adds the line that says AI helped. Don't write one yourself, but keep it if the text already has one.
End with one line of up to 4 lowercase hashtags without punctuation, such as #webdev #opensource. They become the article's tags.`,
  aiRule: {
    line: "This article was written with the help of AI.",
    says: "DEV asks you to say when AI helped write an article, to check its facts, and not to promote a business with it, including your own.",
    from: AI_RULES,
  },
  metrics: ["impressions", "likes", "comments"],
  tracksFollowers: false,
  publishing: "api",
  connect: {
    type: "fields",
    fields: [{ key: "key", label: "API key", secret: true, help: "Under Settings, Extensions, at the bottom of the page. Name it WePosted.", link: { label: "Open Dev.to settings", url: "https://dev.to/settings/extensions" } }],
    async connect({ key }) {
      const me = await api<{ id: number; username: string; name?: string; profile_image?: string }>("/users/me", key).catch(refused("Dev.to didn't accept this API key. Copy it again, or make a new one."));
      return { profile: { externalId: String(me.id), handle: me.username, name: me.name || me.username, avatar: me.profile_image }, secret: key };
    },
  },
  async publish(c) {
    const { text, tags } = splitTags(c.content.text, 4);
    const [cover, ...rest] = c.media;
    return c.commit("post", async () => {
      const made = await api<{ id?: number; url?: string }>("/articles", c.token, {
        commit: true,
        json: {
          article: {
            title: c.content.title, body_markdown: [text, pictures(rest)].filter(Boolean).join("\n\n"), published: true,
            ...(cover ? { main_image: cover.publicUrl({ hours: YEARS }) } : {}),
            ...(tags.length ? { tags: tags.map((t) => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")).filter(Boolean).join(", ") } : {}),
          },
        },
      });
      return { externalId: published(NAME, made.id), url: made.url };
    });
  },
  async fetchMetrics(s, id) {
    const d = await api<{ page_views?: Total; reactions?: Total; comments?: Total }>(query("/analytics/totals", { article_id: id }), s.token);
    return { impressions: d.page_views?.total, likes: d.reactions?.total, comments: d.comments?.total };
  },
};
