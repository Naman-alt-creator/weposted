import type { z } from "zod";
import type { VersionContent } from "@/db/schema";

/** Where a platform sits in the list of channels. */
export type Group = "social" | "blog" | "community" | "other";
export type MediaKind = "image" | "video" | "document";
export type MediaInfo = { kind: MediaKind; mime: string; bytes: number; width: number | null; height: number | null; durationMs: number | null };

export type Format = {
  id: string;
  name: string;
  /** "single" uses content.text; "thread" publishes content.parts; "outline" keeps parts as slide copy for the person to design. */
  body: "single" | "thread" | "outline";
  media: { min: number; max: number; kinds: MediaKind[] };
  /** When this format's text limit differs from the platform's. */
  maxText?: number;
};

export type MediaRules = {
  imageMimes: string[];
  videoMimes: string[];
  maxImageBytes: number;
  maxVideoBytes: number;
  videoMs?: [min: number, max: number];
  aspect?: [min: number, max: number]; // width / height, images only
  /** One video can't share a post with other media. */
  videoAlone?: boolean;
  gifAlone?: boolean;
};

export type MetricName = "impressions" | "reach" | "likes" | "comments" | "shares" | "saves" | "clicks";
export type MetricValues = Partial<Record<MetricName, number>>;

export type Tokens = { accessToken: string; refreshToken?: string; expiresAt?: Date; scopes?: string };
/** Non-secret facts about an account that its adapter needs later, such as a server address or chat ID. */
export type Meta = Record<string, string>;
export type Profile = {
  externalId: string; handle: string; name: string; avatar?: string; meta?: Meta;
  /** Set when this destination has its own token, like each Facebook Page. */
  accessToken?: string;
};
export type OAuthApp = { clientId: string; clientSecret: string };

/** A question to ask while connecting. Secret answers are encrypted and never shown again. */
export type Field = { key: string; label: string; help?: string; link?: { label: string; url: string }; placeholder?: string; secret?: boolean; optional?: boolean };

export type OAuthSpec = {
  type: "oauth";
  /** Environment variable prefix: X → X_CLIENT_ID and X_CLIENT_SECRET. */
  envPrefix: string;
  /** For networks made of many servers (like Mastodon): ask for the server, then register an app there. */
  perServer?: { fields: Field[]; register(values: Record<string, string>, redirectUri: string): Promise<{ app: OAuthApp; meta: Meta }> };
  authorizeUrl(a: { clientId: string; redirectUri: string; state: string; challenge: string; meta: Meta }): string;
  exchange(a: OAuthApp & { redirectUri: string; code: string; verifier: string; meta: Meta }): Promise<Tokens>;
  /** Missing when the platform gives no way to renew; the person reconnects instead. */
  refresh?(a: OAuthApp & { accessToken: string; refreshToken?: string; meta: Meta }): Promise<Tokens>;
  /** Renewal needs a separate refresh token, which some apps are not given. */
  usesRefreshToken?: boolean;
  /** Renew when less than this much time is left. */
  refreshBeforeMs: number;
  /** Every place this sign-in can post to. With more than one (Pages, channels, locations) the person picks. */
  destinations(accessToken: string, meta: Meta): Promise<Profile[]>;
};

/** For platforms connected with an address, API key, app password, bot token or webhook. */
export type FieldsSpec = {
  type: "fields";
  fields: Field[];
  /** Check the answers with the platform and describe the account. `secret` is encrypted and becomes the session token. */
  connect(values: Record<string, string>): Promise<{ profile: Profile; secret?: string }>;
};

export type PublishMedia = MediaInfo & {
  id: string;
  name: string;
  alt: string;
  /** File bytes. Images can be converted to JPEG and shrunk under a size limit. */
  read(opts?: { jpeg?: boolean; maxBytes?: number }): Promise<{ data: Buffer; mime: string }>;
  /** A signed link the platform can download from. Needs a public WEPOSTED_URL. */
  publicUrl(opts?: { jpeg?: boolean; hours?: number }): string;
};

