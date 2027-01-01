// What happens when someone gives their website: WePosted reads it, writes the documents every agent works from, checks the site, and puts the agents to work.
// Each step is a job of its own, so several run at once and one that fails doesn't stop the rest.
import { eq } from "drizzle-orm";
import { aiMode, askers } from "@/ai/ask";
import { findCompetitors } from "@/ai/strategy";
import { getDb, schema, type DB } from "@/db";
import type { RunStep, StepId } from "@/db/schema";
import { suggestAsks, runAeo } from "./aeo";
import { begin } from "./auto";
import { turnCode } from "./code";
import { linkOf } from "./code-host";
import { AppError } from "./errors";
import { canRetry, enqueue, type Job } from "./jobs";
import { hostOf, websiteOf } from "./links";
import { notify } from "./notify";
import { accessOf } from "./plans";
import { lookAndReply } from "./reddit";
import { keep, newArticle, rewriteSeo, runGeo, runSeo, setRivals, setupOf, suggestQuestions, suggestTopics } from "./search";
import { readSite } from "./source";
import { MAX_PAGES } from "./seo";
import { addToPlan, applyStrategy, findStrategy, makeStrategy } from "./strategy";
import { getBrand } from "./versions";
import { writeAhead } from "./week";
import { report } from "./trouble";

const r = schema.siteRuns;
type Run = typeof r.$inferSelect;

/** What runs together. The next group starts when the one before has ended. */
const PHASES: StepId[][] = [["plan", "seo"], ["rivals", "geo"], ["posts", "fixes", "aeo", "reddit", "writer", "code"]];
export const STEPS: Record<StepId, { name: string; agent: string | null }> = {
  plan: { name: "Strategy", agent: null }, seo: { name: "SEO agent", agent: "seo" }, rivals: { name: "Competitors", agent: null }, geo: { name: "GEO agent", agent: "geo" },
  posts: { name: "Channel agents", agent: null }, fixes: { name: "SEO fixes", agent: "seo" }, aeo: { name: "Answers on your pages", agent: "seo" }, reddit: { name: "Reddit agent", agent: "reddit" }, writer: { name: "Writer agent", agent: "writer" }, code: { name: "Coding agent", agent: "code" },
};
const ENDED = ["done", "skipped", "held", "failed"];
const NO_AI = "Needs an AI key on the server.";
const HELD = "Starts when you choose a plan.";

const show = (row: Run) => ({
  link: row.link, startedAt: row.startedAt, finishedAt: row.finishedAt, running: !row.finishedAt,
  /** Waiting for a plan, or for another try. */
  held: row.steps.some((s) => s.state === "held"), failed: row.steps.some((s) => s.state === "failed"),
  steps: row.steps.map((s) => ({ ...s, name: STEPS[s.id].name, agent: STEPS[s.id].agent })),
});
const find = async (workspaceId: string): Promise<Run | undefined> => (await (await getDb()).select().from(r).where(eq(r.workspaceId, workspaceId)))[0];
export async function analysisOf(workspaceId: string) {
  const row = await find(workspaceId);
  return row ? show(row) : null;
}

const jobKey = (row: Run, step: StepId) => `site:${row.workspaceId}:${row.id}:${step}`;
const queue = (row: Run, step: StepId, tx: DB) => enqueue(row.workspaceId, "site_step", { step, run: row.id }, jobKey(row, step), tx);
/** Change the run while nobody else does, then start whatever is next. */
async function change(workspaceId: string, runId: string | null, how: (steps: RunStep[], row: Run) => RunStep[]): Promise<Run | null> {
  return (await getDb()).transaction(async (t) => {
    const tx = t as unknown as DB;
    const [row] = await tx.select().from(r).where(eq(r.workspaceId, workspaceId)).for("update");
    if (!row || (runId && row.id !== runId)) return null; // another website was started meanwhile
    let steps = how(row.steps, row);
    const at = (id: StepId) => steps.find((s) => s.id === id)!;
    // Without a strategy there is nothing for the agents to work from.
    if (at("plan").state === "failed" && !(await tx.select({ id: schema.strategies.workspaceId }).from(schema.strategies).where(eq(schema.strategies.workspaceId, workspaceId))).length)
      steps = steps.map((s) => (s.state === "waiting" && s.id !== "seo" ? { ...s, state: "skipped", said: ["Needs the strategy first."] } : s));
    const phase = PHASES.find((ids) => ids.some((id) => !ENDED.includes(at(id).state)));
    const finishedAt = phase ? null : row.finishedAt ?? new Date();
    const [saved] = await tx.update(r).set({ steps, finishedAt }).where(eq(r.workspaceId, workspaceId)).returning();
    for (const id of phase ?? []) if (at(id).state === "waiting") await queue(saved, id, tx);
    return saved;
  });
}
const set = (id: StepId, to: Partial<RunStep>, line?: string) => (steps: RunStep[]) => steps.map((s) => (s.id === id ? { ...s, ...to, said: [...(to.said ?? s.said), ...(line ? [line] : [])].slice(-8), at: new Date().toISOString() } : s));

