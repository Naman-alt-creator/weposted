// The answer checks of the SEO agent and the Coding agent: what they read, what they propose, and what they refuse to touch.
import { generateKeyPairSync, createVerify } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const asked: any[] = [];
let json: (body: any) => unknown = () => ({});
vi.mock("openai", () => {
  class APIError extends Error { status?: number; }
  class OpenAI {
    static APIError = APIError; static AuthenticationError = class extends APIError {}; static RateLimitError = class extends APIError {};
    responses = { create: async (body: any) => { asked.push(body); return { model: body.model, status: "completed", usage: { input_tokens: 1000, output_tokens: 100 }, output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(json(body)) }] }] }; } };
  }
  return { default: OpenAI };
});
const { applyFixes, mayChange, pullText } = await import("@/core/code");
const { appJwt, githubApp, keyPage } = await import("@/core/code-host");
const { likely } = await import("@/core/aeo");
const { newFile, newText, shelfOf, topOf } = await import("@/core/article-file");
const { turn } = await import("@/core/search");
const { getDb, schema } = await import("@/db");
const { asKey, ok, person } = await import("./helpers");

const LONG = "We run payroll for bakeries with fewer than ten people, because most payroll tools assume an office. ".repeat(6);
const page = (head: string, body: string) => `<html><head><meta name="viewport" content="width=device-width"><meta property="og:image" content="/s.png">${head}</head><body>${body}</body></html>`;
const SITE: Record<string, [string, string?]> = {
  "/": [page(`<title>Acme payroll</title><meta name="description" content="Payroll for small bakeries"><script type="application/ld+json">{}</script>`, `<h1>Payroll for bakeries</h1><p>${LONG}</p><p>Acme costs 40 dollars a month.</p><a href="/about">About</a>`)],
  "/about": [page(`<title>About Acme</title>`, `<h1>About</h1><p>${LONG}</p><p>Setting it up takes an afternoon.</p>`)],
  "/robots.txt": ["User-agent: *\nDisallow: /admin", "text/plain"],
  "/sitemap.xml": [`<urlset><url><loc>SITE/about</loc></url></urlset>`, "application/xml"],
};
// A pretend GitHub with one repository. It remembers what it was sent.
const FILES: Record<string, string> = {
  "about.html": `<html>\r\n<head>\r\n  <title>About Acme</title>\r\n</head>\r\n<body><h1>About</h1></body>\r\n</html>\r\n`,
  "src/layout.tsx": `export const metadata = {\n  title: "Acme payroll",\n};\nexport default function Layout({ children }) {\n  return <html><body>{children}</body></html>;\n}\n`,
  "package.json": `{"name":"site"}`, ".env": "KEY=1", ".github/workflows/ci.yml": "on: push", "next.config.ts": "export default {}", "public/logo.png": "x",
};
const sent: { method: string; url: string; auth: string; body: any }[] = [];
let state = { state: "open", merged_at: null as string | null }, refuse: Record<string, [number, unknown]> = {}, homepage = "";
const repo = () => ({ full_name: "acme/site", default_branch: "main", private: true, homepage, permissions: { push: true } });
const answers: [RegExp, (m: RegExpMatchArray) => unknown][] = [
  [/^GET \/repos\/acme\/site$/, repo],
  [/^GET \/repos\/acme\/readonly$/, () => ({ ...repo(), full_name: "acme/readonly", permissions: { push: false } })],
  [/^GET .*\/git\/ref\/heads\/main$/, () => ({ object: { sha: "c0" } })],
  [/^GET .*\/git\/commits\/c0$/, () => ({ tree: { sha: "t0" } })],
  [/^GET .*\/git\/trees\/t0/, () => ({ tree: Object.entries(FILES).map(([path, t], i) => ({ path, mode: "100644", type: "blob", sha: `b${i}`, size: t.length })) })],
  [/^GET .*\/git\/blobs\/b(\d+)$/, (m) => ({ content: Buffer.from(Object.values(FILES)[+m[1]]).toString("base64") })],
  [/^POST .*\/git\/trees$/, () => ({ sha: "t1" })], [/^POST .*\/git\/commits$/, () => ({ sha: "c1" })], [/^POST .*\/git\/refs$/, () => ({})], [/^DELETE .*\/git\/refs\//, () => ({})],
  [/^POST .*\/pulls$/, () => ({ number: 7, html_url: "https://github.com/acme/site/pull/7" })],
  [/^GET .*\/pulls\/7$/, () => state],
];
let web: http.Server, hub: http.Server, site = "";
const before = { ...process.env };
const listen = async (s: http.Server) => { s.listen(0, "127.0.0.1"); await new Promise((r) => s.once("listening", r)); return `http://127.0.0.1:${(s.address() as AddressInfo).port}`; };
beforeAll(async () => {
  process.env.WEPOSTED_ALLOW_PRIVATE_HOSTS = "true";
  web = http.createServer((req, res) => { const p = SITE[req.url!]; res.statusCode = p ? 200 : 404; res.setHeader("content-type", p?.[1] ?? "text/html"); res.end((p?.[0] ?? "no").replaceAll("SITE", site)); });
  hub = http.createServer((req, res) => {
    let b = ""; req.on("data", (d) => (b += d)).on("end", () => {
      const key = `${req.method} ${req.url}`; sent.push({ method: req.method!, url: req.url!, auth: req.headers.authorization ?? "", body: b ? JSON.parse(b) : null });
      const no = Object.entries(refuse).find(([k]) => key.includes(k))?.[1], hit = answers.find(([r]) => r.test(key));
      res.statusCode = no ? no[0] : hit ? 200 : 404; res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(no ? no[1] : hit ? hit[1](key.match(hit[0])!) : { message: "Not Found" }));
    });
  });
  site = await listen(web); process.env.GITHUB_API_URL = await listen(hub);
});
afterAll(() => { web.close(); hub.close(); process.env = before; });
beforeEach(() => { asked.length = 0; sent.length = 0; refuse = {}; state = { state: "open", merged_at: null }; process.env.WEPOSTED_AI = "openai"; });

