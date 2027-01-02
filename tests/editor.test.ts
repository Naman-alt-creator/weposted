// Posts worth reading: ideas that start from the reader, and an editor that sets weak drafts aside.
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const asked: { task: string; text: string; model: string }[] = [];
type Job = "ideas" | "post" | "facts" | "editor" | "version" | "meaning";
const jobOf = (body: any): Job => {
  const i = String(body.instructions), p = JSON.stringify(body.input);
  return i.includes("strict editor") ? "editor" : i.includes("notes it was written from") ? "facts" : i.includes("adapted for another platform and report") ? "meaning" : p.includes("new post ideas for next week") ? "ideas" : p.includes("Available formats") ? "version" : "post";
};
let say: Partial<Record<Job, (n: number, text: string) => unknown>> = {};
const FINE = { takeaway: "How to check a payslip in a minute.", anyone: "", example: "the hours on the rota", shown: "full", first_line: "", line: "moment", stops: "yes", opening: "", pitch: "", machine: [] };
const usual: Record<Job, unknown> = {
  ideas: { ideas: [] }, post: { title: "Check payslips", body: "Compare the hours on the rota with the hours on the slip." }, facts: { claims: [] }, editor: FINE,
  version: { format: "post", title: "", text: "Compare the hours on the rota with the hours on the slip.", parts: [] }, meaning: { added_claims: [], changed_meaning: [] },
};
vi.mock("openai", () => {
  class APIError extends Error { status?: number; }
  class OpenAI {
    static APIError = APIError; static AuthenticationError = class extends APIError {}; static RateLimitError = class extends APIError {};
    responses = { create: async (body: any) => {
      const task = jobOf(body), text = JSON.stringify(body.input), n = asked.filter((a) => a.task === task).length;
      asked.push({ task, text, model: body.model });
      const json = say[task] ? say[task]!(n, text) : usual[task];
      if (json instanceof Error) throw json;
      return { model: body.model, status: "completed", usage: { input_tokens: 1000, output_tokens: 300 }, output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(task === "post" ? { openings: [], ...(json as object) } : json) }] }] };
    } };
  }
  return { default: OpenAI };
});
const { countsAs, freshFirst, moreIdeas, productRoom } = await import("@/ai/strategy");
const { adapt, generateChecked, ideaPrompt, isList, nextShapes, opensWithTitle } = await import("@/ai/writer");
const { aiCents, LIGHT_DRAFT } = await import("@/core/plans");
const { getBrand } = await import("@/core/versions");
const { writeAhead } = await import("@/core/week");
const { PLATFORMS, weekly } = await import("@/platforms");
const { getDb, schema } = await import("@/db");
const { ok, person, work } = await import("./helpers");

const before = { ...process.env };
beforeEach(() => { asked.length = 0; say = {}; process.env.WEPOSTED_AI = "openai"; process.env.OPENAI_API_KEY = "sk-test"; });
afterAll(() => { process.env = before; });
const count = (task: Job) => asked.filter((a) => a.task === task).length;
const LINE = "We started after a missed payday in 2019.", PAGES = [{ url: "https://acme.test/", text: LINE }];
const PLAN = { about: "", audience: "", tone: "", message: "", perWeek: 3, topics: [{ name: "Payday", why: "" }], ideas: [], customers: [{ who: "Bakery owners", now: "They count hours on paper.", trigger: "A wrong payslip." }], doubts: [{ doubt: "Will it handle night shifts?", answer: "" }] };
const idea = (title: string, kind = "help", more = {}) => ({ kind, question: kind === "help" ? "How do I spot a wrong payslip?" : "", topic: "payday", title, angle: "", points: kind === "help" ? ["Compare with the rota", "Look at the overtime first"] : [], goal: "work", setting: "", example: kind === "help" ? "Say Ana worked 38 hours and the slip says 35." : "", lines: kind === "help" ? [] : [LINE], ...more });