/** Start with a website. Without one, only what failed or waited for a plan is tried again. */
export async function startAnalysis(workspaceId: string, link?: string, wait = false) {
  const db = await getDb(), old = await find(workspaceId);
  // They answered the questions of setup, so the strategy can be written.
  if (old && !link && old.steps.some((s) => s.state === "asking")) return show((await change(workspaceId, old.id, (steps) => steps.map((s) => (s.state === "asking" ? { ...s, state: "waiting" } : s))))!);
  if (old && !old.finishedAt && Date.now() - +old.startedAt < 30 * 60_000 && !link) return show(old);
  if (!link) {
    if (!old) throw new AppError("invalid", "Add the address of your website first.");
    return show((await change(workspaceId, old.id, (steps) => steps.map((s) => (["failed", "held"].includes(s.state) || s.said[0] === "Needs the strategy first." ? { id: s.id, state: "waiting", said: [] } : s))))!);
  }
  const site = websiteOf(link);
  if (!site.link) throw new AppError("invalid", site.why);
  const now = await setupOf(workspaceId);
  // What was looked up for another website doesn't fit this one.
  if (hostOf(now.link) !== hostOf(site.link)) await keep(workspaceId, { link: site.link, name: "", questions: [], topics: [], words: [], asks: [], rivals: [] });
  const steps: RunStep[] = PHASES.flat().map((id) => ({ id, state: wait && id === "plan" ? "asking" : "waiting", said: [] }));
  const values = { id: crypto.randomUUID(), link: site.link, steps, startedAt: new Date(), finishedAt: null };
  await db.insert(r).values({ workspaceId, ...values }).onConflictDoUpdate({ target: r.workspaceId, set: values });
  return show((await change(workspaceId, values.id, (s) => s))!);
}

/** The agents of everyone whose plan just started, and who gave a website before. */
export async function resumeAnalysis(workspaceId: string) {
  const row = await find(workspaceId);
  if (row?.steps.some((s) => s.state === "held")) await startAnalysis(workspaceId);
}

