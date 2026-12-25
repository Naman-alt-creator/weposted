// Real adapters against a pretend network: what gets sent, and what happens when things go wrong.
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { freshAccount, finishConnect, saveAccount } from "@/core/accounts";
import { decrypt } from "@/core/crypto";
import { registerPlatform } from "@/platforms";
import { instagram } from "@/platforms/instagram";
import { serveMedia } from "@/server/media";
import { mockNetwork, ok, person, png, skipWaits, upload, work, type Sent } from "./helpers";

registerPlatform(instagram); // written, but not offered for now
let me: Awaited<ReturnType<typeof person>>;
let net: ReturnType<typeof mockNetwork> | null = null;
const HOUR = 3600_000;
const later = (h: number) => new Date(Date.now() + h * HOUR);
beforeAll(async () => {
  me = await person("pat");
  for (const p of ["LINKEDIN", "X", "INSTAGRAM", "THREADS"]) { process.env[`${p}_CLIENT_ID`] = `${p}-id`; process.env[`${p}_CLIENT_SECRET`] = `${p}-secret`; }
  await saveAccount(me.workspaceId, "linkedin", { externalId: "li1", handle: "Pat", name: "Pat" }, { accessToken: "li-token", expiresAt: later(24 * 50) });
  await saveAccount(me.workspaceId, "x", { externalId: "x1", handle: "pat", name: "Pat" }, { accessToken: "x-token", refreshToken: "x-refresh", expiresAt: later(2) });
  await saveAccount(me.workspaceId, "instagram", { externalId: "ig1", handle: "pat", name: "Pat" }, { accessToken: "ig-token", expiresAt: later(24 * 50) });
  await saveAccount(me.workspaceId, "threads", { externalId: "th1", handle: "pat", name: "Pat" }, { accessToken: "th-token", expiresAt: later(24 * 50) });
});
afterEach(() => { net?.restore(); net = null; });

async function publish(platform: string, v: object) {
  const post = ok(await me.web("POST", "/posts", { body: "Original" }));
  const made = ok(await me.web("POST", `/posts/${post.id}/versions`, { platform, ...v }));
  ok(await me.web("POST", `/posts/${post.id}/schedule`, { mode: "now" }));
  return { id: made.id as string, get: async () => ok(await me.web("GET", `/versions/${made.id}`)) };
}
const json = (s: Sent) => JSON.parse(s.body);
const form = (s: Sent) => Object.fromEntries(new URLSearchParams(s.body));

