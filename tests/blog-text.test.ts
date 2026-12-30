// @vitest-environment jsdom
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { anchors, Blocks, minutes, opening, parse, plain, takeaways } from "@/ui/blog/markdown";
import { pasted, toMarkdown } from "@/ui/blog/to-markdown";

const html = (md: string, live?: string[]) => renderToStaticMarkup(createElement(Blocks, { blocks: parse(md), live: live && new Set(live) }));
const page = (h: string) => { const d = document.createElement("div"); d.innerHTML = h; return d; };
const PIC = "/blog/media/11111111-1111-4111-8111-111111111111-900x600";

describe("reading a post", () => {
  it("shows each kind of block", () => {
    expect(html("## One\n\n### Two\n\n> Said.\n\n---\n\nA **b** *c* ***d*** `e`")).toBe('<h2>One</h2><h3>Two</h3><blockquote>Said.</blockquote><hr/><p>A <strong>b</strong> <em>c</em> <strong><em>d</em></strong> <code>e</code></p>');
    expect(html("- a\n    - b\n    - c\n- d\n\n3. x\n\n4. y")).toBe('<ul><li>a<ul><li>b</li><li>c</li></ul></li><li>d</li></ul><ol start="3"><li>x</li><li>y</li></ol>');
    expect(html("==plain== ==green:go **now**==")).toBe('<p><mark data-hl="yellow">plain</mark> <mark data-hl="green">go <strong>now</strong></mark></p>');
    expect(html("!> **Note**\n!>\n!> - one\n!> - two")).toBe("<aside><p><strong>Note</strong></p><ul><li>one</li><li>two</li></ul></aside>");
    expect(html("| A | B |\n| --- | --- |\n| 1 \\| 2 | [x](/pricing) |")).toContain('<thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1 | 2</td><td><a href="/pricing">x</a></td></tr></tbody>');
    expect(html(`![A cat](${PIC})`)).toContain(`<figcaption>A cat</figcaption>`);
  });
  it("leaves words that only look like formatting alone", () => {
    expect(html("snake_case_name and 2 * 3 * 4 and \\*stars\\*")).toBe("<p>snake_case_name and 2 * 3 * 4 and *stars*</p>");
  });
  it("runs no code and links only to safe places", () => {
    const bad = html('<script>alert(1)</script> <img src=x onerror=alert(1)>\n\n[a](javascript:alert(1)) [b](data:text/html,x) [c](//evil.example) [d](JaVaScRiPt:x) [e](/\\evil.example) [g](vbscript:x)\n\n![x](https://evil.example/a.png)\n\n![x](javascript:1)');
    expect(bad).not.toMatch(/<script|<img|<a |href=/);
    expect(bad).toContain("&lt;script&gt;");
    expect(html("[a](https://a.example/?q=1) [b](mailto:hi@example.com) [c](#part)").match(/href="[^"]+"/g)).toEqual(['href="https://a.example/?q=1"', 'href="mailto:hi@example.com"', 'href="#part"']);
  });
  it("shows a link to a post that isn't out yet as plain words", () => {
    const md = "See [this](/blog/next), [that](https://weposted.app/blog/next#x) and [the blog](/blog).";
    expect(html(md, [])).toBe('<p>See <span>this</span>, <span>that</span> and <a href="/blog">the blog</a>.</p>');
    expect(html(md, ["next"]).match(/<a /g)).toHaveLength(3);
  });
  it("knows the parts, the length and how it begins", () => {
    const blocks = parse("## Key takeaways\n\n- a\n- b\n\nThen text.\n\n## Part\n\n## Part");
    const { top, rest } = takeaways(blocks);
    expect([top.length, rest.length]).toEqual([1, 3]);
    expect([...anchors(blocks).values()]).toEqual(["key-takeaways", "part", "part-2"]);
    expect(takeaways(parse("Hi\n\n## Key takeaways")).top).toEqual([]);
    expect([minutes("word ".repeat(700)), minutes("")]).toEqual([3, 1]);
    expect(opening("## No\n\nA **bold** [start](/x) here.", 160)).toBe("A bold start here.");
    expect(opening("word ".repeat(80), 30).length).toBeLessThanOrEqual(30);
    expect(plain("**a** ==pink:b== `c`")).toBe("a b c");
  });
});

describe("what someone pastes", () => {
  it("keeps headings, nested lists, links and tables from Google Docs, and drops the rest", () => {
    const docs = `<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><h1 dir="ltr" style="line-height:1.38"><span style="font-size:20pt;font-family:Arial;font-weight:400">Big title</span></h1><p dir="ltr"><span style="font-weight:400;color:#ff0000">Some </span><span style="font-weight:700">bold</span><span style="font-weight:400"> and </span><span style="font-style:italic;font-weight:400">slanted</span><span style="font-weight:400"> text with </span><a href="https://example.com/a_b" style="text-decoration:none"><span style="font-weight:400;color:#1155cc;text-decoration:underline">a link</span></a><span>.</span></p><ul style="margin:0"><li dir="ltr" aria-level="1"><p role="presentation"><span style="font-weight:400">One</span></p></li><ul><li aria-level="2"><p><span>Inner</span></p></li></ul><li><p><span>Two</span></p></li></ul><br><div><table><colgroup><col></colgroup><tbody><tr><td><p><span style="font-weight:700">Name</span></p></td><td><p><span>Price</span></p></td></tr><tr><td><p>A|B</p></td><td><p>$5</p></td></tr></tbody></table></div><p><span><img src="https://lh7.example/x.png"></span></p></b><script>alert(1)</script>`;
    expect(pasted(docs, "x")).toBe("## Big title\n\nSome **bold** and *slanted* text with [a link](https://example.com/a_b).\n\n- One\n    - Inner\n- Two\n\n| **Name** | Price |\n| --- | --- |\n| A\\|B | $5 |");
  });
  it("turns Word's pretend lists into real ones", () => {
    const li = (level: number, sign: string, t: string) => `<p class=MsoListParagraph style='margin-left:.5in;mso-list:l0 level${level} lfo1'><![if !supportLists]><span style='mso-list:Ignore'>${sign}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;</span></span><![endif]><span>${t}</span></p>`;
    const word = `<html xmlns:o="x"><head><style>p{color:red}</style></head><body><!--StartFragment--><h2>Plan<o:p></o:p></h2><p class=MsoNormal><b>Be</b> <i>brief</i>.<o:p></o:p></p>${li(1, "·", "First")}${li(2, "o", "Deeper")}${li(1, "·", "Second")}<p>After</p>${li(1, "1.", "Step")}${li(1, "2.", "Next")}<!--EndFragment--></body></html>`;
    expect(pasted(word, "x")).toBe("## Plan\n\n**Be** *brief*.\n\n- First\n    - Deeper\n- Second\n\nAfter\n\n1. Step\n1. Next");
    expect(html(pasted(word, "x"))).toContain("<ol><li>Step</li><li>Next</li></ol>");
  });
  it("reads chats, spreadsheets and plain words", () => {
    expect(pasted("", "## Title\n\n- **a**\n- b")).toBe("## Title\n\n- **a**\n- b");
    expect(pasted("", "Name\tPrice\nA\t$5")).toBe("| Name | Price |\n| --- | --- |\n| A | $5 |");
    expect(pasted('<table><tr><td>Name</td><td>Price</td></tr><tr><td>A</td><td>$5</td></tr></table>', "Name\tPrice\nA\t$5")).toBe("| Name | Price |\n| --- | --- |\n| A | $5 |");
    expect(pasted("", "One line.\n2 * 3 is_ok\n1. not a list?")).toContain("1. not a list?");
    expect(pasted('<h3>Why</h3><ol><li>a<ul><li>b</li></ul></li><li>c</li></ol><pre><code>x = 1</code></pre>', "x")).toBe("### Why\n\n1. a\n    - b\n2. c\n\n`x = 1`");
  });
  it("never lets code through", () => {
    let ran = false;
    (globalThis as { ran?: () => void }).ran = () => { ran = true; };
    const evil = `<p onclick="ran()">Hi<img src=x onerror="ran()"><svg onload="ran()"></svg></p><script>ran()</script><iframe srcdoc="<script>ran()</script>"></iframe><a href="javascript:ran()">press</a><style>*{display:none}</style>`;
    const md = pasted(evil, "x");
    expect(md).toBe("Hipress".replace("Hi", "Hi\n\n"));
    expect(html(md)).not.toMatch(/ran|script|<a/);
    expect(html(pasted("", "<script>ran()</script><img src=x onerror=ran()>"))).toMatch(/^<p>&lt;script/);
    expect(ran).toBe(false);
  });
});

it("writes back exactly what it showed", () => {
  const md = `## A *title*\n\nText with **bold**, *slanted*, ***both***, \`code\`, ==words== and ==blue:more **words**==.\n\n- a\n    - b\n        1. c\n- d\n\n> A quote with [a link](https://example.com).\n\n!> **Note**\n!>\n!> - one\n!> - two\n\n| A | B |\n| --- | --- |\n| 1 |   |\n\n![A \\*cat\\*](${PIC})\n\n---\n\n\\# not a heading\n\n1\\. not a list\n\nsnake\\_case`;
  expect(toMarkdown(page(html(md)))).toBe(md);
});
it("doesn't mix up neighbours", () => {
  expect(toMarkdown(page("<p><b>a</b><b>b</b> <b><i>c</i></b><i>d</i></p>"))).toMatch(/^\*\*ab \*\*\*c\*\*\*_d_$|^\*\*ab\*\* \*\*\*c\*\*\*_d_$/);
  expect(html(toMarkdown(page("<p>x<b> y </b>z</p>")))).toBe("<p>x <strong>y</strong> z</p>");
});
