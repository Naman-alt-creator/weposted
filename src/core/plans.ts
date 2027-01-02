// What each paid plan includes on a server that charges for WePosted, and the checks that keep to it.
// Without a payment key every function here says yes: running it yourself has no limits.
import { and, asc, eq, gte, inArray, isNull, like, lt, ne, sql } from "drizzle-orm";
import { aiMode } from "@/ai/mode";
import { getDb, schema, type DB } from "@/db";
import type { VersionContent } from "@/db/schema";
import { formatOf, hasPlatform, platform } from "@/platforms";
import { AppError } from "./errors";

/** What the agents do that costs money each time, and pictures. `answer` is one look at which questions the pages answer, `fix` one pull request, `rules` reading what a Reddit community allows, which is done once for each community. */
export type Extra = "question" | "article" | "reply" | "rules" | "search" | "picture" | "answer" | "fix";
/** What each may cost on the light model at most, in cents, with the web searches it makes. Kept aside like the drafts, so what a plan promises always fits in its AI money. */
export const EXTRA_CENTS: Record<Extra, number> = { question: 1.45, article: 1, reply: 1.5, rules: 1.15, search: 1.5, picture: 1.5, answer: 0.5, fix: 1.3 };
export const EXTRAS = Object.keys(EXTRA_CENTS) as Extra[];

/** Prices and costs are in US cents. `costs` is the most each part may cost us in a month; tests/billing.test.ts checks the margin. */
export type Plan = {
  id: string; name: string; price: number;
  drafts: number;
  /** Counted apart from drafts, so articles and replies never use them up. `question` is one question asked once: `tracked` of them, twice a month. */
  tracked: number; extras: Record<Extra, number>;
  /** Posts on networks that charge per post (X), sent through this server's own app. Those with a link cost far more, so they have a limit of their own. */
  paidPosts: number; paidLinks: number;
  learning: boolean;
  /** Pages of their site read in each SEO check, and competitors' sites watched. */
  pages: number; rivals: number;
  /** Posts from GitHub releases, new versions of pages that lose clicks, and the person's own OpenAI key. The first two use the drafts and articles above, the last costs us nothing. */
  releases: boolean; refresh: boolean; ownKey: boolean;
  /** Gigabytes of pictures, videos and documents. Storage costs us about 2.3 cents for each in a month, out of the hosting money. */
  storage: number;
  costs: { ai: number; hosting: number };
};

/** The only place where prices and amounts are written down. The price list, the comparisons and every message read them from here. */
export const PLANS: Plan[] = [
  { id: "starter", name: "Starter", price: 10900, drafts: 60, tracked: 20, extras: { question: 40, article: 10, reply: 20, rules: 4, search: 5, picture: 10, answer: 2, fix: 6 }, paidPosts: 60, paidLinks: 0, learning: false, pages: 50, rivals: 3, releases: false, refresh: false, ownKey: false, storage: 5, costs: { ai: 221, hosting: 50 } },
  { id: "pro", name: "Pro", price: 19900, drafts: 90, tracked: 30, extras: { question: 60, article: 30, reply: 60, rules: 15, search: 13, picture: 30, answer: 8, fix: 30 }, paidPosts: 90, paidLinks: 0, learning: true, pages: 200, rivals: 10, releases: true, refresh: true, ownKey: true, storage: 10, costs: { ai: 471, hosting: 100 } },
];
const NO_LIMITS: Plan = { id: "none", name: "No limits", price: 0, drafts: Infinity, tracked: 30, extras: { question: Infinity, article: Infinity, reply: Infinity, rules: Infinity, search: Infinity, picture: Infinity, answer: Infinity, fix: Infinity }, paidPosts: Infinity, paidLinks: Infinity, learning: true, pages: 200, rivals: 10, releases: true, refresh: true, ownKey: false, storage: Infinity, costs: { ai: Infinity, hosting: 0 } };

