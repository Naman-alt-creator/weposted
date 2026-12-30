import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { AppError } from "./errors";

/** True for loopback, private, link-local and other non-public addresses. */
export function isPrivateAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 168 || b === 0)) || (a === 198 && (b === 18 || b === 19)) || a >= 224
    );
  }
  // Only global unicast IPv6 (2000::/3) is public; this also rejects mapped IPv4, loopback and local ranges.
  return !/^[23][0-9a-f]{3}:/i.test(ip) || /^2002:/i.test(ip) || /^2001:0{0,4}:/i.test(ip);
}

export function normalizeUrl(input: string): URL {
  const raw = input.trim();
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^[^/]+:\d+/.test(raw) ? raw : `https://${raw}`);
  } catch {
    throw new AppError("invalid", "That doesn't look like a web address. Try one like yourcompany.com.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new AppError("invalid", "Use an address that starts with https:// or http://.");
  return url;
}

// The address is checked at connection time, so a hostname can't resolve to something public
// during a check and something private during the request.
const publicOnly: net.LookupFunction = (host, opts, cb) => {
  dnsLookup(host, { ...opts, all: true }, (err, found) => {
    const list = found as LookupAddress[];
    if (err) return cb(err, "", 4);
    if (!list.length || list.some((a) => isPrivateAddress(a.address))) return cb(new Error("not a public address"), "", 4);
    if (opts.all) (cb as (e: null, a: LookupAddress[]) => void)(null, list);
    else cb(null, list[0].address, list[0].family);
  });
};

/** For connections that don't go through publicRequest: refuse a host that leads to a private network. */
export async function assertPublicHost(host: string) {
  if (process.env.WEPOSTED_ALLOW_PRIVATE_HOSTS === "true") return;
  const found = await lookup(host.replace(/^\[|\]$/g, ""), { all: true }).catch(() => []);
  if (!found.length || found.some((a) => isPrivateAddress(a.address))) throw new AppError("invalid", `${host} isn't a public address.`);
}

type Answer = { status: number; headers: http.IncomingHttpHeaders; body: Buffer };

/**
 * One HTTP request to an address someone typed in. Only public addresses are allowed, unless the operator
 * sets WEPOSTED_ALLOW_PRIVATE_HOSTS=true to reach their own network (for example a self-hosted WordPress).
 */
export function publicRequest(url: URL, o: { method?: string; headers?: Record<string, string>; body?: Buffer | string; maxBytes?: number; truncate?: boolean; timeoutMs?: number } = {}): Promise<Answer> {
  const allowPrivate = process.env.WEPOSTED_ALLOW_PRIVATE_HOSTS === "true";
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!allowPrivate && net.isIP(host) && isPrivateAddress(host)) return Promise.reject(new Error("not a public address"));
  const maxBytes = o.maxBytes ?? 5_000_000;
  return new Promise((resolve, reject) => {
    const req = (url.protocol === "https:" ? https : http).request(
      url,
      {
        method: o.method ?? "GET", ...(allowPrivate ? {} : { lookup: publicOnly }), signal: AbortSignal.timeout(o.timeoutMs ?? 60_000),
        headers: { "user-agent": "WePostedBot/0.2", accept: "*/*", ...(o.body !== undefined ? { "content-length": String(Buffer.byteLength(o.body)) } : {}), ...o.headers },
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        const done = () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) });
        res.on("data", (c: Buffer) => {
          size += c.length;
          chunks.push(c);
          if (size > maxBytes) {
            if (o.truncate) done();
            else reject(new Error(`larger than ${Math.round(maxBytes / 1e6)} MB`));
            res.destroy();
          }
        });
        res.on("end", done);
        res.on("error", reject);
      },
    );
    req.on("error", reject);
    req.end(o.body);
  });
}

/** A site that did answer, but not with a page. `status` is the number it gave, so nobody has to read it out of the message. */
export class PageError extends AppError {
  constructor(readonly status: number, host: string) {
    super("invalid", status === 404 || status === 410 ? `There's no page at that address on ${host}.` : [401, 403, 429].includes(status) ? `${host} doesn't let other apps read its pages.` : `${host} answered with an error (${status}). Try again in a minute.`);
  }
}

/** Download a public URL. Refuses private and local addresses, including after redirects. */
export async function safeFetch(input: string, opts: { maxBytes: number; truncate?: boolean; timeoutMs?: number }) {
  let url = normalizeUrl(input);
  for (let hop = 0; hop < 5; hop++) {
    const res = await publicRequest(url, opts).catch((e: Error) => {
      if (/ENOTFOUND|EAI_AGAIN/.test(e.message)) throw new AppError("invalid", `There's no site at ${url.hostname}. Check the spelling.`);
      throw new AppError("invalid", `WePosted couldn't open ${url.hostname} (${e.message}). Check the address, or try again in a minute.`);
    });
    if (res.status >= 300 && res.status < 400 && res.headers.location) {
      url = normalizeUrl(new URL(res.headers.location, url).toString());
      continue;
    }
    if (res.status !== 200) throw new PageError(res.status, url.hostname);
    return { url: url.toString(), type: res.headers["content-type"] ?? "", headers: res.headers, body: res.body };
  }
  throw new AppError("invalid", "That address keeps sending visitors on to another one. Use the address you end up at in your browser.");
}

/** Plain text of an HTML page: drops scripts, styles and tags, keeps title and meta description. */
export function htmlToText(html: string): string {
  const { title, description, body } = htmlParts(html);
  return [title && `Title: ${title}`, description && `Description: ${description}`, body].filter(Boolean).join("\n");
}

const entity = (n: number) => { try { return String.fromCodePoint(n); } catch { return " "; } };
export const decode = (s: string) =>
  s.replace(/&#(\d+);/g, (_, n) => entity(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => entity(parseInt(n, 16))).replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

/** The value of a <meta> tag, whichever way round its attributes are. */
export function meta(html: string, name: string): string {
  const tag = [...html.matchAll(/<meta\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi)].find(([t]) => new RegExp(`\\b(name|property)=["']${name}["']`, "i").test(t))?.[0];
  const value = tag?.match(/\bcontent=(?:"([^"]*)"|'([^']*)')/i);
  return decode(value?.[1] ?? value?.[2] ?? "").replace(/\s+/g, " ").trim();
}

export function htmlParts(html: string): { title: string; description: string; body: string } {
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "";
  const body = html
    .replace(/<(script|style|noscript|svg|template|title)\b[\s\S]*?(<\/\1>|$)/gi, " ") // a page cut short can end inside one
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|section|article|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  const lines = decode(body).split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter((l) => l.length > 1);
  return { title: decode(title).replace(/\s+/g, " ").trim(), description: meta(html, "description") || meta(html, "og:description"), body: lines.join("\n") };
}
