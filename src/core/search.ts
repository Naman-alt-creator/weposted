// What the SEO, GEO and Writer agents keep, and the pages they work from.
import { and, desc, eq, gte, notInArray } from "drizzle-orm";
import { articleTopics, askAround, buyerQuestions, geoFixes, onlyKnownLinks, pitch, rewriteHeads, says, writeArticle } from "@/ai/search";
import { aiMode, aiName, askers } from "@/ai/ask";
import { eachLimited } from "@/ai/writer";
import { getDb, schema } from "@/db";
import type { AeoResult, AutoAgent, GeoFix, GeoResult, Rival, SeoResult } from "@/db/schema";
import { hostOf } from "./links";
import { everyOf, ran } from "./auto";
import { canDraw, draw, type PictureShape } from "@/ai/ask";
import { pictureOf, sceneFor, type Look } from "@/ai/picture";
import { edit } from "@/ai/writer";
import { sections, slugOf } from "./article";
import { AppError } from "./errors";
import { saveMedia } from "./media";
import { accessOf, PLANS, takeDrafts, takeExtra, up } from "./plans";
import { htmlToText, safeFetch } from "./safe-fetch";
import { checkSite, DESCRIPTION, isPrivate, MAX_PAGES, look, readable, siteOf, TITLE, watch } from "./seo";
import { canTestSpeed, testSpeed } from "./speed";
import { areasOf, cleanOf, scoreOf } from "./site-score";
import { research } from "./source";
import { getBrand } from "./versions";
import { googleOf, refreshGoogle, searchesOf } from "./google";
import { keep, setupOf } from "./search-setup";
import { report } from "./trouble";

const { searchChecks: checks, articles } = schema;
export { keep, setupOf };
/** Older checks are dropped: the last ones are enough to see which way things go. */
const KEEP = 12;
export const MAX_QUESTIONS = 30, MAX_RIVALS = Math.max(...PLANS.map((p) => p.rivals));
/** How many pages a check reads and how many competitors it watches, under this brand's plan. */
const reach = async (workspaceId: string) => { const { plan } = await accessOf(workspaceId); return { plan, pages: plan?.pages ?? MAX_PAGES, rivals: plan?.rivals ?? PLANS[0].rivals }; };
/** How many questions this brand's plan asks each week. */
export const trackedBy = async (workspaceId: string) => (await accessOf(workspaceId)).plan?.tracked ?? 5;

type Row<T> = { id: string; result: T; createdAt: Date };
type Kind = "seo" | "aeo" | "geo";
export async function history<T>(workspaceId: string, kind: Kind) {
  return (await (await getDb()).select({ id: checks.id, result: checks.result, createdAt: checks.createdAt }).from(checks).where(and(eq(checks.workspaceId, workspaceId), eq(checks.kind, kind))).orderBy(desc(checks.createdAt), desc(checks.id)).limit(KEEP)) as Row<T>[];
}
export async function add(workspaceId: string, kind: Kind, result: SeoResult | AeoResult | GeoResult) {
  const db = await getDb();
  await db.insert(checks).values({ workspaceId, kind, result });
  const last = await history(workspaceId, kind);
  await db.delete(checks).where(and(eq(checks.workspaceId, workspaceId), eq(checks.kind, kind), notInArray(checks.id, last.map((x) => x.id))));
}