const KEY = "github_pat_made_up_for_this_test";
const connected = async (name: string) => { const me = await person(name); ok(await me.web("POST", "/seo/check", { link: site })); ok(await me.web("POST", "/code/key", { repo: "https://github.com/acme/site.git", key: KEY })); return me; };
const DESCRIPTION = { path: "about.html", find: "  <title>About Acme</title>", replace: `  <title>About Acme</title>\n  <meta name="description" content="Who runs payroll for small bakeries.">`, fixes: ["description"], why: "About had no description." };
const writes = (p: object) => { json = (b) => (/find where a website/.test(b.instructions ?? JSON.stringify(b)) ? { files: ["about.html", ".env", "made-up.html"] } : { edits: [], files: [], more: [], skipped: [], ...p }); };

describe("an article as a file in their repository", () => {
  const POST = `---\ntitle: 'Old "one"'\npubDate: 2026-01-02\nexcerpt: Old words\nauthor: Mia\ntags:\n  - pay\n  - bread\nimage: /blog/old.png\ndraft: true\n---\n\nOld text.\n`;
  const a = { title: 'Pay "day"', description: "What to do.", slug: "pay-day", body: "Use {this} if 3 < 4.\n\n```js\nif (a < b) {}\n```" };
  it("finds the shelf their articles are on, and not the docs", () => {
    expect(shelfOf(["README.md", "docs/a.md", "docs/b.md", "docs/c.md", "content/pages/x.md", "content/blog/one.mdx", "content/blog/two.mdx"])).toMatchObject({ dir: "content/blog", own: null, files: ["content/blog/one.mdx", "content/blog/two.mdx"] });
    expect(shelfOf(["src/posts/one/index.md", "src/posts/two/index.md"])).toMatchObject({ dir: "src/posts", own: "index.md" });
    expect(shelfOf(["README.md", "src/app/page.tsx", "node_modules/x/blog/a.md"])).toBeNull();
  });
  it("copies how theirs begin, names what it left out, and keeps MDX from running the words", () => {
    const made = newFile(a, POST, "content/blog/pay-day.mdx", "2027-01-05T09:00:00.000Z", null)!;
    expect(made.text).toBe('---\ntitle: "Pay \\"day\\""\npubDate: 2027-01-05\nexcerpt: "What to do."\nauthor: Mia\ndraft: false\n---\n\nUse \\{this} if 3 \\< 4.\n\n```js\nif (a < b) {}\n```\n');
    expect(made.left).toEqual(["tags", "image"]);
    expect(newFile(a, POST, "x.md", "2027-01-05T09:00:00.000Z", "/blog/pay-day.jpg")!.text).toContain('image: "/blog/pay-day.jpg"');
    expect(newFile(a, "# Just words", "x.md", "2027-01-05T09:00:00.000Z", null)).toBeNull();
  });
  it("changes only the words of a page that is online, and refuses one with parts of its own", () => {
    const text = newText(a, POST, "x.md", "2027-01-05T09:00:00.000Z")!;
    expect(topOf(text)!.fields.map((f) => f.key)).toEqual(["title", "pubDate", "excerpt", "author", "tags", "image", "draft"]);
    expect(text).toContain("pubDate: 2026-01-02"); expect(text).toContain("tags:\n  - pay\n  - bread"); expect(text).not.toContain("Old text");
    expect(() => newText(a, `${POST}\n<Chart id="1" />`, "x.mdx", "2027-01-05T09:00:00.000Z")).toThrow("building blocks");
  });
  it("proposes it in a pull request, once, and leaves the site alone", async () => {
    const me = await connected("article-pull"), other = await person("article-pull-other");
    json = (b) => (/find where|claims/.test(JSON.stringify(b.text ?? "")) ? { claims: [] } : { title: "Pay day", description: "What to do.", body: "Do it.", gaps: [] });
    const made = ok(await me.web("POST", "/articles", { phrase: "bakery payroll", picture: false }));
    expect((await me.web("POST", `/articles/${made.id}/pull`)).data.error.message).toMatch(/no folder with Markdown articles/);
    FILES["content/blog/2026-01-02-old.md"] = POST;
    try {
      sent.length = 0;
      expect((await other.web("POST", `/articles/${made.id}/pull`)).status).toBe(404);
      expect(ok(await me.web("POST", `/articles/${made.id}/pull`)).url).toBe("https://github.com/acme/site/pull/7");
      const tree = sent.find((s) => s.method === "POST" && s.url.endsWith("/git/trees"))!.body.tree;
      expect(tree).toHaveLength(1);
      expect(tree[0].path).toMatch(/^content\/blog\/\d{4}-\d\d-\d\d-pay-day\.md$/);
      expect(tree[0].content).toContain('title: "Pay day"');
      const pull = sent.find((s) => s.url.endsWith("/pulls"))!.body;
      expect(pull).toMatchObject({ title: 'Add the article "Pay day"', base: "main" });
      expect(pull.head).toMatch(/^weposted\/article-/);
      expect(pull.body).toContain("`tags`, `image`");
      expect(sent.every((s) => s.method !== "PATCH" && s.method !== "PUT")).toBe(true);
      expect(ok(await me.web("GET", `/articles/${made.id}`))).toMatchObject({ pull: "https://github.com/acme/site/pull/7", repo: { name: "acme/site", public: false } });
      expect((await me.web("POST", `/articles/${made.id}/pull`)).data.error.message).toMatch(/still open/);
      ok(await me.web("PATCH", `/articles/${made.id}`, { slug: "old" }));
      state = { state: "closed", merged_at: null };
      expect((await me.web("POST", `/articles/${made.id}/pull`)).data.error.message).toMatch(/already has an article at old/);
      ok(await me.web("PATCH", `/articles/${made.id}`, { url: `${site}/blog/old` }));
      sent.length = 0; ok(await me.web("POST", `/articles/${made.id}/pull`));
      expect(sent.find((s) => s.method === "POST" && s.url.endsWith("/git/trees"))!.body.tree[0]).toMatchObject({ path: "content/blog/2026-01-02-old.md", content: expect.stringContaining("Do it.") });
    } finally { delete FILES["content/blog/2026-01-02-old.md"]; }
  });
});

