import { AppError, OutOfCredit, PlatformError } from "@/core/errors";
import { publicRequest } from "@/core/safe-fetch";
import type { PublishMedia } from "./types";

type Options = {
  platform: string;
  method?: string;
  token?: string;
  headers?: Record<string, string>;
  json?: unknown;
  form?: Record<string, string>;
  body?: BodyInit;
  /** This request makes something public, so a lost answer must not be retried. */
  commit?: boolean;
  timeoutMs?: number;
  /** The address came from a person (their own server, a webhook), so private networks are refused. */
  userHost?: boolean;
};

const NOT_SENT = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT"]);

type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose => typeof v === "object" && v !== null;

function readError(body: unknown, text: string): { message: string; code?: number; transient?: boolean; retryAfter?: number } {
  const b = (body ?? {}) as Loose;
  const nested = isObject(b.error) ? b.error : null;
  const listed = Array.isArray(b.errors) && isObject(b.errors[0]) ? b.errors[0] : {};
  const e = nested ?? b;
  // Slack and some servers answer with a few plain words instead of JSON.
  const words = !Object.keys(b).length && text.length < 200 && !text.includes("<") ? text.trim() : "";
  const message = [e.error_user_msg, e.message, listed.message, listed.detail, listed.title, b.error_description, b.error_message, b.description, b.detail, b.title, b.error, words].find((m) => typeof m === "string" && m) as string | undefined;
  const named = nested && typeof nested.code === "string" && nested.code.includes("_") ? ` (${nested.code})` : ""; // TikTok's codes say more than its messages
  const wait = Number(b.retry_after ?? (isObject(b.parameters) ? b.parameters.retry_after : 0));
  return {
    message: (message ?? "no details given").slice(0, 400) + named, transient: e.is_transient === true, ...(wait > 0 ? { retryAfter: wait } : {}),
    code: nested && typeof nested.code === "number" ? nested.code : undefined, // only Meta's numbers are looked at below, and it nests them
  };
}

/** Some platforms number their posts beyond what a JavaScript number can hold. Those stay text, so an ID is never rounded. */
const keepLongIds = (_key: string, value: unknown, context?: { source?: string }) =>
  typeof value === "number" && Number.isInteger(value) && !Number.isSafeInteger(value) && context?.source ? context.source : value;

/** One request to a platform, with every failure turned into a PlatformError that says whether to retry. */
export async function call<T = Record<string, unknown>>(url: string, o: Options): Promise<{ data: T; headers: Headers }> {
  const headers: Record<string, string> = { accept: "application/json", "user-agent": "WePosted/0.2", ...o.headers };
  if (o.token) headers.authorization = `Bearer ${o.token}`;
  let body = o.body;
  if (o.json !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(o.json);
  } else if (o.form) {
    body = new URLSearchParams(o.form); // fetch sets the content type
  }
  let status: number;
  let answered: Headers;
  let text: string;
  try {
    const method = o.method ?? (body ? "POST" : "GET");
    if (o.userHost) {
      // Request turns any body type (JSON, form, files) into bytes and sets its content type.
      const req = new Request(url, { method, headers, body });
      const res = await publicRequest(new URL(url), {
        method, headers: Object.fromEntries(req.headers), body: body ? Buffer.from(await req.arrayBuffer()) : undefined, timeoutMs: o.timeoutMs ?? 45_000,
      });
      status = res.status;
      answered = new Headers(Object.entries(res.headers).flatMap(([k, v]) => (v === undefined ? [] : [[k, String(v)] as [string, string]])));
      text = res.body.toString("utf8");
    } else {
      const res = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(o.timeoutMs ?? 45_000), redirect: "error" });
      status = res.status;
      answered = res.headers;
      text = await res.text();
    }
  } catch (e) {
    const { code: own, cause } = e as { code?: string; cause?: { code?: string } };
    const code = cause?.code ?? own ?? "";
    if ((e as Error).message === "not a public address") throw new PlatformError("invalid", `${o.platform}: that address isn't public.`);
    if (o.commit && !NOT_SENT.has(code)) {
      throw new PlatformError("uncertain", `${o.platform} didn't answer after the post was sent. Check ${o.platform} to see whether it went out.`);
    }
    throw new PlatformError("temporary", `Could not reach ${o.platform}.`);
  }
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text, keepLongIds) : {};
  } catch {
    data = {};
  }
  if (status >= 200 && status < 300) return { data: data as T, headers: answered };

  const err = readError(data, text);
  const message = `${o.platform}: ${err.message}`;
  // Meta answers 400 with its own codes: 190 = bad token, 4/17/32/613 = rate limits.
  if (status === 401 || err.code === 190) throw new PlatformError("auth", message);
  if (status === 429 || (err.code !== undefined && [4, 17, 32, 613].includes(err.code))) {
    const reset = Number(answered.get("x-rate-limit-reset")) * 1000 - Date.now();
    const after = (Number(answered.get("retry-after")) || err.retryAfter || 0) * 1000;
    throw new PlatformError("rate_limit", message, Math.min(Math.max(after || 0, reset || 0, 60_000), 6 * 3600_000));
  }
  if (status === 402) throw new OutOfCredit(o.platform);
  if (status >= 500 || err.transient) {
    if (o.commit) throw new PlatformError("uncertain", `${o.platform} had a problem while publishing. Check ${o.platform} to see whether the post went out.`);
    throw new PlatformError("temporary", message);
  }
  throw new PlatformError("invalid", message);
}

