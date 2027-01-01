import { z } from "zod";
import { changePlan, checkout, portal, publicPlan, refresh, setCancel, showBilling } from "@/core/billing";
import { deleteKey, saveKey } from "@/core/own-key";
import { PLANS } from "@/core/plans";
import { op } from "./define";

const plan = z.enum(PLANS.map((p) => p.id) as [string, ...string[]]);
export const billingOps = [
  op({
    name: "plans.list", summary: "List the hosted plans, their prices in US dollars a month and what they include. null means no limit.", scope: "read", method: "GET", path: "/plans", withoutWorkspace: true,
    input: z.object({}), run: async () => PLANS.map(publicPlan),
  }),
  op({
    name: "billing.get", summary: "Your plan, what you have used this month and when it starts again. `on` is false on a server without paid plans.", scope: "read", method: "GET", path: "/billing", withoutWorkspace: true,
    input: z.object({}), run: (ctx) => showBilling(ctx.userId),
  }),
  // Everything below spends money or changes what is paid for, so API keys can't do it.
  op({
    name: "billing.checkout", summary: "Open a payment page for a plan. Nothing is charged until it is paid there.", scope: "account", method: "POST", path: "/billing/checkout", withoutWorkspace: true,
    input: z.object({ plan }), run: (ctx, i) => checkout(ctx.userId, i.plan),
  }),
  op({
    name: "billing.change", summary: "Move to another plan. A bigger one is charged now, less what is left of the month, and starts once that is paid, which can take two days with some banks. A smaller one starts at the next payment.", scope: "account", method: "POST", path: "/billing/plan", withoutWorkspace: true,
    input: z.object({ plan }), run: (ctx, i) => changePlan(ctx.userId, i.plan),
  }),
  op({
    name: "billing.cancel", summary: "End your plan when the paid month is over.", scope: "account", method: "POST", path: "/billing/cancel", withoutWorkspace: true,
    input: z.object({}), run: (ctx) => setCancel(ctx.userId, true),
  }),
  op({
    name: "billing.resume", summary: "Keep a plan that was set to end.", scope: "account", method: "POST", path: "/billing/resume", withoutWorkspace: true,
    input: z.object({}), run: (ctx) => setCancel(ctx.userId, false),
  }),
  op({
    name: "billing.portal", summary: "Open the page with invoices and payment details.", scope: "account", method: "POST", path: "/billing/portal", withoutWorkspace: true,
    input: z.object({}), run: (ctx) => portal(ctx.userId),
  }),
  op({
    name: "billing.key", summary: "Use your own OpenAI key, or try the saved one again when `key` is left out. While it works, your plan has no limits on AI work and OpenAI bills you. It is tried with one short question first.", scope: "account", method: "PUT", path: "/billing/key", withoutWorkspace: true,
    input: z.object({ key: z.string().trim().min(20).max(500).optional() }), run: async (ctx, i) => { await saveKey(ctx.userId, i.key); return showBilling(ctx.userId); },
  }),
  op({
    name: "billing.key_delete", summary: "Delete your OpenAI key. WePosted goes back to the amounts in your plan.", scope: "account", method: "DELETE", path: "/billing/key", destructive: true, withoutWorkspace: true,
    input: z.object({}), run: async (ctx) => { await deleteKey(ctx.userId); return showBilling(ctx.userId); },
  }),
  op({
    name: "billing.refresh", summary: "Check the latest payment again, for example right after paying.", scope: "account", method: "POST", path: "/billing/refresh", withoutWorkspace: true,
    input: z.object({ subscriptionId: z.string().regex(/^[\w-]{1,100}$/).optional() }), run: (ctx, i) => refresh(ctx.userId, i.subscriptionId),
  }),
];