describe("LinkedIn", () => {
  it("uploads the picture, then posts with escaped text", async () => {
    const image = await upload(me.web, await png(1200, 1200));
    net = mockNetwork((r) => {
      if (r.url.endsWith("/images?action=initializeUpload")) return { json: { value: { uploadUrl: "https://upload.test/1", image: "urn:li:image:1" } } };
      if (r.url === "https://upload.test/1") return { status: 201 };
      if (r.url.endsWith("/rest/posts")) return { status: 201, headers: { "x-restli-id": "urn:li:share:9" } };
    });
    const v = await publish("linkedin", { text: "50% (really) #Growth", mediaIds: [image.id] });
    await work();
    expect(await v.get()).toMatchObject({ status: "published", url: "https://www.linkedin.com/feed/update/urn:li:share:9/" });
    const sent = net.sent.at(-1)!;
    expect(sent.headers.get("linkedin-version")).toBe("202611");
    expect(sent.headers.get("authorization")).toBe("Bearer li-token");
    expect(json(sent)).toMatchObject({ author: "urn:li:person:li1", commentary: "50% \\(really\\) {hashtag|\\#|Growth}", content: { media: { id: "urn:li:image:1", altText: "A green square" } } });
  });
  it("tries again after a clear temporary error", async () => {
    let calls = 0;
    net = mockNetwork(() => (++calls === 1 ? { status: 429, json: { message: "slow down" } } : { status: 201, headers: { "x-restli-id": "urn:li:share:10" } }));
    const v = await publish("linkedin", { text: "Hello" });
    await work();
    expect((await v.get()).status).toBe("publishing");
    await skipWaits();
    await work();
    expect(await v.get()).toMatchObject({ status: "published" });
    expect(calls).toBe(2);
  });
  it.each([["the connection drops", Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET" } })], ["the server errors", { status: 502, json: {} }]])("never posts twice when %s after sending", async (_n, answer) => {
    net = mockNetwork(() => answer as never);
    const v = await publish("linkedin", { text: "Only once" });
    await work();
    await skipWaits();
    await work();
    expect(net.sent).toHaveLength(1);
    expect(await v.get()).toMatchObject({ status: "failed", error: { code: "uncertain" } });
  });
  it("asks to reconnect when access was withdrawn", async () => {
    net = mockNetwork(() => ({ status: 401, json: { message: "revoked" } }));
    const v = await publish("linkedin", { text: "Hello" });
    await work();
    expect(await v.get()).toMatchObject({ status: "failed", error: { code: "auth" }, account: { status: "expired" }, ready: false });
    expect(ok(await me.web("GET", "/home")).expiredAccounts).toHaveLength(1);
    await saveAccount(me.workspaceId, "linkedin", { externalId: "li1", handle: "Pat", name: "Pat" }, { accessToken: "li-token", expiresAt: later(24 * 50) });
    expect((await v.get()).ready).toBe(true); // reconnecting repairs the same account
  });
});

describe("X", () => {
  it("adds the first comment as a reply, and never repeats the post if only the comment failed", async () => {
    let n = 0;
    net = mockNetwork(() => (++n === 2 ? { status: 429, json: {} } : { status: 201, json: { data: { id: `c${n}` } } }));
    const post = ok(await me.web("POST", "/posts", { body: "Original", firstComment: "Link in here" }));
    const made = ok(await me.web("POST", `/posts/${post.id}/versions`, { platform: "x", text: "The post" }));
    ok(await me.web("POST", `/posts/${post.id}/schedule`, { mode: "now" }));
    await work();
    await skipWaits();
    await work();
    expect(ok(await me.web("GET", `/versions/${made.id}`)).status).toBe("published");
    expect(net.sent.map((s) => [json(s).text, json(s).reply?.in_reply_to_tweet_id])).toEqual([["The post", undefined], ["Link in here", "c1"], ["Link in here", "c1"]]);
  });
  it("continues a thread where it stopped instead of starting over", async () => {
    let n = 0;
    net = mockNetwork(() => (++n === 2 ? { status: 429, json: {} } : { status: 201, json: { data: { id: `t${n}` } } }));
    const v = await publish("x", { format: "thread", parts: ["one", "two", "three"] });
    await work();
    await skipWaits();
    await work();
    expect((await v.get()).status).toBe("published");
    expect(net.sent.map((s) => [json(s).text, json(s).reply?.in_reply_to_tweet_id])).toEqual([["one", undefined], ["two", "t1"], ["two", "t1"], ["three", "t3"]]);
  });
  it("renews an old token once, even when asked from two places", async () => {
    const [a] = await (await getDb()).update(schema.accounts).set({ expiresAt: later(0.05) }).where(eq(schema.accounts.externalId, "x1")).returning();
    net = mockNetwork((r) => (r.url.endsWith("/oauth2/token") ? { json: { access_token: "new", refresh_token: "newer", expires_in: 7200 } } : undefined));
    const done = await Promise.allSettled([freshAccount(a.id), freshAccount(a.id)]);
    expect(net.sent).toHaveLength(1);
    expect(done.some((d) => d.status === "fulfilled" && decrypt(d.value.accessToken!) === "new")).toBe(true);
    const [row] = await (await getDb()).select().from(schema.accounts).where(eq(schema.accounts.id, a.id));
    expect([decrypt(row.accessToken!), decrypt(row.refreshToken!)]).toEqual(["new", "newer"]);
    expect(row.accessToken).not.toContain("new");
  });
});

describe("Instagram and Threads", () => {
  it("waits for a carousel to be processed, then publishes it once", async () => {
    const [a, b] = [await upload(me.web, await png(1000, 1000)), await upload(me.web, await png(1000, 1200))];
    let checks = 0;
    let made = 0;
    net = mockNetwork((r) => {
      if (r.url.endsWith("/ig1/media")) return { json: { id: `c${++made}` } };
      if (r.url.endsWith("/ig1/media_publish")) return { json: { id: "ig-post" } };
      if (r.url.includes("fields=status_code")) return { json: { status_code: r.url.includes("/c3?") && ++checks === 1 ? "IN_PROGRESS" : "FINISHED" } };
      if (r.url.includes("fields=permalink")) return { json: { permalink: "https://www.instagram.com/p/1/" } };
    });
    const v = await publish("instagram", { format: "carousel", text: "Two pictures", mediaIds: [a.id, b.id] });
    await work();
    expect((await v.get()).status).toBe("publishing");
    await skipWaits();
    await work();
    expect(await v.get()).toMatchObject({ status: "published", url: "https://www.instagram.com/p/1/" });
    expect(made).toBe(3);
    expect(net.sent.filter((s) => s.url.endsWith("media_publish"))).toHaveLength(1);
    // Instagram downloads the picture through a signed link that works without signing in.
    const link = new URL(form(net.sent[0]).image_url);
    const file = await serveMedia(new Request(link), a.id, async () => null);
    expect([file.status, file.headers.get("content-type")]).toEqual([200, "image/jpeg"]);
    link.searchParams.set("exp", "9999999999");
    expect((await serveMedia(new Request(link), a.id, async () => null)).status).toBe(403);
    expect((await serveMedia(new Request("https://weposted.example.com/x"), a.id, async () => null)).status).toBe(401);
  });
  it("posts a thread as replies", async () => {
    let n = 0;
    net = mockNetwork((r) => (r.url.endsWith("/threads") ? { json: { id: `c${++n}` } } : r.url.endsWith("/threads_publish") ? { json: { id: `p${n}` } } : { json: { status: "FINISHED", permalink: "https://www.threads.com/p" } }));
    const v = await publish("threads", { format: "thread", parts: ["one", "two"] });
    await work();
    expect((await v.get()).status).toBe("published");
    expect(net.sent.filter((s) => s.url.endsWith("/threads")).map((s) => form(s).reply_to_id)).toEqual([undefined, "p1"]);
  });
});

describe("signing in to a platform", () => {
  beforeEach(() => {
    net = mockNetwork((r) => {
      if (r.url.endsWith("/oauth2/token")) return { json: { access_token: "a", refresh_token: "r", expires_in: 7200 } };
      if (r.url.includes("/users/me")) return { json: { data: { id: "77", username: "newbie", name: "New" } } };
    });
  });
  it("works once, only for the person who started it", async () => {
    const other = await person("olga");
    const { status, url } = ok(await me.web("POST", "/accounts/connect", { platform: "x" }));
    expect(status).toBe("sign_in");
    const q = new URL(url).searchParams;
    expect(q.get("redirect_uri")).toBe("https://weposted.example.com/api/connect/x/callback");
    expect(q.get("code_challenge_method")).toBe("S256");
    const state = q.get("state")!;
    await expect(finishConnect(other.userId, "x", state, "code")).rejects.toThrow(/expired/);
    await expect(finishConnect(me.userId, "linkedin", state, "code")).rejects.toThrow(/expired/);
    expect((await finishConnect(me.userId, "x", state, "code")).accounts[0].handle).toBe("newbie");
    expect(form(net!.sent[0]).code_verifier.length).toBeGreaterThan(42);
    await expect(finishConnect(me.userId, "x", state, "code")).rejects.toThrow(/expired/);
    expect(JSON.stringify(ok(await me.web("GET", "/accounts")))).not.toMatch(/token|refresh/i);
  });
});
