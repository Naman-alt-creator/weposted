import type { PaidPlan } from "./types";
import { plural } from "./format";

/** What a plan includes, in the words of the price list. */
export const includes = (p: PaidPlan) => [
  plural(p.brands ?? 0, "brand"),
  p.channels ? `Up to ${p.channels} connected channels` : "No limit on connected channels",
  `${p.drafts} AI drafts a month`,
  `${p.pictures} AI pictures a month`,
  `${p.articles} articles a month for your site`,
  `${p.replies} Reddit replies a month`,
  `${p.tracked} questions tracked in AI answers`,
  "Daily SEO checks",
  `${p.answers} AEO checks a month`,
  `${p.fixes} pull requests with site fixes a month`,
  `${p.paidPosts} X posts a month, ${p.paidLinks} with a link`,
  ...(p.learning ? ["Learns from your edits"] : []),
  ...(p.team ? ["Unlimited teammates", "Approval links for clients"] : []),
];
