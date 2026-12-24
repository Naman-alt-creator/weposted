// Shared by Instagram and Threads, which publish the same way: create a container, wait for it, publish it.
import { PlatformError, StillProcessing } from "@/core/errors";
import { call, inSeconds, query } from "./http";
import type { MetricValues, OAuthSpec, Profile, PublishContext, Tokens } from "./types";

export type Meta = { name: string; graph: string; statusField: "status" | "status_code" };

export const post = (m: Meta, path: string, token: string, form: Record<string, string>, commit = false) =>
  call<{ id?: string }>(`${m.graph}/${path}`, { platform: m.name, form: { ...form, access_token: token }, commit }).then((r) => r.data);
export const get = <T>(m: Meta, path: string, token: string, params: Record<string, string>) =>
  call<T>(query(`${m.graph}/${path}`, { ...params, access_token: token }), { platform: m.name }).then((r) => r.data);

export async function container(m: Meta, c: PublishContext, key: string, path: string, form: Record<string, string>): Promise<string> {
  const made = await c.step(key, async () => {
    const { id } = await post(m, path, c.token, form);
    if (!id) throw new PlatformError("temporary", `${m.name} returned no upload ID.`);
    return { id: String(id), at: Date.now() };
  });
  return made.id;
}

export async function waitUntilReady(m: Meta, c: PublishContext, id: string) {
  const since = await c.step(`waiting:${id}`, async () => Date.now());
  const data = await get<Record<string, string>>(m, id, c.token, { fields: m.statusField === "status" ? "status,error_message" : "status_code" });
  const status = data[m.statusField];
  if (status === "FINISHED" || status === "PUBLISHED") return;
  if (status === "ERROR") throw new PlatformError("invalid", `${m.name} could not process the media${data.error_message ? ` (${data.error_message})` : ""}.`);
  if (status === "EXPIRED") throw new PlatformError("invalid", `${m.name}'s upload expired. Try again.`);
  if (Date.now() - since > 20 * 60_000) throw new PlatformError("invalid", `${m.name} took too long to process the media.`);
  throw new StillProcessing(15_000);
}

export async function publishContainer(m: Meta, c: PublishContext, key: string, path: string, creationId: string): Promise<string> {
  return c.commit(key, async () => {
    const { id } = await post(m, path, c.token, { creation_id: creationId }, true);
    if (!id) throw new PlatformError("uncertain", `${m.name} accepted the post but returned no ID. Check ${m.name} to see it.`);
    return String(id);
  });
}

/** The post is already live here, so a missing link must never turn into a failure. */
export async function permalink(m: Meta, c: PublishContext, id: string): Promise<string | undefined> {
  return get<{ permalink?: string }>(m, id, c.token, { fields: "permalink" }).then((r) => r.permalink, () => undefined);
}

export async function insights(m: Meta, token: string, id: string, names: Record<string, keyof MetricValues>): Promise<MetricValues> {
  type Out = { data?: { name: string; values?: { value?: number }[]; total_value?: { value?: number } }[] };
  const { data } = await get<Out>(m, `${id}/insights`, token, { metric: Object.keys(names).join(",") });
  const out: MetricValues = {};
  for (const row of data ?? []) {
    const value = row.total_value?.value ?? row.values?.[0]?.value;
    const name = names[row.name];
    if (name && typeof value === "number") out[name] = (out[name] ?? 0) + value;
  }
  return out;
}

/** Both use one-hour tokens swapped for 60-day tokens, which are renewed with themselves. */
export function metaOAuth(o: {
  meta: Meta; root: string; envPrefix: string; authorize: string; tokenUrl: string; scopes: string[]; grant: "ig" | "th"; profile: (token: string) => Promise<Profile>;
}): OAuthSpec {
  const long = (d: Record<string, unknown>): Tokens => ({ accessToken: String(d.access_token), expiresAt: inSeconds(d.expires_in) });
  return {
    type: "oauth",
    envPrefix: o.envPrefix,
    refreshBeforeMs: 20 * 86400_000,
    authorizeUrl: (a) => query(o.authorize, { client_id: a.clientId, redirect_uri: a.redirectUri, response_type: "code", scope: o.scopes.join(","), state: a.state }),
    async exchange(a) {
      const { data } = await call(o.tokenUrl, {
        platform: o.meta.name,
        form: { client_id: a.clientId, client_secret: a.clientSecret, grant_type: "authorization_code", redirect_uri: a.redirectUri, code: a.code.replace(/#_$/, "") },
      });
      const short = (Array.isArray(data.data) ? data.data[0] : data) as { access_token: string };
      const res = await call(query(`${o.root}/access_token`, { grant_type: `${o.grant}_exchange_token`, client_secret: a.clientSecret, access_token: short.access_token }), { platform: o.meta.name });
      return { ...long(res.data), scopes: o.scopes.join(" ") };
    },
    async refresh(a) {
      const { data } = await call(query(`${o.root}/refresh_access_token`, { grant_type: `${o.grant}_refresh_token`, access_token: a.accessToken }), { platform: o.meta.name });
      return long(data);
    },
    destinations: async (token) => [await o.profile(token)],
  };
}
