import { z } from "zod";
import { AppError, PlatformError } from "@/core/errors";
import { normalizeUrl, safeFetch } from "@/core/safe-fetch";
import { ARTICLE_BRIEF, ARTICLE_MEDIA, figure, PAGE_SETTINGS, splitTags, toHtml, uploadAll } from "./blog";
import { call, fileOf, published } from "./http";
import { countChars } from "./text";
import type { Platform, PublishContext, PublishMedia, Session } from "./types";

// https://developer.wordpress.org/rest-api
const NAME = "WordPress";
type Login = { user: string; password: string };
type S = Pick<Session, "token" | "meta">;
/** Some sites have no tidy addresses and use ?rest_route= instead of /wp-json/. */
const at = (root: string, path: string, params: Record<string, string> = {}) => {
  const [p, own] = [`wp/v2/${path}`, new URLSearchParams(params).toString()];
  return root.includes("rest_route=") ? `${root}${p}${own ? `&${own}` : ""}` : `${root}${p}${own ? `?${own}` : ""}`;
};
const api = <T>(s: S, path: string, o: Omit<Parameters<typeof call>[1], "platform" | "userHost"> & { params?: Record<string, string> } = {}) => {
  const { user, password } = JSON.parse(s.token) as Login;
  const { params, headers, ...rest } = o;
  return call<T>(at(s.meta.root, path, params), {
    platform: NAME, userHost: true, headers: { authorization: `Basic ${Buffer.from(`${user}:${password}`).toString("base64")}`, ...headers }, ...rest,
  }).then((r) => r.data);
};

/** Every WordPress page names the address of its API. */
async function apiRoot(site: string): Promise<string> {
  const page = await safeFetch(site, { maxBytes: 1_000_000, truncate: true, timeoutMs: 20_000 });
  const tag = page.body.toString("utf8").match(/<link\b[^>]*rel=["']https:\/\/api\.w\.org\/["'][^>]*>/i)?.[0];
  const href = tag?.match(/href=["']([^"']+)["']/i)?.[1].replace(/&amp;/g, "&").replace(/&#0?38;/g, "&");
  return href ? new URL(href, page.url).toString() : `${new URL(page.url).origin}/wp-json/`;
}

async function upload(c: PublishContext, m: PublishMedia) {
  const f = await fileOf(m, { maxBytes: 8_000_000 });
  const made = await api<{ id: number; source_url: string }>(c, "media", { body: f.blob, headers: { "content-type": f.mime, "content-disposition": `attachment; filename="${encodeURIComponent(f.name)}"` }, timeoutMs: 120_000 });
  if (m.alt) await api(c, `media/${made.id}`, { json: { alt_text: m.alt } });
  return { id: made.id, url: made.source_url };
}

/** WordPress wants tags by number, so find each one or create it. */
async function tagId(c: PublishContext, name: string): Promise<number | undefined> {
  const found = await api<{ id: number; name: string }[]>(c, "tags", { params: { search: name, per_page: "100" } });
  const same = found.find((t) => t.name.toLowerCase() === name.toLowerCase());
  // Not every role may create tags, and a missing tag is no reason to hold back the post.
  return same?.id ?? (await api<{ id: number }>(c, "tags", { json: { name } }).then((t) => t.id, () => undefined));
}

export const wordpress: Platform = {
  id: "wordpress",
  name: NAME,
  group: "blog",
  maxText: 100_000,
  measure: countChars,
  formats: [{ id: "article", name: "Post", body: "single", media: { min: 0, max: 20, kinds: ["image"] } }],
  titleRequired: ["article"],
  mediaRules: ARTICLE_MEDIA,
  advice: [
    { text: "Most readers arrive from a search. Answer their question near the top." },
    { text: "Headings should tell the story on their own, because many people only read those." },
  ],
  brief: `A post on the person's own WordPress site, found through search as much as by regular readers. ${ARTICLE_BRIEF}
The opening should answer the reader's question within two sentences. If tags help, end with one line of up to 5 hashtags. They become the post's tags.`,
  metrics: [],
  tracksFollowers: false,
  publishing: "api",
  connect: {
    type: "fields",
    fields: [
      { key: "site", label: "Site address", placeholder: "https://yoursite.com" },
      { key: "user", label: "Username", help: "The one you sign in to WordPress with." },
      { key: "password", label: "Application password", secret: true, help: "Not your normal password. In WordPress, go to Users, Profile, Application Passwords, and add one named WePosted." },
    ],
    async connect({ site, user, password }) {
      const { host } = normalizeUrl(site);
      const root = await apiRoot(site);
      // The password travels with every request, so it must never cross the internet unprotected.
      if (!root.startsWith("https://") && process.env.WEPOSTED_ALLOW_PRIVATE_HOSTS !== "true") throw new AppError("invalid", "This site doesn't use https, so WePosted won't send a password to it.");
      const token = JSON.stringify({ user, password } satisfies Login);
      const me = await api<{ id?: number; name?: string; capabilities?: Record<string, boolean> }>({ token, meta: { root } }, "users/me", { params: { context: "edit" } }).catch((e) => {
        if (e instanceof PlatformError && e.kind === "auth") throw new AppError("invalid", "WordPress didn't accept that username and application password.");
        if (e instanceof PlatformError && e.kind !== "rate_limit") throw new AppError("invalid", `WePosted couldn't use the WordPress API at ${host}. A security plugin may be blocking it.`);
        throw e;
      });
      if (!me.id) throw new AppError("invalid", `${host} doesn't look like a WordPress site.`);
      if (me.capabilities && !me.capabilities.publish_posts) throw new AppError("invalid", "This WordPress user may not publish posts. Use an author, editor or administrator.");
      return { profile: { externalId: `${me.id}@${host}`, handle: host, name: me.name || user, meta: { root } }, secret: token };
    },
  },
  settings: PAGE_SETTINGS.extend({ category: z.string().optional().meta({ title: "Category" }) }),
  choices: {
    category: async (s) => (await api<{ id: number; name: string }[]>(s, "categories", { params: { per_page: "100", orderby: "name" } })).map((c) => ({ id: String(c.id), name: c.name })),
  },
  askEachTime: ["slug", "description"],
  async publish(c) {
    const { text, tags } = splitTags(c.content.text, 5);
    const [cover, ...rest] = await uploadAll(c, (m) => upload(c, m));
    const ids = await c.step("tags", async () => (await Promise.all(tags.map((t) => tagId(c, t)))).filter((id) => id !== undefined));
    return c.commit("post", async () => {
      const made = await api<{ id?: number; link?: string }>(c, "posts", {
        commit: true,
        json: {
          title: c.content.title, content: [toHtml(text), ...rest.map((f, i) => figure(f.url, c.media[i + 1].alt))].join("\n"), status: "publish",
          ...(c.settings.slug ? { slug: c.settings.slug } : {}), ...(c.settings.description ? { excerpt: c.settings.description } : {}),
          ...(cover ? { featured_media: cover.id } : {}), ...(ids.length ? { tags: ids } : {}), ...(c.settings.category ? { categories: [Number(c.settings.category)] } : {}),
        },
      });
      return { externalId: published(NAME, made.id), url: made.link };
    });
  },
};