/** One draft covers a post and its versions for this many channels. More channels count as another draft. */
export const CHANNELS_PER_DRAFT = 8;
/** What a draft with its versions costs on the light model at most, in cents. Kept aside, so extra help never uses up the money for drafts. */
export const LIGHT_DRAFT = 1.25;
/** The same for someone with this many channels: the post itself, written at most twice and read by the fact check and the editor each time, then a version and its check for each. */
export const lightDraft = (channels: number) => Math.min(LIGHT_DRAFT, 0.33 + 0.13 * Math.max(1, channels));
/** What someone without a plan may use of the AI, once: enough to see a strategy made from their own link. */
const TASTE = 15;
/** How many people may have that look in one day, so a rush or someone with many addresses can't empty the AI account. */
const looksADay = () => Number(process.env.WEPOSTED_FREE_A_DAY || 50);
/** Is there a free look left for them today? Someone who began today may finish. */
async function mayLook(userId: string): Promise<boolean> {
  const r = schema.rateLimits, db = await getDb(), today = `free:${new Date().toISOString().slice(0, 10)}:`;
  const looked = (await db.select({ id: r.id }).from(r).where(like(r.id, `${today}%`))).map((x) => x.id);
  if (looked.includes(today + userId)) return true;
  if (looked.length >= looksADay()) {
    const { report } = await import("./trouble");
    await report("free strategies", `All ${looksADay()} free strategies for today are used. New people without a plan are asked to come back tomorrow.`);
    return false;
  }
  await db.insert(r).values({ id: today + userId }).onConflictDoNothing();
  return true;
}
/** Space for files without a plan: enough for a few pictures. */
const SOME_SPACE = 0.1;
/** Stops before a file that no longer fits. The space counts over everything they own. */
export async function assertSpace(workspaceId: string, bytes: number) {
  if (!billingOn()) return;
  const a = await accessOf(workspaceId), most = a.plan?.storage ?? SOME_SPACE;
  if (most === Infinity) return;
  const [{ used }] = await (await getDb()).select({ used: sql<number>`coalesce(sum(${schema.media.bytes}), 0)::float` }).from(schema.media).where(inArray(schema.media.workspaceId, (await ownedBrands(a.ownerId)).map((b) => b.id)));
  if (used + bytes > most * 1e9) throw refuse(a.plan ? `Your files would take up more than the ${most} GB in ${a.plan.name}. Delete some you no longer use in Media.${up(a.plan)}` : `Without a plan there is space for ${most * 1000} MB of files. ${CHOOSE}`);
}

export const billingOn = () => Boolean(process.env.DODO_PAYMENTS_API_KEY);
/** Whether payments take real money. */
export const livePayments = () => process.env.DODO_PAYMENTS_MODE === "live";
export const planById = (id: string) => PLANS.find((p) => p.id === id);
const free = (email: string) => (process.env.WEPOSTED_UNLIMITED_EMAILS ?? "").toLowerCase().split(/[\s,;]+/).includes(email.toLowerCase());

const DAY = 86400_000;
/** A payment can arrive a little late, so access ends a few days after the paid month does. */
export const LATE = 3 * DAY;
const PAYING = ["active", "past_due"];

type Sub = typeof schema.subscriptions.$inferSelect;
/** A plan from trying payments out doesn't count once real payments are on, nor the other way round. */
export const counts = (s: Pick<Sub, "live">) => s.live === null || s.live === livePayments();
export const planOf = (s: Sub | null | undefined, now = Date.now()) => (s && counts(s) && PAYING.includes(s.status) && +s.endsAt + LATE > now ? planById(s.plan) ?? null : null);

/** `own`: the AI work runs on their own key, so the plan shows no limits on it. */
export type Access = { ownerId: string; plan: Plan | null; startsAt: Date; own: boolean };
const withOwnKey = (p: Plan): Plan => ({ ...p, drafts: Infinity, extras: NO_LIMITS.extras });

export async function accessOfUser(userId: string, db?: DB): Promise<Access> {
  if (!billingOn()) return { ownerId: userId, plan: NO_LIMITS, startsAt: new Date(0), own: false };
  const [row] = await (db ?? (await getDb())).select({ email: schema.users.email, sub: schema.subscriptions, key: schema.aiKeys.userId, problem: schema.aiKeys.problem }).from(schema.users)
    .leftJoin(schema.aiKeys, eq(schema.aiKeys.userId, schema.users.id))
    .leftJoin(schema.subscriptions, eq(schema.subscriptions.userId, schema.users.id)).where(eq(schema.users.id, userId));
  const plan = row && free(row.email) ? NO_LIMITS : planOf(row?.sub);
  const own = Boolean(plan?.ownKey && row.key && !row.problem) && aiMode() === "openai";
  return { ownerId: userId, plan: plan && own ? withOwnKey(plan) : plan, startsAt: row?.sub?.startsAt ?? new Date(0), own };
}

