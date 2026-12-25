import { z } from "zod";
import { AppError, PlatformError } from "@/core/errors";
import { normalizeUrl } from "@/core/safe-fetch";
import { firstLink, uploadAll } from "./blog";
import { call, fileOf, published, query } from "./http";
import { countChars } from "./text";
import type { Platform, PublishContext, PublishMedia } from "./types";

// https://join-lemmy.org/docs/contributors/04-api.html
const NAME = "Lemmy";
const api = <T>(server: string, path: string, o: Omit<Parameters<typeof call>[1], "platform" | "userHost"> = {}) =>
  call<T>(`https://${server}${path}`, { platform: NAME, userHost: true, ...o }).then((r) => r.data);

type Me = { my_user?: { local_user_view: { person: { id: number; name: string; display_name?: string; avatar?: string } } } };
type Community = { community: { id: number; name: string; title: string; actor_id: string } };
type View = { post_view?: { post: { id: number; ap_id: string }; counts: { comments: number; upvotes: number } } };

async function upload(c: PublishContext, m: PublishMedia): Promise<string> {
  const f = await fileOf(m, { maxBytes: 8_000_000 });
  const body = new FormData();
  body.set("images[]", f.blob, f.name);
  const { files } = await api<{ files?: { file: string }[] }>(c.meta.server, "/pictrs/image", { token: c.token, body, timeoutMs: 120_000 });
  if (!files?.[0]) throw new PlatformError("invalid", "This Lemmy server didn't accept the picture.");
  return `https://${c.meta.server}/pictrs/image/${files[0].file}`;
}

export const lemmy: Platform = {
  id: "lemmy",
  name: NAME,
  group: "community",
  maxText: 10_000,
  measure: countChars,
  maxTitle: 200,
  formats: [{ id: "post", name: "Post", body: "single", media: { min: 0, max: 10, kinds: ["image"] } }],
  titleRequired: ["post"],
  mediaRules: { imageMimes: ["image/jpeg", "image/png", "image/webp", "image/gif"], videoMimes: [], maxImageBytes: 30_000_000, maxVideoBytes: 0 },
  advice: [
    { text: "Communities are run by volunteers with their own rules. Read them before you post." },
    { text: "Stay to answer. A post whose author disappears reads as an advert." },
  ],
  brief: `A post in a Lemmy community, a forum run by volunteers whose readers vote. Hard limit 10,000 characters, best under 300 words, in Markdown.
The title says plainly what this is, under 120 characters, without hype or emoji. Say early that it is your own project. Explain what it does, how it works and what is missing, then ask one real question. No hashtags and no call to follow or sign up.`,
  metrics: ["likes", "comments"],
  tracksFollowers: false,
  publishing: "api",
  connect: {
    type: "fields",
    fields: [
      { key: "server", label: "Your Lemmy server", placeholder: "lemmy.world" },
      { key: "user", label: "Username or email" },
      { key: "password", label: "Password", secret: true, help: "Lemmy has no app passwords. WePosted uses this once to sign in and doesn't keep it." },
      { key: "code", label: "6-digit code", optional: true, help: "Only if your account uses two-factor sign-in." },
    ],
    async connect({ server: typed, user, password, code }) {
      const server = normalizeUrl(typed.trim().match(/^@?[^@\s/]+@([^@\s/]+)$/)?.[1] ?? typed).host.toLowerCase();
      const { jwt } = await api<{ jwt?: string }>(server, "/api/v3/user/login", { json: { username_or_email: user, password, ...(code ? { totp_2fa_token: code } : {}) } }).catch((e) => {
        if (e instanceof PlatformError && /totp|2fa/i.test(e.message)) throw new AppError("invalid", "Enter the current 6-digit code from your authenticator app.");
        if (e instanceof PlatformError && /incorrect_login|couldnt_find|password/i.test(e.message)) throw new AppError("invalid", "Lemmy didn't accept that username and password.");
        if (e instanceof PlatformError && e.kind !== "rate_limit") throw new AppError("invalid", `WePosted couldn't sign in to a Lemmy server at ${server}. Check the address.`);
        throw e;
      });
      if (!jwt) throw new AppError("invalid", "Lemmy didn't sign you in. Confirm your email address there first.");
      const { my_user } = await api<Me>(server, "/api/v3/site", { token: jwt });
      if (!my_user) throw new AppError("invalid", `${server} signed you in but wouldn't show your profile.`);
      const p = my_user.local_user_view.person;
      const address = `${p.name}@${server}`;
      return { profile: { externalId: address, handle: address, name: p.display_name || p.name, avatar: p.avatar, meta: { server } }, secret: jwt };
    },
  },
  settings: z.object({ community: z.string().min(1).meta({ title: "Community", description: "The communities you have joined." }) }),
  choices: {
    async community(s) {
      const { communities } = await api<{ communities: Community[] }>(s.meta.server, query("/api/v3/community/list", { type_: "Subscribed", limit: "50" }), { token: s.token });
      return communities.map(({ community: c }) => ({ id: String(c.id), name: `${c.title} (${c.name}@${new URL(c.actor_id).host})` }));
    },
  },
  async publish(c) {
    const [cover, ...rest] = await uploadAll(c, (m) => upload(c, m));
    const url = cover ?? firstLink(c.content.text);
    return c.commit("post", async () => {
      const { post_view: v } = await api<View>(c.meta.server, "/api/v3/post", {
        token: c.token, commit: true,
        json: {
          name: c.content.title, community_id: Number(c.settings.community),
          body: [c.content.text, ...rest.map((u, i) => `![${c.media[i + 1].alt.replace(/[[\]\n]/g, " ")}](${u})`)].join("\n\n"),
          ...(url ? { url } : {}), ...(cover && c.media[0].alt ? { alt_text: c.media[0].alt.slice(0, 1500) } : {}),
        },
      });
      return { externalId: published(NAME, v?.post.id), url: v?.post.ap_id };
    });
  },
  async fetchMetrics(s, id) {
    const { post_view: v } = await api<View>(s.meta.server, query("/api/v3/post", { id }), { token: s.token });
    return { likes: v?.counts.upvotes, comments: v?.counts.comments };
  },
};
