// What the free tools on /tools do. Plain functions without a server behind them, so they run in the visitor's browser and can be tested.
import { decide } from "./robots";

// ---------- links for campaigns ----------
export const UTM = ["source", "medium", "campaign", "term", "content", "id"] as const;
export type Utm = Partial<Record<(typeof UTM)[number], string>>;

/** A web address as people type it, or null. Adds https:// when it is missing. */
export function address(input: string): URL | null {
  const raw = input.trim();
  if (!raw || /\s/.test(raw)) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
    return /^https?:$/.test(url.protocol) && /^[^.].*\.[^.]{2,}$/.test(url.hostname) ? url : null;
  } catch { return null; }
}

/** Analytics reads "LinkedIn" and "linkedin" as two different sources, so names are written one way. */
export const tidy = (value: string) => value.trim().toLowerCase().replace(/\s+/g, "_");

/** The same address with the utm values set. Keeps everything else in it, and replaces utm values it already had. */
export function utmLink(page: string, utm: Utm, tidied = true): string | null {
  const url = address(page);
  if (!url) return null;
  for (const key of UTM) {
    const value = tidied ? tidy(utm[key] ?? "") : (utm[key] ?? "").trim();
    if (value) url.searchParams.set(`utm_${key}`, value); else url.searchParams.delete(`utm_${key}`);
  }
  return url.toString();
}

/** The group Google Analytics puts such a visit in, where its own rules are clear. support.google.com/analytics/answer/9756891 */
export function channelGroup({ source = "", medium = "" }: Utm): string | null {
  const s = source.trim().toLowerCase(), m = medium.trim().toLowerCase(), mail = /^e[-_ ]?mail$/;
  if (mail.test(s) || mail.test(m)) return "Email";
  if (/^(social|social-network|social-media|sm|social network|social media)$/.test(m)) return "Organic Social";
  if (/^(facebook|instagram|linkedin|reddit|twitter|x)$/.test(s) && /^(.*cp.*|ppc|retargeting|paid.*)$/.test(m)) return "Paid Social";
  return null;
}

// ---------- letters that look bold ----------
const A = 65, a = 97, ZERO = 48;
/** Where each alphabet starts in Unicode: capitals, small letters and, for some, digits. */
const ALPHABETS = { bold: [0x1d5d4, 0x1d5ee, 0x1d7ec], italic: [0x1d608, 0x1d622, 0], boldItalic: [0x1d63c, 0x1d656, 0], serif: [0x1d400, 0x1d41a, 0x1d7ce], mono: [0x1d670, 0x1d68a, 0x1d7f6] } as const;
const MARKS = { strike: "\u0336", underline: "\u0332" } as const;
export type Style = keyof typeof ALPHABETS | keyof typeof MARKS;

/** The same words in ordinary letters. */
export const plain = (text: string) => [...text.replace(/[\u0336\u0332]/g, "")].map((ch) => {
  const c = ch.codePointAt(0)!;
  for (const [upper, lower, digit] of Object.values(ALPHABETS)) {
    if (c >= upper && c < upper + 26) return String.fromCharCode(A + c - upper);
    if (c >= lower && c < lower + 26) return String.fromCharCode(a + c - lower);
    if (digit && c >= digit && c < digit + 10) return String.fromCharCode(ZERO + c - digit);
  }
  return ch;
}).join("").normalize("NFC");

/** Only A to Z and digits have such letters. Everything else stays as it is, and links, @names and #tags stay whole so they keep working. */
export function styled(text: string, style: Style): string {
  return text.split(/(https?:\/\/\S+|[@#][\p{L}\p{N}_]+)/u).map((part, i) => {
    if (i % 2) return part;
    if (style in MARKS) return [...part].map((ch) => (/\s/.test(ch) || /\p{M}/u.test(ch) ? ch : ch + MARKS[style as keyof typeof MARKS])).join("");
    const [upper, lower, digit] = ALPHABETS[style as keyof typeof ALPHABETS];
    return [...plain(part).normalize("NFD")].map((ch) => {
      const c = ch.codePointAt(0)!;
      return c >= A && c < A + 26 ? String.fromCodePoint(upper + c - A) : c >= a && c < a + 26 ? String.fromCodePoint(lower + c - a) : digit && c >= ZERO && c < ZERO + 10 ? String.fromCodePoint(digit + c - ZERO) : ch;
    }).join("").normalize("NFC");
  }).join("");
}

const BULLET = /^(?:[•◦▪→✓-]|\d+[.)])\s+/;
/** Every line that says something gets a bullet or a number, or loses the one it had. */
export function listed(text: string, kind: "bullets" | "numbers"): string {
  const lines = text.split("\n"), has = (l: string) => (kind === "bullets" ? /^•\s/ : /^\d+[.)]\s/).test(l), full = lines.filter((l) => l.trim());
  const off = full.length > 0 && full.every(has);
  let n = 0;
  return lines.map((l) => (!l.trim() ? l : off ? l.replace(BULLET, "") : `${kind === "bullets" ? "•" : `${++n}.`} ${l.replace(BULLET, "")}`)).join("\n");
}

