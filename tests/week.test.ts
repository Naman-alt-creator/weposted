// A planned week: what gets chosen, what waits for a yes, and what happens when something goes wrong.
import http from "node:http";
import type { AddressInfo } from "node:net";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as adapting from "@/core/adapt";
import { AppError } from "@/core/errors";
import { addDays, dayKey, dayStart, monday } from "@/core/time";
import { approveWeek, postingTimes, sweepAhead, writeAhead } from "@/core/week";
import { getDb, schema } from "@/db";
import { asKey, ok, person, skipWaits, work, type Client } from "./helpers";

const LINES = Array.from({ length: 7 }, (_, i) => `Reason ${"abcdefg"[i]} is that bakers start before the bank opens, so payday slips when nobody ${["checks", "calls", "asks", "signs", "counts", "waits", "looks"][i]} in time.`);
let lines = LINES;
let down = false;
let server: http.Server;
let address = "";
beforeAll(async () => {
  process.env.WEPOSTED_ALLOW_PRIVATE_HOSTS = "true";
  server = http.createServer((_, res) => {
    if (down) { res.statusCode = 500; res.end("no"); return; }
    res.setHeader("content-type", "text/html");
    res.end(`<html><head><title>Acme</title></head><body>${lines.map((l) => `<p>${l}</p>`).join("")}</body></html>`);
  }).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); delete process.env.WEPOSTED_ALLOW_PRIVATE_HOSTS; });

const today = () => dayKey(new Date(), "UTC");
const current = () => monday(today());
const next = () => addDays(current(), 7);
const connect = (web: Client, ...platforms: string[]) => Promise.all(platforms.map((platform) => web("POST", "/accounts/sandbox", { platform }).then(ok)));

/** Someone with an approved strategy and two channels. */
async function ready(name: string, perWeek = 3, timezone = "UTC") {
  const p = await person(name, timezone);
  ok(await p.web("POST", "/strategy", { link: address }));
  ok(await p.web("PATCH", "/strategy", { perWeek }));
  ok(await p.web("POST", "/strategy/approve"));
  await connect(p.web, "linkedin", "mastodon");
  return p;
}
const plan = async (web: Client, week = next()) => { ok(await web("POST", "/week/plan", { week })); await work(); return ok(await web("GET", `/week?week=${week}`)); };
const notices = async (web: Client) => ok(await web("GET", "/notifications")).notifications as { type: string; title: string; body: string }[];

describe("posting times", () => {
  const slot = (weekday: number, time: string, platform: string | null = null) => ({ weekday, time, platform });
  it("spreads posts over the workdays at the queue's times", () => {
    expect(postingTimes(3, [1, 2, 3, 4, 5].map((d) => slot(d, "10:30")))).toEqual([1, 3, 5].map((weekday) => ({ weekday, time: "10:30" })));
    expect(postingTimes(2, [])).toEqual([2, 4].map((weekday) => ({ weekday, time: "09:00" })));
  });
  it("follows the days in the queue when they differ", () => {
    expect(postingTimes(3, [slot(6, "11:00"), slot(1, "08:00"), slot(1, "17:00")])).toEqual([{ weekday: 1, time: "08:00" }, { weekday: 6, time: "11:00" }, { weekday: 1, time: "17:00" }]);
    expect(postingTimes(1, [slot(2, "07:00", "linkedin"), slot(2, "12:00")])).toEqual([{ weekday: 2, time: "12:00" }]); // a shared time comes first
  });
});

