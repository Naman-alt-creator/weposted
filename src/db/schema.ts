import type { RuleNote } from "@/core/rules";
import { pgTable, text, integer, jsonb, timestamp, primaryKey, boolean, date, bigint, unique } from "drizzle-orm/pg-core";

// Keep this file in step with migrations/*.sql (the migrations are the source of truth for the database).
// Platform is a plain string on purpose: adding a platform never needs a migration.

const id = () => text("id").primaryKey().$defaultFn(() => crypto.randomUUID());
const ts = (name: string) => timestamp(name, { withTimezone: true });
const created = () => ts("created_at").notNull().defaultNow();
const updated = () => ts("updated_at").notNull().defaultNow();
const ws = () => text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" });

export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull().unique(),
  name: text("name"),
  image: text("image"),
  workspaceId: text("workspace_id"), // the brand they have open
  createdAt: created(),
});

export type Signature = { name: string; text: string };

export const workspaces = pgTable("workspaces", {
  id: id(),
  name: text("name").notNull(),
  timezone: text("timezone").notNull().default("UTC"),
  pillars: jsonb("pillars").$type<string[]>().notNull().default([]), // the topics this workspace keeps coming back to
  signatures: jsonb("signatures").$type<Signature[]>().notNull().default([]),
  autoPlan: boolean("auto_plan").notNull().default(true), // plan the next week once this one is approved
  summaryTold: date("summary_told"), // the last week whose summary was announced
  createdAt: created(),
});

export const members = pgTable(
  "members",
  {
    workspaceId: ws(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("owner"),
    createdAt: created(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.userId] })],
);

export const brandVoices = pgTable("brand_voices", {
  workspaceId: text("workspace_id").primaryKey().references(() => workspaces.id, { onDelete: "cascade" }),
  website: text("website"),
  about: text("about").notNull().default(""),
  audience: text("audience").notNull().default(""),
  tone: text("tone").notNull().default(""),
  bannedWords: jsonb("banned_words").$type<string[]>().notNull().default([]),
  samples: jsonb("samples").$type<string[]>().notNull().default([]),
  callToAction: text("call_to_action").notNull().default(""),
  tones: jsonb("tones").$type<string[]>().notNull().default([]),
  useWords: jsonb("use_words").$type<string[]>().notNull().default([]),
  channelRules: jsonb("channel_rules").$type<Record<string, string>>().notNull().default({}), // platform id -> extra writing rules
  ruleNotes: jsonb("rule_notes").$type<Record<string, RuleNote[]>>().notNull().default({}), // how long each of those applies, and what it replaces
  instructions: text("instructions").notNull().default(""), // rules for every channel
  goals: jsonb("goals").$type<string[]>().notNull().default([]), // what they want from posting
  contentTypes: jsonb("content_types").$type<string[]>().notNull().default([]), // kinds of posts they want to publish
  role: text("role").notNull().default(""), // what the person who posts does there
  team: text("team").notNull().default(""), // how many people there are
  market: text("market").notNull().default(""), // where their customers are
  doesNow: text("does_now").notNull().default(""), // the marketing they do already
  updatedAt: updated(),
});

