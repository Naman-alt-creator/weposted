// A week of posts, planned from the approved strategy: ideas, times and drafts. Nothing is scheduled until a person approves the week.
import { and, asc, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { countsAs, moreIdeas, productRoom, sameIdea } from "@/ai/strategy";
import { generateChecked, ideaPrompt, nextShapes } from "@/ai/writer";
import { getDb, schema, type DB } from "@/db";
import type { Brief, Idea, Shape } from "@/db/schema";
import { isConfigured, platform, PLATFORMS, weekly } from "@/platforms";
import { adaptPost, connectedPlatforms } from "./adapt";
import { provenTimes, topicResults } from "./analytics";
import { AppError } from "./errors";
import { canRetry, enqueue, type Job } from "./jobs";
import { notify } from "./notify";
import { accessOf, planFor, takeDraft } from "./plans";
import { scheduleVersion } from "./schedule";
import { setupOf } from "./search-setup";
import { research } from "./source";
import { addDays, dayKey, dayStart, monday, upcomingSlots, type Slot } from "./time";
import { getBrand, getPost, present, type VersionRow } from "./versions";
import { report } from "./trouble";

const w = schema.weeks;
const wp = schema.weekPosts;
const st = schema.strategies;
const v = schema.versions;
export type WeekPost = typeof wp.$inferSelect;

const HOUR = 3600_000;
/** The days for each number of posts a week: workdays first. 0 is Sunday. */
const DAYS: Record<number, number[]> = { 1: [2], 2: [2, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 4, 5], 6: [1, 2, 3, 4, 5, 6], 7: [0, 1, 2, 3, 4, 5, 6] };

/** When to post: spread over the workdays, at the queue's times. With other queue days, those win. */
export function postingTimes(perWeek: number, slots: (Slot & { platform: string | null })[]): Slot[] {
  const days = DAYS[perWeek] ?? DAYS[3];
  if (!slots.length) return days.map((weekday) => ({ weekday, time: "09:00" }));
  const sorted = [...slots].sort((a, b) => Number(!!a.platform) - Number(!!b.platform) || a.time.localeCompare(b.time));
  const first = (list: number[]) => list.flatMap((d) => sorted.find((s) => s.weekday === d) ?? []);
  const best = [...first(days), ...first([1, 2, 3, 4, 5, 6, 0].filter((d) => !days.includes(d)))];
  const more = sorted.filter((s) => !best.some((b) => b.weekday === s.weekday && b.time === s.time));
  return [...best, ...more].slice(0, perWeek).map(({ weekday, time }) => ({ weekday, time }));
}

/** The queue a workspace starts with. */
export const DEFAULT_SLOTS: Slot[] = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, time: "09:00" }));
const untouched = (slots: (Slot & { platform: string | null })[]) => slots.length === DEFAULT_SLOTS.length && DEFAULT_SLOTS.every((d) => slots.some((s) => !s.platform && s.weekday === d.weekday && s.time === d.time));

/** Up to half the posts go out when earlier ones did best, one a day. The rest keep trying other times. */
export function leanOn(proven: Slot[], times: Slot[], others: Slot[]): Slot[] {
  if (!proven.length) return times;
  const oneADay = (list: Slot[], not: Slot[] = []) => list.filter((s, n) => list.findIndex((x) => x.weekday === s.weekday) === n && !not.some((x) => x.weekday === s.weekday));
  const best = oneADay(proven).slice(0, Math.ceil(times.length / 2));
  return [...best, ...oneADay([...times, ...others], best)].slice(0, times.length);
}

