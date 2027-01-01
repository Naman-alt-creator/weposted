// What keeps the server going with real customers: errors that reach whoever runs it, hourly work that can't be stopped by one failure, and limits on what costs money.
import { eq, sql } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as health } from "@/app/api/health/route";
import { runsServer } from "@/core/access";
import { AppError, OutOfCredit, PlatformError } from "@/core/errors";
import { aiModel, assertSpace, PLANS } from "@/core/plans";
import { lastSwept, launchSettings, serverStatus } from "@/core/status";
import { tidy } from "@/core/tidy";
import { plainError, report } from "@/core/trouble";
import { getDb, schema } from "@/db";
import { call } from "@/platforms/http";
import { hourly } from "@/worker/loop";
import { ok, person, png, upload } from "./helpers";

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const quiet = () => vi.spyOn(console, "error").mockImplementation(() => {});
const { trouble, notifications, jobs, rateLimits, media, subscriptions } = schema;

describe("errors", () => {
  it("are kept without anything that belongs to someone", () => {
    const db = Object.assign(new Error('Failed query: insert into "posts" values ($1)\nparams: our secret launch text'), { cause: new Error("connection closed") });
    expect(plainError(db)).toBe("connection closed");
    expect(plainError(new Error('Failed query: select 1\nparams: our secret'))).toBe("A database query failed");
    const said = plainError(new Error("ana@example.com got 401 for Bearer abc.def at https://x.test/a?token=1 with sk-proj-1234567890abcdefghij\nsecond line"));
    for (const hidden of ["ana@", "abc.def", "token=1", "1234567890", "second line"]) expect(said).not.toContain(hidden);
    expect(said).toContain("https://x.test/a");
  });
  it("that are alike share a row, and the person who runs the server is told once a day", async () => {
    quiet();
    const a = await person("Runa"), other = await person("Otto");
    vi.stubEnv("FOUNDER_EMAIL", "runa@example.test"); // as people are made in the tests: name@example.test
    await (await getDb()).update(schema.users).set({ email: "runa@example.test" }).where(eq(schema.users.id, a.userId));
    await report("test", new Error("Broke after 12 tries"));
    await report("test", new Error("Broke after 13 tries"));
    const db = await getDb(), rows = () => db.select().from(trouble).where(eq(trouble.place, "test"));
    expect(await rows()).toMatchObject([{ times: 2, message: "Broke after 13 tries" }]);
    const told = async (id: string) => (await db.select().from(notifications).where(eq(notifications.workspaceId, id))).filter((n) => n.type === "trouble").length;
    expect([await told(a.workspaceId), await told(other.workspaceId)]).toEqual([1, 0]);
    await db.update(trouble).set({ toldAt: sql`now() - interval '25 hours'` });
    await report("test", new Error("Broke after 14 tries"));
    expect(await told(a.workspaceId)).toBe(2);
    expect((await serverStatus()).trouble[0]).toMatchObject({ place: "test", times: 3 });
  });
  it("never make things worse when they can't be kept", async () => {
    quiet();
    await expect(report("x".repeat(10), { toString() { return "odd"; } })).resolves.toBeUndefined();
  });
  it("are shown to nobody but whoever runs the server", () => {
    vi.stubEnv("FOUNDER_EMAIL", ""); vi.stubEnv("WEPOSTED_OWNER_EMAIL", ""); vi.stubEnv("WEPOSTED_OWNER_PASSWORD", "");
    expect([runsServer(""), runsServer(null), runsServer(undefined), runsServer("a@example.com")]).toEqual([false, false, false, false]);
    vi.stubEnv("WEPOSTED_URL", "http://localhost:3000"); vi.stubEnv("WEPOSTED_OWNER_EMAIL", "me@example.com"); vi.stubEnv("WEPOSTED_OWNER_PASSWORD", "long enough 123");
    expect([runsServer("Me@example.com"), runsServer("you@example.com")]).toEqual([true, false]);
  });
  it("tell an empty account at a network apart from a refused post", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ title: "CreditsDepleted" }), { status: 402 }));
    const e = await call("https://api.example.test/posts", { platform: "X", json: {}, commit: true }).catch((x) => x);
    expect(e).toBeInstanceOf(OutOfCredit);
    expect(e).toBeInstanceOf(PlatformError);
    expect(e.kind).toBe("invalid"); // never sent, and trying again at once can't help
  });
});

it("text with invisible zero characters is saved without them", async () => {
  const a = await person("Zero");
  expect(ok(await a.web("POST", "/posts", { body: "Hello\u0000 there, \\u0000 stays" })).body).toBe("Hello there, \\u0000 stays");
});

