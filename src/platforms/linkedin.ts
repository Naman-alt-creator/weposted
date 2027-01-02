import { PlatformError, StillProcessing } from "@/core/errors";
import { call, inSeconds, query } from "./http";
import { countChars } from "./text";
import type { MetricValues, OAuthSpec, Platform, PublishContext, PublishMedia } from "./types";

const NAME = "LinkedIn";
export const REST = "https://api.linkedin.com/rest";
// LinkedIn retires API versions about a year after release: https://learn.microsoft.com/linkedin/marketing/versioning
const version = () => process.env.LINKEDIN_API_VERSION || "202611";
export const headers = () => ({ "linkedin-version": version(), "x-restli-protocol-version": "2.0.0" });
// Post analytics needs a permission LinkedIn grants separately, so it is off unless the app has it.
const analytics = () => process.env.LINKEDIN_ANALYTICS === "true";

/** LinkedIn's "little text" format: reserved characters are escaped and hashtags use a template. */
export function toLittleText(text: string): string {
  const escape = (s: string) => s.replace(/[\\|{}@[\]()<>#*_~]/g, "\\$&");
  const tag = /(?<![\p{L}\p{N}_&/])#([\p{L}\p{N}]*\p{L}[\p{L}\p{N}]*)/gu;
  let out = "";
  let at = 0;
  for (const m of text.matchAll(tag)) {
    out += escape(text.slice(at, m.index)) + `{hashtag|\\#|${m[1]}}`;
    at = m.index + m[0].length;
  }
  return out + escape(text.slice(at));
}

async function putFile(url: string, data: Buffer, token?: string, mime = "application/octet-stream") {
  const res = await call(url, { platform: NAME, method: "PUT", body: new Uint8Array(data), token, headers: { "content-type": mime }, timeoutMs: 120_000 });
  return res.headers.get("etag")?.replace(/^"|"$/g, "") ?? "";
}

async function uploadSimple(c: PublishContext, m: PublishMedia, kind: "image" | "document") {
  const { data } = await call<{ value: Record<string, string> }>(`${REST}/${kind}s?action=initializeUpload`, {
    platform: NAME, token: c.token, headers: headers(), json: { initializeUploadRequest: { owner: author(c) } },
  });
  const file = await m.read(kind === "image" ? { maxBytes: 8_000_000, jpeg: m.mime === "image/webp" } : {});
  await putFile(data.value.uploadUrl, file.data, c.token, file.mime);
  return data.value[kind];
}

async function uploadVideo(c: PublishContext, m: PublishMedia) {
  type Init = { value: { video: string; uploadToken: string; uploadInstructions: { uploadUrl: string; firstByte: number; lastByte: number }[] } };
  const { data: file } = await m.read();
  const { data } = await call<Init>(`${REST}/videos?action=initializeUpload`, {
    platform: NAME, token: c.token, headers: headers(),
    json: { initializeUploadRequest: { owner: author(c), fileSizeBytes: file.length, uploadCaptions: false, uploadThumbnail: false } },
  });
  const uploadedPartIds: string[] = [];
  for (const p of data.value.uploadInstructions) uploadedPartIds.push(await putFile(p.uploadUrl, file.subarray(p.firstByte, p.lastByte + 1)));
  await call(`${REST}/videos?action=finalizeUpload`, {
    platform: NAME, token: c.token, headers: headers(),
    json: { finalizeUploadRequest: { video: data.value.video, uploadToken: data.value.uploadToken, uploadedPartIds } },
  });
  return data.value.video;
}

/** Wait until LinkedIn has processed a file. Some apps may not read the status, so those wait a fixed minute. */
async function waitUntilReady(c: PublishContext, kind: "videos" | "documents", urn: string) {
  const since = await c.step("processing-since", async () => Date.now());
  try {
    const { data } = await call<{ status?: string }>(`${REST}/${kind}/${encodeURIComponent(urn)}`, { platform: NAME, token: c.token, headers: headers() });
    if (data.status === "AVAILABLE") return;
    if (data.status === "PROCESSING_FAILED") throw new PlatformError("invalid", "LinkedIn could not process this file.");
  } catch (e) {
    if (!(e instanceof PlatformError) || e.kind !== "invalid" || e.message.includes("could not process")) throw e;
    if (Date.now() - since >= 60_000) return;
  }
  if (Date.now() - since > 30 * 60_000) throw new PlatformError("invalid", "LinkedIn took too long to process this file.");
  throw new StillProcessing(20_000, kind === "videos" ? "video" : "document");
}

/** Pages are stored with their full name, people by their ID alone. */
const author = (c: { externalId: string }) => (c.externalId.startsWith("urn:") ? c.externalId : `urn:li:person:${c.externalId}`);

/** Signing in is the same for a person and for Pages. Only the permissions and what comes back differ. */
export const linkedinOAuth = (o: { envPrefix: string; scopes: () => string[]; destinations: OAuthSpec["destinations"] }): OAuthSpec => ({
  type: "oauth",
  envPrefix: o.envPrefix,
  usesRefreshToken: true,
  refreshBeforeMs: 7 * 86400_000,
  authorizeUrl: (a) =>
    query("https://www.linkedin.com/oauth/v2/authorization", { response_type: "code", client_id: a.clientId, redirect_uri: a.redirectUri, state: a.state, scope: o.scopes().join(" ") }),
  async exchange(a) {
    const { data } = await call("https://www.linkedin.com/oauth/v2/accessToken", {
      platform: NAME, form: { grant_type: "authorization_code", code: a.code, client_id: a.clientId, client_secret: a.clientSecret, redirect_uri: a.redirectUri },
    });
    return tokens(data);
  },
  async refresh(a) {
    if (!a.refreshToken) throw new PlatformError("auth", "LinkedIn access has ended. Reconnect the account.");
    const { data } = await call("https://www.linkedin.com/oauth/v2/accessToken", {
      platform: NAME, form: { grant_type: "refresh_token", refresh_token: a.refreshToken, client_id: a.clientId, client_secret: a.clientSecret },
    });
    return tokens(data);
  },
  destinations: o.destinations,
});

export const linkedin: Platform = {
  id: "linkedin",
  name: NAME,
  maxText: 3000,
  measure: countChars,
  formats: [
    { id: "post", name: "Post", body: "single", media: { min: 0, max: 20, kinds: ["image", "video"] } },
    { id: "document", name: "Document carousel", body: "outline", media: { min: 1, max: 1, kinds: ["document"] } },
  ],
  titleRequired: ["document"],
  mediaRules: {
    imageMimes: ["image/jpeg", "image/png", "image/gif", "image/webp"], videoMimes: ["video/mp4"],
    maxImageBytes: 30_000_000, maxVideoBytes: 500_000_000, videoMs: [3000, 30 * 60_000], videoAlone: true,
  },
  advice: [
    { text: "The time people spend reading counts when LinkedIn orders its feed, so give them a reason to read to the end.", from: "https://www.linkedin.com/blog/engineering/feed/leveraging-dwell-time-to-improve-member-experiences-on-the-linkedin-feed" },
    { text: "LinkedIn shows fewer recycled posts and fewer posts made only to collect clicks or comments. Say something specific from real work, and don't ask for likes or comments for their own sake.", from: "https://news.linkedin.com/2026/ImprovingTheFeed" },
    { text: "One idea per post, with the point in the first two lines." },
  ],
  brief: `LinkedIn post for a professional audience. 80-250 words. The first line must earn the click on "see more" (under about 200 characters).
Short paragraphs of 1-2 sentences with blank lines between them. One clear idea, and a concrete lesson or point of view. Stop when the point is made. End on a question only when the original does.
At most 3 relevant hashtags at the end, or none. No Markdown: LinkedIn shows it as plain characters.
Format "document": parts hold the copy for each slide of a PDF carousel (5-10 slides), text is the post above it, and title is the document title.`,
  // Read when asked, so screens never promise numbers this app may not read.
  get metrics(): Platform["metrics"] {
    return analytics() ? ["impressions", "reach", "likes", "comments", "shares"] : [];
  },
  tracksFollowers: false,
  publishing: "api",
  connect: linkedinOAuth({
    envPrefix: "LINKEDIN",
    scopes: () => ["openid", "profile", "w_member_social", ...(analytics() ? ["r_member_postAnalytics"] : [])],
    async destinations(token) {
      const { data } = await call<{ sub: string; name?: string; picture?: string }>("https://api.linkedin.com/v2/userinfo", { platform: NAME, token });
      return [{ externalId: data.sub, handle: data.name ?? "LinkedIn member", name: data.name ?? "", avatar: data.picture }];
    },
  }),
  async publish(c) {
    let content: unknown;
    const [first] = c.media;
    if (first?.kind === "document") {
      const urn = await c.step("document", () => uploadSimple(c, first, "document"));
      await waitUntilReady(c, "documents", urn);
      content = { media: { id: urn, title: c.content.title } };
    } else if (first?.kind === "video") {
      const urn = await c.step("video", () => uploadVideo(c, first));
      await waitUntilReady(c, "videos", urn);
      content = { media: { id: urn, ...(c.content.title ? { title: c.content.title } : {}) } };
    } else if (c.media.length) {
      const images: { id: string; altText: string }[] = [];
      for (const [i, m] of c.media.entries()) images.push({ id: await c.step(`image:${i}`, () => uploadSimple(c, m, "image")), altText: m.alt });
      content = images.length === 1 ? { media: images[0] } : { multiImage: { images } };
    }
    const externalId = await c.commit("post", async () => {
      const res = await call(`${REST}/posts`, {
        platform: NAME, token: c.token, headers: headers(), commit: true,
        json: {
          author: author(c), commentary: toLittleText(c.content.text), visibility: "PUBLIC",
          distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
          ...(content ? { content } : {}), lifecycleState: "PUBLISHED", isReshareDisabledByAuthor: false,
        },
      });
      const id = res.headers.get("x-restli-id");
      if (!id) throw new PlatformError("uncertain", "LinkedIn accepted the post but returned no ID. Check LinkedIn to see it.");
      return id;
    });
    return { externalId, url: `https://www.linkedin.com/feed/update/${externalId}/` };
  },
  async fetchMetrics(s, id) {
    if (!analytics()) return {};
    const kind = id.includes(":ugcPost:") ? "ugc" : "share";
    const wanted: [keyof MetricValues, string][] = [["impressions", "IMPRESSION"], ["reach", "MEMBERS_REACHED"], ["likes", "REACTION"], ["comments", "COMMENT"], ["shares", "RESHARE"]];
    const out: MetricValues = {};
    for (const [name, type] of wanted) {
      const { data } = await call<{ elements?: { count?: number }[] }>(
        `${REST}/memberCreatorPostAnalytics?q=entity&entity=(${kind}:${encodeURIComponent(id)})&queryType=${type}&aggregation=TOTAL`,
        { platform: NAME, token: s.token, headers: headers() },
      );
      const n = data.elements?.[0]?.count;
      if (typeof n === "number") out[name] = n;
    }
    return out;
  },
};

const tokens = (d: Record<string, unknown>) => ({
  accessToken: String(d.access_token), refreshToken: d.refresh_token as string | undefined, expiresAt: inSeconds(d.expires_in), scopes: d.scope as string | undefined,
});