async function setup(workspaceId: string) {
  const db = await getDb();
  const [[workspace], [strategy], slots, channels] = await Promise.all([
    db.select().from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId)),
    db.select().from(st).where(eq(st.workspaceId, workspaceId)),
    db.select().from(schema.queueSlots).where(eq(schema.queueSlots.workspaceId, workspaceId)),
    regular(workspaceId),
  ]);
  /** What has to happen before a week can be planned. */
  const needs = !strategy ? "strategy" as const : !strategy.approvedAt ? "approval" as const : !channels.length ? "channel" as const : null;
  const times = postingTimes(strategy?.plan.perWeek ?? 3, slots);
  // Times the person chose themselves win over anything learned.
  const proven = needs || !untouched(slots) ? [] : await provenTimes(workspaceId, workspace.timezone);
  return { workspace, strategy, times: leanOn(proven, times, slots), provenTimes: proven.length > 0, channels, needs };
}
/** The connected channels that get a post every time. */
const regular = async (workspaceId: string) => (await connectedPlatforms(workspaceId)).filter(weekly);
/** Where drafts are written for: the connected channels, or the first two that can post by themselves until there is one. */
async function writesFor(workspaceId: string): Promise<string[]> {
  const mine = await regular(workspaceId);
  if (mine.length) return mine;
  const auto = PLATFORMS.filter((p) => p.publishing === "api"), ready = auto.filter(isConfigured);
  return (ready.length ? ready : auto).slice(0, 2).map((p) => p.id);
}
type Setup = Awaited<ReturnType<typeof setup>>;
const NEEDS = { strategy: "Make a strategy first. The week is planned from it.", approval: "Approve your strategy first. The week is planned from it.", channel: "Connect a channel first, so WePosted knows where the posts go." };

/** Days that already have something going out. Another post there would be one too many. */
async function busyDays(workspaceId: string, tz: string, from: Date, to: Date): Promise<Set<string>> {
  const at = sql<string>`coalesce(${v.publishedAt}, ${v.scheduledAt})`;
  const rows = await (await getDb()).select({ at }).from(v).where(and(eq(v.workspaceId, workspaceId), inArray(v.status, ["scheduled", "publishing", "published"]), sql`${at} >= ${from.toISOString()}::timestamptz`, sql`${at} < ${to.toISOString()}::timestamptz`));
  return new Set(rows.map((r) => dayKey(r.at, tz)));
}

/** The free posting times in a week, at least an hour away. */
async function openTimes(x: Setup, starts: string, now: Date): Promise<Date[]> {
  const tz = x.workspace.timezone;
  const [from, to] = [dayStart(starts, tz), dayStart(addDays(starts, 7), tz)];
  const busy = await busyDays(x.workspace.id, tz, from, to);
  const start = new Date(Math.max(+from - 1, +now + HOUR));
  return [...upcomingSlots(x.times, tz, start, 7)].filter((at) => at < to && !busy.has(dayKey(at, tz)));
}

const thisWeek = (tz: string, now: Date) => monday(dayKey(now, tz));
const rowsOfWeek = async (workspaceId: string, starts: string) => (await getDb()).select().from(wp).where(and(eq(wp.workspaceId, workspaceId), eq(wp.starts, starts))).orderBy(asc(wp.at), asc(wp.id));
const findWeek = async (workspaceId: string, starts: string) => (await (await getDb()).select().from(w).where(and(eq(w.workspaceId, workspaceId), eq(w.starts, starts))))[0];

/** A week that only holds a post about a release hasn't been planned. */
const plannedWeek = async (workspaceId: string, starts: string) => {
  const week = await findWeek(workspaceId, starts);
  return week && (week.status !== "planned" || week.approvedAt || (await rowsOfWeek(workspaceId, starts)).some((i) => !i.link)) ? week : undefined;
};

/** The week someone means: the one asked for, else the one waiting for them, else the first with enough days left. */
async function pickWeek(x: Setup, asked: string | undefined, now: Date): Promise<string> {
  if (asked) return monday(asked);
  const [a, b] = [thisWeek(x.workspace.timezone, now), addDays(thisWeek(x.workspace.timezone, now), 7)];
  const [first, second] = [await plannedWeek(x.workspace.id, a), await plannedWeek(x.workspace.id, b)];
  if (first && !first.approvedAt) return a;
  if (second) return b;
  if (first) return a;
  return (await openTimes(x, a, now)).length * 2 >= x.times.length ? a : b;
}

export type WeekState = "none" | "writing" | "ready" | "approved" | "failed";

