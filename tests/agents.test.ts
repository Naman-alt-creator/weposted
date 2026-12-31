// Channel agents, the chat with them, and the to-do list.
import { eq } from "drizzle-orm";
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

const { channelGuide } = await import("@/ai/writer");
const { chatSystem } = await import("@/ai/chat");
const { getBrand } = await import("@/core/versions");
const { getDb, schema } = await import("@/db");
const { ADAPTERS, platform } = await import("@/platforms");
const { asKey, ok, person } = await import("./helpers");

const before = { ...process.env };
beforeEach(() => { answers.length = 0; asked.length = 0; process.env.WEPOSTED_AI = "openai"; });
afterAll(() => { process.env = before; });

const connect = async (workspaceId: string, id: string, status: "active" | "expired" = "active") =>
  (await (await getDb()).insert(schema.accounts).values({ workspaceId, platform: id, externalId: `${id}-1`, handle: `@${id}`, name: "Maya", status } as typeof schema.accounts.$inferInsert).returning())[0];
const all = (x: unknown) => JSON.stringify(x);
const clean = { claims: [] };
const reply = (over: object = {}) => ({ reply: "Here you go.", drafts: [], rules: [], ...over });

describe("channel agents", () => {
  it("know something about every platform, and name the platform's own page where they claim how it ranks posts", () => {
    for (const p of ADAPTERS) {
      expect(p.advice?.length, p.id).toBeGreaterThanOrEqual(2);
      for (const a of p.advice!) {
        expect(a.text.length, a.text).toBeLessThan(200);
        if (a.from) expect(a.from).toMatch(/^https:\/\//);
        if (/\b(rank|algorithm|signal|matter most|weighs most|held back|shows fewer|shows less)\b/i.test(a.text)) expect(a.from, `${p.id}: ${a.text}`).toBeTruthy();
      }
    }
  });

  it("follow the person's rules for one channel without touching the others", async () => {
    const { web, workspaceId } = await person("agents");
    await connect(workspaceId, "linkedin"); await connect(workspaceId, "x");
    expect(ok(await web("GET", "/agents")).agents.map((a: any) => a.name)).toEqual(["LinkedIn agent", "X agent"]);
    ok(await web("PATCH", "/agents/linkedin", { rules: "No emoji" }));
    ok(await web("PATCH", "/agents/x", { add: "No hashtags" }));
    ok(await web("PATCH", "/agents/x", { add: "no hashtags" })); // said twice
    expect(ok(await web("PATCH", "/agents/x", { add: "Under 200 characters" })).rules).toBe("No hashtags\nUnder 200 characters");
    const brand = await getBrand(workspaceId);
    expect(brand.channelRules).toEqual({ linkedin: "No emoji", x: "No hashtags\nUnder 200 characters" });
    expect(channelGuide(brand, platform("x"))).toContain("Under 200 characters");
    expect(channelGuide(brand, platform("x"))).toContain("Good to know about X");
    expect(channelGuide(brand, platform("x"))).not.toContain("No emoji");
    expect(ok(await web("PATCH", "/agents/x", { rules: "" })).rules).toBe("");
    expect((await web("PATCH", "/agents/x", { rules: "a".repeat(1001) })).status).toBe(400);
    expect((await web("GET", "/agents/myspace")).status).toBe(400);
    // A platform without an account has an agent ready.
    expect(ok(await web("GET", "/agents/tiktok"))).toMatchObject({ name: "TikTok agent", accounts: [] });
  });

  it("follow an instruction until its last day, and in place of one for every channel", async () => {
    const { web, workspaceId } = await person("instructions");
    const tell = (body: object) => web("PATCH", "/agents/linkedin", body);
    ok(await web("PATCH", "/brand", { instructions: "Never use hashtags\nBe brief" }));
    ok(await tell({ add: "Mention the new\n scheduler", until: "2099-12-31" }));
    const agent = ok(await tell({ add: "Two hashtags at the end", instead: "Never use hashtags" }));
    expect(agent.own).toMatchObject([{ text: "Mention the new scheduler", until: "2099-12-31", over: false }, { text: "Two hashtags at the end", until: null, instead: "Never use hashtags" }]);
    expect(agent.own[0].added).toMatch(/^\d{4}-/);
    expect(agent.shared).toEqual([{ text: "Never use hashtags", replaced: true }, { text: "Be brief", replaced: false }]);
    const guide = async (id = "linkedin") => channelGuide(await getBrand(workspaceId), platform(id));
    expect(await guide()).toContain('Two hashtags at the end (on this channel, instead of "Never use hashtags")');
    expect(await guide("x")).not.toContain("Two hashtags");
    expect((await tell({ add: "Late", until: "2020-01-01" })).status).toBe(400);
    expect((await tell({ add: "Late", until: "soon" })).status).toBe(400);
    expect((await tell({ until: "2099-01-01" })).status).toBe(400);

    // Its last day passes: nothing written follows it, but it is still there to bring back.
    const db = await getDb();
    const notes = (await getBrand(workspaceId)).ruleNotes;
    await db.update(schema.brandVoices).set({ ruleNotes: { linkedin: notes.linkedin.map((n) => (n.until ? { ...n, until: "2020-01-01" } : n)) } }).where(eq(schema.brandVoices.workspaceId, workspaceId));
    expect(await guide()).not.toContain("scheduler");
    expect(ok(await web("GET", "/agents/linkedin"))).toMatchObject({ rules: "Two hashtags at the end", own: [{ over: true }, { over: false }] });
    ok(await tell({ replace: "Mention the new scheduler", add: "Mention the scheduler", until: null }));
    expect(await guide()).toContain("Mention the scheduler\nTwo hashtags");

    // Changing the words keeps what it replaces. Removing it brings the shared one back.
    expect(ok(await tell({ replace: "two hashtags at the end", add: "One hashtag at the end" })).own[1]).toMatchObject({ text: "One hashtag at the end", instead: "Never use hashtags" });
    const after = ok(await tell({ remove: "One hashtag at the end" }));
    expect(after.own).toHaveLength(1);
    expect(after.shared[0].replaced).toBe(false);
    expect((await tell({ remove: "One hashtag at the end" })).status).toBe(404);
  });

  it("write a sample under their instructions, and save nothing", async () => {
    const { web, workspaceId } = await person("sampler");
    expect((await web("POST", "/agents/linkedin/sample")).status).toBe(400); // nothing to write from
    ok(await web("POST", "/posts", { title: "Fewer steps", body: "We cut onboarding to 3 steps." }));
    ok(await web("PATCH", "/agents/linkedin", { add: "End with a question" }));
    answers.push({ format: "post", title: "", text: "We cut onboarding to 3 steps. Which would you drop?", parts: [] }, clean);
    expect(ok(await web("POST", "/agents/linkedin/sample"))).toMatchObject({ from: "post", title: "Fewer steps", content: { text: "We cut onboarding to 3 steps. Which would you drop?" } });
    expect(all(asked[0])).toContain("End with a question");
    expect(await (await getDb()).select().from(schema.versions).where(eq(schema.versions.workspaceId, workspaceId))).toHaveLength(0);
  });
});

describe("chat", () => {
  it("answers from the brand's own work, and only suggests", async () => {
    const { web, workspaceId, userId } = await person("talker");
    await connect(workspaceId, "x"); await connect(workspaceId, "linkedin");
    ok(await web("POST", "/posts", { title: "Fewer steps", body: "We cut onboarding to 3 steps." }));
    answers.push(reply({ drafts: [{ platform: "x", title: "Steps", text: "We cut onboarding to 3 steps and 900 people noticed." }, { platform: "all", title: "Steps", text: "Three steps." }], rules: [{ platform: "x", rule: "No hashtags" }] }));
    answers.push({ claims: ["900 people noticed."] }, clean);
    const chat = ok(await web("POST", "/chats/messages", { message: "Write an X post on our onboarding. Never use hashtags on X." }));
    expect(chat).toMatchObject({ title: "Write an X post on our onboarding. Never use hashtags on X.", platform: null });
    const [said, got] = chat.messages;
    expect(said).toMatchObject({ role: "person" });
    expect(got.drafts).toMatchObject([{ platform: "x", by: "X agent" }, { platform: null, by: null }]);
    expect(all(got.drafts[0].notes)).toContain("900");
    expect(got.rules).toHaveLength(1);
    expect(all(asked[0])).toContain("Fewer steps");
    expect(all(asked[0])).toContain("you must never say that you did or will");

    // Nothing was made or changed by the answer itself.
    expect(ok(await web("GET", "/posts")).posts ?? ok(await web("GET", "/posts"))).toHaveLength(1);
    expect((await getBrand(workspaceId)).channelRules).toEqual({});

    const { postId } = ok(await web("POST", `/chats/messages/${got.id}/accept`, { draft: 0 }));
    expect(ok(await web("POST", `/chats/messages/${got.id}/accept`, { draft: 0 })).postId).toBe(postId);
    const post = ok(await web("GET", `/posts/${postId}`));
    expect(post.versions).toMatchObject([{ platform: "x", status: "draft", content: { text: got.drafts[0].text } }]);
    const whole = ok(await web("POST", `/chats/messages/${got.id}/accept`, { draft: 1 }));
    expect(ok(await web("GET", `/posts/${whole.postId}`)).versions).toEqual([]);
    ok(await web("POST", `/chats/messages/${got.id}/accept`, { rule: 0 }));
    expect((await getBrand(workspaceId)).channelRules).toEqual({ x: "No hashtags" });
    expect((await web("POST", `/chats/messages/${got.id}/accept`, { draft: 9 })).status).toBe(400);
    expect(ok(await web("GET", `/chats/${chat.id}`)).messages[1]).toMatchObject({ drafts: [{ postId }, { postId: whole.postId }], rules: [{ saved: true }] });

    // A follow-up carries the conversation.
    answers.push(reply({ reply: "Shorter it is." }));
    ok(await web("POST", "/chats/messages", { chatId: chat.id, message: "Shorter" }));
    expect(all(asked.at(-1))).toContain("Never use hashtags on X");
    expect(all(asked.at(-1))).toContain("[Draft for X agent]");
    expect(ok(await web("GET", `/chats/${chat.id}`)).messages).toHaveLength(4);
    expect(ok(await web("GET", "/chats")).chats).toHaveLength(1);
    void userId;
  });

  it("works from the files someone adds, and keeps them for the next question", async () => {
    const { web } = await person("filer"), notes = { name: "call-notes.md", text: "Loafly was paid late twice in March." };
    answers.push(reply({}), reply({}));
    const chat = ok(await web("POST", "/chats/messages", { message: "What stands out?", files: [notes] }));
    expect(chat.messages[0].files).toEqual(["call-notes.md"]);
    expect(all(asked[0])).toContain(notes.text);
    ok(await web("POST", "/chats/messages", { chatId: chat.id, message: "And in one line?" }));
    expect(all(asked.at(-1))).toContain(notes.text);
    expect(JSON.stringify(ok(await web("GET", `/chats/${chat.id}`)))).not.toContain(notes.text); // only the names are sent back
    for (const files of [[{ name: "long.txt", text: "a".repeat(12_001) }], [notes, notes, notes, notes], [{ name: "empty.txt", text: " " }]]) expect((await web("POST", "/chats/messages", { message: "Hi", files })).status).toBe(400);
  });

  it("saves nothing when there is no answer", async () => {
    const { web } = await person("unlucky");
    answers.push(new Error("down"));
    expect((await web("POST", "/chats/messages", { message: "Hello" })).status).toBeGreaterThanOrEqual(400);
    expect(ok(await web("GET", "/chats")).chats).toEqual([]);
  });

  it("speaks as one channel's agent, with its limits", async () => {
    const { web, workspaceId } = await person("focused");
    await connect(workspaceId, "x");
    answers.push(reply({ drafts: [{ platform: "x", title: "", text: "a".repeat(300) }] }), clean);
    const chat = ok(await web("POST", "/chats/messages", { message: "Write one", platform: "x" }));
    expect(chat.platform).toBe("x");
    expect(all(asked[0])).toContain("the X agent in WePosted");
    expect(all(chat.messages[1].drafts[0].notes)).toContain("280");
    expect((await web("POST", "/chats/messages", { message: "Hi", platform: "myspace" })).status).toBe(400);
    expect(chatSystem(await getBrand(workspaceId), null, [])).toContain("none yet");
  });

  it("is private to the person who wrote it, also inside one brand", async () => {
    const [ana, ben] = [await person("ana-chat"), await person("ben-chat")];
    answers.push(reply());
    const chat = ok(await ana.web("POST", "/chats/messages", { message: "A secret plan" }));
    await (await getDb()).insert(schema.members).values({ workspaceId: ana.workspaceId, userId: ben.userId, role: "owner" });
    await (await getDb()).update(schema.users).set({ workspaceId: ana.workspaceId }).where(eq(schema.users.id, ben.userId));
    expect(ok(await ben.web("GET", "/workspace")).id).toBe(ana.workspaceId);
    expect(ok(await ben.web("GET", "/chats")).chats).toEqual([]);
    for (const [method, path] of [["GET", `/chats/${chat.id}`], ["DELETE", `/chats/${chat.id}`]] as const) expect((await ben.web(method, path)).status).toBe(404);
    expect((await ben.web("POST", "/chats/messages", { chatId: chat.id, message: "Go on" })).status).toBe(404);
    expect((await ben.web("POST", `/chats/messages/${chat.messages[1].id}/accept`, { draft: 0 })).status).toBe(404);
    const reader = asKey(await ana.key("read"));
    expect((await reader("POST", "/chats/messages", { message: "Hi" })).status).toBe(403);
    ok(await ana.web("DELETE", `/chats/${chat.id}`));
    expect(ok(await ana.web("GET", "/chats")).chats).toEqual([]);
  });
});

describe("to do", () => {
  it("lists what waits for the person, and nothing else", async () => {
    const { web, workspaceId } = await person("busy");
    const kinds = async () => ok(await web("GET", "/home")).todo.map((t: any) => t.kind);
    expect(await kinds()).toEqual(["strategy", "connect"]);
    const db = await getDb();
    const plan = { about: "", audience: "", tone: "", message: "", perWeek: 3, topics: [], ideas: [] };
    await db.insert(schema.strategies).values({ workspaceId, link: "https://example.com", plan });
    await connect(workspaceId, "x", "expired");
    expect(await kinds()).toEqual(["reconnect", "approve_strategy"]);
    await db.update(schema.strategies).set({ approvedAt: new Date() }).where(eq(schema.strategies.workspaceId, workspaceId));
    expect(await kinds()).toEqual(["reconnect"]); // it plans by itself
    ok(await web("PATCH", "/workspace", { autoPlan: false }));
    expect(await kinds()).toEqual(["reconnect", "plan_week"]);
    const post = ok(await web("POST", "/posts", { title: "Late", body: "Text" }));
    await db.insert(schema.versions).values({ workspaceId, postId: post.id, platform: "x", format: "post", content: { title: "", text: "Text", parts: [] }, status: "failed", errorMessage: "X said no." });
    expect(ok(await web("GET", "/home")).todo[0]).toMatchObject({ kind: "failed", title: "Late didn't go out on X", detail: "X said no.", postId: post.id });
    expect(ok(await web("GET", "/counts")).todo).toBe(3);

    const { addDays, dayKey, monday } = await import("@/core/time");
    const next = addDays(monday(dayKey(new Date(), "UTC")), 7);
    await db.insert(schema.weeks).values({ workspaceId, starts: next, status: "planned" });
    const draft = ok(await web("POST", "/posts", { title: "Planned", body: "Text" }));
    await db.insert(schema.weekPosts).values({ workspaceId, starts: next, at: new Date(), title: "Planned", status: "written", postId: draft.id });
    for (const platform of ["x", "linkedin"]) await db.insert(schema.versions).values({ workspaceId, postId: draft.id, platform, format: "post", content: { title: "", text: "Text", parts: [] } });
    expect(ok(await web("GET", "/home")).todo).toMatchObject([{ kind: "failed" }, { kind: "reconnect" }]);
    expect(ok(await web("GET", "/feed")).items).toMatchObject([{ kind: "post", agentName: "X and LinkedIn agents", title: "Planned", goes: null, where: "Next free time" }]);
  });
});
