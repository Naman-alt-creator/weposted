import { AppError } from "@/core/errors";
import { normalizeUrl } from "@/core/safe-fetch";
import { countChars } from "./text";
import type { Platform } from "./types";

// Substack's official Developer API only reads public profile data (https://substack.com/api-tos), so WePosted
// doesn't publish there. It writes the piece, and at the scheduled time asks the person to paste it in.
export const substack: Platform = {
  id: "substack",
  name: "Substack",
  group: "blog",
  maxText: 100_000,
  measure: countChars,
  formats: [
    { id: "article", name: "Article or newsletter", body: "single", media: { min: 0, max: 20, kinds: ["image", "video"] } },
    { id: "note", name: "Note", body: "single", media: { min: 0, max: 6, kinds: ["image", "video"] } },
  ],
  titleRequired: ["article"],
  mediaRules: {
    imageMimes: ["image/jpeg", "image/png", "image/gif", "image/webp"], videoMimes: ["video/mp4", "video/quicktime"],
    maxImageBytes: 30_000_000, maxVideoBytes: 1_000_000_000,
  },
  advice: [
    { text: "It goes to people who chose to hear from you, so there is no feed to beat. Being worth their time is what counts." },
    { text: "A question readers can answer by replying keeps them opening the next one." },
  ],
  brief: `Substack. Format "article": a newsletter piece of 400-900 words in Markdown with a title, an opening that draws the reader in, 2-4 short sections with ## headings, and a closing thought that invites a reply or a subscription.
Expand by explaining the reasoning already in the original. Never pad, and never invent examples, numbers, quotes or events to reach a length: a shorter honest piece is better.
Format "note": a short, thoughtful remark of 1-3 paragraphs without a title.`,
  metrics: [],
  tracksFollowers: false,
  publishing: "assisted",
  connect: {
    type: "fields",
    fields: [{ key: "address", label: "Publication address", placeholder: "name.substack.com" }],
    async connect({ address }) {
      const host = normalizeUrl(address).hostname.toLowerCase();
      if (!host.includes(".") || host === "substack.com" || host === "www.substack.com") throw new AppError("invalid", "Enter your publication's address, like name.substack.com.");
      return { profile: { externalId: host, handle: host, name: host.replace(/\.substack\.com$/, "") } };
    },
  },
  composeUrl: (a) => `https://${a.externalId}/publish/post`,
};
