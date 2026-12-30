// The MCP server and the CLI, used the way real clients use them.
import { execFile, spawn } from "node:child_process";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { OPERATIONS } from "@/ops";
import { handleApi } from "@/server/api";
import { handleMcp } from "@/server/mcp";
import { ok, person, png, work } from "./helpers";

let me: Awaited<ReturnType<typeof person>>;
let server: http.Server;
let url: string;
let full: string;
let dir: string;
beforeAll(async () => {
  me = await person("cleo");
  full = await me.key("read", "write", "publish");
  ok(await me.web("POST", "/accounts/sandbox", { platform: "linkedin" }));
  dir = await mkdtemp(path.join(tmpdir(), "weposted-cli-"));
  server = http.createServer(async (req, res) => {
    const u = new URL(req.url!, url);
    const body = req.method === "GET" || req.method === "HEAD" ? undefined : (Readable.toWeb(req) as ReadableStream);
    const request = new Request(u, { method: req.method, headers: req.headers as Record<string, string>, body, duplex: "half" } as RequestInit);
    const out = u.pathname === "/api/mcp" ? await handleMcp(request) : await handleApi(request, u.pathname.replace("/api/v1/", "").split("/").map(decodeURIComponent), async () => null);
    res.writeHead(out.status, Object.fromEntries(out.headers));
    res.end(Buffer.from(await out.arrayBuffer()));
  }).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.closeAllConnections(); server.close(); });

