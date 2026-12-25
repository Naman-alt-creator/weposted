import { countChars } from "./text";
import type { Platform } from "./types";

// MeWe's API is a beta with limited places that it hands out itself (https://dev.mewe.com), so WePosted can't count on it.
export const mewe: Platform = {
  id: "mewe",
  name: "MeWe",
  maxText: 10_000,
  measure: countChars,
  formats: [{ id: "post", name: "Post", body: "single", media: { min: 0, max: 10, kinds: ["image", "video"] } }],
  mediaRules: { imageMimes: ["image/jpeg", "image/png", "image/gif"], videoMimes: ["video/mp4", "video/quicktime"], maxImageBytes: 30_000_000, maxVideoBytes: 1_000_000_000 },
  advice: [
    { text: "Interest groups are the heart of MeWe. The same post does better in the right group than on your own page." },
    { text: "Many people went there to get away from adverts. Write as a person, not as a brand." },
  ],
  brief: `A MeWe post, read by people who chose a network without adverts. 40-150 words, personal and calm, about one thing. Short paragraphs, one link at most, written out in full. Plain text, no Markdown, at most 3 hashtags.`,
  metrics: [],
  tracksFollowers: false,
  publishing: "assisted",
  connect: {
    type: "fields",
    fields: [{ key: "name", label: "Your name or group on MeWe", help: "So you can tell it apart from other channels." }],
    connect: async ({ name }) => ({ profile: { externalId: name.trim().toLowerCase().slice(0, 100), handle: name.trim().slice(0, 100), name: name.trim().slice(0, 100) } }),
  },
  composeUrl: () => "https://mewe.com",
};
