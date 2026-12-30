import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { areasOf, CHECKS, cleanOf, scoreOf, shapeOf } from "@/core/site-score";
import type { SeoIssue, SeoResult } from "@/db/schema";

const url = (n: number) => `https://acme.test/${n || ""}`;
const pages = Array.from({ length: 10 }, (_, n) => ({ url: url(n) })) as SeoResult["pages"];
const issue = (id: string, level: SeoIssue["level"], on: number[]) => ({ id, level, title: id, text: "", pages: on.map((n) => ({ url: url(n) })) }) as unknown as SeoIssue;

it("starts at 100 and takes off more when more pages have the problem", () => {
  expect(scoreOf({ pages, issues: [] })).toBe(100);
  const one = scoreOf({ pages, issues: [issue("title", "fix", [3])] }), all = scoreOf({ pages, issues: [issue("title", "fix", [...pages.keys()])] });
  expect([one, all]).toEqual([95, 88]);
  expect(scoreOf({ pages, issues: [issue("alt", "improve", [3])] })).toBe(99);
  expect(scoreOf({ pages, issues: Object.keys(CHECKS).map((id) => issue(id, "fix", [...pages.keys()])) })).toBe(0);
});

it("stays at 40 or less when search engines can't show the front page, and not for another page", () => {
  expect(scoreOf({ pages, issues: [issue("noindex", "fix", [0])] })).toBe(40);
  expect(scoreOf({ pages, issues: [issue("noindex", "fix", [4])] })).toBe(95);
});

it("counts clean pages once each, however many problems a page has", () => {
  expect(cleanOf({ pages, issues: [issue("title", "fix", [1, 2]), issue("alt", "improve", [2])] })).toBe(8);
  expect(cleanOf({ pages: [], issues: [] })).toBe(0);
});

it("puts every check in one part, and says what is right there", () => {
  const areas = areasOf({ issues: [issue("slow", "improve", [1])], passed: [CHECKS.phone[1], CHECKS.title[1]] });
  expect(areas.map((a) => [a.id, a.issues, a.passed.length])).toEqual([["technical", [], 0], ["content", [], 1], ["speed", ["slow"], 1], ["sharing", [], 0]]);
  // Every check the SEO agent runs has a part and a sentence.
  const ran = new Set([...readFileSync("src/core/seo.ts", "utf8").matchAll(/rule\("\w+", "([\w-]+)"/g)].map((m) => m[1]));
  expect(ran.size).toBeGreaterThan(10);
  expect([...ran].filter((id) => !CHECKS[id])).toEqual([]);
});

it("says what the number means", () => expect([100, 90, 89, 70, 69, 0].map(shapeOf)).toEqual(["Your site is in good shape", "Your site is in good shape", "Your site has a few things to fix", "Your site has a few things to fix", "Your site needs some work", "Your site needs some work"]));

it("comes back from Google on the tab that shows the visits", () => {
  const route = readFileSync("src/app/api/google/callback/route.ts", "utf8");
  expect(route).toContain('"/analytics?tab=traffic&"');
});