describe("planning a week", () => {
  it("says what is missing first", async () => {
    const { web } = await person("early");
    const needs = async () => ok(await web("GET", "/week")).needs;
    expect(await needs()).toBe("strategy");
    expect((await web("POST", "/week/plan")).data.error.message).toMatch(/Make a strategy first/);
    ok(await web("POST", "/strategy", { link: address }));
    expect(await needs()).toBe("approval");
    ok(await web("POST", "/strategy/approve"));
    expect(await needs()).toBe("channel");
    expect((await web("POST", "/week/plan")).data.error.message).toMatch(/Connect a channel/);
    await connect(web, "linkedin");
    expect(await needs()).toBeNull();
  });

  it("writes every post for every channel and schedules nothing", async () => {
    const { web } = await ready("steady");
    const before = ok(await web("GET", `/week?week=${next()}`));
    expect(before).toMatchObject({ state: "none", posts: [], needs: null });
    expect(before.openTimes).toEqual([0, 2, 4].map((d) => `${addDays(next(), d)}T09:00:00.000Z`));

    const started = ok(await web("POST", "/week/plan", { week: addDays(next(), 3) })); // any day in the week will do
    expect(started).toMatchObject({ week: next(), state: "writing" });
    expect((await web("POST", "/week/approve", { week: next() })).data.error.message).toMatch(/still being written/);
    await Promise.all([web("POST", "/week/plan", { week: next() }), web("POST", "/week/plan", { week: next() })]); // pressing it again changes nothing
    await work();

    const week = ok(await web("GET", "/week")); // the week that waits for you is the one shown
    expect(week).toMatchObject({ week: next(), state: "ready", note: "" });
    expect(week.posts.map((p: any) => p.at)).toEqual(before.openTimes);
    for (const p of week.posts) {
      expect(p.versions.map((v: any) => v.platform).sort()).toEqual(["linkedin", "mastodon"]);
      expect(p.versions.every((v: any) => v.status === "draft" && v.ready)).toBe(true);
    }
    expect(new Set(week.posts.map((p: any) => p.title)).size).toBe(3);
    expect(ok(await web("GET", "/counts")).scheduled).toBe(0);
    expect(ok(await web("GET", "/strategy")).strategy.ideas.filter((i: any) => i.postId)).toHaveLength(3); // the strategy knows they're used
    expect((await notices(web)).map((n) => n.type)).toEqual(["week_ready"]);
  });

  it("keeps to days that are still free, and only this week or the next", async () => {
    const { web } = await ready("busy");
    const post = ok(await web("POST", "/posts", { title: "Mine", body: "We close on Mondays." }));
    ok(await web("POST", `/posts/${post.id}/adapt`, { platforms: ["linkedin"] }));
    ok(await web("POST", `/posts/${post.id}/schedule`, { mode: "at", at: `${addDays(next(), 2)}T15:00` }));
    expect((await plan(web)).posts.map((p: any) => p.at.slice(0, 10))).toEqual([next(), addDays(next(), 4)]);
    expect((await web("POST", "/week/plan", { week: addDays(next(), 7) })).data.error.message).toMatch(/Only this week and next week/);
    expect((await web("GET", "/week?week=soon")).status).toBe(400);
  });

  it("finds new ideas once the first ones are used, without repeating any", async () => {
    const { web, workspaceId } = await ready("prolific", 5);
    const first = await plan(web);
    expect(first.posts).toHaveLength(5);
    // The same week again for someone who took everything out: seven lines on the page, five used.
    for (const p of first.posts) ok(await web("DELETE", `/week/posts/${p.id}`));
    expect(ok(await web("GET", `/week?week=${next()}`)).state).toBe("none");
    const second = await plan(web);
    const titles = [...first.posts, ...second.posts].map((p: any) => p.title);
    expect(new Set(titles).size).toBe(titles.length);
    expect(second.posts.length).toBeGreaterThan(0);
    expect(second.note).toMatch(/Planned \d of 5 posts/);
    expect(ok(await web("GET", "/posts?limit=100")).posts).toHaveLength(titles.length); // what was taken out is still a draft
    void workspaceId;
  });

  it("says so when the pages can't be read or hold nothing new", async () => {
    const { web } = await ready("dry", 5);
    ok(await web("PATCH", "/strategy", { ideas: [] }));
    down = true;
    try {
      const week = await plan(web);
      expect(week).toMatchObject({ state: "failed", posts: [] });
      expect(week.note).toMatch(/answered with an error \(500\)/);
      expect((await notices(web))[0]).toMatchObject({ type: "week_failed", body: week.note });
    } finally { down = false; }
    expect((await plan(web)).state).toBe("ready"); // trying again works
  });

  it("retries a post that failed without writing it twice, then lets the person try again", async () => {
    const { web } = await ready("unlucky", 1);
    const real = adapting.adaptPost;
    let calls = 0;
    const spy = vi.spyOn(adapting, "adaptPost").mockImplementation(async (ws, i) => {
      calls++;
      if (i.platforms!.length > 1) return { ...(await real(ws, { ...i, platforms: ["linkedin"] })), failed: [{ platform: "mastodon", reason: "The AI is busy. Try again in a minute." }] };
      throw new AppError("unavailable", "The AI is busy. Try again in a minute.");
    });
    try {
      ok(await web("POST", "/week/plan", { week: next() }));
      for (let n = 0; n < 6; n++) { await work(); await skipWaits(); }
      expect(calls).toBe(4);
      const week = ok(await web("GET", `/week?week=${next()}`));
      expect(week.posts[0]).toMatchObject({ status: "failed", error: "The AI is busy. Try again in a minute." });
      expect(week.posts[0].versions.map((v: any) => v.platform)).toEqual(["linkedin"]); // the finished part is kept
    } finally { spy.mockRestore(); }
    const again = await plan(web);
    expect(again.posts[0]).toMatchObject({ status: "written", error: "" });
    expect(again.posts[0].versions).toHaveLength(2);
    expect(ok(await web("GET", "/posts")).posts).toHaveLength(1);
  });
});

