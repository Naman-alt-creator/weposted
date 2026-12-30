/**
 * The front page is a plain file, so the menu of the other public pages (src/ui/main-menu.tsx) is written into it as HTML.
 * After changing the menu, a channel, a comparison or an AI agent, run:  npx tsx scripts/demo/menu.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Menu } from "../../src/ui/main-menu";

const PAGE = "public/landing.html";
const between = (page: string, start: string, end: string, inside: string) => {
  const a = page.indexOf(start), b = page.indexOf(end);
  if (a < 0 || b < a) throw new Error(`${start} is missing from ${PAGE}`);
  return `${page.slice(0, a + start.length)}\n${inside}\n${page.slice(b)}`;
};
const css = () => readFileSync("src/ui/main-menu.css", "utf8").replace(/\r/g, "").replace(/\/\*[^*]*\*\/\n?/g, "").trim();
export const withMenu = (page: string) => between(between(page, "/* menu */", "/* /menu */", css()), "<!-- menu -->", "<!-- /menu -->", renderToStaticMarkup(createElement(Menu, { at: "/" })));

if (process.argv[1]?.endsWith("menu.ts")) writeFileSync(PAGE, withMenu(readFileSync(PAGE, "utf8")));
