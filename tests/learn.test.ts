// Learning from edits and results, and the weekly summary.
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const answers: unknown[] = [];
const asked: any[] = [];
vi.mock("openai", () => {
  class APIError extends Error {}
  class OpenAI {
    static APIError = APIError; static AuthenticationError = class extends APIError {}; static RateLimitError = class extends APIError {};
    responses = { create: async (body: any) => {
      asked.push(body);
      const a = answers.shift();
      if (!a) throw new Error("No answer prepared");
      if (a instanceof Error) throw a;
      return { model: body.model, status: "completed", incomplete_details: null, usage: { input_tokens: 1, output_tokens: 1 }, output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(a) }] }] };
    } };
  }
  return { default: OpenAI };
});

const { sweepEdits } = await import("@/core/learn");
const { provenTimes, topicResults } = await import("@/core/analytics");
const { announce, tellSummaries, weekSummary } = await import("@/core/summary");
const { leanOn } = await import("@/core/week");
const { voice } = await import("@/ai/writer");
const { getBrand } = await import("@/core/versions");
const { getDb, schema } = await import("@/db");
const { ok, person, work } = await import("./helpers");

const before = { ...process.env };
beforeEach(() => { answers.length = 0; asked.length = 0; process.env.WEPOSTED_AI = "openai"; });
afterAll(() => { process.env = before; });
const content = (text: string) => ({ title: "", text, parts: [] });

type Extra = Partial<typeof schema.versions.$inferInsert> & { topic?: string; numbers?: { impressions: number; likes: number }; readAt?: Date };
async function add(workspaceId: string, { topic = "", numbers, readAt, ...over }: Extra = {}) {
  const db = await getDb();
  const [post] = await db.insert(schema.posts).values({ workspaceId, title: "T", body: "B", pillar: topic }).returning();
  const [v] = await db.insert(schema.versions).values({ workspaceId, postId: post.id, platform: "mastodon", format: "post", content: content("Hello"), ...over }).returning();
  if (numbers) await db.insert(schema.metrics).values({ workspaceId, versionId: v.id, ...numbers, capturedAt: readAt ?? new Date(+v.publishedAt! + 30 * 3600_000) });
  return v;
}
const edited = (workspaceId: string, n: number, over: Extra = {}) => add(workspaceId, { edited: true, status: "scheduled", scheduledAt: new Date(Date.now() + 86400_000), written: content(`Draft ${n}. What do you think?`), content: content(`Draft ${n}.`), ...over });
const learnedAt = async (id: string) => (await (await getDb()).select().from(schema.versions).where(eq(schema.versions.id, id)))[0].learnedAt;

describe("learning from edits", () => {
  it("waits for three approved edits, then follows what they share", async () => {
    const { web, workspaceId } = await person("learner");
    await edited(workspaceId, 1); await edited(workspaceId, 2);
    await edited(workspaceId, 3, { status: "draft" }); // not approved yet
    await edited(workspaceId, 4, { written: null }); // written by hand
    await sweepEdits(); await work();
    expect(asked).toHaveLength(0);

    const third = await edited(workspaceId, 5);
    answers.push({ lessons: [{ rule: "Don't end with a question.", edits: [1, 2, 3], replaces: 0 }, { rule: "Mention bakers.", edits: [1], replaces: 0 }, { rule: "Use numbers.", edits: [1, 9], replaces: 0 }] });
    await sweepEdits(); await work();
    expect(ok(await web("GET", "/lessons")).lessons).toMatchObject([{ rule: "Don't end with a question.", edits: 3 }]);
    expect(await learnedAt(third.id)).toBeTruthy();
    expect(voice(await getBrand(workspaceId))).toContain("- Don't end with a question.");
    expect(ok(await web("GET", "/notifications")).notifications[0]).toMatchObject({ type: "learned" });

    await sweepEdits(); await work(); // the same edits don't count twice
    expect(asked).toHaveLength(1);
  });
  it("lets the person reword or remove one, and never learns a removed one again", async () => {
    const { web, workspaceId } = await person("chooser");
    for (const n of [1, 2, 3]) await edited(workspaceId, n);
    answers.push({ lessons: [{ rule: "Keep it short.", edits: [1, 2], replaces: 0 }, { rule: "No emoji.", edits: [2, 3], replaces: 0 }] });
    await sweepEdits(); await work();
    const [short, emoji] = ok(await web("GET", "/lessons")).lessons;
    expect(ok(await web("PATCH", `/lessons/${short.id}`, { rule: "Two paragraphs at most." })).rule).toBe("Two paragraphs at most.");
    ok(await web("DELETE", `/lessons/${emoji.id}`));
    expect((await getBrand(workspaceId)).lessons).toEqual(["Two paragraphs at most."]);

    for (const n of [4, 5, 6]) await edited(workspaceId, n);
    answers.push({ lessons: [{ rule: "No emoji", edits: [1, 2], replaces: 0 }, { rule: "Write three paragraphs.", edits: [1, 3], replaces: 1 }] });
    await sweepEdits(); await work();
    expect((await getBrand(workspaceId)).lessons).toEqual(["Write three paragraphs."]);
    const other = await person("stranger");
    expect((await other.web("DELETE", `/lessons/${ok(await web("GET", "/lessons")).lessons[0].id}`)).status).toBe(404);
  });
  it("uses nothing up when the AI can't be reached", async () => {
    const { workspaceId } = await person("offline");
    const v = await edited(workspaceId, 1); await edited(workspaceId, 2); await edited(workspaceId, 3);
    answers.push(new Error("down"));
    await sweepEdits(); await work();
    expect(await learnedAt(v.id)).toBeNull();
    await (await getDb()).execute(sql`UPDATE jobs SET status = 'failed' WHERE workspace_id = ${workspaceId}`);
    await sweepEdits(); await work(); // waits a day before trying again
    expect(asked).toHaveLength(1);
  });
});

