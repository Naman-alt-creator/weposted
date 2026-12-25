import { AppError } from "@/core/errors";
import { ARTICLE_BRIEF, ARTICLE_MEDIA } from "./blog";
import { countChars } from "./text";
import type { Platform } from "./types";

// Medium stopped giving out new access tokens (https://github.com/Medium/medium-api-docs), so new apps can't publish there.
export const medium: Platform = {
  id: "medium",
  name: "Medium",
  group: "blog",
  maxText: 100_000,
  measure: countChars,
  maxTitle: 100,
  formats: [{ id: "article", name: "Story", body: "single", media: { min: 0, max: 20, kinds: ["image"] } }],
  titleRequired: ["article"],
  mediaRules: ARTICLE_MEDIA,
  advice: [
    { text: "Medium's editors look for a title without clickbait and a story that keeps its promise.", from: "https://medium.com/blog/updated-guidelines-for-boost-47799aad8899" },
    { text: "Medium says it is a place for human writing. Treat this draft as a start and finish it in your own words.", from: "https://medium.com/blog/updated-guidelines-for-boost-47799aad8899" },
  ],
  brief: `A Medium story for curious general readers, many of whom don't write software. ${ARTICLE_BRIEF}
Explain any technical word the first time. Lead with the human side of the problem, then how it was solved.`,
  metrics: [],
  tracksFollowers: false,
  publishing: "assisted",
  connect: {
    type: "fields",
    fields: [{ key: "handle", label: "Your Medium name", placeholder: "@yourname", help: "The part of your profile address after medium.com/." }],
    async connect({ handle }) {
      const name = handle.replace(/^(https?:\/\/)?(www\.)?medium\.com\//i, "").replace(/^@/, "").replace(/[/?].*$/, "");
      if (!/^[\w.-]+$/.test(name)) throw new AppError("invalid", "Enter your Medium name, like @yourname.");
      return { profile: { externalId: `@${name.toLowerCase()}`, handle: `@${name}`, name } };
    },
  },
  composeUrl: () => "https://medium.com/new-story",
};
