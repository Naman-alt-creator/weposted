// A brand's own numbers from Google Search Console and Google Analytics. Read only: nothing is ever changed there.
import { createHash } from "node:crypto";
import { and, eq, gt, lt } from "drizzle-orm";
import { eachLimited } from "@/ai/writer";
import { getDb, schema } from "@/db";
import type { GoogleNumbers, GoogleRow } from "@/db/schema";
import { googleOAuth } from "@/platforms/google";
import { call } from "@/platforms/http";
import type { OAuthApp, Tokens } from "@/platforms/types";
import { begin, everyOf } from "./auto";
import { decrypt, encrypt, token } from "./crypto";
import { AppError, PlatformError } from "./errors";
import { hostOf } from "./links";
import { baseUrl } from "./media";
import { accessOf } from "./plans";
import { setupOf } from "./search-setup";

const { googleLinks: links, oauthStates: states } = schema;
const SEARCH = "https://www.googleapis.com/auth/webmasters.readonly", VISITS = "https://www.googleapis.com/auth/analytics.readonly";
const CONSOLE = "https://www.googleapis.com/webmasters/v3/sites", ADMIN = "https://analyticsadmin.googleapis.com/v1beta", DATA = "https://analyticsdata.googleapis.com/v1beta";
export const DAYS = 28;
const DAY = 86400_000, KIND = "google-data", platform = "Google";
/** Where someone started. Each page asks only for what it shows: Google warns people about Analytics until it has verified the app, not about Search Console. */
export type From = "seo" | "analytics";
const callback = () => `${baseUrl()}/api/google/callback`;
const asking = (scopes: string[]) => googleOAuth({ name: platform, envPrefix: "GOOGLE_DATA", scopes, some: true, destinations: async () => [] });
const oauth = asking([SEARCH, VISITS]);

