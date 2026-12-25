import { AppError } from "@/core/errors";
import { ARTICLE_BRIEF, ARTICLE_MEDIA, splitTags, uploadAll } from "./blog";
import { call, fileOf, graphql, published, refused } from "./http";
import { countChars } from "./text";
import type { Platform, PublishContext, PublishMedia } from "./types";

// The endpoint and requests follow Hashnode's own command line tool, @hashnode/cli.
const NAME = "Hashnode";
const API = "https://gql-beta.hashnode.com";
const ask = <T>(token: string, query: string, variables: Record<string, unknown> = {}, commit = false) =>
  graphql<T>(API, { platform: NAME, token, query, variables, commit });

type Blog = { id: string; title?: string; displayTitle?: string; url: string };
const host = (url: string) => new URL(url).host.toLowerCase();

async function upload(c: PublishContext, m: PublishMedia): Promise<string> {
  const f = await fileOf(m, { maxBytes: 5_000_000 });
  const { createImageUploadURL: made } = await ask<{ createImageUploadURL: { presignedPut: { url: string; key: string } } }>(
    c.token, "mutation ($input: CreateImageUploadInput!) { createImageUploadURL(input: $input) { presignedPut { url cdnUrl key } } }", { input: { contentType: f.mime } });
  await call(made.presignedPut.url, { platform: NAME, method: "PUT", body: f.blob, headers: { "content-type": f.mime }, timeoutMs: 120_000 });
  const { confirmImageUpload: done } = await ask<{ confirmImageUpload: { cdnUrl: string } }>(
    c.token, "mutation ($input: ConfirmImageUploadInput!) { confirmImageUpload(input: $input) { ok cdnUrl } }", { input: { key: made.presignedPut.key } });
  return done.cdnUrl;
}

export const hashnode: Platform = {
  id: "hashnode",
  name: NAME,
  group: "blog",
  maxText: 100_000,
  measure: countChars,
  maxTitle: 250,
  formats: [{ id: "article", name: "Article", body: "single", media: { min: 0, max: 10, kinds: ["image"] } }],
  titleRequired: ["article"],
  mediaRules: ARTICLE_MEDIA,
  advice: [
    { text: "The post lives on your own blog, so it can be found through search for years. Use the words someone would type." },
    { text: "Explain one problem completely instead of touching on several." },
  ],
  brief: `A post on the person's own Hashnode developer blog. ${ARTICLE_BRIEF}
Technical and specific: the reasoning, the trade-offs and the code that matters. End with one line of up to 5 hashtags such as #javascript #postgresql. They become the post's tags.`,
  metrics: ["impressions", "likes", "comments"],
  tracksFollowers: true,
  publishing: "api",
  connect: {
    type: "fields",
    fields: [
      { key: "token", label: "Access token", secret: true, help: "Publishing from other apps needs Hashnode's Pro plan on the blog.", link: { label: "Open Hashnode's developer settings", url: "https://hashnode.com/settings/developer" } },
      { key: "blog", label: "Blog address", placeholder: "yourname.hashnode.dev", optional: true, help: "Only needed if you have more than one blog." },
    ],
    async connect({ token, blog }) {
      const { me } = await ask<{ me: { publications: { edges: { node: Blog }[] } } | null }>(
        token, "query { me { id publications(first: 50) { edges { node { id title displayTitle url } } } } }",
      ).catch(refused("Hashnode didn't accept this token. Copy it again, or make a new one."));
      const blogs = me?.publications.edges.map((e) => e.node) ?? [];
      if (!blogs.length) throw new AppError("invalid", "This Hashnode account has no blog yet. Create one on Hashnode first.");
      const wanted = blog.replace(/^https?:\/\//, "").replace(/\/.*$/, "").toLowerCase();
      const pick = wanted ? blogs.find((b) => host(b.url) === wanted) : blogs.length === 1 ? blogs[0] : undefined;
      if (!pick) throw new AppError("invalid", `${wanted ? "This token can't post to that blog." : "You have more than one blog."} Enter one of: ${blogs.map((b) => host(b.url)).join(", ")}.`);
      return { profile: { externalId: pick.id, handle: host(pick.url), name: pick.displayTitle || pick.title || host(pick.url) }, secret: token };
    },
  },
  async publish(c) {
    const { text, tags } = splitTags(c.content.text, 5);
    const [cover, ...rest] = await uploadAll(c, (m) => upload(c, m));
    const images = rest.map((url, i) => `![${c.media[i + 1].alt.replace(/[[\]\n]/g, " ")}](${url})`);
    return c.commit("post", async () => {
      const { publishPost: made } = await ask<{ publishPost: { post: { id?: string; url?: string } | null } | null }>(
        c.token, "mutation ($input: PublishPostInput!) { publishPost(input: $input) { post { id slug url } } }",
        {
          input: {
            publicationId: c.externalId, title: c.content.title, contentMarkdown: [text, ...images].join("\n\n"),
            tags: tags.map((t) => ({ slug: t.toLowerCase().replace(/_/g, "-"), name: t })), ...(cover ? { coverImage: cover } : {}),
          },
        }, true);
      return { externalId: published(NAME, made?.post?.id), url: made?.post?.url };
    });
  },
  async fetchMetrics(s, id) {
    const { post } = await ask<{ post: { views?: number; reactionCount?: number; responseCount?: number } }>(s.token, "query ($id: ID!) { post(id: $id) { views reactionCount responseCount } }", { id });
    return { impressions: post.views, likes: post.reactionCount, comments: post.responseCount };
  },
  async fetchFollowers(s) {
    const { publication } = await ask<{ publication: { followersCount?: number } }>(s.token, "query ($id: ObjectId!) { publication(id: $id) { followersCount } }", { id: s.externalId });
    return publication.followersCount ?? 0;
  },
};
