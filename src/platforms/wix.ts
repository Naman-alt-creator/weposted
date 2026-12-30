import { AppError, PlatformError } from "@/core/errors";
import { ARTICLE_BRIEF, ARTICLE_MEDIA, PAGE_SETTINGS, splitTags, toHtml } from "./blog";
import { call, published } from "./http";
import { countChars } from "./text";
import type { Platform } from "./types";

// https://dev.wix.com/docs/rest/business-solutions/blog
const NAME = "Wix";
type Post = { id?: string; memberId?: string; url?: { base?: string; path?: string } };
const api = <T>(key: string, site: string, path: string, o: Omit<Parameters<typeof call>[1], "platform" | "token" | "headers"> = {}) => call<T>(`https://www.wixapis.com/${path}`, { platform: NAME, headers: { authorization: key, "wix-site-id": site }, ...o }).then((r) => r.data);
const posts = (key: string, site: string, more: object = {}) => api<{ posts?: Post[] }>(key, site, "blog/v3/posts/query", { json: { fieldsets: ["URL"], query: { cursorPaging: { limit: 1 }, ...more } } }).then((r) => r.posts?.[0]);
const urlOf = (p?: Post) => (p?.url?.base ? `${p.url.base}${p.url.path ?? ""}` : undefined);

export const wix: Platform = {
  id: "wix",
  name: NAME,
  group: "blog",
  maxText: 30_000, // what its converter takes
  measure: countChars,
  maxTitle: 200,
  formats: [{ id: "article", name: "Blog post", body: "single", media: { min: 0, max: 0, kinds: ["image"] } }],
  titleRequired: ["article"],
  mediaRules: ARTICLE_MEDIA,
  advice: [{ text: "Pictures aren't sent to Wix. Add the cover there after the post is up." }, { text: "Most readers arrive from a search. Answer their question near the top." }],
  brief: `A post on the blog of the person's own Wix site. ${ARTICLE_BRIEF}`,
  metrics: [],
  tracksFollowers: false,
  publishing: "api",
  connect: {
    type: "fields",
    fields: [
      { key: "site", label: "Site ID", help: "In your site's dashboard, it's the long code in the address after /dashboard/." },
      { key: "key", label: "API key", secret: true, help: "From the API Keys Manager in your Wix account. It needs the Wix Blog permission for this site." },
    ],
    async connect({ site: typed, key }) {
      const site = typed.match(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i)?.[0];
      if (!site) throw new AppError("invalid", "That isn't a Wix site ID. It looks like 1a2b3c4d-1234-1234-1234-1a2b3c4d5e6f.");
      const last = await posts(key, site).catch((e) => { throw e instanceof PlatformError && e.kind === "auth" ? new AppError("invalid", "Wix didn't accept that key for this site. It needs the Wix Blog permission.") : e; });
      // A post needs an author, and Wix has no simple list of them. Whoever wrote the last one is.
      if (!last?.memberId) throw new AppError("invalid", "Publish one post in Wix by hand first. WePosted uses its author for the next ones.");
      const host = last.url?.base?.replace(/^https?:\/\//, "") || "Wix blog";
      return { profile: { externalId: site, handle: host, name: host, meta: { author: last.memberId } }, secret: key };
    },
  },
  settings: PAGE_SETTINGS,
  askEachTime: ["slug", "description"],
  async publish(c) {
    const { text } = splitTags(c.content.text, 5);
    const draft = await c.step("draft", async () => {
      const { document } = await api<{ document?: object }>(c.token, c.externalId, "ricos/v1/ricos-document/convert/to-ricos", { json: { html: toHtml(text) } });
      const made = await api<{ draftPost?: Post }>(c.token, c.externalId, "blog/v3/draft-posts", { json: { draftPost: { title: c.content.title, memberId: c.meta.author, richContent: document, ...(c.settings.description ? { excerpt: String(c.settings.description).slice(0, 500) } : {}) } } });
      return published(NAME, made.draftPost?.id);
    });
    return c.commit("post", async () => {
      const { postId } = await api<{ postId?: string }>(c.token, c.externalId, `blog/v3/draft-posts/${draft}/publish`, { method: "POST", json: {}, commit: true });
      const id = published(NAME, postId);
      return { externalId: id, url: await posts(c.token, c.externalId, { filter: { id } }).then(urlOf, () => undefined) }; // it is up already, so a missing address is no failure
    });
  },
};
