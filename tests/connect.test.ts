// The four ways a future platform can differ from today's, end to end.
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getDb, schema } from "@/db";
import { finishConnect } from "@/core/accounts";
import { published, registerFixtures } from "./fixtures";
import { ok, person, work } from "./helpers";

registerFixtures();
process.env.PAGES_CLIENT_ID = "p";
process.env.PAGES_CLIENT_SECRET = "s";
let me: Awaited<ReturnType<typeof person>>;
beforeAll(async () => { me = await person("fay"); });
beforeEach(() => { published.length = 0; });
const post = async (v: object) => {
  const p = ok(await me.web("POST", "/posts", { body: "Hello there" }));
  const version = ok(await me.web("POST", `/posts/${p.id}/versions`, v));
  return { version, go: () => me.web("POST", `/posts/${p.id}/schedule`, { mode: "now" }) };
};
const stateOf = (url: string) => new URL(url).searchParams.get("state")!;

describe("networks of many servers", () => {
  it("registers an app on the person's server and keeps using that server", async () => {
    expect((await me.web("POST", "/accounts/connect", { platform: "servers" })).data.error.message).toContain("Server address");
    const { url } = ok(await me.web("POST", "/accounts/connect", { platform: "servers", fields: { server: "one.test" } }));
    expect(url).toMatch(/^https:\/\/one\.test\/authorize\?client_id=id%40one\.test/);
    const { accounts: [a] } = await finishConnect(me.userId, "servers", stateOf(url), "code1");
    ok(await me.web("DELETE", `/accounts/${a.id}`)); // one account on each channel
    const two = ok(await me.web("POST", "/accounts/connect", { platform: "servers", fields: { server: "two.test" } }));
    const { accounts: [b] } = await finishConnect(me.userId, "servers", stateOf(two.url), "code2");
    ok(await (await post({ platform: "servers", accountId: b.id })).go());
    await work();
    expect(published[0].c).toMatchObject({ token: "token:id@two.test:secret@two.test:code2", meta: { server: "two.test" } });
    const rows = await (await getDb()).select().from(schema.accounts);
    expect(JSON.stringify(rows)).not.toContain("secret@");
  });
});

describe("one sign-in with several places to post", () => {
  it("lets the person pick one, and uses that place's own token", async () => {
    const other = await person("gil");
    const { url } = ok(await me.web("POST", "/accounts/connect", { platform: "pages" }));
    const done = await finishConnect(me.userId, "pages", stateOf(url), "code");
    expect(done.accounts).toEqual([]);
    const list = ok(await me.web("GET", `/accounts/choose/${done.choose}`));
    expect(list.destinations.map((d: any) => d.handle)).toEqual(["page-a", "page-b", "page-c"]);
    expect(JSON.stringify(list)).not.toContain("token");
    expect((await other.web("GET", `/accounts/choose/${done.choose}`)).status).toBe(404);
    expect((await me.web("POST", `/accounts/choose/${done.choose}`, { ids: ["a", "c"] })).status).toBe(400);
    const picked = ok(await me.web("POST", `/accounts/choose/${done.choose}`, { ids: ["c"] }));
    expect(picked).toHaveLength(1);
    expect((await me.web("GET", `/accounts/choose/${done.choose}`)).status).toBe(404);
    ok(await (await post({ platform: "pages", accountId: picked[0].id })).go());
    await work();
    expect(published[0].c).toMatchObject({ token: "token-c", meta: { page: "c" } });
  });
});

describe("keys and self-hosted servers", () => {
  let server: http.Server;
  let address: string;
  const seen: { path: string; auth?: string; body: string }[] = [];
  beforeAll(async () => {
    server = http.createServer(async (req, res) => {
      let body = "";
      for await (const c of req) body += c;
      seen.push({ path: req.url!, auth: req.headers.authorization, body });
      res.setHeader("content-type", "application/json");
      if (req.headers.authorization !== "Bearer right") { res.statusCode = 401; return res.end("{}"); }
      res.end(JSON.stringify(req.url === "/whoami" ? { name: "fay" } : { id: "42" }));
    }).listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => { server.close(); delete process.env.WEPOSTED_ALLOW_PRIVATE_HOSTS; });

  it("refuses private addresses unless the operator allows them", async () => {
    const connect = (password: string) => me.web("POST", "/accounts/connect", { platform: "keys", fields: { server: address, password } });
    const refused = await connect("right");
    expect([refused.status, refused.data.error.message]).toEqual([502, "Keys: that address isn't public."]);
    expect(seen).toHaveLength(0);
    process.env.WEPOSTED_ALLOW_PRIVATE_HOSTS = "true";
    expect((await connect("wrong")).status).toBe(502);
    const r = ok(await connect("right"));
    expect(r).toMatchObject({ status: "connected", account: { handle: "fay" } });
    expect(JSON.stringify(r)).not.toContain("right");
    ok(await (await post({ platform: "keys", text: "To my own server ü" })).go());
    await work();
    expect(seen.at(-1)).toEqual({ path: "/posts", auth: "Bearer right", body: '{"text":"To my own server ü"}' });
  });
  it("applies a format's own text limit", async () => {
    const { version } = await post({ platform: "keys", format: "note", text: "This is longer than twenty characters" });
    expect(version).toMatchObject({ ready: false, lengths: [{ max: 20 }] });
  });
});

describe("choices beyond the text", () => {
  it("describes them, offers live options, and requires them before publishing", async () => {
    const { account } = ok(await me.web("POST", "/accounts/connect", { platform: "boards", fields: { key: "k" } }));
    const info = ok(await me.web("GET", "/platforms")).platforms.find((p: any) => p.id === "boards");
    expect(info).toMatchObject({ settings: { required: ["board"], properties: { visibility: { default: "public" } } }, settingsWithChoices: ["board"], connect: { type: "fields", available: true } });
    const [choice] = ok(await me.web("GET", `/accounts/${account.id}/choices/board`));
    const { version, go } = await post({ platform: "boards" });
    expect(version.issues).toMatchObject([{ level: "block", code: "settings", message: 'Choose "board" for Boards.' }]);
    expect((await go()).status).toBe(400);
    expect(ok(await me.web("PATCH", `/versions/${version.id}`, { settings: { board: choice.id } })).ready).toBe(true);
    ok(await go());
    await work();
    expect(published[0].c.settings).toEqual({ board: "boarder-1", visibility: "public" });
  });
});