export type Session = { externalId: string; handle: string; token: string; meta: Meta };
export type Choice = { id: string; name: string };

export type PublishContext = Session & {
  format: string;
  content: VersionContent;
  /** This post's platform settings, already validated against the adapter's `settings` schema. */
  settings: Record<string, unknown>;
  media: PublishMedia[];
  /** Text to post as a reply right after the post. Only set for platforms with `firstComment`. */
  firstComment?: string;
  /** Run once and remember the result, so a retry continues instead of starting over. */
  step<T>(key: string, run: () => Promise<T>): Promise<T>;
  /** Like step, for a request that makes something public. If its outcome is unknown it is never repeated. */
  commit<T>(key: string, run: () => Promise<T>): Promise<T>;
  /** The platform says a committed request never went live, so trying again may repeat it. */
  forget(key: string): Promise<void>;
};
export type Published = { externalId: string; url?: string };

/** What a platform asks of texts AI helped write. */
export type AiRule = {
  /** Added to what the agents write, where the person can change it before approving. */
  line: string;
  /** The rule in plain words, shown to the person beside the version. */
  says: string;
  /** The platform's own page with the rule. */
  from: string;
};

/**
 * Everything WePosted knows about a platform lives in one adapter. To add a platform, write an adapter
 * and list it in index.ts: the API, MCP server, CLI, checks, AI adaptation and scheduler pick it up.
 */
export type Platform = {
  id: string;
  name: string;
  /** The shape a picture made for this platform should have. Default: square, which fits everywhere. */
  pictures?: "square" | "wide" | "tall";
  /** Default: social. */
  group?: Group;
  maxText: number; // per post, measured with `measure`
  measure(text: string): number;
  maxHashtags?: number;
  maxMentions?: number;
  maxLinks?: number;
  titleRequired?: string[]; // formats that need content.title
  maxTitle?: number;
  formats: Format[]; // the first is the default
  mediaRules: MediaRules;
  /** The platform downloads media from us, so WEPOSTED_URL must be reachable from the internet. */
  needsPublicMedia?: boolean;
  /** What is worth knowing about posting there. The AI follows it and the agent's page shows it. `from` is the platform's own page that says so. */
  advice?: { text: string; from?: string }[];
  /** Writing guidance for the AI. */
  brief: string;
  /** Only for a platform that wants to be told when AI helped. */
  aiRule?: AiRule;
  metrics: MetricName[];
  tracksFollowers: boolean;
  /** "assisted" platforms have no publishing API: WePosted prepares the post and reminds the person to publish it. */
  publishing: "api" | "assisted";
  connect: OAuthSpec | FieldsSpec;
  /** For something that happens now and then, such as a launch, so planned weeks leave it out. */
  occasional?: true;
  /** People ask questions here in the open, so its agent also looks for ones worth answering. */
  threads?: boolean;
  /** The network bills whoever owns the app, in cents a time. Plans limit these posts, and their numbers are read less often. */
  charges?: { post: number; link: number; read: number; followers: number; ownApp: { help: string; url: string } };
  /** Choices a post needs beyond its text: subreddit, board, visibility, category. Required fields must be set before publishing. */
  settings?: z.ZodObject;
  /** Live choices for a setting, such as the account's Pinterest boards. Keyed by setting name. */
  choices?: Record<string, (s: Session) => Promise<Choice[]>>;
  /** Settings the person must choose for every post. The others start as they were on the last post. */
  askEachTime?: string[];
  composeUrl?(account: { externalId: string }, format: string): string;
  /** publish() can add ctx.firstComment as a reply. Leave out where the platform gives apps no way to comment. */
  firstComment?: boolean;
  publish?(ctx: PublishContext): Promise<Published>;
  fetchMetrics?(s: Session, externalId: string): Promise<MetricValues>;
  fetchFollowers?(s: Session): Promise<number>;
};
