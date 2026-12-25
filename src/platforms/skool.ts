import { AppError } from "@/core/errors";
import { countChars } from "./text";
import type { Platform } from "./types";

// Skool has no public API. Its Zapier app invites members and passes on their answers, but can't post (https://help.skool.com).
export const skool: Platform = {
  id: "skool",
  name: "Skool",
  group: "community",
  maxText: 10_000, // Skool names no limit. Nobody reads a longer community post
  measure: countChars,
  formats: [{ id: "post", name: "Community post", body: "single", media: { min: 0, max: 10, kinds: ["image", "video"] } }],
  titleRequired: ["post"],
  mediaRules: { imageMimes: ["image/jpeg", "image/png", "image/gif", "image/webp"], videoMimes: ["video/mp4", "video/quicktime"], maxImageBytes: 30_000_000, maxVideoBytes: 1_000_000_000 },
  advice: [
    { text: "Members earn points when others like their posts and comments, so a post that is easy to answer gets a group talking." },
    { text: "Teach one thing or ask one thing. A post that does both gets neither." },
  ],
  brief: `A post in the person's own Skool community, read by members who joined to learn. A title of up to 70 characters that says what they get, then 80-250 words.
Open with the point, use short paragraphs, and give one step they can take today. Warm and direct, like a teacher who knows the group. Plain text, no Markdown, no hashtags. End with one specific question.`,
  metrics: [],
  tracksFollowers: false,
  publishing: "assisted",
  connect: {
    type: "fields",
    fields: [{ key: "group", label: "Group address", placeholder: "skool.com/your-group" }],
    async connect({ group }) {
      const name = group.trim().replace(/^(https?:\/\/)?(www\.)?skool\.com\//i, "").replace(/[/?#].*$/, "").toLowerCase();
      if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) throw new AppError("invalid", "Enter your group's address, like skool.com/your-group.");
      return { profile: { externalId: name, handle: `skool.com/${name}`, name } };
    },
  },
  composeUrl: (a) => `https://www.skool.com/${a.externalId}`,
};
