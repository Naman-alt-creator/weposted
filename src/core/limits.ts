// How often one person's API keys and agents may call, and how often anyone may try the owner's password. Kept in the database, because on Vercel every request can land on another server.
import { createHash, timingSafeEqual } from "node:crypto";
import { and, like, lt, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { owner } from "./access";
import { AppError } from "./errors";

/** Calls a minute. WEPOSTED_CALLS_PER_MINUTE changes it; 0 turns it off. */
const allowed = () => Number(process.env.WEPOSTED_CALLS_PER_MINUTE ?? 120) || 0;

/** Counts one more for this name and says how many that makes in the current minute. */
async function count(who: string) {
  const r = schema.rateLimits;
  const over = sql`${r.since} < now() - interval '1 minute'`;
  const [row] = await (await getDb()).insert(r).values({ id: who }).onConflictDoUpdate({
    target: r.id, set: { count: sql`case when ${over} then 1 else ${r.count} + 1 end`, since: sql`case when ${over} then now() else ${r.since} end` },
  }).returning({ count: r.count });
  return row.count;
}

export async function countCall(who: string) {
  const most = allowed();
  if (most && (await count(who)) > most) throw new AppError("too_many", `That's more than ${most} calls in a minute. Wait a minute, then try again.`);
}

/** Changes someone makes in the app. Far more than a person can press, so only a script in their browser meets it. */
export async function countChange(userId: string) {
  if (allowed() && (await count(`web:${userId}`)) > 300) throw new AppError("too_many", "That's a lot of changes in a minute. Wait a minute, then try again.");
}

const hash = (s: string) => createHash("sha256").update(s).digest();

/** The free tools that open a page for someone without an account: 10 a minute from one address and 200 from all of them. */
export async function countVisitor(from: string) {
  if ((await count("tools")) > 200 || (await count(`tools:${hash(from).toString("hex").slice(0, 32)}`)) > 10) throw new AppError("too_many", "That’s a lot of pages in a minute. Wait a minute, then try again.");
  const r = schema.rateLimits;
  await (await getDb()).delete(r).where(and(like(r.id, "tools:%"), lt(r.since, sql`now() - interval '1 minute'`))); // addresses aren't kept
}

/** Whether this is the owner's password. Five tries a minute from one address, and 100 from all of them, because an address can be made up. Right ones count too, so the answer to a sixth says nothing. */
export async function ownerWith(password: unknown, from: string) {
  const o = owner();
  if (!o || typeof password !== "string") return null;
  if ((await count("signin")) > 100 || (await count(`signin:${hash(from).toString("hex").slice(0, 32)}`)) > 5) return null;
  const r = schema.rateLimits;
  await (await getDb()).delete(r).where(and(like(r.id, "signin:%"), lt(r.since, sql`now() - interval '1 minute'`))); // addresses aren't kept
  return timingSafeEqual(hash(password), hash(o.password)) ? { id: "owner", email: o.email, name: o.email.split("@")[0] } : null;
}