/** A brand is covered by its owner's plan, whoever is working in it. */
export async function accessOf(workspaceId: string, db?: DB): Promise<Access> {
  const m = schema.members;
  const [owner] = await (db ?? (await getDb())).select({ id: m.userId }).from(m).where(and(eq(m.workspaceId, workspaceId), eq(m.role, "owner")));
  if (!owner) throw new AppError("not_found", "WePosted can\'t find that brand. It may have been deleted.");
  return accessOfUser(owner.id, db);
}

/** The paid month a moment falls in. It starts on the day of the month someone began paying. */
export function monthAt(anchor: Date, at = new Date()): { from: Date; to: Date } {
  const start = (n: number) => {
    const first = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + n, 1, anchor.getUTCHours(), anchor.getUTCMinutes(), anchor.getUTCSeconds()));
    const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    first.setUTCDate(Math.min(anchor.getUTCDate(), days));
    return first;
  };
  let n = (at.getUTCFullYear() - anchor.getUTCFullYear()) * 12 + at.getUTCMonth() - anchor.getUTCMonth();
  if (+start(n) > +at) n--;
  return { from: start(n), to: start(n + 1) };
}

const refuse = (message: string) => new AppError("plan", message);
const CHOOSE = "Choose a plan first, in Settings under Plan.";
/** Nothing to move up to from the biggest plan. */
export const up = (p: Plan) => (p.id === PLANS.at(-1)!.id ? "" : " You can move to a bigger plan in Settings under Plan.");
const until = (a: Pick<Access, "startsAt">) => monthAt(a.startsAt).to.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** The brands someone owns, oldest first. */
export async function ownedBrands(userId: string, db?: DB) {
  const [m, w] = [schema.members, schema.workspaces];
  return (db ?? (await getDb())).select({ id: w.id, name: w.name }).from(m).innerJoin(w, eq(w.id, m.workspaceId)).where(and(eq(m.userId, userId), eq(m.role, "owner"))).orderBy(asc(w.createdAt), asc(w.id));
}
async function channelsOf(brands: string[], db?: DB) {
  const a = schema.accounts;
  return brands.length ? (db ?? (await getDb())).select({ id: a.id }).from(a).where(and(inArray(a.workspaceId, brands), ne(a.status, "disconnected"))).orderBy(asc(a.createdAt), asc(a.id)) : [];
}

/** The plan that covers this brand. A person has one. Someone who made more before that was so has a paid plan for the oldest. */
export async function planFor(workspaceId: string, db?: DB): Promise<Access & { plan: Plan }> {
  const a = await accessOf(workspaceId, db);
  if (!a.plan) throw refuse(CHOOSE);
  if (a.plan !== NO_LIMITS && (await ownedBrands(a.ownerId, db))[0]?.id !== workspaceId) throw refuse(`${a.plan.name} covers one brand, and this isn't the one.`);
  return a as Access & { plan: Plan };
}

/** Take turns, so two requests at once can't both use the last place in a plan. */
export const lockOwner = (db: DB, userId: string) => db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.id, userId)).for("update");

/** One brand for each person, on every server. */
export async function assertRoomForBrand(userId: string, db: DB) {
  const [has] = await ownedBrands(userId, db);
  if (has) throw new AppError("conflict", `WePosted works on one brand for each person, and yours is ${has.name}. To start with another, delete that one first, in Settings under Brand and times.`);
}

/** One account on each channel, on every server. `externalId` is the account that wants in; the one that is here may always come back. */
export async function assertRoomForAccount(workspaceId: string, platformId: string, externalId: string, db: DB) {
  const a = schema.accounts;
  const here = await db.select({ externalId: a.externalId, handle: a.handle }).from(a).where(and(eq(a.workspaceId, workspaceId), eq(a.platform, platformId), ne(a.status, "disconnected"))).orderBy(asc(a.createdAt));
  if (here.length && !here.some((x) => x.externalId === externalId)) throw new AppError("conflict", `WePosted uses one account on each channel, and ${here[0].handle} is already connected on ${platform(platformId).name}. To use another one, disconnect it first in Channels.`);
}

