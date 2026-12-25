import type { PaidPlan } from "./types";
import { plural } from "./format";

/** What a plan includes, in the words of the price list. */
export const includes = (p: PaidPlan) => [
  plural(p.brands ?? 0, "brand"),
  p.channels ? `Up to ${p.channels} connected channels` : "All 30 channels",
  `${p.drafts} AI drafts a month`,
  p.ownAppOnly ? "X through your own X app" : `${p.paidPosts} X posts a month, ${p.paidLinks} with a link`,
  ...(p.learning ? ["Learns from your edits"] : []),
  ...(p.team ? ["Unlimited teammates", "Approval links for clients"] : []),
];