// ---------- SEO ----------
const seoCount = (r: SeoResult) => ({ fix: r.issues.filter((i) => i.level === "fix").length, improve: r.issues.filter((i) => i.level === "improve").length });
export async function seoOf(workspaceId: string) {
  const [{ link, auto, rivals }, rows, most] = await Promise.all([setupOf(workspaceId), history<SeoResult>(workspaceId, "seo"), reach(workspaceId)]);
  const [last, ...before] = rows;
  const here = (r: Row<SeoResult>) => new URL(r.result.link).host === new URL(last.result.link).host;
  // Only the same site can be compared.
  const old = last && before.find(here);
  // A new check starts without a speed test, so the last one stays until there is another.
  const speed = last && rows.find((r) => here(r) && r.result.speed)?.result.speed;
  return { link, canTestSpeed: canTestSpeed(), pages: most.pages, watches: most.rivals, scores: last ? rows.filter(here).map((r) => ({ score: scoreOf(r.result), at: r.createdAt })).reverse() : [], every: everyOf(auto, "seo"), rivals: rivals.map(({ known, ...r }) => ({ ...r, pages: known.length })), check: last ? { ...last.result, speed, ...seoCount(last.result), score: scoreOf(last.result), clean: cleanOf(last.result), areas: areasOf(last.result), checkedAt: last.createdAt, before: old ? { ...seoCount(old.result), score: scoreOf(old.result), checkedAt: old.createdAt } : null } : null };
}
export async function runSeo(workspaceId: string, link?: string) {
  const at = link?.trim() || (await setupOf(workspaceId)).link;
  if (!at) throw new AppError("invalid", "Add the address of your website first.");
  const result = await checkSite(at, (await reach(workspaceId)).pages);
  await keep(workspaceId, { link: result.link });
  await add(workspaceId, "seo", result);
  await ran(workspaceId, "seo");
  await Promise.all([watchRivals(workspaceId), refreshGoogle(workspaceId).catch(() => {})]); // not everyone connected Google
  return seoOf(workspaceId);
}

/** Google's speed test of the home page, kept with the last check. */
export async function runSpeed(workspaceId: string) {
  const [last] = await history<SeoResult>(workspaceId, "seo");
  if (!last) throw new AppError("conflict", "Check your site first.");
  const speed = await testSpeed(last.result.link);
  await (await getDb()).update(checks).set({ result: { ...last.result, speed } }).where(eq(checks.id, last.id));
  return seoOf(workspaceId);
}

async function watchRivals(workspaceId: string) {
  const { rivals } = await setupOf(workspaceId);
  if (!rivals.length) return;
  const mine = rivals.slice(0, (await reach(workspaceId)).rivals); // on a smaller plan the rest waits
  const next = await eachLimited(mine, 5, watch);
  await keep(workspaceId, { rivals: [...next.map((r, i) => (r.status === "fulfilled" ? r.value : { ...rivals[i], problem: r.reason instanceof AppError ? r.reason.message : "It couldn't be read this time." })), ...rivals.slice(mine.length)] });
}
/** The sites to compare with. Ones that were there before keep what is known about them. */
export async function setRivals(workspaceId: string, links: string[]) {
  const s = await setupOf(workspaceId);
  const host = (l: string) => hostOf(l).replace(/^www\./, "");
  const next = new Map<string, Rival>();
  for (const l of links.map((x) => x.trim()).filter(Boolean)) {
    const link = siteOf(l).toString();
    if (host(link) === host(s.link)) throw new AppError("invalid", "That's your own site. Add a competitor's.");
    next.set(host(link), s.rivals.find((r) => host(r.link) === host(link)) ?? { link, known: [], fresh: [], checkedAt: null });
  }
  const { plan, rivals: most } = await reach(workspaceId);
  if (next.size > most) throw new AppError(most < MAX_RIVALS ? "plan" : "invalid", `${most < MAX_RIVALS && plan ? `${plan.name} watches` : "WePosted watches"} up to ${most} competitors.${plan ? up(plan) : ""}`);
  await keep(workspaceId, { rivals: [...next.values()] });
  await watchRivals(workspaceId);
  return seoOf(workspaceId);
}

