// What was taken out on 31 December 2026: nothing of it can still be reached, and old addresses lead somewhere useful.
import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import config from "../next.config";
import { CHOICES, everyOf } from "@/core/auto";
import { PLANS } from "@/core/plans";
import { OUR_AGENTS } from "@/core/our-agents";
import { OPERATIONS } from "@/ops";
import { hasPlatform, PLATFORMS } from "@/platforms";
import { asKey, ok, person } from "./helpers";

it("has no operations for templates, posting sets or approval links", () => {
  expect(OPERATIONS.filter((o) => /^(templates|sets|approvals)\./.test(o.name))).toEqual([]);
  expect(OPERATIONS.some((o) => o.name === "aeo.get")).toBe(true); // apps that use it keep working
});

it("sends old addresses to where the work went", async () => {
  const go = Object.fromEntries((await config.redirects!()).map((r) => [r.source, r.destination]));
  expect(go).toMatchObject({ "/queue": "/calendar?view=list", "/agents/aeo": "/agents/seo?part=answers", "/agent/aeo": "/agent/seo", "/templates": "/drafts", "/settings/pillars": "/strategy", "/settings/signatures": "/settings" });
  for (const p of ["queue", "templates", "agents/aeo", "settings/pillars", "settings/signatures"]) for (const under of ["", "@modal/"]) expect(existsSync(`src/app/(app)/${under}${p}`), under + p).toBe(false);
  for (const to of Object.values(go).filter((x) => /^\/(calendar|agents|drafts|strategy|settings)/.test(x))) expect(existsSync(`src/app/(app)${to.split("?")[0]}/page.tsx`), to).toBe(true);
  expect(OUR_AGENTS.map((a) => a.id)).not.toContain("aeo");
});

it("leaves Instagram out for new people, and keeps it for who has it", () => {
  expect(PLATFORMS.map((p) => p.id)).not.toContain("instagram");
  expect(hasPlatform("instagram")).toBe(true);
});

it("asks AI twice a month, also for who had chosen every week", async () => {
  expect([CHOICES.geo, CHOICES.aeo]).toEqual([["twice", "off"], ["twice", "off"]]);
  expect(everyOf({ geo: { every: "week" } } as never, "geo")).toBe("twice");
  expect(everyOf({ geo: { every: "off" } } as never, "geo")).toBe("off");
  const me = await person("twice"), key = asKey(await me.key("read", "write"));
  expect((await key("PUT", "/schedules/geo", { every: "week" })).status).toBe(400);
  ok(await key("PUT", "/schedules/geo", { every: "twice" }));
  expect((await key("PUT", "/schedules/seo", { every: "twice" })).status).toBe(400);
});

it("has room in every plan for what the agents do twice a month", () => {
  for (const p of PLANS) { expect(p.extras.answer, p.name).toBeGreaterThanOrEqual(2); expect(p.extras.question, p.name).toBeGreaterThanOrEqual(p.tracked * 2); }
});
