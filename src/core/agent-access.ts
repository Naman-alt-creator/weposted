// Signing in to the MCP server from an AI agent (OAuth 2.1 with PKCE, as the MCP specification asks): the agent sends the person
// to /oauth/authorize, they choose what it may do, and it gets a key that lasts an hour plus a secret for the next one.
// Everything it can reach is decided by the same checks as for an API key (server/caller.ts), because that is what it gets.
import { and, eq, gt, isNotNull, isNull, lt, or } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { KEY_SCOPES } from "@/ops/define";
import { mayUse } from "./access";
import { sha256, sign, token, verifySignature } from "./crypto";
import { baseUrl } from "./media";
import { mayWorkIn } from "./plans";

const MINUTE = 60_000, DAY = 86400_000;
const CODE_LASTS = 5 * MINUTE, KEY_LASTS = 60 * MINUTE, UNUSED_LASTS = 90 * DAY;
/** An agent whose answer got lost may ask once more with the same secret. After this, using it again means someone copied it. */
const GRACE = MINUTE;

export const mcpUrl = () => `${baseUrl()}/api/mcp`;
const metadataUrl = () => `${baseUrl()}/.well-known/oauth-protected-resource/api/mcp`;
/** Tells an agent without a working key where to sign in. */
export const challenge = (had: boolean) => `Bearer ${had ? 'error="invalid_token", ' : ""}resource_metadata="${metadataUrl()}", scope="${KEY_SCOPES.join(" ")}"`;

export const resourceMetadata = () => ({
  resource: mcpUrl(), resource_name: "WePosted", authorization_servers: [baseUrl()], scopes_supported: KEY_SCOPES,
  bearer_methods_supported: ["header"], resource_documentation: `${baseUrl()}/mcp`,
});
export const serverMetadata = () => ({
  issuer: baseUrl(), authorization_endpoint: `${baseUrl()}/oauth/authorize`, token_endpoint: `${baseUrl()}/api/oauth/token`,
  registration_endpoint: `${baseUrl()}/api/oauth/register`, revocation_endpoint: `${baseUrl()}/api/oauth/revoke`,
  scopes_supported: [...KEY_SCOPES, "offline_access"], response_types_supported: ["code"], response_modes_supported: ["query"],
  grant_types_supported: ["authorization_code", "refresh_token"], code_challenge_methods_supported: ["S256"],
  token_endpoint_auth_methods_supported: ["none"], revocation_endpoint_auth_methods_supported: ["none"],
  authorization_response_iss_parameter_supported: true, service_documentation: `${baseUrl()}/mcp`,
});

/** An error in the words the OAuth specification uses, so agents know what to do next. */
export class AccessError extends Error {
  constructor(public code: "invalid_request" | "invalid_client" | "invalid_grant" | "invalid_target" | "invalid_scope" | "unsupported_grant_type" | "unsupported_response_type" | "access_denied" | "invalid_redirect_uri" | "invalid_client_metadata", message: string) {
    super(message);
  }
}

// ---------- which agent is asking ----------
export type Client = { id: string; name: string; redirects: string[] };
const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\])$/;
/** Addresses a browser would run or open itself instead of handing to an app. */
const NEVER = /^(javascript|data|vbscript|file|blob|about|view-source|ws|wss|ftp|filesystem|chrome|mailto|tel|sms):$/;

function readRedirect(uri: string): URL | null {
  if (uri.length > 500 || !URL.canParse(uri)) return null;
  const u = new URL(uri);
  if (u.hash || uri.includes("#") || u.username || u.password || NEVER.test(u.protocol)) return null;
  if (u.protocol === "http:") return LOOPBACK.test(u.hostname) ? u : null;
  return u;
}
/** An app on the person's own computer listens on a different port each time, so the port isn't compared there. */
const sameRedirect = (kept: string, asked: string) => {
  if (kept === asked) return true;
  const a = readRedirect(kept), b = readRedirect(asked);
  return Boolean(a && b && a.protocol === "http:" && b.protocol === "http:" && a.hostname === b.hostname && a.pathname === b.pathname && a.search === b.search);
};
/** "claude.ai", or what to call an app on this computer. */
export const placeOf = (redirect: string) => { const u = new URL(redirect); return u.protocol === "https:" ? u.host : "this computer"; };

/** Letters that can't be seen or that turn the text around would let one name pass for another. */
const cleanName = (s: unknown) => (typeof s === "string" ? s.normalize("NFKC").replace(/[\p{C}\p{Zl}\p{Zp}]/gu, "").replace(/\s+/g, " ").trim().slice(0, 60) : "");

