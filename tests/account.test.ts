// Taking a copy of a brand, deleting an account, request limits, the health check, and who may sign in to the WePosted we host.
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { GET as health } from "@/app/api/health/route";
import { maySignIn, mayUse, openToAll, owner } from "@/core/access";
import { encrypt } from "@/core/crypto";
import { ownerWith } from "@/core/limits";
import { getDb, schema } from "@/db";
import { asKey, mockNetwork, ok, person, png, upload } from "./helpers";

const NAMES = ["WEPOSTED_ALLOWED_EMAILS", "WEPOSTED_UNLIMITED_EMAILS", "WEPOSTED_URL", "DODO_PAYMENTS_API_KEY", "DODO_PAYMENTS_MODE", "WEPOSTED_CALLS_PER_MINUTE", "WEPOSTED_OWNER_EMAIL", "WEPOSTED_OWNER_PASSWORD"];
const before = Object.fromEntries(NAMES.map((n) => [n, process.env[n]]));
afterEach(() => { for (const n of NAMES) if (before[n] === undefined) delete process.env[n]; else process.env[n] = before[n]; });

describe("a copy of a brand", () => {
  it("holds what was made, with links to the files and without keys", async () => {
    const a = await person("Copa");
    ok(await a.web("POST", "/posts", { body: "Our first post" }));
    const file = await upload(a.web, await png(20, 20));
    const secret = encrypt("the-real-key");
    await (await getDb()).insert(schema.accounts).values({ workspaceId: a.workspaceId, platform: "linkedin", externalId: "x1", handle: "copa", name: "Copa", accessToken: secret, refreshToken: secret, app: secret });
    const copy = ok(await a.web("GET", "/workspace/export")), text = JSON.stringify(copy);
    expect(copy).toMatchObject({ brand: { name: "Copa's workspace" }, posts: [{ body: "Our first post" }], channels: [{ platform: "linkedin", name: "Copa" }], files: [{ id: file.id, url: expect.stringContaining("sig=") }] });
    expect(text).not.toContain(secret);
    expect(text).not.toMatch(/accessToken|refreshToken|"hash"|@example\.test/);
  });
  it("is for the owner in the app, never for a key", async () => {
    const a = await person("Cody");
    expect((await asKey(await a.key("read", "write", "publish"))("GET", "/workspace/export")).status).toBe(403);
  });
});

describe("your own name", () => {
  it("changes only for the person who asks, and says how they found WePosted", async () => {
    const a = await person("nameless"), b = await person("neighbour");
    expect(ok(await a.web("PATCH", "/account", { name: " Ana Lopez " }))).toEqual({ name: "Ana Lopez" });
    expect(ok(await a.web("PATCH", "/account", {}))).toEqual({ name: "Ana Lopez" });
    expect((await a.web("PATCH", "/account", { name: " " })).status).toBe(400);
    expect(ok(await b.web("PATCH", "/account", {})).name).not.toBe("Ana Lopez");
  });
});

describe("deleting an account", () => {
  it("needs the right email, and takes every owned brand with it but no one else's", async () => {
    const [a, b] = [await person("Dela"), await person("Dan")];
    const db = await getDb();
    const [second] = await db.insert(schema.workspaces).values({ name: "Second" }).returning(); // from before there was one brand for each person
    await db.insert(schema.members).values({ workspaceId: second.id, userId: a.userId });
    await db.insert(schema.members).values({ workspaceId: b.workspaceId, userId: a.userId, role: "member" });
    const key = await a.key("read");
    expect((await asKey(await b.key("read", "write", "publish"))("POST", "/account/delete", { email: "Dan@example.test" })).status).toBe(403);
    // Sign-in keeps addresses in small letters.
    await db.update(schema.users).set({ email: "dela@example.test" }).where(eq(schema.users.id, a.userId));
    expect((await a.web("POST", "/account/delete", { email: "dan@example.test" })).status).toBe(400);
    ok(await a.web("POST", "/account/delete", { email: "Dela@example.test" }));
    expect(await db.select().from(schema.users).where(eq(schema.users.id, a.userId))).toEqual([]);
    expect(await db.select().from(schema.workspaces).where(eq(schema.workspaces.name, "Second"))).toEqual([]);
    expect(ok(await b.web("GET", "/workspace")).id).toBe(b.workspaceId);
    expect((await asKey(key)("GET", "/workspace")).status).toBe(401);
  });
  it("ends a paid plan first, and deletes nothing when that fails", async () => {
    const a = await person("dina");
    const db = await getDb();
    process.env.DODO_PAYMENTS_API_KEY = "test-key";
    const day = 86400_000;
    await db.insert(schema.subscriptions).values({ userId: a.userId, providerId: "sub_dina", customerId: "cus_dina", plan: "starter", status: "active", startsAt: new Date(), endsAt: new Date(Date.now() + 20 * day) });
    let down = true;
    const net = mockNetwork(() => (down ? { status: 500, json: {} } : { json: {} }));
    try {
      expect((await a.web("POST", "/account/delete", { email: "dina@example.test" })).status).toBe(503);
      expect(await db.select().from(schema.users).where(eq(schema.users.id, a.userId))).toHaveLength(1);
      down = false;
      ok(await a.web("POST", "/account/delete", { email: "dina@example.test" }));
      expect(net.sent.at(-1)).toMatchObject({ method: "PATCH", body: JSON.stringify({ cancel_at_next_billing_date: true }) });
      expect(await db.select().from(schema.users).where(eq(schema.users.id, a.userId))).toEqual([]);
    } finally { net.restore(); }
  });
});

