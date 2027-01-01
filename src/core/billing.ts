// Paying for WePosted through Dodo Payments. Dodo has the last word on every subscription: whatever happens here or
// there, WePosted reads the subscription again from Dodo and stores what it says.
import { createHmac, timingSafeEqual } from "node:crypto";
import { and, eq, inArray, lt } from "drizzle-orm";
import { getDb, schema, type DB } from "@/db";
import { AppError } from "./errors";
import { baseUrl } from "./media";
import { keyState } from "./own-key";
import { billingOn, counts, livePayments as live, lockOwner, ownedBrands, PLANS, planById, planOf, usageOf, type Plan } from "./plans";
import { report } from "./trouble";

const s = schema.subscriptions;
type Sub = typeof s.$inferSelect;
type DodoSubscription = {
  subscription_id: string; status: string; product_id: string; customer: { customer_id: string }; metadata: Record<string, unknown>;
  previous_billing_date: string; next_billing_date: string; cancel_at_next_billing_date: boolean; scheduled_change?: { product_id: string } | null;
};
type DodoProduct = { product_id: string; price?: number | null; metadata?: Record<string, unknown> };

export const PLAN_TAG = "weposted_plan";
/** DODO_PAYMENTS_URL points somewhere else for trying things out with a pretend Dodo. */
export const dodoUrl = () => process.env.DODO_PAYMENTS_URL || (live() ? "https://live.dodopayments.com" : "https://test.dodopayments.com");

/** One request to Dodo. Its own error text is for our log, never for the customer. */
export async function dodo<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(dodoUrl() + path, {
      method, headers: { authorization: `Bearer ${process.env.DODO_PAYMENTS_API_KEY}`, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20_000),
    });
  } catch (e) {
    await report(`billing ${method}`, e);
    throw new AppError("unavailable", "The payment service didn't answer. Nothing was charged. Try again in a minute.");
  }
  const text = await res.text();
  if (!res.ok) {
    // Not a fault: the bank is still working on the payment for a bigger plan.
    if (res.status === 409 && text.includes("PENDING_PLAN_CHANGE_EXISTS")) throw new AppError("conflict", "The payment for your new plan is still being processed. Your plan changes as soon as it goes through, which can take two days with some banks.");
    await report(`billing ${method}`, `${res.status} ${text.slice(0, 300)}`);
    throw new AppError("unavailable", "The payment service couldn't do that. Try again, or manage your payment details from the plan page.");
  }
  return (text ? JSON.parse(text) : null) as T;
}
const at = (id: string) => `/subscriptions/${encodeURIComponent(id)}`;

let known: { until: number; list: DodoProduct[] } | null = null;
/** The products `npm run billing:setup` made, one for each plan. */
async function products(): Promise<DodoProduct[]> {
  if (!known || known.until < Date.now()) known = { until: Date.now() + 3600_000, list: (await dodo<{ items: DodoProduct[] }>("GET", "/products?page_size=100&recurring=true")).items };
  return known.list;
}
async function productFor(plan: Plan): Promise<string> {
  // The price must match too: nobody is sent to pay something else than the page said.
  const p = (await products()).find((x) => x.metadata?.[PLAN_TAG] === plan.id && x.price === plan.price);
  if (p) return p.product_id;
  known = null;
  throw new AppError("unavailable", `${plan.name} can't be bought yet. Whoever runs this server has to run "npm run billing:setup".`);
}
async function planOfProduct(id: string): Promise<string | null> {
  const tag = (await products()).find((p) => p.product_id === id)?.metadata?.[PLAN_TAG] ?? (await dodo<DodoProduct>("GET", `/products/${encodeURIComponent(id)}`)).metadata?.[PLAN_TAG];
  return typeof tag === "string" && planById(tag) ? tag : null;
}

const mine = async (userId: string): Promise<Sub | undefined> => (await (await getDb()).select().from(s).where(eq(s.userId, userId))).find(counts);
/** Dodo still bills it, or tries to. */
const open = (x: Sub | undefined) => Boolean(x && ["active", "past_due", "on_hold", "paused"].includes(x.status));

function assertOn() {
  if (!billingOn()) throw new AppError("unavailable", "This server has no paid plans. Everything is included.");
}
const wanted = (id: string) => {
  const p = planById(id);
  if (!p) throw new AppError("invalid", `Choose one of: ${PLANS.map((x) => x.id).join(", ")}.`);
  return p;
};
async function current(userId: string): Promise<Sub> {
  assertOn();
  const x = await mine(userId);
  if (!x || !open(x)) throw new AppError("conflict", "You have no plan yet. Choose one first.");
  return x;
}