/**
 * Links where someone else reads and approves a post. Resting since 31 December 2026: WePosted is for one person, who approves everything themselves.
 * WEPOSTED_APPROVAL_LINKS=true brings back the operations, the menu entries and the settings page. Links made earlier work only then.
 */
export const approvalLinksOn = () => process.env.WEPOSTED_APPROVAL_LINKS === "true";
export async function assertApprovals(workspaceId: string) {
  if (!approvalLinksOn()) throw new AppError("not_found", "Approval links are switched off.");
  await planFor(workspaceId);
}

/** A brand is run by the one person who owns it. */
export const mayWorkIn = (role: string) => role === "owner";

// ---------- AI drafts ----------
const u = schema.usage;
const total = async (db: DB, userId: string, kind: (typeof u.$inferSelect)["kind"], m: { from: Date; to: Date }) =>
  (await db.select({ n: sql<number>`coalesce(sum(${u.amount}), 0)::int` }).from(u).where(and(eq(u.userId, userId), eq(u.kind, kind), gte(u.createdAt, m.from), lt(u.createdAt, m.to))))[0].n;

const KEEP = async () => {};
const SAY: Record<Extra, string> = { question: "question", article: "article", reply: "Reddit reply", rules: "community's rules", search: "Reddit search", picture: "picture", answer: "answer check", fix: "pull request" };
const many = (n: number, x: Extra) => `${n} ${x === "reply" ? (n === 1 ? "Reddit reply" : "Reddit replies") : x === "search" ? (n === 1 ? "Reddit search" : "Reddit searches") : count(n, SAY[x]).slice(String(n).length + 1)}`;
/** Count something from a plan's own amount of it. Returns how to give it back when nothing came of it. */
export async function takeExtra(workspaceId: string, kind: Extra, amount = 1): Promise<() => Promise<unknown>> {
  const { plan, ownerId, startsAt } = await planFor(workspaceId);
  if (plan.extras[kind] === Infinity) return KEEP;
  const db = await getDb();
  return db.transaction(async (t) => {
    const tx = t as unknown as DB;
    await lockOwner(tx, ownerId);
    const left = plan.extras[kind] - (await total(tx, ownerId, kind, monthAt(startsAt)));
    if (amount > left) throw refuse(`${plan.name} includes ${many(plan.extras[kind], kind)} a month, and ${left > 0 ? `${left === 1 ? "only 1 is" : `only ${left} are`} left` : "you've used them all"}. They start again on ${until({ startsAt })}.${up(plan)}`);
    const [row] = await tx.insert(u).values({ userId: ownerId, workspaceId, kind, amount }).returning();
    return () => db.delete(u).where(eq(u.id, row.id));
  });
}
/** Count work that is worth a set number of AI drafts and never becomes a post, such as new page titles. */
export async function takeDrafts(workspaceId: string, what: string, amount: number): Promise<() => Promise<unknown>> {
  const { plan, ownerId, startsAt } = await planFor(workspaceId);
  if (plan.drafts === Infinity) return KEEP;
  const db = await getDb();
  return db.transaction(async (t) => {
    const tx = t as unknown as DB;
    await lockOwner(tx, ownerId);
    const left = plan.drafts - (await total(tx, ownerId, "draft", monthAt(startsAt)));
    if (amount > left) throw refuse(`This needs ${count(amount, "AI draft")}, and ${plan.name} has ${left > 0 ? left : "none"} left this month. They start again on ${until({ startsAt })}.${up(plan)}`);
    const [row] = await tx.insert(u).values({ userId: ownerId, workspaceId, kind: "draft", ref: `${what}:${crypto.randomUUID()}`, amount }).returning(); // each ref counts once, and one without a ref would be taken over by the next post
    return () => db.delete(u).where(eq(u.id, row.id));
  });
}
/**
 * Count an AI draft before writing it. A post counts once: text written from an idea and then adapted is one draft.
 * Returns how to give it back when nothing was written.
 */
