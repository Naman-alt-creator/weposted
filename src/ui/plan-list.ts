import type { PaidPlan } from "./types";
import { plural } from "./format";

/** What a plan includes, in the words of the price list. */
export const includes = (p: PaidPlan) => [
  "1 brand, with one account on each channel",
  `${p.drafts} AI drafts a month`,
  `${p.pictures} AI pictures a month`,
  `${p.articles} articles a month for your site`,
  `${p.replies} Reddit replies a month`,
  `${p.tracked} questions tracked in AI answers, twice a month`,
  "Daily SEO checks",
  `${p.answers} checks a month of what your pages answer`,
  `${p.fixes} pull requests a month, with up to 5 site fixes in each`,
  `${p.paidPosts} X posts a month${p.paidLinks ? `, ${p.paidLinks} with a link` : ", without links"}`,
  ...(p.learning ? ["Learns from your edits"] : []),
];
