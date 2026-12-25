import { AppError } from "@/core/errors";
import { countChars } from "./text";
import type { Platform } from "./types";

// wall.post needs the "wall" permission, which VK gives to an app only in exceptional cases, by email (https://dev.vk.com/ru/method/wall.post).
export const vk: Platform = {
  id: "vk",
  name: "VK",
  maxText: 15_000,
  measure: countChars,
  formats: [{ id: "post", name: "Post", body: "single", media: { min: 0, max: 10, kinds: ["image", "video"] } }],
  mediaRules: { imageMimes: ["image/jpeg", "image/png", "image/gif"], videoMimes: ["video/mp4", "video/quicktime"], maxImageBytes: 30_000_000, maxVideoBytes: 1_000_000_000 },
  advice: [
    { text: "Most readers there use Russian. Write in the language your own followers speak." },
    { text: "A post can carry up to 10 photos and videos.", from: "https://dev.vk.com/ru/method/wall.post" },
  ],
  brief: `A VK post on the person's own page or community. Best at 40-150 words. The first two lines show before "Show more", so the point goes there.
Friendly and concrete, short paragraphs, one link at most, written out in full. Plain text, no Markdown. At most 3 hashtags at the end. Keep the language of the original.`,
  metrics: [],
  tracksFollowers: false,
  publishing: "assisted",
  connect: {
    type: "fields",
    fields: [{ key: "page", label: "Your page or community", placeholder: "vk.com/yourname" }],
    async connect({ page }) {
      const name = page.trim().replace(/^(https?:\/\/)?(www\.|m\.)?vk\.(com|ru)\//i, "").replace(/^@/, "").replace(/[/?#].*$/, "").toLowerCase();
      if (!/^[a-z0-9_.]+$/.test(name)) throw new AppError("invalid", "Enter your page's address, like vk.com/yourname.");
      return { profile: { externalId: name, handle: `vk.com/${name}`, name } };
    },
  },
  composeUrl: (a) => `https://vk.com/${a.externalId}`,
};
