// Bluesky and Mastodon against a pretend network: connecting, what gets sent, and what happens when things go wrong.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, schema } from "@/db";
import { finishConnect } from "@/core/accounts";
import { publicRequest } from "@/core/safe-fetch";
import { ADAPTERS, BLOGS, PLATFORMS, platform } from "@/platforms";
import { countMastodon } from "@/platforms/text";
import { mockNetwork, ok, person, png, skipWaits, upload, work, type Sent } from "./helpers";

// Mastodon servers are named by people, so their requests go through the address check instead of fetch.
vi.mock("@/core/safe-fetch", async (original) => ({ ...(await original<object>()), publicRequest: vi.fn() }));

let me: Awaited<ReturnType<typeof person>>;
let net: ReturnType<typeof mockNetwork> | null = null;
beforeAll(async () => { me = await person("mia"); });
afterEach(() => { net?.restore(); net = null; });
const json = (s: Sent) => JSON.parse(s.body);

async function publish(to: string, v: object, firstComment?: string) {
  const post = ok(await me.web("POST", "/posts", { body: "Original", ...(firstComment ? { firstComment } : {}) }));
  const made = ok(await me.web("POST", `/posts/${post.id}/versions`, { platform: to, ...v }));
  ok(await me.web("POST", `/posts/${post.id}/schedule`, { mode: "now" }));
  await work();
  return async () => ok(await me.web("GET", `/versions/${made.id}`));
}

it("offers the 10 channels and the blogs, and says which ones need an app registered first", async () => {
  const get = async () => ok(await me.web("GET", "/platforms")).platforms as { id: string; main: boolean; connected: boolean; connect: { available: boolean } }[];
  const list = await get();
  expect(PLATFORMS.map((p) => p.id)).toEqual(["linkedin", "x", "instagram", "youtube", "tiktok", "facebook", "threads", "reddit", "googlebusiness", "pinterest"]);
  expect(list.map((p) => p.id)).toEqual([...PLATFORMS, ...BLOGS].map((p) => p.id));
  expect(list.filter((p) => p.main)).toHaveLength(10);
  expect(list.filter((p) => !p.connect.available).map((p) => p.id).sort()).toEqual(["facebook", "googlebusiness", "instagram", "linkedin", "pinterest", "threads", "tiktok", "youtube"]); // X can always go through an app of your own
  expect(list.some((p) => p.connected)).toBe(false);
  // One that isn't offered any more stays in sight for whoever connected it earlier.
  expect(ADAPTERS).toHaveLength(38);
  const old = ok(await me.web("POST", "/accounts/sandbox", { platform: "telegram" }));
  expect((await get()).find((p) => p.id === "telegram")).toMatchObject({ main: false, connected: true });
  ok(await me.web("DELETE", `/accounts/${old.id}`));
  expect((await get()).some((p) => p.id === "telegram")).toBe(false);
});

