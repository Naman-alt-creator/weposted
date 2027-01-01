// One brand for each person, one account on each channel, and approval links.
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as answer } from "@/app/api/approve/[token]/route";
import { saveAccount } from "@/core/accounts";
import { listLinks, readForClient } from "@/core/team";
import { getDb, schema } from "@/db";
import { handleApi } from "@/server/api";
import { asKey, ok, person, upload, png } from "./helpers";

// They rest, and this switch brings them back.
vi.hoisted(() => { process.env.WEPOSTED_APPROVAL_LINKS = "true"; });
afterEach(() => { delete process.env.DODO_PAYMENTS_API_KEY; });
const tokenOf = (url: string) => url.split("/").at(-1)!;
const subscribe = async (userId: string, plan: string) => {
  process.env.DODO_PAYMENTS_API_KEY = "test-key";
  const values = { userId, providerId: `sub_${userId}`, customerId: "cus", plan, status: "active", startsAt: new Date(), endsAt: new Date(Date.now() + 30 * 86400_000) };
  await (await getDb()).insert(schema.subscriptions).values(values).onConflictDoUpdate({ target: schema.subscriptions.userId, set: values });
};

describe("one brand for each person", () => {
  /** Someone who made a second brand before there was a limit. */
  const older = async (userId: string, name: string) => {
    const db = await getDb();
    const [w] = await db.insert(schema.workspaces).values({ name }).returning();
    await db.insert(schema.members).values({ workspaceId: w.id, userId });
    return w.id;
  };
  it("refuses a second, with and without payments, until the first is deleted", async () => {
    const a = await person("Dora");
    for (const plan of [null, "starter", "pro"]) {
      if (plan) await subscribe(a.userId, plan);
      expect(await a.web("POST", "/workspace", { name: "Two" })).toMatchObject({ status: 409, data: { error: { message: expect.stringContaining("one brand for each person") } } });
    }
    ok(await a.web("POST", "/workspace/delete", { name: "Dora's workspace" }));
    ok(await a.web("POST", "/workspace", { name: "Two" }));
    expect(ok(await a.web("GET", "/brands"))).toMatchObject([{ name: "Two", open: true }]);
  });
  it("keeps brands from before apart, and a paid plan covers the oldest", async () => {
    const a = await person("Ana");
    ok(await a.web("POST", "/posts", { body: "From the first brand" }));
    const second = await older(a.userId, "Bakery");
    expect(ok(await a.web("GET", "/brands"))).toMatchObject([{ id: a.workspaceId, open: true, covered: true }, { id: second, open: false, covered: true }]);
    const from = (brand: string) => handleApi(new Request("https://weposted.example.com/api/v1/posts", { method: "POST", body: JSON.stringify({ body: "Hi" }), headers: { origin: "https://weposted.example.com", "x-weposted-brand": brand } }), ["posts"], async () => a.userId);
    ok(await a.web("POST", `/brands/${second}/open`));
    expect(JSON.stringify(ok(await a.web("GET", "/posts")))).not.toContain("first brand");
    expect((await from(a.workspaceId)).status).toBe(409); // a tab that still shows the other brand
    await subscribe(a.userId, "pro");
    expect(ok(await a.web("GET", "/brands")).map((b: { covered: boolean }) => b.covered)).toEqual([true, false]);
    expect(await a.web("POST", "/ai/generate", { prompt: "Launch" })).toMatchObject({ status: 402, data: { error: { message: expect.stringContaining("covers one brand") } } });
    expect((await (await person("Ben")).web("POST", `/brands/${a.workspaceId}/open`)).status).toBe(404);
  });
  it("deletes a brand with its files, only by its name", async () => {
    const a = await person("Edie");
    const file = await upload(a.web, await png(20, 20));
    expect((await a.web("POST", "/workspace/delete", { name: "Edie" })).status).toBe(400);
    ok(await a.web("POST", "/workspace/delete", { name: "Edie's workspace" }));
    expect(await (await getDb()).select().from(schema.media).where(eq(schema.media.id, file.id))).toEqual([]);
  });
  it("lets nobody but its owner in, not even someone who joined before", async () => {
    const [a, b] = [await person("Finn"), await person("Gus")];
    const { key } = ok(await b.web("POST", "/keys", { name: "Agent" }));
    await (await getDb()).insert(schema.members).values({ workspaceId: a.workspaceId, userId: b.userId, role: "member" });
    await (await getDb()).update(schema.apiKeys).set({ workspaceId: a.workspaceId }).where(eq(schema.apiKeys.userId, b.userId));
    expect((await asKey(key)("GET", "/workspace")).status).toBe(401);
    expect((await b.web("POST", `/brands/${a.workspaceId}/open`)).status).toBe(404);
    expect(ok(await b.web("GET", "/brands"))).toHaveLength(1);
    expect(ok(await b.web("GET", "/workspace")).id).toBe(b.workspaceId);
  });
});

describe("one account on each channel", () => {
  it("takes the first, lets it come back, and wants it disconnected before another", async () => {
    const a = await person("Hal");
    const connect = (platform: string) => a.web("POST", "/accounts/sandbox", { platform });
    const first = ok(await connect("x"));
    ok(await connect("linkedin"));
    expect(await connect("x")).toMatchObject({ status: 409, data: { error: { message: expect.stringContaining("already connected on X") } } });
    const again = { externalId: (await (await getDb()).select().from(schema.accounts).where(eq(schema.accounts.id, first.id)))[0].externalId, handle: "renamed", name: "Renamed" };
    expect(await saveAccount(a.workspaceId, "x", again)).toMatchObject({ id: first.id, handle: "renamed" });
    ok(await a.web("DELETE", `/accounts/${first.id}`));
    ok(await connect("x"));
    ok(await (await person("Ida")).web("POST", "/accounts/sandbox", { platform: "x" })); // someone else's channel has nothing to do with it
  });
});

describe("approval links", () => {
  const say = async (token: string, body: Record<string, unknown>) => {
    const r = await answer(new Request("https://weposted.example.com/", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ token }) });
    return { status: r.status, data: await r.json() };
  };
  it("lets someone read and answer, and forgets the answer when the text changes", async () => {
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
  it("stop opening when they are switched off", async () => {
    const a = await person("Mia");
    ok(await a.web("POST", "/accounts/sandbox", { platform: "linkedin" }));
    const post = ok(await a.web("POST", "/posts", { body: "We shipped the new editor today." }));
    ok(await a.web("POST", `/posts/${post.id}/adapt`, { platforms: ["linkedin"] }));
    const token = tokenOf(ok(await a.web("POST", "/approvals", { name: "May", postIds: [post.id] })).url);
    expect(await readForClient(token)).toBeTruthy();
    process.env.WEPOSTED_APPROVAL_LINKS = "";
    try {
      expect(await readForClient(token)).toBeNull();
      expect(await a.web("POST", "/approvals", { name: "May", postIds: [post.id] })).toMatchObject({ status: 404 });
    } finally { process.env.WEPOSTED_APPROVAL_LINKS = "true"; }
    expect(await listLinks(a.workspaceId)).toHaveLength(1); // nothing was lost
  });
});