export async function takeDraft(workspaceId: string, post?: { id: string; channels: number }): Promise<() => Promise<unknown>> {
  const { plan, ownerId, startsAt } = await planFor(workspaceId);
  if (plan.drafts === Infinity) return KEEP;
  const db = await getDb();
  return db.transaction(async (t) => {
    const tx = t as unknown as DB;
    await lockOwner(tx, ownerId);
    const month = monthAt(startsAt);
    const amount = Math.max(1, Math.ceil((post?.channels ?? 1) / CHANNELS_PER_DRAFT));
    const [mine] = post ? await tx.select().from(u).where(and(eq(u.kind, "draft"), eq(u.ref, post.id))) : [];
    // Text the AI wrote a moment ago becomes this post.
    const [loose] = post && !mine ? await tx.select().from(u).where(and(eq(u.kind, "draft"), eq(u.workspaceId, workspaceId), isNull(u.ref), gte(u.createdAt, month.from))).orderBy(asc(u.createdAt)).limit(1) : [];
    const before = mine ?? loose;
    const more = amount - (before?.amount ?? 0);
    if (before && more <= 0 && mine) return KEEP;
    if (more > 0 && (await total(tx, ownerId, "draft", month)) + more > plan.drafts) throw refuse(`You've used the ${plan.drafts} AI drafts in ${plan.name} this month. They start again on ${until({ startsAt })}.${up(plan)}`);
    if (before) {
      await tx.update(u).set({ ref: post!.id, amount: Math.max(amount, before.amount) }).where(eq(u.id, before.id));
      return () => db.update(u).set({ ref: before.ref, amount: before.amount }).where(eq(u.id, before.id));
    }
    const [row] = await tx.insert(u).values({ userId: ownerId, workspaceId, kind: "draft", ref: post?.id ?? null, amount }).returning();
    return () => db.delete(u).where(eq(u.id, row.id));
  });
}

// ---------- What the AI costs us ----------
/** What one live web search costs, in cents. Claude and OpenAI both charge $10 for a thousand. */
export const SEARCH_CENTS = 1;
/** One Tavily credit, when paid as you go. */
const TAVILY_CENTS = 0.8;
/** Perplexity's fast search is $1 for a thousand. */
export const searchCents = (model: string) => (model.startsWith("perplexity/") ? 0.1 : model.startsWith("tavily/") ? TAVILY_CENTS : SEARCH_CENTS);
/** US dollars per million tokens, in and out. A model that isn't listed counts as an expensive one. */
const PRICES: [model: string, input: number, output: number][] = [["gpt-6.2-sol", 2, 10], ["gpt-6.1-terra", 1, 5], ["gpt-6-luna", 0.1, 0.5], ["gpt-image-2.5", 5, 30], ["claude-opus-5-6", 4, 20], ["claude-opus-5-5", 4, 20], ["claude-sonnet-5", 2, 10], ["claude-haiku-5-5", 0.1, 0.5], ["perplexity/hydra-1-flash", 0.15, 0.5]];
export function aiCents(model: string, input: number, output: number) {
  const [, i, o] = PRICES.find(([m]) => model.startsWith(m)) ?? ["", 5, 25];
  return (input * i + output * o) / 10_000;
}
export async function aiSpent(userId: string, from: Date): Promise<number> {
  const c = schema.aiCalls;
  const brands = (await ownedBrands(userId)).map((b) => b.id);
  if (!brands.length) return 0;
  const rows = await (await getDb()).select({ model: c.model, i: sql<number>`sum(${c.inputTokens})::float`, o: sql<number>`sum(${c.outputTokens})::float`, s: sql<number>`sum(${c.searches})::float` }).from(c).where(and(inArray(c.workspaceId, brands), eq(c.own, false), gte(c.createdAt, from))).groupBy(c.model);
  return rows.reduce((n, r) => n + aiCents(r.model, r.i, r.o) + r.s * searchCents(r.model), 0);
}

const DRAFTING = /^(generate|review|adapt:|check|week|article|geo|aeo|reddit|picture|code)/;
/** The most each job reads and writes in one go, in tokens. Tells what it would cost on a better model before it starts. */
const SIZES: [RegExp, input: number, output: number][] = [[/^generate$/, 6_000, 4_000], [/^review$/, 3_000, 1_500], [/^(week|ideas)$/, 12_000, 6_000], [/^article$/, 45_000, 9_000], [/^(strategy|learn)$/, 40_000, 10_000], [/^code$/, 30_000, 4_500], [/^(adapt:|edit:|chat$)/, 6_000, 2_500]];
export function mostCents(task: string, model: string) {
  const [, i, o] = SIZES.find(([x]) => x.test(task)) ?? [null, 20_000, 4_000];
  return aiCents(model, i, o);
}
/**
 * May this job have the model picked for it? Yes while the month's AI money covers it on top of everything the plan still owes.
 * After that the light model does it, so every draft in the plan gets written and the money is never overspent.
 */