export type Plan = {
  about: string; audience: string; tone: string; message: string; perWeek: number;
  topics: { name: string; why: string }[];
  ideas: Idea[];
  // The rest came with the site analysis, so older strategies have none of it.
  /** What they sell and how they earn, in one or two sentences. */
  model?: string;
  features?: string[];
  /** Rules for sounding like them, one per line. */
  voice?: string[];
  /** What to do first in their marketing and why, one per line. */
  marketing?: string[];
  // The next eight came with the longer marketing strategy. Older ones have none.
  /** What kind of product it is, in a few words. */
  category?: string;
  /** What their pages ask a visitor to do. */
  cta?: string;
  /** For whom, what, and why this one: two or three sentences. */
  position?: string;
  customers?: Customer[];
  /** What to say to each of them, and what on their pages backs it up. */
  messages?: Message[];
  /** What makes a buyer hesitate, and an honest answer. */
  doubts?: Doubt[];
  /** Where to spend the time, best first. */
  channels?: Channel[];
  /** The first four weeks. */
  month?: Week[];
  /** Who a buyer compares them with. `differs` rests on what the search found. */
  rivals?: Competitor[];
  /** Pages on other sites that were read for it, when this server can search the web. */
  sources?: { title: string; url: string }[];
};
/** What a post is for: teaching the reader something, telling what happened, or showing the product. Older ideas don't say. */
export type IdeaKind = "help" | "story" | "product";
export type Idea = { topic: string; title: string; angle: string; lines: string[]; postId?: string; kind?: IdeaKind; /** What the reader asks, for a post that helps. */ question?: string; /** What such a post teaches. */ points?: string[]; goal?: Goal; /** A made-up case it can show, with the real words or numbers. */ example?: string; /** The kind of business or person in it, so the next one is another. */ setting?: string };
/** How a post that helps is built. They take turns, so a week doesn't read like one post five times. */
/** What a post that helps is about: what readers are after in the end, doing the work well, or choosing and running a tool like the one sold here. */
export type Goal = "result" | "work" | "tool";
export type Shape = "example" | "answer" | "steps" | "mistake" | "opinion";
/** What a planned post needs beyond its title. */
export type Brief = Pick<Idea, "kind" | "question" | "points" | "example" | "goal" | "setting"> & { shape?: Shape };
export type Customer = { who: string; now: string; trigger: string };
export type Message = { who: string; say: string; proof: string };
export type Doubt = { doubt: string; answer: string };
export type Channel = { name: string; why: string; effort: "low" | "medium" | "high" };
export type Week = { focus: string; steps: string[] };
export type Competitor = { name: string; link: string; about: string; differs: string; /** As their own pricing page puts it. */ price?: string };

/** The content strategy drafted from what someone pasted about themselves. One per workspace. */
export const strategies = pgTable("strategies", {
  workspaceId: text("workspace_id").primaryKey().references(() => workspaces.id, { onDelete: "cascade" }),
  source: text("source").notNull().default(""), // links, their own words, or both, as pasted
  link: text("link").notNull(), // the first page that could be read, or empty
  skipped: jsonb("skipped").$type<{ link: string; why: string }[]>().notNull().default([]),
  pages: jsonb("pages").$type<string[]>().notNull().default([]),
  plan: jsonb("plan").$type<Plan>().notNull(),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  createdAt: created(),
  updatedAt: updated(),
});

export const media = pgTable("media", {
  id: id(),
  workspaceId: ws(),
  kind: text("kind").$type<"image" | "video" | "document">().notNull(),
  mime: text("mime").notNull(),
  name: text("name").notNull(),
  bytes: bigint("bytes", { mode: "number" }).notNull(),
  width: integer("width"),
  height: integer("height"),
  durationMs: integer("duration_ms"),
  alt: text("alt").notNull().default(""),
  storageKey: text("storage_key").notNull(),
  folder: text("folder").notNull().default(""),
  createdAt: created(),
});

/** One original piece of content. Everything that gets published is a version of a post. */
export const posts = pgTable("posts", {
  id: id(),
  workspaceId: ws(),
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  title: text("title").notNull().default(""),
  body: text("body").notNull().default(""),
  mediaIds: jsonb("media_ids").$type<string[]>().notNull().default([]),
  pillar: text("pillar").notNull().default(""),
  firstComment: text("first_comment").notNull().default(""), // posted as a reply where the platform lets apps do that
  createdAt: created(),
  updatedAt: updated(),
});

export type VersionContent = {
  title: string; // articles, documents
  text: string; // post text, caption or article body (Markdown for articles)
  parts: string[]; // thread posts, or carousel slide copy
};
export type Issue = { level: "block" | "warn"; code: string; message: string };
export type VersionStatus = "draft" | "scheduled" | "publishing" | "published" | "needs_action" | "failed";

/** A post adapted for one platform (and one account on it). Edited, scheduled and published on its own. */
export const versions = pgTable("versions", {
  id: id(),
  workspaceId: ws(),
  postId: text("post_id").notNull().references(() => posts.id, { onDelete: "cascade" }),
  platform: text("platform").notNull(),
  accountId: text("account_id").references(() => accounts.id, { onDelete: "set null" }),
  format: text("format").notNull(),
  content: jsonb("content").$type<VersionContent>().notNull(),
  mediaIds: jsonb("media_ids").$type<string[]>().notNull().default([]),
  settings: jsonb("settings").$type<Record<string, unknown>>().notNull().default({}), // platform choices such as a subreddit or board
  edited: boolean("edited").notNull().default(false), // a person changed it, so re-adapting won't overwrite it
  written: jsonb("written").$type<VersionContent>(), // what the AI wrote, to compare with what the person made of it
  learnedAt: ts("learned_at"), // when that comparison was used
  sourceHash: text("source_hash"), // hash of the original it was adapted from
  notes: jsonb("notes").$type<Issue[]>().notNull().default([]), // findings from the meaning check
  status: text("status").$type<VersionStatus>().notNull().default("draft"),
  scheduledAt: ts("scheduled_at"),
  publishedAt: ts("published_at"),
  externalId: text("external_id"),
  externalUrl: text("external_url"),
  errorCode: text("error_code"),
  errorMessage: text("error_message"),
  progress: jsonb("progress").$type<Record<string, unknown>>().notNull().default({}), // finished publish steps
  createdAt: created(),
  updatedAt: updated(),
});