describe("request limits", () => {
  it("stop a key that calls too often, and not the person in the app or anyone else", async () => {
    const [a, b] = [await person("Lim"), await person("Lou")];
    process.env.WEPOSTED_CALLS_PER_MINUTE = "3";
    const [one, two, other] = [asKey(await a.key("read")), asKey(await a.key("read")), asKey(await b.key("read"))];
    // Two keys of one person count together.
    for (const key of [one, two, one]) ok(await key("GET", "/workspace"));
    expect(await two("GET", "/workspace")).toMatchObject({ status: 429, data: { error: { code: "too_many" } } });
    ok(await other("GET", "/workspace"));
    ok(await a.web("GET", "/workspace"));
    await (await getDb()).update(schema.rateLimits).set({ since: new Date(Date.now() - 61_000) }).where(eq(schema.rateLimits.id, a.userId));
    ok(await one("GET", "/workspace"));
  });
});

describe("the health check", () => {
  it("says when approved posts are late, and nothing about whose they are", async () => {
    expect((await health()).status).toBe(200);
    const a = await person("Hal");
    const db = await getDb();
    const post = ok(await a.web("POST", "/posts", { body: "Late" }));
    const [v] = await db.insert(schema.versions).values({ postId: post.id, workspaceId: a.workspaceId, platform: "linkedin", format: "text", content: { text: "Late", parts: [], title: "" }, status: "scheduled", scheduledAt: new Date(Date.now() - 3600_000) } as typeof schema.versions.$inferInsert).returning();
    const late = await health();
    expect(late.status).toBe(503);
    expect(await late.json()).toEqual({ ok: false, database: true, publishing: false, background: true });
    await db.delete(schema.versions).where(eq(schema.versions.id, v.id));
  });
});

describe("signing in to weposted.app", () => {
  it("opens to everyone only once live payments are on", () => {
    process.env.WEPOSTED_URL = "https://weposted.app";
    delete process.env.WEPOSTED_ALLOWED_EMAILS;
    const open = () => [openToAll(), mayUse("stranger@example.com"), maySignIn("google", "stranger@example.com", true)];
    expect(open()).toEqual([false, false, false]);
    Object.assign(process.env, { DODO_PAYMENTS_API_KEY: "k", DODO_PAYMENTS_MODE: "test" });
    expect(open()).toEqual([false, false, false]);
    process.env.WEPOSTED_UNLIMITED_EMAILS = "owner@example.com";
    expect(mayUse("owner@example.com")).toBe(true);
    process.env.DODO_PAYMENTS_MODE = "live";
    expect(open()).toEqual([true, true, true]);
    process.env.WEPOSTED_ALLOWED_EMAILS = "ana@example.com";
    expect(open()).toEqual([false, false, false]);
    expect(mayUse("owner@example.com")).toBe(true);
  });
});

describe("the owner's password", () => {
  const set = (email?: string, password?: string, url = "http://localhost:3000") => Object.assign(process.env, { WEPOSTED_OWNER_EMAIL: email ?? "", WEPOSTED_OWNER_PASSWORD: password ?? "", WEPOSTED_URL: url });
  it("needs both settings and 12 characters, and never works on weposted.app", () => {
    for (const [email, password, url] of [["", ""], ["me@example.com", ""], ["", "long enough 123"], ["me@example.com", "elevenchars"], ["me@example.com", "long enough 123", "https://weposted.app/"]]) { set(email, password, url); expect(owner()).toBeNull(); }
    set(" Me@Example.com ", "long enough 123");
    expect(owner()).toEqual({ email: "me@example.com", password: "long enough 123" });
  });
  it("lets in the right password only, and slows down guessing from one address", async () => {
    set("me@example.com", "long enough 123");
    expect(await ownerWith("long enough 123", "10.0.0.1")).toMatchObject({ email: "me@example.com" });
    for (const wrong of ["long enough 124", "", undefined, ["long enough 123"]]) expect(await ownerWith(wrong, "10.0.0.2")).toBeNull();
    for (let i = 0; i < 5; i++) expect(await ownerWith("guess number " + i, "10.0.0.3")).toBeNull();
    expect(await ownerWith("long enough 123", "10.0.0.3")).toBeNull();
    expect(await ownerWith("long enough 123", "10.0.0.4")).not.toBeNull();
    set(); expect(await ownerWith("", "10.0.0.5")).toBeNull();
  });
  it("keeps the owner in next to a list of other people, and lets nobody else use it", () => {
    set("me@example.com", "long enough 123"); process.env.WEPOSTED_ALLOWED_EMAILS = "friend@example.com";
    expect([mayUse("me@example.com"), mayUse("friend@example.com"), mayUse("stranger@example.com")]).toEqual([true, true, false]);
    expect([maySignIn("owner", "me@example.com", undefined), maySignIn("owner", "friend@example.com", undefined), maySignIn("google", "me@example.com", false)]).toEqual([true, false, false]);
    set(); process.env.WEPOSTED_ALLOWED_EMAILS = "friend@example.com";
    expect([mayUse("me@example.com"), maySignIn("owner", "me@example.com", undefined), maySignIn("owner", undefined, undefined)]).toEqual([false, false, false]);
  });
});