const HEADS = ["title", "description", "same-title", "same-description", "long-title"];
/** New titles and descriptions for the pages that need one. The person puts them on the site. */
export async function rewriteSeo(workspaceId: string) {
  const [last] = await history<SeoResult>(workspaceId, "seo");
  if (!last) throw new AppError("conflict", "Check your site first.");
  // First the pages Google shows a lot and nobody opens, then the ones that lack a title or description.
  const quiet = (await googleOf(workspaceId)).numbers?.search?.quiet.map((p) => p.name) ?? [];
  const need = [...new Set([...quiet, ...last.result.issues.filter((i) => HEADS.includes(i.id)).flatMap((i) => i.pages.map((p) => p.url))])].slice(0, 10);
  if (!need.length) throw new AppError("conflict", "Every page already has a title and a description of its own.");
  const read = await eachLimited(need, 5, async (url) => ({ url, text: htmlToText((await safeFetch(url, { maxBytes: 1_500_000, truncate: true, timeoutMs: 12_000 })).body.toString("utf8")).slice(0, 3000) }));
  const pages = read.flatMap((r) => (r.status === "fulfilled" && r.value.text.trim() ? [r.value] : []));
  if (!pages.length) throw new AppError("invalid", "None of those pages could be read just now. Try again in a minute.");
  const giveBack = await takeDrafts(workspaceId, "seo", 1);
  try {
    const rewrites = await rewriteHeads(await getBrand(workspaceId), pages);
    await (await getDb()).update(checks).set({ result: { ...last.result, rewrites } }).where(eq(checks.id, last.id));
  } catch (e) { await giveBack(); throw e; }
  return seoOf(workspaceId);
}
export { DESCRIPTION, TITLE };

// ---------- GEO ----------
type Answers = GeoResult["answers"];
/** Who the answers name, most often first, with the brand among them. */
export function shareOf(name: string, answers: Answers): { name: string; answers: number; you: boolean }[] {
  const n = new Map<string, { name: string; answers: number; you: boolean }>();
  for (const a of answers) for (const x of a.others.filter((o, i, all) => all.findIndex((y) => y.toLowerCase() === o.toLowerCase()) === i)) { const k = x.toLowerCase(); n.set(k, { name: n.get(k)?.name ?? x, answers: (n.get(k)?.answers ?? 0) + 1, you: false }); }
  const you = answers.filter((a) => a.named).length;
  return [...(answers.length ? [{ name, answers: you, you: true }] : []), ...n.values()].sort((a, b) => b.answers - a.answers || Number(b.you) - Number(a.you)).filter((x, i) => i < 8 || x.you);
}
/** Pages the answers were read from that aren't the brand's own or a rival's shop window: where a mention could help. */
export function placesOf(site: string, answers: Answers): { url: string; title: string; question: string; answers: number }[] {
  const host = (u: string) => hostOf(u).replace(/^www\./, "");
  const named = answers.flatMap((a) => a.others.map((o) => o.toLowerCase().replace(/[^a-z0-9]/g, ""))).filter((x) => x.length > 2);
  const n = new Map<string, { url: string; title: string; question: string; answers: number }>();
  for (const a of answers) for (const s of a.sources) {
    const h = host(s.url);
    if (!h || h === host(site) || named.some((x) => h.split(".")[0].replace(/-/g, "") === x)) continue;
    const had = n.get(s.url);
    n.set(s.url, { url: s.url, title: had?.title || s.title, question: had?.question ?? a.question, answers: (had?.answers ?? 0) + 1 });
  }
  return [...n.values()].sort((a, b) => b.answers - a.answers).slice(0, 8);
}