describe("approving a week", () => {
  it("schedules every version at its planned time, once", async () => {
    const { web, key } = await ready("approver", 2, "America/New_York");
    const week = await plan(web);
    expect(week.posts[0].at).toBe(dayStart(addDays(next(), 1), "America/New_York").toISOString().replace(/T(\d\d)/, (_, h) => `T${String(Number(h) + 9).padStart(2, "0")}`));
    ok(await web("PATCH", `/week/posts/${week.posts[1].id}`, { at: `${addDays(next(), 5)}T18:30` }));

    const writer = asKey(await key("read", "write"));
    expect((await writer("POST", "/week/approve", { week: next() })).status).toBe(403); // a key that can't publish can't approve
    const done = ok(await web("POST", "/week/approve", { week: next() }));
    expect(done).toMatchObject({ scheduled: 4, posts: 2, moved: [], failed: [] });
    expect(done.week).toMatchObject({ state: "approved" });
    const saturday = done.week.posts[1];
    expect(saturday.versions.map((v: any) => [v.status, v.scheduledAt])).toEqual([["scheduled", saturday.at], ["scheduled", saturday.at]]);
    expect((await web("POST", "/week/approve", { week: next() })).data.error.message).toMatch(/nothing left to approve/);
    for (const [method, body] of [["PATCH", { at: `${addDays(next(), 6)}T09:00` }], ["DELETE"]] as const) expect((await web(method, `/week/posts/${saturday.id}`, body)).data.error.message).toMatch(/already approved/);
  });

  it("reports what can't go out and schedules the rest", async () => {
    const { web } = await ready("mixed", 1);
    const [post] = (await plan(web)).posts;
    const bad = post.versions.find((v: any) => v.platform === "mastodon");
    ok(await web("PATCH", `/versions/${bad.id}`, { text: "x".repeat(600) }));
    const done = ok(await web("POST", "/week/approve", { week: next() }));
    expect(done.scheduled).toBe(1);
    expect(done.failed).toEqual([expect.objectContaining({ platform: "mastodon", postId: post.postId })]);
    expect(done.week.state).toBe("ready"); // the one with a problem still waits
    ok(await web("PATCH", `/versions/${bad.id}`, { text: "Short enough." }));
    expect(ok(await web("POST", "/week/approve", { week: next() })).week.state).toBe("approved");
  });

  it("moves a post whose time has passed to the next free day instead of posting it at once", async () => {
    const { web, workspaceId } = await ready("late", 3);
    const week = await plan(web);
    const now = new Date(+new Date(week.posts[1].at) + 1000); // two of three are late
    await approveWeek(workspaceId, next(), now).then((done) => {
      expect(done.moved.map((m) => m.at.toISOString().slice(0, 10))).toEqual([addDays(next(), 7), addDays(next(), 9)]);
      expect(done.posts).toBe(3);
    });
  });

  it("is private to its workspace", async () => {
    const mine = await ready("owner", 1);
    const [post] = (await plan(mine.web)).posts;
    const other = await ready("stranger", 1);
    expect(ok(await other.web("GET", `/week?week=${next()}`)).posts).toEqual([]);
    expect((await other.web("POST", "/week/approve", { week: next() })).status).toBe(404);
    expect((await other.web("DELETE", `/week/posts/${post.id}`)).status).toBe(404);
  });
});

