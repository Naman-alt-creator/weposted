// The whole product through its API, with sandbox accounts and demo writing.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { sweepMetrics } from "@/core/analytics";
import { releaseDue } from "@/core/schedule";
import { disk } from "@/core/storage";
import { serveMedia } from "@/server/media";
import { asKey, asUser, ok, person, png, skipWaits, upload, work, type Client } from "./helpers";

// Not offered for now, but it keeps the path for platforms where the person publishes working.
let ana: Awaited<ReturnType<typeof person>>;
let ben: typeof ana;
let web: Client;
const BODY = "We cut our onboarding from nine steps to three. Signups went up the same week. The surprise was which steps mattered.\n\nNobody missed the product tour. Everybody missed the example data. So we kept the example data and dropped the rest.\n\nIf your onboarding feels long, delete a step and watch what happens. You can always put it back later on.";

beforeAll(async () => {
  ana = await person("ana", "Asia/Kolkata");
  ben = await person("ben");
  web = ana.web;
  for (const platform of ["linkedin", "x", "threads", "substack"]) ok(await web("POST", "/accounts/sandbox", { platform }));
});

const adapted = async (body = BODY, platforms?: string[]) => {
  const post = ok(await web("POST", "/posts", { title: "Shorter onboarding", body }));
  return { post, ...ok(await web("POST", `/posts/${post.id}/adapt`, { platforms })) };
};
const version = async (id: string) => ok(await web("GET", `/versions/${id}`));