type Tally = { named: number; linked: number; asked: number; /** Out of 100: the share of answers that name you. */ score: number };
const tally = (list: Answers): Tally => { const ok = list.filter((a) => !a.failed), named = ok.filter((a) => a.named).length; return { named, linked: ok.filter((a) => a.linked).length, asked: ok.length, score: ok.length ? Math.round((named / ok.length) * 100) : 0 }; };
/** The same for each assistant that answered. */
function eachOf(r: GeoResult) {
  const who = (a: Answers[number]) => a.assistant ?? r.assistant;
  return [...new Set(r.answers.map(who))].map((name) => ({ name, ...tally(r.answers.filter((a) => who(a) === name)) })).filter((x) => x.asked);
}
const geoCount = (r: GeoResult) => ({ ...tally(r.answers), by: eachOf(r) });
/** How many changes one check suggests at most, and how many a day it asks for. */
const FIXES = 14, A_DAY = 2;
const isToday = (at?: string) => at?.slice(0, 10) === new Date().toISOString().slice(0, 10);
export function fixesOf(all: GeoFix[] = []) {
  const open = all.filter((f) => !f.state), done = all.filter((f) => f.state === "done"), today = Math.max(0, A_DAY - done.filter((f) => isToday(f.at)).length);
  return { today: open.slice(0, today), more: open.slice(today), done: done.length };
}
export async function geoOf(workspaceId: string) {
  const [{ link, name, questions, auto }, rows, tracked] = await Promise.all([setupOf(workspaceId), history<GeoResult>(workspaceId, "geo"), trackedBy(workspaceId)]);
  const [last, ...before] = rows;
  const now = last && geoCount(last.result), old = before.map((r) => ({ ...geoCount(r.result), checkedAt: r.createdAt })).filter((r) => r.asked);
  // Only the same assistants can be compared.
  const same = old.find((o) => now && o.by.map((b) => b.name).sort().join() === now.by.map((b) => b.name).sort().join());
  const answers = last?.result.answers.filter((a) => !a.failed) ?? [];
  return {
    every: everyOf(auto, "geo"), tracked, share: shareOf(name, answers), places: placesOf(last?.result.link ?? link, answers),
    link, name, questions, assistant: aiName(), // empty when this server has no AI to ask
    asks: askers().map((x) => x.name), fixes: fixesOf(last?.result.fixes),
    check: last ? { ...last.result, ...now!, checkedAt: last.createdAt, before: same ? { score: same.score, checkedAt: same.checkedAt } : null, by: now!.by.map((b) => ({ ...b, before: old.flatMap((o) => o.by.filter((x) => x.name === b.name).map((x) => x.score))[0] ?? null })) } : null,
    history: rows.map((r) => ({ ...geoCount(r.result), checkedAt: r.createdAt })).filter((r) => r.asked),
  };
}

/** The pages of their own that the agents read before they write or ask anything. */
export async function material(workspaceId: string) {
  const s = await setupOf(workspaceId);
  const read = s.link ? await research(s.link).then((r) => r.pages, () => []) : [];
  const pages = [...(s.brand.about ? [{ url: "", text: s.brand.about }] : []), ...read];
  return { ...s, pages };
}
export const NOTHING = "Add your website first, or say what you do in Brand voice.";

export async function suggestQuestions(workspaceId: string, i: { link?: string; name?: string } = {}) {
  if (i.link?.trim()) siteOf(i.link);
  if (i.link?.trim() || i.name?.trim()) await keep(workspaceId, { ...(i.link?.trim() ? { link: i.link.trim() } : {}), ...(i.name?.trim() ? { name: i.name.trim() } : {}) });
  const m = await material(workspaceId);
  if (!m.pages.length) throw new AppError("invalid", NOTHING);
  const questions = await buyerQuestions(m.brand, m.name, m.pages, await trackedBy(workspaceId));
  if (!questions.length) throw new AppError("unavailable", "No good questions came out of your pages. Write one of your own.");
  await keep(workspaceId, { questions });
  return geoOf(workspaceId);
}

export async function runGeo(workspaceId: string, i: { link?: string; name?: string; questions?: string[] }) {
  const s = await setupOf(workspaceId);
  const link = i.link?.trim() || s.link;
  const name = i.name?.trim() || s.name;
  const questions = [...new Set((i.questions ?? s.questions).map((q) => q.trim()).filter(Boolean))].slice(0, await trackedBy(workspaceId));
  if (!link && !questions.length) throw new AppError("invalid", "Add your website or a question first.");
  const told = questions.find((q) => says(q, name));
  if (told) throw new AppError("invalid", `Leave ${name} out of "${told}". The check is whether the AI names you by itself.`);
  if (link) siteOf(link);
  await keep(workspaceId, { questions, name, ...(link ? { link } : {}) });
  const asking = questions.length > 0 && aiMode() !== "demo";
  const giveBack = asking ? await takeExtra(workspaceId, "question", questions.length) : null;
  try {
    const [site, answers] = await Promise.all([
      link ? readable(link).catch((e) => { if (!asking) throw e; return null; }) : null,
      asking ? askAround(workspaceId, name, link, questions) : [],
    ]);
    const good = new Set(answers.filter((a) => !a.failed).map((a) => a.question)).size;
    if (giveBack && good < questions.length) { await giveBack(); if (good) await takeExtra(workspaceId, "question", good).catch(() => {}); } // questions that failed cost nothing
    await add(workspaceId, "geo", { link: site?.link ?? link, name, readers: site?.readers ?? null, words: site?.words ?? null, assistant: aiName(), answers, fixes: await findFixes(workspaceId, link, site?.readers ?? null, answers) });
    await ran(workspaceId, "geo");
  } catch (e) { await giveBack?.(); throw e; }
  return geoOf(workspaceId);
}

