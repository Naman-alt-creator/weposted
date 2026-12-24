// Four made-up platforms, one for each way a future platform can differ from today's five.
import { z } from "zod";
import { call } from "@/platforms/http";
import { registerPlatform } from "@/platforms";
import { countChars } from "@/platforms/text";
import type { Platform, PublishContext } from "@/platforms/types";

export const published: { platform: string; c: PublishContext }[] = [];
const base = {
  maxText: 1000, measure: countChars, mediaRules: { imageMimes: ["image/png", "image/jpeg"], videoMimes: ["video/mp4"], maxImageBytes: 1e7, maxVideoBytes: 1e8 },
  brief: "A test platform.", metrics: [], tracksFollowers: false, publishing: "api",
  formats: [{ id: "post", name: "Post", body: "single", media: { min: 0, max: 4, kinds: ["image"] } }],
} satisfies Partial<Platform>;
const record = (platform: string) => async (c: PublishContext) => {
  published.push({ platform, c });
  return { externalId: await c.commit("post", async () => `${platform}-1`) };
};

/** Like Mastodon, Lemmy: every server is separate and has its own app. */
export const servers: Platform = {
  ...base, id: "servers", name: "Servers",
  connect: {
    type: "oauth", envPrefix: "SERVERS", refreshBeforeMs: 0,
    perServer: {
      fields: [{ key: "server", label: "Server address" }],
      register: async ({ server }, redirectUri) => ({ app: { clientId: `id@${server}`, clientSecret: `secret@${server}` }, meta: { server, redirectUri } }),
    },
    authorizeUrl: (a) => `https://${a.meta.server}/authorize?${new URLSearchParams({ client_id: a.clientId, state: a.state })}`,
    exchange: async (a) => ({ accessToken: `token:${a.clientId}:${a.clientSecret}:${a.code}` }),
    destinations: async (_token, meta) => [{ externalId: `me@${meta.server}`, handle: `me@${meta.server}`, name: "Me" }],
  },
  publish: record("servers"),
};

/** Like Facebook, Google Business, YouTube: one sign-in reaches several places, each with its own token. */
export const pages: Platform = {
  ...base, id: "pages", name: "Pages",
  connect: {
    type: "oauth", envPrefix: "PAGES", refreshBeforeMs: 0,
    authorizeUrl: (a) => `https://pages.test/authorize?state=${a.state}`,
    exchange: async () => ({ accessToken: "person-token", refreshToken: "person-refresh" }),
    destinations: async () => ["a", "b", "c"].map((n) => ({ externalId: n, handle: `page-${n}`, name: `Page ${n}`, accessToken: `token-${n}`, meta: { page: n } })),
  },
  publish: record("pages"),
};

/** Like Bluesky, Telegram, Discord, Dev.to, WordPress: connected with a key, on a server the person names. */
export const keys: Platform = {
  ...base, id: "keys", name: "Keys",
  formats: [...base.formats, { id: "note", name: "Short note", body: "single", media: { min: 0, max: 0, kinds: [] }, maxText: 20 }],
  connect: {
    type: "fields",
    fields: [{ key: "server", label: "Server" }, { key: "password", label: "App password", secret: true }],
    async connect({ server, password }) {
      const { data } = await call<{ name: string }>(`${server}/whoami`, { platform: "Keys", token: password, userHost: true });
      return { profile: { externalId: data.name, handle: data.name, name: data.name, meta: { server } }, secret: password };
    },
  },
  async publish(c) {
    published.push({ platform: "keys", c });
    const externalId = await c.commit("post", async () => (await call<{ id: string }>(`${c.meta.server}/posts`, { platform: "Keys", token: c.token, json: { text: c.content.text }, userHost: true, commit: true })).data.id);
    return { externalId };
  },
};

/** Like Reddit, Pinterest, YouTube: a post needs choices beyond its text. */
export const boards: Platform = {
  ...base, id: "boards", name: "Boards",
  settings: z.object({ board: z.string({ error: "Choose a board." }).min(1), visibility: z.enum(["public", "private"]).default("public") }),
  choices: { board: async (s) => [{ id: `${s.handle}-1`, name: "First board" }] },
  connect: { type: "fields", fields: [{ key: "key", label: "API key", secret: true }], connect: async ({ key }) => ({ profile: { externalId: "b", handle: "boarder", name: "Boarder" }, secret: key }) },
  publish: record("boards"),
};

export const FIXTURES = [servers, pages, keys, boards];
export const registerFixtures = () => FIXTURES.forEach(registerPlatform);