/** Agents register themselves, without anyone signing in. The answer is signed and handed back as their id, so there is nothing for a stranger to fill our database with. */
export function registerClient(body: unknown) {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const redirects = Array.isArray(b.redirect_uris) ? b.redirect_uris : [];
  if (!redirects.length || redirects.length > 10 || !redirects.every((r): r is string => typeof r === "string" && readRedirect(r) !== null)) throw new AccessError("invalid_redirect_uri", "Send 1 to 10 redirect_uris that use https, an app's own scheme, or http on localhost.");
  const name = cleanName(b.client_name) || placeOf(redirects[0]);
  const kept = Buffer.from(JSON.stringify([name, redirects])).toString("base64url");
  if (kept.length > 3000) throw new AccessError("invalid_client_metadata", "Those redirect_uris are too long.");
  return {
    client_id: `${kept}.${sign(`agent:${kept}`)}`, client_id_issued_at: Math.floor(Date.now() / 1000), client_name: name, redirect_uris: redirects,
    grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none", scope: [...KEY_SCOPES, "offline_access"].join(" "),
  };
}
export function readClient(id: string | undefined): Client | null {
  const [kept, sig = ""] = (id ?? "").split(".");
  if (!kept || !verifySignature(`agent:${kept}`, sig)) return null;
  const [name, redirects] = JSON.parse(Buffer.from(kept, "base64url").toString()) as [string, string[]];
  return { id: id!, name, redirects };
}

// ---------- what it asks for ----------
export type Asked = { client: Client; redirect: string; state?: string; challenge: string; scopes: string[] };
/** `redirect` is null when the person must not be sent anywhere, because we can't tell who is asking. */
export type Refused = { redirect: string | null; message: string };

const back = (redirect: string, values: Record<string, string | undefined>) => {
  const u = new URL(redirect);
  for (const [k, v] of Object.entries({ ...values, iss: baseUrl() })) if (v !== undefined) u.searchParams.set(k, v);
  return u.toString();
};
const isOurs = (resource: string) => [mcpUrl(), baseUrl()].includes(resource.replace(/\/+$/, ""));

export function readRequest(q: Record<string, string | undefined>): Asked | Refused {
  const client = readClient(q.client_id);
  if (!client) return { redirect: null, message: "WePosted doesn’t know this agent any more. Remove WePosted from it, add it again, and it will start over." };
  const redirect = q.redirect_uri ?? (client.redirects.length === 1 ? client.redirects[0] : "");
  if (!client.redirects.some((r) => sameRedirect(r, redirect))) return { redirect: null, message: "It asked to send you somewhere other than the address it gave us at first, so WePosted stopped. Remove WePosted from it and add it again." };
  const no = (error: AccessError["code"], message: string): Refused => ({ redirect: back(redirect, { error, error_description: message, state: q.state }), message });
  if (q.response_type !== "code") return no("unsupported_response_type", "Only response_type=code is supported.");
  if (q.code_challenge_method !== "S256" || !/^[\w-]{43}$/.test(q.code_challenge ?? "")) return no("invalid_request", "PKCE with code_challenge_method=S256 is required.");
  if (q.resource && !isOurs(q.resource)) return no("invalid_target", `This server only gives access to ${mcpUrl()}.`);
  const wanted = (q.scope ?? "").split(/\s+/).filter((s) => (KEY_SCOPES as readonly string[]).includes(s));
  return { client, redirect, state: q.state, challenge: q.code_challenge!, scopes: wanted.length ? [...new Set(["read", ...wanted])] : [...KEY_SCOPES] };
}
export const refused = (r: Asked | Refused): r is Refused => "message" in r;
export const denied = (a: Asked) => back(a.redirect, { error: "access_denied", error_description: "The person said no.", state: a.state });

/** The brands this person can let an agent into, the open one first. */
export async function brandsFor(userId: string) {
  const [m, w, u] = [schema.members, schema.workspaces, schema.users];
  const rows = await (await getDb()).select({ id: w.id, name: w.name, role: m.role, open: u.workspaceId }).from(m).innerJoin(w, eq(w.id, m.workspaceId)).innerJoin(u, eq(u.id, m.userId)).where(eq(m.userId, userId)).orderBy(m.createdAt);
  const may = await Promise.all(rows.map((r) => mayWorkIn(r.id, r.role)));
  return rows.filter((_, i) => may[i]).sort((a, b) => Number(b.id === b.open) - Number(a.id === a.open)).map(({ id, name }) => ({ id, name }));
}