describe("the answers on their pages", () => {
  it("opens the pages most likely to answer, and always the home page", () => {
    const p = (url: string, title = "") => ({ url: `https://a.test${url}`, title, description: "" });
    expect(likely([p("/"), p("/blog/x"), p("/pricing", "What it costs"), p("/team")], ["what does it cost", "pricing for bakeries"], 2)).toEqual(["https://a.test/", "https://a.test/pricing"]);
  });
  it("believes an answer only when the words are on the page, and says what is missing", async () => {
    const me = await person("aeo");
    expect((await me.web("GET", "/aeo")).data).toMatchObject({ link: "", questions: [], every: "off", check: null });
    expect((await me.web("POST", "/aeo/check", { questions: ["How much does Acme cost?"] })).data.error.message).toMatch(/address of your website/);
    ok(await me.web("POST", "/seo/check", { link: site }));
    json = () => ({ answers: [
      { number: 1, fit: "direct", page: `${site}/`, quote: "Acme costs 40 dollars a month.", heading: "How much does Acme cost?", answer: "Acme costs 40 dollars a month.", need: "" },
      { number: 2, fit: "direct", page: `${site}/about`, quote: "Set up in five minutes", heading: "How long does it take?", answer: "Setting up Acme takes 5 minutes.", need: "" },
      { number: 3, fit: "buried", page: "https://made.up/", quote: "Setting it up takes an afternoon.", heading: "How long does setup take?", answer: "Setting up Acme takes an afternoon.", need: "Who does it." },
    ] });
    const { check, every } = ok(await me.web("POST", "/aeo/check", { questions: ["How much does Acme cost?", "Is it quick?", "How long is setup?", "Who runs it?", "Who runs it?"] }));
    expect(check).toMatchObject({ direct: 1, asked: 4 });
    expect(every).toBe("twice");
    expect(check.answers.map((a: any) => a.fit)).toEqual(["direct", "missing", "buried", "missing"]); // number 2 quoted words nobody wrote
    expect(check.answers[1]).toMatchObject({ quote: "", notes: [{ code: "new_number" }] });
    expect(check.answers[2].page).toBe(`${site}/about`); // where the words really are
    expect(asked[0].input).toContain("Setting it up takes an afternoon");
  });
  it("hands what it wrote to the Coding agent, but not what it couldn't back up", async () => {
    const me = await person("aeo-code");
    ok(await me.web("POST", "/seo/check", { link: site }));
    json = () => ({ answers: [{ number: 1, fit: "missing", page: `${site}/about`, quote: "", heading: "How long does setup take?", answer: "Setting up Acme takes an afternoon.", need: "" }, { number: 2, fit: "missing", page: `${site}/about`, quote: "", heading: "x", answer: "It takes 99 days.", need: "" }] });
    ok(await me.web("POST", "/aeo/check", { questions: ["How long is setup?", "Is it slow?"] }));
    const { tasks } = ok(await me.web("GET", "/code"));
    expect(tasks.filter((t: any) => t.id.startsWith("answer-")).map((t: any) => t.id)).toEqual(["answer-how-long-is-setup"]);
  });
  it("speaks up on its own turn only when something changed", async () => {
    const me = await person("aeo-turn");
    json = () => ({ answers: [{ number: 1, fit: "direct", page: `${site}/`, quote: "Acme costs 40 dollars a month.", heading: "h", answer: "", need: "" }] });
    ok(await me.web("POST", "/aeo/check", { link: site, questions: ["What does it cost?"] }));
    expect(await turn(me.workspaceId, "aeo")).toBeNull();
    json = () => ({ answers: [] });
    expect(await turn(me.workspaceId, "aeo")).toMatchObject({ title: "Your pages answer 0 of 1 questions directly" });
  });
});