/** What to change on their own pages after a check. Without it the answers can still be read, so a failure only leaves it empty. */
async function findFixes(workspaceId: string, link: string, readers: GeoResult["readers"], answers: Answers): Promise<GeoFix[]> {
  const shut = readers?.filter((r) => !r.allowed && r.id !== "Googlebot") ?? [];
  const list: Omit<GeoFix, "id">[] = shut.length ? [{ title: `Let ${shut.length === 1 ? shut[0].name : `${shut.length} AI crawlers`} read your site`, why: "Your robots.txt keeps them out, so their assistants can't quote your pages.", page: new URL("/robots.txt", siteOf(link)).toString(), place: "Above the rules for everyone", text: shut.map((r) => `User-agent: ${r.id}\nAllow: /`).join("\n\n") }] : [];
  const ok = answers.filter((a) => !a.failed);
  if (ok.length && link) try {
    const [m, [last]] = await Promise.all([material(workspaceId), history<GeoResult>(workspaceId, "geo")]);
    // A question everyone named them for needs nothing.
    const missed = [...new Set(ok.filter((a) => !a.named).map((a) => a.question))].map((question) => ({ question, others: [...new Set(ok.filter((a) => a.question === question).flatMap((a) => a.others))] }));
    const had = last?.result.fixes?.filter((f) => f.state).map((f) => f.title) ?? [];
    if (m.pages.some((p) => p.url)) list.push(...(await geoFixes(m.brand, { name: m.name, pages: m.pages, missed, had, many: FIXES - list.length })));
  } catch (e) { if (!(e instanceof AppError)) await report("AI answer fixes", e); }
  return list.map((f) => ({ id: crypto.randomUUID().slice(0, 8), ...f }));
}
/** Say that a change is made, isn't wanted, or is open again. */
export async function markFix(workspaceId: string, id: string, state: "done" | "skipped" | "open") {
  const [last] = await history<GeoResult>(workspaceId, "geo");
  if (!last?.result.fixes?.some((f) => f.id === id)) throw new AppError("not_found", "That change isn't among the last check's any more.");
  const fixes = last.result.fixes.map(({ state: was, at, ...f }): GeoFix => (f.id !== id ? { ...f, ...(was ? { state: was, at } : {}) } : state === "open" ? f : { ...f, state, at: new Date().toISOString() }));
  await (await getDb()).update(checks).set({ result: { ...last.result, fixes } }).where(eq(checks.id, last.id));
  return geoOf(workspaceId);
}

/** A message to the page's owner, asking for a mention. It is only written: the person sends it. */
export async function writePitch(workspaceId: string, url: string) {
  const m = await setupOf(workspaceId);
  const { places } = await geoOf(workspaceId);
  const place = places.find((p) => p.url === url);
  if (!place) throw new AppError("not_found", "That page isn't among the ones the last answers read.");
  const text = htmlToText((await safeFetch(url, { maxBytes: 1_500_000, truncate: true, timeoutMs: 12_000 })).body.toString("utf8")).slice(0, 8000);
  const giveBack = await takeDrafts(workspaceId, "pitch", 1);
  try { return { url, ...(await pitch(m.brand, { name: m.name, site: m.link, page: { url, text }, question: place.question })) }; } catch (e) { await giveBack(); throw e; }
}