/** A week with everything needed to read, change and approve it. */
export async function showWeek(workspaceId: string, asked?: string, now = new Date()) {
  const x = await setup(workspaceId);
  const starts = await pickWeek(x, asked, now);
  const [week, items] = [await findWeek(workspaceId, starts), await rowsOfWeek(workspaceId, starts)];
  const ids = items.flatMap((i) => i.postId ?? []);
  const rows = ids.length ? await (await getDb()).select().from(v).where(and(eq(v.workspaceId, workspaceId), inArray(v.postId, ids))).orderBy(v.createdAt) : [];
  const shown = await present(workspaceId, rows);
  const posts = items.map((i) => {
    const versions = shown.filter((s) => s.postId === i.postId);
    return { id: i.id, at: versions.find((s) => s.status !== "draft")?.scheduledAt ?? i.at, topic: i.topic, title: i.title, status: i.status, error: i.error, notes: i.notes, postId: i.postId, versions };
  }).sort((a, b) => +a.at - +b.at);
  const drafts = posts.some((p) => p.versions.some((s) => s.status === "draft"));
  const state: WeekState = !week || (week.status === "planned" && !items.some((i) => !i.link)) ? "none"
    : week.status === "planning" || posts.some((p) => p.status === "writing") ? "writing"
    : drafts ? "ready" : week.approvedAt ? "approved" : posts.some((p) => p.versions.length) ? "approved" : "failed";
  const current = thisWeek(x.workspace.timezone, now);
  return {
    week: starts, ends: addDays(starts, 6), current, state, note: week?.note ?? "", approvedAt: week?.approvedAt ?? null, needs: x.needs,
    channels: x.channels.map((id) => ({ id, name: platform(id).name })), timezone: x.workspace.timezone, autoPlan: x.workspace.autoPlan, provenTimes: x.provenTimes,
    openTimes: state === "none" && [current, addDays(current, 7)].includes(starts) ? await openTimes(x, starts, now) : [],
    posts,
  };
}

/** Start planning a week in the background. On a week with failed posts, tries only those again. */
export async function planWeek(workspaceId: string, asked?: string, now = new Date()): Promise<string> {
  const x = await setup(workspaceId);
  if (x.needs) throw new AppError("invalid", NEEDS[x.needs]);
  await planFor(workspaceId); // say so now, not once it is writing
  const starts = await pickWeek(x, asked, now);
  const current = thisWeek(x.workspace.timezone, now);
  if (![current, addDays(current, 7)].includes(starts)) throw new AppError("invalid", "Only this week and next week can be planned.");
  if (!(await rowsOfWeek(workspaceId, starts)).some((i) => !i.link) && !(await openTimes(x, starts, now)).length) throw new AppError("conflict", "That week has no free posting times left.");
  await (await getDb()).transaction(async (t) => {
    const tx = t as unknown as DB;
    await tx.insert(w).values({ workspaceId, starts }).onConflictDoNothing();
    await tx.select().from(w).where(and(eq(w.workspaceId, workspaceId), eq(w.starts, starts))).for("update");
    const items = await tx.select().from(wp).where(and(eq(wp.workspaceId, workspaceId), eq(wp.starts, starts), eq(wp.link, "")));
    if (!items.length) {
      await tx.update(w).set({ status: "planning", note: "", approvedAt: null, toldAt: null }).where(and(eq(w.workspaceId, workspaceId), eq(w.starts, starts)));
      return enqueue(workspaceId, "plan_week", { starts }, `week:${workspaceId}:${starts}`, tx);
    }
    const failed = items.filter((i) => i.status === "failed");
    if (failed.length) await tx.update(wp).set({ status: "writing", error: "" }).where(inArray(wp.id, failed.map((i) => i.id)));
    for (const i of items) if (i.status !== "written" && i.status !== "held") await enqueue(workspaceId, "write_post", { id: i.id }, `write:${i.id}`, tx);
  });
  return starts;
}

/** Run a step. A passing problem is retried later; once that's pointless, the reason is kept for the person instead. */
async function orTell(job: Job, work: () => Promise<unknown>, tell: (reason: string) => Promise<unknown>) {
  try {
    await work();
  } catch (e) {
    const passing = !(e instanceof AppError) || e.code === "unavailable";
    if (passing && canRetry(job, e)) throw e;
    if (!(e instanceof AppError)) await report("planning a week", e);
    await tell(e instanceof AppError ? e.message : "Something went wrong. Try again.");
  }
}

/** What their readers ask, as far as we know: the questions found for the search agents, and what people typed into Google before they saw the site. */
async function askedOf(workspaceId: string): Promise<string[]> {
  const g = schema.googleLinks;
  const [s, [google]] = await Promise.all([setupOf(workspaceId), (await getDb()).select({ numbers: g.numbers }).from(g).where(eq(g.workspaceId, workspaceId))]);
  const own = s.name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""), search = google?.numbers?.search;
  const typed = [...(search?.near ?? []), ...(search?.queries ?? [])].map((r) => r.name).filter((q) => q.includes(" ") && !(own.length > 2 && q.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "").includes(own)));
  return [...new Set([...s.questions, ...s.asks, ...typed])].slice(0, 40);
}