// ---------- The steps ----------
type Say = (line: string) => Promise<unknown>;
/** Returns the last line, or why there was nothing to do. */
type Work = (workspaceId: string, say: Say, link: string) => Promise<string | { skipped: string }>;
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const path = (u: string) => { try { const { pathname } = new URL(u); return pathname.replace(/\/$/, "") || "/"; } catch { return u; } };
const list = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
const paid = async (workspaceId: string) => { if (!(await accessOf(workspaceId)).plan) throw new AppError("plan", HELD); };
const needsAi = () => aiMode() === "demo";
/** The name a new brand gets before anyone knows what it is called. */
const UNNAMED = /^(my brand|.{1,60}'s brand)$/i;

const WORK: Record<StepId, Work> = {
  async plan(workspaceId, say, link) {
    const found = await readSite(link, workspaceId);
    await say(`Read ${many(found.pages.length, "page")}: ${found.pages.map((p) => path(p.url)).join("  ")}`);
    await say("Working out what you do, who it's for and how you sound");
    const { row, name } = await makeStrategy(workspaceId, link, found, say);
    await applyStrategy(workspaceId);
    if (name) {
      const w = schema.workspaces, db = await getDb();
      const [{ now }] = await db.select({ now: w.name }).from(w).where(eq(w.id, workspaceId));
      if (UNNAMED.test(now)) await db.update(w).set({ name }).where(eq(w.id, workspaceId));
      if (!(await setupOf(workspaceId)).name || UNNAMED.test(now)) await keep(workspaceId, { name });
    }
    await say("Wrote your product profile, positioning, brand voice, marketing strategy and content strategy");
    return `${many(row.plan.topics.length, "topic")} and ${many(row.plan.ideas.length, "post idea")} to start from`;
  },
  async seo(workspaceId, say, link) {
    await say(`Checking titles, links, speed, sitemap and robots.txt on up to ${(await accessOf(workspaceId)).plan?.pages ?? MAX_PAGES} pages`);
    const { check } = await runSeo(workspaceId, link);
    return `${many(check!.pages.length, "page")} checked. Score ${check!.score} out of 100, ${check!.fix} to fix and ${check!.improve} to improve`;
  },
  async rivals(workspaceId, say) {
    if (needsAi()) return { skipped: NO_AI };
    const [strategy, s] = [await findStrategy(workspaceId), await setupOf(workspaceId)];
    if (!strategy) return { skipped: "Needs the strategy first." };
    await say("Searching for who buyers compare you with");
    const rivals = await findCompetitors(await getBrand(workspaceId), { name: s.name, site: s.link, plan: strategy.plan });
    if (!rivals.length) return "Found nobody worth comparing with. You can add them yourself";
    await addToPlan(workspaceId, { rivals });
    // The SEO agent says when one of them adds a page.
    const links = rivals.map((x) => x.link).filter(Boolean).slice(0, 3);
    if (links.length && !s.rivals.length) await setRivals(workspaceId, links).catch(() => {});
    return `Compared you with ${list(rivals.map((x) => x.name))}`;
  },
  async geo(workspaceId, say) {
    await paid(workspaceId);
    if (needsAi()) return { skipped: NO_AI };
    if (!(await setupOf(workspaceId)).questions.length) await suggestQuestions(workspaceId);
    const { questions } = await setupOf(workspaceId);
    await say(`Asking ${list(askers().map((a) => a.name))} ${many(questions.length, "question")} your buyers ask`);
    const { check, fixes } = await runGeo(workspaceId, {});
    return `Named in ${check!.named} of ${many(check!.asked, "answer")}. ${many(fixes.today.length + fixes.more.length, "change")} ready to paste`;
  },
  async posts(workspaceId, say) {
    await paid(workspaceId);
    await say("Choosing ideas and times for the next seven days");
    const { started, channels } = await writeAhead(workspaceId);
    return started ? `Writing ${many(started, "post")} for ${list(channels)}` : "The coming days already have posts";
  },
  async fixes(workspaceId, say) {
    await paid(workspaceId);
    if (needsAi()) return { skipped: NO_AI };
    await say("Writing titles and descriptions for the pages that need them");
    try { return `${many((await rewriteSeo(workspaceId)).check?.rewrites?.length ?? 0, "page")} rewritten, ready to paste`; } catch (e) {
      if (e instanceof AppError && e.code === "conflict") return e.message.replace(/\.$/, "");
      throw e;
    }
  },
  async aeo(workspaceId, say) {
    await paid(workspaceId);
    if (needsAi()) return { skipped: NO_AI };
    if (!(await setupOf(workspaceId)).asks.length) await suggestAsks(workspaceId);
    await say("Looking for the questions your pages answer");
    const { check } = await runAeo(workspaceId);
    return `Your pages answer ${check!.direct} of ${many(check!.asked, "question")} directly`;
  },
  async reddit(workspaceId, say) {
    await paid(workspaceId);
    if (needsAi()) return { skipped: NO_AI };
    await begin(workspaceId, "reddit");
    await say("Looking for threads where you could help");
    const { found, drafted } = await lookAndReply(workspaceId);
    return found ? `${many(found, "thread")} found${drafted ? ", 1 reply drafted" : ""}` : "No thread worth answering today";
  },
  async writer(workspaceId, say) {
    await paid(workspaceId);
    if (needsAi()) return { skipped: NO_AI };
    await begin(workspaceId, "writer");
    const { topics } = await setupOf(workspaceId);
    const [next] = topics.length ? topics : await suggestTopics(workspaceId);
    await say(`Writing an article that answers “${next.phrase}”`);
    return `Drafted “${(await newArticle(workspaceId, { phrase: next.phrase, notes: "" })).title}”`;
  },
  async code(workspaceId, say) {
    if (!(await linkOf(workspaceId))?.repo) return { skipped: "Connect GitHub and it proposes site fixes as pull requests." };
    await paid(workspaceId);
    if (needsAi()) return { skipped: NO_AI };
    await say("Turning the findings into a pull request");
    return (await turnCode(workspaceId))?.title ?? "Nothing to change in your code right now";
  },
};

export async function runSiteStep(job: Job) {
  const { workspace_id: workspaceId } = job;
  const id = String(job.payload.step) as StepId, runId = String(job.payload.run);
  const row = await change(workspaceId, runId, set(id, { state: "working", said: [] }));
  if (!row || !(id in WORK)) return;
  const end = (to: Partial<RunStep>, line: string) => change(workspaceId, runId, set(id, to, line));
  let after: Run | null;
  try {
    const said = await WORK[id](workspaceId, (line) => change(workspaceId, runId, set(id, {}, line)), row.link);
    after = typeof said === "string" ? await end({ state: "done" }, said) : await end({ state: "skipped", said: [] }, said.skipped);
  } catch (e) {
    const known = e instanceof AppError;
    if ((!known || e.code === "unavailable") && job.attempts < 2 && canRetry(job, e)) { await change(workspaceId, runId, set(id, {}, "That didn't work. Trying again in half a minute")); throw e; }
    if (!known) await report(`analysis ${id}`, e);
    const held = known && e.code === "plan" && !(await accessOf(workspaceId)).plan;
    after = await end({ state: held ? "held" : known && e.code === "plan" ? "skipped" : "failed", ...(held ? { said: [] } : {}) }, held ? HELD : known ? e.message : "Something went wrong. Try again.");
  }
  if (after?.finishedAt) {
    const did = after.steps.some((s) => PHASES[2].includes(s.id) && s.state === "done");
    await notify(workspaceId, { type: "analysis", title: did ? "Your agents have work for you to read" : "Your site is analysed", body: did ? "Nothing goes out until you say yes." : "Your strategy and site check are on the Home page." });
  }
}
