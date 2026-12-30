// Several brands, teammates and client approval.
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { POST as answer } from "@/app/api/approve/[token]/route";
import { linkToken } from "@/core/crypto";
import { readForClient, readInvite } from "@/core/team";
import { getDb, schema } from "@/db";
import { handleApi } from "@/server/api";
import { asKey, ok, person, upload, png } from "./helpers";

afterEach(() => { delete process.env.DODO_PAYMENTS_API_KEY; });
const tokenOf = (url: string) => url.split("/").at(-1)!;
const subscribe = async (userId: string, plan: string) => {
  process.env.DODO_PAYMENTS_API_KEY = "test-key";
  const values = { userId, providerId: `sub_${userId}`, customerId: "cus", plan, status: "active", startsAt: new Date(), endsAt: new Date(Date.now() + 30 * 86400_000) };
  await (await getDb()).insert(schema.subscriptions).values(values).onConflictDoUpdate({ target: schema.subscriptions.userId, set: values });
};

describe("brands", () => {
  it("keeps each brand apart and opens the one asked for", async () => {
    const a = await person("Ana");
    ok(await a.web("POST", "/posts", { body: "From the first brand" }));
    const second = ok(await a.web("POST", "/workspace", { name: "Bakery" }));
    expect(ok(await a.web("GET", "/workspace")).id).toBe(second.id);
    expect(JSON.stringify(ok(await a.web("GET", "/posts")))).not.toContain("first brand");
    expect(await a.web("POST", "/workspace", { name: "bakery" })).toMatchObject({ status: 409 });
    ok(await a.web("POST", `/brands/${a.workspaceId}/open`));
    expect(ok(await a.web("GET", "/brands"))).toMatchObject([{ id: a.workspaceId, open: true, covered: true }, { name: "Bakery", open: false }]);
    const b = await person("Ben");
    expect((await b.web("POST", `/brands/${a.workspaceId}/open`)).status).toBe(404);
  });
  it("refuses to write from a tab that still shows another brand", async () => {
    const a = await person("Cleo");
    ok(await a.web("POST", "/workspace", { name: "Other" }));
    const from = (brand: string) => handleApi(new Request("https://weposted.example.com/api/v1/posts", { method: "POST", body: JSON.stringify({ body: "Hi" }), headers: { origin: "https://weposted.example.com", "x-weposted-brand": brand } }), ["posts"], async () => a.userId);
    expect((await from(a.workspaceId)).status).toBe(409);
  });
  it("covers as many brands as the plan says, the oldest first", async () => {
    const a = await person("Dora");
    await subscribe(a.userId, "pro");
    ok(await a.web("POST", "/workspace", { name: "Two" }));
    ok(await a.web("POST", "/workspace", { name: "Three" }));
    expect(await a.web("POST", "/workspace", { name: "Four" })).toMatchObject({ status: 402, data: { error: { message: expect.stringContaining("3 brands") } } });
    await subscribe(a.userId, "starter");
    expect(ok(await a.web("GET", "/brands")).map((b: { covered: boolean }) => b.covered)).toEqual([true, false, false]);
    expect(await a.web("POST", "/ai/generate", { prompt: "Launch" })).toMatchObject({ status: 402, data: { error: { message: expect.stringContaining("isn't one of them") } } });
  });
  it("deletes a brand with its files, only by its owner and its name", async () => {
    const a = await person("Edie");
    const second = ok(await a.web("POST", "/workspace", { name: "Pop-up" }));
    const file = await upload(a.web, await png(20, 20));
    expect((await a.web("POST", "/workspace/delete", { name: "Popup" })).status).toBe(400);
    ok(await a.web("POST", "/workspace/delete", { name: "Pop-up" }));
    expect(ok(await a.web("GET", "/workspace")).id).toBe(a.workspaceId);
    expect(await (await getDb()).select().from(schema.media).where(eq(schema.media.id, file.id))).toEqual([]);
    expect(second.id).not.toBe(a.workspaceId);
  });
});

