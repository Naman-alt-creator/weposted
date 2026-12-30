// Reading a brand's own numbers from Search Console and Analytics, against a pretend Google.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { finishGoogle, matching, startedFrom } from "@/core/google";
import { getDb, schema } from "@/db";
import { mockNetwork, ok, person, type Sent } from "./helpers";

const SCOPES = "https://www.googleapis.com/auth/webmasters.readonly https://www.googleapis.com/auth/analytics.readonly";
const row = (keys: string[], clicks: number, impressions: number, position: number) => ({ keys, clicks, impressions, ctr: clicks / impressions, position });
let scope: string, sites: { siteUrl: string; permissionLevel: string }[], broken: Record<string, { status: number; json: object }>, net: ReturnType<typeof mockNetwork>;

function google(r: Sent): { status?: number; json?: unknown } {
  const fail = Object.entries(broken).find(([part]) => r.url.includes(part));
  if (fail) return fail[1];
  const body = () => JSON.parse(r.body) as { startDate: string; dimensions: { name: string }[] | string[]; dateRanges: object[]; dimensionFilter?: object };
  if (r.url.includes("oauth2.googleapis.com/token")) return { json: { access_token: `at-${r.body.includes("grant_type=refresh_token") ? "new" : "first"}`, refresh_token: "rt", expires_in: 3600, scope } };
  if (r.url.endsWith("/webmasters/v3/sites")) return { json: { siteEntry: sites } };
  if (r.url.includes("/accountSummaries")) return { json: { accountSummaries: [{ displayName: "Acme", propertySummaries: [{ property: "properties/1", displayName: "Old site" }, { property: "properties/2", displayName: "Acme site" }] }] } };
  if (r.url.includes("/dataStreams")) return { json: { dataStreams: [{ webStreamData: { defaultUri: r.url.includes("properties/2") ? "https://www.acme.com" : "https://old.example" } }] } };
  if (r.url.includes("/searchAnalytics/query")) {
    const d = body().dimensions.join();
    if (d === "") return { json: { rows: [row([], 40, 2000, 11.26)] } };
    if (d === "query") return { json: { rows: [row(["acme"], 30, 60, 1.1), row(["payroll for bakeries"], 2, 300, 8.44)] } };
    if (d === "page") return { json: { rows: [row(["https://acme.com/"], 30, 400, 2), row(["https://acme.com/pricing"], 1, 900, 6)] } };
    return { json: { rows: [row(["acme payroll login"], 1, 500, 6), row(["payroll for bakeries", "https://acme.com/blog"], 2, 300, 8.44), row(["payroll for bakeries", "https://acme.com/"], 0, 20, 15), row(["far away", "https://acme.com/x"], 0, 900, 55), row(["rare", "https://acme.com/x"], 0, 3, 7)] } };
  }
  if (r.url.includes(":runReport")) {
    const line = (v: string[], n: number) => ({ dimensionValues: v.map((value) => ({ value })), metricValues: [{ value: String(n) }] });
    const d = (body().dimensions as { name: string }[])[0].name;
    if (d === "sessionDefaultChannelGroup") return { json: { rows: [line(["Direct", "date_range_0"], 50), line(["Organic Search", "date_range_0"], 40), line(["Organic Search", "date_range_1"], 20)] } };
    if (d === "sessionSource") return { json: { rows: [line(["(direct)"], 50), line(["linkedin.com"], 6), line(["lnkd.in"], 2), line(["t.co"], 3), line(["chatgpt.com"], 5), line(["perplexity.ai"], 1), line(["netflix.com"], 1)] } };
    return { json: { rows: [line(["/blog"], 25)] } };
  }
  return { status: 404, json: { error: { message: "not found" } } };
}

