// The Coding agent. It turns what the SEO and GEO agents found into one pull request on GitHub. Nothing changes on the site until the person merges it.
import { and, desc, eq, inArray, lt } from "drizzle-orm";
import { aiMode, aiName } from "@/ai/ask";
import { pickFiles, writeFixes, type CodeFile, type Proposal, type Task } from "@/ai/code";
import { getDb, schema } from "@/db";
import type { AeoResult, CodeChange, SeoResult } from "@/db/schema";
import { everyOf, ran } from "./auto";
import { githubApp, installPage, keyPage, linkOf, openPull, openRepo, pullState, type Entry, type Snapshot } from "./code-host";
import { AppError } from "./errors";
import { takeExtra } from "./plans";
import { geoOf, history, llmsFor, setupOf } from "./search";

const f = schema.codeFixes;
/** How many fixes one pull request holds. More would be hard to read. */
export const PER_PULL = 5;
const MAX_FILES = 10, MAX_FILE = 60_000, MAX_READ = 90_000, STUCK = 10 * 60_000;

// ---------- What there is to fix ----------
/** These need a decision, a host's settings or a rebuild, so no small change in the code does it. */
const BY_HAND = new Set(["slow", "https", "empty"]);
/** Fine to do, but someone has to want it: a page may be hidden on purpose, and nobody promises to read an llms.txt. */
const ASK_FIRST = new Set(["noindex", "llms"]);
const answerId = (question: string) => `answer-${question.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 60)}`;
export type OpenTask = Task & { from: "SEO agent" | "GEO agent"; picked: boolean };

async function tasksOf(workspaceId: string): Promise<{ tasks: OpenTask[]; byHand: string[]; checkedAt: Date | null; site: string }> {
  const [[seo], [aeo], geo, merged] = await Promise.all([history<SeoResult>(workspaceId, "seo"), history<AeoResult>(workspaceId, "aeo"), geoOf(workspaceId), (await getDb()).select({ tasks: f.tasks, at: f.decidedAt }).from(f).where(and(eq(f.workspaceId, workspaceId), eq(f.status, "merged"))).orderBy(desc(f.createdAt)).limit(10)]);
  const issues = seo?.result.issues ?? [];
  const heads = (seo?.result.rewrites ?? []).map((r) => `${r.url}\n  title: ${r.title}\n  description: ${r.description}`).join("\n");
  const shut = geo.check?.readers?.filter((r) => !r.allowed && r.id !== "Googlebot") ?? [];
  const site = seo?.result.link ?? geo.link;
  const list: Omit<OpenTask, "picked">[] = [
    ...issues.filter((i) => !BY_HAND.has(i.id)).map((i) => ({ id: i.id, from: "SEO agent" as const, title: i.title, why: i.why, how: i.how, pages: i.pages, use: /title|description/.test(i.id) && heads ? heads : i.id === "structured" ? undefined : i.code })),
    ...(aeo?.result.answers ?? []).filter((a) => a.fit !== "direct" && a.answer && a.page && !a.notes.length).map((a) => ({ id: answerId(a.question), from: "SEO agent" as const, title: `Answer “${a.question}” on the page`, why: "Search engines and assistants quote a page that gives the answer in a few plain sentences.", how: "Put this heading and answer where they fit best on the page, in the page's own components and styles.", use: `${a.heading}\n${a.answer}`, pages: [{ url: a.page, found: a.fit === "buried" ? "Hard to find" : "Not answered" }] })),
    ...geo.fixes.today.filter((x) => !x.page.endsWith("/robots.txt")).map((x) => ({ id: `geo-${x.id}`, from: "GEO agent" as const, title: x.title, why: x.why, how: `Put this text on the page, ${x.place ? `${x.place[0].toLowerCase()}${x.place.slice(1)}, ` : ""}in the page's own components and styles.`, use: x.text, pages: [{ url: x.page, found: x.place || "Not said plainly" }] })),
    ...(shut.length ? [{ id: "readers", from: "GEO agent" as const, title: "Let AI assistants read your site", why: `Your robots.txt keeps out ${shut.map((r) => r.name).join(", ")}.`, how: "Allow these crawlers in robots.txt, and leave the other rules as they are.", use: shut.map((r) => `User-agent: ${r.id}\nAllow: /`).join("\n\n"), pages: [{ url: new URL("/robots.txt", site).toString(), found: "Blocked" }] }] : []),
    ...(seo ? [{ id: "llms", from: "GEO agent" as const, title: "Add an llms.txt", why: "A list of your pages for AI assistants. Some read it, and none promise to.", how: `Add a file that the site serves at /llms.txt, next to its other public files. Its whole content is exactly ${LLMS}. Skip this if the site already has one.`, pages: [{ url: new URL("/llms.txt", site).toString(), found: "From your own page titles" }] }] : []),
  ];
  // What was merged after the last check is probably right already. The next check says so.
  const since = (t: (typeof list)[number]) => (t.id.startsWith("answer-") ? aeo?.createdAt : t.from === "SEO agent" ? seo?.createdAt : geo.check?.checkedAt);
  const done = (t: (typeof list)[number]) => merged.some((m) => m.at && m.tasks.some((x) => x.id === t.id) && (t.id === "llms" || +m.at > +(since(t) ?? 0)));
  return { tasks: list.filter((t) => !done(t)).map((t) => ({ ...t, picked: !ASK_FIRST.has(t.id) })), byHand: issues.filter((i) => BY_HAND.has(i.id)).map((i) => i.title), checkedAt: seo?.createdAt ?? null, site };
}
const LLMS = "{{llms.txt}}";

