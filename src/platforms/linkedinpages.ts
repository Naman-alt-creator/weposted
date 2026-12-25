import { call, query } from "./http";
import { headers, linkedin, linkedinOAuth, REST } from "./linkedin";
import type { Platform } from "./types";

// Pages need LinkedIn's Community Management API, which it grants only to an app that uses nothing else.
// That is why this is a second app beside the one for personal profiles.
const NAME = "LinkedIn Pages";
const ROLES = ["ADMINISTRATOR", "CONTENT_ADMINISTRATOR"]; // the ones that may post
const get = async <T>(path: string, token: string) => (await call<T>(`${REST}/${path}`, { platform: NAME, token, headers: headers() })).data;
type Role = { role?: string; organization?: string; organizationalTarget?: string };

export const linkedinpages: Platform = {
  ...linkedin,
  id: "linkedinpages",
  name: NAME,
  metrics: ["impressions", "reach", "likes", "comments", "shares", "clicks"],
  tracksFollowers: true,
  advice: [
    { text: "The time people spend reading counts when LinkedIn orders its feed, so give them a reason to read to the end.", from: "https://www.linkedin.com/blog/engineering/feed/leveraging-dwell-time-to-improve-member-experiences-on-the-linkedin-feed" },
    { text: "LinkedIn shows fewer recycled posts and fewer posts made only to collect clicks or comments. Say something specific from real work, and don't ask for likes or comments for their own sake.", from: "https://news.linkedin.com/2026/ImprovingTheFeed" },
    { text: "People follow a company for what it does for them. Lead with the customer's side of the news." },
  ],
  brief: `A post on a company's LinkedIn Page, written as the company ("we"), for customers and people considering the product. 60-180 words.
The first line must earn the click on "see more" (under about 200 characters). Share what changed for customers, what you learned building it, or a decision and its reason. Pages sound like adverts by default, so be as concrete as a person would be.
Short paragraphs with blank lines between them. At most 3 relevant hashtags at the end, or none. No Markdown: LinkedIn shows it as plain characters.
Format "document": parts hold the copy for each slide of a PDF carousel (5-10 slides), text is the post above it, and title is the document title.`,
  connect: linkedinOAuth({
    envPrefix: "LINKEDIN_PAGES",
    scopes: () => ["r_organization_social", "w_organization_social", "rw_organization_admin"],
    async destinations(token) {
      const { elements = [] } = await get<{ elements?: Role[] }>("organizationAcls?q=roleAssignee&state=APPROVED&count=100", token);
      const urns = [...new Set(elements.filter((e) => ROLES.includes(e.role ?? "")).flatMap((e) => e.organization ?? e.organizationalTarget ?? []))];
      return Promise.all(urns.slice(0, 30).map(async (urn) => {
        const o = await get<{ localizedName?: string; vanityName?: string }>(`organizations/${urn.split(":").at(-1)}`, token);
        return { externalId: urn, handle: o.localizedName ?? o.vanityName ?? "LinkedIn Page", name: o.vanityName ? `linkedin.com/company/${o.vanityName}` : "" };
      }));
    },
  }),
  async fetchMetrics(s, id) {
    const which = id.includes(":ugcPost:") ? "ugcPosts" : "shares";
    const { elements } = await get<{ elements?: { totalShareStatistics?: Record<string, number> }[] }>(
      `organizationalEntityShareStatistics?q=organizationalEntity&organizationalEntity=${encodeURIComponent(s.externalId)}&${which}=List(${encodeURIComponent(id)})`, s.token);
    const n = elements?.[0]?.totalShareStatistics;
    return n ? { impressions: n.impressionCount, reach: n.uniqueImpressionsCount, likes: n.likeCount, comments: n.commentCount, shares: n.shareCount, clicks: n.clickCount } : {};
  },
  fetchFollowers: async (s) => (await get<{ firstDegreeSize?: number }>(query(`networkSizes/${encodeURIComponent(s.externalId)}`, { edgeType: "COMPANY_FOLLOWED_BY_MEMBER" }), s.token)).firstDegreeSize ?? 0,
};