export async function aiModel(workspaceId: string, task: string, model = "gpt-6.1-terra"): Promise<"best" | "light"> {
  if (!billingOn()) return "best";
  const a = await accessOf(workspaceId);
  if (!a.plan) {
    if (/^(strategy|learn|check)$/.test(task) && (await aiSpent(a.ownerId, new Date(0))) < TASTE) {
      if (await mayLook(a.ownerId)) return "best";
      throw refuse("Today's free strategies are all taken. Come back tomorrow, or choose a plan in Settings under Plan to start now.");
    }
    throw refuse(CHOOSE);
  }
  if (a.plan.costs.ai === Infinity) return "best";
  await planFor(workspaceId);
  if (a.own) return "best"; // they pay for it
  const room = await spare({ ...a, plan: a.plan });
  if (room > mostCents(task, model)) return "best";
  if (room > 0) return "light";
  if (DRAFTING.test(task)) return "light";
  throw refuse(`You've used this month's share of extra writing help. The drafts in your plan still work, and the rest starts again on ${until(a)}.`);
}
/** This month's AI money that no draft or other amount in the plan still needs, in cents. */
async function spare(a: Access & { plan: Plan }): Promise<number> {
  const [month, db, plan] = [monthAt(a.startsAt), await getDb(), a.plan];
  const left = plan.drafts - (await total(db, a.ownerId, "draft", month));
  const extras = await Promise.all(EXTRAS.map(async (x) => Math.max(0, plan.extras[x] - (await total(db, a.ownerId, x, month))) * EXTRA_CENTS[x]));
  const channels = (await channelsOf((await ownedBrands(a.ownerId)).map((b) => b.id))).length;
  return plan.costs.ai - (await aiSpent(a.ownerId, month.from)) - left * lightDraft(channels) - extras.reduce((n, x) => n + x, 0);
}
/** The most one round of looking around the web costs, in cents: three searches, two of them again on the whole web, and the pages of five competitors. */
const RESEARCH = 8;
/** May the first research also look at other sites? Always on your own server. With a plan, only from money nothing else needs, and with enough left to write the strategy well. */
export async function mayResearch(workspaceId: string): Promise<boolean> {
  if (!billingOn()) return true;
  const a = await accessOf(workspaceId);
  if (!a.plan) return (await aiSpent(a.ownerId, new Date(0))) < TASTE;
  if (a.plan.costs.ai === Infinity) return true;
  if (a.own) return (await aiSpent(a.ownerId, monthAt(a.startsAt).from)) < 5 * RESEARCH; // the web searches stay on our bill
  return (await spare({ ...a, plan: a.plan })) > RESEARCH + mostCents("strategy", "gpt-6.1-terra");
}

// ---------- Posts a network charges for ----------
const LINK = /https?:\/\/|\bwww\.|\b(?:[a-z0-9-]+\.)+(?:com|net|org|io|ai|app|dev|co|me|in|so|xyz|gg|ly|tv|us|uk|eu|de|fr|to|sh|page|link|site|tech|blog)\b/i;
type Going = { platform: string; format: string; content: VersionContent };
/** How many separate posts this becomes, and how many of them hold a link. */
export function charged(v: Going, firstComment = ""): { posts: number; links: number } | null {
  if (!hasPlatform(v.platform)) return null;
  const p = platform(v.platform);
  if (!p.charges) return null;
  const texts = [...(formatOf(p, v.format).body === "thread" ? v.content.parts : [v.content.text]), ...(p.firstComment && firstComment.trim() ? [firstComment] : [])];
  return { posts: texts.length, links: texts.filter((t) => LINK.test(t)).length };
}
/** Uses an app of their own on a network that otherwise goes through ours. */
export const ownApp = (a: { platform: string; app: string | null }) => {
  if (!a.app || !hasPlatform(a.platform)) return false;
  const { connect } = platform(a.platform);
  return connect.type === "oauth" && !connect.perServer;
};

