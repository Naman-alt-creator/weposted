import { AppError, PlatformError } from "@/core/errors";
import { slugOf } from "@/core/article";
import { ARTICLE_BRIEF, ARTICLE_MEDIA, figure, PAGE_SETTINGS, splitTags, toHtml, YEARS } from "./blog";
import { call, published } from "./http";
import { countChars } from "./text";
import type { Platform } from "./types";

// https://developers.hubspot.com/docs/api-reference/cms-posts-v3/guide
const NAME = "HubSpot";
const api = <T>(token: string, path: string, o: Omit<Parameters<typeof call>[1], "platform" | "token"> = {}) => call<T>(`https://api.hubapi.com/${path}`, { platform: NAME, token, ...o }).then((r) => r.data);
/** The one that was named, or the only one. */
function choose<T>(list: T[], name: (x: T) => string, wanted: string, what: string): T {
  const found = wanted ? list.find((x) => name(x).toLowerCase().includes(wanted.trim().toLowerCase())) : list.length === 1 ? list[0] : undefined;
  if (!found) throw new AppError("invalid", list.length ? `Say which ${what}: ${list.slice(0, 10).map(name).join(", ")}.` : `There is no ${what} in HubSpot yet. Add one there first.`);
  return found;
}

export const hubspot: Platform = {
  id: "hubspot",
  name: NAME,
  group: "blog",
  maxText: 100_000,
  measure: countChars,
  maxTitle: 255,
  formats: [{ id: "article", name: "Blog post", body: "single", media: { min: 0, max: 10, kinds: ["image"] } }],
  titleRequired: ["article"],
  mediaRules: ARTICLE_MEDIA,
  advice: [{ text: "HubSpot shows the description in search results and in its blog list, so write one that makes sense alone." }, { text: "Most readers arrive from a search. Answer their question near the top." }],
  brief: `A post on the person's own HubSpot blog, read by people who found it through search. ${ARTICLE_BRIEF}`,
  metrics: [],
  tracksFollowers: false,
  publishing: "api",
  connect: {
    type: "fields",
    fields: [
      { key: "token", label: "Access token", secret: true, help: "From an app made for your own HubSpot account. It needs the scope named content." },
      { key: "blog", label: "Blog", optional: true, help: "Only if you have more than one." },
      { key: "author", label: "Author", optional: true, help: "The name HubSpot shows on the post. Only if you have more than one." },
    ],
    async connect({ token, blog = "", author = "" }) {
      const { results: blogs = [] } = await api<{ results?: { id: string; name?: string; absoluteUrl?: string }[] }>(token, "cms/blog-settings/2026-09/settings").catch((e) => { throw e instanceof PlatformError && e.kind === "auth" ? new AppError("invalid", "HubSpot didn't accept that token. It needs the scope named content.") : e; });
      const b = choose(blogs, (x) => x.name || x.absoluteUrl || x.id, blog, "blog");
      const { results: people = [] } = await api<{ results?: { id: string; fullName?: string; name?: string }[] }>(token, "cms/v3/blogs/authors");
      const a = choose(people, (x) => x.fullName || x.name || x.id, author, "author");
      const at = (b.absoluteUrl ?? "").replace(/^https?:\/\//, "").replace(/\/$/, "");
      return { profile: { externalId: String(b.id), handle: at || b.name || NAME, name: b.name || at || NAME, meta: { author: String(a.id) } }, secret: token };
    },
  },
  settings: PAGE_SETTINGS,
  askEachTime: ["slug", "description"],
  async publish(c) {
    const { text } = splitTags(c.content.text, 5);
    const [cover, ...rest] = c.media.map((m) => ({ url: m.publicUrl({ hours: YEARS }), alt: m.alt }));
    // The draft comes first and nobody sees it. Only the second request makes it public.
    const draft = await c.step("draft", async () => {
      const made = await api<{ id?: string }>(c.token, "cms/v3/blogs/posts", { json: {
        name: c.content.title, contentGroupId: c.externalId, blogAuthorId: c.meta.author, slug: slugOf(String(c.settings.slug || c.content.title)), metaDescription: String(c.settings.description || c.content.title),
        postBody: [toHtml(text), ...rest.map((f) => figure(f.url, f.alt))].join("\n"), ...(cover ? { featuredImage: cover.url, featuredImageAltText: cover.alt, useFeaturedImage: true } : { useFeaturedImage: false }),
      } });
      return published(NAME, made.id);
    });
    return c.commit("post", async () => {
      const live = await api<{ url?: string }>(c.token, `cms/v3/blogs/posts/${draft}`, { method: "PATCH", commit: true, json: { state: "PUBLISHED" } });
      return { externalId: draft, url: live.url };
    });
  },
};