describe("what the Coding agent may touch", () => {
  it("leaves settings, secrets, tests and workflows alone", () => {
    for (const p of ["src/app/layout.tsx", "public/robots.txt", "index.html", "content/faq.mdx", "src/app/sitemap.ts"]) expect(mayChange(p), p).toBe(true);
    for (const p of [".env", "src/.env.ts", ".github/workflows/x.yml", ".github/x.json", "package.json", "package-lock.json", "next.config.ts", "vercel.json", "middleware.ts", "src/middleware.ts", "src/app/api/x/route.ts", "../x.html", "/etc/x.txt", "a//b.html", "node_modules/a/b.js", "logo.png", "src/secrets.ts", "tests/a.ts", "a\\b.html"]) expect(mayChange(p), p).toBe(false);
  });
  const base = { files: [{ path: "a.tsx", text: "const a = {\n  title: \"A\",\n};\nconst b = 1;\nconst c = 1;\n" }], existing: new Set(["a.tsx", "b.txt"]), ids: ["title"], site: "https://a.test/" };
  const edit = (find: string, replace: string, path = "a.tsx") => applyFixes({ ...base, proposal: { edits: [{ path, find, replace, fixes: ["title"], why: "w" }], files: [], more: [], skipped: [] } });
  it("keeps a change that fits, and drops the ones that don't", () => {
    expect(edit(`title: "A"`, `title: "$& B"`).files).toEqual([{ path: "a.tsx", text: base.files[0].text.replace(`"A"`, () => `"$& B"`) }]);
    const why = (...a: Parameters<typeof edit>) => { const r = edit(...a); expect(r.files).toEqual([]); return r.refused[0]?.why; };
    expect(why("= 1;", "= 2;")).toMatch(/exactly/); // twice in the file
    expect(why("nowhere", "x")).toMatch(/exactly/);
    expect(why(`title: "A",`, `title: "A", x: {`)).toMatch(/bracket/);
    expect(why("const b = 1;", "const b = eval(\"1\");")).toMatch(/script/);
    expect(why("const b = 1;", `const b = <script src="/x.js" />;`)).toMatch(/script/);
    expect(why("const b = 1;", `const b = "https://elsewhere.test/x";`)).toMatch(/address/);
    expect(why("x", "y", "package.json")).toMatch(/leaves alone/);
    expect(edit("const b = 1;", `const b = "https://a.test/about";`).changes).toHaveLength(1);
  });
  it("adds a new file only where there is none", () => {
    const add = (path: string, content = "User-agent: *\nAllow: /") => applyFixes({ ...base, proposal: { edits: [], files: [{ path, content, fixes: ["title"], why: "w" }], more: [], skipped: [] } });
    expect(add("public/robots.txt").files[0].text).toBe("User-agent: *\nAllow: /\n");
    expect(add("b.txt").refused[0].why).toMatch(/already there/);
    expect(add(".github/workflows/x.yml").refused).toHaveLength(1);
  });
  it("doesn't call anyone or make up tags in a pull request", () => {
    const { title, body } = pullText([{ id: "title", title: "Fix @someone <b>", why: "See #1", how: "", pages: [{ url: "https://a.test/x", found: "" }] }], [{ path: "a.tsx", why: "Asked by @someone", fixes: ["title"], before: "", after: "" }], []);
    expect(`${title}${body}`).not.toMatch(/@someone|#1|<b>/);
    expect(body).toContain("Nothing changes until you do.");
  });
});

describe("the Coding agent", () => {
  it("connects one repository, and never shows the key again", async () => {
    const me = await person("code-key");
    const no = async (b: object) => (await me.web("POST", "/code/key", b)).data.error.message;
    expect(await no({ repo: "just-a-name", key: KEY })).toMatch(/yourname\/website/);
    expect(await no({ repo: "acme/other", key: KEY })).toMatch(/can't see acme\/other/);
    expect(await no({ repo: "acme/readonly", key: KEY })).toMatch(/can't make changes/);
    refuse = { "/repos/acme/site": [401, { message: "Bad credentials" }] };
    expect(await no({ repo: "acme/site", key: KEY })).toMatch(/didn't accept that key/);
    refuse = {};
    const c = ok(await me.web("POST", "/code/key", { repo: "acme/site", key: KEY }));
    expect(c).toMatchObject({ connected: true, kind: "key", repo: "acme/site", branch: "main", public: false, every: "day" });
    expect(JSON.stringify([c, ok(await me.web("GET", "/code"))])).not.toContain(KEY);
    const [row] = await (await getDb()).select().from(schema.codeLinks).where(eq(schema.codeLinks.workspaceId, me.workspaceId));
    expect(row.accessToken).not.toContain(KEY);
    ok(await me.web("DELETE", "/code"));
    expect(ok(await me.web("GET", "/code")).connected).toBe(false);
  });
  it("opens one pull request with the change, on a branch of its own", async () => {
    const me = await connected("code-pull");
    const { tasks } = ok(await me.web("GET", "/code"));
    expect(tasks.map((t: any) => [t.id, t.picked])).toEqual([["description", true], ["llms", false]]);
    writes({ edits: [DESCRIPTION, { path: ".env", find: "KEY=1", replace: "KEY=2", fixes: ["description"], why: "no" }] });
    const c = ok(await me.web("POST", "/code/fix", {}));
    expect(c.fixes[0]).toMatchObject({ status: "open", number: 7, url: "https://github.com/acme/site/pull/7", tasks: [{ id: "description" }], changes: [{ path: "about.html", why: "About had no description." }] });
    const post = (end: string) => sent.find((x) => x.method === "POST" && x.url.endsWith(end))!.body;
    expect(post("/git/trees")).toEqual({ base_tree: "t0", tree: [{ path: "about.html", mode: "100644", type: "blob", content: FILES["about.html"].replace("</title>\r\n", `</title>\r\n  <meta name="description" content="Who runs payroll for small bakeries.">\r\n`) }] });
    expect(post("/git/commits").parents).toEqual(["c0"]);
    expect(post("/git/refs").ref).toMatch(/^refs\/heads\/weposted\/site-fixes-\d{4}-\d\d-\d\d-\w+$/);
    expect(post("/pulls")).toMatchObject({ base: "main", head: post("/git/refs").ref.slice(11) });
    expect(sent.some((x) => ["PATCH", "PUT"].includes(x.method) || /merge/.test(x.url))).toBe(false); // it can't touch main
    for (const x of ["KEY=1", ".env", "next.config", "ci.yml"]) expect(JSON.stringify(asked), x).not.toContain(x); // it never opened or named them
    // One at a time, and what is in it isn't offered again.
    expect((await me.web("POST", "/code/fix", {})).data.error.message).toMatch(/still open/);
    expect(ok(await me.web("GET", "/code")).tasks.map((t: any) => t.id)).toEqual(["llms"]);
    expect(await turn(me.workspaceId, "code")).toBeNull();
    state = { state: "closed", merged_at: "2026-12-30T10:00:00Z" };
    const after = ok(await me.web("POST", "/code/refresh"));
    expect(after.fixes[0].status).toBe("merged");
    expect(after.tasks.map((t: any) => t.id)).toEqual(["llms"]); // merged since the last check
    ok(await me.web("POST", "/seo/check", {}));
    expect(ok(await me.web("GET", "/code")).tasks[0].id).toBe("description"); // still missing on the live site
  });
  it("puts its own list of pages in an llms.txt", async () => {
    const me = await connected("code-llms");
    writes({ files: [{ path: "public/llms.txt", content: "{{llms.txt}}", fixes: ["llms"], why: "A list of your pages." }] });
    ok(await me.web("POST", "/code/fix", { ids: ["llms"] }));
    expect(sent.find((x) => x.method === "POST" && x.url.endsWith("/git/trees"))!.body.tree[0].content).toContain(`(${site}/about)`);
  });
  it("proposes nothing when nothing is safe, and takes back what it started", async () => {
    const me = await connected("code-none");
    writes({ edits: [{ ...DESCRIPTION, find: "<title>Another</title>" }] });
    expect((await me.web("POST", "/code/fix", {})).data.error.message).toMatch(/nothing it could change safely.*didn't fit the file exactly/);
    expect(sent.some((x) => x.method === "POST")).toBe(false);
    writes({ edits: [DESCRIPTION] });
    refuse = { "POST /repos/acme/site/pulls": [403, { message: "Resource not accessible by personal access token" }] };
    expect((await me.web("POST", "/code/fix", {})).data.error.message).toMatch(/Contents and Pull requests/);
    expect(sent.at(-1)).toMatchObject({ method: "DELETE", url: expect.stringContaining("/git/refs/heads/weposted/site-fixes-") });
    expect(ok(await me.web("GET", "/code")).fixes).toEqual([]);
  });
  it("doesn't bring back by itself what the person closed", async () => {
    const me = await connected("code-closed");
    writes({ edits: [DESCRIPTION] });
    expect(await turn(me.workspaceId, "code")).toMatchObject({ title: expect.stringContaining("A pull request to read"), body: expect.stringContaining("/pull/7") });
    state = { state: "closed", merged_at: null };
    expect(await turn(me.workspaceId, "code")).toBeNull();
    expect(ok(await me.web("GET", "/code")).tasks[0].id).toBe("description"); // but they can still ask for it
  });
  it("gives the list to someone without GitHub, using no AI", async () => {
    const me = await person("code-brief");
    expect((await me.web("POST", "/code/brief", {})).status).toBe(409);
    ok(await me.web("POST", "/seo/check", { link: site }));
    const { text } = ok(await me.web("POST", "/code/brief", { ids: ["description", "llms"] }));
    expect(text).toContain(`${site}/about (No description)`);
    expect(text).toContain("llms.txt:\n# ");
    expect(text).not.toContain("{{");
    expect(asked).toHaveLength(0);
    expect((await me.web("POST", "/code/fix", {})).data.error.message).toMatch(/Connect GitHub first/);
  });
  it("needs the right to publish, and connecting is only for people in the app", async () => {
    const me = await connected("code-scope");
    const api = asKey(await me.key("read", "write"));
    expect((await api("POST", "/code/fix", {})).status).toBe(403);
    expect((await api("PUT", "/schedules/code", { every: "week" })).status).toBe(403);
    expect((await api("DELETE", "/code")).status).toBe(403);
    expect((await api("GET", "/code")).status).toBe(200);
  });
  it("is somebody else's business to nobody", async () => {
    const [a, b] = [await connected("code-mine"), await person("code-theirs")];
    expect(ok(await b.web("GET", "/code"))).toMatchObject({ connected: false, tasks: [], fixes: [] });
    expect((await (await getDb()).select().from(schema.codeLinks).where(and(eq(schema.codeLinks.workspaceId, a.workspaceId)))).length).toBe(1);
  });
});

describe("the GitHub App", () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
  it("signs in as itself for less than ten minutes", () => {
    const [h, p, s] = appJwt({ id: "42", key: privateKey }, 1_000_000_000).split(".");
    expect(JSON.parse(Buffer.from(p, "base64url").toString())).toEqual({ iat: 999_940, exp: 1_000_540, iss: "42" });
    expect(createVerify("RSA-SHA256").update(`${h}.${p}`).verify(publicKey, s, "base64url")).toBe(true);
  });
  it("is offered only when all of it is set, and asks for one repository at a time", async () => {
    const me = await connected("code-app");
    expect(ok(await me.web("GET", "/code")).app).toBe(false);
    expect((await me.web("POST", "/code/connect")).status).toBe(503);
    Object.assign(process.env, { GITHUB_APP_ID: "42", GITHUB_APP_SLUG: "weposted-test", GITHUB_APP_CLIENT_ID: "Iv1", GITHUB_APP_CLIENT_SECRET: "shh", GITHUB_APP_PRIVATE_KEY: privateKey.replace(/\n/g, "\\n") });
    expect(githubApp()?.key).toBe(privateKey);
    const { url } = ok(await me.web("POST", "/code/connect"));
    const q = new URL(url).searchParams;
    expect(url).toMatch(/^https:\/\/github\.com\/login\/oauth\/authorize\?/);
    expect([q.get("client_id"), q.get("code_challenge_method"), q.get("redirect_uri")]).toEqual(["Iv1", "S256", expect.stringContaining("/api/github/callback")]);
    await (await getDb()).update(schema.codeLinks).set({ kind: "app", accessToken: null, repos: [{ name: "acme/site", installation: 5 }] }).where(eq(schema.codeLinks.workspaceId, me.workspaceId));
    answers.push([/^POST \/app\/installations\/5\/access_tokens$/, () => ({ token: "ghs_hour" })]);
    writes({ edits: [DESCRIPTION] });
    ok(await me.web("POST", "/code/fix", {}));
    expect(sent.find((x) => x.url.includes("access_tokens"))!.body).toEqual({ repositories: ["site"], permissions: { contents: "write", pull_requests: "write" } });
    expect(sent.find((x) => x.url.endsWith("/pulls"))!.auth).toBe("Bearer ghs_hour");
  });
  it("is made with only the two rights it needs, and its key fits on one line", async () => {
    const { manifestFor, namesFrom } = await import("@/core/github-manifest");
    const m = manifestFor("https://a-rather-long-address-for-a-server.example.com", "http://localhost:4123/done");
    expect(m.name.length).toBeLessThanOrEqual(34);
    expect(m.default_permissions).toEqual({ contents: "write", pull_requests: "write" });
    expect(m.callback_urls).toEqual(["https://a-rather-long-address-for-a-server.example.com/api/github/callback"]);
    const e = namesFrom({ id: 42, slug: "s", client_id: "c", client_secret: "x", pem: privateKey });
    expect(e.GITHUB_APP_PRIVATE_KEY).not.toMatch(/\n/);
    expect(e.GITHUB_APP_PRIVATE_KEY.replace(/\\n/g, "\n")).toBe(privateKey.trim());
  });
  it("fills in GitHub's own page for a key", () => {
    expect(Object.fromEntries(new URL(keyPage()).searchParams)).toMatchObject({ contents: "write", pull_requests: "write", expires_in: "90" });
  });
});