describe("Bluesky", () => {
  const PASSWORD = "abcd-efgh-ijkl-mnop";
  let fail: { status: number; json: object } | null;
  let posts: number;
  beforeEach(() => {
    fail = null; posts = 0;
    net = mockNetwork((r) => {
      if (r.url.endsWith("createSession")) return json(r).password === PASSWORD ? { json: { accessJwt: "session", did: "did:plc:mia", handle: "mia.bsky.social" } } : { status: 401, json: { error: "AuthenticationRequired", message: "Invalid identifier or password" } };
      if (r.url.includes("getProfile")) return { json: { handle: "mia.bsky.social", displayName: "Mia", followersCount: 12 } };
      if (r.url.includes("resolveHandle")) return r.url.includes("ana.bsky.social") ? { json: { did: "did:plc:ana" } } : { status: 400, json: { error: "InvalidRequest", message: "Unable to resolve handle" } };
      if (r.url.endsWith("uploadBlob")) return { json: { blob: { $type: "blob", ref: { $link: "bafy" }, mimeType: r.headers.get("content-type"), size: 10 } } };
      if (r.url.endsWith("createRecord")) { const n = ++posts; if (fail) { const f = fail; fail = null; return f; } return { json: { uri: `at://did:plc:mia/app.bsky.feed.post/r${n}`, cid: `cid${n}` } }; }
      if (r.url.includes("getPosts")) return { json: { posts: [{ likeCount: 4, replyCount: 3, repostCount: 2, quoteCount: 1, bookmarkCount: 5 }] } };
    });
  });
  const connect = (handle: string, password: string) => me.web("POST", "/accounts/connect", { platform: "bluesky", fields: { handle, password } });
  const sent = () => net!.sent.filter((s) => s.url.endsWith("createRecord")).map((s) => json(s).record);

  it("never takes the password someone signs in with", async () => {
    const r = await connect("mia", "my real password");
    expect(r.data.error.message).toContain("app password");
    expect(net!.sent).toEqual([]);
    expect((await connect("mia", "zzzz-zzzz-zzzz-zzzz")).data.error.message).toContain("didn't accept");
  });
  it.each(["mia", "@Mia.bsky.social", "https://bsky.app/profile/mia.bsky.social"])("connects %s, and keeps the password encrypted", async (handle) => {
    const r = ok(await connect(handle, PASSWORD));
    expect(r).toMatchObject({ status: "connected", account: { handle: "mia.bsky.social", name: "Mia" } });
    expect(json(net!.sent[0]).identifier).toBe("mia.bsky.social");
    expect(JSON.stringify([r, await (await getDb()).select().from(schema.accounts)])).not.toContain(PASSWORD);
  });
  it("marks links, hashtags and people by their place in bytes", async () => {
    const text = "Café 🎉 with @ana.bsky.social and @nobody.example: https://weposted.test/#new. #OpenSource";
    const get = await publish("bluesky", { text });
    expect(await get()).toMatchObject({ status: "published", url: "https://bsky.app/profile/mia.bsky.social/post/r1" });
    const [record] = sent();
    const part = (f: any) => Buffer.from(text).subarray(f.index.byteStart, f.index.byteEnd).toString();
    expect(record.facets.map((f: any) => [part(f), f.features[0].uri ?? f.features[0].tag ?? f.features[0].did])).toEqual([
      ["https://weposted.test/#new", "https://weposted.test/#new"], ["#OpenSource", "OpenSource"], ["@ana.bsky.social", "did:plc:ana"],
    ]);
  });
  it("sends pictures with their description and shape", async () => {
    const image = await upload(me.web, await png(1200, 800));
    await publish("bluesky", { text: "Look", mediaIds: [image.id] });
    expect(sent()[0].embed).toMatchObject({ $type: "app.bsky.embed.images", images: [{ alt: "A green square", aspectRatio: { width: 1200, height: 800 }, image: { mimeType: "image/png" } }] });
  });
  it("continues a thread where it stopped, and adds the first comment last", async () => {
    fail = { status: 429, json: { error: "RateLimitExceeded", message: "Rate Limit Exceeded" } };
    const get = await publish("bluesky", { format: "thread", parts: ["one", "two"] }, "A comment");
    expect((await get()).status).toBe("publishing");
    await skipWaits();
    await work();
    expect((await get()).status).toBe("published");
    expect(sent().map((r) => [r.text, r.reply?.root.cid, r.reply?.parent.cid])).toEqual([["one", undefined, undefined], ["one", undefined, undefined], ["two", "cid2", "cid2"], ["A comment", "cid2", "cid3"]]);
  });
  it("never posts twice when the answer is lost", async () => {
    fail = { status: 502, json: {} };
    const get = await publish("bluesky", { text: "Once" });
    await skipWaits();
    await work();
    expect(sent()).toHaveLength(1);
    expect(await get()).toMatchObject({ status: "failed", error: { code: "uncertain" } });
  });
  it("reads public numbers without signing in", async () => {
    const s = { externalId: "did:plc:mia", handle: "mia", token: PASSWORD, meta: {} };
    expect(await platform("bluesky").fetchMetrics!(s, "at://x")).toEqual({ likes: 4, comments: 3, shares: 3, saves: 5 });
    expect(await platform("bluesky").fetchFollowers!(s)).toBe(12);
    expect(net!.sent.every((r) => !r.headers.get("authorization") && !r.url.includes(PASSWORD))).toBe(true);
  });
});