describe("the hourly work", () => {
  it("goes on after a part that fails, and says when it last ran", async () => {
    quiet();
    const did: string[] = [];
    await hourly([["first", async () => { did.push("first"); }], ["broken", async () => { throw new Error("no"); }], ["last", async () => { did.push("last"); }]]);
    expect(did).toEqual(["first", "last"]);
    expect(Date.now() - +(await lastSwept())!).toBeLessThan(60_000);
    expect((await serverStatus()).trouble.some((t) => t.place === "hourly work: broken")).toBe(true);
  });
  it("shows in the health check when it stopped, which on Vercel is an outage", async () => {
    await (await getDb()).update(rateLimits).set({ since: sql`now() - interval '4 hours'` }).where(eq(rateLimits.id, "swept"));
    const here = await health();
    expect([here.status, (await here.json()).background]).toEqual([200, false]);
    vi.stubEnv("VERCEL", "1");
    expect((await health()).status).toBe(503);
    await hourly([]);
    expect((await health()).status).toBe(200);
  });
  it("clears what nobody needs, and nothing else", async () => {
    const { workspaceId } = await person("Tidy"), db = await getDb(), days = (n: number) => new Date(Date.now() - n * 86400_000);
    await db.insert(jobs).values([["old", "done", 31], ["new", "done", 29], ["failed", "failed", 31], ["gone", "failed", 91], ["waiting", "queued", 200]].map(([id, status, n]) => ({ id: `tidy-${id}`, workspaceId, type: "learn", status: String(status), createdAt: days(Number(n)), runAt: new Date(Date.now() + 86400_000) })));
    await tidy();
    expect((await db.select({ id: jobs.id }).from(jobs).where(eq(jobs.workspaceId, workspaceId))).map((x) => x.id).sort()).toEqual(["tidy-failed", "tidy-new", "tidy-waiting"]);
  });
});

describe("on a server that charges", () => {
  const charge = () => { vi.stubEnv("DODO_PAYMENTS_API_KEY", "k"); vi.stubEnv("WEPOSTED_UNLIMITED_EMAILS", ""); };
  const pay = async (userId: string, plan: string) => (await getDb()).insert(subscriptions).values({ userId, providerId: `sub_${userId}`, customerId: "c", plan, status: "active", startsAt: new Date(), endsAt: new Date(Date.now() + 20 * 86400_000) } as typeof subscriptions.$inferInsert);
  it("only so many new people get a free strategy in a day, and whoever began may finish", async () => {
    quiet(); charge(); vi.stubEnv("WEPOSTED_FREE_A_DAY", "2");
    const [a, b, c] = [await person("Fa"), await person("Fb"), await person("Fc")];
    expect([await aiModel(a.workspaceId, "strategy"), await aiModel(b.workspaceId, "strategy")]).toEqual(["best", "best"]);
    await expect(aiModel(c.workspaceId, "strategy")).rejects.toMatchObject({ code: "plan", message: expect.stringContaining("tomorrow") });
    expect(await aiModel(a.workspaceId, "strategy")).toBe("best");
    await pay(c.userId, "starter");
    expect(await aiModel(c.workspaceId, "strategy")).toBeTruthy();
  });
  it("files stop at the plan's space, however they are sent", async () => {
    charge();
    const a = await person("Sami"), file = await upload(a.web, await png(10, 10));
    const db = await getDb(), fill = (gb: number) => db.update(media).set({ bytes: Math.round(gb * 1e9) }).where(eq(media.id, file.id)).catch(() => {});
    await db.execute(sql`UPDATE media SET bytes = 99999999 WHERE id = ${file.id}`);
    await expect(assertSpace(a.workspaceId, 5_000_000)).rejects.toBeInstanceOf(AppError);
    expect(await a.web("POST", "/media/uploads", { bytes: 5_000_000 })).toMatchObject({ status: 402 });
    await pay(a.userId, "starter");
    ok(await a.web("POST", "/media/uploads", { bytes: 5_000_000 }));
    await fill(2);
    await expect(assertSpace(a.workspaceId, 3.1e9)).rejects.toThrow("5 GB in Starter");
  });
  it("the space fits in what a plan sets aside for hosting", () => {
    for (const p of PLANS) expect(p.storage * 2.3, p.name).toBeLessThan(p.costs.hosting / 2);
  });
  it("lists what is missing before customers can come, only on weposted.app, without saying what a setting holds", () => {
    expect(launchSettings("a@example.com")).toBeNull();
    vi.stubEnv("WEPOSTED_URL", "https://weposted.app");
    vi.stubEnv("WEPOSTED_ALLOWED_EMAILS", "a@example.com");
    expect(launchSettings("a@example.com")!.map(([, done]) => done)).toEqual([false, false, false, false]);
    vi.stubEnv("WEPOSTED_SUPPORT_EMAIL", "help@example.com"); vi.stubEnv("WEPOSTED_UNLIMITED_EMAILS", "A@example.com");
    const list = launchSettings("a@example.com")!;
    expect(list.map(([, done]) => done)).toEqual([false, true, true, false]);
    expect(JSON.stringify(list)).not.toContain("example.com");
  });
});
