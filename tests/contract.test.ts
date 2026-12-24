// Rules every platform adapter must follow. A new platform is covered as soon as it is in the list.
import { describe, expect, it } from "vitest";
import { readdirSync } from "node:fs";
import { z } from "zod";
import { PLATFORMS } from "@/platforms";
import { checkVersion } from "@/platforms/check";
import { demoAdapt } from "@/ai/demo";
import { PLATFORM_ICONS } from "@/ui/icons";
import { registerFixtures } from "./fixtures";

registerFixtures();
const LONG = Array.from({ length: 60 }, (_, i) => `Sentence number ${i} explains one part of the idea in plain words.`).join(" ");

describe.each(PLATFORMS.map((p) => [p.id, p] as const))("%s", (id, p) => {
  it("has a safe id and unique formats", () => {
    expect(id).toMatch(/^[a-z][a-z0-9_]*$/);
    expect(PLATFORMS.filter((x) => x.id === id)).toHaveLength(1);
    expect(p.formats.length).toBeGreaterThan(0);
    expect(new Set(p.formats.map((f) => f.id)).size).toBe(p.formats.length);
    for (const f of p.formats) expect(f.media.min).toBeLessThanOrEqual(f.media.max);
    for (const t of p.titleRequired ?? []) expect(p.formats.map((f) => f.id)).toContain(t);
  });
  it("can publish, or hands over to the person", () => {
    expect(p.publishing === "api" ? typeof p.publish : p.publishing).toBe(p.publishing === "api" ? "function" : "assisted");
    if (p.metrics.length) expect(p.fetchMetrics).toBeTypeOf("function");
    if (p.tracksFollowers) expect(p.fetchFollowers).toBeTypeOf("function");
    expect(p.brief.length).toBeGreaterThan(10);
  });
  it("describes how to connect", () => {
    if (p.connect.type === "fields") expect(p.connect.fields.length).toBeGreaterThan(0);
    else expect(p.connect.envPrefix).toMatch(/^[A-Z][A-Z0-9_]*$/);
  });
  it("has settings that can be described to the API, and choices only for real settings", () => {
    if (p.settings) expect(z.toJSONSchema(p.settings, { io: "input" })).toHaveProperty("properties");
    for (const c of Object.keys(p.choices ?? {})) expect(Object.keys(p.settings!.shape)).toContain(c);
  });
  it.each(p.formats.map((f) => [f.id, f] as const))("keeps %s inside its text limit", (format, f) => {
    const content = demoAdapt(p, f, { title: "A title", body: LONG });
    const codes = checkVersion({ platform: id, format, content, media: [] }).issues.map((i) => i.code);
    expect(codes).not.toContain("too_long");
    expect(codes).not.toContain("empty");
    const over = "x".repeat((f.maxText ?? p.maxText) + 1);
    expect(checkVersion({ platform: id, format, content: { title: "t", text: over, parts: [over, over] }, media: [] }).issues.map((i) => i.code)).toContain("too_long");
  });
});

it("lists exactly the platform icons that exist", () => {
  expect([...PLATFORM_ICONS].sort()).toEqual(readdirSync("public/platforms").map((f) => f.replace(".svg", "")).sort());
});