/** Does the plan leave out links on this network? Then its agent writes without them. */
export async function withoutLinks(workspaceId: string, platformId: string): Promise<boolean> {
  if (!billingOn() || !hasPlatform(platformId) || !platform(platformId).charges) return false;
  const { plan } = await accessOf(workspaceId), a = schema.accounts;
  if (!plan || plan.paidLinks > 0) return false;
  const here = await (await getDb()).select({ platform: a.platform, app: a.app }).from(a).where(and(eq(a.workspaceId, workspaceId), eq(a.platform, platformId), ne(a.status, "disconnected")));
  return !here.some(ownApp);
}

/** Can this version go out at that moment under the plan? `count` is set when it is going out now, and counts it. */
export async function assertCanPublish(v: Going & { id: string; workspaceId: string; postId: string; accountId: string | null }, at: Date, going = false) {
  const access = await planFor(v.workspaceId);
  const { plan, ownerId, startsAt } = access;
  if (plan.id === NO_LIMITS.id || !v.accountId) return;
  const db = await getDb();
  await db.transaction(async (t) => {
    const tx = t as unknown as DB;
    await lockOwner(tx, ownerId);
    const brands = (await ownedBrands(ownerId, tx)).map((b) => b.id);
    const [account] = await tx.select().from(schema.accounts).where(eq(schema.accounts.id, v.accountId!));
    const [post] = await tx.select({ firstComment: schema.posts.firstComment }).from(schema.posts).where(eq(schema.posts.id, v.postId));
    const now = charged(v, post?.firstComment);
    if (!now || !account || ownApp(account)) return;
    const name = platform(v.platform).name;
    const [counted] = await tx.select({ id: u.id }).from(u).where(and(eq(u.kind, "paid_post"), eq(u.ref, v.id)));
    if (counted) return; // tried before
    const month = monthAt(startsAt, at);
    let [posts, links] = [now.posts + (await total(tx, ownerId, "paid_post", month)), now.links + (await total(tx, ownerId, "paid_link", month))];
    if (!going) {
      const [x, p, a] = [schema.versions, schema.posts, schema.accounts];
      const waiting = await tx.select({ v: x, firstComment: p.firstComment, app: a.app }).from(x).innerJoin(p, eq(p.id, x.postId)).innerJoin(a, eq(a.id, x.accountId))
        .where(and(inArray(x.workspaceId, brands), eq(x.status, "scheduled"), gte(x.scheduledAt, month.from), lt(x.scheduledAt, month.to), ne(x.id, v.id)));
      for (const w of waiting) {
        const c = ownApp({ platform: w.v.platform, app: w.app }) ? null : charged(w.v, w.firstComment);
        if (c) { posts += c.posts; links += c.links; }
      }
    }
    const own = `Use your own ${name} app to post without this limit.${up(plan)}`;
    if (posts > plan.paidPosts) throw refuse(`${plan.name} includes ${plan.paidPosts} ${name} posts a month, and this one goes over. ${own}`);
    if (links > plan.paidLinks) throw refuse(`${name} charges much more for a post with a link, so ${plan.name} includes ${plan.paidLinks || "none"}${plan.paidLinks ? " a month" : ""}. Take the link out, or use your own ${name} app to post with links.`);
    if (going) {
      await tx.insert(u).values({ userId: ownerId, workspaceId: v.workspaceId, kind: "paid_post", ref: v.id, amount: now.posts });
      if (now.links) await tx.insert(u).values({ userId: ownerId, workspaceId: v.workspaceId, kind: "paid_link", ref: v.id, amount: now.links });
    }
  });
}

/** What is used and what is left, for the plan page. */
export async function usageOf(userId: string) {
  const a = await accessOfUser(userId);
  const db = await getDb();
  const month = monthAt(a.startsAt);
  const brands = (await ownedBrands(userId)).map((b) => b.id);
  const n = (kind: (typeof u.$inferSelect)["kind"]) => total(db, userId, kind, month);
  const [channels, drafts, paidPosts, paidLinks, questions, articles, replies, pictures, answers, fixes] = await Promise.all([channelsOf(brands), n("draft"), n("paid_post"), n("paid_link"), n("question"), n("article"), n("reply"), n("picture"), n("answer"), n("fix")]);
  return { access: a, month, used: { brands: brands.length, channels: channels.length, drafts, paidPosts, paidLinks, questions, articles, replies, pictures, answers, fixes } };
}
