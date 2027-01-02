// Plans, limits and payments, against a pretend Dodo Payments.
import { createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { POST as webhook } from "@/app/api/billing/webhook/route";
import { sweepSubscriptions } from "@/core/billing";
import { PAID_CHECKPOINTS } from "@/core/analytics";
import { askers } from "@/ai/ask";
import { runAgent, setEvery } from "@/core/auto";
import { EXTRA_CENTS, EXTRAS, LIGHT_DRAFT, lightDraft, withoutLinks, takeExtra, type Extra, aiCents, aiModel, assertCanPublish, charged, LATE, monthAt, PLANS, SEARCH_CENTS, searchCents, takeDraft, takeDrafts } from "@/core/plans";
import { getDb, schema } from "@/db";
import { platform, PLATFORMS } from "@/platforms";
import { runPublish } from "@/core/publish";
import { asKey, asUser, mockNetwork, ok, person } from "./helpers";

const DAY = 86400_000;
const SECRET = Buffer.from("a-secret-for-pretend-payments").toString("base64");
type Pretend = { subscription_id: string; status: string; product_id: string; customer: { customer_id: string }; metadata: Record<string, string>; previous_billing_date: string; next_billing_date: string; cancel_at_next_billing_date: boolean; scheduled_change: { product_id: string } | null };
const subs = new Map<string, Pretend>();
const waiting = new Set<string>();
const products = PLANS.map((p) => ({ product_id: `pdt_${p.id}`, price: p.price, metadata: { weposted_plan: p.id } }));
let down = false, slow = false;
let net: ReturnType<typeof mockNetwork>;

beforeAll(() => {
  Object.assign(process.env, { DODO_PAYMENTS_API_KEY: "test-key", DODO_PAYMENTS_WEBHOOK_KEY: `whsec_${SECRET}` });
  net = mockNetwork((r) => {
    const url = new URL(r.url);
    if (!["https://test.dodopayments.com", "https://live.dodopayments.com"].includes(url.origin) || down) return down ? { status: 503, json: { message: "down" } } : undefined;
    const body = r.body ? JSON.parse(r.body) : {};
    const at = `${r.method} ${url.pathname}`;
    if (at === "GET /products") return { json: { items: products } };
    if (at === "POST /checkouts") return { json: { session_id: "cks_1", checkout_url: "https://test.checkout.dodopayments.com/session/cks_1" } };
    if (/^POST \/customers\/.+\/customer-portal\/session$/.test(at)) return { json: { link: "https://test.customer.dodopayments.com/session/1" } };
    const s = subs.get(url.pathname.split("/")[2]);
    if (!s) return { status: 404, json: {} };
    if (at.startsWith("GET /subscriptions/")) return { json: s };
    if (at.endsWith("/change-plan/scheduled")) { s.scheduled_change = null; return { json: {} }; }
    if (at.endsWith("/change-plan") && slow) { // the bank takes its time: a second request is refused
      if (waiting.has(s.subscription_id)) return { status: 409, json: { code: "PENDING_PLAN_CHANGE_EXISTS", message: "A pending plan change already exists for this subscription." } };
      waiting.add(s.subscription_id); return { json: {} };
    }
    if (at.endsWith("/change-plan")) { if (body.effective_at === "next_billing_date") s.scheduled_change = { product_id: body.product_id }; else s.product_id = body.product_id; return { json: {} }; }
    if (r.method === "PATCH") { Object.assign(s, body); return { json: s }; }
    return undefined;
  });
});
afterAll(() => { net.restore(); delete process.env.DODO_PAYMENTS_API_KEY; });
beforeEach(() => { down = slow = false; net.sent.length = 0; });

let n = 0;
async function tell(type: string, id: string, o: { event?: string; key?: string; age?: number } = {}) {
  const body = JSON.stringify({ type, data: { subscription_id: id } });
  const [event, time] = [o.event ?? `evt_${++n}`, String(Math.floor(Date.now() / 1000) - (o.age ?? 0))];
  const sig = createHmac("sha256", Buffer.from(o.key ?? SECRET, "base64")).update(`${event}.${time}.${body}`).digest("base64");
  return webhook(new Request("https://weposted.example.com/api/billing/webhook", { method: "POST", body, headers: { "webhook-id": event, "webhook-timestamp": time, "webhook-signature": `v1,AAAA v1,${sig}` } }));
}
/** Someone who paid for a plan a week ago. */
async function customer(name: string, plan: string, start = Date.now() - 7 * DAY) {
  const p = await person(name);
  const id = `sub_${name}`;
  subs.set(id, { subscription_id: id, status: "active", product_id: `pdt_${plan}`, customer: { customer_id: `cus_${name}` }, metadata: { weposted_user: p.userId }, previous_billing_date: new Date(start).toISOString(), next_billing_date: new Date(start + 30 * DAY).toISOString(), cancel_at_next_billing_date: false, scheduled_change: null });
  expect((await tell("subscription.active", id)).status).toBe(200);
  return { ...p, sub: subs.get(id)!, id };
}
const connect = (web: Awaited<ReturnType<typeof person>>["web"], id: string) => web("POST", "/accounts/sandbox", { platform: id });
const billing = async (web: Awaited<ReturnType<typeof person>>["web"]) => ok(await web("GET", "/billing"));

describe("margins", () => {
  // Dodo's dearest usual case: a card from outside the US on a subscription.
  const fee = (price: number) => price * (0.04 + 0.015 + 0.005) + 40;
  const x = platform("x").charges!;
  it.each(PLANS.map((p) => [p.name, p] as const))("%s keeps at least 90% when every limit is used up", (_, p) => {
    const posts = (p.paidPosts - p.paidLinks) * x.post + p.paidLinks * x.link;
    // Each post's numbers are read once, and followers once a week for each connected account of that network.
    const reads = p.paidPosts * PAID_CHECKPOINTS.length * x.read + (p.paidPosts ? 5 * x.followers : 0);
    const cost = fee(p.price) + p.costs.ai + p.costs.hosting + posts + reads;
    expect((p.price - cost) / p.price).toBeGreaterThanOrEqual(0.9);
  });
  it("prices the models we use", () => {
    expect(aiCents("gpt-6.1-terra", 1_000_000, 0)).toBe(100);
    expect(aiCents("gpt-6-luna", 0, 1_000_000)).toBe(50);
    expect(aiCents("something-new", 1_000_000, 0)).toBe(500);
  });
});

it("starts each month on the day someone began paying", () => {
  const from = new Date("2026-01-31T10:00:00Z");
  expect(monthAt(from, new Date("2026-02-15T00:00:00Z"))).toEqual({ from, to: new Date("2026-02-28T10:00:00Z") });
  expect(monthAt(from, new Date("2026-02-28T10:00:00Z"))).toEqual({ from: new Date("2026-02-28T10:00:00Z"), to: new Date("2026-03-31T10:00:00Z") });
});

describe("without a plan", () => {
  it("can look around, but not write, connect or schedule", async () => {
    const { web, workspaceId } = await person("Nora");
    expect(ok(await web("GET", "/posts"))).toBeTruthy();
    for (const r of [await web("POST", "/ai/generate", { prompt: "Our launch" }), await connect(web, "linkedin")])
      expect(r).toMatchObject({ status: 402, data: { error: { code: "plan", message: expect.stringContaining("Choose a plan") } } });
    // A strategy for their own website is the taste they get, until it has cost its share.
    expect(await aiModel(workspaceId, "strategy")).toBe("best");
    await expect(aiModel(workspaceId, "generate")).rejects.toMatchObject({ code: "plan" });
    await (await getDb()).insert(schema.aiCalls).values({ workspaceId, task: "strategy", model: "gpt-6.1-terra", inputTokens: 100_000, outputTokens: 20_000 });
    await expect(aiModel(workspaceId, "strategy")).rejects.toMatchObject({ code: "plan" });
  });
  it("is not limited when the owner of the server exempts an address", async () => {
    const { web, workspaceId } = await person("Omar");
    process.env.WEPOSTED_UNLIMITED_EMAILS = "someone@else.com, omar@example.com";
    const [u] = await (await getDb()).select().from(schema.users).where(eq(schema.users.name, "Omar"));
    process.env.WEPOSTED_UNLIMITED_EMAILS += `,${u.email.toUpperCase()}`;
    expect(await aiModel(workspaceId, "generate")).toBe("best");
    expect((await connect(web, "linkedin")).status).toBe(200);
    delete process.env.WEPOSTED_UNLIMITED_EMAILS;
  });
});

describe("paying", () => {
  it("opens Dodo's page, then the plan starts when Dodo says it is paid", async () => {
    const p = await person("Pia");
    expect(await p.web("POST", "/billing/checkout", { plan: "gold" })).toMatchObject({ status: 400 });
    expect(ok(await p.web("POST", "/billing/checkout", { plan: "pro" })).url).toContain("dodopayments.com");
    const sent = JSON.parse(net.sent.find((r) => r.url.endsWith("/checkouts"))!.body);
    expect(sent).toMatchObject({ product_cart: [{ product_id: "pdt_pro", quantity: 1 }], metadata: { weposted_user: p.userId }, return_url: "https://weposted.example.com/settings/plan?paid=1" });
    expect((await billing(p.web)).plan).toBeNull();
    const id = "sub_Pia";
    subs.set(id, { subscription_id: id, status: "pending", product_id: "pdt_pro", customer: { customer_id: "cus_Pia" }, metadata: { weposted_user: p.userId }, previous_billing_date: new Date().toISOString(), next_billing_date: new Date(Date.now() + 30 * DAY).toISOString(), cancel_at_next_billing_date: false, scheduled_change: null });
    expect(ok(await p.web("POST", "/billing/refresh", { subscriptionId: id })).plan).toBeNull();
    subs.get(id)!.status = "active";
    // Coming back from the payment page shows the plan, even before Dodo's message arrives.
    expect(ok(await p.web("POST", "/billing/refresh", { subscriptionId: id }))).toMatchObject({ plan: { id: "pro", learning: true }, subscription: { state: "active" }, test: true });
    expect(await p.web("POST", "/billing/checkout", { plan: "pro" })).toMatchObject({ status: 409 });
    expect(ok(await p.web("POST", "/billing/portal")).url).toContain("customer.dodopayments.com");
  });
  it("only believes messages signed by Dodo, once each", async () => {
    const c = await customer("Quinn", "starter");
    c.sub.product_id = "pdt_pro";
    expect((await tell("subscription.plan_changed", c.id, { key: Buffer.from("wrong").toString("base64") })).status).toBe(401);
    expect((await tell("subscription.plan_changed", c.id, { age: 3600 })).status).toBe(401);
    expect((await billing(c.web)).plan.id).toBe("starter");
    down = true; // a failure isn't written down, so the next try works
    expect((await tell("subscription.plan_changed", c.id, { event: "evt_again" })).status).toBe(500);
    down = false;
    expect((await tell("subscription.plan_changed", c.id, { event: "evt_again" })).status).toBe(200);
    expect((await billing(c.web)).plan.id).toBe("pro");
    net.sent.length = 0;
    expect((await tell("subscription.plan_changed", c.id, { event: "evt_again" })).status).toBe(200);
    expect(net.sent).toHaveLength(0);
  });
  it("moves up now, down at the next payment, and can change its mind", async () => {
    const c = await customer("Remy", "starter");
    expect(ok(await c.web("POST", "/billing/plan", { plan: "pro" })).plan.id).toBe("pro");
    expect(JSON.parse(net.sent.find((r) => r.url.endsWith("/change-plan"))!.body)).toMatchObject({ proration_billing_mode: "prorated_immediately", on_payment_failure: "prevent_change" });
    expect(ok(await c.web("POST", "/billing/plan", { plan: "starter" }))).toMatchObject({ plan: { id: "pro" }, subscription: { nextPlan: "starter" } });
    expect(ok(await c.web("POST", "/billing/plan", { plan: "pro" })).subscription.nextPlan).toBeNull();
    expect(ok(await c.web("POST", "/billing/cancel"))).toMatchObject({ plan: { id: "pro" }, subscription: { state: "ending" } });
    expect(await c.web("POST", "/billing/plan", { plan: "starter" })).toMatchObject({ status: 409 });
    expect(ok(await c.web("POST", "/billing/resume")).subscription.state).toBe("active");
  });
  it("keeps the old plan while the bank is still working on the payment, and says so", async () => {
    const c = await customer("Wren", "starter");
    const before = await (await getDb()).select().from(schema.trouble);
    slow = true;
    expect(ok(await c.web("POST", "/billing/plan", { plan: "pro" }))).toMatchObject({ plan: { id: "starter" }, subscription: { plan: "starter", nextPlan: null, state: "active" } });
    const again = await c.web("POST", "/billing/plan", { plan: "pro" });
    expect(again.status).toBe(409);
    expect(JSON.stringify(again)).toContain("still being processed");
    expect(await (await getDb()).select().from(schema.trouble)).toEqual(before); // nothing broke, so the owner isn't told
    c.sub.product_id = "pdt_pro";
    await tell("subscription.plan_changed", c.id);
    expect((await billing(c.web)).plan.id).toBe("pro");
  });
  it("stops counting a plan from test mode once real payments are on, and lets them buy a real one", async () => {
    const c = await customer("Quilla", "starter");
    expect((await billing(c.web)).plan.id).toBe("starter");
    process.env.DODO_PAYMENTS_MODE = "live";
    try {
      expect(await billing(c.web)).toMatchObject({ test: false, plan: null, subscription: null });
      // Bought again with real money: the test plan doesn't make it a second one, and its customer isn't sent along.
      expect(ok(await c.web("POST", "/billing/checkout", { plan: "pro" })).url).toContain("checkout");
      expect(JSON.parse(net.sent.find((r) => r.url.endsWith("/checkouts"))!.body).customer).toMatchObject({ email: expect.any(String) });
      subs.set("sub_real", { ...c.sub, subscription_id: "sub_real", product_id: "pdt_pro", customer: { customer_id: "cus_real" } });
      expect((await tell("subscription.active", "sub_real")).status).toBe(200);
      expect(await billing(c.web)).toMatchObject({ plan: { id: "pro" }, subscription: { plan: "pro", state: "active" } });
      expect(subs.get("sub_real")!.cancel_at_next_billing_date).toBe(false);
    } finally { delete process.env.DODO_PAYMENTS_MODE; }
    expect((await billing(c.web)).plan).toBeNull(); // and a real plan isn't used for trying things out
  });
  it("ends with the paid month, after a few days' grace, and says so when a payment fails", async () => {
    const c = await customer("Sol", "pro");
    c.sub.status = "past_due";
    await tell("subscription.past_due", c.id);
    expect(await billing(c.web)).toMatchObject({ plan: { id: "pro" }, subscription: { state: "unpaid" } });
    c.sub.status = "on_hold";
    await tell("subscription.on_hold", c.id);
    expect(await billing(c.web)).toMatchObject({ plan: null, subscription: { state: "unpaid" } });
    // A lost renewal message: the sweep asks Dodo before anyone loses their plan.
    c.sub.status = "active";
    const start = Date.now() - 31 * DAY;
    Object.assign(c.sub, { previous_billing_date: new Date(start).toISOString(), next_billing_date: new Date(start + 30 * DAY).toISOString() });
    await tell("subscription.updated", c.id);
    expect((await billing(c.web)).plan?.id).toBe("pro");
    Object.assign(c.sub, { previous_billing_date: new Date(start + 30 * DAY).toISOString(), next_billing_date: new Date(start + 60 * DAY).toISOString() });
    await sweepSubscriptions();
    expect(+new Date((await billing(c.web)).subscription.endsAt)).toBe(start + 60 * DAY);
    Object.assign(c.sub, { next_billing_date: new Date(Date.now() - LATE - DAY).toISOString() });
    await tell("subscription.updated", c.id);
    expect(await billing(c.web)).toMatchObject({ plan: null, subscription: { state: "ended" } });
  });
  it("never bills someone twice who paid in two tabs", async () => {
    const c = await customer("Tess", "starter");
    subs.set("sub_twice", { ...c.sub, subscription_id: "sub_twice", product_id: "pdt_pro" });
    await tell("subscription.active", "sub_twice");
    expect(subs.get("sub_twice")!.cancel_at_next_billing_date).toBe(true);
    expect((await billing(c.web)).plan.id).toBe("starter");
  });
  it("keeps money away from API keys", async () => {
    const c = await customer("Uma", "starter");
    const { key } = ok(await c.web("POST", "/keys", { name: "Agent", scopes: ["read", "write", "publish"] }));
    expect(ok(await asKey(key)("GET", "/billing")).plan.id).toBe("starter");
    for (const path of ["/billing/checkout", "/billing/plan"]) expect((await asKey(key)("POST", path, { plan: "pro" })).status).toBe(403);
  });
});

describe("limits", () => {
  it("needs a plan to connect, and has room for one account on every channel", async () => {
    const c = await customer("Vera", "starter");
    for (const id of PLATFORMS.map((p) => p.id)) expect((await connect(c.web, id)).status).toBe(200);
    expect((await billing(c.web)).used.channels).toBe(PLATFORMS.length);
    expect((await connect(c.web, "x")).status).toBe(409);
  });
  it("counts a post once, however often it is rewritten, and gives back what failed", async () => {
    const c = await customer("Will", "starter");
    await connect(c.web, "linkedin");
    ok(await c.web("POST", "/ai/generate", { prompt: "Our launch" }));
    const post = ok(await c.web("POST", "/posts", { body: "We shipped the new editor today." }));
    for (let i = 0; i < 3; i++) ok(await c.web("POST", `/posts/${post.id}/adapt`, { platforms: ["linkedin"], force: true }));
    expect((await billing(c.web)).used.drafts).toBe(1);
    const back = await takeDraft(c.workspaceId);
    expect((await billing(c.web)).used.drafts).toBe(2);
    await back();
    expect((await billing(c.web)).used.drafts).toBe(1);
    // Two at once can't both take the last one.
    const db = await getDb();
    await db.insert(schema.usage).values({ userId: c.userId, workspaceId: c.workspaceId, kind: "draft", ref: "other", amount: PLANS[0].drafts - 2 });
    const both = await Promise.allSettled([takeDraft(c.workspaceId), takeDraft(c.workspaceId)]);
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect((both.find((r) => r.status === "rejected") as PromiseRejectedResult).reason.message).toMatch(/60 AI drafts in Starter this month\. They start again on \d+ \w+/);
    // Last month's drafts don't count.
    await db.update(schema.usage).set({ createdAt: new Date(Date.now() - 20 * DAY) }).where(eq(schema.usage.userId, c.userId));
    expect((await billing(c.web)).used.drafts).toBe(0);
  });
  it("counts a post for many channels as more than one draft", async () => {
    const c = await customer("Xena", "pro");
    await takeDraft(c.workspaceId, { id: "wide", channels: 3 });
    await takeDraft(c.workspaceId, { id: "wide", channels: 21 });
    expect((await billing(c.web)).used.drafts).toBe(3);
  });
  it("moves to the light model in a heavy month, and still writes every draft", async () => {
    const c = await customer("Yan", "starter");
    const spend = async (cents: number) => (await getDb()).insert(schema.aiCalls).values({ workspaceId: c.workspaceId, task: "adapt:x", model: "gpt-6.1-terra", inputTokens: cents * 10_000, outputTokens: 0 });
    expect(await aiModel(c.workspaceId, "generate")).toBe("best");
    expect(await aiModel(c.workspaceId, "article")).toBe("best");
    // Not enough left for a whole article on the strong model, but enough for a post.
    await spend(47);
    expect(await aiModel(c.workspaceId, "article")).toBe("light");
    expect(await aiModel(c.workspaceId, "generate")).toBe("best");
    await spend(10);
    expect(await aiModel(c.workspaceId, "generate")).toBe("light");
    expect(await aiModel(c.workspaceId, "check")).toBe("light");
    await expect(aiModel(c.workspaceId, "edit:shorten")).rejects.toMatchObject({ code: "plan" });
  });
  it("keeps enough aside for someone on every channel", () => {
    for (let n = 0; n <= PLATFORMS.length; n++) expect(lightDraft(n)).toBeLessThanOrEqual(LIGHT_DRAFT);
    expect(lightDraft(5)).toBeGreaterThan(lightDraft(1));
  });
  it("leaves links on X to the customer's own X app", async () => {
    const c = await customer("Lina", "starter");
    await connect(c.web, "x");
    expect([await withoutLinks(c.workspaceId, "x"), await withoutLinks(c.workspaceId, "linkedin")]).toEqual([true, false]);
    const post = ok(await c.web("POST", "/posts", { body: "Read https://a.co" }));
    const v = ok(await c.web("POST", `/posts/${post.id}/adapt`, { platforms: ["x"] })).versions[0];
    const db = await getDb();
    await db.update(schema.versions).set({ content: { title: "", text: "Read https://a.co", parts: [] } }).where(eq(schema.versions.id, v.id));
    const send = () => c.web("POST", `/posts/${post.id}/schedule`, { versionIds: [v.id], mode: "queue" });
    expect(await send()).toMatchObject({ status: 400, data: { error: { message: expect.stringContaining("use your own X app to post with links") } } });
    await db.update(schema.accounts).set({ app: "own" }).where(eq(schema.accounts.workspaceId, c.workspaceId));
    expect(await withoutLinks(c.workspaceId, "x")).toBe(false);
    ok(await send());
  });
  it("spots what X charges more for", () => {
    const v = (text: string, parts: string[] = []) => ({ platform: "x", format: parts.length ? platform("x").formats.find((f) => f.body === "thread")!.id : platform("x").formats[0].id, content: { title: "", text, parts } });
    expect(charged(v("Out now"))).toEqual({ posts: 1, links: 0 });
    expect(charged(v("Out now: weposted.app/new"), "Read https://a.co")).toEqual({ posts: 2, links: 2 });
    expect(charged(v("", ["One", "Two https://a.co", "3.5 times"]))).toEqual({ posts: 3, links: 1 });
    expect(charged({ ...v("Out now"), platform: "linkedin" })).toBeNull();
  });
  it("stops at the month's X posts, counting what is already scheduled", async () => {
    const c = await customer("Zed", "starter");
    await connect(c.web, "x");
    const db = await getDb();
    const make = async (body: string) => {
      const post = ok(await c.web("POST", "/posts", { body }));
      return ok(await c.web("POST", `/posts/${post.id}/adapt`, { platforms: ["x"] })).versions[0] as { id: string; postId: string };
    };
    const schedule = (v: { id: string; postId: string }) => c.web("POST", `/posts/${v.postId}/schedule`, { versionIds: [v.id], mode: "queue" });
    await db.insert(schema.usage).values({ userId: c.userId, workspaceId: c.workspaceId, kind: "paid_post", ref: "earlier", amount: 58 });
    const [a, b, d] = [await make("First thing we shipped."), await make("Second thing we shipped."), await make("Third thing we shipped.")];
    ok(await schedule(a));
    ok(await schedule(b));
    expect(await schedule(d)).toMatchObject({ status: 400, data: { error: { message: expect.stringContaining("60 X posts a month") } } });
    // Going out counts it once, also when it is tried again.
    const [row] = await db.select().from(schema.versions).where(eq(schema.versions.id, a.id));
    await assertCanPublish(row, new Date(), true);
    await assertCanPublish(row, new Date(), true);
    expect((await billing(c.web)).used.paidPosts).toBe(59);
    // Their own app on X has no limit here.
    await db.update(schema.accounts).set({ app: "own" }).where(eq(schema.accounts.workspaceId, c.workspaceId));
    ok(await schedule(d));
  });
  it("lets customers use their own X app", async () => {
    const c = await customer("Abe", "pro");
    const own = ok(await c.web("POST", "/accounts/connect", { platform: "x", ownApp: { clientId: "my-app", clientSecret: "my-secret" } }));
    expect(new URL(own.url).searchParams.get("client_id")).toBe("my-app");
    const x = ok(await c.web("GET", "/platforms")).platforms.find((p: { id: string }) => p.id === "x");
    expect(x.connect).toMatchObject({ available: true, ownApp: { needed: true, callback: "https://weposted.example.com/api/connect/x/callback" } });
  });
  it("holds back posts that come due after the plan ended, and says why", async () => {
    const c = await customer("Bea", "pro");
    await connect(c.web, "linkedin");
    const post = ok(await c.web("POST", "/posts", { body: "We shipped the new editor today." }));
    const { versions } = ok(await c.web("POST", `/posts/${post.id}/adapt`, { platforms: ["linkedin"] }));
    ok(await c.web("POST", `/posts/${post.id}/schedule`, { versionIds: [versions[0].id], mode: "queue" }));
    c.sub.status = "cancelled";
    await tell("subscription.cancelled", c.id);
    const db = await getDb();
    await db.update(schema.versions).set({ status: "publishing" }).where(eq(schema.versions.id, versions[0].id));
    await runPublish({ id: "job", workspaceId: c.workspaceId, type: "publish", payload: { versionId: versions[0].id }, attempts: 1 } as never);
    const after = ok(await c.web("GET", `/posts/${post.id}`)).versions[0];
    expect(after).toMatchObject({ status: "failed", error: { code: "plan", message: expect.stringContaining("Choose a plan") } });
  });
});

describe("articles, replies, questions and pictures", () => {
  it("have amounts of their own, and come back when nothing came of them", async () => {
    const p = await customer("searcher", "starter");
    const used = async () => { const { drafts, articles, replies, questions } = (await billing(p.web)).used; return [drafts, articles, replies, questions]; };
    const back = await takeExtra(p.workspaceId, "article");
    expect(await used()).toEqual([0, 1, 0, 0]);
    await back();
    expect(await used()).toEqual([0, 0, 0, 0]);
    await takeExtra(p.workspaceId, "question", 37);
    await expect(takeExtra(p.workspaceId, "question", 5)).rejects.toThrow(/includes 40 questions a month, and only 3 are left/);
    await takeExtra(p.workspaceId, "reply", 20);
    await expect(takeExtra(p.workspaceId, "reply")).rejects.toThrow(/includes 20 Reddit replies a month, and you've used them all/);
    expect(await used()).toEqual([0, 0, 20, 37]); // no draft was touched
    for (let n = 0; n < 10; n++) await takeExtra(p.workspaceId, "picture");
    await expect(takeExtra(p.workspaceId, "picture")).rejects.toThrow(/includes 10 pictures a month, and you've used them all/);
    expect((await billing(p.web)).used).toMatchObject({ drafts: 0, pictures: 10 });
    // The same kind of work more than once in a month: each time counts.
    await takeDrafts(p.workspaceId, "seo", 30);
    await takeDrafts(p.workspaceId, "seo", 29);
    await expect(takeDrafts(p.workspaceId, "seo", 2)).rejects.toThrow(/needs 2 AI drafts, and Starter has 1 left/);
  });
  it("fit in the plan's AI money together, every one of them used", () => {
    // What each does at most on the light model: its searches, what they bring back, and the writing.
    const luna = (input: number, output: number) => aiCents("gpt-6-luna", input, output);
    // A medium picture is up to 439 tokens and its request up to 300. Working out what to show is extra.
    const PICTURE = aiCents("gpt-image-2.5-flare", 300, 439) + luna(2_200, 150);
    // Each question goes to one assistant, and one list of changes is written for every five.
    const cost: Record<Extra, number> = { question: SEARCH_CENTS + luna(22_000, 2_500) + luna(14_000, 5_000) / 5, article: luna(45_000, 9_000), reply: SEARCH_CENTS + luna(24_000, 4_500), rules: SEARCH_CENTS + luna(11_000, 0), search: SEARCH_CENTS + luna(25_000, 4_000), picture: PICTURE, answer: luna(16_000, 6_000), fix: luna(13_000, 2_000) + 2 * luna(30_000, 4_500) };
    for (const x of EXTRAS) expect(cost[x], x).toBeLessThanOrEqual(EXTRA_CENTS[x]);
    for (const p of PLANS) expect(p.drafts * LIGHT_DRAFT + EXTRAS.reduce((n, x) => n + p.extras[x] * EXTRA_CENTS[x], 0), p.name).toBeLessThan(p.costs.ai * 0.95);
  });
  it("are said to be used up once a month, not as a failure every day", async () => {
    const p = await customer("usedup", "starter");
    await setEvery(p.workspaceId, "geo", "twice");
    const before = process.env.WEPOSTED_AI ?? "auto";
    process.env.WEPOSTED_AI = "openai"; process.env.OPENAI_API_KEY = "sk-test";
    try {
      await takeExtra(p.workspaceId, "question", 40);
      await (await getDb()).insert(schema.searchSetups).values({ workspaceId: p.workspaceId, link: "https://acme.test", name: "Acme", questions: ["best payroll"] }).onConflictDoUpdate({ target: schema.searchSetups.workspaceId, set: { link: "https://acme.test", name: "Acme", questions: ["best payroll"] } });
      for (let n = 0; n < 3; n++) await runAgent({ id: "j", workspace_id: p.workspaceId, type: "agent_run", payload: { agent: "geo" } } as never);
    } finally { process.env.WEPOSTED_AI = before; delete process.env.OPENAI_API_KEY; }
    const told = ok(await p.web("GET", "/notifications")).notifications.filter((n: any) => n.type === "agent:geo");
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ title: "The GEO agent has done what your plan includes this month", body: expect.stringContaining("includes 40 questions a month") });
  });
  it("never suggest a bigger plan than the biggest", async () => {
    const [a, b] = [await customer("Small", "starter"), await customer("Big", "pro")];
    await expect(takeExtra(a.workspaceId, "article", 99)).rejects.toThrow(/bigger plan in Settings/);
    await expect(takeExtra(b.workspaceId, "article", 99)).rejects.toThrow(/start again on \d+ \w+\.$/);
  });
  it("say how many fixes a pull request really holds", async () => {
    const { PER_PULL } = await import("@/core/code"), { readFileSync } = await import("node:fs");
    for (const f of ["src/ui/plan-list.ts", "src/ui/prices.tsx", "src/app/pricing/page.tsx"]) expect(readFileSync(f, "utf8"), f).toContain(`with up to ${PER_PULL} site fixes in each`);
  });
  it("cover every question twice a month", () => { for (const p of PLANS) expect(p.extras.question, p.name).toBe(p.tracked * 2); });
  it("ask one assistant on a server that charges, whatever other keys there are", () => {
    const before = process.env.WEPOSTED_AI ?? "auto";
    process.env.WEPOSTED_AI = "openai"; process.env.PERPLEXITY_API_KEY = "pplx-test"; process.env.OPENAI_API_KEY = "sk-test"; process.env.WEPOSTED_GEO_ASK = "openai, perplexity";
    try { expect(askers().map((x) => x.id)).toEqual(["openai"]); } finally { process.env.WEPOSTED_AI = before; for (const k of ["PERPLEXITY_API_KEY", "OPENAI_API_KEY", "WEPOSTED_GEO_ASK"]) delete process.env[k]; }
  });
});
