// Turns the page someone writes on, or whatever they paste into it, into the text of a post (read back by markdown.tsx).
// Only what a post can hold survives. Fonts, colours and everything else are dropped, and their words stay.
import { mediaOf } from "@/core/blog-shared";
import { COLOURS, safeLink, type Colour } from "./markdown";

/** Colours no page uses. The browser paints with one, and it becomes a <mark> right after (rich-text.tsx). */
export const paint = (i: number) => `rgb(1, 1, ${i + 1})`;

const tagOf = (n: Node) => (n.nodeType === 1 ? (n as Element).tagName : "");
const kids = (n: Node) => [...n.childNodes];
const styleOf = (el: Element, name: string) => el.getAttribute("style")?.match(new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`, "i"))?.[1].trim().toLowerCase() ?? "";
const NEVER = /^(STYLE|SCRIPT|META|TITLE|LINK|TEMPLATE|NOSCRIPT|IFRAME|OBJECT|EMBED|SVG|BUTTON|INPUT|SELECT|TEXTAREA|HEAD)$/i;
const BLOCK = /^(P|DIV|H[1-6]|UL|OL|DL|BLOCKQUOTE|ASIDE|FIGURE|HR|SECTION|ARTICLE|MAIN|HEADER|FOOTER|TABLE|PRE|IMG)$/;
const tidy = (s: string) => s.replace(/[\s\u200b\ufeff]+/g, " ").trim();
/** Text that would read as formatting gets a backslash, so it stays as typed. */
const literal = (s: string) => s.replace(/[\\*_`[\]|=]/g, "\\$&");
/** The same for a paragraph that begins like a heading, a list or a quote. */
const guard = (s: string) => s.replace(/^(\d+)([.)]\s)/, "$1\\$2").replace(/^(?=#{1,6}\s|[-•]\s|>|!>|-{3})/, "\\");
/** Puts a mark around words, with the spaces left outside. */
const wrap = (s: string, open: string, end = open) => { const t = s.trim(); return t ? `${s.match(/^\s*/)![0]}${open}${t}${end}${s.match(/\s*$/)![0]}` : s; };

type On = { bold: boolean; italic: boolean; mark: Colour | null };
type Run = On & { text: string; raw?: boolean };
/** The words inside a block, each with the marks that apply to it. */
function runs(node: Node, on: On, out: Run[], stop?: RegExp) {
  for (const c of kids(node)) {
    if (c.nodeType === 3) { out.push({ ...on, text: (c.textContent ?? "").replace(/[\s\u200b\ufeff]+/g, (m) => (/[^\u200b\ufeff]/.test(m) ? " " : "")) }); continue; }
    const tag = tagOf(c);
    if (!tag || NEVER.test(tag) || stop?.test(tag)) continue;
    const el = c as Element;
    if (/ignore/.test(styleOf(el, "mso-list"))) continue; // the bullet Word draws as text
    if (tag === "BR") { out.push({ ...on, text: " " }); continue; }
    if (tag === "CODE" || tag === "KBD" || tag === "SAMP") { const t = tidy(el.textContent ?? "").replace(/`/g, ""); if (t) out.push({ ...on, text: `\`${t}\``, raw: true }); continue; }
    if (tag === "A") {
      const href = safeLink((el.getAttribute("href") ?? "").trim()), words = join(el, on, stop);
      out.push({ ...on, text: href && words.trim() ? wrap(words, "[", `](${href.replace(/[()\s]/g, (x) => `%${x.charCodeAt(0).toString(16)}`)})`) : words, raw: true });
      continue;
    }
    // Google Docs says bold and italic with styles, and puts a whole paste in a <b> that isn't bold.
    const weight = styleOf(el, "font-weight"), slant = styleOf(el, "font-style");
    const bold = weight ? /^(bold|bolder|[6-9]00)$/.test(weight) : on.bold || tag === "B" || tag === "STRONG";
    const italic = slant ? /italic|oblique/.test(slant) : on.italic || tag === "I" || tag === "EM";
    const hl = tag === "MARK" ? COLOURS.find((x) => x === el.getAttribute("data-hl")) : undefined;
    if (BLOCK.test(tag)) out.push({ ...on, text: " " }); // paragraphs inside one line, such as a table cell
    runs(el, { bold, italic, mark: hl ?? on.mark }, out, stop);
    if (BLOCK.test(tag)) out.push({ ...on, text: " " });
  }
}
/** Neighbours with the same marks become one, so "**a****b**" never happens. */
function join(node: Node, base: On, stop?: RegExp): string {
  const list: Run[] = [], one: Run[] = [];
  runs(node, base, list, stop);
  for (const r of list) {
    const last = one.at(-1), text = r.raw ? r.text : literal(r.text), blank = !text.trim();
    if (last && ((last.bold === r.bold && last.italic === r.italic && last.mark === r.mark) || blank)) last.text += text; else if (text) one.push({ ...r, text });
  }
  let done = "", lit = ""; // `lit`: highlighted words so far, which become one highlight however many marks are inside
  for (const [i, r] of one.entries()) {
    let t = r.text;
    // Inside a link the marks of the words around it are already there.
    const [b, it] = [r.bold && !base.bold, r.italic && !base.italic];
    if (b || it) t = wrap(t, b && it ? "***" : b ? "**" : (lit || done).endsWith("*") ? "_" : "*");
    if (!r.mark || r.mark === base.mark) { done += t; continue; }
    lit += t;
    if (one[i + 1]?.mark !== r.mark) { done += wrap(lit, `==${r.mark === "yellow" ? "" : `${r.mark}:`}`, "=="); lit = ""; }
  }
  return done;
}
const NONE: On = { bold: false, italic: false, mark: null };
/** One line of the page. A heading is bold already, so bold inside it means nothing. */
export const lineOf = (el: Node, heading = false) => tidy(join(el, heading ? { ...NONE, bold: true } : NONE));

function listOf(el: Element, depth: number, out: string[]) {
  const ordered = el.tagName === "OL", pad = "    ".repeat(depth);
  let n = Number(el.getAttribute("start")) || 1;
  for (const c of kids(el)) {
    const tag = tagOf(c);
    if (tag === "UL" || tag === "OL") { listOf(c as Element, out.length ? depth + 1 : depth, out); continue; } // Google Docs puts a deeper list beside the items
    if (tag !== "LI") continue;
    const text = tidy(join(c, NONE, /^(UL|OL)$/));
    if (text) out.push(`${pad}${ordered ? `${n++}.` : "-"} ${text}`);
    for (const deep of (c as Element).querySelectorAll("ul, ol")) if (deep.parentElement!.closest("li, ul, ol") === c) listOf(deep, text ? depth + 1 : depth, out);
  }
}

function tableOf(el: Element): string {
  const rows = [...el.querySelectorAll("tr")].filter((tr) => tr.closest("table") === el)
    .map((tr) => kids(tr).filter((c) => /^T[DH]$/.test(tagOf(c))).flatMap((c) => [lineOf(c, tagOf(c) === "TH"), ...Array<string>(Math.min(20, Math.max(0, (Number((c as Element).getAttribute("colspan")) || 1) - 1))).fill("")]));
  const width = Math.max(0, ...rows.map((r) => r.length));
  if (!rows.some((r) => r.some(Boolean))) return "";
  const line = (r: string[]) => `| ${Array.from({ length: width }, (_, j) => r[j] || " ").join(" | ")} |`;
  return [line(rows[0]), line(Array<string>(width).fill("---")), ...rows.slice(1).map(line)].join("\n");
}

function imageOf(el: Element): string {
  const img = el.tagName === "IMG" ? el : el.querySelector("img"), src = img?.getAttribute("src")?.split("?")[0] ?? "";
  if (!mediaOf(src)) return ""; // a picture from somewhere else could change or vanish later
  const caption = el.querySelector("figcaption");
  return `![${caption ? lineOf(caption) : literal(tidy(img!.getAttribute("alt") ?? ""))}](${src})`;
}

function blocksOf(root: Node, out: string[]) {
  let loose: Node[] = [], word: string[] = [];
  const flush = () => {
    if (loose.length) { const p = root.ownerDocument!.createElement("p"); loose.forEach((n) => p.append(n.cloneNode(true))); loose = []; const t = lineOf(p); if (t) out.push(guard(t)); }
  };
  const flushWord = () => { if (word.length) out.push(word.join("\n")); word = []; };
  for (const c of kids(root)) {
    const tag = tagOf(c), el = c as Element;
    if (tag && NEVER.test(tag)) continue;
    // Word sends a list as paragraphs that only look like one.
    const item = tag === "P" && styleOf(el, "mso-list").match(/level(\d)/);
    if (item) {
      flush();
      const sign = [...el.querySelectorAll("span")].find((s) => /ignore/.test(styleOf(s, "mso-list")))?.textContent?.trim() ?? "", text = lineOf(el);
      if (text) word.push(`${"    ".repeat(word.length ? Number(item[1]) - 1 : 0)}${/^\(?\w{1,4}[.)]$/.test(sign) ? "1." : "-"} ${text}`);
      continue;
    }
    if (c.nodeType === 3 && !(c.textContent ?? "").trim()) { if (loose.length) loose.push(c); continue; }
    flushWord();
    if (tag && !BLOCK.test(tag) && el.querySelector("p, div, h1, h2, h3, h4, h5, h6, ul, ol, table, blockquote, aside, figure, hr, pre, img")) { flush(); blocksOf(c, out); continue; } // a wrapper, such as the <b> around a Google Docs paste
    if (!BLOCK.test(tag)) { if (c.nodeType !== 8) loose.push(c); continue; }
    flush();
    const put = (md: string) => { if (md) out.push(md); };
    if (/^H[1-6]$/.test(tag)) { const t = lineOf(el, true); put(t && `${tag < "H3" ? "##" : "###"} ${t}`); }
    else if (tag === "UL" || tag === "OL") { const items: string[] = []; listOf(el, 0, items); put(items.join("\n")); }
    else if (tag === "BLOCKQUOTE") { const inner: string[] = []; if (el.querySelector("p, div")) for (const p of el.querySelectorAll("p, div")) { if (!p.querySelector("p, div")) inner.push(lineOf(p)); } else inner.push(lineOf(el)); inner.filter(Boolean).forEach((t) => put(`> ${t}`)); }
    else if (tag === "ASIDE") { const inner: string[] = []; blocksOf(el, inner); put(inner.join("\n\n").split("\n").map((l) => `!> ${l}`.trimEnd()).join("\n")); }
    else if (tag === "HR") put("---");
    else if (tag === "FIGURE" && !el.querySelector("table")) put(imageOf(el));
    else if (tag === "IMG") put(imageOf(el));
    else if (tag === "TABLE") put(tableOf(el));
    else if (tag === "PRE") for (const l of (el.textContent ?? "").split("\n")) { const t = tidy(l).replace(/`/g, ""); put(t && `\`${t}\``); }
    else if (el.querySelector("p, div, h1, h2, h3, h4, h5, h6, ul, ol, table, blockquote, aside, figure, hr, pre, img")) blocksOf(el, out);
    else { const t = lineOf(el); put(t && guard(t)); }
  }
  flush();
  flushWord();
}

export function toMarkdown(root: Node): string {
  const out: string[] = [];
  blocksOf(root, out);
  return out.join("\n\n");
}

/** What was pasted, as the text of a post. `Parser` reads the page without running or loading anything in it. */
export function pasted(html: string, text: string, Parser: typeof DOMParser = DOMParser): string {
  const page = html.trim() ? new Parser().parseFromString(html, "text/html") : null;
  const plain = text.replace(/\r\n?/g, "\n").trim();
  if (plain && !page?.querySelector("table")) {
    const table = cellsOf(plain);
    if (table) return table;
    // The Copy button of an AI chat gives the marks themselves.
    if (!page && /^(#{1,6} |[-*] |\d+[.)] |> |\|.*\|\s*$)|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\(https?:/m.test(plain)) return plain;
  }
  const md = page ? toMarkdown(page.body) : "";
  return md.trim() ? md : plain.split(/\n+/).map((l) => guard(literal(tidy(l)))).filter(Boolean).join("\n\n");
}

/** Cells copied from a spreadsheet, as a table. Null when the text isn't one. */
function cellsOf(text: string): string | null {
  const rows = text.split("\n").filter((l) => l.trim()).map((l) => l.split("\t").map((c) => literal(tidy(c))));
  const width = rows[0]?.length ?? 0;
  if (rows.length < 2 || width < 2 || rows.some((r) => r.length !== width)) return null;
  const line = (r: string[]) => `| ${r.map((c) => c || " ").join(" | ")} |`;
  return [line(rows[0]), line(Array<string>(width).fill("---")), ...rows.slice(1).map(line)].join("\n");
}
