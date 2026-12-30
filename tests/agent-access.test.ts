import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { allow, brandsFor, denied, giveKey, endConnection, readClient, readRequest, refused, registerClient, resourceMetadata, serverMetadata, type Asked } from "@/core/agent-access";
import { getDb, schema } from "@/db";
import { handleMcp } from "@/server/mcp";
import { POST as register } from "@/app/api/oauth/register/route";
import { POST as tokenRoute } from "@/app/api/oauth/token/route";
import { person, ok, asKey } from "./helpers";

const HOME = "https://weposted.example.com", BACK = "https://agent.example.org/callback";
const verifier = "a-long-enough-secret-made-up-for-this-test-only-123", challenge = createHash("sha256").update(verifier).digest("base64url");
const client = (redirects = [BACK], name = "Test agent") => registerClient({ client_name: name, redirect_uris: redirects }).client_id;
const ask = (over: Record<string, string | undefined> = {}) => readRequest({ client_id: client(), redirect_uri: BACK, response_type: "code", code_challenge: challenge, code_challenge_method: "S256", state: "s1", scope: "read write publish", resource: `${HOME}/api/mcp`, ...over });
const asked = (over = {}) => { const a = ask(over); if (refused(a)) throw new Error(a.message); return a; };
const codeOf = (to: string) => new URL(to).searchParams.get("code")!;
const swap = (code: string, id: string, over = {}) => giveKey({ grant_type: "authorization_code", code, client_id: id, redirect_uri: BACK, code_verifier: verifier, resource: `${HOME}/api/mcp`, ...over });
const call = (key?: string, method = "tools/list") => handleMcp(new Request(`${HOME}/api/mcp`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(key ? { authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: {} }) }));

let me: Awaited<ReturnType<typeof person>>, other: Awaited<ReturnType<typeof person>>;
beforeAll(async () => { me = await person("ana"); other = await person("ben"); });
const connect = async (scopes = ["read", "write"], a: Asked = asked()) => ({ a, keys: await swap(codeOf(await allow(a, me.userId, me.workspaceId, scopes)), a.client.id) });

describe("finding the sign-in", () => {
  it("tells an agent without a key where to go", async () => {
    const res = await call();
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toBe(`Bearer resource_metadata="${HOME}/.well-known/oauth-protected-resource/api/mcp", scope="read write publish"`);
    expect((await call("wep_wrong")).headers.get("www-authenticate")).toContain('error="invalid_token"');
  });
  it("describes itself the way ChatGPT and Claude ask for", () => {
    expect(resourceMetadata()).toMatchObject({ resource: `${HOME}/api/mcp`, authorization_servers: [HOME] });
    expect(serverMetadata()).toMatchObject({ issuer: HOME, code_challenge_methods_supported: ["S256"], token_endpoint_auth_methods_supported: ["none"], authorization_response_iss_parameter_supported: true, registration_endpoint: `${HOME}/api/oauth/register` });
    expect(serverMetadata().scopes_supported).toContain("offline_access");
  });
});

