import { AppError, PlatformError, StillProcessing } from "@/core/errors";
import { uploadAll } from "./blog";
import { call, fileOf, published, query, refused } from "./http";
import { countChars } from "./text";
import type { Platform, PublishContext, PublishMedia } from "./types";

// https://docs.whop.com/api-reference
const NAME = "Whop";
const api = async <T>(path: string, key: string, o: Partial<Parameters<typeof call>[1]> = {}) =>
  (await call<T>(`https://api.whop.com/api/v1/${path}`, { platform: NAME, token: key, headers: { "api-version-date": "2026-12-23" }, ...o })).data;
type Forum = { id: string; experience: { id: string; name: string } };
type File = { id: string; upload_status?: string; upload_url?: string | null; upload_headers?: Record<string, string> };

/** Whop hands out an address for each file, and the bytes go there without the key. */
async function upload(c: PublishContext, m: PublishMedia): Promise<string> {
  const f = await fileOf(m, m.kind === "image" ? { maxBytes: 9_500_000 } : undefined);
  const file = await api<File>("files", c.token, { json: { filename: f.name, byte_size: f.data.length, visibility: "public" } });
  if (!file.upload_url) throw new PlatformError("temporary", "Whop gave no place to upload this file.");
  await call(file.upload_url, { platform: NAME, method: "PUT", headers: { "content-type": f.mime, ...Object.fromEntries(Object.entries(file.upload_headers ?? {}).map(([k, v]) => [k.toLowerCase(), v])) }, body: new Uint8Array(f.data), timeoutMs: 180_000 });
  return file.id;
}

export const whop: Platform = {
  id: "whop",
  name: NAME,
  group: "community",
  maxText: 10_000, // Whop names no limit. Nobody reads a longer forum post
  measure: countChars,
  formats: [{ id: "post", name: "Forum post", body: "single", media: { min: 0, max: 10, kinds: ["image", "video"] } }],
  mediaRules: { imageMimes: ["image/jpeg", "image/png", "image/gif", "image/webp"], videoMimes: ["video/mp4", "video/quicktime"], maxImageBytes: 30_000_000, maxVideoBytes: 100_000_000 },
  advice: [
    { text: "Members often pay to be there. Give them something they can use today, not an advert." },
    { text: "Ask for one reply, such as their own result. Answers bring other members back." },
  ],
  brief: `A forum post in the person's own Whop community, read by members who often pay to be there. Best at 60-200 words, up to 10,000 characters.
Start with what members get from it. Short paragraphs and simple Markdown: **bold**, lists and links work. Speak as the owner to people who already joined, never as an advert. End with one easy thing to answer. No hashtags.`,
  metrics: ["impressions", "likes", "comments"],
  tracksFollowers: false,
  publishing: "api",
  connect: {
    type: "fields",
    fields: [
      { key: "key", label: "API key", secret: true, help: "In Whop's developer page, create an Account API key that may read forums and create forum posts.", link: { label: "Open Whop's developer page", url: "https://whop.com/dashboard/developer" } },
      { key: "forum", label: "Forum name", optional: true, help: "Only needed if you have more than one." },
    ],
    async connect({ key, forum }) {
      const no = refused("Whop didn't accept this API key. Copy it again, and allow it to read forums and create forum posts.");
      const account = await api<{ id: string; title?: string | null; business_name?: string | null }>("accounts/me", key).catch(no);
      const { data } = await api<{ data: Forum[] }>(query("forums", { account_id: account.id, first: "100" }), key).catch(no);
      if (!data.length) throw new AppError("invalid", "This Whop has no forum yet. Add the Forums app to it first.");
      const pick = forum ? data.find((f) => f.experience.name.toLowerCase() === forum.trim().toLowerCase()) : data.length === 1 ? data[0] : undefined;
      if (!pick) throw new AppError("invalid", `${forum ? "This key can't see that forum." : "You have more than one forum."} Enter one of: ${data.map((f) => f.experience.name).join(", ")}.`);
      return { profile: { externalId: pick.experience.id, handle: pick.experience.name, name: account.title || account.business_name || pick.experience.name }, secret: key };
    },
  },
  async publish(c) {
    const ids = await uploadAll(c, (m) => upload(c, m));
    const since = await c.step("since", async () => Date.now());
    for (const id of ids) {
      const { upload_status: status } = await api<File>(`files/${id}`, c.token);
      if (status === "failed") throw new PlatformError("invalid", "Whop couldn't process this file.");
      if (status === "ready") continue;
      if (Date.now() - since > 30 * 60_000) throw new PlatformError("invalid", "Whop took too long to process this file.");
      throw new StillProcessing(10_000, "file");
    }
    return c.commit("post", async () => {
      const post = await api<{ id?: string }>("forum_posts", c.token, { commit: true, json: { experience_id: c.externalId, content: c.content.text, ...(ids.length ? { attachments: ids.map((id) => ({ id })) } : {}) } });
      return { externalId: published(NAME, post.id) };
    });
  },
  async fetchMetrics(s, id) {
    const p = await api<{ view_count?: number | null; like_count?: number | null; comment_count?: number }>(`forum_posts/${id}`, s.token);
    return { impressions: p.view_count ?? undefined, likes: p.like_count ?? undefined, comments: p.comment_count };
  },
};