// ---------- threads ----------
const graphemes = (t: string) => [...new Intl.Segmenter("en", { granularity: "grapheme" }).segment(t)].map((s) => s.segment);

/** One long text as posts that each fit: cut between sentences, then between words, and inside a word only when nothing else works. */
export function splitThread(text: string, measure: (t: string) => number, limit: number, numbered: boolean): string[] {
  const pack = (room: number) => {
    const out: string[] = [];
    let now = "";
    const add = (piece: string, finer: ((p: string) => string[]) | null, next: ((p: string) => string[]) | null) => {
      if (measure((now + piece).trim()) <= room) { now += piece; return; }
      if (now.trim()) { out.push(now.trim()); now = ""; }
      if (measure(piece.trim()) <= room || !finer) { now = piece.trimStart(); return; }
      for (const p of finer(piece)) add(p, next, null);
    };
    for (const sentence of text.trim().split(/(?<=[.!?…]["”’)]*\s+)(?=\S)|(?<=\n)(?=\S)/u)) add(sentence, (p) => p.split(/(?<=\s)(?=\S)/u), graphemes);
    if (now.trim()) out.push(now.trim());
    return out;
  };
  const whole = text.trim();
  if (!whole) return [];
  if (measure(whole) <= limit) return [whole];
  if (!numbered) return pack(limit);
  // " 3/12" takes room too, and how much depends on how many posts there are.
  for (let digits = 1; ; digits++) {
    const posts = pack(limit - 2 * digits - 2);
    if (posts.length < 10 ** digits || digits > 4) return posts.map((p, i) => `${p} ${i + 1}/${posts.length}`);
  }
}

// ---------- engagement rate ----------
export type Counts = { reactions: number; comments: number; shares: number; saves: number; followers: number; views: number; posts: number };
/** Out of a hundred followers or views, how many did something, for one post. Null when a number that is needed is missing. */
export function engagement(c: Counts) {
  const all = c.reactions + c.comments + c.shares + c.saves, posts = Math.max(1, c.posts);
  return { all, perPost: all / posts, byFollowers: c.followers > 0 ? (all / posts / c.followers) * 100 : null, byViews: c.views > 0 ? (all / c.views) * 100 : null };
}
export const percent = (n: number) => `${n.toLocaleString("en-US", { maximumFractionDigits: n < 1 ? 3 : 2 })}%`;

// ---------- structured data ----------
export type Field = { id: string; label: string; hint?: string; many?: boolean; /** Google asks for it before it shows a result. */ must?: boolean };
type Kind = { id: string; name: string; what: string; fields: Field[]; make: (v: Record<string, string>) => object };
const rows = (text = "") => text.split("\n").map((l) => l.trim()).filter(Boolean);
const pair = (line: string) => { const at = line.indexOf("|"); return at < 0 ? [line, ""] : [line.slice(0, at).trim(), line.slice(at + 1).trim()]; };
/** Leaves out everything that wasn't filled in, so nothing empty ends up on someone's page. */
const full = (o: object): object => Object.fromEntries(Object.entries(o).flatMap(([k, v]) => {
  const x = v && typeof v === "object" && !Array.isArray(v) ? full(v) : v;
  return x === undefined || x === "" || (Array.isArray(x) && !x.length) || (x && typeof x === "object" && !Array.isArray(x) && Object.keys(x).every((n) => n === "@type")) ? [] : [[k, x]];
}));
const NAME = { id: "name", label: "Name" }, URL_ = { id: "url", label: "Web address", hint: "https://example.com" }, ABOUT = { id: "description", label: "Short description", many: true }, IMAGE = { id: "image", label: "Picture address", hint: "https://example.com/picture.png" };

export const SCHEMAS: Kind[] = [
  { id: "organization", name: "Organization", what: "For your home page. It connects your name, logo and profiles. Google requires none of the fields, so give the ones that are true.",
    fields: [NAME, URL_, { id: "logo", label: "Logo address", hint: "https://example.com/logo.png" }, ABOUT, { id: "email", label: "Contact email" }, { id: "sameAs", label: "Your profiles, one per line", hint: "https://www.linkedin.com/company/example", many: true }],
    make: (v) => ({ "@type": "Organization", name: v.name, url: v.url, logo: v.logo, description: v.description, email: v.email, sameAs: rows(v.sameAs) }) },
  { id: "software", name: "Software app", what: "For the page of an app. Google shows a special result only with a price and a real rating or review. Without one it still says what the app is.",
    fields: [{ ...NAME, must: true }, URL_, ABOUT, { id: "category", label: "Category", hint: "BusinessApplication" }, { id: "os", label: "Runs on", hint: "Web" }, { id: "price", label: "Price, 0 if it’s free", hint: "0", must: true }, { id: "currency", label: "Currency", hint: "USD" }],
    make: (v) => ({ "@type": "SoftwareApplication", name: v.name, url: v.url, description: v.description, applicationCategory: v.category, operatingSystem: v.os, offers: v.price ? { "@type": "Offer", price: v.price, priceCurrency: v.currency || "USD" } : undefined }) },
  { id: "article", name: "Article", what: "For a blog post or news story. Google requires none of the fields, but the title, picture, dates and author help it show the right ones.",
    fields: [{ id: "headline", label: "Title" }, URL_, IMAGE, { id: "author", label: "Author" }, { id: "authorUrl", label: "Page about the author" }, { id: "published", label: "Published on", hint: "2027-01-02" }, { id: "modified", label: "Last changed on", hint: "2027-01-02" }],
    make: (v) => ({ "@type": "Article", headline: v.headline, mainEntityOfPage: v.url, image: v.image, author: v.author ? { "@type": "Person", name: v.author, url: v.authorUrl } : undefined, datePublished: v.published, dateModified: v.modified }) },
  { id: "product", name: "Product", what: "For a page that sells one product. Google needs the name and a price, or real reviews.",
    fields: [{ ...NAME, must: true }, URL_, IMAGE, ABOUT, { id: "brand", label: "Brand" }, { id: "price", label: "Price", hint: "29.00", must: true }, { id: "currency", label: "Currency", hint: "USD" }],
    make: (v) => ({ "@type": "Product", name: v.name, url: v.url, image: v.image, description: v.description, brand: v.brand ? { "@type": "Brand", name: v.brand } : undefined, offers: v.price ? { "@type": "Offer", price: v.price, priceCurrency: v.currency || "USD" } : undefined }) },
  { id: "breadcrumb", name: "Breadcrumbs", what: "For a page inside a section. Google can show the trail instead of the plain address.",
    fields: [{ id: "trail", label: "The trail, one page per line: name | address", hint: "Home | https://example.com/\nBlog | https://example.com/blog", many: true, must: true }],
    make: (v) => ({ "@type": "BreadcrumbList", itemListElement: rows(v.trail).map((l, i) => { const [name, item] = pair(l); return full({ "@type": "ListItem", position: i + 1, name, item }); }) }) },
  { id: "faq", name: "Questions", what: "For a page with questions and answers on it. Google stopped showing these as a special result in May 2026. Other readers can still use them.",
    fields: [{ id: "list", label: "One per line: question | answer", hint: "Is it free? | Yes, for one person.", many: true, must: true }],
    make: (v) => ({ "@type": "FAQPage", mainEntity: rows(v.list).map((l) => { const [name, text] = pair(l); return full({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text } }); }) }) },
];
/** "<" is written as a code, so text with a tag in it can't end the script early. */
export const schemaCode = (kind: Kind, v: Record<string, string>) => `<script type="application/ld+json">\n${JSON.stringify({ "@context": "https://schema.org", ...full(kind.make(Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x.trim()])))) }, null, 2).replace(/</g, "\\u003c")}\n</script>`;

// ---------- share tags ----------
export type Share = { title: string; description: string; url: string; image: string; site?: string };
const safe = (s: string) => s.trim().replace(/\s+/g, " ").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export function shareTags(x: Share): string {
  const tag = (name: string, value: string | undefined, by = "property") => (value?.trim() ? [`<meta ${by}="${name}" content="${safe(value)}">`] : []);
  return [...(x.title.trim() ? [`<title>${safe(x.title)}</title>`] : []), ...tag("description", x.description, "name"), ...tag("og:type", "website"), ...tag("og:site_name", x.site), ...tag("og:title", x.title), ...tag("og:description", x.description), ...tag("og:url", x.url), ...tag("og:image", x.image), ...tag("twitter:card", x.image.trim() ? "summary_large_image" : "summary", "name")].join("\n");
}

export type PageTags = { url: string; title: string; description: string; og: Record<"title" | "description" | "image" | "url" | "site_name", string>; card: string; /** As it stands in the page, before it was made into a full address. */ rawImage: string };
export type Finding = { level: "fix" | "improve" | "good"; text: string };
/** What a page's tags get right and wrong for a shared link. The size comes from the browser, which has to load the picture to know it. */
export function judgeTags(p: PageTags, size: { width: number; height: number } | "broken" | null): Finding[] {
  const out: Finding[] = [], say = (level: Finding["level"], text: string) => out.push({ level, text });
  if (!p.og.image) say("fix", "There is no og:image, so the link shows without a picture.");
  else {
    if (!/^https?:\/\//i.test(p.rawImage)) say("fix", "og:image is a short address. Write it in full, starting with https://.");
    if (size === "broken") say("fix", "The picture in og:image didn’t load here. Open its address and check it.");
    else if (size && (size.width < 1200 || size.height < 627)) say("improve", `The picture is ${size.width} by ${size.height} pixels. LinkedIn asks for at least 1200 by 627.`);
    else if (size) { const r = size.width / size.height; say(Math.abs(r - 1.91) < 0.12 ? "good" : "improve", Math.abs(r - 1.91) < 0.12 ? `The picture is ${size.width} by ${size.height} pixels, the shape LinkedIn and Facebook ask for.` : `The picture is ${size.width} by ${size.height} pixels. LinkedIn and Facebook ask for 1.91 to 1, so parts can be cut off.`); }
  }
  if (!p.og.title) say("improve", p.title ? "There is no og:title, so apps use the page’s title." : "The page has no title and no og:title."); else say("good", "og:title is there.");
  if (!p.og.description) say("improve", p.description ? "There is no og:description, so apps use the page’s description or nothing." : "The page has no description."); else say("good", "og:description is there.");
  if (!p.og.url) say("improve", "There is no og:url. LinkedIn lists it as required."); else say("good", "og:url is there.");
  if (!p.card) say("improve", "There is no twitter:card. Add summary_large_image to ask X for the wide picture.");
  const order = { fix: 0, improve: 1, good: 2 };
  return out.sort((x, y) => order[x.level] - order[y.level]);
}

// ---------- robots.txt ----------
export const CRAWLERS = [
  { id: "Googlebot", name: "Google", what: "Search, and the AI answers in it" },
  { id: "Bingbot", name: "Bing", what: "Search" },
  { id: "OAI-SearchBot", name: "ChatGPT search", what: "Finds pages to show in ChatGPT’s answers" },
  { id: "Claude-SearchBot", name: "Claude search", what: "Finds pages for Claude’s search results" },
  { id: "PerplexityBot", name: "Perplexity", what: "Finds pages to show and link in Perplexity" },
  { id: "Claude-User", name: "Claude, on request", what: "Opens a page when someone asks about it" },
  { id: "ChatGPT-User", name: "ChatGPT, on request", what: "Opens a page when someone asks. OpenAI says robots.txt may not apply to it" },
  { id: "GPTBot", name: "OpenAI training", what: "Collects pages that may train OpenAI’s models" },
  { id: "ClaudeBot", name: "Anthropic training", what: "Collects pages that may train Claude" },
  { id: "Google-Extended", name: "Gemini training", what: "A name only: it says whether Google may use pages for Gemini" },
  { id: "CCBot", name: "Common Crawl", what: "A public copy of the web that many AI makers use" },
] as const;
const TRAINING = ["GPTBot", "ClaudeBot", "Google-Extended", "CCBot"];

export const ROBOTS = {
  open: { name: "Let everyone in", text: "User-agent: *\nDisallow:\n\nSitemap: https://example.com/sitemap.xml" },
  noTraining: { name: "AI search yes, AI training no", text: `${TRAINING.map((t) => `User-agent: ${t}`).join("\n")}\nDisallow: /\n\nUser-agent: *\nDisallow:\n\nSitemap: https://example.com/sitemap.xml` },
  closed: { name: "Keep everyone out", text: "User-agent: *\nDisallow: /" },
} as const;

/** The part of an address that robots.txt rules are about. */
export const pathOfAddress = (input: string) => { const t = input.trim(); if (!t || t.startsWith("/")) return t || "/"; const u = address(t); return u ? u.pathname + u.search : `/${t}`; };
export const askRobots = (txt: string, path: string) => CRAWLERS.map((c) => ({ ...c, ...decide(txt, c.id, pathOfAddress(path)) }));

/** Lines that don't do what they seem to. */
export function robotsProblems(txt: string): { line: number; text: string }[] {
  const out: { line: number; text: string }[] = [];
  if (new TextEncoder().encode(txt).length > 500 * 1024) out.push({ line: 0, text: "The file is larger than 500 KB. Google ignores everything after that." });
  let started = false;
  txt.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.replace(/^\uFEFF/, "").replace(/#.*$/, "").trim();
    if (!line) return;
    const say = (text: string) => out.push({ line: i + 1, text });
    const [, key, value] = line.match(/^([\w-]+)\s*:\s*(.*)$/) ?? [];
    if (!key) return say("This isn’t a rule. Each line needs a name, a colon and a value.");
    const k = key.toLowerCase();
    if (k === "user-agent") started = true;
    else if (k === "allow" || k === "disallow") {
      if (!started) say("This rule comes before any User-agent line, so crawlers skip it.");
      else if (value && !/^[/*]/.test(value)) say("A path starts with a slash.");
    } else if (k === "sitemap") { if (!/^https?:\/\//i.test(value)) say("A sitemap needs its full address, starting with https://."); }
    else if (k === "crawl-delay") say("Google ignores crawl-delay. Some other crawlers follow it.");
    else if (k === "noindex") say("Google doesn’t support noindex here. Put a noindex tag in the page instead.");
    else say(`Google doesn’t know “${key}” and skips it.`);
  });
  return out;
}

// ---------- llms.txt ----------
export type LlmsLink = { name: string; url: string; note: string };
export function llmsText(x: { name: string; summary: string; details: string; links: LlmsLink[] }): string {
  const clean = (s: string) => s.trim().replace(/\s+/g, " "), links = x.links.filter((l) => l.url.trim());
  return [`# ${clean(x.name) || "Your site"}`, x.summary.trim() && `> ${clean(x.summary)}`, x.details.trim().replace(/^#{1,2}\s+/gm, "### "), links.length && `## Pages\n\n${links.map((l) => `- [${(clean(l.name) || clean(l.url)).replace(/[[\]]/g, "")}](${l.url.trim()})${l.note.trim() ? `: ${clean(l.note)}` : ""}`).join("\n")}`].filter(Boolean).join("\n\n") + "\n";
}

/** Against the format on llmstxt.org: a heading with the name is the only part that is required. */
export function checkLlms(txt: string): Finding[] {
  const out: Finding[] = [], say = (level: Finding["level"], text: string) => out.push({ level, text });
  const lines = txt.replace(/^\uFEFF/, "").split(/\r?\n/), first = lines.find((l) => l.trim()) ?? "";
  if (/^\s*<(!doctype|html)/i.test(txt)) return [{ level: "fix", text: "This is a web page, not an llms.txt file. The server probably shows its “not found” page at that address." }];
  if (!/^#\s+\S/.test(first)) say("fix", "The first line should be a heading with the name of the site, such as “# Your product”."); else say("good", "It starts with the name of the site.");
  if (lines.filter((l) => /^#\s+\S/.test(l)).length > 1) say("fix", "There is more than one “# ” heading. Use “## ” for the sections.");
  if (lines.some((l) => /^>\s*\S/.test(l))) say("good", "It has a short summary."); else say("improve", "Add a summary under the name, on a line that starts with “> ”.");
  const links = [...txt.matchAll(/\[([^\]]*)\]\(([^)\s]+)\)/g)];
  if (!links.length) say("improve", "It lists no pages. Add a section with links, such as “- [Pricing](https://example.com/pricing): What it costs”.");
  else {
    const short = links.filter(([, , u]) => !/^https?:\/\//i.test(u)).length;
    if (short) say("improve", `${short} ${short === 1 ? "link isn’t a full address" : "links aren’t full addresses"}. Start them with https://.`);
    say("good", `It lists ${links.length} ${links.length === 1 ? "page" : "pages"}.`);
    if (!lines.some((l) => /^##\s+\S/.test(l))) say("improve", "Put the links under a “## ” heading, so readers know what they are.");
  }
  const order = { fix: 0, improve: 1, good: 2 };
  return out.sort((x, y) => order[x.level] - order[y.level]);
}
