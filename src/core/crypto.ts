import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";

function secret(): string {
  const s = process.env.WEPOSTED_ENCRYPTION_KEY || process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("Set WEPOSTED_ENCRYPTION_KEY (or AUTH_SECRET) to at least 32 random characters.");
  return s;
}
const key = (purpose: string) => Buffer.from(hkdfSync("sha256", secret(), "weposted", purpose, 32));

/** AES-256-GCM. Used for platform tokens, which are never stored or logged in the clear. */
export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key("tokens"), iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `v1.${Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url")}`;
}

export function decrypt(sealed: string): string {
  const raw = Buffer.from(sealed.replace(/^v1\./, ""), "base64url");
  const d = createDecipheriv("aes-256-gcm", key("tokens"), raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8");
}

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const token = (bytes = 32) => randomBytes(bytes).toString("base64url");
export const sign = (s: string) => createHmac("sha256", key("urls")).update(s).digest("base64url");
/** A secret link made from a row's id, so it can be shown again without storing it. Deleting the row turns it off. */
export const linkToken = (kind: string, id: string) => `${id}.${sign(`${kind}:${id}`)}`;
export function readLinkToken(kind: string, link: string): string | null {
  const [id, sig = ""] = link.split(".");
  return id && verifySignature(`${kind}:${id}`, sig) ? id : null;
}
export function verifySignature(s: string, sig: string): boolean {
  const a = Buffer.from(sign(s));
  const b = Buffer.from(sig);
  return a.length === b.length && timingSafeEqual(a, b);
}
