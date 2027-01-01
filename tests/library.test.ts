// First comments, lists of what goes out, media details and the analytics overview.
import { beforeAll, describe, expect, it } from "vitest";
import sharp from "sharp";
import { voice } from "@/ai/writer";
import { getDb, schema } from "@/db";
import { getBrand } from "@/core/versions";
import { PLATFORMS } from "@/platforms";
import { asKey, ok, person, png, upload, type Client } from "./helpers";

let ana: Awaited<ReturnType<typeof person>>;
let ben: typeof ana;
let web: Client;
beforeAll(async () => {
  ana = await person("lib-ana", "Asia/Kolkata");
  ben = await person("lib-ben");
  web = ana.web;
  for (const platform of ["linkedin", "x"]) ok(await web("POST", "/accounts/sandbox", { platform }));
});

describe("first comments", () => {
  it("belong to platforms that allow them, are checked for length, and need permission once scheduled", async () => {
    const post = ok(await web("POST", "/posts", { body: "Hello there, friends.", firstComment: "Link: https://example.com" }));
    const { versions } = ok(await web("POST", `/posts/${post.id}/adapt`, {}));
    const by = Object.fromEntries(versions.map((v: any) => [v.platform, v]));
    expect([by.x.firstComment, by.linkedin.firstComment]).toEqual(["Link: https://example.com", ""]);
    const long = ok(await web("PATCH", `/posts/${post.id}`, { firstComment: "a".repeat(300) }));
    expect(long.versions.find((v: any) => v.platform === "x").issues).toMatchObject([{ code: "comment_long", level: "block" }]);
    expect(long.versions.find((v: any) => v.platform === "linkedin").ready).toBe(true);
    ok(await web("PATCH", `/posts/${post.id}`, { firstComment: "Short" }));
    ok(await web("POST", `/posts/${post.id}/schedule`, { mode: "at", at: "2099-01-05T09:00" }));
    expect((await web("PATCH", `/posts/${post.id}`, { firstComment: "a".repeat(300) })).status).toBe(400);
    const writer = asKey(await ana.key("read", "write"));
    expect((await writer("PATCH", `/posts/${post.id}`, { firstComment: "Changed" })).status).toBe(403);
    expect((await writer("PATCH", `/posts/${post.id}`, { firstComment: "Short", pillar: "Product" })).status).toBe(200);
    expect(ok(await web("GET", "/versions?list=scheduled")).map((v: any) => v.platform).sort()).toEqual(["linkedin", "x"]);
    expect(ok(await web("GET", "/versions?list=scheduled&platform=x"))).toHaveLength(1);
    expect(ok(await web("GET", "/counts"))).toMatchObject({ scheduled: 1, attention: 0 });
  });
});

describe("brand voice", () => {
  it("passes tones, words and rules to the writer", async () => {
    ok(await web("PATCH", "/brand", { tones: ["candid"], useWords: ["ship"], channelRules: { x: "No hashtags" } }));
    const text = voice(await getBrand(ana.workspaceId));
    expect(text).toContain("Tone: candid");
    expect(text).toContain("ship");
    expect((await web("PATCH", "/brand", { channelRules: { myspace: "x" } })).status).toBe(400);
    expect((await web("POST", "/ai/edit", { action: "tone", text: "Hi" })).status).toBe(400);
  });
});

describe("media", () => {
  it("files, finds, checks and crops images", async () => {
    const wide = await upload(web, await png(2100, 300), "wide board.png");
    ok(await web("PATCH", `/media/${wide.id}`, { folder: "Team" }));
    expect(ok(await web("GET", "/media?folder=Team&search=board"))).toHaveLength(1);
    expect(ok(await web("GET", "/media?search=nothing"))).toHaveLength(0);
    const post = ok(await web("POST", "/posts", { body: "With a picture", mediaIds: [wide.id] }));
    const d = ok(await web("GET", `/media/${wide.id}/details`));
    expect(d.usedIn).toMatchObject([{ id: post.id }]);
    const fit = Object.fromEntries(d.fits.map((f: any) => [f.platform, f]));
    expect(fit.linkedin.fits).toBe(true);
    expect(fit.instagram).toBeUndefined(); // it rests
    expect(d.fits.map((f: any) => f.platform)).toEqual(PLATFORMS.map((p) => p.id));
    const cut = ok(await web("POST", `/media/${wide.id}/crop`, { x: 0.5, y: 0, width: 0.1, height: 1 }));
    expect(cut).toMatchObject({ width: 210, height: 300, folder: "Team", name: "wide board 210x300.png" });
    expect((await ben.web("GET", `/media/${wide.id}/details`)).status).toBe(404);
    expect(ok(await web("GET", "/media-summary"))).toMatchObject({ images: 2, videos: 0, folders: [{ name: "Team", files: 2 }] });
    const gif = await upload(web, await sharp({ create: { width: 20, height: 20, channels: 3, background: "#fff" } }).gif().toBuffer(), "a.gif");
    expect((await web("POST", `/media/${gif.id}/crop`, { x: 0, y: 0, width: 1, height: 1 })).status).toBe(400);
  });
});

describe("analytics overview", () => {
  it("counts new views per day, compares periods and finds good times only with enough posts", async () => {
    const db = await getDb();
    const post = ok(await ben.web("POST", "/posts", { body: "x" }));
    const DAY = 86400_000;
    const add = async (ago: number, readings: [number, number][], platform = "x") => {
      const publishedAt = new Date(Date.now() - ago * DAY);
      const [v] = await db.insert(schema.versions).values({ workspaceId: ben.workspaceId, postId: post.id, platform, format: "post", content: { title: "", text: "x", parts: [] }, status: "published", publishedAt }).returning();
      for (const [after, impressions] of readings) await db.insert(schema.metrics).values({ workspaceId: ben.workspaceId, versionId: v.id, impressions, likes: 10, comments: 0, shares: 0, capturedAt: new Date(+publishedAt + after * DAY) });
    };
    expect(ok(await ben.web("GET", "/analytics?days=7"))).toMatchObject({ previous: null, perDay: [], times: { enoughData: false, best: null } });
    await add(5, [[1, 100], [3, 160]]);
    await add(9, [[1, 50], [6, 90]]);
    const o = ok(await ben.web("GET", "/analytics?days=7"));
    expect(o.totals).toMatchObject({ posts: 1, impressions: 160, failed: 0 });
    expect(o.previous).toMatchObject({ posts: 1, impressions: 90 });
    // 100 and 60 from the new post, 40 from the older one.
    expect(o.perDay).toHaveLength(7);
    expect(o.perDay.map((d: any) => d.views).filter(Boolean).sort((a: number, b: number) => a - b)).toEqual([40, 60, 100]);
    expect(ok(await ben.web("GET", "/analytics?days=7&platform=linkedin")).totals.posts).toBe(0);
    for (let i = 0; i < 20; i++) await add(40 + (i % 3) * 7, [[2, i < 10 ? 100 : 1000]]);
    const t = ok(await ben.web("GET", "/analytics?days=7")).times;
    expect(t.enoughData).toBe(true);
    expect(t.cells.length).toBeGreaterThan(0);
  });
});
