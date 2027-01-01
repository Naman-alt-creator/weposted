// The SEO agent's answer check, called aeo in the code. AEO is answer engine optimisation: a page is quoted as the answer when it gives one. This looks at the brand's own pages; the GEO agent asks an AI from outside.
import { findAnswers, peopleAsk } from "@/ai/aeo";
import { aiMode, aiName } from "@/ai/ask";
import { eachLimited } from "@/ai/writer";
import type { AeoResult, SeoResult } from "@/db/schema";
import { everyOf, ran } from "./auto";
import { AppError } from "./errors";
import { googleOf } from "./google";
import { hostOf } from "./links";
import { takeExtra } from "./plans";
import { htmlToText, safeFetch } from "./safe-fetch";
import { add, history, keep, material, NOTHING, setupOf } from "./search";
import { siteOf } from "./seo";
import { research } from "./source";

export const MAX_ASKS = 10;
const PAGES = 10, EACH = 6000, ALL = 40_000, DAY = 86400_000;
const count = (r: AeoResult) => ({ direct: r.answers.filter((a) => a.fit === "direct").length, asked: r.answers.length });

export async function aeoOf(workspaceId: string) {
  const [s, rows] = await Promise.all([setupOf(workspaceId), history<AeoResult>(workspaceId, "aeo")]);
  const [last] = rows;
  return {
    link: s.link, name: s.name, questions: s.asks, every: everyOf(s.auto, "aeo"), assistant: aiName(),
    check: last ? { ...last.result, ...count(last.result), checkedAt: last.createdAt } : null,
    history: rows.map((r) => ({ ...count(r.result), checkedAt: r.createdAt })),
  };
}

/** Searches from the brand's own Search Console that ask something. */
const asksSomething = (q: string) => /^(what|how|why|when|where|who|which|is|are|can|does|do|should)\b|\b(vs|versus|cost|price|pricing|difference)\b/i.test(q);

export async function suggestAsks(workspaceId: string, link?: string) {
  if (link?.trim()) await keep(workspaceId, { link: siteOf(link).toString() });
  const m = await material(workspaceId);
  if (!m.pages.length) throw new AppError("invalid", NOTHING);
  const google = (await googleOf(workspaceId)).numbers?.search;
  const searched = [...new Set([...(google?.near ?? []), ...(google?.queries ?? [])].map((q) => q.name).filter(asksSomething))].slice(0, 15);
  const asks = await peopleAsk(m.brand, m.name, m.pages, searched, 8);
  if (!asks.length) throw new AppError("unavailable", "No good questions came out of your pages. Write one of your own.");
  await keep(workspaceId, { asks });
  return aeoOf(workspaceId);
}

const words = (t: string) => new Set(t.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []);
/** The pages most likely to answer, by the words in their address, title and description. The home page always comes along. */
export function likely(pages: SeoResult["pages"], questions: string[], many = PAGES): string[] {
  const [home, ...rest] = pages;
  const asked = questions.map(words);
  const score = (p: SeoResult["pages"][number]) => { const has = words(`${p.url.replace(/^https?:\/\/[^/]+/, "")} ${p.title} ${p.description}`); return asked.reduce((n, q) => n + [...q].filter((w) => has.has(w)).length, 0) + (/faq|help|pric|how|about|feature|docs|guide|compare/i.test(p.url) ? 2 : 0); };
  return [home, ...rest.map((p) => ({ p, s: score(p) })).sort((a, b) => b.s - a.s).slice(0, many - 1).map((x) => x.p)].filter(Boolean).map((p) => p.url);
}
async function read(workspaceId: string, link: string, questions: string[]) {
  const [seo] = await history<SeoResult>(workspaceId, "seo");
  const known = seo && hostOf(seo.result.link) === hostOf(link) && Date.now() - +seo.createdAt < 30 * DAY ? likely(seo.result.pages, questions) : [];
  const got = known.length > 1
    ? (await eachLimited(known, 5, async (url) => ({ url, text: htmlToText((await safeFetch(url, { maxBytes: 1_500_000, truncate: true, timeoutMs: 12_000 })).body.toString("utf8")) }))).flatMap((r) => (r.status === "fulfilled" ? [r.value] : []))
    : (await research(link)).pages;
  let left = ALL;
  return got.flatMap((p) => { const text = p.text.slice(0, Math.min(EACH, left)).trim(); left -= text.length; return text.length > 40 ? [{ url: p.url, text }] : []; });
}

export async function runAeo(workspaceId: string, i: { link?: string; questions?: string[] } = {}) {
  const s = await setupOf(workspaceId);
  const link = i.link?.trim() ? siteOf(i.link).toString() : s.link;
  const questions = [...new Set((i.questions ?? s.asks).map((q) => q.trim()).filter(Boolean))].slice(0, MAX_ASKS);
  if (!link) throw new AppError("invalid", "Add the address of your website first.");
  if (!questions.length) throw new AppError("invalid", "Add a question first, or ask for suggestions.");
  if (aiMode() === "demo") throw new AppError("unavailable", "Reading your pages for answers needs an AI key on the server.");
  await keep(workspaceId, { link, asks: questions });
  const pages = await read(workspaceId, link, questions);
  if (!pages.length) throw new AppError("invalid", "There isn't enough text on your pages to look for answers.");
  const giveBack = await takeExtra(workspaceId, "answer");
  try {
    await add(workspaceId, "aeo", { link, read: pages.length, answers: await findAnswers(s.brand, s.name, pages, questions) });
    await ran(workspaceId, "aeo");
  } catch (e) { await giveBack(); throw e; }
  return aeoOf(workspaceId);
}

/** On its own turn it speaks only when something changed since the last look. */
export async function turnAeo(workspaceId: string) {
  const old = (await aeoOf(workspaceId)).check;
  const { check } = await runAeo(workspaceId);
  if (!check || (old && old.direct === check.direct && old.asked === check.asked)) return null;
  return { title: `Your pages answer ${check.direct} of ${check.asked} questions directly`, body: "" };
}
