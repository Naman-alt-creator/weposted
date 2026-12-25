import { z } from "zod";
import { AppError, PlatformError } from "@/core/errors";
import { pictures } from "./blog";
import { graphql, published, refused } from "./http";
import { countChars } from "./text";
import type { Platform } from "./types";

// https://docs.github.com/graphql/guides/using-the-graphql-api-for-discussions
const NAME = "GitHub";
const ask = <T>(token: string, query: string, variables: Record<string, unknown>, commit = false) => graphql<T>("https://api.github.com/graphql", { platform: NAME, token, query, variables, commit });
type Repo = { repository: { id: string; nameWithOwner: string; description?: string | null; hasDiscussionsEnabled: boolean; owner: { avatarUrl?: string } } | null };

export const github: Platform = {
  id: "github",
  name: "GitHub Discussions",
  group: "community",
  maxText: 65_536,
  measure: countChars,
  maxTitle: 256,
  formats: [{ id: "discussion", name: "Discussion", body: "single", media: { min: 0, max: 10, kinds: ["image"] } }],
  titleRequired: ["discussion"],
  mediaRules: { imageMimes: ["image/jpeg", "image/png", "image/gif", "image/webp"], videoMimes: [], maxImageBytes: 10_000_000, maxVideoBytes: 0 },
  needsPublicMedia: true,
  advice: [
    { text: "The people reading already use the project. Say what they have to do, if anything." },
    { text: "One question per discussion gets answers. Five get none." },
  ],
  brief: `A discussion in the person's own GitHub repository, read by users and contributors of the project. Markdown, 80-300 words.
The title names the change or the question. Say what changed, why, and what it means for someone using the project, with code or commands only if the original has them. End with the one thing feedback would help with. No marketing language, no hashtags.`,
  metrics: ["likes", "comments"],
  tracksFollowers: false,
  publishing: "api",
  connect: {
    type: "fields",
    fields: [
      { key: "repo", label: "Repository", placeholder: "you/project" },
      { key: "token", label: "Access token", secret: true, help: "A classic token with the public_repo scope, or repo if the repository is private.", link: { label: "Create a token on GitHub", url: "https://github.com/settings/tokens/new?scopes=public_repo&description=WePosted" } },
    ],
    async connect({ repo, token }) {
      const [owner, name] = repo.replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "").replace(/\.git$/, "").split("/");
      if (!owner || !name) throw new AppError("invalid", "Enter the repository as owner/name, like you/project.");
      const { repository: r } = await ask<Repo>(token, "query ($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { id nameWithOwner description hasDiscussionsEnabled owner { avatarUrl } } }", { owner, name })
        .catch((e) => {
          if (e instanceof PlatformError && e.kind === "auth") throw new AppError("invalid", "GitHub didn't accept this token.");
          return refused("This token can't see that repository. Check the name and the token's access.")(e);
        });
      if (!r) throw new AppError("invalid", "This token can't see that repository.");
      if (!r.hasDiscussionsEnabled) throw new AppError("invalid", "Discussions are off for this repository. Turn them on under Settings, General, Features.");
      return { profile: { externalId: r.id, handle: r.nameWithOwner, name: name, avatar: r.owner.avatarUrl }, secret: token };
    },
  },
  settings: z.object({ category: z.string().min(1).meta({ title: "Category", description: "Only maintainers can post in an announcement category." }) }),
  choices: {
    async category(s) {
      const { node } = await ask<{ node: { discussionCategories: { nodes: { id: string; name: string }[] } } }>(s.token, "query ($id: ID!) { node(id: $id) { ... on Repository { discussionCategories(first: 50) { nodes { id name } } } } }", { id: s.externalId });
      return node.discussionCategories.nodes;
    },
  },
  publish: (c) =>
    c.commit("post", async () => {
      const { createDiscussion: made } = await ask<{ createDiscussion: { discussion: { id?: string; url?: string } | null } | null }>(
        c.token, "mutation ($input: CreateDiscussionInput!) { createDiscussion(input: $input) { discussion { id url } } }",
        { input: { repositoryId: c.externalId, categoryId: c.settings.category, title: c.content.title, body: [c.content.text, pictures(c.media)].filter(Boolean).join("\n\n") } }, true);
      return { externalId: published(NAME, made?.discussion?.id), url: made?.discussion?.url };
    }),
  async fetchMetrics(s, id) {
    const { node } = await ask<{ node: { upvoteCount: number; comments: { totalCount: number } } }>(s.token, "query ($id: ID!) { node(id: $id) { ... on Discussion { upvoteCount comments { totalCount } } } }", { id });
    return { likes: node.upvoteCount, comments: node.comments.totalCount };
  },
};
