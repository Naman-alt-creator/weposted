import { countChars } from "./text";
import type { Platform } from "./types";

// Product Hunt's API can read launches but not create them (https://api.producthunt.com/v2/docs).
export const producthunt: Platform = {
  id: "producthunt",
  name: "Product Hunt",
  group: "community",
  maxText: 5000,
  measure: countChars,
  formats: [
    { id: "discussion", name: "Forum thread", body: "single", media: { min: 0, max: 5, kinds: ["image"] } },
    { id: "launch", name: "Launch", body: "single", media: { min: 0, max: 10, kinds: ["image"] } },
  ],
  titleRequired: ["discussion", "launch"],
  mediaRules: { imageMimes: ["image/jpeg", "image/png", "image/gif", "image/webp"], videoMimes: [], maxImageBytes: 10_000_000, maxVideoBytes: 0 },
  advice: [
    { text: "The tagline says exactly what the product does in 60 characters, without hype.", from: "https://help.producthunt.com/en/articles/17834537-4-build-your-product-page" },
    { text: "The maker's comment covers why you built it, what it does and what is different about it.", from: "https://help.producthunt.com/en/articles/17834537-4-build-your-product-page" },
  ],
  brief: `Product Hunt, read by makers and people who try new products.
Format "discussion", the usual one: a forum thread of 60-150 words around one question or lesson from building. The title is the question.
Format "launch", only when the original announces a new product or a major version: the title is the tagline, under 60 characters, saying what the product does without adjectives. The text is the maker's first comment: who you are, why you built it, what it does today, what is missing, and what feedback you want. Never ask for upvotes: it is against the rules.`,
  metrics: [],
  tracksFollowers: false,
  publishing: "assisted",
  occasional: true,
  connect: {
    type: "fields",
    fields: [{ key: "name", label: "Your Product Hunt name", placeholder: "@yourname" }],
    async connect({ name }) {
      const handle = name.replace(/^(https?:\/\/)?(www\.)?producthunt\.com\//i, "").replace(/^@/, "").replace(/[/?].*$/, "");
      return { profile: { externalId: handle.toLowerCase(), handle: `@${handle}`, name: handle } };
    },
  },
  composeUrl: (_, format) => (format === "launch" ? "https://www.producthunt.com/posts/new" : "https://www.producthunt.com/"),
};