type Planned = Idea & { shape?: Shape };
/** What to write next, each post that helps in another form than the one before. */
async function chooseIdeas(workspaceId: string, strategy: typeof st.$inferSelect, want: number): Promise<{ ideas: Planned[]; note: string }> {
  const { ideas, note } = await findIdeas(workspaceId, strategy, want);
  const [last] = await (await getDb()).select({ shape: sql<string>`${wp.brief}->>'shape'` }).from(wp).where(and(eq(wp.workspaceId, workspaceId), sql`${wp.brief}->>'shape' IS NOT NULL`)).orderBy(desc(wp.at)).limit(1);
  const shapes = nextShapes(last?.shape, ideas.length);
  return { note, ideas: ideas.map((i) => (i.kind === "help" ? { ...i, shape: shapes.shift() } : i)) };
}
/** Unused ideas from the strategy first, then new ones: most answer what readers ask, a few are about the company. */
async function findIdeas(workspaceId: string, strategy: typeof st.$inferSelect, want: number): Promise<{ ideas: Idea[]; note: string }> {
  const db = await getDb();
  const [planned, written] = await Promise.all([
    db.select({ title: wp.title, kind: sql<string | null>`${wp.brief}->>'kind'`, goal: sql<string | null>`${wp.brief}->>'goal'`, setting: sql<string | null>`coalesce(${wp.brief}->>'setting', ${wp.brief}->>'example')` }).from(wp).where(eq(wp.workspaceId, workspaceId)).orderBy(desc(wp.createdAt)).limit(200),
    db.select({ title: schema.posts.title }).from(schema.posts).where(and(eq(schema.posts.workspaceId, workspaceId), ne(schema.posts.title, ""))).orderBy(desc(schema.posts.createdAt)).limit(100),
  ]);
  const past = [...new Set([...planned, ...written, ...strategy.plan.ideas.filter((i) => i.postId)].map((p) => p.title))];
  const ideas = strategy.plan.ideas.filter((i) => !i.postId && !past.some((t) => sameIdea(t, i.title))).slice(0, want);
  if (ideas.length >= want) return { ideas, note: "" };
  let problem = "";
  const [results, asked] = await Promise.all([topicResults(workspaceId), askedOf(workspaceId)]);
  const product = productRoom([...[...ideas].reverse().map(countsAs), ...planned.map(countsAs)], want - ideas.length);
  const more = await (strategy.link ? research(strategy.link).then((r) => r.pages) : Promise.resolve([{ url: "", text: strategy.source }])) // some older strategies were made from words alone
    .then(async (pages) => moreIdeas(await getBrand(workspaceId), strategy.plan, pages, [...ideas.map((i) => i.title), ...past], want - ideas.length, { asked, product, settings: [...ideas.map((i) => i.setting), ...planned.map((p) => p.setting)].filter((t): t is string => Boolean(t)), results: results.enoughData ? results.topics : [] }))
    // With some ideas in hand, a page that can't be read shouldn't stop the week.
    .catch((e) => { if (!(e instanceof AppError) || !ideas.length) throw e; problem = e.message; return []; });
  const all = [...ideas, ...more];
  if (!all.length) throw new AppError("invalid", "There was no new idea worth a post this time. Add ideas of your own on the Strategy page.");
  const note = all.length < want ? `Planned ${all.length} of ${want} posts. ${problem || "The other ideas weren't good enough, and a strong post does more than a weak one."}` : "";
  return { ideas: all, note };
}

