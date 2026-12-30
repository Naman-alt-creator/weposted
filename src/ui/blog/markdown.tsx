// Reads the text of a blog post. It knows what the writing screen can make and nothing more: headings, paragraphs, lists, quotes, pictures,
// tables, a line, bold, italic, links, code, highlights (==words== or ==green:words==) and the highlight box (lines that start with "!> ").
// It builds React elements and never HTML, so nothing in a post can run as code, and links lead only to the web, an email address or this site.
import type { ReactNode } from "react";
import { mediaOf, slugify } from "@/core/blog-shared";
import { SITE } from "@/core/site-address";

export const COLOURS = ["yellow", "green", "blue", "pink", "purple"] as const;
export type Colour = (typeof COLOURS)[number];

export type Item = { text: string; lists: List[] };
export type List = { kind: "list"; ordered: boolean; start: number; items: Item[] };
export type Block = { kind: "p" | "quote"; text: string } | { kind: "h"; level: 2 | 3; text: string } | List | { kind: "table"; head: string[]; rows: string[][] }
  | { kind: "image"; src: string; caption: string } | { kind: "box"; blocks: Block[] } | { kind: "line" };

/** Links that are allowed. Anything else, such as javascript:, stays plain words. */
export const safeLink = (href: string) => (/^(https?:\/\/[^\s/]|mailto:[^\s@]+@|\/(?![/\\])|#)/i.test(href) ? href : null);

// ---------- Blocks ----------

const cells = (row: string) => row.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "").split(/(?<!\\)\|/).map((c) => c.trim());
const isRule = (row: string | undefined) => Boolean(row?.includes("-")) && cells(row!).every((c) => /^:?-+:?$/.test(c));
const ITEM = /^(\s*)(?:[-*•]|(\d{1,9})[.)])\s+(.*)$/;

export function parse(md: string): Block[] {
  const lines = md.replace(/\r\n?/g, "\n").replace(/\t/g, "    ").split("\n"), out: Block[] = [];
  let i = 0;
  const starts = (t: string) => /^(#{1,6}\s|>|!>|\||!\[[^\]]*\]\(\S+\)$|(-{3,}|\*{3,})$)/.test(t) || ITEM.test(t);
  while (i < lines.length) {
    const t = lines[i].trim();
    if (!t) { i++; continue; }
    const h = t.match(/^(#{1,6})\s+(.*?)\s*#*$/), img = t.match(/^!\[((?:\\.|[^\]])*)\]\((\S+)\)$/);
    if (h) { if (h[2]) out.push({ kind: "h", level: h[1].length < 3 ? 2 : 3, text: h[2] }); i++; }
    else if (/^(-{3,}|\*{3,})$/.test(t)) { out.push({ kind: "line" }); i++; }
    else if (img) { if (mediaOf(img[2])) out.push({ kind: "image", src: img[2], caption: img[1] }); i++; }
    else if (t.startsWith("!>")) {
      const inside: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("!>")) inside.push(lines[i++].trim().slice(2).replace(/^ /, ""));
      const blocks = parse(inside.join("\n")).filter((b) => b.kind !== "box");
      if (blocks.length) out.push({ kind: "box", blocks });
    } else if (t.startsWith(">")) {
      const inside: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) inside.push(lines[i++].trim().slice(1).trim());
      for (const part of inside.join("\n").split(/\n{2,}/)) if (part.trim()) out.push({ kind: "quote", text: part.trim().replace(/\n/g, " ") });
    } else if (t.startsWith("|")) {
      const rows: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) rows.push(lines[i++]);
      const headed = isRule(rows[1]), all = (headed ? [rows[0], ...rows.slice(2)] : rows).map(cells), width = Math.max(...all.map((r) => r.length));
      const [head, ...body] = all.map((r) => Array.from({ length: width }, (_, j) => r[j] ?? ""));
      out.push({ kind: "table", head, rows: body });
    } else if (ITEM.test(lines[i])) {
      // Each open list, with how far its items are set in. A blank line between two items doesn't end a list.
      const open: { indent: number; list: List }[] = [];
      for (; i < lines.length; i++) {
        if (!lines[i].trim()) { if (lines[i + 1] !== undefined && ITEM.test(lines[i + 1])) continue; break; }
        const m = lines[i].match(ITEM);
        if (!m) { const last = open.at(-1)!.list.items.at(-1)!; if (starts(lines[i].trim())) break; last.text += ` ${lines[i].trim()}`; continue; }
        const indent = m[1].length, ordered = m[2] !== undefined, item: Item = { text: m[3].trim(), lists: [] };
        while (open.length > 1 && indent < open.at(-1)!.indent) open.pop();
        const top = open.at(-1);
        if (top && indent >= top.indent + 2) { const list: List = { kind: "list", ordered, start: Number(m[2] ?? 1), items: [item] }; top.list.items.at(-1)!.lists.push(list); open.push({ indent, list }); }
        else if (top && top.list.ordered === ordered) top.list.items.push(item);
        else {
          const list: List = { kind: "list", ordered, start: Number(m[2] ?? 1), items: [item] }, parent = open.at(-2)?.list.items.at(-1);
          open.pop();
          if (parent) parent.lists.push(list); else out.push(list);
          open.push({ indent, list });
        }
      }
    } else {
      const para: string[] = [];
      while (i < lines.length && lines[i].trim() && (!para.length || !starts(lines[i].trim()))) para.push(lines[i++].trim());
      out.push({ kind: "p", text: para.join(" ") });
    }
  }
  return out;
}