/** A page at Dodo where someone pays for their first month. */
export async function checkout(userId: string, planId: string): Promise<{ url: string }> {
  assertOn();
  const plan = wanted(planId);
  const before = await mine(userId);
  if (before && open(before)) throw new AppError("conflict", "You already have a plan. Change it on the plan page.");
  const [user] = await (await getDb()).select().from(schema.users).where(eq(schema.users.id, userId));
  const back = `${baseUrl()}/settings/plan`;
  const r = await dodo<{ checkout_url: string | null }>("POST", "/checkouts", {
    product_cart: [{ product_id: await productFor(plan), quantity: 1 }],
    customer: before ? { customer_id: before.customerId } : { email: user.email, ...(user.name ? { name: user.name } : {}) },
    metadata: { weposted_user: userId }, return_url: `${back}?paid=1`, cancel_url: back, customization: { theme: "dark" },
  });
  if (!r.checkout_url) throw new AppError("unavailable", "The payment page didn't open. Try again in a minute.");
  return { url: r.checkout_url };
}

/** A bigger plan is charged now, less what is left of this month, and starts once that is paid: some banks take two days. A smaller one starts at the next payment. */
export async function changePlan(userId: string, planId: string) {
  const [x, to] = [await current(userId), wanted(planId)];
  const from = planById(x.plan);
  if (x.status !== "active") throw new AppError("conflict", "Your last payment didn't go through. Update your payment method first.");
  if (x.cancelAtEnd) throw new AppError("conflict", "Your plan is set to end. Keep it first, then change it.");
  if (to.id === x.plan) {
    if (!x.nextPlan) throw new AppError("conflict", `You are already on ${to.name}.`);
    await dodo("DELETE", `${at(x.providerId)}/change-plan/scheduled`); // they changed their mind about the smaller plan
  } else {
    const product_id = await productFor(to);
    await dodo("POST", `${at(x.providerId)}/change-plan`, !from || to.price > from.price
      ? { product_id, quantity: 1, proration_billing_mode: "prorated_immediately", on_payment_failure: "prevent_change" }
      : { product_id, quantity: 1, proration_billing_mode: "full_immediately", effective_at: "next_billing_date" });
  }
  await syncSubscription(x.providerId);
  return showBilling(userId);
}

/** Stop at the end of the paid month, or take that back. */
export async function setCancel(userId: string, cancel: boolean) {
  const x = await current(userId);
  await dodo("PATCH", at(x.providerId), { cancel_at_next_billing_date: cancel });
  await syncSubscription(x.providerId);
  return showBilling(userId);
}

/** Before an account is deleted: the plan ends with the month that is paid, and nothing is charged after that. */
export async function stopPaying(userId: string) {
  const x = await mine(userId);
  if (billingOn() && x && open(x) && !x.cancelAtEnd) await dodo("PATCH", at(x.providerId), { cancel_at_next_billing_date: true });
}

/** Dodo's own page for invoices and payment details. */
export async function portal(userId: string): Promise<{ url: string }> {
  assertOn();
  const x = await mine(userId);
  if (!x) throw new AppError("conflict", "There are no payments yet.");
  const r = await dodo<{ link: string }>("POST", `/customers/${encodeURIComponent(x.customerId)}/customer-portal/session?return_url=${encodeURIComponent(`${baseUrl()}/settings/plan`)}`);
  return { url: r.link };
}

/** Read a subscription from Dodo and store it. Safe to repeat, in any order. */
export async function syncSubscription(id: string): Promise<void> {
  const d = await dodo<DodoSubscription>("GET", at(id));
  const db = await getDb();
  const [stored] = await db.select().from(s).where(eq(s.providerId, id));
  const userId = stored?.userId ?? d.metadata?.weposted_user;
  if (typeof userId !== "string" || (!stored && ["pending", "failed"].includes(d.status))) return; // not ours, or never paid
  const [user] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.id, userId));
  if (!user) return;
  const plan = await planOfProduct(d.product_id);
  if (!plan) throw new Error(`Subscription ${id} is for a product without a WePosted plan.`);
  const next = d.scheduled_change ? await planOfProduct(d.scheduled_change.product_id) : null;
  const values = {
    providerId: id, customerId: d.customer.customer_id, plan, nextPlan: next === plan ? null : next, status: d.status,
    startsAt: new Date(d.previous_billing_date), endsAt: new Date(d.next_billing_date), cancelAtEnd: d.cancel_at_next_billing_date, live: live(), updatedAt: new Date(),
  };
  const double = await db.transaction(async (t) => {
    const tx = t as unknown as DB;
    await lockOwner(tx, userId);
    const [now] = await tx.select().from(s).where(eq(s.userId, userId));
    // An old subscription's last message must not replace the one in use. Two in use means someone paid twice.
    if (now && now.providerId !== id && open(now) && counts(now)) return PAID.includes(d.status) && !d.cancel_at_next_billing_date;
    await tx.insert(s).values({ userId, ...values }).onConflictDoUpdate({ target: s.userId, set: values });
    return false;
  });
  if (double) {
    await report("billing", "A customer has a second subscription. It is set to end, and its payment should be refunded. Look for it in Dodo.");
    await dodo("PATCH", at(id), { cancel_at_next_billing_date: true });
  } else if (PAID.includes(d.status)) {
    // Whoever gave their website before paying gets their agents now.
    const { resumeAnalysis } = await import("./analysis");
    for (const b of await ownedBrands(userId)) await resumeAnalysis(b.id).catch((e) => report("billing", e));
  }
}
const PAID = ["active", "past_due"];

