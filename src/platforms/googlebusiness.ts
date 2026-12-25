import { PlatformError } from "@/core/errors";
import { firstLink } from "./blog";
import { googleOAuth } from "./google";
import { call, published, query } from "./http";
import { countChars } from "./text";
import type { Platform, Profile } from "./types";

// https://developers.google.com/my-business. Google approves each app before these work.
const NAME = "Google Business Profile";

export const googlebusiness: Platform = {
  id: "googlebusiness",
  name: NAME,
  maxText: 1500,
  measure: countChars,
  formats: [{ id: "update", name: "Update", body: "single", media: { min: 0, max: 1, kinds: ["image"] } }],
  mediaRules: { imageMimes: ["image/jpeg", "image/png"], videoMimes: [], maxImageBytes: 5_000_000, maxVideoBytes: 0 },
  needsPublicMedia: true,
  advice: [
    { text: "Google may remove posts with phone numbers, email addresses or social media names in them.", from: "https://support.google.com/business/answer/7213077" },
    { text: "A button should lead to a page where people can finish the job, such as booking or ordering.", from: "https://support.google.com/business/answer/7342169" },
  ],
  brief: `An update on the business's Google listing, read by people deciding whether to visit or call. Hard limit 1,500 characters, best at 40-80 words, with the news in the first 80 characters.
Say what is new, for whom, and what to do next. A link becomes a "Learn more" button. No phone numbers, because Google rejects them. No hashtags.`,
  metrics: [],
  tracksFollowers: false,
  publishing: "api",
  connect: googleOAuth({
    name: NAME, envPrefix: "GOOGLE_BUSINESS", scopes: ["https://www.googleapis.com/auth/business.manage"],
    async destinations(token) {
      const get = async <T>(url: string) => (await call<T>(url, { platform: NAME, token })).data;
      const { accounts = [] } = await get<{ accounts?: { name: string }[] }>("https://mybusinessaccountmanagement.googleapis.com/v1/accounts");
      const out = new Map<string, Profile>(); // one place can belong to a person and to a group
      for (const a of accounts.slice(0, 20)) {
        const { locations = [] } = await get<{ locations?: { name: string; title: string }[] }>(query(`https://mybusinessbusinessinformation.googleapis.com/v1/${a.name}/locations`, { readMask: "name,title", pageSize: "100" }));
        for (const l of locations) if (!out.has(l.name)) out.set(l.name, { externalId: `${a.name}/${l.name}`, handle: l.title, name: l.title });
      }
      return [...out.values()];
    },
  }),
  async publish(c) {
    const link = firstLink(c.content.text);
    const post = await c.commit("post", async () => {
      const { data } = await call<{ name?: string; state?: string; searchUrl?: string }>(`https://mybusiness.googleapis.com/v4/${c.externalId}/localPosts`, {
        platform: NAME, token: c.token, commit: true,
        json: {
          languageCode: "en", summary: c.content.text, topicType: "STANDARD",
          ...(link ? { callToAction: { actionType: "LEARN_MORE", url: link } } : {}),
          ...(c.media.length ? { media: [{ mediaFormat: "PHOTO", sourceUrl: c.media[0].publicUrl() }] } : {}),
        },
      });
      return { id: published(NAME, data.name), url: data.searchUrl, state: data.state };
    });
    if (post.state === "REJECTED") {
      await c.forget("post");
      throw new PlatformError("invalid", "Google rejected this update for breaking its content rules. Change the text or the picture.");
    }
    return { externalId: post.id, url: post.url };
  },
};