describe("getting started", () => {
  it("asks for a workspace first and allows only one", async () => {
    const [u] = await (await getDb()).insert(schema.users).values({ email: "new@example.test" }).returning();
    expect(await asUser(u.id)("GET", "/home")).toMatchObject({ status: 409 });
    const both = await Promise.all([1, 2].map(() => asUser(u.id)("POST", "/workspace", { name: "W" })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
  });
  it("rejects a bad timezone and an unknown path", async () => {
    expect(await web("PATCH", "/workspace", { timezone: "Mars/Base" })).toMatchObject({ status: 400, data: { error: { details: [{ field: "timezone" }] } } });
    expect((await web("GET", "/nothing")).status).toBe(404);
    expect((await asUser(null)("GET", "/home")).status).toBe(401);
  });
  it("asks for their own website when given a page on a network", async () => {
    for (const [website, name] of [["linkedin.com/in/ana", "LinkedIn"], ["https://www.instagram.com/ana", "Instagram"], ["threads.net/@ana", "Threads"], ["x.com/ana", "X"]]) {
      expect(await web("POST", "/brand/learn", { website })).toMatchObject({ status: 400, data: { error: { message: expect.stringContaining(`a page on ${name}, not a website of your own`) } } });
    }
  });
});

describe("smart crossposting", () => {
  it("writes a native version for every connected platform", async () => {
    const { versions, failed, skipped } = await adapted();
    expect([failed, skipped]).toEqual([[], []]);
    const by = Object.fromEntries(versions.map((v: any) => [v.platform, v]));
    expect(Object.keys(by).sort()).toEqual(["linkedin", "substack", "threads", "x"]);
    expect(by.x.format).toBe("thread");
    expect(by.x.lengths.every((l: any) => l.length <= 280)).toBe(true);
    expect(by.substack.content.title).toBe("Shorter onboarding");
    expect(versions.every((v: any) => v.ready)).toBe(true);
  });
  it("edits one version without touching the others, and never overwrites that edit by accident", async () => {
    const { post, versions } = await adapted();
    const li = versions.find((v: any) => v.platform === "linkedin");
    ok(await web("PATCH", `/versions/${li.id}`, { text: "My own words" }));
    ok(await web("PATCH", `/posts/${post.id}`, { body: `${BODY} One more thing.` }));
    let now = ok(await web("GET", `/posts/${post.id}`));
    expect(now.versions.every((v: any) => v.outdated)).toBe(true);
    const again = ok(await web("POST", `/posts/${post.id}/adapt`, {}));
    expect(again.skipped).toMatchObject([{ platform: "linkedin" }]);
    now = ok(await web("GET", `/posts/${post.id}`));
    expect(now.versions).toHaveLength(4);
    expect(now.versions.find((v: any) => v.platform === "linkedin").content.text).toBe("My own words");
    ok(await web("POST", `/posts/${post.id}/adapt`, { platforms: ["linkedin"], overwrite: true }));
    expect((await version(li.id)).content.text).toContain("One more thing");
  });
  it("posts someone's own words as they are, and keeps up with them until they're approved", async () => {
    const post = ok(await web("POST", "/posts", { body: "My own words." }));
    const mine = ok(await web("POST", `/posts/${post.id}/versions`, { platform: "x" }));
    expect(mine).toMatchObject({ own: true, edited: false, ready: true, content: { text: "My own words." } });
    let now = ok(await web("PATCH", `/posts/${post.id}`, { body: "My own words, and more." }));
    expect(now.versions[0]).toMatchObject({ outdated: false, content: { text: "My own words, and more." } });
    ok(await web("POST", `/posts/${post.id}/schedule`, { versionIds: [mine.id], mode: "queue" }));
    now = ok(await web("PATCH", `/posts/${post.id}`, { body: "Changed after the yes." }));
    expect(now.versions[0]).toMatchObject({ status: "scheduled", outdated: true, content: { text: "My own words, and more." } });
  });
  it("gives a picture added later to every draft, but not to one with files of its own or an approved one", async () => {
    const { post, versions } = await adapted();
    const [first, second] = [await upload(web, await png(800, 800)), await upload(web, await png(900, 900))];
    const id = (p: string) => versions.find((v: any) => v.platform === p).id;
    ok(await web("PATCH", `/versions/${id("threads")}`, { mediaIds: [second.id] }));
    ok(await web("POST", `/posts/${post.id}/schedule`, { versionIds: [id("x")], mode: "queue" }));
    const now = ok(await web("PATCH", `/posts/${post.id}`, { mediaIds: [first.id] }));
    const files = Object.fromEntries(now.versions.map((v: any) => [v.platform, v.media.map((m: any) => m.id)]));
    expect(files).toMatchObject({ linkedin: [first.id], threads: [second.id], x: [] });
    const gone = ok(await web("PATCH", `/posts/${post.id}`, { mediaIds: [] }));
    expect(gone.versions.find((v: any) => v.platform === "linkedin").media).toEqual([]);
  });
  it("refuses to schedule a version that breaks the platform's rules", async () => {
    const { post, versions } = await adapted(BODY, ["x"]);
    ok(await web("PATCH", `/versions/${versions[0].id}`, { format: "post", text: "y".repeat(281) }));
    const r = await web("POST", `/posts/${post.id}/schedule`, { mode: "now" });
    expect(r).toMatchObject({ status: 400 });
    expect(r.data.error.message).toContain("X allows 280");
  });
  it("refuses an account from another platform for a version", async () => {
    const { post } = await adapted(BODY, ["linkedin"]);
    const x = ok(await web("GET", "/accounts")).find((a: any) => a.platform === "x");
    expect((await web("POST", `/posts/${post.id}/versions`, { platform: "linkedin", accountId: x.id })).status).toBe(400);
  });
});

describe("scheduling and publishing", () => {
  it("publishes now, hands Substack to the person, and records it all", async () => {
    const { post } = await adapted();
    const r = ok(await web("POST", `/posts/${post.id}/schedule`, { mode: "now" }));
    expect(r.scheduled).toHaveLength(4);
    await work();
    const after = ok(await web("GET", `/posts/${post.id}`)).versions;
    const by = Object.fromEntries(after.map((v: any) => [v.platform, v]));
    expect([by.linkedin.status, by.x.status, by.threads.status, by.substack.status]).toEqual(["published", "published", "published", "needs_action"]);
    expect(by.x.url).toMatch(/^https:/);
    expect(by.substack.composeUrl).toContain("/publish/post");
    expect(ok(await web("GET", "/notifications")).notifications[0]).toMatchObject({ type: "needs_action" });
    expect(ok(await web("POST", `/versions/${by.substack.id}/published`, { url: "https://ana.substack.com/p/1" }))).toMatchObject({ status: "published", url: "https://ana.substack.com/p/1" });
    expect((await web("PATCH", `/versions/${by.x.id}`, { text: "late edit" })).status).toBe(409);
  });
  it("publishes at the chosen local time, not before", async () => {
    const { post, versions } = await adapted(BODY, ["linkedin"]);
    const day = new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10);
    const r = ok(await web("POST", `/posts/${post.id}/schedule`, { mode: "at", at: `${day}T09:00` }));
    expect(r.scheduled[0].scheduledAt).toBe(`${day}T03:30:00.000Z`); // 09:00 in Kolkata
    await releaseDue();
    await work();
    expect((await version(versions[0].id)).status).toBe("scheduled");
    const calendar = ok(await web("GET", `/calendar?from=${day}T00:00&to=${day}T23:59`));
    expect(calendar.items.map((i: any) => i.id)).toContain(versions[0].id);
    await (await getDb()).update(schema.versions).set({ scheduledAt: new Date(Date.now() - 1000) }).where(eq(schema.versions.id, versions[0].id));
    await releaseDue();
    await work();
    expect((await version(versions[0].id)).status).toBe("published");
  });
  it("moves, unschedules, and refuses the past", async () => {
    const { post, versions } = await adapted(BODY, ["linkedin"]);
    const at = (days: number) => new Date(Date.now() + days * 86400_000).toISOString();
    ok(await web("POST", `/posts/${post.id}/schedule`, { mode: "at", at: at(2) }));
    const moved = at(5);
    expect(ok(await web("POST", `/posts/${post.id}/schedule`, { mode: "at", at: moved })).scheduled[0].scheduledAt).toBe(moved);
    expect((await web("POST", `/posts/${post.id}/schedule`, { mode: "at", at: at(-1) })).status).toBe(400);
    expect(ok(await web("POST", `/versions/${versions[0].id}/unschedule`))).toMatchObject({ status: "draft", scheduledAt: null });
  });
  it("gives each queued post its own time, even when queued together", async () => {
    ok(await web("PUT", "/queue", { slots: [{ weekday: 2, time: "09:00" }, { weekday: 4, time: "17:30" }] }));
    const posts = await Promise.all([1, 2, 3].map(() => adapted(BODY, ["linkedin"])));
    const times = (await Promise.all(posts.map((p) => web("POST", `/posts/${p.post.id}/schedule`, { mode: "queue" })))).map((r) => ok(r).scheduled[0].scheduledAt);
    expect(new Set(times).size).toBe(3);
    const free = ok(await web("GET", "/queue?platform=linkedin")).openings;
    expect(free.some((t: string) => times.includes(t))).toBe(false);
  });
  it("publishes once when asked twice at the same moment", async () => {
    const { post, versions } = await adapted(BODY, ["linkedin"]);
    const both = await Promise.all([1, 2].map(() => web("POST", `/posts/${post.id}/schedule`, { mode: "now" })));
    expect(both.filter((r) => r.status === 200)).toHaveLength(1);
    await Promise.all([work(), work()]);
    expect((await version(versions[0].id)).attempts.filter((a: any) => a.outcome === "published")).toHaveLength(1);
  });
  it("reports a rejected post and lets the person fix and retry it", async () => {
    const { post, versions } = await adapted("This one breaks [fail]", ["linkedin"]);
    const id = versions[0].id;
    ok(await web("POST", `/posts/${post.id}/schedule`, { mode: "now" }));
    await work();
    expect(await version(id)).toMatchObject({ status: "failed", error: { code: "invalid" } });
    expect(ok(await web("GET", "/notifications?show=unread")).notifications[0].type).toBe("publish_failed");
    expect(ok(await web("GET", "/home")).attention.map((v: any) => v.id)).toContain(id);
    ok(await web("PATCH", `/versions/${id}`, { text: "Fixed" }));
    ok(await web("POST", `/versions/${id}/retry`, {}));
    await work();
    expect((await version(id)).status).toBe("published");
  });
  it("never sends a post again when it isn't sure the first one failed", async () => {
    const { post, versions } = await adapted("Hard to tell [uncertain]", ["linkedin"]);
    const id = versions[0].id;
    ok(await web("POST", `/posts/${post.id}/schedule`, { mode: "now" }));
    await work();
    await skipWaits();
    await work();
    const v = await version(id);
    expect(v).toMatchObject({ status: "failed", error: { code: "uncertain" } });
    expect(v.attempts).toHaveLength(1);
    expect((await web("POST", `/versions/${id}/retry`, {})).status).toBe(409);
    expect((await web("POST", `/posts/${post.id}/schedule`, { mode: "now", versionIds: [id] })).status).toBe(400);
    ok(await web("PATCH", `/versions/${id}`, { text: "Now it's fine" }));
    ok(await web("POST", `/versions/${id}/retry`, { notLive: true }));
    await work();
    expect((await version(id)).status).toBe("published");
  });
  it("returns scheduled posts to drafts when their account is disconnected", async () => {
    const extra = ok(await web("POST", "/accounts/sandbox", { platform: "bluesky" }));
    const { post } = await adapted(BODY, ["linkedin"]);
    const v = ok(await web("POST", `/posts/${post.id}/versions`, { platform: "bluesky", accountId: extra.id, text: "Short" }));
    ok(await web("POST", `/posts/${post.id}/schedule`, { mode: "at", at: new Date(Date.now() + 86400_000).toISOString(), versionIds: [v.id] }));
    ok(await web("DELETE", `/accounts/${extra.id}`));
    expect(await version(v.id)).toMatchObject({ status: "draft", account: null, ready: false });
  });
});

describe("files", () => {
  it("stores what a file really is, and protects files that are in use", async () => {
    const image = await upload(web, await png(800, 800), "wrong-name.txt");
    expect(image).toMatchObject({ kind: "image", mime: "image/png", width: 800, height: 800, alt: "A green square" });
    const bad = new FormData();
    bad.set("file", new Blob(["<script>alert(1)</script>"]), "photo.png");
    expect((await web("POST", "/media", bad)).status).toBe(400);
    const post = ok(await web("POST", "/posts", { body: "With a picture", mediaIds: [image.id] }));
    ok(await web("POST", `/posts/${post.id}/adapt`, { platforms: ["linkedin"] }));
    ok(await web("POST", `/posts/${post.id}/schedule`, { mode: "at", at: new Date(Date.now() + 86400_000).toISOString() }));
    expect((await web("DELETE", `/media/${image.id}`)).status).toBe(409);
  });
  it("takes large files straight to storage, and only from the workspace that asked", async () => {
    expect(ok(await web("POST", "/media/uploads", { bytes: 9_000_000 }))).toEqual({ url: null, ticket: null });
    const direct = vi.spyOn(disk, "uploadUrl").mockImplementation(async (key) => `https://storage.test/${key}`);
    const send = async (data: Buffer) => {
      const { url, ticket } = ok(await web("POST", "/media/uploads", { bytes: data.length }));
      const key = new URL(url).pathname.slice(1);
      await disk.put(key, data);
      return { key, ticket };
    };
    const { ticket } = await send(await png(900, 700));
    const other = await person("uploader");
    expect((await other.web("POST", "/media/uploads/finish", { ticket, name: "a.png" })).status).toBe(400);
    const saved = ok(await web("POST", "/media/uploads/finish", { ticket, name: "a.png", alt: "Wide" }));
    expect(saved).toMatchObject({ kind: "image", width: 900, height: 700, name: "a.png", alt: "Wide" });
    expect(ok(await web("POST", "/media/uploads/finish", { ticket, name: "a.png" })).id).toBe(saved.id);

    const bad = await send(Buffer.from("<script>alert(1)</script>"));
    expect((await web("POST", "/media/uploads/finish", { ticket: bad.ticket, name: "photo.png" })).status).toBe(400);
    await expect(disk.get(bad.key)).rejects.toThrow();
    expect((await web("POST", "/media/uploads", { bytes: 9e12 })).status).toBe(400);
    direct.mockRestore();
  });
  it("sends a whole file or the part a video player asks for", async () => {
    const data = await png(300, 200);
    const { id } = await upload(web, data);
    const get = (range?: string) => serveMedia(new Request(`https://weposted.example.com/api/media/${id}`, { headers: range ? { range } : {} }), id, async () => ana.userId);
    const bytes = async (r: Response) => Buffer.from(await r.arrayBuffer());
    expect((await bytes(await get())).equals(data)).toBe(true);
    for (const [range, start, end] of [["bytes=0-9", 0, 10], ["bytes=5-", 5, data.length], ["bytes=-7", data.length - 7, data.length], ["bytes=0-999999999", 0, data.length]] as const) {
      const r = await get(range);
      expect([r.status, r.headers.get("content-range")], range).toEqual([206, `bytes ${start}-${end - 1}/${data.length}`]);
      expect((await bytes(r)).equals(data.subarray(start, end)), range).toBe(true);
    }
    expect((await get(`bytes=${data.length}-`)).status).toBe(416);
  });
  it("won't import from private addresses", async () => {
    for (const url of ["http://127.0.0.1/a.png", "http://localhost:3000/a.png", "http://169.254.169.254/latest", "file:///etc/passwd"]) expect((await web("POST", "/media/import", { url })).status, url).toBe(400);
  });
});

describe("analytics", () => {
  it("collects numbers and compares platforms without inventing any", async () => {
    await (await getDb()).execute(sql`UPDATE versions SET published_at = now() - interval '25 hours' WHERE status = 'published'`);
    await sweepMetrics();
    await work();
    const o = ok(await web("GET", "/analytics?days=30"));
    expect(o.totals.posts).toBeGreaterThan(3);
    expect(o.totals.impressions).toBeGreaterThan(0);
    expect(o.platforms.find((p: any) => p.platform === "substack")).toMatchObject({ impressions: null, engagementRate: null });
    expect(o.followers.length).toBeGreaterThan(0);
    const top = ok(await web("GET", "/analytics/posts?sort=impressions&limit=3"));
    expect(top).toHaveLength(3);
    expect(top[0].impressions).toBeGreaterThanOrEqual(top[1].impressions);
    expect(ok(await web("GET", "/analytics/best-times?platform=x"))).toMatchObject({ enoughData: false, times: [] });
    const before = await sweepCount();
    await sweepMetrics();
    expect(await sweepCount()).toBe(before); // nothing is read again until the next checkpoint
  });
  it("suggests times once there are enough posts", async () => {
    const db = await getDb();
    const post = ok(await ben.web("POST", "/posts", { body: "x" }));
    const base = Date.UTC(2026, 11, 1, 9); // a Tuesday
    for (let i = 0; i < 24; i++) {
      const good = i % 2 === 0;
      const at = new Date(Date.now() - (i % 12) * 7 * 86400_000 - 10 * 86400_000);
      at.setUTCHours(good ? 9 : 18, 0, 0, 0);
      const [v] = await db.insert(schema.versions).values({ workspaceId: ben.workspaceId, postId: post.id, platform: "x", format: "post", content: { title: "", text: "x", parts: [] }, status: "published", publishedAt: at }).returning();
      await db.insert(schema.metrics).values({ workspaceId: ben.workspaceId, versionId: v.id, impressions: 100, likes: good ? 10 : 1, comments: 0, shares: 0 });
    }
    void base;
    const t = ok(await ben.web("GET", "/analytics/best-times?platform=x"));
    expect(t).toMatchObject({ enoughData: true, measuredPosts: 24 });
    expect(t.times.every((x: any) => x.time === "09:00")).toBe(true);
  });
});
const sweepCount = async () => (await (await getDb()).select().from(schema.jobs)).length;

describe("a platform that was removed from the server", () => {
  it("doesn't break anything else", async () => {
    const db = await getDb();
    const gone = await person("dot");
    ok(await gone.web("POST", "/accounts/sandbox", { platform: "linkedin" }));
    const [a] = await db.insert(schema.accounts).values({ workspaceId: gone.workspaceId, platform: "oldnet", externalId: "o", handle: "o", name: "o" }).returning();
    const post = ok(await gone.web("POST", "/posts", { body: BODY }));
    const old = { workspaceId: gone.workspaceId, postId: post.id, platform: "oldnet", accountId: a.id, format: "post", content: { title: "", text: "x", parts: [] } };
    const [, due] = await db.insert(schema.versions).values([{ ...old, status: "published" as const, externalId: "1", publishedAt: new Date(Date.now() - 2 * 3600_000) }, { ...old, status: "scheduled" as const, scheduledAt: new Date(Date.now() - 1000) }]).returning();
    await sweepMetrics();
    await releaseDue();
    await work();
    const [row] = await db.select().from(schema.versions).where(eq(schema.versions.id, due.id));
    expect(row).toMatchObject({ status: "failed", errorMessage: "This server no longer supports oldnet." });
    for (const path of ["/home", "/accounts", "/analytics", "/analytics/posts", `/posts/${post.id}`]) expect((await gone.web("GET", path)).status, path).toBe(200);
    expect(ok(await gone.web("POST", `/posts/${post.id}/adapt`, {})).versions.map((v: any) => v.platform)).toEqual(["linkedin"]);
  });
});

describe("who can do what", () => {
  it("keeps workspaces apart", async () => {
    const { post, versions } = await adapted(BODY, ["linkedin"]);
    const image = await upload(web, await png(10, 10));
    for (const [m, p, b] of [["GET", `/posts/${post.id}`], ["PATCH", `/posts/${post.id}`, { body: "x" }], ["DELETE", `/posts/${post.id}`], ["POST", `/posts/${post.id}/adapt`, {}], ["POST", `/posts/${post.id}/schedule`, { mode: "now" }], ["GET", `/versions/${versions[0].id}`],
      ["PATCH", `/versions/${versions[0].id}`, { text: "x" }], ["DELETE", `/versions/${versions[0].id}`], ["DELETE", `/media/${image.id}`], ["DELETE", `/accounts/${versions[0].account.id}`]] as const) {
      expect((await ben.web(m, p, b)).status, `${m} ${p}`).toBe(404);
    }
    expect((await ben.web("POST", "/posts", { body: "x", mediaIds: [image.id] })).status).toBe(404);
    expect(ok(await ben.web("GET", "/posts")).posts.map((p: any) => p.id)).not.toContain(post.id);
  });
  it("stops the keys of people who may no longer use this server", async () => {
    const key = asKey(await ana.key("read"));
    process.env.WEPOSTED_ALLOWED_EMAILS = "ben@example.test";
    try { expect((await key("GET", "/posts")).status).toBe(401); } finally { delete process.env.WEPOSTED_ALLOWED_EMAILS; }
    expect((await key("GET", "/posts")).status).toBe(200);
  });
  it("limits API keys to their permissions", async () => {
    const reader = asKey(await ana.key("read"));
    const writer = asKey(await ana.key("write"));
    const { post, versions } = await adapted(BODY, ["linkedin"]);
    expect((await reader("GET", "/posts")).status).toBe(200);
    expect((await reader("POST", "/posts", { body: "x" })).status).toBe(403);
    expect((await writer("POST", "/posts", { body: "x" })).status).toBe(200);
    expect((await writer("POST", `/posts/${post.id}/schedule`, { mode: "now" })).status).toBe(403);
    for (const [m, p, b] of [["GET", "/keys"], ["POST", "/keys", { name: "k" }], ["POST", "/accounts/connect", { platform: "x" }], ["DELETE", `/accounts/${versions[0].account.id}`]] as const) expect((await writer(m, p, b)).status, p).toBe(403);
    // A key without the publish permission can't change something that is about to go out.
    ok(await web("POST", `/posts/${post.id}/schedule`, { mode: "at", at: new Date(Date.now() + 86400_000).toISOString() }));
    expect((await writer("PATCH", `/versions/${versions[0].id}`, { text: "sneaky" })).status).toBe(403);
  });
  it("stops revoked keys and requests from other sites", async () => {
    const key = await ana.key("read");
    const k = ok(await web("GET", "/keys")).find((x: any) => key.startsWith(x.prefix));
    expect(JSON.stringify(k)).not.toContain(key);
    ok(await web("DELETE", `/keys/${k.id}`));
    expect((await asKey(key)("GET", "/posts")).status).toBe(401);
    expect((await asUser(ana.userId, "https://evil.test")("POST", "/posts", { body: "x" })).status).toBe(403);
  });
});
