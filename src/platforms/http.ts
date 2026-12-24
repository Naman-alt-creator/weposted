import { PlatformError } from "@/core/errors";
import { publicRequest } from "@/core/safe-fetch";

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

function readError(body: unknown): { message: string; code?: number; transient?: boolean } {
  const b = (body ?? {}) as Record<string, unknown>;
  const e = (typeof b.error === "object" && b.error ? b.error : b) as Record<string, unknown>;
  const message = [e.error_user_msg, e.message, b.error_description, b.error_message, b.detail, b.title, b.error].find((m) => typeof m === "string") as string | undefined;
  return { message: (message ?? "no details given").slice(0, 400), code: typeof e.code === "number" ? e.code : undefined, transient: e.is_transient === true };
}

/** One request to a platform, with every failure turned into a PlatformError that says whether to retry. */
export async function call<T = Record<string, unknown>>(url: string, o: Options): Promise<{ data: T; headers: Headers }> {
  const headers: Record<string, string> = { accept: "application/json", ...o.headers };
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
    data = text ? JSON.parse(text) : {};
  } catch {
    data = {};
  }
  if (status >= 200 && status < 300) return { data: data as T, headers: answered };

  const err = readError(data);
  const message = `${o.platform}: ${err.message}`;
  // Meta answers 400 with its own codes: 190 = bad token, 4/17/32/613 = rate limits.
  if (status === 401 || err.code === 190) throw new PlatformError("auth", message);
  if (status === 429 || (err.code !== undefined && [4, 17, 32, 613].includes(err.code))) {
    const reset = Number(answered.get("x-rate-limit-reset")) * 1000 - Date.now();
    const after = Number(answered.get("retry-after")) * 1000;
    throw new PlatformError("rate_limit", message, Math.min(Math.max(after || 0, reset || 0, 60_000), 6 * 3600_000));
  }
  if (status >= 500 || err.transient) {
    if (o.commit) throw new PlatformError("uncertain", `${o.platform} had a problem while publishing. Check ${o.platform} to see whether the post went out.`);
    throw new PlatformError("temporary", message);
  }
  throw new PlatformError("invalid", message);
}

export const inSeconds = (s: unknown) => (Number(s) > 0 ? new Date(Date.now() + Number(s) * 1000) : undefined);
export const query = (base: string, params: Record<string, string>) => `${base}?${new URLSearchParams(params)}`;
