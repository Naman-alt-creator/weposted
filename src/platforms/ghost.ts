import { createHmac } from "node:crypto";
import { AppError, PlatformError } from "@/core/errors";
import { normalizeUrl } from "@/core/safe-fetch";
import { ARTICLE_BRIEF, ARTICLE_MEDIA, figure, PAGE_SETTINGS, splitTags, toHtml, uploadAll } from "./blog";
import { call, fileOf, published } from "./http";
import { countChars } from "./text";
import type { Platform, PublishContext, PublishMedia } from "./types";

// https://docs.ghost.org/admin-api
const NAME = "Ghost";
const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");

/** Ghost wants a fresh five-minute pass, signed with the second half of the key, on every request. */
export function ghostToken(key: string, now = Date.now()): string {
  const [id, secret] = key.split(":");
  const iat = Math.floor(now / 1000);
  const body = `${b64({ alg: "HS256", typ: "JWT", kid: id })}.${b64({ iat, exp: iat + 300, aud: "/admin/" })}`;
  return `${body}.${createHmac("sha256", Buffer.from(secret, "hex")).update(body).digest("base64url")}`;
}

const api = <T>(site: string, path: string, key: string, o: Omit<Parameters<typeof call>[1], "platform" | "userHost" | "headers"> = {}) =>
  call<T>(`${site}/ghost/api/admin/${path}`, { platform: NAME, userHost: true, headers: { authorization: `Ghost ${ghostToken(key)}`, "accept-version": "v5.0" }, ...o }).then((r) => r.data);

async function upload(c: PublishContext, m: PublishMedia): Promise<string> {
  const f = await fileOf(m, { maxBytes: 8_000_000 });
  const body = new FormData();
  body.set("file", f.blob, f.name);
  body.set("purpose", "image");
  const { images } = await api<{ images: { url: string }[] }>(c.meta.site, "images/upload/", c.token, { body, timeoutMs: 120_000 });
  return images[0].url;
}

export const ghost: Platform = {
  id: "ghost",
  name: NAME,
  group: "blog",
  maxText: 100_000,
  measure: countChars,
  maxTitle: 255,
  formats: [{ id: "article", name: "Post", body: "single", media: { min: 0, max: 20, kinds: ["image"] } }],
  titleRequired: ["article"],
  mediaRules: ARTICLE_MEDIA,
  advice: [
    { text: "It goes to people who chose to hear from you, so there is no feed to beat. Being worth their time is what counts." },
    { text: "The title is often the email subject too, so it has to make sense in an inbox." },
  ],
  brief: `A post on the person's own Ghost site, for readers who chose to follow them. ${ARTICLE_BRIEF}
Personal and considered, closer to a letter than to documentation. If tags help, end with one line of up to 5 hashtags. They become the post's tags.`,
  metrics: [],
  tracksFollowers: false,
  publishing: "api",
  connect: {
    type: "fields",
    fields: [
      { key: "site", label: "API URL", placeholder: "https://yoursite.ghost.io", help: "In Ghost, go to Settings, Integrations, Add custom integration. Copy the API URL it shows." },
      { key: "key", label: "Admin API key", secret: true, help: "From the same custom integration. Posts go on your site and are not emailed to members." },
    ],
    async connect({ site: typed, key }) {
      if (!/^[0-9a-f]{20,}:[0-9a-f]{64}$/i.test(key)) throw new AppError("invalid", "That isn't an Admin API key. Copy the longer one, with a colon in the middle.");
      const url = normalizeUrl(typed);
      if (url.protocol !== "https:" && process.env.WEPOSTED_ALLOW_PRIVATE_HOSTS !== "true") url.protocol = "https:";
      const site = `${url.origin}${url.pathname.replace(/\/(ghost.*)?$/, "")}`;
      const wrong = (e: unknown): never => {
        if (e instanceof PlatformError && e.kind === "auth") throw new AppError("invalid", "Ghost didn't accept this key. Copy it again from the custom integration.");
        if (e instanceof PlatformError && e.kind !== "rate_limit") throw new AppError("invalid", `WePosted couldn't reach Ghost at ${url.host}. Use the API URL shown next to the key.`);
        throw e;
      };
      const about = await api<{ site?: { title?: string; url?: string; icon?: string | null } }>(site, "site/", key).catch(wrong);
      if (!about.site) wrong(new PlatformError("invalid", "not Ghost"));
      await api(site, "posts/?limit=1&fields=id", key).catch(wrong); // the call above answers anyone, this one needs the key
      const shown = new URL(about.site!.url ?? site).host;
      return { profile: { externalId: site.replace(/^https?:\/\//, ""), handle: shown, name: about.site!.title || shown, avatar: about.site!.icon ?? undefined, meta: { site } }, secret: key };
    },
  },
  settings: PAGE_SETTINGS,
  askEachTime: ["slug", "description"],
  async publish(c) {
    const { text, tags } = splitTags(c.content.text, 5);
    const [cover, ...rest] = await uploadAll(c, (m) => upload(c, m));
    return c.commit("post", async () => {
      const { posts } = await api<{ posts?: { id?: string; url?: string }[] }>(c.meta.site, "posts/?source=html", c.token, {
        commit: true,
        json: {
          posts: [{
            title: c.content.title, html: [toHtml(text), ...rest.map((url, i) => figure(url, c.media[i + 1].alt))].join("\n"), status: "published",
            ...(c.settings.slug ? { slug: c.settings.slug } : {}), ...(c.settings.description ? { custom_excerpt: String(c.settings.description).slice(0, 300), meta_description: c.settings.description } : {}),
            ...(tags.length ? { tags } : {}), ...(cover ? { feature_image: cover, feature_image_alt: c.media[0].alt.slice(0, 190) || null } : {}),
          }],
        },
      });
      return { externalId: published(NAME, posts?.[0]?.id), url: posts?.[0]?.url };
    });
  },
};