describe("Mastodon", () => {
  type Call = { method: string; url: URL; headers: Record<string, string>; body: string };
  let calls: Call[];
  let checks: number;
  let app: { status: number; json: object };
  beforeEach(() => {
    calls = []; checks = 0;
    app = { status: 200, json: { client_id: "id", client_secret: "hush" } };
    let n = 0;
    vi.mocked(publicRequest).mockImplementation(async (url, o = {}) => {
      calls.push({ method: o.method ?? "GET", url, headers: o.headers ?? {}, body: String(o.body ?? "") });
      const answer = (json: object, status = 200) => ({ status, headers: {}, body: Buffer.from(JSON.stringify(json)) });
      if (url.pathname === "/api/v1/apps") return answer(app.json, app.status);
      if (url.pathname === "/oauth/token") return answer({ access_token: "m-token", scope: "read write" });
      if (url.pathname.endsWith("verify_credentials")) return answer({ id: "7", username: "mia", display_name: "Mia", followers_count: 9 });
      if (url.pathname === "/api/v2/media") return answer({ id: "m1", url: null }, 202);
      if (url.pathname === "/api/v1/media/m1") return answer({ id: "m1", url: ++checks > 1 ? "https://files.test/m1.png" : null }, checks > 1 ? 200 : 206);
      if (url.pathname === "/api/v1/statuses") { n++; return answer({ id: `s${n}`, url: `https://hachyderm.io/@mia/s${n}` }); }
      if (url.pathname.startsWith("/api/v1/statuses/")) return answer({ id: "s1", favourites_count: 4, replies_count: 3, reblogs_count: 2, quotes_count: 1 });
      throw new Error(`Unexpected request: ${url}`);
    });
  });
  const start = (server: string) => me.web("POST", "/accounts/connect", { platform: "mastodon", fields: { server } });
  const connect = async () => {
    const { url } = ok(await start("hachyderm.io"));
    return (await finishConnect(me.userId, "mastodon", new URL(url).searchParams.get("state")!, "code")).accounts[0];
  };
  const statuses = () => calls.filter((c) => c.url.pathname === "/api/v1/statuses").map((c) => JSON.parse(c.body));

  it.each(["hachyderm.io", "https://hachyderm.io/@mia", "@mia@hachyderm.io", "http://Hachyderm.io"])("sends someone who typed %s to their own server, securely", async (typed) => {
    const url = new URL(ok(await start(typed)).url);
    expect(url.origin + url.pathname).toBe("https://hachyderm.io/oauth/authorize");
    expect(url.searchParams.get("redirect_uri")).toBe("https://weposted.example.com/api/connect/mastodon/callback");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(calls[0].url.origin).toBe("https://hachyderm.io");
  });
  it("says when an address isn't a Mastodon server", async () => {
    app = { status: 404, json: {} };
    expect((await start("example.com")).data.error.message).toBe("WePosted couldn't reach a Mastodon server at example.com. Check the address.");
    app = { status: 200, json: {} };
    expect((await start("example.com")).data.error.message).toContain("doesn't look like a Mastodon server");
  });
  it("connects the account and keeps the app's secret encrypted", async () => {
    expect(await connect()).toMatchObject({ externalId: "mia@hachyderm.io", handle: "mia@hachyderm.io", name: "Mia", meta: { server: "hachyderm.io" } });
    expect(JSON.stringify(await (await getDb()).select().from(schema.accounts))).not.toMatch(/hush|m-token/);
  });
  it("waits for a picture, then posts it and the first comment once", async () => {
    await connect();
    const image = await upload(me.web, await png(900, 900));
    const get = await publish("mastodon", { text: "Look", mediaIds: [image.id] }, "The link");
    expect((await get()).status).toBe("publishing");
    expect(statuses()).toEqual([]);
    await skipWaits();
    await work();
    expect(await get()).toMatchObject({ status: "published", url: "https://hachyderm.io/@mia/s1" });
    expect(statuses()).toEqual([{ status: "Look", media_ids: ["m1"] }, { status: "The link", in_reply_to_id: "s1" }]);
    const up = calls.filter((c) => c.url.pathname === "/api/v2/media");
    expect(up).toHaveLength(1);
    expect(up[0].body).toContain("A green square");
    expect(up[0].headers.authorization).toBe("Bearer m-token");
  });
  it("reads the numbers it shares", async () => {
    const s = { externalId: "mia@hachyderm.io", handle: "mia", token: "m-token", meta: { server: "hachyderm.io" } };
    expect(await platform("mastodon").fetchMetrics!(s, "s1")).toEqual({ likes: 4, comments: 3, shares: 3 });
    expect(await platform("mastodon").fetchFollowers!(s)).toBe(9);
  });
  it("counts the way Mastodon does", () => {
    expect(countMastodon("Hi @ana@mastodon.social 👩‍👩‍👧 https://example.com/a/very/long/address/that/goes/on")).toBe("Hi @ana ".length + 1 + 1 + 23);
  });
});