export async function runPlanWeek(job: Job) {
  const { workspace_id: workspaceId } = job;
  const starts = String(job.payload.starts);
  const mine = and(eq(w.workspaceId, workspaceId), eq(w.starts, starts));
  await orTell(job, async () => {
    const week = await findWeek(workspaceId, starts);
    if (week?.status !== "planning") return;
    const x = await setup(workspaceId);
    if (x.needs) throw new AppError("invalid", NEEDS[x.needs]);
    const times = await openTimes(x, starts, new Date());
    if (!times.length) throw new AppError("conflict", "That week has no free posting times left.");
    const { ideas, note } = await chooseIdeas(workspaceId, x.strategy, times.length);
    await (await getDb()).transaction(async (t) => {
      const tx = t as unknown as DB;
      const [row] = await tx.update(w).set({ status: "planned", note }).where(and(mine, eq(w.status, "planning"))).returning();
      if (!row) return;
      const items = await tx.insert(wp).values(ideas.map((i, n) => ({ workspaceId, starts, at: times[n], topic: i.topic, title: i.title, angle: i.angle, lines: i.lines, brief: briefOf(i) }))).returning();
      for (const i of items) await enqueue(workspaceId, "write_post", { id: i.id }, `write:${i.id}`, tx);
    });
  }, async (reason) => {
    await (await getDb()).update(w).set({ status: "failed", note: reason }).where(mine);
    await tellOnce(workspaceId, starts);
  });
}

/** Write one planned post and a version for each connected channel. Safe to run again: finished parts are kept. */
export async function runWritePost(job: Job) {
  const db = await getDb();
  const find = async () => (await db.select().from(wp).where(eq(wp.id, String(job.payload.id))))[0];
  const item = await find();
  if (!item || item.status === "written" || item.status === "held") return; // taken out of the week meanwhile
  const { workspaceId } = item;
  await orTell(job, async () => {
    const postId = item.postId ?? (await writeOriginal(item));
    if (!postId) return;
    const has = await db.select({ platform: v.platform }).from(v).where(eq(v.postId, postId));
    const channels = await writesFor(workspaceId);
    const missing = channels.filter((c) => !has.some((h) => h.platform === c));
    if (missing.length) {
      const { failed } = await adaptPost(workspaceId, { id: postId, platforms: missing, overwrite: false, lean: true });
      if (failed.length) throw new AppError("unavailable", failed.map((f) => f.reason).filter((r, n, all) => all.indexOf(r) === n).join(" "));
    }
    await db.update(wp).set({ status: "written", error: "" }).where(eq(wp.id, item.id));
    if (item.link) await notify(workspaceId, { type: "release_post", title: `A post is ready: ${item.title}`, body: "It's in the Agents Feed. Nothing goes out until you approve." });
  }, (reason) => db.update(wp).set({ status: "failed", error: reason }).where(eq(wp.id, item.id)));
  await tellOnce(workspaceId, item.starts);
}

async function writeOriginal(item: WeekPost): Promise<string | null> {
  const giveBack = await takeDraft(item.workspaceId);
  const draft = await getBrand(item.workspaceId).then((b) => generateChecked(b, ideaPrompt({ ...item, ...item.brief }), item.link ? undefined : { ...item.brief, title: item.title })).catch(async (e) => { await giveBack(); throw e; });
  return (await getDb()).transaction(async (tx) => {
    const [now] = await tx.select().from(wp).where(eq(wp.id, item.id)).for("update");
    if (!now || now.postId) return now?.postId ?? null;
    const [post] = await tx.insert(schema.posts).values({ workspaceId: item.workspaceId, title: item.title, body: draft.body, pillar: item.topic.slice(0, 60) }).returning();
    // News is news, so a post about a release isn't held back. Any other waits for the person when the editor finds it not worth posting.
    const held = draft.weak.length > 0 && !item.link;
    await tx.update(wp).set({ postId: post.id, notes: draft.notes, ...(held ? { status: "held" as const, error: draft.weak.join(" ") } : {}) }).where(eq(wp.id, item.id));
    // The strategy shows which of its ideas are written.
    const [row] = await tx.select().from(st).where(eq(st.workspaceId, item.workspaceId)).for("update");
    if (row?.plan.ideas.some((i) => !i.postId && sameIdea(i.title, item.title))) {
      await tx.update(st).set({ plan: { ...row.plan, ideas: row.plan.ideas.map((i) => (!i.postId && sameIdea(i.title, item.title) ? { ...i, postId: post.id } : i)) } }).where(eq(st.workspaceId, item.workspaceId));
    }
    return held ? null : post.id;
  });
}