describe("learning from results", () => {
  const days = (n: number, hour = 9) => { const d = new Date(Date.now() - n * 86400_000); d.setUTCHours(hour, 0, 0, 0); return d; };
  it("says nothing about topics and times until there is enough to go on", async () => {
    const { workspaceId } = await person("few");
    for (let i = 0; i < 9; i++) await add(workspaceId, { topic: i % 2 ? "A" : "B", status: "published", publishedAt: days(10 + i), numbers: { impressions: 100, likes: i } });
    expect(await topicResults(workspaceId)).toMatchObject({ enoughData: false, topics: [], measuredPosts: 9 });
    expect(await provenTimes(workspaceId, "UTC")).toEqual([]);
  });
  it("ranks topics and finds the times that did better", async () => {
    const { web, workspaceId } = await person("many");
    for (let i = 0; i < 20; i++) { const good = i < 4; await add(workspaceId, { topic: good ? "Lessons" : "News", status: "published", publishedAt: good ? days(7 * (i + 2), 14) : days(20 + i, 6), numbers: { impressions: 100, likes: good ? 20 : 2 } }); }
    const t = ok(await web("GET", "/analytics")).topics;
    expect(t.topics.map((x: any) => x.topic)).toEqual(["Lessons", "News"]);
    expect(t.topics[0].score).toBeGreaterThan(1.1);
    expect((await provenTimes(workspaceId, "UTC"))[0]).toEqual({ weekday: days(7).getUTCDay(), time: "14:00" });
  });
  it("puts at most half the posts at proven times, one a day", () => {
    const at = (weekday: number, time = "09:00") => ({ weekday, time });
    const all = [1, 2, 3, 4, 5].map((d) => at(d));
    expect(leanOn([at(3, "14:00"), at(3, "15:00"), at(6, "11:00"), at(0, "11:00")], [at(1), at(3), at(5)], all)).toEqual([at(3, "14:00"), at(6, "11:00"), at(1)]);
    expect(leanOn([], [at(1), at(1, "17:00")], [])).toEqual([at(1), at(1, "17:00")]);
  });
});

describe("the weekly summary", () => {
  // Monday 7 June 2027, 9:00. Last week is 31 May to 6 June.
  const now = new Date("2027-06-07T09:00:00Z");
  const on = (day: string, hour = "09") => new Date(`${day}T${hour}:00:00Z`);
  it("adds up what went out and compares both weeks at the same age", async () => {
    const { workspaceId } = await person("reviewer");
    const best = await add(workspaceId, { content: content("The best one"), status: "published", publishedAt: on("2027-06-02"), numbers: { impressions: 200, likes: 30 } });
    await add(workspaceId, { status: "published", publishedAt: on("2027-06-03"), numbers: { impressions: 100, likes: 1 } });
    await add(workspaceId, { platform: "linkedin", status: "published", publishedAt: on("2027-06-04") });
    await add(workspaceId, { status: "failed", scheduledAt: on("2027-06-05") });
    const old = await add(workspaceId, { status: "published", publishedAt: on("2027-05-26"), numbers: { impressions: 150, likes: 5 } });
    await (await getDb()).insert(schema.metrics).values({ workspaceId, versionId: old.id, impressions: 9000, likes: 5, capturedAt: on("2027-06-05") }); // read later, so not comparable
    const s = await weekSummary(workspaceId, undefined, now);
    expect(s).toMatchObject({ week: "2027-05-31", ends: "2027-06-06", originals: 3, best: best.id, missed: 1, silent: ["LinkedIn"], totals: { impressions: 300 }, previous: { impressions: 150 } });
    expect(announce(s)).toEqual({ type: "summary_ready", title: "Last week: 3 posts went out", body: "300 impressions, up 100% on the week before. Most engagement: “The best one”. 1 version didn't go out." });
    await expect(weekSummary(workspaceId, "2027-06-07", now)).rejects.toThrow(/isn't over/);
  });
  it("tells people once, on Monday morning where they are, and only when something went out", async () => {
    const early = await person("tokyo", "Asia/Tokyo");
    await add(early.workspaceId, { platform: "linkedin", status: "published", publishedAt: on("2027-06-02") });
    const quiet = await person("quiet");
    await add(quiet.workspaceId, { status: "published", publishedAt: on("2027-05-28", "12") });
    const notices = async (p: typeof early) => ok(await p.web("GET", "/notifications")).notifications as { title: string; body: string }[];
    await tellSummaries(new Date("2027-06-06T22:00:00Z")); // 7:00 in Tokyo
    expect(await notices(early)).toHaveLength(0);
    await tellSummaries(new Date("2027-06-06T23:30:00Z")); // 8:30
    await tellSummaries(now);
    expect(await notices(early)).toMatchObject([{ title: "Last week: 1 post went out", body: "LinkedIn doesn't share numbers with apps." }]);
    expect(await notices(quiet)).toHaveLength(0);
  });
});