/** Look again after someone comes back from paying, without waiting for Dodo's message. */
export async function refresh(userId: string, id?: string) {
  assertOn();
  const known = (await mine(userId))?.providerId;
  if (id ?? known) await syncSubscription((id ?? known)!);
  return showBilling(userId);
}

/** Messages can get lost. Paid months that seem to be over are looked up before anyone loses their plan. */
export async function sweepSubscriptions(now = new Date()) {
  if (!billingOn()) return;
  const rows = await (await getDb()).select({ id: s.providerId, live: s.live }).from(s).where(and(inArray(s.status, PAID), lt(s.endsAt, now)));
  for (const r of rows.filter(counts)) await syncSubscription(r.id).catch((e) => report("billing", e));
}

/** Standard Webhooks: a signature over the id, the time and the exact body. */
export function verifyWebhook(headers: Headers, body: string, now = Date.now()): string | null {
  const secret = process.env.DODO_PAYMENTS_WEBHOOK_KEY;
  const [id, time, signatures] = ["webhook-id", "webhook-timestamp", "webhook-signature"].map((h) => headers.get(h) ?? "");
  if (!secret || !id || !signatures || !/^\d+$/.test(time) || Math.abs(now / 1000 - Number(time)) > 300) return null;
  const right = createHmac("sha256", Buffer.from(secret.replace(/^whsec_/, ""), "base64")).update(`${id}.${time}.${body}`).digest();
  const ok = signatures.split(" ").some((x) => {
    const given = Buffer.from(x.replace(/^v1,/, ""), "base64");
    return x.startsWith("v1,") && given.length === right.length && timingSafeEqual(given, right);
  });
  return ok ? id : null;
}

export async function handleWebhook(id: string, event: { type?: string; data?: { subscription_id?: string } }) {
  const db = await getDb();
  const e = schema.billingEvents;
  if ((await db.select().from(e).where(eq(e.id, id))).length) return;
  // Written down only once it worked, so Dodo's next try gets another chance.
  if (event.type?.startsWith("subscription.") && event.data?.subscription_id) await syncSubscription(event.data.subscription_id);
  await db.insert(e).values({ id, type: event.type ?? "" }).onConflictDoNothing();
}

const limit = (n: number) => (n === Infinity ? null : n);
/** What a plan includes. null means there is no limit. */
export const publicPlan = (p: Plan) => ({
  id: p.id, name: p.name, price: p.price / 100, drafts: limit(p.drafts), tracked: p.tracked, questions: limit(p.extras.question), articles: limit(p.extras.article), replies: limit(p.extras.reply), pictures: limit(p.extras.picture), answers: limit(p.extras.answer), fixes: limit(p.extras.fix), paidPosts: limit(p.paidPosts), paidLinks: limit(p.paidLinks),
  learning: p.learning, pages: p.pages, rivals: p.rivals, releases: p.releases, refresh: p.refresh, ownKey: p.ownKey,
});

export async function showBilling(userId: string) {
  if (!billingOn()) return { on: false as const };
  const [x, u, key] = [await mine(userId), await usageOf(userId), await keyState(userId)];
  return {
    on: true as const, test: !live(), plan: u.access.plan ? publicPlan(u.access.plan) : null, plans: PLANS.map(publicPlan), used: u.used, key,
    month: { from: u.month.from, to: u.month.to },
    // `state` is what the page says; a customer has no use for Dodo's own words.
    subscription: x ? {
      plan: x.plan, nextPlan: x.nextPlan, endsAt: x.endsAt,
      state: x.cancelAtEnd && planOf(x) ? ("ending" as const) : x.status === "active" && planOf(x) ? ("active" as const) : ["past_due", "on_hold"].includes(x.status) ? ("unpaid" as const) : x.status === "paused" ? ("paused" as const) : ("ended" as const),
    } : null,
  };
}