const briefOf = ({ kind, question, points, example, setting, goal, shape }: Planned): Brief => ({ ...(setting ? { setting } : {}), ...(goal ? { goal } : {}), ...(example ? { example } : {}), ...(shape ? { shape } : {}), ...(kind ? { kind } : {}), ...(question ? { question } : {}), ...(points?.length ? { points } : {}) });
const some = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
/** One notification when nothing in a week is being written any more. */
async function tellOnce(workspaceId: string, starts: string) {
  const [week] = await (await getDb()).update(w).set({ toldAt: new Date() }).where(and(eq(w.workspaceId, workspaceId), eq(w.starts, starts), isNull(w.toldAt), ne(w.status, "planning"),
    sql`NOT EXISTS (SELECT 1 FROM week_posts p WHERE p.workspace_id = ${workspaceId} AND p.starts = ${starts} AND p.status = 'writing')`)).returning();
  if (!week) return;
  const items = await rowsOfWeek(workspaceId, starts);
  if (!items.length && week.status === "planned") return; // everything was taken out
  const written = items.filter((i) => i.status === "written").length, held = items.filter((i) => i.status === "held").length, done = written + held;
  const aside = held ? ` The editor set ${some(held, "post")} aside, with the reason.` : "";
  if (!written && held) return notify(workspaceId, { type: "week_ready", title: "The editor set your posts aside", body: "None of them said enough to be worth posting. Edit them, use them anyway or skip them." });
  if (!written) return notify(workspaceId, { type: "week_failed", title: "Your week couldn't be planned", body: week.note || items.find((i) => i.error)?.error || "" });
  await notify(workspaceId, { type: "week_ready", title: "Your week is ready to approve", body: done === items.length ? `${some(written, "post")} written.${aside} Nothing goes out until you approve.` : `${written} of ${some(items.length, "post")} written.${aside} Open the week to try the rest again.` });
}

async function itemToChange(workspaceId: string, id: string) {
  const db = await getDb();
  const [item] = await db.select().from(wp).where(and(eq(wp.id, id), eq(wp.workspaceId, workspaceId)));
  if (!item) throw new AppError("not_found", "That post isn't in a planned week.");
  const out = item.postId ? await db.select({ id: v.id }).from(v).where(and(eq(v.postId, item.postId), ne(v.status, "draft"))).limit(1) : [];
  if (out.length) throw new AppError("conflict", "This post is already approved. Change it in the calendar.");
  return item;
}

export async function moveWeekPost(workspaceId: string, id: string, at: Date) {
  if (+at < Date.now() + 60_000) throw new AppError("invalid", "Choose a time in the future.");
  const item = await itemToChange(workspaceId, id);
  await (await getDb()).update(wp).set({ at }).where(eq(wp.id, item.id));
  return item.starts;
}

/** Take a post out of the week. What was written stays in the drafts. */
export async function dropWeekPost(workspaceId: string, id: string) {
  const item = await itemToChange(workspaceId, id);
  await (await getDb()).delete(wp).where(eq(wp.id, item.id));
  await tellOnce(workspaceId, item.starts);
  return item.starts;
}

/** Use a post the editor set aside: it is written for each channel after all. */
export async function useWeekPost(workspaceId: string, id: string) {
  const item = await itemToChange(workspaceId, id);
  if (item.status !== "held") throw new AppError("conflict", "The editor didn't set this post aside.");
  await planFor(workspaceId);
  await (await getDb()).transaction(async (t) => {
    const tx = t as unknown as DB;
    await tx.update(wp).set({ status: "writing", error: "" }).where(eq(wp.id, item.id));
    await enqueue(workspaceId, "write_post", { id: item.id }, `write:${item.id}`, tx);
  });
  return item.starts;
}

/** The next posting time on a day with nothing else. */
function nextFree(x: Setup, taken: Set<string>, now: Date): Date {
  const tz = x.workspace.timezone;
  for (const at of upcomingSlots(x.times, tz, new Date(+now + HOUR), 60)) if (!taken.has(dayKey(at, tz))) return at;
  throw new AppError("conflict", "Your queue has no free time in the next two months. Choose new times first.");
}

/** Schedule one post of a week, on every channel it was written for. */
export async function approveWeekPost(workspaceId: string, id: string, now = new Date()) {
  const item = await itemToChange(workspaceId, id);
  return approveWeek(workspaceId, item.starts, now, item.id);
}