describe("who is asking", () => {
  it("registers any agent without keeping anything, and knows its own ids", async () => {
    const res = await register(new Request(`${HOME}/api/oauth/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "Agent", redirect_uris: [BACK] }) }));
    expect(res.status).toBe(201);
    const made = await res.json();
    expect(readClient(made.client_id)).toMatchObject({ name: "Agent", redirects: [BACK] });
    expect(readClient(made.client_id.slice(0, -2) + "xx")).toBeNull();
    const forged = Buffer.from(JSON.stringify(["Agent", ["https://evil.example"]])).toString("base64url");
    expect(readClient(`${forged}.${made.client_id.split(".")[1]}`)).toBeNull();
  });
  it("refuses addresses that aren't safe to send people to", () => {
    for (const bad of ["http://agent.example.org/cb", "javascript:alert(1)", "data:text/html,x", "https://a:b@agent.example.org/cb", "https://agent.example.org/cb#x", "not a url", "file:///etc/passwd"]) expect(() => client([bad]), bad).toThrow();
    expect(() => client([])).toThrow();
    for (const fine of ["http://localhost:3118/callback", "http://127.0.0.1:8080/cb", "cursor://app/callback", BACK]) expect(client([fine])).toBeTruthy();
  });
  it("takes hidden letters out of a name", () => expect(readClient(client([BACK], "Cla\u200bude\u202e\n  Code"))!.name).toBe("Claude Code"));
});

describe("what it asks for", () => {
  it("sends nobody to an address the agent didn't give at first", () => {
    for (const over of [{ redirect_uri: "https://evil.example/callback" }, { client_id: "made-up" }, { redirect_uri: `${BACK}/more` }]) expect(ask(over)).toMatchObject({ redirect: null });
  });
  it("lets an app on this computer use another port, but nothing else", () => {
    const id = client(["http://localhost:3118/callback"]);
    expect(refused(ask({ client_id: id, redirect_uri: "http://localhost:59999/callback" }))).toBe(false);
    for (const no of ["http://localhost:3118/other", "http://127.0.0.1:3118/callback", "https://localhost:3118/callback"]) expect(ask({ client_id: id, redirect_uri: no }), no).toMatchObject({ redirect: null });
  });
  it("tells the agent what was wrong", () => {
    for (const [over, error] of [[{ code_challenge: undefined }, "invalid_request"], [{ code_challenge_method: "plain" }, "invalid_request"], [{ response_type: "token" }, "unsupported_response_type"], [{ resource: "https://other.example/mcp" }, "invalid_target"]] as const) {
      const to = new URL((ask(over) as { redirect: string }).redirect);
      expect([to.searchParams.get("error"), to.searchParams.get("state"), to.searchParams.get("iss")]).toEqual([error, "s1", HOME]);
    }
    expect(new URL(denied(asked())).searchParams.get("error")).toBe("access_denied");
  });
});

describe("letting it in", () => {
  it("gives a key that works, with only what was ticked", async () => {
    const a = asked(), to = new URL(await allow(a, me.userId, me.workspaceId, ["write"]));
    expect(to.origin + to.pathname).toBe(BACK);
    expect([to.searchParams.get("state"), to.searchParams.get("iss")]).toEqual(["s1", HOME]);
    const keys = await swap(to.searchParams.get("code")!, a.client.id);
    expect(keys).toMatchObject({ token_type: "Bearer", expires_in: 3600, scope: "read write" });
    const res = await call(keys.access_token), text = await res.text();
    expect(res.status).toBe(200);
    expect(text).toContain("posts_create");
    expect(text).not.toContain("posts_schedule");
    expect(ok(await me.web("GET", "/keys")).find((k: { sentTo: string }) => k.sentTo === "agent.example.org")).toMatchObject({ name: "Test agent", scopes: ["read", "write"] });
  });
  it("never gives more than the agent asked for, or anything that belongs to the account", async () => {
    const { keys } = await connect(["write", "publish", "account"], asked({ scope: "read" }));
    expect(keys.scope).toBe("read");
    expect((await asKey(keys.access_token)("GET", "/keys")).status).toBe(403);
  });
  it("only opens a brand the person is in", async () => {
    await expect(allow(asked(), me.userId, other.workspaceId, ["write"])).rejects.toThrow();
    expect((await brandsFor(me.userId)).map((b) => b.id)).toEqual([me.workspaceId]);
  });
  it("accepts a code once, from the same agent, with the right secret, in time", async () => {
    const a = asked(), fresh = async () => codeOf(await allow(a, me.userId, me.workspaceId, []));
    const once = await fresh();
    await swap(once, a.client.id);
    await expect(swap(once, a.client.id)).rejects.toThrow(/used before/);
    await expect(swap(await fresh(), client([BACK], "Someone else"))).rejects.toThrow();
    await expect(swap(await fresh(), a.client.id, { code_verifier: "wrong" })).rejects.toThrow(/verifier/);
    await expect(swap(await fresh(), a.client.id, { redirect_uri: "https://agent.example.org/else" })).rejects.toThrow();
    const late = await fresh();
    await (await getDb()).update(schema.agentCodes).set({ expiresAt: new Date(Date.now() - 1000) });
    await expect(swap(late, a.client.id)).rejects.toThrow();
  });
  it("answers forms, as agents send them, with errors they understand", async () => {
    const res = await tokenRoute(new Request(`${HOME}/api/oauth/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: "wepr_gone", client_id: client() }) }));
    expect([res.status, (await res.json()).error, res.headers.get("cache-control")]).toEqual([400, "invalid_grant", "no-store"]);
  });
});

describe("staying connected", () => {
  const renew = (refresh_token: string, client_id: string) => giveKey({ grant_type: "refresh_token", refresh_token, client_id });
  it("stops after an hour, and the agent gets the next key by itself", async () => {
    const { a, keys } = await connect();
    await (await getDb()).update(schema.apiKeys).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(schema.apiKeys.prefix, keys.access_token.slice(0, 10)));
    expect((await call(keys.access_token)).status).toBe(401);
    const next = await renew(keys.refresh_token, a.client.id);
    expect((await call(next.access_token)).status).toBe(200);
    expect(next.scope).toBe(keys.scope);
  });
  it("lets a lost answer be asked for again, but ends everything when an old secret comes back later", async () => {
    const { a, keys } = await connect();
    await renew(keys.refresh_token, a.client.id);
    const again = await renew(keys.refresh_token, a.client.id), last = await renew(again.refresh_token, a.client.id);
    await (await getDb()).update(schema.apiKeys).set({ refreshedAt: new Date(Date.now() - 10 * 60_000) }).where(eq(schema.apiKeys.prefix, last.access_token.slice(0, 10)));
    await expect(renew(again.refresh_token, a.client.id)).rejects.toThrow(/ended/);
    expect((await call(last.access_token)).status).toBe(401);
    await expect(renew(last.refresh_token, a.client.id)).rejects.toThrow();
  });
  it("belongs to one agent", async () => {
    const { keys } = await connect();
    await expect(renew(keys.refresh_token, client([BACK], "Thief"))).rejects.toThrow();
  });
  it("ends when either side ends it, or when the person leaves the brand", async () => {
    const one = await connect(), two = await connect(), three = await connect();
    await endConnection(one.keys.refresh_token);
    expect((await call(one.keys.access_token)).status).toBe(401);
    const row = (await (await getDb()).select().from(schema.apiKeys).where(eq(schema.apiKeys.prefix, two.keys.access_token.slice(0, 10))))[0];
    ok(await me.web("DELETE", `/keys/${row.id}`));
    expect((await call(two.keys.access_token)).status).toBe(401);
    await expect(renew(two.keys.refresh_token, two.a.client.id)).rejects.toThrow();
    await (await getDb()).delete(schema.members).where(eq(schema.members.userId, me.userId));
    expect((await call(three.keys.access_token)).status).toBe(401);
  });
  it("leaves keys made by hand alone", async () => {
    const key = await other.key("read");
    await endConnection(key);
    expect((await call(key)).status).toBe(200);
  });
});