/** The person said yes. Returns where to send them, with a code the agent swaps for a key. */
export async function allow(a: Asked, userId: string, workspaceId: string, scopes: string[]) {
  if (!(await brandsFor(userId)).some((b) => b.id === workspaceId)) throw new AccessError("access_denied", "You can’t open that brand.");
  const db = await getDb(), c = schema.agentCodes, code = token(32);
  await db.delete(c).where(lt(c.expiresAt, new Date()));
  // Never more than it asked for, whatever the form says.
  const granted = KEY_SCOPES.filter((s) => s === "read" || (a.scopes.includes(s) && scopes.includes(s)));
  await db.insert(c).values({ hash: sha256(code), clientId: a.client.id, name: a.client.name, redirectUri: a.redirect, challenge: a.challenge, workspaceId, userId, scopes: granted, expiresAt: new Date(Date.now() + CODE_LASTS) });
  return back(a.redirect, { code, state: a.state });
}

// ---------- keys ----------
const k = schema.apiKeys;
const pair = () => {
  const key = `wep_${token(32)}`, refresh = `wepr_${token(32)}`, now = Date.now();
  return { key, refresh, row: { prefix: key.slice(0, 10), hash: sha256(key), expiresAt: new Date(now + KEY_LASTS), refreshHash: sha256(refresh), refreshedAt: new Date(now), refreshExpiresAt: new Date(now + UNUSED_LASTS) } };
};
const answer = (p: ReturnType<typeof pair>, scopes: string[]) => ({ access_token: p.key, token_type: "Bearer", expires_in: KEY_LASTS / 1000, refresh_token: p.refresh, scope: scopes.join(" ") });

export async function giveKey(f: Record<string, string | undefined>) {
  const client = readClient(f.client_id);
  if (!client) throw new AccessError("invalid_client", "Unknown client_id. Register again.");
  if (f.resource && !isOurs(f.resource)) throw new AccessError("invalid_target", `This server only gives access to ${mcpUrl()}.`);
  const db = await getDb();
  if (f.grant_type === "authorization_code") {
    const c = schema.agentCodes;
    // Taken out in one step, so two requests with the same code can't both succeed.
    const [code] = f.code ? await db.delete(c).where(eq(c.hash, sha256(f.code))).returning() : [];
    if (!code || code.expiresAt < new Date() || code.clientId !== client.id || (f.redirect_uri !== undefined && f.redirect_uri !== code.redirectUri)) throw new AccessError("invalid_grant", "This code was used before, has expired or belongs to another client. Sign in again.");
    if (!f.code_verifier || Buffer.from(sha256(f.code_verifier), "hex").toString("base64url") !== code.challenge) throw new AccessError("invalid_grant", "The code_verifier doesn't match.");
    const p = pair();
    await db.insert(k).values({ ...p.row, workspaceId: code.workspaceId, userId: code.userId, name: code.name, scopes: code.scopes, clientId: client.id, sentTo: placeOf(code.redirectUri) });
    return answer(p, code.scopes);
  }
  if (f.grant_type === "refresh_token") {
    const hash = sha256(f.refresh_token ?? "");
    const [row] = await db.select({ key: k, email: schema.users.email }).from(k).innerJoin(schema.users, eq(schema.users.id, k.userId))
      .where(and(or(eq(k.refreshHash, hash), eq(k.oldRefreshHash, hash)), isNull(k.revokedAt), gt(k.refreshExpiresAt, new Date())));
    const gone = new AccessError("invalid_grant", "This connection has ended. Sign in again.");
    if (!row || row.key.clientId !== client.id || !mayUse(row.email)) throw gone;
    if (row.key.refreshHash !== hash && Date.now() - +row.key.refreshedAt! > GRACE) {
      await db.update(k).set({ revokedAt: new Date() }).where(eq(k.id, row.key.id));
      throw gone;
    }
    const p = pair();
    const done = await db.update(k).set({ ...p.row, oldRefreshHash: row.key.refreshHash }).where(and(eq(k.id, row.key.id), eq(k.refreshHash, row.key.refreshHash!), isNull(k.revokedAt))).returning({ id: k.id });
    if (!done.length) throw new AccessError("invalid_grant", "Another request renewed this connection at the same moment. Use its answer.");
    return answer(p, row.key.scopes);
  }
  throw new AccessError("unsupported_grant_type", "Use authorization_code or refresh_token.");
}

/** The agent signs out. Says nothing about whether the key existed. */
export async function endConnection(secret: string | undefined) {
  if (!secret) return;
  const hash = sha256(secret);
  await (await getDb()).update(k).set({ revokedAt: new Date() }).where(and(or(eq(k.hash, hash), eq(k.refreshHash, hash)), isNull(k.revokedAt), isNotNull(k.clientId)));
}
