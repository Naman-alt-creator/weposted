import { AppError } from "@/core/errors";
import { countChars } from "./text";
import type { Platform } from "./types";

// Reddit approves apps one by one before they may use its API, so WePosted writes the post and the person submits it.
export const reddit: Platform = {
  id: "reddit",
  name: "Reddit",
  group: "community",
  maxText: 40_000,
  measure: countChars,
  maxTitle: 300,
  formats: [{ id: "post", name: "Post", body: "single", media: { min: 0, max: 20, kinds: ["image", "video"] } }],
  titleRequired: ["post"],
  mediaRules: {
    imageMimes: ["image/jpeg", "image/png", "image/gif", "image/webp"], videoMimes: ["video/mp4", "video/quicktime"], maxImageBytes: 20_000_000, maxVideoBytes: 1_000_000_000, videoAlone: true,
  },
  threads: true,
  advice: [
    { text: "Reddit treats repeated or unrelated promotion as spam. Post once, where the subject belongs.", from: "https://support.reddithelp.com/hc/en-us/articles/360043504051-Spam" },
    { text: "Every community has its own rules. Read them before you post." },
  ],
  brief: `A Reddit post, read by people who downvote anything that sounds like marketing. 100-300 words of plain text.
The title is a plain statement or an honest question under 120 characters. Say early that it is your own project. Give the useful part in the post itself: what you learned, the numbers from the original, what went wrong. One link at most, near the end. Finish with a question you really want answered. No hashtags, no emoji, no call to sign up.`,
  metrics: [],
  tracksFollowers: false,
  publishing: "assisted",
  connect: {
    type: "fields",
    fields: [{ key: "community", label: "Subreddit", placeholder: "r/selfhosted", help: "Read its rules on self-promotion first. Add each subreddit you post in separately." }],
    async connect({ community }) {
      const name = community.replace(/^(https?:\/\/)?(\w+\.)?reddit\.com/i, "").replace(/^\/?r\//i, "").replace(/[/?].*$/, "");
      if (!/^\w{2,21}$/.test(name)) throw new AppError("invalid", "Enter a subreddit, like r/selfhosted.");
      return { profile: { externalId: name.toLowerCase(), handle: `r/${name}`, name: `r/${name}` } };
    },
  },
  composeUrl: (a) => `https://www.reddit.com/r/${a.externalId}/submit`,
};