/** Schedule every draft in the week at its planned time, or only one post's. A post whose time has passed takes the next free one. */
export async function approveWeek(workspaceId: string, starts: string, now = new Date(), only?: string) {
  const db = await getDb();
  const [week, all] = [await findWeek(workspaceId, monday(starts)), await rowsOfWeek(workspaceId, monday(starts))];
  if (!week) throw new AppError("not_found", "That week isn't planned yet.");
  const items = only ? all.filter((i) => i.id === only) : all;
  if ((!only && week.status === "planning") || items.some((i) => i.status === "writing")) throw new AppError("conflict", "This week is still being written. Approve it once you can read every post.");
  const ids = items.flatMap((i) => i.postId ?? []);
  const drafts = ids.length ? await db.select().from(v).where(and(eq(v.workspaceId, workspaceId), eq(v.status, "draft"), inArray(v.postId, ids))).orderBy(v.createdAt) : [];
  if (!drafts.length) throw new AppError("conflict", "There's nothing left to approve in this week.");

  const x = await setup(workspaceId);
  const tz = x.workspace.timezone;
  const taken = await busyDays(workspaceId, tz, now, new Date(+now + 60 * 24 * HOUR));
  for (const i of all) if (+i.at > +now) taken.add(dayKey(i.at, tz));

  const scheduled: VersionRow[] = [];
  const failed: { postId: string; versionId: string; platform: string; reason: string }[] = [];
  const moved: { id: string; postId: string; at: Date }[] = [];
  for (const item of items) {
    const mine = drafts.filter((d) => d.postId === item.postId);
    if (!mine.length) continue;
    let at = item.at;
    if (+at < +now + 60_000) {
      at = nextFree(x, taken, now);
      taken.add(dayKey(at, tz));
    }
    const before = scheduled.length;
    for (const row of mine) {
      try {
        scheduled.push(await scheduleVersion(row, { mode: "at", at }));
      } catch (e) {
        if (!(e instanceof AppError)) throw e;
        failed.push({ postId: row.postId, versionId: row.id, platform: row.platform, reason: e.message });
      }
    }
    if (at !== item.at && scheduled.length > before) {
      await db.update(wp).set({ at }).where(eq(wp.id, item.id));
      moved.push({ id: item.id, postId: item.postId!, at });
    }
  }
  if (!scheduled.length) throw new AppError("invalid", failed.map((f) => f.reason).join(" "), failed);
  if (!only) await db.update(w).set({ approvedAt: week.approvedAt ?? new Date() }).where(and(eq(w.workspaceId, workspaceId), eq(w.starts, week.starts)));
  return { scheduled: scheduled.length, posts: new Set(scheduled.map((s) => s.postId)).size, moved, failed };
}

/** Write a post about a release. News shouldn't wait, so it takes the next posting time on a day when nothing is approved yet, beside a draft that is planned for that day. */
export async function addRelease(workspaceId: string, i: { title: string; lines: string[]; link: string }, now = new Date()) {
  const db = await getDb(), x = await setup(workspaceId), tz = x.workspace.timezone;
  const busy = await busyDays(workspaceId, tz, now, new Date(+now + 60 * 24 * HOUR)), planned = await db.select({ at: wp.at }).from(wp).where(and(eq(wp.workspaceId, workspaceId), sql`${wp.at} >= ${now.toISOString()}::timestamptz`));
  const free = nextFree(x, busy, now), at = planned.some((p) => +p.at === +free) ? new Date(+free + 4 * HOUR) : free, starts = monday(dayKey(at, tz));
  await db.transaction(async (t) => {
    const tx = t as unknown as DB;
    await tx.insert(w).values({ workspaceId, starts, status: "planned", toldAt: now }).onConflictDoNothing();
    await tx.select().from(w).where(and(eq(w.workspaceId, workspaceId), eq(w.starts, starts))).for("update");
    if ((await tx.select({ id: wp.id }).from(wp).where(and(eq(wp.workspaceId, workspaceId), eq(wp.link, i.link)))).length) return; // written on an earlier try
    const angle = "This just came out. Tell the people who use it what they can do now. Pick the one change that matters most to them, leave out the rest and anything internal, and don't list versions.";
    const [item] = await tx.insert(wp).values({ workspaceId, starts, at, title: i.title, angle, lines: i.lines, link: i.link }).returning();
    await enqueue(workspaceId, "write_post", { id: item.id }, `write:${item.id}`, tx);
  });
}