// ---------- Words inside a block ----------

type Mark = "***" | "**" | "*" | "_" | "==";
/** Where `mark` closes, or -1. Skips escaped characters, code and links on the way. */
function close(t: string, from: number, mark: Mark): number {
  for (let j = from; j < t.length; j++) {
    if (t[j] === "\\") { j++; continue; }
    if (t[j] === "`") { const e = t.indexOf("`", j + 1); if (e > 0) j = e; continue; }
    if (!t.startsWith(mark, j)) { if (mark === "*" || t[j] !== "*") continue; while (t[j + 1] === "*") j++; continue; }
    if (mark === "**" && t.startsWith("***", j) && t[j + 3] !== "*") return j + 1; // the inner * closes first
    if (mark === "*" && t[j + 1] === "*") { if (t[j + 2] === "*") return j; const e = close(t, j + 2, "**"); if (e < 0) return -1; j = e + 1; continue; }
    if (mark === "_" && /\w/.test(t[j + 1] ?? "")) continue; // snake_case
    return j;
  }
  return -1;
}
/** The end of [words](address), or null. */
function linkAt(t: string, i: number): { words: string; href: string; end: number } | null {
  let depth = 0;
  for (let j = i; j < t.length; j++) {
    if (t[j] === "\\") { j++; continue; }
    if (t[j] === "[") depth++;
    if (t[j] === "]" && !--depth) { const m = t.slice(j + 1).match(/^\(\s*(\S*?)(?:\s+"[^"]*")?\s*\)/); return m && { words: t.slice(i + 1, j), href: m[1], end: j + 1 + m[0].length }; }
  }
  return null;
}

/** The post a link leads to, if it's one of ours. */
const postIn = (href: string) => href.replace(new RegExp(`^${SITE}(?=/)`, "i"), "").match(/^\/blog\/([a-z0-9-]+)\/?(?:[?#].*)?$/i)?.[1].toLowerCase();

type Visit<T> = { text: (s: string) => T; code: (s: string) => T; mark: (kind: "strong" | "em" | "strongem", inner: T[]) => T; highlight: (colour: Colour, inner: T[]) => T; link: (href: string, inner: T[]) => T };
function inline<T>(t: string, v: Visit<T>): T[] {
  const out: T[] = [];
  let words = "", i = 0;
  const flush = () => { if (words) out.push(v.text(words)); words = ""; };
  while (i < t.length) {
    const c = t[i];
    if (c === "\\" && /[!-/:-@[-`{-~]/.test(t[i + 1] ?? "")) { words += t[i + 1]; i += 2; continue; }
    if (c === "`") { const e = t.indexOf("`", i + 1); if (e > i + 1) { flush(); out.push(v.code(t.slice(i + 1, e))); i = e + 1; continue; } }
    if (c === "[" || (c === "!" && t[i + 1] === "[")) {
      const l = linkAt(t, c === "!" ? i + 1 : i);
      if (l) { flush(); const inner = inline(l.words, v), href = c === "[" && safeLink(l.href); if (href) out.push(v.link(href, inner)); else out.push(...inner); i = l.end; continue; }
    }
    const m = (["***", "**", "==", "*", "_"] as Mark[]).find((x) => t.startsWith(x, i));
    if (m && /\S/.test(t[i + m.length] ?? "") && !(m === "_" && /\w/.test(t[i - 1] ?? ""))) {
      const e = close(t, i + m.length, m);
      if (e > i + m.length && /\S/.test(t[e - 1])) {
        flush();
        let inner = t.slice(i + m.length, e);
        if (m === "==") { const colour = inner.match(/^([a-z]+):/)?.[1]; const known = COLOURS.find((x) => x === colour); if (known) inner = inner.slice(known.length + 1); out.push(v.highlight(known ?? "yellow", inline(inner, v))); }
        else out.push(v.mark(m === "***" ? "strongem" : m === "**" ? "strong" : "em", inline(inner, v)));
        i = e + m.length;
        continue;
      }
    }
    words += c;
    i++;
  }
  flush();
  return out;
}

/** Only the words, without any formatting. */
export const plain = (text: string): string => inline<string>(text, { text: (s) => s, code: (s) => s, mark: (_, x) => x.join(""), highlight: (_, x) => x.join(""), link: (_, x) => x.join("") }).join("");
const wordsOf = (blocks: Block[]): string[] => blocks.flatMap((b) =>
  b.kind === "list" ? b.items.flatMap((x) => [plain(x.text), ...wordsOf(x.lists)]) : b.kind === "table" ? [b.head, ...b.rows].flat().map(plain) : b.kind === "box" ? wordsOf(b.blocks) : b.kind === "image" ? [plain(b.caption)] : b.kind === "line" ? [] : [plain(b.text)]);
/** The summary for search results when the author wrote none: how the post begins. */
export function opening(md: string, max: number): string {
  const text = parse(md).filter((b) => b.kind === "p").map((b) => plain((b as { text: string }).text)).join(" ").replace(/\s+/g, " ").trim();
  return text.length <= max ? text : `${text.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}
/** At about 230 words a minute. */
export const minutes = (md: string) => Math.max(1, Math.round(wordsOf(parse(md)).join(" ").split(/\s+/).filter(Boolean).length / 230));

/** An address for each heading, for the contents list. Two headings with the same words get different ones. */
export function anchors(blocks: Block[]): Map<Block, string> {
  const seen = new Map<string, number>();
  return new Map(blocks.filter((b) => b.kind === "h").map((b) => {
    const id = slugify(plain((b as { text: string }).text)) || "part", n = (seen.get(id) ?? 0) + 1;
    seen.set(id, n);
    return [b, n > 1 ? `${id}-${n}` : id];
  }));
}

/** A post that begins with a "Key takeaways" heading: that part, and the rest. The part ends at the next heading, or after its list. */
export function takeaways(blocks: Block[]): { top: Block[]; rest: Block[] } {
  const [first] = blocks;
  if (first?.kind !== "h" || !/^key takeaways:?$/i.test(plain(first.text).trim())) return { top: [], rest: blocks };
  let end = 1, listed = false;
  for (; end < blocks.length; end++) { const b = blocks[end]; if (b.kind === "h" || (listed && b.kind !== "list")) break; if (b.kind === "list") listed = true; }
  return { top: blocks.slice(1, end), rest: blocks.slice(end) };
}

// ---------- On the page ----------

/** `live`: the posts people can read. A link to any other post stays plain words until that post is out. Left out, every link shows (the writing screen). */
type Look = { live?: ReadonlySet<string>; eager?: boolean };

function Words({ text, live }: { text: string } & Look) {
  let n = 0;
  return <>{inline<ReactNode>(text, {
    text: (s) => s, code: (s) => <code key={n++}>{s}</code>,
    mark: (kind, x) => (kind === "strongem" ? <strong key={n++}><em>{x}</em></strong> : kind === "strong" ? <strong key={n++}>{x}</strong> : <em key={n++}>{x}</em>),
    highlight: (colour, x) => <mark key={n++} data-hl={colour}>{x}</mark>,
    link: (href, x) => {
      const post = postIn(href);
      if (post && live && !live.has(post)) return <span key={n++}>{x}</span>;
      const away = /^https?:/i.test(href) && !href.toLowerCase().startsWith(SITE);
      return <a key={n++} href={href} {...(away ? { target: "_blank", rel: "noopener" } : {})}>{x}</a>;
    },
  })}</>;
}

/** Sent in three widths, so a phone doesn't load a picture made for a wide screen. */
export function Picture({ src, alt, sizes, eager }: { src: string; alt: string; sizes: string; eager?: boolean }) {
  const m = mediaOf(src);
  return m && <img src={src} srcSet={[640, 1200, 2000].map((w) => `${src}?w=${w} ${w}w`).join(", ")} sizes={sizes} width={m.width} height={m.height} alt={alt} {...(eager ? { fetchPriority: "high" as const } : { loading: "lazy" as const })} />;
}

function ListOf({ list, live }: { list: List } & Look) {
  const items = list.items.map((x, i) => <li key={i}><Words text={x.text} live={live} />{x.lists.map((l, j) => <ListOf key={j} list={l} live={live} />)}</li>);
  return list.ordered ? <ol start={list.start === 1 ? undefined : list.start}>{items}</ol> : <ul>{items}</ul>;
}

export function Blocks({ blocks, ids, live }: { blocks: Block[]; ids?: Map<Block, string> } & Look) {
  return <>{blocks.map((b, i) => {
    switch (b.kind) {
      case "h": { const H = b.level === 2 ? "h2" : "h3"; return <H key={i} id={ids?.get(b)}><Words text={b.text} live={live} /></H>; }
      case "p": return <p key={i}><Words text={b.text} live={live} /></p>;
      case "quote": return <blockquote key={i}><Words text={b.text} live={live} /></blockquote>;
      case "list": return <ListOf key={i} list={b} live={live} />;
      case "line": return <hr key={i} />;
      case "image": return <figure key={i}><Picture src={b.src} alt={plain(b.caption)} sizes="(max-width: 760px) 100vw, 720px" />{b.caption && <figcaption><Words text={b.caption} live={live} /></figcaption>}</figure>;
      case "box": return <aside key={i}><Blocks blocks={b.blocks} live={live} /></aside>;
      case "table": return <div key={i} data-table="" tabIndex={0} role="region" aria-label="Table"><table><thead><tr>{b.head.map((c, j) => <th key={j}><Words text={c} live={live} /></th>)}</tr></thead><tbody>{b.rows.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k}><Words text={c} live={live} /></td>)}</tr>)}</tbody></table></div>;
    }
  })}</>;
}