/** An llms.txt made of what the site's own pages say about themselves. */
export async function llmsFor(workspaceId: string): Promise<string> {
  const { link, name, brand } = await setupOf(workspaceId);
  if (!link) throw new AppError("invalid", "Add the address of your website first.");
  const [last] = await history<SeoResult>(workspaceId, "seo");
  const same = last && hostOf(last.result.link) === hostOf(link) && Date.now() - +last.createdAt < 7 * 86400_000;
  const site = same ? last.result : await checkSite(link, (await reach(workspaceId)).pages);
  const hidden = new Set(site.issues.filter((i) => ["noindex", "broken"].includes(i.id)).flatMap((i) => i.pages.map((p) => p.url)).concat(site.pages.map((p) => p.url).filter(isPrivate)));
  const one = (t: string) => t.replace(/\s+/g, " ").trim();
  const [home, ...rest] = site.pages;
  const about = one(brand.message || home?.description || brand.about).slice(0, 400);
  return [`# ${name}`, about && `> ${about}`, ["## Pages", ...[home, ...rest].filter((p) => p && p.title && !hidden.has(p.url)).map((p) => `- [${one(p.title).replace(/[[\]]/g, "")}](${p.url})${p.description ? `: ${one(p.description)}` : ""}`)].join("\n")].filter(Boolean).join("\n\n") + "\n";
}

// ---------- Writer ----------
/** Every page of theirs the last SEO check read that people can find, so articles can link to it. */
async function sitePages(workspaceId: string, link: string, but: string[] = []) {
  const [last] = await history<SeoResult>(workspaceId, "seo");
  if (!last || hostOf(last.result.link) !== hostOf(link)) return [];
  const no = new Set([...but, ...last.result.issues.filter((i) => ["noindex", "broken"].includes(i.id)).flatMap((i) => i.pages.map((p) => p.url))]);
  return last.result.pages.filter((p) => p.title && !no.has(p.url) && !isPrivate(p.url)).slice(0, 50);
}
/** The picture at the top, made with the article. Without one the article is still good, so a failure is only written down. */
async function withPicture(row: typeof articles.$inferSelect) {
  if (!canDraw()) return row;
  try {
    const file = await drawFor(row.workspaceId, { about: "", text: `${row.title}\n\n${row.body}`, shape: "wide" });
    const [saved] = await (await getDb()).update(articles).set({ mediaId: file.id }).where(eq(articles.id, row.id)).returning();
    return saved ?? row;
  } catch (e) { if (!(e instanceof AppError)) await report("article picture", e); return row; }
}
export async function suggestTopics(workspaceId: string) {
  const m = await material(workspaceId);
  if (!m.pages.length) throw new AppError("invalid", NOTHING);
  const [{ numbers }, [geo], written] = await Promise.all([googleOf(workspaceId), history<GeoResult>(workspaceId, "geo"), (await getDb()).select({ title: articles.title, phrase: articles.phrase }).from(articles).where(eq(articles.workspaceId, workspaceId)).orderBy(desc(articles.createdAt)).limit(60)]);
  const topics = await articleTopics(m.brand, m.pages, geo?.result.answers.filter((a) => !a.failed && !a.named).map((a) => a.question) ?? [], written.flatMap((w) => [w.phrase, w.title]).filter(Boolean), numbers?.search?.near.map((n) => n.name) ?? []);
  if (!topics.length) throw new AppError("unavailable", "No new topics came out of your pages. Type the search you want to answer instead.");
  await keep(workspaceId, { topics });
  return topics;
}

export async function newArticle(workspaceId: string, i: { phrase: string; notes: string; tone?: string; picture?: boolean }) {
  const m = await material(workspaceId);
  if (!m.pages.length && !i.notes.trim()) throw new AppError("invalid", `${NOTHING} Or add notes for this article.`);
  if (aiMode() === "demo") throw new AppError("unavailable", "Writing isn't switched on yet. It needs an AI key on the server.");
  const giveBack = await takeExtra(workspaceId, "article");
  let row: typeof articles.$inferSelect;
  try {
    const a = await writeArticle(m.brand, { ...i, pages: m.pages, site: await sitePages(workspaceId, m.link, m.pages.map((p) => p.url)) });
    [row] = await (await getDb()).insert(articles).values({ workspaceId, phrase: i.phrase, ...a, sources: m.pages.map((p) => p.url).filter(Boolean) }).returning();
    if (m.topics.some((t) => t.phrase === i.phrase)) await keep(workspaceId, { topics: m.topics.filter((t) => t.phrase !== i.phrase) });
  } catch (e) { await giveBack(); throw e; }
  return i.picture === false ? row : withPicture(row);
}

