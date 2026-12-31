// Many small sites are an almost empty page that a script fills in. Their words are still in that script, as the text between tags.

/** The site's own scripts, in the order the page loads them. */
export function scriptsOf(html: string, home: string, max = 3): string[] {
  const at = new URL(home), found: string[] = [];
  for (const [tag] of html.matchAll(/<(?:script|link)\b[^>]*>/gi)) {
    if (/^<link/i.test(tag) && !/\brel=["']?modulepreload/i.test(tag)) continue;
    const src = tag.match(/\b(?:src|href)=["']([^"']+)/i)?.[1];
    if (!src) continue;
    try { const url = new URL(src, at); if (url.origin === at.origin && !found.includes(url.href)) found.push(url.href); } catch { /* not an address */ }
  }
  return found.slice(0, max);
}

const LITERAL = String.raw`"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|` + "`(?:[^`\\\\$]|\\\\.)*`";
/** What a page builder writes text as: children:"Hello", title:"Hello", or a list of them. */
const TEXT = new RegExp(String.raw`\b(?:children|title|subtitle|headline|heading|description|desc|text|body|content|question|answer|q|a|label|quote)\s*:\s*(\[\s*)?(${LITERAL})`, "g");
const plain = (s: string) => s.slice(1, -1).replace(/\\u\{?([0-9a-f]{4,6})\}?/gi, (_, n) => String.fromCodePoint(Math.min(parseInt(n, 16), 0x10ffff))).replace(/\\n/g, " ").replace(/\\(.)/g, "$1").replace(/\s+/g, " ").trim();

/** Sentences and headings in a script. Leaves out code, class names, addresses and the messages of the libraries inside it. */
export function scriptText(js: string, max = 9000): string {
  const lines = new Set<string>();
  let left = max;
  for (const [, , raw] of js.matchAll(TEXT)) {
    const s = plain(raw);
    if (s.length < 12 || s.length > 1200 || !/\p{L}{2,}\s+\S*\p{L}{2,}/u.test(s) || /[{}<>=;|]|https?:|\b\w+\(|^[a-z]+(-[a-z0-9]+)+(\s|$)|^[MmLl][\d.\s-]/.test(s)) continue;
    // Class names are small words with dashes: "flex items-center gap-4".
    if (s.split(" ").filter((w) => /^-?[a-z0-9:[\].\/]+(-[a-z0-9[\].\/%#]+)+$/.test(w)).length > s.split(" ").length / 3) continue;
    if (lines.has(s)) continue;
    if (s.length > left) break;
    lines.add(s); left -= s.length + 1;
  }
  return [...lines].join("\n");
}