/** How far ahead it writes, and how many posts may wait for an answer before it stops. It never writes for no one. */
const AHEAD = 7, WAITING = 5;
/** Write a post for every free posting time in the next seven days, as long as someone answers them. Returns how many it started. */
export async function writeAhead(workspaceId: string, now = new Date()): Promise<{ started: number; channels: string[] }> {
  const x = await setup(workspaceId);
  if (!x.strategy || x.needs === "approval") throw new AppError("invalid", NEEDS[x.strategy ? "approval" : "strategy"]);
  await planFor(workspaceId);
  const db = await getDb(), tz = x.workspace.timezone, end = new Date(+now + AHEAD * 24 * HOUR);
  const channels = (await writesFor(workspaceId)).map((id) => platform(id).name);
  const [open] = await db.select({ n: sql<number>`count(*)::int` }).from(wp).where(and(eq(wp.workspaceId, workspaceId), ne(wp.status, "failed"), sql`${wp.at} >= ${new Date(+now - 14 * 24 * HOUR).toISOString()}::timestamptz`, sql`(${wp.postId} IS NULL OR ${wp.status} = 'held' OR EXISTS (SELECT 1 FROM versions d WHERE d.post_id = ${wp.postId} AND d.status = 'draft'))`));
  const taken = await busyDays(workspaceId, tz, now, end);
  for (const i of await db.select({ at: wp.at }).from(wp).where(and(eq(wp.workspaceId, workspaceId), sql`${wp.at} >= ${now.toISOString()}::timestamptz`))) taken.add(dayKey(i.at, tz));
  // A week someone is planning by hand fills itself.
  const planning = new Set((await db.select({ starts: w.starts }).from(w).where(and(eq(w.workspaceId, workspaceId), eq(w.status, "planning")))).map((r) => r.starts));
  const times = [...upcomingSlots(x.times, tz, new Date(+now + HOUR), AHEAD)].filter((at) => at < end && !taken.has(dayKey(at, tz)) && !planning.has(monday(dayKey(at, tz)))).slice(0, Math.max(0, WAITING - open.n));
  if (!times.length) return { started: 0, channels };
  const { ideas } = await chooseIdeas(workspaceId, x.strategy, times.length);
  await db.transaction(async (t) => {
    const tx = t as unknown as DB;
    const items = ideas.map((i, n) => ({ workspaceId, starts: monday(dayKey(times[n], tz)), at: times[n], topic: i.topic, title: i.title, angle: i.angle, lines: i.lines, brief: briefOf(i) }));
    for (const starts of new Set(items.map((i) => i.starts))) await tx.insert(w).values({ workspaceId, starts, status: "planned" }).onConflictDoUpdate({ target: [w.workspaceId, w.starts], set: { status: "planned", note: "", toldAt: null } });
    for (const i of await tx.insert(wp).values(items).returning()) await enqueue(workspaceId, "write_post", { id: i.id }, `write:${i.id}`, tx);
  });
  return { started: ideas.length, channels };
}

/** Once a day for every brand that wants it: write the posts the coming days still lack. */
export async function sweepAhead(now = new Date()) {
  const rows = await (await getDb()).select({ workspaceId: st.workspaceId }).from(st).innerJoin(schema.workspaces, eq(schema.workspaces.id, st.workspaceId))
    .where(and(eq(schema.workspaces.autoPlan, true), sql`${st.approvedAt} IS NOT NULL`,
      sql`NOT EXISTS (SELECT 1 FROM jobs j WHERE j.workspace_id = ${st.workspaceId} AND j.type = 'write_ahead' AND j.created_at > ${new Date(+now - 20 * HOUR).toISOString()}::timestamptz)`,
      sql`NOT EXISTS (SELECT 1 FROM site_runs r WHERE r.workspace_id = ${st.workspaceId} AND r.finished_at IS NULL)`));
  let started = 0;
  for (const { workspaceId } of rows) {
    if (!(await accessOf(workspaceId)).plan) continue; // nobody pays for it any more
    await enqueue(workspaceId, "write_ahead", {}, `ahead:${workspaceId}`);
    started++;
  }
  return started;
}
/** What it can't do is said once: the next message waits until this one is read. */
export async function runWriteAhead(job: Job) {
  await orTell(job, () => writeAhead(job.workspace_id), async (reason) => {
    const n = schema.notifications, title = "No new posts were written";
    const [unread] = await (await getDb()).select({ id: n.id }).from(n).where(and(eq(n.workspaceId, job.workspace_id), eq(n.title, title), isNull(n.readAt))).limit(1);
    if (!unread) await notify(job.workspace_id, { type: "week_failed", title, body: reason });
  });
}