/** The Google app people allow: one made for this, or the one they sign in to WePosted with when GOOGLE_DATA is true. */
export function googleApp(): OAuthApp | null {
  const e = process.env;
  const [clientId, clientSecret] = e.GOOGLE_DATA_CLIENT_ID ? [e.GOOGLE_DATA_CLIENT_ID, e.GOOGLE_DATA_CLIENT_SECRET] : e.GOOGLE_DATA === "true" ? [e.AUTH_GOOGLE_ID, e.AUTH_GOOGLE_SECRET] : [];
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

type Link = typeof links.$inferSelect;
const rowOf = async (workspaceId: string): Promise<Link | undefined> => (await (await getDb()).select().from(links).where(eq(links.workspaceId, workspaceId)))[0];
const save = async (workspaceId: string, set: Partial<typeof links.$inferInsert>) => { await (await getDb()).update(links).set({ ...set, updatedAt: new Date() }).where(eq(links.workspaceId, workspaceId)); };

export async function googleOf(workspaceId: string) {
  const [r, { plan }, { auto }] = await Promise.all([rowOf(workspaceId), accessOf(workspaceId), setupOf(workspaceId)]);
  return {
    /** New versions of pages that lose clicks, without being asked. */
    refresh: { allowed: Boolean(plan?.refresh), every: everyOf(auto, "refresh") },
    available: Boolean(googleApp()), connected: Boolean(r), expired: r?.status === "expired",
    sites: r?.sites ?? [], properties: r?.properties ?? [], site: r?.site ?? "", property: r?.property ?? "", numbers: r?.numbers ?? null, checkedAt: r?.checkedAt ?? null,
  };
}

// ---------- Connecting ----------
export async function startGoogle(workspaceId: string, userId: string, from: From) {
  const app = googleApp();
  if (!app) throw new AppError("unavailable", "Google isn't set up on this server. docs/GOOGLE.md says how.");
  const db = await getDb(), state = token(), verifier = token(48);
  // One key reads both, so whoever has Analytics already is asked for it again.
  const scopes = from === "analytics" || (await rowOf(workspaceId))?.properties.length ? [SEARCH, VISITS] : [SEARCH];
  await db.delete(states).where(lt(states.expiresAt, new Date()));
  await db.insert(states).values({ state, workspaceId, userId, platform: KIND, data: encrypt(JSON.stringify({ verifier, from })), expiresAt: new Date(Date.now() + 15 * 60_000) });
  return { url: asking(scopes).authorizeUrl({ clientId: app.clientId, redirectUri: callback(), state, challenge: createHash("sha256").update(verifier).digest("base64url"), meta: {} }) };
}

const tokens = (t: Tokens) => ({ accessToken: encrypt(t.accessToken), ...(t.refreshToken ? { refreshToken: encrypt(t.refreshToken) } : {}), expiresAt: t.expiresAt ?? null });

/** The page to go back to when the sign-in was cancelled or failed. */
export async function startedFrom(userId: string, state: string): Promise<From> {
  const [saved] = await (await getDb()).select().from(states).where(and(eq(states.state, state), eq(states.userId, userId), eq(states.platform, KIND)));
  return saved ? (JSON.parse(decrypt(saved.data)) as { from: From }).from : "seo"; // the secret beside it stays here
}

/** The same signed-in person must come back, and each sign-in works once. */
export async function finishGoogle(userId: string, state: string, code: string): Promise<{ from: From; choose: boolean }> {
  const db = await getDb();
  const [saved] = await db.delete(states).where(and(eq(states.state, state), eq(states.userId, userId), eq(states.platform, KIND), gt(states.expiresAt, new Date()))).returning();
  const app = googleApp();
  if (!saved || !app) throw new AppError("invalid", "This connection link has expired. Start again.");
  const { verifier, from } = JSON.parse(decrypt(saved.data)) as { verifier: string; from: From };
  const t = await oauth.exchange({ ...app, redirectUri: callback(), code, verifier, meta: {} });
  const given = (t.scopes ?? `${SEARCH} ${VISITS}`).split(" ");
  const [sites, properties, { link }] = await Promise.all([given.includes(SEARCH) ? sitesOf(t.accessToken) : [] as string[], given.includes(VISITS) ? propertiesOf(t.accessToken) : [], setupOf(saved.workspaceId)]);
  // What is connected already stays as it is when this one brings nothing.
  if (from === "analytics" && !properties.length) throw new AppError("invalid", given.includes(VISITS) ? "That Google account has no Analytics property. Try the account you use for Analytics." : "The Analytics box on Google's screen wasn't ticked. Connect again and tick it.");
  if (from === "seo" && !sites.length) throw new AppError("invalid", "That Google account has no Search Console site. Try the account you use for Search Console.");
  const old = await rowOf(saved.workspaceId);
  const site = old?.site && sites.includes(old.site) ? old.site : matching(sites, link);
  const property = old?.property && properties.some((p) => p.id === old.property) ? old.property : await propertyFor(t.accessToken, properties, link);
  const values = { ...tokens(t), status: "active" as const, sites, properties, site, property, numbers: null, checkedAt: null, updatedAt: new Date() };
  await db.insert(links).values({ workspaceId: saved.workspaceId, ...values }).onConflictDoUpdate({ target: links.workspaceId, set: values });
  if (site || property) await refreshGoogle(saved.workspaceId).catch(() => {}); // the page says what is missing
  return { from, choose: Boolean((sites.length && !site) || (properties.length && !property)) };
}

async function sitesOf(access: string) {
  const { data } = await call<{ siteEntry?: { siteUrl: string; permissionLevel?: string }[] }>(CONSOLE, { platform, token: access });
  return (data.siteEntry ?? []).filter((s) => s.permissionLevel !== "siteUnverifiedUser").map((s) => s.siteUrl).sort();
}
async function propertiesOf(access: string) {
  const { data } = await call<{ accountSummaries?: { displayName?: string; propertySummaries?: { property: string; displayName?: string }[] }[] }>(`${ADMIN}/accountSummaries?pageSize=200`, { platform, token: access });
  return (data.accountSummaries ?? []).flatMap((a) => (a.propertySummaries ?? []).map((p) => ({ id: p.property, name: p.displayName ?? p.property, account: a.displayName ?? "" })));
}
const bare = (u: string) => hostOf(u).replace(/^www\./, "");
/** The Search Console entry for a website, whole domains first. Never a guess: another site's numbers would be worse than none. */
export function matching(sites: string[], link: string): string {
  const host = link && bare(link);
  if (!host) return "";
  const domain = (s: string) => (s.startsWith("sc-domain:") ? s.slice(10) : "");
  return sites.find((s) => domain(s) === host) ?? sites.filter((s) => !domain(s) && bare(s) === host).sort((a, b) => Number(b.startsWith("https")) - Number(a.startsWith("https")) || a.length - b.length)[0] ?? sites.find((s) => domain(s) && host.endsWith(`.${domain(s)}`)) ?? "";
}
/** The Analytics property that measures this website, by the address it was set up with. */
async function propertyFor(access: string, properties: Link["properties"], link: string) {
  const host = link && bare(link);
  if (!host) return "";
  const seen = await eachLimited(properties.slice(0, 40), 5, async (p) => {
    const { data } = await call<{ dataStreams?: { webStreamData?: { defaultUri?: string } }[] }>(`${ADMIN}/${p.id}/dataStreams`, { platform, token: access });
    return data.dataStreams?.some((s) => s.webStreamData?.defaultUri && bare(s.webStreamData.defaultUri) === host) ? p.id : "";
  });
  return seen.flatMap((s) => (s.status === "fulfilled" && s.value ? [s.value] : []))[0] ?? "";
}

export async function chooseGoogle(workspaceId: string, i: { site?: string; property?: string }) {
  const r = await rowOf(workspaceId);
  if (!r) throw new AppError("conflict", "Connect Google first.");
  const site = i.site ?? r.site, property = i.property ?? r.property;
  if (site && !r.sites.includes(site)) throw new AppError("invalid", "That site isn't in the connected Search Console.");
  if (property && !r.properties.some((p) => p.id === property)) throw new AppError("invalid", "That property isn't in the connected Analytics.");
  await save(workspaceId, { site, property, numbers: null, checkedAt: null });
  return site || property ? refreshGoogle(workspaceId) : googleOf(workspaceId);
}
export async function disconnectGoogle(workspaceId: string) {
  await (await getDb()).delete(links).where(eq(links.workspaceId, workspaceId));
  return { disconnected: true };
}

// ---------- Reading ----------
async function access(r: Link): Promise<string> {
  if (r.status === "expired") throw new AppError("conflict", "WePosted lost access to Google. Connect it again.");
  if (r.expiresAt && +r.expiresAt - Date.now() > 2 * 60_000) return decrypt(r.accessToken);
  const app = googleApp();
  if (!app) throw new AppError("unavailable", "Google isn't set up on this server.");
  try {
    if (!r.refreshToken) throw new PlatformError("auth", "no way to renew");
    const t = await oauth.refresh!({ ...app, meta: {}, accessToken: "", refreshToken: decrypt(r.refreshToken) });
    await save(r.workspaceId, tokens(t));
    return t.accessToken;
  } catch (e) { return lost(r, e); }
}
async function lost(r: Link, e: unknown): Promise<never> {
  if (!(e instanceof PlatformError) || (e.kind !== "auth" && e.kind !== "invalid")) throw e;
  await save(r.workspaceId, { status: "expired" });
  throw new AppError("conflict", "WePosted lost access to Google. Connect it again.");
}

/** Get the last 28 days again. One of the two failing doesn't hide the other. */
export async function refreshGoogle(workspaceId: string) {
  const r = await rowOf(workspaceId);
  if (!r) throw new AppError("conflict", "Connect Google first.");
  const key = await access(r), { name } = await setupOf(workspaceId);
  const [search, visits] = await Promise.allSettled([r.site ? searchNumbers(key, r.site, name) : null, r.property ? visitNumbers(key, r.property) : null]);
  for (const x of [search, visits]) if (x.status === "rejected" && x.reason instanceof PlatformError && x.reason.kind === "auth") await lost(r, x.reason);
  const said = (x: PromiseSettledResult<unknown>, what: string) => (x.status === "rejected" ? [`${what} didn't answer this time. ${x.reason instanceof PlatformError ? x.reason.message.slice(0, 200) : ""}`.trim()] : []);
  const numbers: GoogleNumbers = {
    search: search.status === "fulfilled" ? search.value : r.numbers?.search ?? null, visits: visits.status === "fulfilled" ? visits.value : r.numbers?.visits ?? null,
    problems: [...said(search, "Search Console"), ...said(visits, "Analytics")],
  };
  await save(workspaceId, { numbers, checkedAt: new Date() });
  if (r.site) await begin(workspaceId, "refresh");
  return googleOf(workspaceId);
}

const iso = (daysAgo: number) => new Date(Date.now() - daysAgo * DAY).toISOString().slice(0, 10);
const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
const flat = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

type Found = { keys?: string[]; clicks: number; impressions: number; ctr: number; position: number };
/** Google's numbers for the last two or three days aren't final, so they are left out. */
async function searchNumbers(key: string, site: string, brand: string): Promise<NonNullable<GoogleNumbers["search"]>> {
  const from = iso(DAYS + 2), to = iso(3);
  const ask = async (dimensions: string[], rowLimit: number, startDate = from, endDate = to) =>
    (await call<{ rows?: Found[] }>(`${CONSOLE}/${encodeURIComponent(site)}/searchAnalytics/query`, { platform, token: key, json: { startDate, endDate, dimensions, rowLimit } })).data.rows ?? [];
  const [[now], [old], queries, pages, pairs, had] = await Promise.all([ask([], 1), ask([], 1, iso(2 * DAYS + 2), iso(DAYS + 3)), ask(["query"], 10), ask(["page"], 1000), ask(["query", "page"], 1000), ask(["page"], 1000, iso(2 * DAYS + 2), iso(DAYS + 3))]);
  const row = (r: Found): GoogleRow => ({ name: r.keys?.[0] ?? "", clicks: r.clicks, impressions: r.impressions, ctr: round(r.ctr * 100), position: round(r.position) });
  const seen = new Set<string>(), own = flat(brand);
  // Searches where the site shows up just below the first few results: a better page there pays off soonest. Their own name isn't one of them.
  const near = pairs.filter((r) => r.position > 4 && r.position <= 20 && r.impressions >= 10 && !(own.length > 2 && flat(r.keys![0]).includes(own)))
    .sort((a, b) => b.impressions - a.impressions).filter((r) => !seen.has(r.keys![0]) && seen.add(r.keys![0])).slice(0, 6).map((r) => ({ ...row(r), page: r.keys![1] }));
  const quiet = pages.filter((r) => r.position <= 10 && r.impressions >= 100 && r.ctr < 0.01).sort((a, b) => b.impressions - a.impressions).slice(0, 4).map(row);
  // Pages that lost three clicks in ten or more. Small numbers jump around by themselves, and a front page isn't an article.
  const has = new Map(pages.map((r) => [r.keys![0], r]));
  const falling = had.filter((r) => r.clicks >= 10 && !/^https?:\/\/[^/]+\/?$/.test(r.keys![0])).map((r) => ({ ...row(has.get(r.keys![0]) ?? { keys: r.keys, clicks: 0, impressions: 0, ctr: 0, position: r.position }), before: r.clicks }))
    .filter((r) => r.clicks <= r.before * 0.7).sort((a, b) => (b.before - b.clicks) - (a.before - a.clicks)).slice(0, 4);
  const total = (r?: Found) => ({ clicks: r?.clicks ?? 0, impressions: r?.impressions ?? 0 });
  return { from, to, ...total(now), ctr: round((now?.ctr ?? 0) * 100), position: now ? round(now.position) : null, before: old ? total(old) : null, queries: queries.map(row), pages: pages.slice(0, 10).map(row), near, quiet, falling };
}

/** The searches Google shows one page for, most seen first. Empty without Search Console, or when it doesn't answer: writing goes on without them. */
export async function searchesOf(workspaceId: string, page: string): Promise<GoogleRow[]> {
  const r = await rowOf(workspaceId);
  if (!r?.site) return [];
  try {
    const { data } = await call<{ rows?: Found[] }>(`${CONSOLE}/${encodeURIComponent(r.site)}/searchAnalytics/query`, {
      platform, token: await access(r), json: { startDate: iso(92), endDate: iso(3), dimensions: ["query"], rowLimit: 25, dimensionFilterGroups: [{ filters: [{ dimension: "page", operator: "equals", expression: page }] }] },
    });
    return (data.rows ?? []).sort((a, b) => b.impressions - a.impressions).slice(0, 12).map((x) => ({ name: (x.keys?.[0] ?? "").slice(0, 150), clicks: x.clicks, impressions: x.impressions, ctr: round(x.ctr * 100), position: round(x.position) }));
  } catch (e) { if (!(e instanceof AppError)) throw e; return []; }
}

const AI: [RegExp, string][] = [[/chatgpt|openai/, "ChatGPT"], [/perplexity/, "Perplexity"], [/gemini|bard\.google/, "Gemini"], [/claude|anthropic/, "Claude"], [/copilot/, "Copilot"], [/grok/, "Grok"], [/deepseek/, "DeepSeek"], [/meta\.ai/, "Meta AI"]];
const SOCIAL: [RegExp, string][] = [[/linkedin|lnkd\.in/, "linkedin"], [/^t\.co$|(^|\.)x\.com$|twitter/, "x"], [/instagram/, "instagram"], [/youtu/, "youtube"], [/tiktok/, "tiktok"], [/threads\./, "threads"], [/facebook|^fb$/, "facebook"], [/reddit/, "reddit"], [/pinterest/, "pinterest"]];
type Report = { rows?: { dimensionValues?: { value?: string }[]; metricValues?: { value?: string }[] }[] };
async function visitNumbers(key: string, property: string): Promise<NonNullable<GoogleNumbers["visits"]>> {
  const now = { startDate: iso(DAYS), endDate: iso(1) }, old = { startDate: iso(2 * DAYS), endDate: iso(DAYS + 1) };
  const ask = async (body: object) => (await call<Report>(`${DATA}/${property}:runReport`, { platform, token: key, json: body })).data.rows ?? [];
  const names = (x: string) => [{ name: x }];
  const [groups, sources, landing] = await Promise.all([
    ask({ dateRanges: [now, old], dimensions: names("sessionDefaultChannelGroup"), metrics: names("sessions"), limit: 100 }),
    ask({ dateRanges: [now], dimensions: names("sessionSource"), metrics: names("sessions"), limit: 1000, orderBys: [{ metric: { metricName: "sessions" }, desc: true }] }),
    ask({ dateRanges: [now], dimensions: names("landingPage"), metrics: names("sessions"), limit: 8, orderBys: [{ metric: { metricName: "sessions" }, desc: true }], dimensionFilter: { filter: { fieldName: "sessionDefaultChannelGroup", stringFilter: { value: "Organic Search" } } } }),
  ]);
  const text = (r: NonNullable<Report["rows"]>[number], i = 0) => r.dimensionValues?.[i]?.value ?? "", count = (r: NonNullable<Report["rows"]>[number]) => Number(r.metricValues?.[0]?.value ?? 0);
  // With two periods, Google adds which one a row belongs to as the last value.
  const kinds = new Map<string, { name: string; sessions: number; before: number }>();
  for (const r of groups) { const k = kinds.get(text(r)) ?? { name: text(r), sessions: 0, before: 0 }; k[text(r, 1) === "date_range_1" ? "before" : "sessions"] += count(r); kinds.set(k.name, k); }
  const tally = (list: [RegExp, string][]) => {
    const n = new Map<string, number>();
    for (const r of sources) { const hit = list.find(([is]) => is.test(text(r).toLowerCase())); if (hit) n.set(hit[1], (n.get(hit[1]) ?? 0) + count(r)); }
    return [...n].map(([name, sessions]) => ({ name, sessions })).sort((a, b) => b.sessions - a.sessions);
  };
  const channels = [...kinds.values()].sort((a, b) => b.sessions - a.sessions);
  const sum = (k: "sessions" | "before") => channels.reduce((n, c) => n + c[k], 0);
  return { from: now.startDate, to: now.endDate, sessions: sum("sessions"), before: sum("before"), channels: channels.filter((c) => c.sessions).slice(0, 8), ai: tally(AI), social: tally(SOCIAL), landing: landing.map((r) => ({ name: text(r), sessions: count(r) })) };
}
