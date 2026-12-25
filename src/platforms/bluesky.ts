import { AppError, PlatformError } from "@/core/errors";
import { call, query } from "./http";
import { countGraphemes, hashtags, URLS } from "./text";
import type { Platform, PublishContext, PublishMedia } from "./types";

const NAME = "Bluesky";
const API = "https://bsky.social/xrpc";
/** Likes, replies and followers are public here, so reading them doesn't use the person's password. */
const PUBLIC = "https://public.api.bsky.app/xrpc";
const APP_PASSWORD = /^[a-z0-9]{4}(-[a-z0-9]{4}){3}$/;

type Ref = { uri: string; cid: string };
type Profile = { handle: string; displayName?: string; avatar?: string; followersCount?: number };
type Feature = { $type: string; uri?: string; tag?: string; did?: string };

/** "@ana", "ana.bsky.social" and a profile link all mean the same person. */
const cleanHandle = (s: string) => {
  const h = s.trim().replace(/^https?:\/\/bsky\.app\/profile\//i, "").replace(/^@/, "").replace(/\/.*$/, "").toLowerCase();
  return h.includes(".") || h.startsWith("did:") ? h : `${h}.bsky.social`;
};

const signIn = async (identifier: string, password: string) =>
  (await call<{ accessJwt: string; did: string; handle: string }>(`${API}/com.atproto.server.createSession`, { platform: NAME, json: { identifier, password } })).data;

const profileOf = async (did: string) => (await call<Profile>(query(`${PUBLIC}/app.bsky.actor.getProfile`, { actor: did }), { platform: NAME })).data;

const findPerson = async (handle: string) => {
  try {
    return (await call<{ did: string }>(query(`${PUBLIC}/com.atproto.identity.resolveHandle`, { handle }), { platform: NAME })).data.did;
  } catch {
    return null; // nobody by that name: it stays plain text
  }
};

/** Bluesky doesn't find links, tags or people in the text itself. They are sent alongside it, as byte positions. */
async function facets(text: string) {
  const out: { index: { byteStart: number; byteEnd: number }; features: Feature[] }[] = [];
  const mark = (at: number, part: string, feature: Feature) => {
    const byteStart = Buffer.byteLength(text.slice(0, at));
    out.push({ index: { byteStart, byteEnd: byteStart + Buffer.byteLength(part) }, features: [feature] });
  };
  const taken: [number, number][] = [];
  for (const m of text.matchAll(URLS)) {
    const url = m[0].replace(/[.,;:!?]+$/, "");
    taken.push([m.index, m.index + m[0].length]);
    mark(m.index, url, { $type: "app.bsky.richtext.facet#link", uri: url });
  }
  const free = (at: number) => !taken.some(([a, b]) => at >= a && at < b);
  let from = 0;
  for (const tag of hashtags(text)) {
    let at = text.indexOf(tag, from);
    while (at >= 0 && !free(at)) at = text.indexOf(tag, at + 1);
    if (at < 0) continue;
    from = at + tag.length;
    mark(at, tag, { $type: "app.bsky.richtext.facet#tag", tag: tag.slice(1) });
  }
  for (const m of text.matchAll(/(?<![\p{L}\p{N}_.@/])@(?:[a-z0-9-]+\.)+[a-z]{2,}/giu)) {
    if (!free(m.index)) continue;
    const did = await findPerson(m[0].slice(1).toLowerCase());
    if (did) mark(m.index, m[0], { $type: "app.bsky.richtext.facet#mention", did });
  }
  return out;
}

async function uploadFile(token: string, m: PublishMedia) {
  const file = await m.read(m.kind === "image" ? { maxBytes: 2_000_000 } : undefined);
  const { data } = await call<{ blob: unknown }>(`${API}/com.atproto.repo.uploadBlob`, {
    platform: NAME, method: "POST", token, headers: { "content-type": file.mime }, body: new Uint8Array(file.data), timeoutMs: 120_000,
  });
  return data.blob;
}

async function embed(c: PublishContext, token: string) {
  if (!c.media.length) return undefined;
  const files = [];
  for (const [i, m] of c.media.entries()) {
    const blob = await c.step(`media:${i}`, () => uploadFile(token, m));
    files.push({ m, blob, shape: m.width && m.height ? { aspectRatio: { width: m.width, height: m.height } } : {} });
  }
  const [first] = files;
  if (first.m.kind === "video") return { $type: "app.bsky.embed.video", video: first.blob, alt: first.m.alt, ...first.shape };
  return { $type: "app.bsky.embed.images", images: files.map((f) => ({ image: f.blob, alt: f.m.alt, ...f.shape })) };
}

export const bluesky: Platform = {
  id: "bluesky",
  name: NAME,
  maxText: 300,
  measure: countGraphemes,
  formats: [
    { id: "post", name: "Post", body: "single", media: { min: 0, max: 4, kinds: ["image", "video"] } },
    { id: "thread", name: "Thread", body: "thread", media: { min: 0, max: 4, kinds: ["image", "video"] } },
  ],
  mediaRules: {
    imageMimes: ["image/jpeg", "image/png", "image/webp"], videoMimes: ["video/mp4"],
    maxImageBytes: 30_000_000, maxVideoBytes: 50_000_000, videoMs: [1, 10 * 60_000], videoAlone: true,
  },
  advice: [
    { text: "People choose their own feeds, and many of those pick posts by keyword. Name the subject in plain words in the text.", from: "https://bsky.social/about/blog/7-27-2023-custom-feeds" },
    { text: "Describe every picture. Many readers there expect it." },
  ],
  brief: `Bluesky post. Hard limit 300 characters per post, and links count in full. Plain, friendly and specific, like talking to people who build things: say what happened and why it matters. No hype, no growth-hack hooks, no engagement bait.
At most one or two hashtags, and only ones people follow. Format "post": put everything in text. Format "thread": 2-6 posts in parts, the first one standing alone. Don't number the posts.
Prefer a single post when the idea fits.`,
  metrics: ["likes", "comments", "shares", "saves"],
  tracksFollowers: true,
  publishing: "api",
  connect: {
    type: "fields",
    fields: [
      { key: "handle", label: "Your Bluesky handle", placeholder: "you.bsky.social" },
      {
        key: "password", label: "App password", placeholder: "xxxx-xxxx-xxxx-xxxx", secret: true,
        help: "A separate password just for WePosted. You can delete it in Bluesky at any time.",
        link: { label: "Make one in Bluesky", url: "https://bsky.app/settings/app-passwords" },
      },
    ],
    async connect({ handle, password }) {
      // An app password can't change the account or delete it. The real one can, so it is never accepted.
      if (!APP_PASSWORD.test(password)) throw new AppError("invalid", "That isn't an app password. It looks like xxxx-xxxx-xxxx-xxxx. Don't use the password you sign in with.");
      const me = await signIn(cleanHandle(handle), password).catch((e) => {
        if (e instanceof PlatformError && (e.kind === "auth" || e.kind === "invalid")) throw new AppError("invalid", "Bluesky didn't accept that handle and app password. Check both and try again.");
        throw e;
      });
      const p: Partial<Profile> = await profileOf(me.did).catch(() => ({})); // the name and picture are only decoration
      return { profile: { externalId: me.did, handle: me.handle, name: p.displayName || me.handle, avatar: p.avatar }, secret: password };
    },
  },
  firstComment: true,
  async publish(c) {
    // The sign-in lasts a couple of hours, so each attempt starts its own and nothing is stored.
    const { accessJwt: token } = await signIn(c.externalId, c.token);
    const files = await embed(c, token);
    const texts = [...(c.format === "thread" ? c.content.parts : [c.content.text]), ...(c.firstComment ? [c.firstComment] : [])];
    const refs: Ref[] = [];
    for (const [i, text] of texts.entries()) {
      const marks = await facets(text);
      refs.push(
        await c.commit(`post:${i}`, async () => {
          const { data } = await call<Partial<Ref>>(`${API}/com.atproto.repo.createRecord`, {
            platform: NAME, token, commit: true,
            json: {
              repo: c.externalId, collection: "app.bsky.feed.post",
              record: {
                $type: "app.bsky.feed.post", text, createdAt: new Date().toISOString(),
                ...(marks.length ? { facets: marks } : {}), ...(i === 0 && files ? { embed: files } : {}), ...(i > 0 ? { reply: { root: refs[0], parent: refs[i - 1] } } : {}),
              },
            },
          });
          if (!data.uri || !data.cid) throw new PlatformError("uncertain", "Bluesky accepted the post but returned no address. Check Bluesky to see it.");
          return { uri: data.uri, cid: data.cid };
        }),
      );
    }
    return { externalId: refs[0].uri, url: `https://bsky.app/profile/${c.handle}/post/${refs[0].uri.split("/").pop()}` };
  },
  async fetchMetrics(_s, uri) {
    const { data } = await call<{ posts: Record<string, number>[] }>(query(`${PUBLIC}/app.bsky.feed.getPosts`, { uris: uri }), { platform: NAME });
    const p = data.posts?.[0];
    if (!p) return {};
    return { likes: p.likeCount, comments: p.replyCount, shares: (p.repostCount ?? 0) + (p.quoteCount ?? 0), saves: p.bookmarkCount };
  },
  fetchFollowers: async (s) => (await profileOf(s.externalId)).followersCount ?? 0,
};