describe("teammates", () => {
  it("join with a link that works once, and leave their key behind when removed", async () => {
    const [a, b, c] = [await person("Finn"), await person("Gus"), await person("Hana")];
    const link = ok(await a.web("POST", "/team/invites", { name: "Gus" }));
    expect(ok(await a.web("GET", "/team")).invites[0].url).toBe(link.url);
    ok(await b.web("POST", "/team/join", { token: tokenOf(link.url) }));
    expect((await c.web("POST", "/team/join", { token: tokenOf(link.url) })).status).toBe(404);
    expect((await c.web("POST", "/team/join", { token: linkToken("approve", "x") })).status).toBe(404);
    expect(ok(await b.web("GET", "/workspace")).id).toBe(a.workspaceId);
    ok(await b.web("POST", "/posts", { body: "Written by Gus" }));
    // Teammates work in the brand; only its owner decides who is in it, and whether it exists.
    expect((await b.web("POST", "/team/invites", { name: "Friend" })).status).toBe(403);
    expect((await b.web("POST", "/workspace/delete", { name: "Finn's workspace" })).status).toBe(403);
    expect((await b.web("DELETE", `/team/members/${a.userId}`)).status).toBe(403);
    const { key } = ok(await b.web("POST", "/keys", { name: "Gus's agent" }));
    expect(ok(await asKey(key)("GET", "/workspace")).id).toBe(a.workspaceId);
    ok(await a.web("DELETE", `/team/members/${b.userId}`));
    expect((await asKey(key)("GET", "/workspace")).status).toBe(401);
    expect(ok(await b.web("GET", "/workspace")).id).toBe(b.workspaceId);
    expect((await a.web("DELETE", `/team/members/${a.userId}`)).status).toBe(400);
  });
  it("need the Pro plan on the hosted version, for as long as it lasts", async () => {
    const [a, b] = [await person("Iris"), await person("Jon")];
    await subscribe(a.userId, "starter");
    expect((await a.web("POST", "/team/invites", { name: "Jon" })).status).toBe(402);
    await subscribe(a.userId, "pro");
    const link = ok(await a.web("POST", "/team/invites", { name: "Jon" }));
    ok(await b.web("POST", "/team/join", { token: tokenOf(link.url) }));
    // Covered by the owner's plan, not by one of their own.
    ok(await b.web("POST", "/ai/generate", { prompt: "Launch" }));
    await subscribe(a.userId, "starter");
    expect(ok(await b.web("GET", "/workspace")).id).toBe(b.workspaceId);
    expect((await b.web("POST", `/brands/${a.workspaceId}/open`)).status).toBe(402);
    expect(await readInvite(tokenOf(link.url))).toBeNull();
  });
});

describe("client approval", () => {
  const say = async (token: string, body: Record<string, unknown>) => {
    const r = await answer(new Request("https://weposted.example.com/", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ token }) });
    return { status: r.status, data: await r.json() };
  };
  it("lets a client read and answer, and forgets the answer when the text changes", async () => {
    const a = await person("Kim");
    ok(await a.web("POST", "/accounts/sandbox", { platform: "linkedin" }));
    const secret = ok(await a.web("POST", "/posts", { body: "Not for the client" }));
    const post = ok(await a.web("POST", "/posts", { body: "We shipped the new editor today." }));
    expect((await a.web("POST", "/approvals", { name: "May", postIds: [post.id] })).status).toBe(400); // nothing to read yet
    const { versions: [v] } = ok(await a.web("POST", `/posts/${post.id}/adapt`, { platforms: ["linkedin"] }));
    const link = ok(await a.web("POST", "/approvals", { name: "May", postIds: [post.id] }));
    const token = tokenOf(link.url);
    const page = (await readForClient(token))!;
    expect(page).toMatchObject({ name: "May", brand: "Kim's workspace", posts: [{ versions: [{ id: v.id, approval: null }] }] });
    expect(JSON.stringify(page)).not.toContain(secret.id);
    const { seen } = page.posts[0].versions[0];
    expect((await say(token, { versionId: v.id, seen, decision: "approved", name: " " })).status).toBe(400);
    expect((await say(token, { versionId: v.id, seen, decision: "changes", name: "Lou" })).status).toBe(400);
    expect((await say(token, { versionId: v.id, seen: "old", decision: "approved", name: "Lou" })).status).toBe(409);
    expect((await say(`${token}x`, { versionId: v.id, seen, decision: "approved", name: "Lou" })).status).toBe(404);
    expect(await say(token, { versionId: v.id, seen, decision: "approved", name: "Lou" })).toMatchObject({ status: 200, data: { by: "Lou" } });
    const read = async () => ok(await a.web("GET", `/posts/${post.id}`)).versions[0];
    expect(await read()).toMatchObject({ status: "draft", approval: { decision: "approved", by: "Lou" } }); // it schedules nothing
    expect(ok(await a.web("GET", "/notifications")).notifications[0]).toMatchObject({ type: "client_approved", postId: post.id });
    expect(ok(await a.web("GET", "/approvals"))[0]).toMatchObject({ versions: 1, approved: 1, changes: 0 });
    ok(await a.web("PATCH", `/versions/${v.id}`, { text: "Something else entirely." }));
    expect((await read()).approval).toBeNull();
    ok(await a.web("DELETE", `/approvals/${link.id}`));
    expect(await readForClient(token)).toBeNull();
  });
  it("is part of Pro on the hosted version", async () => {
    const a = await person("Mia");
    await subscribe(a.userId, "starter");
    expect(await a.web("POST", "/approvals", { name: "May", postIds: ["x"] })).toMatchObject({ status: 402 });
  });
});