beforeEach(() => {
  scope = SCOPES; broken = {};
  sites = [{ siteUrl: "https://acme.com/", permissionLevel: "siteOwner" }, { siteUrl: "sc-domain:acme.com", permissionLevel: "siteFullUser" }, { siteUrl: "https://secret.example/", permissionLevel: "siteUnverifiedUser" }];
  vi.stubEnv("GOOGLE_DATA", "true"); vi.stubEnv("AUTH_GOOGLE_ID", "gid"); vi.stubEnv("AUTH_GOOGLE_SECRET", "gsecret");
  net = mockNetwork(google);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

async function brand(name: string, website = "https://www.acme.com") {
  const me = await person(name);
  await (await getDb()).insert(schema.searchSetups).values({ workspaceId: me.workspaceId, link: website, name: "Acme" });
  const signIn = async (from = "seo") => new URL(ok(await me.web("POST", "/google/connect", { from })).url);
  const connect = async (from = "analytics") => { const u = await signIn(from); return finishGoogle(me.userId, u.searchParams.get("state")!, "code"); };
  return { ...me, signIn, connect, get: async () => ok(await me.web("GET", "/google")) };
}

describe("connecting Google", () => {
  it("asks only to read, keeps the keys encrypted and picks the site and property of this brand", async () => {
    const b = await brand("gconnect"), url = await b.signIn("analytics");
    expect(url.searchParams.get("scope")).toBe(SCOPES);
    expect(url.searchParams.get("redirect_uri")).toMatch(/\/api\/google\/callback$/);
    expect(await finishGoogle(b.userId, url.searchParams.get("state")!, "code")).toEqual({ from: "analytics", choose: false });
    const g = await b.get();
    expect(g).toMatchObject({ connected: true, expired: false, site: "sc-domain:acme.com", property: "properties/2" });
    expect(g.sites).not.toContain("https://secret.example/");
    expect(JSON.stringify(g)).not.toMatch(/at-first|"rt"|Token/);
    const [saved] = await (await getDb()).select().from(schema.googleLinks).where(eq(schema.googleLinks.workspaceId, b.workspaceId));
    expect(saved.accessToken + saved.refreshToken).not.toMatch(/at-first|rt$/);
    expect(net.sent.filter((s) => /googleapis\.com\/(webmasters|v1beta)/.test(s.url)).every((s) => s.method === "GET" || /query$|:runReport$/.test(s.url))).toBe(true);
  });
  it("works once, and only for the person who started it", async () => {
    const b = await brand("gonce"), other = await person("gother"), state = (await b.signIn()).searchParams.get("state")!;
    await expect(finishGoogle(other.userId, state, "code")).rejects.toThrow(/expired/);
    await finishGoogle(b.userId, state, "code");
    await expect(finishGoogle(b.userId, state, "code")).rejects.toThrow(/expired/);
    expect(ok(await other.web("GET", "/google")).connected).toBe(false);
  });
  it("never guesses a site: with no match it asks, and refuses one that isn't theirs", async () => {
    const b = await brand("gask", "https://elsewhere.example");
    expect((await b.connect()).choose).toBe(true);
    expect(await b.get()).toMatchObject({ site: "", property: "", numbers: null });
    expect((await b.web("PUT", "/google", { site: "https://rival.example/" })).status).toBe(400);
    expect(ok(await b.web("PUT", "/google", { site: "https://acme.com/" })).numbers).toMatchObject({ search: { clicks: 40 }, visits: null });
  });
  it("asks for Search Console alone first, then adds Analytics without losing the site they picked", async () => {
    const [search] = SCOPES.split(" "), b = await brand("gtwo");
    expect((await b.signIn("seo")).searchParams.get("scope")).toBe(search);
    scope = search; await b.connect("seo");
    expect(await b.get()).toMatchObject({ properties: [], numbers: { search: { clicks: 40 }, visits: null } });
    ok(await b.web("PUT", "/google", { site: "https://acme.com/" }));
    scope = SCOPES; await b.connect("analytics");
    expect(await b.get()).toMatchObject({ site: "https://acme.com/", property: "properties/2", numbers: { search: { clicks: 40 }, visits: { sessions: 90 } } });
    // Connecting again from the SEO page must not drop Analytics.
    expect((await b.signIn("seo")).searchParams.get("scope")).toBe(SCOPES);
  });
  it("keeps what is connected when the next sign-in brings nothing, and says why", async () => {
    const b = await brand("gone"); scope = SCOPES.split(" ")[0]; await b.connect("seo");
    await expect(b.connect("analytics")).rejects.toThrow(/Analytics box/);
    expect(await b.get()).toMatchObject({ connected: true, site: "sc-domain:acme.com", numbers: { search: { clicks: 40 } } });
    scope = "openid";
    await expect(b.connect("seo")).rejects.toThrow(/at least one box/);
    scope = SCOPES; sites = [];
    await expect(b.connect("seo")).rejects.toThrow(/no Search Console site/);
  });
  it("goes back to the page it was started from when it is cancelled", async () => {
    const b = await brand("gback"), other = await person("gbackother");
    for (const from of ["seo", "analytics"]) expect(await startedFrom(b.userId, (await b.signIn(from)).searchParams.get("state")!)).toBe(from);
    expect(await startedFrom(other.userId, (await b.signIn("analytics")).searchParams.get("state")!)).toBe("seo");
  });
  it("isn't offered on a server without it", async () => {
    vi.stubEnv("GOOGLE_DATA", "");
    const b = await brand("goff");
    expect((await b.get()).available).toBe(false);
    expect((await b.web("POST", "/google/connect", {})).status).toBeGreaterThanOrEqual(400);
  });
  it("is deleted with its numbers when they disconnect", async () => {
    const b = await brand("gbye"); await b.connect();
    ok(await b.web("DELETE", "/google"));
    expect(await b.get()).toMatchObject({ connected: false, numbers: null });
  });
});

describe("the numbers", () => {
  it("say what Google said, and point to what pays off soonest", async () => {
    const b = await brand("gnumbers"); await b.connect();
    const { search, visits } = (await b.get()).numbers;
    expect(search).toMatchObject({ clicks: 40, impressions: 2000, ctr: 2, position: 11.3, before: { clicks: 40, impressions: 2000 } });
    // Their own name, far-away places and rare searches are left out, and each search is there once.
    expect(search.near).toEqual([{ name: "payroll for bakeries", clicks: 2, impressions: 300, ctr: 0.7, position: 8.4, page: "https://acme.com/blog" }]);
    expect(search.quiet.map((p: { name: string }) => p.name)).toEqual(["https://acme.com/pricing"]);
    expect(visits).toMatchObject({ sessions: 90, before: 20, social: [{ name: "linkedin", sessions: 8 }, { name: "x", sessions: 3 }], ai: [{ name: "ChatGPT", sessions: 5 }, { name: "Perplexity", sessions: 1 }], landing: [{ name: "/blog", sessions: 25 }] });
  });
  it("keep the last ones when half of Google fails, and say which half", async () => {
    const b = await brand("ghalf"); await b.connect();
    broken = { ":runReport": { status: 403, json: { error: { message: "Google Analytics Data API is disabled" } } } };
    const { numbers, expired } = ok(await b.web("POST", "/google/check"));
    expect(expired).toBe(false);
    expect(numbers.visits.sessions).toBe(90);
    expect(numbers.problems).toEqual([expect.stringMatching(/^Analytics didn't answer.*disabled/)]);
  });
  it("renew access by themselves, and ask to connect again once it is gone", async () => {
    const b = await brand("grenew"); await b.connect();
    const late = async () => (await getDb()).update(schema.googleLinks).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(schema.googleLinks.workspaceId, b.workspaceId));
    await late(); ok(await b.web("POST", "/google/check"));
    expect(net.sent.at(-1)!.headers.get("authorization")).toBe("Bearer at-new");
    await late(); broken = { "/token": { status: 400, json: { error: "invalid_grant" } } };
    expect((await b.web("POST", "/google/check")).status).toBe(409);
    expect(await b.get()).toMatchObject({ connected: true, expired: true, numbers: { search: { clicks: 40 } } });
  });
});

it("matches a website to its own Search Console entry, whole domains first", () => {
  const all = ["http://acme.com/", "https://www.acme.com/", "sc-domain:acme.com", "sc-domain:notacme.com"];
  expect(matching(all, "https://www.acme.com")).toBe("sc-domain:acme.com");
  expect(matching(all.slice(0, 2), "acme.com")).toBe("https://www.acme.com/");
  expect(matching(all, "https://blog.acme.com")).toBe("sc-domain:acme.com");
  expect(matching(["sc-domain:cme.com"], "https://acme.com")).toBe("");
  expect(matching(all, "")).toBe("");
});
