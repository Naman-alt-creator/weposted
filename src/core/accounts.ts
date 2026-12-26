import { createHash } from "node:crypto";
import { and, eq, gt, inArray, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import { getDb, schema, type DB } from "@/db";
import { hasPlatform, oauthApp, platform } from "@/platforms";
import { sandboxEnabled, SHOWCASE_FACE } from "@/platforms/sandbox";
import type { Field, Meta, OAuthApp, Profile, Session, Tokens } from "@/platforms/types";
import { decrypt, encrypt, token } from "./crypto";
import { AppError, PlatformError } from "./errors";
import { baseUrl } from "./media";
import { notify } from "./notify";
import { accessOf, assertRoomForChannel, billingOn, lockOwner, ownApp, planFor } from "./plans";

export type AccountRow = typeof schema.accounts.$inferSelect;

/** WePosted can renew this account's access itself, so its end date needs nobody. */
const renewsItself = (a: AccountRow) => {
  const c = hasPlatform(a.platform) ? platform(a.platform).connect : null;
  return c?.type !== "oauth" || Boolean(c.refresh && (!c.usesRefreshToken || a.refreshToken));
};
export const publicAccount = (a: AccountRow) => ({
  id: a.id, platform: a.platform, handle: a.handle, name: a.name, avatar: a.avatar, status: a.status, sandbox: a.sandbox, ownApp: ownApp(a), connectedAt: a.createdAt,
  /** When access ends and the person must reconnect. Null when WePosted renews it. */
  endsAt: a.sandbox || !a.expiresAt || renewsItself(a) ? null : a.expiresAt,
});

export const callbackUrl = (platformId: string) => `${baseUrl()}/api/connect/${platformId}/callback`;

type Pending = { verifier: string; app?: OAuthApp; meta: Meta; tokens?: Tokens; destinations?: Profile[] };
const seal = (p: Pending) => encrypt(JSON.stringify(p));
const unseal = (s: string): Pending => {
  const p = JSON.parse(decrypt(s)) as Pending;
  if (p.tokens?.expiresAt) p.tokens.expiresAt = new Date(p.tokens.expiresAt);
  return p;
};

function answers(fields: Field[], values: Record<string, string>) {
  const missing = fields.filter((f) => !f.optional && !values[f.key]?.trim());
  if (missing.length) throw new AppError("invalid", `Fill in: ${missing.map((f) => f.label).join(", ")}.`);
  return Object.fromEntries(fields.map((f) => [f.key, values[f.key]?.trim() ?? ""]));
}

export type ConnectResult = { status: "sign_in"; url: string } | { status: "connected"; account: ReturnType<typeof publicAccount> };

/**
 * Start connecting. Platforms with a sign-in return its address; the others connect straight away from the given answers.
 * With `ownKeys`, the sign-in goes through the person's own app on that network instead of this server's.
 */
export async function startConnect(workspaceId: string, userId: string, platformId: string, values: Record<string, string>, ownKeys?: OAuthApp): Promise<ConnectResult> {
  const p = platform(platformId);
  if (billingOn()) {
    const { plan } = await planFor(workspaceId);
    // Say so before sending someone away to sign in. Reconnecting an account that is already here is always fine.
    if (!(await defaultAccount(workspaceId, p.id))) await assertRoomForChannel(workspaceId);
    if (plan.ownAppOnly && p.charges && !ownKeys) throw new AppError("plan", `On ${plan.name}, ${p.name} works with your own ${p.name} app. Add your app's client ID and secret to connect.`);
  }
  if (p.connect.type === "fields") {
    const { profile, secret } = await p.connect.connect(answers(p.connect.fields, values));
    return { status: "connected", account: publicAccount(await saveAccount(workspaceId, p.id, profile, secret ? { accessToken: secret } : undefined)) };
  }
  const per = p.connect.perServer;
  const own = per ? await per.register(answers(per.fields, values), callbackUrl(p.id)) : null;
  if (ownKeys && per) throw new AppError("invalid", `${p.name} doesn't need an app of your own.`);
  const app = own?.app ?? ownKeys ?? oauthApp(p);
  if (!app) throw new AppError("unavailable", `${p.name} isn't set up on this server. Add ${p.connect.envPrefix}_CLIENT_ID and ${p.connect.envPrefix}_CLIENT_SECRET.`);
  const pending: Pending = { verifier: token(48), meta: own?.meta ?? {}, ...(own || ownKeys ? { app } : {}) };
  const state = token();
  const db = await getDb();
  await db.delete(schema.oauthStates).where(lt(schema.oauthStates.expiresAt, new Date()));
  await db.insert(schema.oauthStates).values({ state, workspaceId, userId, platform: p.id, data: seal(pending), expiresAt: new Date(Date.now() + 15 * 60_000) });
  const challenge = createHash("sha256").update(pending.verifier).digest("base64url");
  return { status: "sign_in", url: p.connect.authorizeUrl({ clientId: app.clientId, redirectUri: callbackUrl(p.id), state, challenge, meta: pending.meta }) };
}

const mine = (userId: string, state: string, stage: string) =>
  and(eq(schema.oauthStates.state, state), eq(schema.oauthStates.userId, userId), eq(schema.oauthStates.stage, stage), gt(schema.oauthStates.expiresAt, new Date()));

/**
 * Finish a sign-in. The state must have been created by the same signed-in person, and works once.
 * With several destinations nothing is saved yet: the person picks with `chooseDestinations`.
 */
export async function finishConnect(userId: string, platformId: string, state: string, code: string): Promise<{ accounts: AccountRow[]; choose?: string }> {
  const p = platform(platformId);
  const db = await getDb();
  const [saved] = await db.delete(schema.oauthStates).where(and(mine(userId, state, "signin"), eq(schema.oauthStates.platform, p.id))).returning();
  if (!saved || p.connect.type !== "oauth") throw new AppError("invalid", "This connection link has expired. Start again.");
  const pending = unseal(saved.data);
  const app = pending.app ?? oauthApp(p);
  if (!app) throw new AppError("unavailable", `${p.name} isn't set up on this server.`);
  const tokens = await p.connect.exchange({ ...app, redirectUri: callbackUrl(p.id), code, verifier: pending.verifier, meta: pending.meta });
  const destinations = await p.connect.destinations(tokens.accessToken, pending.meta);
  if (!destinations.length) throw new AppError("invalid", `This ${p.name} sign-in has nowhere to post to.`);
  const next = { ...pending, tokens, destinations };
  if (destinations.length === 1) return { accounts: [await saveDestination(saved.workspaceId, p.id, next, destinations[0])] };
  const choose = token();
  await db.insert(schema.oauthStates).values({ ...saved, state: choose, stage: "choose", data: seal(next), expiresAt: new Date(Date.now() + 30 * 60_000) });
  return { accounts: [], choose };
}

const saveDestination = (workspaceId: string, platformId: string, p: Pending, d: Profile) =>
  // A destination with its own token isn't covered by the sign-in's refresh token or expiry.
  saveAccount(workspaceId, platformId, { ...d, meta: { ...p.meta, ...d.meta } }, d.accessToken ? { accessToken: d.accessToken, scopes: p.tokens?.scopes } : p.tokens, { app: p.app });

export async function listDestinations(userId: string, state: string) {
  const db = await getDb();
  const [row] = await db.select().from(schema.oauthStates).where(mine(userId, state, "choose"));
  if (!row) throw new AppError("not_found", "This choice has expired. Connect the account again.");
  return { platform: row.platform, destinations: (unseal(row.data).destinations ?? []).map((d) => ({ id: d.externalId, handle: d.handle, name: d.name, avatar: d.avatar ?? null })) };
}

export async function chooseDestinations(userId: string, state: string, ids: string[]) {
  const db = await getDb();
  const [row] = await db.select().from(schema.oauthStates).where(mine(userId, state, "choose"));
  if (!row) throw new AppError("not_found", "This choice has expired. Connect the account again.");
  const pending = unseal(row.data);
  const picked = (pending.destinations ?? []).filter((d) => ids.includes(d.externalId));
  if (!picked.length) throw new AppError("invalid", "Pick at least one place to post to.");
  const out: AccountRow[] = [];
  for (const d of picked) out.push(await saveDestination(row.workspaceId, row.platform, pending, d));
  await db.delete(schema.oauthStates).where(eq(schema.oauthStates.state, state));
  return out.map(publicAccount);
}

/** Live choices for a post setting, such as boards or categories. */
export async function settingChoices(accountId: string, setting: string) {
  const a = await freshAccount(accountId);
  const load = platform(a.platform).choices?.[setting];
  if (!load) throw new AppError("not_found", `${platform(a.platform).name} has no list for "${setting}".`);
  return a.sandbox ? [{ id: "example", name: "Example" }] : load(sessionFor(a));
}

const tokenColumns = (t: Tokens) => ({
  accessToken: encrypt(t.accessToken), ...(t.refreshToken ? { refreshToken: encrypt(t.refreshToken) } : {}), refreshLock: null, tokenIssuedAt: new Date(), expiresAt: t.expiresAt ?? null,
});

export async function saveAccount(workspaceId: string, platformId: string, profile: Profile, tokens?: Tokens, extra: { sandbox?: boolean; app?: OAuthApp } = {}): Promise<AccountRow> {
  const values = {
    handle: profile.handle, name: profile.name, avatar: profile.avatar ?? null, status: "active" as const, sandbox: extra.sandbox ?? false,
    meta: profile.meta ?? {}, app: extra.app ? encrypt(JSON.stringify(extra.app)) : null,
    ...(tokens ? { ...tokenColumns(tokens), scopes: tokens.scopes ?? "" } : {}), updatedAt: new Date(),
  };
  return (await getDb()).transaction(async (t) => {
    const tx = t as unknown as DB;
    if (billingOn()) {
      await lockOwner(tx, (await accessOf(workspaceId, tx)).ownerId);
      const a = schema.accounts;
      const [here] = await tx.select({ id: a.id }).from(a).where(and(eq(a.workspaceId, workspaceId), eq(a.platform, platformId), eq(a.externalId, profile.externalId), ne(a.status, "disconnected")));
      if (!here) await assertRoomForChannel(workspaceId, tx);
    }
    const [row] = await tx
      .insert(schema.accounts)
      .values({ workspaceId, platform: platformId, externalId: profile.externalId, ...values })
      .onConflictDoUpdate({ target: [schema.accounts.workspaceId, schema.accounts.platform, schema.accounts.externalId], set: values })
      .returning();
    // Versions written before an account existed, or left by a removed one, now have somewhere to go.
    await tx.update(schema.versions).set({ accountId: row.id })
      .where(and(eq(schema.versions.workspaceId, workspaceId), eq(schema.versions.platform, platformId), isNull(schema.versions.accountId)));
    return row;
  });
}

export async function addSandboxAccount(workspaceId: string, platformId: string, name?: string) {
  if (!sandboxEnabled()) throw new AppError("unavailable", "Sandbox accounts are off. Set WEPOSTED_SANDBOX=true on a development server.");
  const p = platform(platformId);
  const id = token(4);
  return saveAccount(workspaceId, p.id, { externalId: `sandbox-${id}`, handle: name ?? `sandbox-${id}`, name: name ?? `${p.name} sandbox`, avatar: SHOWCASE_FACE }, undefined, { sandbox: true });
}

export async function defaultAccount(workspaceId: string, platformId: string): Promise<AccountRow | undefined> {
  const db = await getDb();
  const rows = await db.select().from(schema.accounts).where(and(eq(schema.accounts.workspaceId, workspaceId), eq(schema.accounts.platform, platformId)));
  return rows.filter((a) => a.status !== "disconnected").sort((a, b) => Number(b.status === "active") - Number(a.status === "active") || +a.createdAt - +b.createdAt)[0];
}

export async function markExpired(a: AccountRow) {
  const db = await getDb();
  const changed = await db.update(schema.accounts).set({ status: "expired", updatedAt: new Date() }).where(and(eq(schema.accounts.id, a.id), eq(schema.accounts.status, "active"))).returning();
  if (changed.length) {
    await notify(a.workspaceId, {
      type: "account_expired", accountId: a.id, title: `Reconnect your ${platform(a.platform).name} account`,
      body: `WePosted lost access to ${a.handle}. Scheduled posts for it will fail until you reconnect.`,
    });
  }
}

/** Accounts connected in one sign-in, such as several blogs, share its refresh token. They are renewed together. */
async function sameSignIn(a: AccountRow): Promise<AccountRow[]> {
  if (!a.refreshToken) return [a];
  const shared = decrypt(a.refreshToken);
  const rows = await (await getDb()).select().from(schema.accounts)
    .where(and(eq(schema.accounts.workspaceId, a.workspaceId), eq(schema.accounts.platform, a.platform), isNotNull(schema.accounts.refreshToken))).orderBy(schema.accounts.id);
  return rows.filter((r) => r.id === a.id || (r.status !== "disconnected" && decrypt(r.refreshToken!) === shared));
}

/**
 * Renew an account's access when it is close to ending. Refresh tokens can often be used only once, so a
 * short lease makes sure two workers never refresh the same sign-in together.
 */
export async function freshAccount(id: string): Promise<AccountRow> {
  const db = await getDb();
  for (let i = 0; ; i++) {
    const [a] = await db.select().from(schema.accounts).where(eq(schema.accounts.id, id));
    if (!a || a.status === "disconnected") throw new PlatformError("auth", "This account is no longer connected.");
    if (a.status === "expired") throw new PlatformError("auth", `Reconnect your ${platform(a.platform).name} account.`);
    const p = platform(a.platform);
    const app = a.app ? (JSON.parse(decrypt(a.app)) as OAuthApp) : oauthApp(p);
    const oauth = p.connect.type === "oauth" ? p.connect : null;
    const left = a.expiresAt ? +a.expiresAt - Date.now() : Infinity;
    if (a.sandbox || !oauth || left > oauth.refreshBeforeMs) return a;
    const usable = left > 60_000;
    // Without a way to renew, keep using the access until it ends.
    if (!oauth.refresh || !app || !a.accessToken || (oauth.usesRefreshToken && !a.refreshToken)) {
      if (usable) return a;
      await markExpired(a);
      throw new PlatformError("auth", `Your ${p.name} access has ended. Reconnect the account.`);
    }
    const lease = new Date(Date.now() + 60_000);
    const together = await sameSignIn(a);
    if (together.find((x) => x.id === id)?.accessToken !== a.accessToken) continue; // renewed a moment ago
    const first = together[0]; // holds the lease for all of them
    const [leased] = await db.update(schema.accounts).set({ refreshLock: lease })
      .where(and(eq(schema.accounts.id, first.id), eq(schema.accounts.accessToken, first.accessToken!), or(isNull(schema.accounts.refreshLock), lt(schema.accounts.refreshLock, new Date())))).returning();
    if (!leased) {
      if (usable) return a;
      if (i >= 20) throw new PlatformError("temporary", `${p.name} access is still being renewed.`);
      await new Promise((r) => setTimeout(r, 1000));
      continue;
    }
    try {
      const t = await oauth.refresh({ ...app, meta: a.meta, accessToken: decrypt(a.accessToken), refreshToken: a.refreshToken ? decrypt(a.refreshToken) : undefined });
      const done = await db.update(schema.accounts).set({ ...tokenColumns(t), refreshLock: null, updatedAt: new Date() }).where(inArray(schema.accounts.id, together.map((x) => x.id))).returning();
      return done.find((x) => x.id === id)!;
    } catch (e) {
      await db.update(schema.accounts).set({ refreshLock: null }).where(eq(schema.accounts.id, first.id));
      if (usable) return a; // still works for now; the next sweep tries again
      if (e instanceof PlatformError && (e.kind === "auth" || e.kind === "invalid")) {
        await markExpired(a);
        throw new PlatformError("auth", `Your ${p.name} access has ended. Reconnect the account.`);
      }
      throw e;
    }
  }
}

export const sessionFor = (a: AccountRow): Session => ({ externalId: a.externalId, handle: a.handle, token: a.accessToken ? decrypt(a.accessToken) : "", meta: a.meta });

/** Accounts whose access should be renewed by the daily sweep. */
export async function accountsToRefresh() {
  const db = await getDb();
  return db.select({ id: schema.accounts.id, workspaceId: schema.accounts.workspaceId }).from(schema.accounts)
    .where(and(eq(schema.accounts.status, "active"), sql`${schema.accounts.expiresAt} < now() + interval '20 days'`, sql`${schema.accounts.tokenIssuedAt} < now() - interval '25 hours'`));
}
