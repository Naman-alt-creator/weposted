// The context files: what each says, that it is what the agents follow, and when it only shows a strategy nobody approved.
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { voice } from "@/ai/writer";
import { getBrand } from "@/core/versions";
import { ok, person } from "./helpers";

let server: http.Server, address = "";
beforeAll(async () => {
  process.env.WEPOSTED_ALLOW_PRIVATE_HOSTS = "true";
  server = http.createServer((_, res) => { res.setHeader("content-type", "text/html"); res.end(`<html><head><title>Acme</title><meta name="description" content="Payroll for small bakeries"></head><body><p>${"We run payroll for bakeries with fewer than ten people, because most payroll tools assume an office. ".repeat(3)}</p></body></html>`); }).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

const NAMES = ["product-information.md", "positioning.md", "competitors.md", "marketing-strategy.md", "content-strategy.md", "brand-voice.md", "content-pillars.md", "channel-rules.md", "learned-from-edits.md", "signatures.md"];

describe("context files", async () => {
  const { web, workspaceId } = await person("files@example.com");
  const list = async () => ok(await web("GET", "/files")).files as { name: string; empty: boolean; waiting: boolean; edit: string }[];
  const read = async (name: string) => ok(await web("GET", `/files/${name}`)) as { markdown: string; waiting: boolean; empty: boolean };

  it("lists every file, and says which are empty", async () => {
    const files = await list();
    expect(files.map((f) => f.name)).toEqual(NAMES);
    expect(files.every((f) => f.empty && !f.waiting && !("markdown" in f))).toBe(true);
    expect((await read("signatures.md")).markdown).toBe("# Signatures\n");
    expect((await web("GET", "/files/secrets.md")).status).toBe(404);
  });

  it("shows a strategy before it is approved, marked as waiting, and stops marking it after", async () => {
    ok(await web("POST", "/strategy", { link: address }));
    ok(await web("PATCH", "/strategy", { message: "Payroll built for bakeries", about: "Payroll for bakeries", topics: [{ name: "Payday", why: "It can't be late" }], perWeek: 1 }));
    expect(await read("positioning")).toMatchObject({ waiting: true, empty: false });
    expect((await read("content-strategy.md")).markdown).toContain("## How often\n\n1 post a week\n\n## Topics\n\n- **Payday** It can't be late");
    expect((await getBrand(workspaceId)).message).toBe("");
    ok(await web("POST", "/strategy/approve"));
    expect((await list()).filter((f) => f.waiting)).toEqual([]);
    expect((await read("positioning.md")).markdown).toContain("## What to be known for\n\nPayroll built for bakeries");
    expect((await read("content-pillars.md")).markdown).toBe("# Content pillars\n\n- Payday\n");
  });

  it("says what the agents are told, including instructions for every channel", async () => {
    ok(await web("PATCH", "/brand", { tone: "Dry and direct", instructions: "Never mention prices", bannedWords: ["leverage"], samples: ["First line\n\nLast line"], channelRules: { x: "No hashtags" } }));
    ok(await web("PATCH", "/workspace", { signatures: [{ name: "Personal", text: "Ana, baker" }] }));
    const [sound, rules] = [(await read("BRAND-VOICE.md")).markdown, (await read("channel-rules")).markdown];
    expect(sound).toContain("## How you sound\n\nDry and direct"); expect(sound).toContain("## Never say\n\nleverage"); expect(sound).toContain("> First line\n> \n> Last line");
    expect(rules).toBe("# Channel rules\n\n## Every channel\n\nNever mention prices\n\n## X\n\nNo hashtags\n");
    expect(voice(await getBrand(workspaceId))).toContain("Never mention prices");
    expect((await read("signatures.md")).markdown).toBe("# Signatures\n\n## Personal\n\nAna, baker\n");
    expect((await web("PATCH", "/brand", { instructions: "x".repeat(2001) })).status).toBe(400);
  });

  it("points every file at a page that exists", async () => {
    const { existsSync } = await import("node:fs");
    for (const f of await list()) { const page = f.edit.split("#")[0].replace(/^\/agents\/.*/, "/agents/[platform]"); expect(existsSync(`src/app/(app)${page}/page.tsx`), f.edit).toBe(true); }
  });
});