describe("ideas that start from the reader", () => {
  it("hands over what readers ask, and keeps help without a quote", async () => {
    const me = await person("ideas-reader");
    say.ideas = () => ({ ideas: [idea("Spot a wrong payslip"), idea("Vague advice", "help", { points: ["Be careful"] }), idea("Nothing to show", "help", { example: " " }), idea("Made-up story", "story", { lines: ["A customer cried"] }), idea("How it began", "story")] });
    const found = await moreIdeas(await getBrand(me.workspaceId), PLAN, PAGES, [], 5, { asked: ["how to check overtime pay"] });
    expect(found.map((i) => i.title)).toEqual(["Spot a wrong payslip", "How it began"]);
    expect(found[0]).toMatchObject({ kind: "help", topic: "Payday", question: "How do I spot a wrong payslip?", points: ["Compare with the rota", "Look at the overtime first"], lines: [] });
    for (const t of ["how to check overtime pay", "They count hours on paper.", "Will it handle night shifts?"]) expect(asked[0].text).toContain(t);
  });
  it("lets one post in five be about the product", async () => {
    expect(productRoom([], 5)).toBe(1);
    expect(productRoom(["help", "product"], 2)).toBe(0);
    expect([productRoom(["help", "product"], 3), productRoom(["help", "product"], 4)]).toEqual([0, 1]);
    expect(productRoom([undefined, undefined], 4)).toBe(0); // from before posts said what they are for
    expect(productRoom(["help", "help", "story", "help", "product"], 1)).toBe(1);
    expect(productRoom(["help", "help", "help", "help"], 7)).toBe(2);
    const me = await person("ideas-mix");
    say.ideas = () => ({ ideas: [idea("One", "product"), idea("Two", "product"), idea("Three")] });
    expect((await moreIdeas(await getBrand(me.workspaceId), PLAN, PAGES, [], 5, { product: 1 })).map((i) => i.title)).toEqual(["One", "Three"]);
    expect((await moreIdeas(await getBrand(me.workspaceId), PLAN, PAGES, [], 5, { product: 0 })).map((i) => i.title)).toEqual(["Three"]);
    expect(asked[1].text).toContain("None about the product this time");
  });
  it("puts what readers are after first, and counts tool talk as the product", async () => {
    const b = await getBrand((await person("ideas-goal")).workspaceId);
    say.ideas = () => ({ ideas: [idea("Work", "help"), idea("Tool", "help", { goal: "tool" }), idea("How it began", "story", { goal: "tool" }), idea("Result", "help", { goal: "result" })] });
    expect((await moreIdeas(b, PLAN, PAGES, [], 5, { product: 0 })).map((i) => i.title)).toEqual(["Result", "How it began", "Work"]);
    const more = await moreIdeas(b, PLAN, PAGES, [], 5, { product: 1 });
    expect(more.map((i) => [i.title, i.goal])).toEqual([["Result", "result"], ["Work", "work"], ["How it began", undefined], ["Tool", "tool"]]);
    expect(productRoom(more.map(countsAs), 1)).toBe(0);
  });
  it("gives each example another setting", async () => {
    const b = await getBrand((await person("ideas-setting")).workspaceId);
    say.ideas = () => ({ ideas: [idea("A", "help", { setting: "Invoice app" }), idea("B", "help", { setting: "Bakery" }), idea("C", "help", { setting: "bakery" }), idea("D", "help", { setting: "Gym" })] });
    expect((await moreIdeas(b, PLAN, PAGES, [], 3, { settings: ["invoice app"] })).map((i) => [i.title, i.setting])).toEqual([["B", "Bakery"], ["D", "Gym"], ["A", "Invoice app"]]);
    expect(asked[0].text).toContain("- invoice app");
    expect(freshFirst([{ topic: "", title: "No setting", angle: "", lines: [] }], ["gym"])).toHaveLength(1);
  });
  it("tells the writer to teach, not to pitch", () => {
    const text = ideaPrompt({ title: "T", angle: "", lines: [], kind: "help", question: "Why?", points: ["First check"] });
    expect(text).toContain("A reader asks: Why?"); expect(text).toContain("- First check"); expect(text).toContain("Don't pitch");
    expect(ideaPrompt({ title: "T", angle: "A", lines: ["L"] })).toBe("T\n\nA\n\nWhat the notes say:\n- L"); // ideas from before stay as they were
  });
});