describe("writing ahead", () => {
  // A Monday morning, so the queue's workdays are the same whenever this runs.
  const start = () => new Date(+dayStart(next(), "UTC") + 6 * 3600_000);
  const postsOf = async (workspaceId: string) => (await getDb()).select().from(schema.weekPosts).where(eq(schema.weekPosts.workspaceId, workspaceId)).orderBy(schema.weekPosts.at);
  const asked = async (workspaceId: string) => (await getDb()).select().from(schema.jobs).where(and(eq(schema.jobs.workspaceId, workspaceId), eq(schema.jobs.type, "write_ahead")));

  it("leaves out Dev.to and Product Hunt, which aren't places for a post a day", async () => {
    const { web, workspaceId } = await ready("launcher", 1);
    await connect(web, "devto", "producthunt");
    expect(await writeAhead(workspaceId, start())).toMatchObject({ started: 1, channels: ["LinkedIn", "Mastodon"] });
  });

  it("fills the free days of the coming week, and stops while five wait", async () => {
    const { web, workspaceId } = await ready("regular", 3);
    expect(await writeAhead(workspaceId, start())).toMatchObject({ started: 3, channels: ["LinkedIn", "Mastodon"] });
    await work();
    const posts = await postsOf(workspaceId);
    expect(posts.map((p) => [dayKey(p.at, "UTC"), p.status])).toEqual([0, 2, 4].map((n) => [addDays(next(), n), "written"]));
    expect((await writeAhead(workspaceId, start())).started).toBe(0); // every day has its post
    expect((await writeAhead(workspaceId, new Date(+start() + 7 * 86400_000))).started).toBe(2); // two more make five
    await work();
    expect((await writeAhead(workspaceId, new Date(+start() + 14 * 86400_000))).started).toBe(0);
    expect(ok(await web("GET", "/counts"))).toMatchObject({ scheduled: 0, feed: 5 });
  });

  it("writes before a channel is connected, and connecting one lets it out", async () => {
    const p = await person("eager");
    ok(await p.web("POST", "/strategy", { link: address })); ok(await p.web("POST", "/strategy/approve"));
    const { started, channels } = await writeAhead(p.workspaceId, start());
    expect(started).toBeGreaterThan(0); expect(channels.length).toBeGreaterThan(0);
    await work();
    const [item] = ok(await p.web("GET", "/feed")).items;
    expect(item).toMatchObject({ kind: "post", state: "ready", can: ["approve", "skip"] });
    expect((await p.web("POST", "/feed/approve", { id: item.id })).data.error.message).toMatch(/connect/i);
    await connect(p.web, ...item.channels.map((c: any) => c.id));
    expect(ok(await p.web("POST", "/feed/approve", { id: item.id }))).toMatchObject({ posts: 1, scheduled: item.channels.length, failed: [] });
    expect(ok(await p.web("GET", "/feed")).items.map((x: any) => x.id)).not.toContain(item.id);
    expect(ok(await p.web("GET", "/counts")).scheduled).toBe(1); // only that one
  });

  it("starts by itself once a day, unless it's switched off or the strategy needs another yes", async () => {
    const [on, off, changed] = [await ready("daily", 1), await ready("manual", 1), await ready("rethinking", 1)];
    ok(await off.web("PATCH", "/workspace", { autoPlan: false }));
    ok(await changed.web("PATCH", "/strategy", { message: "Something else" }));
    await sweepAhead(); await work(); await sweepAhead();
    expect(await asked(on.workspaceId)).toHaveLength(1);
    expect(await postsOf(on.workspaceId)).toHaveLength(1);
    await sweepAhead(new Date(Date.now() + 21 * 3600_000));
    expect(await asked(on.workspaceId)).toHaveLength(2);
    expect(await asked(off.workspaceId)).toHaveLength(0);
    expect(await asked(changed.workspaceId)).toHaveLength(0);
  });
});