const rows = async (workspaceId: string, many = 10) => (await getDb()).select().from(f).where(eq(f.workspaceId, workspaceId)).orderBy(desc(f.createdAt)).limit(many);
const show = ({ workspaceId: _, ...r }: typeof f.$inferSelect) => r;

export async function codeOf(workspaceId: string) {
  const [l, { auto }, { tasks, byHand, checkedAt, site }, list] = await Promise.all([linkOf(workspaceId), setupOf(workspaceId), tasksOf(workspaceId), rows(workspaceId)]);
  const passed = new Set(list[0]?.skipped.map((s) => s.id));
  const app = githubApp(), busy = list.find((r) => r.status === "open" || (r.status === "working" && Date.now() - +r.createdAt < STUCK));
  return {
    app: Boolean(app), keyPage: keyPage(), addRepo: app && l?.kind === "app" ? installPage(app) : null, assistant: aiName(), every: everyOf(auto, "code"), site,
    connected: Boolean(l), expired: l?.status === "expired", kind: l?.kind ?? null, repos: l?.repos.map((r) => r.name) ?? [], repo: l?.repo ?? "", branch: l?.branch ?? "", public: l?.public ?? false,
    checkedAt, byHand, most: PER_PULL,
    /** Already in the pull request that waits to be read. */
    tasks: tasks.filter((t) => !busy?.tasks.some((x) => x.id === t.id)).map(({ id, from, title, why, pages, picked }) => ({ id, from, title, why, pages: pages.length, picked: picked && !passed.has(id) })),
    fixes: list.filter((r) => r.status !== "working" || r === busy).map(show),
  };
}

/** The same tasks in words, for someone whose site isn't on GitHub or who uses a coding tool of their own. Uses no AI. */
export async function briefOf(workspaceId: string, ids?: string[]): Promise<string> {
  const { tasks, site } = await tasksOf(workspaceId);
  const mine = tasks.filter((t) => (ids ? ids.includes(t.id) : t.picked));
  if (!mine.length) throw new AppError("conflict", "There is nothing to fix. Check your site first.");
  const llms = mine.some((t) => t.id === "llms") ? await llmsFor(workspaceId) : "";
  return `Fix these on my website ${site}. Make the smallest changes that work, in the style the code already has. Don't make up facts, prices or numbers. Show me the changes before anything goes live.

${mine.map((t, n) => `${n + 1}. ${t.title}\n   ${t.why}\n   ${t.how.replace(LLMS, "the text at the end")}${t.use ? `\n   Use this:\n${t.use.split("\n").map((x) => `     ${x}`).join("\n")}` : ""}\n   Pages:\n${t.pages.map((p) => `   - ${p.url} (${p.found})`).join("\n")}`).join("\n\n")}${llms ? `\n\nllms.txt:\n${llms}` : ""}`;
}