describe("Webhook", () => {
  const URL_ = "https://hooks.test/catch/very-secret-path";
  let calls: { url: URL; headers: Record<string, string>; body: string }[];
  let next: { status: number; json?: object }[];
  beforeEach(() => {
    calls = []; next = [];
    vi.mocked(publicRequest).mockImplementation(async (url, o = {}) => {
      calls.push({ url, headers: o.headers ?? {}, body: String(o.body ?? "") });
      const a = next.shift() ?? { status: 200 };
      return { status: a.status, headers: {}, body: Buffer.from(a.json ? JSON.stringify(a.json) : "ok") };
    });
  });
  const connect = (fields: object) => me.web("POST", "/accounts/connect", { platform: "webhook", fields: { name: "My n8n", url: URL_, ...fields } });

  it("sends a test message, and saves nothing if it isn't accepted", async () => {
    next = [{ status: 404 }];
    expect((await connect({})).data.error.message).toBe("hooks.test didn't accept the test message. Check the address, and that the workflow is switched on.");
    expect((await connect({ url: "http://hooks.test/x" })).data.error.message).toContain("https://");
    expect((await connect({ url: "" })).data.error.message).toBe("Fill in: Webhook address.");
    expect(ok(await me.web("GET", "/accounts")).filter((a: any) => a.platform === "webhook")).toEqual([]);
    expect(calls).toHaveLength(1);
    expect(JSON.parse(calls[0].body)).toMatchObject({ event: "ping" });
    expect(calls[0].headers["x-weposted-signature"]).toBeUndefined();
  });
  it("keeps the address and the signing secret encrypted", async () => {
    const r = ok(await connect({ secret: "s3cret-words" }));
    expect(r.account).toMatchObject({ handle: "My n8n", name: "hooks.test" });
    expect(JSON.stringify([r, await (await getDb()).select().from(schema.accounts)])).not.toMatch(/very-secret-path|s3cret-words/);
  });
  it("signs what it sends, and repeats the same ID when it has to try again", async () => {
    const image = await upload(me.web, await png(300, 300));
    next = [{ status: 429 }, { status: 200, json: { url: "https://blog.test/new" } }];
    const get = await publish("webhook", { title: "New", text: "Hello ü", mediaIds: [image.id] });
    await skipWaits();
    await work();
    expect(await get()).toMatchObject({ status: "published", url: "https://blog.test/new" });
    expect(calls).toHaveLength(2);
    const [a, b] = calls.map((c) => JSON.parse(c.body));
    expect(b).toMatchObject({ event: "post.published", id: a.id, title: "New", text: "Hello ü", media: [{ type: "image/png", alt: "A green square", url: expect.stringMatching(/^https:\/\/weposted\.example\.com\/api\/media\//) }] });
    const { createHmac } = await import("node:crypto");
    const { headers, body } = calls[1];
    expect(headers["x-weposted-signature"]).toBe("sha256=" + createHmac("sha256", "s3cret-words").update(headers["x-weposted-timestamp"] + "." + body).digest("hex"));
  });
  it("never shows a link that isn't a web address, and never sends twice when the answer is lost", async () => {
    next = [{ status: 200, json: { url: "javascript:alert(1)" } }];
    expect(await (await publish("webhook", { text: "One" }))()).toMatchObject({ status: "published", url: null });
    next = [{ status: 500 }];
    const get = await publish("webhook", { text: "Two" });
    await skipWaits();
    await work();
    expect(calls).toHaveLength(2);
    expect(await get()).toMatchObject({ status: "failed", error: { code: "uncertain" } });
  });
});

it("shows the 10 channels in the same order on the front page and in the guide", async () => {
  const ids = PLATFORMS.map((p) => p.id);
  const { readFileSync } = await import("node:fs");
  const landing = readFileSync("public/landing.html", "utf8");
  const top = landing.match(/<div class="all" id="channels">[\s\S]*?<ul>(.*?)<\/ul>/)![1];
  expect([...top.matchAll(/platforms\/(\w+)\.svg/g)].map((m) => m[1])).toEqual(ids);
  expect([...landing.matchAll(/<tr id="for-(\w+)">/g)].map((m) => m[1])).toEqual(ids);
  const numbered = [...readFileSync("docs/CHANNELS.md", "utf8").matchAll(/^\d+\. (.+?)\r?$/gm)].map((m) => m[1]);
  expect(numbered).toEqual(PLATFORMS.map((p) => p.name));
});