/** A GraphQL request. These report most failures inside a successful answer. */
export async function graphql<T>(url: string, o: Omit<Options, "json" | "body" | "form"> & { query: string; variables?: Record<string, unknown> }): Promise<T> {
  const { query: text, variables, ...rest } = o;
  const { data } = await call<{ data?: T | null; errors?: { message?: string; type?: string; extensions?: { code?: string } }[] }>(url, { ...rest, json: { query: text, variables } });
  const done = data.data && Object.values(data.data).some((v) => v !== null);
  const e = data.errors?.[0];
  if (done && (!e || o.commit)) return data.data!;
  const code = e?.extensions?.code ?? e?.type ?? "";
  if (/UNAUTH/i.test(code)) throw new PlatformError("auth", `${o.platform}: ${e?.message ?? "sign-in refused"}`);
  if (/RATE/i.test(code)) throw new PlatformError("rate_limit", `${o.platform}: ${e?.message ?? "too many requests"}`);
  if (e && !/INTERNAL|TIMEOUT/i.test(code)) throw new PlatformError("invalid", `${o.platform}: ${(e.message ?? "no details given").slice(0, 400)}`);
  throw new PlatformError(o.commit ? "uncertain" : "temporary", `${o.platform} had a problem${o.commit ? ` while publishing. Check ${o.platform} to see whether the post went out` : ""}.`);
}

/** While connecting: turn "no" from a platform into what the person should check. Anything else passes through. */
export const refused = (message: string) => (e: unknown): never => {
  if (e instanceof PlatformError && (e.kind === "auth" || e.kind === "invalid")) throw new AppError("invalid", message);
  throw e;
};

/** For the call that publishes: it worked, so a missing ID must not lead to a second post. */
export function published(platform: string, id: unknown): string {
  if (id === undefined || id === null || id === "") throw new PlatformError("uncertain", `${platform} accepted the post but returned no ID. Check ${platform} to see it.`);
  return String(id);
}

const ENDINGS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp", "video/mp4": "mp4", "video/quicktime": "mov", "application/pdf": "pdf" };
/** A media file ready to put in a form. Its name ends the way its contents say, since some servers judge a file by that. */
export async function fileOf(m: PublishMedia, opts?: Parameters<PublishMedia["read"]>[0]) {
  const { data, mime } = await m.read(opts);
  const name = `${m.name.replace(/\.[^.]*$/, "").replace(/[^\p{L}\p{N} _-]+/gu, "-").trim().slice(0, 80) || "file"}.${ENDINGS[mime] ?? "bin"}`;
  return { blob: new Blob([new Uint8Array(data)], { type: mime }), name, mime, data };
}

export const inSeconds = (s: unknown) => (Number(s) > 0 ? new Date(Date.now() + Number(s) * 1000) : undefined);
export const query = (base: string, params: Record<string, string>) => `${base}?${new URLSearchParams(params)}`;