export const accounts = pgTable("accounts", {
  id: id(),
  workspaceId: ws(),
  platform: text("platform").notNull(),
  externalId: text("external_id").notNull(),
  handle: text("handle").notNull(),
  name: text("name").notNull().default(""),
  avatar: text("avatar"),
  status: text("status").$type<"active" | "expired" | "disconnected">().notNull().default("active"),
  sandbox: boolean("sandbox").notNull().default(false),
  accessToken: text("access_token"), // encrypted
  refreshToken: text("refresh_token"), // encrypted
  tokenIssuedAt: ts("token_issued_at"),
  expiresAt: ts("expires_at"),
  app: text("app"), // encrypted client ID and secret, for networks where each server has its own app
  meta: jsonb("meta").$type<Record<string, string>>().notNull().default({}),
  scopes: text("scopes").notNull().default(""),
  refreshLock: ts("refresh_lock"),
  createdAt: created(),
  updatedAt: updated(),
});

export const oauthStates = pgTable("oauth_states", {
  state: text("state").primaryKey(),
  workspaceId: ws(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  platform: text("platform").notNull(),
  data: text("data").notNull(), // encrypted: PKCE verifier, per-server app, and destinations waiting to be picked
  stage: text("stage").notNull().default("signin"), // signin | choose
  expiresAt: ts("expires_at").notNull(),
});

/** Weekly times (in the workspace timezone) that "add to queue" fills in order. */
export const queueSlots = pgTable("queue_slots", {
  id: id(),
  workspaceId: ws(),
  platform: text("platform"), // null = every platform
  weekday: integer("weekday").notNull(), // 0 = Sunday
  time: text("time").notNull(), // HH:MM
});

export const publishAttempts = pgTable("publish_attempts", {
  id: id(),
  workspaceId: ws(),
  versionId: text("version_id").notNull().references(() => versions.id, { onDelete: "cascade" }),
  outcome: text("outcome").notNull(), // published | needs_action | retry | failed
  code: text("code"),
  message: text("message"),
  createdAt: created(),
});

export const metrics = pgTable("metrics", {
  id: id(),
  workspaceId: ws(),
  versionId: text("version_id").notNull().references(() => versions.id, { onDelete: "cascade" }),
  impressions: integer("impressions"),
  reach: integer("reach"),
  likes: integer("likes"),
  comments: integer("comments"),
  shares: integer("shares"),
  saves: integer("saves"),
  clicks: integer("clicks"),
  capturedAt: ts("captured_at").notNull().defaultNow(),
});

export const followerCounts = pgTable(
  "follower_counts",
  {
    accountId: text("account_id").notNull().references(() => accounts.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    workspaceId: ws(),
    followers: integer("followers").notNull(),
  },
  (t) => [primaryKey({ columns: [t.accountId, t.day] })],
);

export const notifications = pgTable("notifications", {
  id: id(),
  workspaceId: ws(),
  type: text("type").notNull(), // publish_failed | needs_action | account_expired
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  versionId: text("version_id").references(() => versions.id, { onDelete: "cascade" }),
  accountId: text("account_id").references(() => accounts.id, { onDelete: "cascade" }),
  readAt: ts("read_at"),
  createdAt: created(),
});

/** Keys for the API, CLI and MCP. Only a hash is stored. */
export const apiKeys = pgTable("api_keys", {
  id: id(),
  workspaceId: ws(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  prefix: text("prefix").notNull(),
  hash: text("hash").notNull().unique(),
  scopes: jsonb("scopes").$type<string[]>().notNull(),
  lastUsedAt: ts("last_used_at"),
  revokedAt: ts("revoked_at"),
  createdAt: created(),
  // Only for an AI agent that signed in through the browser (core/agent-access.ts):
  clientId: text("client_id"),
  sentTo: text("sent_to"),
  expiresAt: ts("expires_at"),
  refreshHash: text("refresh_hash").unique(),
  oldRefreshHash: text("old_refresh_hash"),
  refreshedAt: ts("refreshed_at"),
  refreshExpiresAt: ts("refresh_expires_at"),
});

/** What a person has just allowed an AI agent to do, until the agent collects it. Each works once. */
export const agentCodes = pgTable("agent_codes", {
  hash: text("hash").primaryKey(),
  clientId: text("client_id").notNull(),
  name: text("name").notNull(),
  redirectUri: text("redirect_uri").notNull(),
  challenge: text("challenge").notNull(),
  workspaceId: ws(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  scopes: jsonb("scopes").$type<string[]>().notNull(),
  expiresAt: ts("expires_at").notNull(),
});

export const aiCalls = pgTable("ai_calls", {
  id: id(),
  workspaceId: ws(),
  task: text("task").notNull(),
  model: text("model").notNull(),
  inputTokens: integer("input_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  searches: integer("searches").notNull().default(0), // live web searches, which are charged each
  own: boolean("own").notNull().default(false), // paid for with the person's own key
  createdAt: created(),
});

/** Someone's own OpenAI key. `hint` is its last four characters, `problem` why it isn't used right now. */
export const aiKeys = pgTable("ai_keys", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  key: text("key").notNull(), // encrypted
  hint: text("hint").notNull(),
  problem: text("problem").notNull().default(""),
  updatedAt: updated(),
});

export const jobs = pgTable("jobs", {
  id: id(),
  workspaceId: ws(),
  type: text("type").notNull(),
  dedupeKey: text("dedupe_key"),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
  status: text("status").notNull().default("queued"), // queued | running | done | failed
  attempts: integer("attempts").notNull().default(0),
  runAt: ts("run_at").notNull().defaultNow(),
  lockedAt: ts("locked_at"),
  lastError: text("last_error"),
  createdAt: created(),
});

export const auditLog = pgTable("audit_log", {
  id: id(),
  workspaceId: ws(),
  userId: text("user_id"),
  via: text("via").notNull(), // web | api
  action: text("action").notNull(),
  target: text("target"),
  createdAt: created(),
});

/** Reusable post texts. */
export const templates = pgTable("templates", {
  id: id(),
  workspaceId: ws(),
  name: text("name").notNull(),
  body: text("body").notNull(),
  pillar: text("pillar").notNull().default(""),
  used: integer("used").notNull().default(0),
  createdAt: created(),
  updatedAt: updated(),
});

export type Timing = { mode: "now" | "queue" } | { mode: "at"; time: string; weekday?: number | null };
/** Channels, timing and extras to start a post with. */
export const postingSets = pgTable("posting_sets", {
  id: id(),
  workspaceId: ws(),
  name: text("name").notNull(),
  platforms: jsonb("platforms").$type<string[]>().notNull(),
  timing: jsonb("timing").$type<Timing>().notNull(),
  firstComment: text("first_comment").notNull().default(""),
  signature: text("signature").notNull().default(""), // the signature's name
  createdAt: created(),
  updatedAt: updated(),
});

/** How someone likes their posts written, learned from their edits. Removed ones stay, so they aren't learned again. */
export const lessons = pgTable("lessons", {
  id: id(),
  workspaceId: ws(),
  rule: text("rule").notNull(),
  edits: integer("edits").notNull().default(0), // how many edits showed it
  active: boolean("active").notNull().default(true),
  createdAt: created(),
  updatedAt: updated(),
});

/** One planned week, starting on a Monday in the workspace's timezone. */
export const weeks = pgTable("weeks", {
  workspaceId: ws(),
  starts: date("starts").notNull(),
  status: text("status").$type<"planning" | "planned" | "failed">().notNull().default("planning"),
  note: text("note").notNull().default(""), // why it failed, or why it has fewer posts than asked for
  approvedAt: ts("approved_at"),
  toldAt: ts("told_at"), // when the person was notified, so it happens once
  createdAt: created(),
}, (t) => [primaryKey({ columns: [t.workspaceId, t.starts] })]);

/** A place in a planned week: an idea, the time it should go out, and the post written from it. */
export const weekPosts = pgTable("week_posts", {
  id: id(),
  workspaceId: ws(),
  starts: date("starts").notNull(),
  at: ts("at").notNull(),
  topic: text("topic").notNull().default(""),
  title: text("title").notNull(),
  angle: text("angle").notNull().default(""),
  lines: jsonb("lines").$type<string[]>().notNull().default([]),
  status: text("status").$type<"writing" | "written" | "failed" | "held">().notNull().default("writing"), // held: the editor found it not worth posting. `error` says why
  error: text("error").notNull().default(""),
  notes: jsonb("notes").$type<Issue[]>().notNull().default([]), // claims the source pages don't support
  postId: text("post_id").references(() => posts.id, { onDelete: "cascade" }),
  link: text("link").notNull().default(""), // the release it is about. Such a post isn't part of a planned week
  brief: jsonb("brief").$type<Brief>().notNull().default({}),
  createdAt: created(),
});

export type StepId = "plan" | "seo" | "rivals" | "geo" | "posts" | "fixes" | "aeo" | "reddit" | "writer" | "code";
/** `held` waits for a paid plan. `said` is what it reported, line by line. */
export type RunStep = { id: StepId; state: /** The strategy, until they answered the questions of setup. */ "asking" | "waiting" | "working" | "done" | "skipped" | "held" | "failed"; said: string[]; at?: string };
/** The analysis of a brand's website, from reading it to the agents' first work. One per brand, the last one. */
export const siteRuns = pgTable("site_runs", {
  workspaceId: text("workspace_id").primaryKey().references(() => workspaces.id, { onDelete: "cascade" }),
  id: text("id").notNull(),
  link: text("link").notNull(),
  steps: jsonb("steps").$type<RunStep[]>().notNull().default([]),
  startedAt: ts("started_at").notNull().defaultNow(),
  finishedAt: ts("finished_at"),
});

/** What someone did with a finding in the Agents Feed. Posts, articles and threads remember it themselves. */
export const feedMarks = pgTable("feed_marks", {
  workspaceId: ws(),
  item: text("item").notNull(),
  state: text("state").$type<"done" | "skipped">().notNull(),
  at: ts("at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.workspaceId, t.item] })]);

/** What someone pays for. It covers every brand they own. Kept in step with the payment service, which has the last word. */
export const subscriptions = pgTable("subscriptions", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  providerId: text("provider_id").notNull().unique(),
  customerId: text("customer_id").notNull(),
  plan: text("plan").notNull(),
  nextPlan: text("next_plan"), // a smaller plan that starts at the next payment
  status: text("status").notNull(),
  startsAt: ts("starts_at").notNull(), // the paid month: allowances start again with it
  endsAt: ts("ends_at").notNull(),
  cancelAtEnd: boolean("cancel_at_end").notNull().default(false),
  live: boolean("live"), // paid with real money, or null when that wasn't noted yet
  createdAt: created(),
  updatedAt: updated(),
});

/** Messages from the payment service that were handled, so a repeat does nothing. */
export const billingEvents = pgTable("billing_events", { id: text("id").primaryKey(), type: text("type").notNull(), createdAt: created() });

/** What counts towards a plan's monthly limits: AI drafts, and posts a network charges for. */
export const usage = pgTable("usage", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }), // the brand's owner
  workspaceId: text("workspace_id").references(() => workspaces.id, { onDelete: "set null" }),
  kind: text("kind").$type<"draft" | "paid_post" | "paid_link" | "question" | "article" | "reply" | "search" | "picture" | "answer" | "fix" | "rules">().notNull(),
  ref: text("ref"), // the post or version it was for, counted once
  amount: integer("amount").notNull().default(1),
  createdAt: created(),
});

/** A link where someone else reads posts and approves them without an account. */
export const approvalLinks = pgTable("approval_links", {
  id: id(),
  workspaceId: ws(),
  createdBy: text("created_by").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  postIds: jsonb("post_ids").$type<string[]>().notNull(),
  expiresAt: ts("expires_at").notNull(),
  createdAt: created(),
});

/** The reader's last answer for each version. It stops counting when the text changes. */
export const approvals = pgTable("approvals", {
  versionId: text("version_id").primaryKey().references(() => versions.id, { onDelete: "cascade" }),
  workspaceId: ws(),
  linkId: text("link_id").references(() => approvalLinks.id, { onDelete: "set null" }),
  decision: text("decision").$type<"approved" | "changes">().notNull(),
  byName: text("by_name").notNull(),
  note: text("note").notNull().default(""),
  seen: text("seen").notNull(), // a hash of what they read
  createdAt: created(),
});

/** A conversation with WePosted or one channel's agent. Only the person who started it can see it. */
export const chats = pgTable("chats", {
  id: id(),
  workspaceId: ws(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  platform: text("platform"), // the channel whose agent answers; null for WePosted as a whole
  title: text("title").notNull(),
  createdAt: created(),
  updatedAt: updated(),
});

/** A post suggested in a chat. `platform` is null when it is meant for every channel; `postId` is set once it was saved as a draft. */
export type ChatDraft = { platform: string | null; title: string; text: string; notes: Issue[]; postId?: string };
/** A lasting preference for one channel that came up in a chat. It counts only once the person saves it. */
export type ChatFile = { name: string; text: string };
export type ChatRule = { platform: string; rule: string; saved?: boolean };

export const chatMessages = pgTable("chat_messages", {
  id: id(),
  chatId: text("chat_id").notNull().references(() => chats.id, { onDelete: "cascade" }),
  role: text("role").$type<"person" | "agent">().notNull(),
  text: text("text").notNull(),
  drafts: jsonb("drafts").$type<ChatDraft[]>().notNull().default([]),
  rules: jsonb("rules").$type<ChatRule[]>().notNull().default([]),
  files: jsonb("files").$type<ChatFile[]>().notNull().default([]),
  createdAt: created(),
});

/** The public blog. A scheduled post is a published one whose time is still ahead. */
export const blogPosts = pgTable("blog_posts", {
  id: id(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull().default(""),
  description: text("description").notNull().default(""),
  body: text("body").notNull().default(""), // Markdown, see src/ui/blog/markdown.tsx
  topic: text("topic").notNull().default(""),
  cover: text("cover").notNull().default(""),
  status: text("status").$type<"draft" | "published">().notNull().default("draft"),
  publishedAt: ts("published_at"),
  oldSlugs: text("old_slugs").array().notNull().default([]),
  createdAt: created(),
  updatedAt: updated(),
});

// ---------- SEO, GEO and Writer agents ----------
export type SeoIssue = { id: string; level: "fix" | "improve"; title: string; why: string; how: string; /** Ready to paste. */ code?: string; pages: { url: string; found: string }[] };
/** How often an agent works by itself. A missing one is off. `last` is when it last ran, by itself or not. */
/** `refresh` is the Writer agent bringing a page that loses clicks up to date. */
export type AutoAgent = "seo" | "aeo" | "geo" | "reddit" | "writer" | "refresh" | "code";
export type Auto = Partial<Record<AutoAgent, { every: "day" | "often" | "week" | "twice" | "off"; last?: string }>>;
/** Another site, the pages it had, and the ones that were new since. */
export type Rival = { link: string; known: string[]; fresh: { url: string; seen: string }[]; checkedAt: string | null; problem?: string };
/** One Lighthouse test. Times in milliseconds: until the main content shows, until anything shows, and how long the page couldn't be used. */
export type SpeedRun = { score: number; main: number; first: number; blocked: number; shift: number };
/** What a link to the home page shows on social media, and the profiles it links to. */
export type FrontPage = { title: string; description: string; image: string; card: string; profiles: { id: string; name: string; url: string }[] };
export type SeoResult = { /** The files crawlers look for first. Checks from before these were kept have none of the next four. */ files?: { robots: boolean; llms: boolean }; front?: FrontPage; /** How many pages arrived within 0.8 s, within 1.8 s and later. */ arrive?: [number, number, number]; speed?: { phone: SpeedRun; computer: SpeedRun; at: string }; link: string; pages: { url: string; title: string; description: string }[]; more: number; /** The middle one of the times its pages took to arrive. Checks from before it was measured have none. */ ms?: number; sitemap: number | null; issues: SeoIssue[]; passed: string[]; rewrites?: { url: string; title: string; description: string }[] };
export type GeoReader = { id: string; name: string; what: string; allowed: boolean };
export type GeoAnswer = { question: string; /** Who answered. Checks from before there were several have none. */ assistant?: string; answer: string; named: boolean; linked: boolean; others: string[]; /** How it describes the brand, in its own words. */ said?: { quote: string; tone: "good" | "neutral" | "bad" }; sources: { url: string; title: string }[]; failed?: string };
/** One change that gives assistants more to go on. `text` is ready to paste, and says only what their own pages say. */
export type GeoFix = { id: string; title: string; why: string; page: string; /** Where on that page. */ place: string; text: string; question?: string; state?: "done" | "skipped"; at?: string };
export type GeoResult = { fixes?: GeoFix[]; link: string; name: string; readers: GeoReader[] | null; words: number | null; assistant: string; answers: GeoAnswer[] };
/** Whether one of their own pages answers a question: `direct` is short and in the right place, `buried` is there but hard to find. */
export type OwnAnswer = { question: string; fit: "direct" | "buried" | "missing"; /** The page that answers it, or where the answer belongs. */ page: string; /** Copied from that page. */ quote: string; /** Ready to paste under a heading. Empty when their pages don't hold the facts. */ answer: string; heading: string; /** What only they can add. */ need: string; notes: Issue[] };
export type AeoResult = { link: string; read: number; answers: OwnAnswer[] };
export type ArticleTopic = { phrase: string; title: string; why: string; page: string | null };

/** What the search agents were told about a brand: its site, the name to look for and the questions its buyers ask. */
export const searchSetups = pgTable("search_setups", {
  workspaceId: text("workspace_id").primaryKey().references(() => workspaces.id, { onDelete: "cascade" }),
  link: text("link").notNull().default(""),
  name: text("name").notNull().default(""),
  questions: jsonb("questions").$type<string[]>().notNull().default([]),
  topics: jsonb("topics").$type<ArticleTopic[]>().notNull().default([]),
  auto: jsonb("auto").$type<Auto>().notNull().default({}),
  rivals: jsonb("rivals").$type<Rival[]>().notNull().default([]),
  words: jsonb("words").$type<string[]>().notNull().default([]), // what the Reddit agent looks for
  asks: jsonb("asks").$type<string[]>().notNull().default([]), // what the SEO agent checks their pages for
  updatedAt: updated(),
});

/** One line of Search Console numbers. `ctr` is a percentage. */
export type GoogleRow = { name: string; clicks: number; impressions: number; ctr: number; position: number };
/** The last 28 days from Google, as they were read. */
export type GoogleNumbers = {
  search: { from: string; to: string; clicks: number; impressions: number; ctr: number; position: number | null; before: { clicks: number; impressions: number } | null; queries: GoogleRow[]; pages: GoogleRow[]; /** Just below the first few results. */ near: (GoogleRow & { page: string })[]; /** Shown often and hardly ever opened. */ quiet: GoogleRow[]; /** Lost clicks since the 28 days before. Numbers read before 2027 don't have it. */ falling?: (GoogleRow & { before: number })[] } | null;
  visits: { from: string; to: string; sessions: number; before: number; channels: { name: string; sessions: number; before: number }[]; ai: { name: string; sessions: number }[]; social: { name: string; sessions: number }[]; landing: { name: string; sessions: number }[] } | null;
  problems: string[];
};
/** A brand's read-only link to its Search Console site and Analytics property. */
export const googleLinks = pgTable("google_links", {
  workspaceId: text("workspace_id").primaryKey().references(() => workspaces.id, { onDelete: "cascade" }),
  accessToken: text("access_token").notNull(), // encrypted, like the next one
  refreshToken: text("refresh_token"),
  expiresAt: ts("expires_at"),
  status: text("status").$type<"active" | "expired">().notNull().default("active"),
  sites: jsonb("sites").$type<string[]>().notNull().default([]),
  properties: jsonb("properties").$type<{ id: string; name: string; account: string }[]>().notNull().default([]),
  site: text("site").notNull().default(""),
  property: text("property").notNull().default(""),
  numbers: jsonb("numbers").$type<GoogleNumbers>(),
  checkedAt: ts("checked_at"),
  updatedAt: updated(),
});

export type CodeRepo = { name: string; /** The GitHub App's installation it came with. A pasted key has none. */ installation?: number };
/** What the Coding agent changed in one file. */
export type CodeChange = { path: string; /** The file didn't exist before. */ added?: boolean; why: string; /** Ids of the tasks it is for. */ fixes: string[]; before: string; after: string };
export type CodeTask = { id: string; title: string };
/** The repository a brand's website is made from. */
export const codeLinks = pgTable("code_links", {
  workspaceId: text("workspace_id").primaryKey().references(() => workspaces.id, { onDelete: "cascade" }),
  kind: text("kind").$type<"app" | "key">().notNull(),
  accessToken: text("access_token"), // encrypted. Empty with a GitHub App, which gets a key for an hour each time
  repos: jsonb("repos").$type<CodeRepo[]>().notNull().default([]),
  repo: text("repo").notNull().default(""),
  branch: text("branch").notNull().default(""),
  public: boolean("public").notNull().default(false),
  status: text("status").$type<"active" | "expired">().notNull().default("active"),
  updatedAt: updated(),
});
/** The repository whose releases become posts. `since` is the newest one it knows about, and `said` what came of the last look. */
export const releaseWatches = pgTable("release_watches", {
  workspaceId: text("workspace_id").primaryKey().references(() => workspaces.id, { onDelete: "cascade" }),
  repo: text("repo").notNull(),
  watching: boolean("watching").notNull().default(true),
  since: ts("since").notNull().defaultNow(),
  checkedAt: ts("checked_at"),
  said: text("said").notNull().default(""),
  updatedAt: updated(),
});
/** A pull request the Coding agent opened. "left" is one it stopped following. */
export const codeFixes = pgTable("code_fixes", {
  id: id(),
  workspaceId: ws(),
  repo: text("repo").notNull(),
  status: text("status").$type<"working" | "open" | "merged" | "closed" | "left">().notNull().default("working"),
  number: integer("number"),
  url: text("url").notNull().default(""),
  title: text("title").notNull().default(""),
  tasks: jsonb("tasks").$type<CodeTask[]>().notNull().default([]),
  changes: jsonb("changes").$type<CodeChange[]>().notNull().default([]),
  skipped: jsonb("skipped").$type<(CodeTask & { why: string })[]>().notNull().default([]),
  decidedAt: ts("decided_at"), // when it was seen merged or closed
  createdAt: created(),
});

/** A Reddit thread worth answering, and the answer drafted for it. The person posts it themselves. */
export const threads = pgTable("threads", {
  id: id(),
  workspaceId: ws(),
  url: text("url").notNull(),
  community: text("community").notNull().default(""),
  title: text("title").notNull().default(""),
  asks: text("asks").notNull().default(""),
  why: text("why").notNull().default(""),
  fit: text("fit").$type<"strong" | "some">().notNull().default("some"),
  status: text("status").$type<"new" | "replied" | "hidden">().notNull().default("new"),
  reply: text("reply").notNull().default(""),
  rules: jsonb("rules").$type<string[]>().notNull().default([]), // what the community says about promotion, as far as it could be read
  notes: jsonb("notes").$type<Issue[]>().notNull().default([]),
  createdAt: created(),
}, (t) => [unique().on(t.workspaceId, t.url)]);

/** One look at a brand's site ("seo"), at the questions its pages answer ("aeo") or at what an AI answers about it ("geo"). Kept, so the next one can be compared. */
export const searchChecks = pgTable("search_checks", {
  id: id(),
  workspaceId: ws(),
  kind: text("kind").$type<"seo" | "geo" | "aeo">().notNull(),
  result: jsonb("result").$type<SeoResult | GeoResult | AeoResult>().notNull(),
  createdAt: created(),
});

/** An article for the brand's own site, written to answer one search. */
export const articles = pgTable("articles", {
  id: id(),
  workspaceId: ws(),
  phrase: text("phrase").notNull().default(""),
  title: text("title").notNull().default(""),
  slug: text("slug").notNull().default(""),
  description: text("description").notNull().default(""),
  body: text("body").notNull().default(""), // Markdown
  url: text("url").notNull().default(""), // where the person published it
  notes: jsonb("notes").$type<Issue[]>().notNull().default([]), // claims the pages don't support
  gaps: jsonb("gaps").$type<string[]>().notNull().default([]), // what only the person can add
  sources: jsonb("sources").$type<string[]>().notNull().default([]), // the pages it was written from
  mediaId: text("media_id").references(() => media.id, { onDelete: "set null" }), // its picture
  postId: text("post_id").references(() => posts.id, { onDelete: "set null" }),
  pull: text("pull").notNull().default(""), // the pull request that proposes it to their site
  why: text("why").notNull().default(""), // why a page was brought up to date without being asked
  createdAt: created(),
  updatedAt: updated(),
});

/** What went wrong on this server, for the person who runs it. See src/core/trouble.ts. */
export const trouble = pgTable("trouble", {
  id: text("id").primaryKey(), // the same for errors that are alike
  place: text("place").notNull(),
  message: text("message").notNull(),
  times: integer("times").notNull().default(1),
  firstAt: ts("first_at").notNull().defaultNow(),
  lastAt: ts("last_at").notNull().defaultNow(),
  toldAt: ts("told_at"),
});

/** How often each person's API keys and agents called in the current minute. */
export const rateLimits = pgTable("rate_limits", { id: text("id").primaryKey(), since: ts("since").notNull().defaultNow(), count: integer("count").notNull().default(1) });
