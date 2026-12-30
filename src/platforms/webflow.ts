import { AppError, PlatformError } from "@/core/errors";
import { slugOf } from "@/core/article";
import { ARTICLE_BRIEF, ARTICLE_MEDIA, figure, PAGE_SETTINGS, splitTags, toHtml, YEARS } from "./blog";
import { call, published } from "./http";
import { countChars } from "./text";
import type { Platform } from "./types";

// https://developers.webflow.com/data/reference
const NAME = "Webflow";
type Field = { slug: string; type: string; displayName?: string; isRequired?: boolean };
type Collection = { id: string; displayName: string; slug?: string; fields?: Field[] };
const api = <T>(token: string, path: string, o: Omit<Parameters<typeof call>[1], "platform" | "token"> = {}) => call<T>(`https://api.webflow.com/v2/${path}`, { platform: NAME, token, ...o }).then((r) => r.data);
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export const webflow: Platform = {
  id: "webflow",
  name: NAME,
  group: "blog",
  maxText: 100_000,
  measure: countChars,
  maxTitle: 255,
  formats: [{ id: "article", name: "CMS item", body: "single", media: { min: 0, max: 10, kinds: ["image"] } }],
  titleRequired: ["article"],
  mediaRules: ARTICLE_MEDIA,
  advice: [{ text: "Your Webflow design shows the article, so check that its rich text styles cover lists, tables and quotes." }, { text: "Most readers arrive from a search. Answer their question near the top." }],
  brief: `An article in the blog collection of the person's own Webflow site. ${ARTICLE_BRIEF}`,
  metrics: [],
  tracksFollowers: false,
  publishing: "api",
  connect: {
    type: "fields",
    fields: [
      { key: "token", label: "Site token", secret: true, help: "In Webflow, open Site settings, Apps & integrations, API access. Make a token that may read Sites, and read and write the CMS." },
      { key: "collection", label: "Collection", optional: true, placeholder: "Blog Posts", help: "Where your articles are kept. Leave it empty and WePosted looks for one named like a blog." },
    ],
    async connect({ token, collection = "" }) {
      const { sites } = await api<{ sites?: { id: string; displayName?: string; shortName?: string; customDomains?: { url?: string }[] }[] }>(token, "sites").catch((e) => { throw e instanceof PlatformError && e.kind === "auth" ? new AppError("invalid", "Webflow didn't accept that token. It needs to read Sites, and read and write the CMS.") : e; });
      const site = sites?.[0];
      if (!site) throw new AppError("invalid", "That token opens no Webflow site.");
      const { collections = [] } = await api<{ collections?: Collection[] }>(token, `sites/${site.id}/collections`);
      const names = collections.map((c) => c.displayName).join(", ");
      const found = collection ? collections.find((c) => same(c.displayName, collection) || same(c.slug ?? "", collection)) : collections.find((c) => /blog|article|post|news/i.test(`${c.displayName} ${c.slug ?? ""}`)) ?? (collections.length === 1 ? collections[0] : undefined);
      if (!found) throw new AppError("invalid", names ? `Say which collection holds your articles: ${names}.` : "This Webflow site has no CMS collection yet. Make one for your articles first.");
      const { fields = [] } = await api<Collection>(token, `collections/${found.id}`);
      const of = (type: string, like?: RegExp) => fields.find((f) => f.type === type && (!like || like.test(`${f.slug} ${f.displayName ?? ""}`)))?.slug ?? "";
      const body = of("RichText", /body|content|article|text/i) || of("RichText");
      if (!body) throw new AppError("invalid", `${found.displayName} has no rich text field to put the article in.`);
      const [summary, image] = [of("PlainText", /summary|excerpt|description/i), of("Image", /main|cover|hero|thumb/i) || of("Image")];
      const more = fields.filter((f) => f.isRequired && !["name", "slug", body, summary, image].includes(f.slug));
      if (more.length) throw new AppError("invalid", `${found.displayName} needs a value for ${more.map((f) => f.displayName ?? f.slug).join(", ")}, which WePosted can't fill in. Make ${more.length === 1 ? "it" : "them"} optional in Webflow first.`);
      const domain = (site.customDomains?.[0]?.url ?? `${site.shortName}.webflow.io`).replace(/^https?:\/\//, "");
      return { profile: { externalId: found.id, handle: `${domain}, ${found.displayName}`, name: site.displayName || domain, meta: { body, summary, image } }, secret: token };
    },
  },
  settings: PAGE_SETTINGS,
  askEachTime: ["slug", "description"],
  async publish(c) {
    const { text } = splitTags(c.content.text, 5), { body, summary, image } = c.meta;
    const files = c.media.map((m) => ({ url: m.publicUrl({ hours: YEARS }), alt: m.alt })); // Webflow keeps its own copy
    const [cover, inside] = image ? [files[0], files.slice(1)] : [undefined, files];
    return c.commit("post", async () => {
      const made = await api<{ id?: string }>(c.token, `collections/${c.externalId}/items/live`, {
        commit: true,
        json: { fieldData: { name: c.content.title, slug: slugOf(String(c.settings.slug || c.content.title)), [body]: [toHtml(text), ...inside.map((f) => figure(f.url, f.alt))].join("\n"), ...(summary && c.settings.description ? { [summary]: c.settings.description } : {}), ...(cover ? { [image]: cover } : {}) } },
      });
      return { externalId: published(NAME, made.id) }; // Webflow doesn't say where the page is
    });
  },
};