async function mcp(key: string) {
  const client = new Client({ name: "test", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${url}/api/mcp`), { requestInit: { headers: { authorization: `Bearer ${key}` } } }));
  return client;
}
const value = (r: any) => JSON.parse(r.content[0].text);

describe("MCP server", () => {
  it("offers every operation a key may use, and nothing else", async () => {
    const all = (await (await mcp(full)).listTools()).tools;
    expect(all.map((t) => t.name).sort()).toEqual(OPERATIONS.filter((o) => o.scope !== "account").map((o) => o.name.replace(".", "_")).sort());
    expect(all.find((t) => t.name === "posts_approve")!.annotations).toMatchObject({ destructiveHint: true, openWorldHint: true });
    const names = (await (await mcp(await me.key("read"))).listTools()).tools.map((t) => t.name);
    expect(names).toContain("posts_list");
    expect(names).not.toContain("posts_create");
    expect(names).not.toContain("posts_approve");
  });
  it("goes from idea to published post", async () => {
    const c = await mcp(full);
    const run = async (name: string, args: object) => value(await c.callTool({ name, arguments: args as Record<string, unknown> }));
    const draft = await run("ai_generate", { prompt: "Why short onboarding wins" });
    const post = await run("posts_create", draft);
    const { versions } = await run("posts_adapt", { id: post.id });
    await run("versions_update", { id: versions[0].id, text: "Edited by an assistant" });
    await run("posts_approve", { id: post.id, mode: "now" });
    await work();
    expect(await run("versions_get", { id: versions[0].id })).toMatchObject({ status: "published", content: { text: "Edited by an assistant" } });
  });
  it("explains mistakes, and turns away unknown keys", async () => {
    const c = await mcp(full);
    expect(await c.callTool({ name: "posts_get", arguments: { id: "nope" } })).toMatchObject({ isError: true, content: [{ text: "WePosted can't find that post. It may have been deleted." }] });
    await expect(mcp("wep_wrong")).rejects.toThrow();
    expect((await fetch(`${url}/api/mcp`, { method: "POST", body: "{}" })).status).toBe(401);
  });
});

function cli(args: string[], o: { env?: Record<string, string>; input?: string } = {}) {
  return new Promise<{ code: number; out: string; err: string }>((resolve) => {
    const child = execFile(process.execPath, ["cli/weposted.mjs", ...args], { env: { ...process.env, WEPOSTED_CONFIG: path.join(dir, "config.json"), WEPOSTED_URL: url, WEPOSTED_API_KEY: "", ...o.env } },
      (e, out, err) => resolve({ code: e ? Number(e.code) : 0, out, err }));
    child.stdin!.end(o.input ?? "");
  });
}

describe("CLI", () => {
  it("signs in, and only sends the saved key to that server", async () => {
    expect((await cli(["posts", "list"])).err).toContain("weposted login");
    expect((await cli(["login"], { input: "wep_wrong\n" })).code).toBe(1);
    expect((await cli(["login"], { input: `${full}\n` })).out).toContain("cleo's workspace");
    expect(JSON.parse(await readFile(path.join(dir, "config.json"), "utf8"))).toEqual({ url, key: full });
    expect((await cli(["posts", "list"], { env: { WEPOSTED_URL: url.replace("127.0.0.1", "localhost") } })).err).toMatch(/weposted login|Can't reach/);
    expect((await cli(["posts", "list"], { env: { WEPOSTED_URL: "http://example.com" } })).err).toContain("https");
  });
  it("lists commands and explains one", async () => {
    const [list, one] = await Promise.all([cli([]), cli(["posts", "approve", "--help"])]);
    expect(list.out).toContain("weposted analytics best-times");
    expect(list.out).toContain("weposted posts adapt <id>");
    expect(list.out).not.toContain("keys create");
    expect(one.out).toMatch(/--mode \(required\)[\s\S]*at \| queue \| now/);
  });
  it("writes, adapts and publishes, asking before anything goes out", async () => {
    await writeFile(path.join(dir, "post.md"), "@sam asked how we did it.\n\nHere is the answer.\n");
    await writeFile(path.join(dir, "a.png"), await png(500, 500));
    const media = JSON.parse((await cli(["media", "upload", path.join(dir, "a.png"), "--alt", "Green", "--json"])).out);
    expect(media).toMatchObject({ kind: "image", alt: "Green" });
    const post = JSON.parse((await cli(["posts", "create", "--title", "From the CLI", "--body-file", path.join(dir, "post.md"), "--media-ids", media.id, "--json"])).out);
    expect(post).toMatchObject({ body: "@sam asked how we did it.\n\nHere is the answer.", mediaIds: [media.id] });
    const adapted = await cli(["posts", "adapt", post.id, "--platforms", "linkedin,x", "--json"]);
    expect(JSON.parse(adapted.out).versions).toHaveLength(2);
    const li = JSON.parse(adapted.out).versions.find((v: any) => v.platform === "linkedin").id;
    const refused = await cli(["posts", "approve", post.id, "--mode", "now", "--version-ids", li]);
    expect([refused.code, refused.err]).toEqual([1, "This needs your confirmation. Add --yes if you are sure.\n"]);
    expect((await cli(["posts", "approve", post.id, "--mode", "now", "--version-ids", li, "--yes"])).code).toBe(0);
    await work();
    expect((await cli(["versions", "get", li])).out).toContain("status: published");
  }, 120_000); // starts the CLI seven times
  it("gives clear errors", async () => {
    const [a, b, c] = await Promise.all([cli(["posts", "get"]), cli(["posts", "list", "--limit", "many"]), cli(["posts", "fly"])]);
    expect([a.err, b.err, c.err]).toEqual([expect.stringContaining("Missing <id>"), expect.stringContaining("--limit needs a number"), expect.stringContaining('no "posts fly"')]);
  });
  it("works as an MCP server for desktop apps", async () => {
    const child = spawn(process.execPath, ["cli/weposted.mjs", "mcp"], { env: { ...process.env, WEPOSTED_URL: url, WEPOSTED_API_KEY: full } });
    let buffer = "";
    const waiting = new Map<number, (m: any) => void>();
    child.stdout.on("data", (d) => {
      buffer += d;
      const lines = buffer.split("\n");
      buffer = lines.pop()!;
      for (const l of lines) { const m = JSON.parse(l); waiting.get(m.id)?.(m); }
    });
    const ask = (id: number, method: string, params: object) => new Promise<any>((r) => { waiting.set(id, r); child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`); });
    const init = await ask(1, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "desktop", version: "1" } });
    expect(init.result.serverInfo.name).toBe("weposted");
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
    expect((await ask(2, "tools/list", {})).result.tools.length).toBeGreaterThan(20);
    expect(JSON.parse((await ask(3, "tools/call", { name: "workspace_get", arguments: {} })).result.content[0].text).name).toBe("cleo's workspace");
    child.stdin.end();
    expect(await new Promise((r) => child.on("exit", r))).toBe(0);
  });
});
