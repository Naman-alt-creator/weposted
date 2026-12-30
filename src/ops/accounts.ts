import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { addSandboxAccount, callbackUrl, chooseDestinations, listDestinations, publicAccount, settingChoices, startConnect } from "@/core/accounts";
import { connectedPlatforms } from "@/core/adapt";
import { AppError } from "@/core/errors";
import { accessOf, billingOn } from "@/core/plans";
import { getDb, schema } from "@/db";
import { ADAPTERS, BLOGS, isConfigured, PLATFORMS } from "@/platforms";
import { sandboxEnabled } from "@/platforms/sandbox";
import { op } from "./define";

async function owned(workspaceId: string, id: string) {
  const [a] = await (await getDb()).select().from(schema.accounts).where(and(eq(schema.accounts.id, id), eq(schema.accounts.workspaceId, workspaceId), ne(schema.accounts.status, "disconnected")));
  if (!a) throw new AppError("not_found", "Account not found.");
  return a;
}

export const accountOps = [
  op({
    name: "platforms.list", summary: "List the channels, the most important first, then the blogs articles can go to, with their formats, limits, media rules, post settings and how each one is connected.", scope: "read", method: "GET", path: "/platforms",
    input: z.object({}),
    run: async (ctx) => {
      const connected = await connectedPlatforms(ctx.workspaceId);
      const { plan } = billingOn() ? await accessOf(ctx.workspaceId) : { plan: null };
      return {
      sandbox: sandboxEnabled(),
      platforms: [...PLATFORMS, ...BLOGS, ...ADAPTERS.filter((p) => connected.includes(p.id) && !PLATFORMS.includes(p) && !BLOGS.includes(p))].map((p) => ({
        id: p.id, name: p.name, group: p.group ?? "social", main: PLATFORMS.includes(p), connected: connected.includes(p.id), publishing: p.publishing, maxText: p.maxText, maxHashtags: p.maxHashtags ?? null, pictures: p.pictures ?? "square", formats: p.formats.map((f) => ({ ...f, needsTitle: p.titleRequired?.includes(f.id) ?? false })), mediaRules: p.mediaRules, metrics: p.metrics, tracksFollowers: p.tracksFollowers, firstComment: p.firstComment ?? false,
        settings: p.settings ? z.toJSONSchema(p.settings, { io: "input" }) : null, settingsWithChoices: Object.keys(p.choices ?? {}),
        connect: { type: p.connect.type === "oauth" ? "sign_in" : "fields", fields: p.connect.type === "fields" ? p.connect.fields : (p.connect.perServer?.fields ?? []), available: isConfigured(p) || Boolean(p.charges),
          /** For a network that charges per post: connect through an app of your own. Its callback address goes in that app's settings. */
          ownApp: p.charges ? { needed: Boolean(plan?.ownAppOnly) || !isConfigured(p), callback: callbackUrl(p.id), ...p.charges.ownApp } : null },
      })),
      };
    },
  }),
  op({
    name: "accounts.list", summary: "List connected social accounts and whether any must be reconnected.", scope: "read", method: "GET", path: "/accounts", input: z.object({}),
    run: async (ctx) => (await (await getDb()).select().from(schema.accounts).where(and(eq(schema.accounts.workspaceId, ctx.workspaceId), ne(schema.accounts.status, "disconnected"))).orderBy(schema.accounts.createdAt)).map(publicAccount),
  }),
  op({
    name: "accounts.connect", summary: "Connect an account. Returns a sign-in address to open, or the connected account for platforms that use an address or key.", scope: "account", method: "POST", path: "/accounts/connect",
    input: z.object({
      platform: z.string(), fields: z.record(z.string(), z.string().max(4000)).default({}).describe("Answers to the platform's connect fields"),
      ownApp: z.object({ clientId: z.string().trim().min(1).max(500), clientSecret: z.string().trim().min(1).max(1000) }).optional().describe("Your own app on the network, to connect through it instead of this server's. Stored encrypted"),
    }),
    run: (ctx, i) => startConnect(ctx.workspaceId, ctx.userId, i.platform, i.fields, i.ownApp),
  }),
  op({
    name: "accounts.destinations", summary: "After a sign-in that reaches several places (pages, channels, locations), list them.", scope: "account", method: "GET", path: "/accounts/choose/{state}",
    input: z.object({ state: z.string() }), run: (ctx, i) => listDestinations(ctx.userId, i.state),
  }),
  op({
    name: "accounts.choose", summary: "Connect the places picked from accounts.destinations.", scope: "account", method: "POST", path: "/accounts/choose/{state}",
    input: z.object({ state: z.string(), ids: z.array(z.string()).min(1) }), run: (ctx, i) => chooseDestinations(ctx.userId, i.state, i.ids),
  }),
  op({
    name: "accounts.sandbox", summary: "Add a pretend account that follows a platform's rules but publishes nothing. Development servers only.", scope: "account", method: "POST", path: "/accounts/sandbox",
    input: z.object({ platform: z.string(), name: z.string().trim().min(1).max(60).optional().describe("The name to show on it") }), run: async (ctx, i) => publicAccount(await addSandboxAccount(ctx.workspaceId, i.platform, i.name)),
  }),
  op({
    name: "accounts.choices", summary: "List the live choices for a post setting on an account, such as its boards or categories.", scope: "read", method: "GET", path: "/accounts/{id}/choices/{setting}",
    input: z.object({ id: z.string(), setting: z.string() }),
    run: async (ctx, i) => settingChoices((await owned(ctx.workspaceId, i.id)).id, i.setting),
  }),
  op({
    name: "accounts.disconnect", summary: "Disconnect an account and delete its stored access. Its approved posts go back to drafts.", scope: "account", method: "DELETE", path: "/accounts/{id}", destructive: true,
    input: z.object({ id: z.string() }),
    async run(ctx, i) {
      const a = await owned(ctx.workspaceId, i.id);
      const db = await getDb();
      await db.transaction(async (tx) => {
        await tx.update(schema.accounts).set({ status: "disconnected", accessToken: null, refreshToken: null, app: null, updatedAt: new Date() }).where(eq(schema.accounts.id, a.id));
        await tx.update(schema.versions).set({ status: "draft", scheduledAt: null, updatedAt: new Date() }).where(and(eq(schema.versions.accountId, a.id), eq(schema.versions.status, "scheduled")));
        // Published posts keep the link so their history stays readable.
        await tx.update(schema.versions).set({ accountId: null }).where(and(eq(schema.versions.accountId, a.id), eq(schema.versions.status, "draft")));
      });
      return { disconnected: true };
    },
  }),
];
