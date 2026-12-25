import { z } from "zod";
import { AppError } from "@/core/errors";
import { ARTICLE_BRIEF, ARTICLE_MEDIA, figure, splitTags, toHtml, YEARS } from "./blog";
import { call, published, refused } from "./http";
import { countChars } from "./text";
import type { Platform } from "./types";

// https://developers.beehiiv.com/api-reference
const NAME = "Beehiiv";
const api = <T>(path: string, token: string, o: Omit<Parameters<typeof call>[1], "platform" | "token"> = {}) => call<T>(`https://api.beehiiv.com/v2${path}`, { platform: NAME, token, ...o }).then((r) => r.data);
type Publication = { id: string; name: string; stats?: { active_subscriptions?: number } };
type Post = { data: { web_url?: string; stats?: { email?: { unique_opens?: number; unique_clicks?: number }; web?: { views?: number; clicks?: number } } } };

export const beehiiv: Platform = {
  id: "beehiiv",
  name: NAME,
  group: "blog",
  maxText: 100_000,
  measure: countChars,
  maxTitle: 200,
  formats: [{ id: "article", name: "Newsletter post", body: "single", media: { min: 0, max: 10, kinds: ["image"] } }],
  titleRequired: ["article"],
  mediaRules: { ...ARTICLE_MEDIA, maxImageBytes: 5_000_000 },
  needsPublicMedia: true,
  advice: [
    { text: "It goes to people who chose to hear from you, so there is no feed to beat. Being worth their time is what counts." },
    { text: "The first line shows next to the subject in most inboxes, so make it say something new." },
  ],
  brief: `A post in the person's own newsletter, for people who asked to hear from them. ${ARTICLE_BRIEF}
Write it like a letter to one reader. The title is also the subject line, so keep it under 60 characters and free of clickbait. End with a question they can answer by replying.`,
  metrics: ["impressions", "clicks"],
  tracksFollowers: true,
  publishing: "api",
  connect: {
    type: "fields",
    fields: [
      { key: "key", label: "API key", secret: true, help: "Publishing from other apps needs a paid Beehiiv plan with the Create post API.", link: { label: "Open Beehiiv's API settings", url: "https://app.beehiiv.com/settings/workspace/api" } },
      { key: "publication", label: "Publication name", optional: true, help: "Only needed if you have more than one." },
    ],
    async connect({ key, publication }) {
      const { data } = await api<{ data: Publication[] }>("/publications?limit=100", key).catch(refused("Beehiiv didn't accept this API key. Copy it again, or make a new one."));
      const pick = publication ? data.find((p) => p.name.toLowerCase() === publication.toLowerCase() || p.id === publication) : data.length === 1 ? data[0] : undefined;
      if (!data.length) throw new AppError("invalid", "This key has no publication.");
      if (!pick) throw new AppError("invalid", `${publication ? "This key can't post to that publication." : "You have more than one publication."} Enter one of: ${data.map((p) => p.name).join(", ")}.`);
      return { profile: { externalId: pick.id, handle: pick.name, name: pick.name }, secret: key };
    },
  },
  // Mail can't be taken back, so nobody is emailed unless the person says so for that very post.
  settings: z.object({ send: z.enum(["web_only", "web_and_email"]).default("web_only").meta({ title: "Where it goes", description: "Web and email also sends it to all your free and paid subscribers." }) }),
  askEachTime: ["send"],
  async publish(c) {
    const { text, tags } = splitTags(c.content.text, 5);
    const [cover, ...rest] = c.media.map((m) => ({ url: m.publicUrl({ hours: YEARS }), alt: m.alt }));
    const everyone = { tier_ids: ["all"] };
    const externalId = await c.commit("post", async () => {
      const { data } = await api<{ data?: { id?: string } }>(`/publications/${c.externalId}/posts`, c.token, {
        commit: true,
        json: {
          title: c.content.title, body_content: [toHtml(text), ...rest.map((r) => figure(r.url, r.alt))].join("\n"), status: "confirmed",
          recipients: { web: everyone, ...(c.settings.send === "web_and_email" ? { email: everyone } : {}) },
          ...(cover ? { thumbnail_image_url: cover.url } : {}), ...(tags.length ? { content_tags: tags } : {}),
        },
      });
      return published(NAME, data?.id);
    });
    // Live already, so a missing link must never turn into a failure.
    const url = await api<Post>(`/publications/${c.externalId}/posts/${externalId}`, c.token).then((r) => r.data.web_url, () => undefined);
    return { externalId, url };
  },
  async fetchMetrics(s, id) {
    const { stats } = (await api<Post>(`/publications/${s.externalId}/posts/${id}?expand[]=stats`, s.token)).data;
    return { impressions: (stats?.web?.views ?? 0) + (stats?.email?.unique_opens ?? 0), clicks: (stats?.web?.clicks ?? 0) + (stats?.email?.unique_clicks ?? 0) };
  },
  fetchFollowers: async (s) => (await api<{ data: Publication }>(`/publications/${s.externalId}?expand[]=stats`, s.token)).data.stats?.active_subscriptions ?? 0,
};
