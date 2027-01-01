// What goes wrong on this server, kept where the person who runs it can read it. A host's own log is often gone within the hour.
import { createHash } from "node:crypto";
import { and, asc, eq, isNull, lt, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { runsServer } from "./access";
import { notify } from "./notify";

/** The message without anything that could belong to a person: addresses, keys, ids, and the values a database error repeats. */
export function plainError(e: unknown): string {
  const inner = e instanceof Error && e.message.startsWith("Failed query:") ? (e.cause instanceof Error ? e.cause.message : "A database query failed") : e instanceof Error ? e.message || e.name : String(e);
  return inner.split("\n")[0]
    .replace(/[^\s@"'<>()]+@[^\s@"'<>()]+\.[a-z]{2,}/gi, "(email)")
    .replace(/(https?:\/\/[^\s?#"']+)[?#][^\s"']*/g, "$1")
    .replace(/\b(Bearer|Basic)\s+\S+/gi, "$1 (key)")
    .replace(/[\w-]*(?=[\w-]*\d)[\w-]{20,}/g, "(id)")
    .slice(0, 300) || "No message";
}

/** Write it to the log and keep it. Never throws, so it can stand in any catch. Errors meant for the person who made a request don't belong here. */
export async function report(place: string, e: unknown): Promise<void> {
  console.error(`[${place}]`, e);
  try {
    const t = schema.trouble, db = await getDb(), message = plainError(e);
    const id = createHash("sha256").update(`${place}\n${message.replace(/\d+/g, "0")}`).digest("hex").slice(0, 32);
    await db.insert(t).values({ id, place, message }).onConflictDoUpdate({ target: t.id, set: { times: sql`${t.times} + 1`, lastAt: sql`now()`, message } });
    // Once a day for the same thing. Whoever changes the row first tells it.
    const [news] = await db.update(t).set({ toldAt: sql`now()` }).where(and(eq(t.id, id), or(isNull(t.toldAt), lt(t.toldAt, sql`now() - interval '1 day'`)))).returning({ id: t.id });
    if (news) await tell(message);
  } catch (again) { console.error("[trouble]", again instanceof Error ? again.message : again); }
}

/** A notification in the brand of whoever runs the server. */
async function tell(message: string) {
  const u = schema.users, m = schema.members, emails = [process.env.FOUNDER_EMAIL, process.env.WEPOSTED_OWNER_EMAIL].map((x) => x?.trim().toLowerCase()).filter((x): x is string => runsServer(x));
  for (const email of new Set(emails)) {
    const [brand] = await (await getDb()).select({ id: m.workspaceId }).from(m).innerJoin(u, eq(u.id, m.userId)).where(and(eq(u.email, email), eq(m.role, "owner"))).orderBy(asc(m.createdAt)).limit(1);
    if (brand) await notify(brand.id, { type: "trouble", title: "Something went wrong on your server", body: message });
  }
}