// ---------- Which files it may open and change ----------
const TEXT = /\.(html?|[cm]?[jt]sx?|vue|svelte|astro|mdx?|php|liquid|njk|hbs|ejs|erb|twig|json|xml|txt)$/i;
const NEVER = /(^|\/)(\.[^/]+|node_modules|vendor|dist|build|out|coverage|__tests__|tests?|e2e|fixtures|migrations)\/|(^|\/)\.[^/]*$|(^|\/)(package(-lock)?|composer|tsconfig[^/]*)\.json$|lock\.|\.(min|test|spec|d)\.|secret|credential|private[-_]?key/i;
/** Settings run while a site is being built, so those stay a person's job. */
const SETTINGS = /\.config\.[cm]?[jt]s$|(^|\/)(vercel|netlify|firebase|wrangler)\.json$|(^|\/)(middleware|proxy|instrumentation)\.[jt]s$|(^|\/)(api|server|actions?|auth)\//i;
export const mayChange = (path: string) => TEXT.test(path) && !NEVER.test(path) && !SETTINGS.test(path) && !/(^|\/)\.\.?(\/|$)|\\|^\/|\/\/|[\0-\x1f]/.test(path) && path.length < 200;
/** What it may not change, it doesn't open either. */
const readable = (e: Pick<Entry, "path" | "size">) => mayChange(e.path) && e.size <= MAX_FILE;
const LIKELY = /layout|head|seo|meta|_document|_app|index|page|robots|sitemap|site|home|main|header|template|public\//i;
/** Paths worth showing to the AI, the likely ones first. */
const pathsOf = (files: Entry[]) => files.filter(readable).map((e) => e.path).sort((a, b) => Number(LIKELY.test(b)) - Number(LIKELY.test(a)) || a.split("/").length - b.split("/").length || a.localeCompare(b)).slice(0, 900);