describe("the editor", () => {
  const WEAK = { takeaway: "", anyone: "It gives no example of a wrong payslip.", example: "the hours on the rota", shown: "full", first_line: "", line: "moment", stops: "yes", opening: "", pitch: "", machine: [] };
  it("sends a weak draft back once, with the reasons", async () => {
    const b = await getBrand((await person("ed-fix")).workspaceId);
    say.editor = (n) => (n ? FINE : { ...WEAK, machine: ["hours on the slip", "not in the post"] });
    expect((await generateChecked(b, "x", { kind: "help" })).weak).toEqual([]);
    const again = asked.filter((a) => a.task === "post")[1].text;
    for (const t of ["nothing they can use", "no example of a wrong payslip", "hours on the slip"]) expect(again).toContain(t);
    expect(again).not.toContain("not in the post");
    expect([count("post"), count("editor"), count("facts")]).toEqual([2, 2, 2]);
  });
  it("keeps the better of two drafts, and never stops a post when it can't be asked", async () => {
    const b = await getBrand((await person("ed-better")).workspaceId);
    say.post = (n) => ({ title: "", body: `${n ? "Second" : "First"} on the hours on the rota` });
    say.editor = (n) => (n ? WEAK : { ...FINE, opening: "It starts slowly." });
    expect(await generateChecked(b, "x", { kind: "help" })).toMatchObject({ body: "First on the hours on the rota", weak: [] });
    say.editor = () => new Error("down");
    expect(await generateChecked(b, "x", { kind: "help" })).toMatchObject({ weak: [] });
  });
  it("lets a post that teaches count, but not claim findings", async () => {
    const b = await getBrand((await person("ed-count")).workspaceId);
    say.post = () => ({ title: "", body: "Do these 3 checks on the hours on the rota." });
    expect((await generateChecked(b, "x", { kind: "help" })).notes).toEqual([]);
    say.post = () => ({ title: "", body: "40% of payslips are wrong, by the hours on the rota." });
    expect((await generateChecked(b, "x", { kind: "help" })).notes.map((n) => n.code)).toEqual(["new_number"]);
  });
  it("wants to see it done, and a closing line that belongs there", async () => {
    const b = await getBrand((await person("ed-shown")).workspaceId);
    say.editor = () => ({ ...FINE, example: "Ana worked 38 hours" }); // an example the editor only imagined
    expect((await generateChecked(b, "x", { kind: "help" })).weak).toEqual(["It says what to do, but never shows it done on an example."]);
    expect((await generateChecked(b, "x", { kind: "story" })).weak).toEqual([]);
    asked.length = 0; say.editor = (n) => (n ? FINE : { ...FINE, pitch: "compare the hours on the rota" });
    await generateChecked(b, "x", { kind: "help" });
    expect(asked.filter((a) => a.task === "post")[1].text).toContain("feels stuck on");
  });
  it("sends back a flat first line and a thin example, and sets aside a post with both", async () => {
    const b = await getBrand((await person("ed-open")).workspaceId);
    say.editor = (n) => (n ? FINE : { ...FINE, stops: "no", opening: "It sums up the advice." });
    await generateChecked(b, "x", { kind: "help" });
    const [first, again] = asked.filter((a) => a.task === "post").map((a) => a.text);
    expect(first).toContain("First write 3 first lines"); expect(again).toContain("The first line: It sums up the advice.");
    say.editor = () => ({ ...FINE, shown: "thin" }); asked.length = 0;
    expect((await generateChecked(b, "x", { kind: "help" })).weak).toEqual([]); expect(count("post")).toBe(2);
    say.editor = () => ({ ...FINE, stops: "no", shown: "thin" });
    expect((await generateChecked(b, "x", { kind: "help" })).weak).toEqual(["The first line gives no reason to stop, and the example stays vague."]);
  });
  it("never lets the working title become the first line", async () => {
    const title = "Look at the rota before you check a payslip.";
    expect([opensWithTitle(`${title}\n\nMore.`, title), opensWithTitle("Before you check a payslip, look at the rota first.", title), opensWithTitle("Ana worked 38 hours. The slip says 35.", title), opensWithTitle("Anything", "")]).toEqual([true, true, false, false]);
    const b = await getBrand((await person("ed-title")).workspaceId), body = "Ana worked 38 hours. The slip says 35.";
    say.post = (n) => ({ title: "", body: n ? `${body} See the hours on the rota.` : `${title} See the hours on the rota.` });
    expect((await generateChecked(b, "x", { kind: "help", title })).body).toContain("Ana worked"); expect(count("post")).toBe(2);
    say.version = (n) => ({ format: "post", title: "", text: n ? body : title, parts: [] });
    expect((await adapt(b, { platform: "linkedin", original: { title, body }, media: [] })).content.text).toBe(body);
    const sent = asked.find((a) => a.task === "version")!.text;
    expect(sent).toContain("which is not part of the post"); expect(sent).toContain(`<original>\\n${body}`);
  });
  it("leaves their own closing line to them", async () => {
    const LINE = "Payday: payroll, done for you.", b = { ...(await getBrand((await person("ed-line")).workspaceId)), callToAction: LINE };
    say.post = () => ({ title: "", body: `Compare the hours on the rota.\n\n${LINE}` });
    expect((await generateChecked(b, "x", { kind: "help" })).body).toContain(LINE);
    const checks = asked.filter((a) => a.task === "facts" || a.task === "editor");
    expect(checks.map((a) => a.task).sort()).toEqual(["editor", "facts"]);
    expect(checks.every((a) => a.text.includes("hours on the rota") && !a.text.includes(LINE))).toBe(true);
  });
  it("gives each post its own form, and lets the form decide about lists", async () => {
    expect(nextShapes(undefined, 6)).toEqual(["example", "answer", "steps", "mistake", "opinion", "example"]);
    expect(nextShapes("steps", 2)).toEqual(["mistake", "opinion"]);
    expect([isList("1. a\n2. b\n3. c"), isList("Two things:\n- a\n- b"), isList("In 2024. We left.")]).toEqual([true, false, false]);
    const b = await getBrand((await person("ed-form")).workspaceId), list = "1. the hours on the rota\n2. the slip\n3. the bank";
    say.post = () => ({ title: "", body: list });
    await generateChecked(b, "x", { kind: "help", shape: "steps" }); expect(count("post")).toBe(1);
    await generateChecked(b, "x", { kind: "help", shape: "answer" }); expect(count("post")).toBe(3);
    say.version = (n) => ({ format: "post", title: "", text: n ? "Look at the rota first." : list, parts: [] });
    expect((await adapt(b, { platform: "linkedin", original: { title: "", body: "Look at the rota." }, media: [] })).content.text).toBe("Look at the rota first.");
  });
  it("writes one post for X unless someone wants a thread", async () => {
    const b = await getBrand((await person("ed-x")).workspaceId), from = { platform: "x", original: { title: "", body: "Look at the rota." }, media: [] };
    const formats = async (o: object, brand = b) => { asked.length = 0; await adapt(brand, { ...from, ...o }); return asked.find((a) => a.task === "version")!.text.includes("(Thread)"); };
    expect([await formats({ lean: true }), await formats({}), await formats({ lean: true }, { ...b, channelRules: { x: "Always write threads" } })]).toEqual([false, true, true]);
  });
  it("fits in the money kept for a draft, even when everything is written twice", () => {
    const luna = (i: number, o: number) => aiCents("gpt-6-luna", i, o), most = 2 * (luna(6_000, 700) + luna(2_500, 250) + luna(3_000, 800));
    expect(most + 0.13 * PLATFORMS.filter((p) => weekly(p.id)).length).toBeLessThan(LIGHT_DRAFT);
  });

  it("sets a post aside with its reason, and writes it after all when asked", async () => {
    const me = await person("ed-held"), db = await getDb();
    await db.insert(schema.strategies).values({ workspaceId: me.workspaceId, link: "", source: LINE, plan: { ...PLAN, perWeek: 7, ideas: [idea("Spot a wrong payslip"), idea("Payday on a holiday")] as never }, approvedAt: new Date() });
    ok(await me.web("POST", "/accounts/sandbox", { platform: "linkedin" }));
    say.editor = (_n, text) => (text.includes("Weak one") ? WEAK : FINE);
    say.post = (_n, text) => ({ title: "", body: text.includes("Spot a wrong") ? "Weak one on the hours on the rota" : "Good one on the hours on the rota" });
    await writeAhead(me.workspaceId); await work();
    const feed = async () => ok(await me.web("GET", "/feed")).items.filter((x: any) => x.kind === "post");
    const [held] = (await feed()).filter((x: any) => x.state === "held"), good = (await feed()).filter((x: any) => x.state === "ready");
    expect(held).toMatchObject({ title: "Spot a wrong payslip", text: "A reader learns nothing they can use. It gives no example of a wrong payslip.", can: ["use", "skip"] });
    expect(good).toMatchObject([{ title: "Payday on a holiday", can: ["approve", "skip"] }]);
    expect(count("version")).toBe(1); // nothing is spent on versions of a post nobody may want
    expect(ok(await me.web("GET", "/notifications")).notifications.map((n: any) => n.body).join()).toContain("The editor set 1 post aside");
    const wrote = count("post");
    await expect(writeAhead(me.workspaceId)).rejects.toThrow(/no new idea/); await work(); // its day stays taken, so it isn't written again and again
    expect(count("post")).toBe(wrote);

    expect((await me.web("POST", "/feed/use", { id: good[0].id })).status).toBe(409);
    ok(await me.web("POST", "/feed/use", { id: held.id })); await work();
    expect((await feed()).map((x: any) => x.state)).toEqual(["ready", "ready"]);
    expect(count("post")).toBe(wrote);
    expect((await db.select().from(schema.weekPosts).where(eq(schema.weekPosts.workspaceId, me.workspaceId))).every((i) => i.status === "written" && i.brief.kind === "help" && i.brief.example)).toBe(true);
    expect((await db.select().from(schema.weekPosts).where(eq(schema.weekPosts.workspaceId, me.workspaceId))).sort((a, b) => +a.at - +b.at).map((i) => i.brief.shape)).toEqual(["example", "answer"]);
  });
});
