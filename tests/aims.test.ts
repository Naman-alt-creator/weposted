// What someone wants from posting and what they want to post: asked in setup, followed in everything written for them.
import http from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { voice } from "@/ai/writer";
import { CONTENT_TYPES, GOALS, MAX_AIMS } from "@/core/aims";
import { contextFile } from "@/core/files";
import { getBrand } from "@/core/versions";
import { ok, person } from "./helpers";

describe("goals and content types", () => {
  it("start empty, and then nothing about them reaches the AI", async () => {
    const { web, workspaceId } = await person("noaims");
    expect(ok(await web("GET", "/brand"))).toMatchObject({ goals: [], contentTypes: [] });
    expect(voice(await getBrand(workspaceId))).not.toMatch(/want from posting|Kinds of posts/);
    expect(await contextFile(workspaceId, "content-strategy")).toMatchObject({ empty: true });
  });
  it("are saved, followed in drafts and shown in the strategy file", async () => {
    const { web, workspaceId } = await person("aims");
    ok(await web("PATCH", "/brand", { goals: [GOALS[0].name, " Sell out my workshop "] }));
    ok(await web("PATCH", "/brand", { contentTypes: [CONTENT_TYPES[0].name] }));
    const brand = await getBrand(workspaceId);
    expect(brand).toMatchObject({ goals: [GOALS[0].name, "Sell out my workshop"], contentTypes: [CONTENT_TYPES[0].name] });
    expect(voice(brand)).toContain(`promise it: ${GOALS[0].name}; Sell out my workshop`);
    expect(voice(brand)).not.toMatch(/Who the posts come from/);
    expect(voice({ ...brand, role: "Founder", team: "Just me", market: "Austria" })).toMatch(/come from: Founder, who runs it alone, so write "I"[\s\S]*Austria/);
    expect(voice({ ...brand, role: "Marketing", team: "2 to 10" })).not.toContain("runs it alone");
    expect(voice(brand)).toContain(`to fit one: ${CONTENT_TYPES[0].name}`);
    const file = await contextFile(workspaceId, "content-strategy");
    expect(file).toMatchObject({ empty: false, waiting: false, edit: "/settings/brand-voice#goals" });
    expect(file.markdown).toContain("- Sell out my workshop");
  });
  it("survive approving a strategy, and stay with their own brand", async () => {
    const { web } = await person("aimsplan");
    const other = await person("aimsother");
    ok(await web("PATCH", "/brand", { goals: ["Build an audience"] }));
    process.env.WEPOSTED_ALLOW_PRIVATE_HOSTS = "true";
    const page = http.createServer((_, res) => { res.setHeader("content-type", "text/html"); res.end(`<title>Acme</title><p>${"We run a two-person bakery and write about paying people on time. ".repeat(6)}</p>`); }).listen(0, "127.0.0.1");
    await new Promise((r) => page.once("listening", r));
    try { ok(await web("POST", "/strategy", { link: `http://127.0.0.1:${(page.address() as AddressInfo).port}` })); } finally { page.close(); delete process.env.WEPOSTED_ALLOW_PRIVATE_HOSTS; }
    ok(await web("POST", "/strategy/approve"));
    expect(ok(await web("GET", "/brand")).goals).toEqual(["Build an audience"]);
    expect(ok(await other.web("GET", "/brand")).goals).toEqual([]);
  });
  it("refuses too many or empty answers", async () => {
    const { web } = await person("aimsmany");
    expect((await web("PATCH", "/brand", { goals: Array.from({ length: MAX_AIMS + 1 }, (_, i) => `Goal ${i}`) })).status).toBe(400);
    expect((await web("PATCH", "/brand", { contentTypes: [" "] })).status).toBe(400);
  });
});
