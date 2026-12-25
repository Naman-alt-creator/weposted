import { z } from "zod";
import { AppError, PlatformError } from "@/core/errors";
import { normalizeUrl } from "@/core/safe-fetch";
import { ARTICLE_MEDIA, YEARS, figure, splitTags, toHtml } from "./blog";
import { call, published } from "./http";
import { countChars } from "./text";
import type { Platform } from "./types";

// https://listmonk.app/docs/apis/campaigns/
const NAME = "Listmonk";
type List = { id: number; name: string; subscriber_count?: number };
const api = async <T>(site: string, path: string, auth: string, o: Omit<Partial<Parameters<typeof call>[1]>, "headers"> = {}) =>
  (await call<{ data: T }>(`${site}/api/${path}`, { platform: NAME, userHost: true, headers: { authorization: `token ${auth}` }, ...o })).data.data;
const lists = async (site: string, auth: string) => (await api<{ results?: List[] }>(site, "lists?per_page=100", auth)).results ?? [];
/** Listmonk runs what stands between double braces as code, so braces someone wrote must stay text. */
const literal = (s: string) => s.replace(/\{\{/g, '{{ "{{" }}');

export const listmonk: Platform = {
  id: "listmonk",
  name: NAME,
  group: "blog",
  maxText: 100_000,
  measure: countChars,
  maxTitle: 150,
  formats: [{ id: "article", name: "Email campaign", body: "single", media: { min: 0, max: 20, kinds: ["image"] } }],
  titleRequired: ["article"],
  mediaRules: ARTICLE_MEDIA,
  needsPublicMedia: true,
  advice: [
    { text: "The title is the subject line. It decides whether the email is opened at all." },
    { text: "It lands in an inbox and can't be taken back, so read it once more before you approve it." },
  ],
  brief: `An email newsletter to people who signed up for it. 200-500 words in Markdown with a title, which is the subject line: under 60 characters, plain and specific, never clickbait.
Write it like a letter to one reader. One topic, short paragraphs, at most 2 short ## headings, one clear link. Never pad, and never invent examples, numbers or quotes. End with a question they can answer by replying.`,
  metrics: ["impressions", "clicks"],
  tracksFollowers: false,
  publishing: "api",
  connect: {
    type: "fields",
    fields: [
      { key: "site", label: "Listmonk address", placeholder: "https://lists.yoursite.com" },
      { key: "user", label: "API username", help: "In Listmonk, go to Admin, Users and create a user of the type API. Let it see lists, and manage and send campaigns." },
      { key: "token", label: "API token", secret: true, help: "Shown once, when you create that user." },
    ],
    async connect({ site: typed, user, token }) {
      const url = normalizeUrl(typed);
      // The token would travel in the open without https.
      if (url.protocol !== "https:" && process.env.WEPOSTED_ALLOW_PRIVATE_HOSTS !== "true") url.protocol = "https:";
      const site = `${url.origin}${url.pathname.replace(/\/(admin.*)?$/, "")}`;
      const auth = `${user}:${token}`;
      const found = await lists(site, auth).catch((e): never => {
        if (e instanceof PlatformError && (e.kind === "auth" || /permission|invalid (api|session)/i.test(e.message))) throw new AppError("invalid", "Listmonk didn't accept this username and token, or they may not see your lists.");
        if (e instanceof PlatformError && e.kind !== "rate_limit") throw new AppError("invalid", `WePosted couldn't reach Listmonk at ${url.host}. Check the address.`);
        throw e;
      });
      if (!found.length) throw new AppError("invalid", "This user can't see any lists. Create a list, or let the user see it.");
      const where = site.replace(/^https?:\/\//, "");
      return { profile: { externalId: `${user}@${where}`, handle: where, name: where, meta: { site } }, secret: auth };
    },
  },
  // Mail can't be taken back, so the person says who gets it for every single post.
  settings: z.object({ list: z.string().min(1).meta({ title: "Send to", description: "Everyone on this list gets the email." }) }),
  askEachTime: ["list"],
  choices: { list: async (s) => (await lists(s.meta.site, s.token)).map((l) => ({ id: String(l.id), name: l.subscriber_count === undefined ? l.name : `${l.name} (${l.subscriber_count} ${l.subscriber_count === 1 ? "person" : "people"})` })) },
  async publish(c) {
    const { text, tags } = splitTags(c.content.text, 5);
    const body = [toHtml(text), ...c.media.map((m) => figure(m.publicUrl({ hours: YEARS }), m.alt))].join("\n");
    const title = c.content.title ?? "";
    // A campaign starts as a draft that reaches nobody.
    const id = await c.step("draft", async () => published(NAME, (await api<{ id?: number }>(c.meta.site, "campaigns", c.token, {
      json: { name: title, subject: literal(title), lists: [Number(c.settings.list)], type: "regular", content_type: "html", body: literal(body), altbody: literal(text), tags },
    })).id));
    await c.commit("send", async () => { await api(c.meta.site, `campaigns/${id}/status`, c.token, { method: "PUT", commit: true, json: { status: "running" } }); return true; });
    return { externalId: id };
  },
  async fetchMetrics(s, id) {
    const { views, clicks } = await api<{ views?: number; clicks?: number }>(s.meta.site, `campaigns/${id}`, s.token);
    return { impressions: views, clicks };
  },
};