/** Bring a page that is already online up to date. The new text is an article of its own: the page changes only when they put it there. */
export async function refreshArticle(workspaceId: string, i: { url: string; phrase?: string; notes: string; tone?: string; /** Said in the feed when nobody asked for it. */ why?: string }) {
  if (aiMode() === "demo") throw new AppError("unavailable", "Writing isn't switched on yet. It needs an AI key on the server.");
  const m = await material(workspaceId);
  const url = siteOf(i.url).toString();
  if (!m.link) throw new AppError("invalid", "Add the address of your website first.");
  const host = (u: string) => hostOf(u).replace(/^www\./, "");
  if (host(url) !== host(m.link)) throw new AppError("invalid", `Pick a page on ${host(m.link)}.`);
  const page = await safeFetch(url, { maxBytes: 1_500_000, truncate: true, timeoutMs: 20_000 });
  const html = page.body.toString("utf8");
  const text = htmlToText(html).slice(0, 24_000);
  if (text.length < 200) throw new AppError("invalid", "There isn't enough text on that page to work from.");
  const now = look(html, page.url), links = [...new Set(now.links)].slice(0, 60);
  const searches = await searchesOf(workspaceId, page.url);
  // Without a search to answer, it is the one people already find the page with.
  const phrase = i.phrase?.trim() || searches[0]?.name || now.title;
  if (!phrase) throw new AppError("invalid", "Say which search this page should answer.");
  const giveBack = await takeExtra(workspaceId, "article");
  try {
    const a = await writeArticle(m.brand, { phrase, notes: i.notes, tone: i.tone, pages: m.pages.filter((p) => p.url !== page.url), site: await sitePages(workspaceId, m.link, [page.url, ...m.pages.map((p) => p.url)]), old: { url: page.url, text, links, searches } });
    const slug = new URL(page.url).pathname.split("/").filter(Boolean).at(-1) ?? a.slug; // its address stays
    const [row] = await (await getDb()).insert(articles).values({ workspaceId, phrase, ...a, slug, url: page.url, why: i.why ?? "", sources: [page.url, ...m.pages.map((p) => p.url).filter((u) => u && u !== page.url)] }).returning();
    return row;
  } catch (e) { await giveBack(); throw e; }
}