// ---------- Checking what the AI wrote ----------
const RISKY = /\beval\s*\(|new\s+Function\s*\(|child_process|process\.env|document\.cookie|localStorage|<script\b(?![^>]*ld\+json)|\bimport\s*\(\s*["'`]https?:|\bon(?:load|error|click)\s*=\s*["']|https?:\/\/[^\s"'<>/]*@/i;
const PAIRS = ["()", "[]", "{}"];
const balance = (t: string) => PAIRS.map(([a, b]) => t.split(a).length - t.split(b).length).join();
const times = (t: string, x: string) => t.split(x).length - 1;
const hosts = (t: string) => [...t.matchAll(/https?:\/\/([^\s"'<>/)\\]+)/gi)].map((m) => m[1].toLowerCase().replace(/^www\./, ""));
const cut = (t: string) => (t.length > 1500 ? `${t.slice(0, 1500)}\n…` : t);

/**
 * Apply the changes to the files as they are, and keep only the ones that are safe to propose. A change that doesn't fit exactly,
 * leaves brackets open, touches a file it shouldn't or brings in a script or an unknown address is left out, with the reason.
 */
export function applyFixes(o: { proposal: Proposal; files: CodeFile[]; existing: Set<string>; ids: string[]; site: string; use?: string }): { files: CodeFile[]; changes: CodeChange[]; refused: { ids: string[]; why: string }[] } {
  const now = new Map(o.files.map((x) => [x.path, x.text.replace(/\r\n/g, "\n")]));
  const crlf = new Set(o.files.filter((x) => x.text.includes("\r\n")).map((x) => x.path));
  const touched = new Set<string>(), changes: CodeChange[] = [], refused: { ids: string[]; why: string }[] = [];
  const known = new Set([...hosts(`${o.site} ${o.use ?? ""}`), "schema.org", "sitemaps.org", "ogp.me", "w3.org", ...o.files.flatMap((x) => hosts(x.text))]);
  const strange = (added: string, was: string) => (RISKY.test(added) && !RISKY.test(was) ? "It would have added a script or a setting." : hosts(added).some((h) => !known.has(h)) ? "It would have added an address nobody gave it." : "");
  const say = (t: string) => t.replace(/\s+/g, " ").trim().slice(0, 300);
  for (const e of o.proposal.edits) {
    const ids = e.fixes.filter((x) => o.ids.includes(x)), text = now.get(e.path), find = e.find.replace(/\r\n/g, "\n"), replace = e.replace.replace(/\r\n/g, "\n");
    const no = (why: string) => { refused.push({ ids, why }); };
    if (!ids.length || find === replace) continue;
    if (text === undefined || !mayChange(e.path)) { no("The file it wanted to change is one it leaves alone."); continue; }
    if (!find.trim() || times(text, find) !== 1) { no("The change didn't fit the file exactly."); continue; }
    const bad = strange(replace, find);
    if (bad) { no(bad); continue; }
    if (!/\.(mdx?|txt)$/i.test(e.path) && balance(find) !== balance(replace)) { no("The change left a bracket open."); continue; }
    const next = text.replace(find, () => replace);
    if (/\.json$/i.test(e.path)) try { JSON.parse(next); } catch { no("The change broke the file."); continue; }
    now.set(e.path, next); touched.add(e.path);
    changes.push({ path: e.path, why: say(e.why), fixes: ids, before: cut(find), after: cut(replace) });
  }
  for (const x of o.proposal.files) {
    const ids = x.fixes.filter((i) => o.ids.includes(i)), content = x.content.replace(/\r\n/g, "\n");
    if (!ids.length) continue;
    const why = !mayChange(x.path) ? "The file it wanted to add is one it leaves alone." : o.existing.has(x.path) || touched.has(x.path) ? "It wanted to add a file that is already there." : !content.trim() || content.length > 20_000 ? "The new file was empty or too long." : strange(content, "");
    if (why) { refused.push({ ids, why }); continue; }
    now.set(x.path, content.endsWith("\n") ? content : `${content}\n`); touched.add(x.path);
    changes.push({ path: x.path, added: true, why: say(x.why), fixes: ids, before: "", after: cut(content) });
  }
  return { files: [...touched].map((path) => ({ path, text: crlf.has(path) ? now.get(path)!.replace(/\n/g, "\r\n") : now.get(path)! })), changes, refused };
}

/** GitHub turns "@name" into a message to that person and "#1" into a link, so neither is left bare. */
const plain = (t: string) => t.replace(/[<>]/g, "").replace(/@(?=\w)/g, "@\u200b").replace(/#(?=\d)/g, "#\u200b").replace(/`/g, "'");
export function pullText(tasks: Task[], changes: CodeChange[], skipped: { title: string; why: string }[]) {
  const done = tasks.filter((t) => changes.some((c) => c.fixes.includes(t.id)));
  const title = done.length === 1 ? plain(done[0].title).slice(0, 70) : `Site fixes: ${done.length} things the audit found`;
  const parts = done.map((t) => `### ${plain(t.title)}\n${plain(t.why)}\n\n${changes.filter((c) => c.fixes.includes(t.id)).map((c) => `- \`${c.path.replace(/`/g, "")}\`${c.added ? " (new)" : ""}: ${plain(c.why)}`).join("\n")}\n\nPages: ${t.pages.slice(0, 5).map((p) => plain(new URL(p.url).pathname)).join(", ")}${t.pages.length > 5 ? ` and ${t.pages.length - 5} more` : ""}`);
  return { title, body: [...parts, ...(skipped.length ? [`### Left alone\n${skipped.map((s) => `- ${plain(s.title)}: ${plain(s.why)}`).join("\n")}`] : []), "---\nWritten by WePosted's Coding agent. It can't run your site, so look at the preview or run your checks before you merge. Nothing changes until you do."].join("\n\n") };
}

// ---------- The work ----------
/** Look up what became of the pull request that is open. */
export async function refreshCode(workspaceId: string) {
  const db = await getDb();
  await db.delete(f).where(and(eq(f.workspaceId, workspaceId), eq(f.status, "working"), lt(f.createdAt, new Date(Date.now() - STUCK)))); // the server stopped halfway
  const [open] = await db.select().from(f).where(and(eq(f.workspaceId, workspaceId), eq(f.status, "open")));
  if (open?.number) {
    const status = await pullState(workspaceId, open.repo, open.number).catch((e) => { if (e instanceof AppError && e.code === "not_found") return "left" as const; throw e; });
    if (status !== "open") await db.update(f).set({ status, decidedAt: new Date() }).where(eq(f.id, open.id));
  }
  return codeOf(workspaceId);
}

async function readFiles(repo: Snapshot, paths: string[], had: CodeFile[]): Promise<CodeFile[]> {
  let left = MAX_READ - had.reduce((n, x) => n + x.text.length, 0);
  const want = paths.filter((p) => !had.some((h) => h.path === p)).flatMap((p) => { const e = repo.files.find((x) => x.path === p); return e && readable(e) && e.size <= left ? [(left -= e.size, e)] : []; });
  return [...had, ...(await repo.read(want.slice(0, MAX_FILES - had.length))).filter((x) => !x.text.includes("\0"))];
}

export async function proposeFixes(workspaceId: string, ids?: string[]) {
  if (aiMode() === "demo") throw new AppError("unavailable", "The Coding agent needs an AI key on the server. You can still copy the list for your own coding tool.");
  const { fixes: [last] } = await refreshCode(workspaceId);
  if (last?.status === "open") throw new AppError("conflict", "Your last pull request is still open. Merge or close it first, so two of them don't change the same lines.");
  const found = await tasksOf(workspaceId);
  const tasks = found.tasks.filter((t) => (ids ? ids.includes(t.id) : t.picked)).slice(0, PER_PULL);
  if (!tasks.length) throw new AppError("conflict", found.checkedAt ? "There is nothing left to fix in your code." : "Check your site first, so there is something to fix.");
  const db = await getDb(), l = await linkOf(workspaceId);
  if (!l?.repo) throw new AppError("conflict", l ? "Pick a repository first." : "Connect GitHub first.");
  const [row] = await db.insert(f).values({ workspaceId, repo: l.repo, tasks: tasks.map(({ id, title }) => ({ id, title })) }).onConflictDoNothing().returning();
  if (!row) throw new AppError("conflict", "It's already working on a pull request.");
  let giveBack: (() => Promise<unknown>) | null = null;
  try {
    const repo = await openRepo(workspaceId);
    giveBack = await takeExtra(workspaceId, "fix");
    const { brand } = await setupOf(workspaceId);
    const paths = pathsOf(repo.files);
    if (!paths.length) throw new AppError("invalid", `There are no pages or templates in ${repo.repo} that it can read. Is this the repository your site is made from?`);
    const about = { site: found.site, about: (brand.message || brand.about).slice(0, 500), tasks, paths };
    let files = await readFiles(repo, await pickFiles(workspaceId, tasks, paths), []);
    let proposal = await writeFixes(workspaceId, { ...about, files, last: false });
    if (proposal.more.length) {
      const more = await readFiles(repo, proposal.more.slice(0, 4), files);
      if (more.length > files.length) { files = more; proposal = await writeFixes(workspaceId, { ...about, files, last: true }); }
    }
    if (proposal.files.some((x) => x.content.includes(LLMS))) { const text = await llmsFor(workspaceId); proposal.files = proposal.files.map((x) => ({ ...x, content: x.content.replace(LLMS, () => text) })); }
    const done = applyFixes({ proposal, files, existing: new Set(repo.files.map((x) => x.path)), ids: tasks.map((t) => t.id), site: found.site, use: tasks.map((t) => `${t.use ?? ""} ${t.pages.map((p) => p.url).join(" ")}`).join(" ") });
    const skipped = tasks.filter((t) => !done.changes.some((c) => c.fixes.includes(t.id))).map(({ id, title }) => ({ id, title, why: (proposal.skipped.find((s) => s.id === id)?.why ?? done.refused.find((r) => r.ids.includes(id))?.why ?? "It couldn't tell where your code sets this.").slice(0, 300) }));
    if (!done.changes.length) throw new AppError("invalid", `It found nothing it could change safely. ${skipped.map((s) => `${s.title}: ${s.why}`).join(" ")}`.slice(0, 900));
    const text = pullText(tasks, done.changes, skipped);
    const pull = await openPull(workspaceId, repo, { files: done.files, ...text });
    await db.update(f).set({ status: "open", ...pull, title: text.title, tasks: tasks.filter((t) => !skipped.some((s) => s.id === t.id)).map(({ id, title }) => ({ id, title })), changes: done.changes, skipped }).where(eq(f.id, row.id));
    await ran(workspaceId, "code");
  } catch (e) {
    await giveBack?.();
    await db.delete(f).where(eq(f.id, row.id));
    throw e;
  }
  return codeOf(workspaceId);
}

/** On its own turn: one pull request with what is new. It waits while one is open, and doesn't bring back what the person closed or what it couldn't do. */
export async function turnCode(workspaceId: string) {
  const l = await linkOf(workspaceId);
  if (!l?.repo) return null;
  const now = await refreshCode(workspaceId);
  if (now.fixes[0]?.status === "open") return null;
  const old = await (await getDb()).select({ status: f.status, tasks: f.tasks, skipped: f.skipped }).from(f).where(and(eq(f.workspaceId, workspaceId), eq(f.repo, l.repo), inArray(f.status, ["merged", "closed"]))).orderBy(desc(f.createdAt)).limit(30);
  const no = new Set(old.flatMap((r) => [...(r.status === "closed" ? r.tasks : []), ...r.skipped].map((t) => t.id)));
  const ids = now.tasks.filter((t) => t.picked && !no.has(t.id)).map((t) => t.id);
  if (!ids.length) return null;
  const { fixes: [made] } = await proposeFixes(workspaceId, ids);
  return { title: `A pull request to read: ${made.title}`, body: made.url };
}