const A_WHILE = 90 * 86400_000;
/** Bring the page that lost the most clicks up to date, if it wasn't in the last three months. A page that can't be read makes room for the next. */
async function turnRefresh(workspaceId: string) {
  const g = await googleOf(workspaceId);
  if (!g.connected || g.expired || !g.site || !g.refresh.allowed) return null;
  const { numbers } = await refreshGoogle(workspaceId).catch(() => g);
  const bare = (u: string) => u.replace(/[#?].*$/, "").replace(/\/$/, "");
  const done = new Set((await (await getDb()).select({ url: articles.url, sources: articles.sources }).from(articles).where(and(eq(articles.workspaceId, workspaceId), gte(articles.createdAt, new Date(Date.now() - A_WHILE))))).flatMap((a) => (a.url ? [a.url, ...a.sources.slice(0, 1)] : [])).map(bare));
  for (const p of numbers?.search?.falling ?? []) {
    if (done.has(bare(p.name))) continue;
    try {
      const a = await refreshArticle(workspaceId, { url: p.name, notes: "", why: `This page got ${p.clicks} clicks from Google in the last four weeks, down from ${p.before} in the four before. Here is a new version to read.` });
      return { title: `A page is losing clicks, and a new version is ready: ${a.title}`, body: "It's in the Agents Feed. Your page only changes when you put it there." };
    } catch (e) { if (!(e instanceof AppError) || e.code === "plan" || e.code === "unavailable") throw e; }
  }
  return null;
}

/** What an agent does on its own turn, and what to tell the person. Null when there is nothing worth reading. */
export async function turn(workspaceId: string, agent: AutoAgent): Promise<{ title: string; body: string } | null> {
  if (agent === "seo") {
    const old = (await seoOf(workspaceId)).check;
    const { check, rivals } = await runSeo(workspaceId);
    if (canTestSpeed()) await runSpeed(workspaceId).catch(() => {}); // the check stands without it
    const had = new Set(old?.issues.map((i) => i.id));
    const issues = check!.issues.filter((i) => !had.has(i.id));
    const pages = rivals.flatMap((r) => r.fresh.filter((f) => f.seen === r.checkedAt));
    if (!issues.length && !pages.length) return null;
    return { title: issues.length ? `New on your site: ${issues[0].title.toLowerCase()}${issues.length > 1 ? `, and ${issues.length - 1} more` : ""}` : `A competitor added ${pages.length === 1 ? "a page" : `${pages.length} pages`}`, body: issues.length ? issues[0].how : pages[0].url };
  }
  if (agent === "geo") {
    const { check } = await runGeo(workspaceId, {});
    if (!check?.asked) return null;
    const by = check.before ? check.score - check.before.score : 0;
    return { title: `AI visibility ${check.score} out of 100${by ? `, ${by > 0 ? "up" : "down"} ${Math.abs(by)}` : ""}`, body: `Named in ${check.named} of ${check.asked} answers.${check.fixes?.length ? " There are changes ready to paste." : ""}` };
  }
  if (agent === "aeo") return (await import("./aeo")).turnAeo(workspaceId);
  if (agent === "refresh") return turnRefresh(workspaceId);
  if (agent === "code") return (await import("./code")).turnCode(workspaceId);
  if (agent === "reddit") {
    const { found, drafted } = await (await import("./reddit")).lookAndReply(workspaceId);
    return found ? { title: `${found === 1 ? "A Reddit thread" : `${found} Reddit threads`} you could answer`, body: drafted ? `A reply for “${drafted}” is ready to read.` : "" } : null;
  }
  const { topics } = await setupOf(workspaceId);
  const [next] = topics.length ? topics : await suggestTopics(workspaceId);
  const a = await newArticle(workspaceId, { phrase: next.phrase, notes: "" });
  return { title: `An article to read: ${a.title}`, body: "" };
}

/** Change one part of an article, and leave the rest alone. */
export async function changePart(workspaceId: string, row: typeof articles.$inferSelect, i: { part: number; how: string }) {
  const parts = sections(row.body);
  const part = parts[i.part];
  if (!part) throw new AppError("not_found", "That part isn't there any more. Reload the page.");
  const { brand } = await setupOf(workspaceId);
  const [text] = await edit(brand, { action: "custom", text: part.text, instruction: `${i.how}. This is one part of a longer article called "${row.title}". Keep the Markdown${part.heading ? " and start with a ## heading" : ", without a heading"}. Keep its links. Add no facts, numbers or links that aren't in it.` });
  const links = [...part.text.matchAll(/\]\((https?:[^\s)]+)/g)].map((m) => m[1]);
  parts[i.part] = { ...part, text: `${onlyKnownLinks(text, links).trim()}\n\n` };
  const [saved] = await (await getDb()).update(articles).set({ body: parts.map((p) => p.text).join("").trim(), updatedAt: new Date() }).where(eq(articles.id, row.id)).returning();
  return saved;
}

/**
 * Make a picture from what the person describes, or from the text it goes with. `change` makes it again with one thing different.
 * It goes to the brand's files with its description, and counts as one picture, however it came about.
 */
export async function drawFor(workspaceId: string, i: { about: string; text?: string; change?: string; look?: Look; shape: PictureShape }) {
  const text = i.text?.trim().slice(0, 6000) ?? "", change = i.change?.trim() ?? "";
  if (!i.about && text.length < 3) throw new AppError("invalid", "Say what the picture should show, or write the post first.");
  if (!canDraw()) throw new AppError("unavailable", "Making pictures needs an OpenAI key on the server.");
  const { brand } = await setupOf(workspaceId);
  const giveBack = await takeExtra(workspaceId, "picture");
  try {
    const scene = i.about && !change ? i.about : await sceneFor(workspaceId, { text, about: i.about, change });
    const data = await draw(workspaceId, pictureOf(scene, i.look ?? "illustration", brand.audience || brand.about), i.shape);
    return await saveMedia(workspaceId, data, `${slugOf(scene).slice(0, 60) || "picture"}.jpg`, scene.slice(0, 1000));
  } catch (e) { await giveBack(); throw e; }
}
