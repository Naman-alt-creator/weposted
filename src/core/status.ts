// How this server is doing, for the person who runs it: /status and /api/health.
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { getDb, rowsOf, schema } from "@/db";
import { hosted, openToAll } from "./access";
import { aiCents, billingOn, livePayments, searchCents } from "./plans";

const SWEPT = "swept";
/** The hourly work is done once more. */
export async function swept() {
  const r = schema.rateLimits;
  await (await getDb()).insert(r).values({ id: SWEPT }).onConflictDoUpdate({ target: r.id, set: { since: sql`now()` } });
}
export async function lastSwept(): Promise<Date | null> {
  const r = schema.rateLimits;
  const [row] = await (await getDb()).select({ at: r.since }).from(r).where(eq(r.id, SWEPT));
  return row?.at ?? null;
}

/** Counts only, and errors without anyone's details. */
export async function serverStatus() {
  const db = await getDb(), c = schema.aiCalls, t = schema.trouble, monthStart = new Date(new Date().toISOString().slice(0, 8) + "01T00:00:00Z");
  const [[row], calls, trouble, hourly] = await Promise.all([
    db.execute(sql`SELECT
      (SELECT count(*)::int FROM users) AS people,
      (SELECT count(*)::int FROM subscriptions WHERE status IN ('active', 'past_due') AND ends_at > now() AND coalesce(live, ${livePayments()}) = ${livePayments()}) AS paying,
      (SELECT count(*)::int FROM versions WHERE status = 'scheduled' AND scheduled_at < now() - interval '30 minutes') AS late,
      (SELECT count(*)::int FROM jobs WHERE status = 'queued' AND run_at < now() - interval '30 minutes') AS waiting`).then((r) => rowsOf<Record<"people" | "paying" | "late" | "waiting", number>>(r)),
    db.select({ model: c.model, i: sql<number>`sum(${c.inputTokens})::float`, o: sql<number>`sum(${c.outputTokens})::float`, s: sql<number>`sum(${c.searches})::float` }).from(c).where(and(eq(c.own, false), gte(c.createdAt, monthStart))).groupBy(c.model),
    db.select({ id: t.id, place: t.place, message: t.message, times: t.times, lastAt: t.lastAt }).from(t).orderBy(desc(t.lastAt)).limit(50),
    lastSwept(),
  ]);
  return {
    ...row, hourly, charges: billingOn(), trouble,
    aiCents: calls.reduce((n, x) => n + aiCents(x.model, x.i, x.o) + x.s * searchCents(x.model), 0),
  };
}

/** What weposted.app still needs before it opens to customers. Says whether a setting is there, never what it holds. */
export function launchSettings(email: string): [name: string, done: boolean][] | null {
  if (!hosted()) return null;
  const has = (name: string) => Boolean(process.env[name]?.trim());
  return [
    ["Payments take real money", has("DODO_PAYMENTS_API_KEY") && has("DODO_PAYMENTS_WEBHOOK_KEY") && process.env.DODO_PAYMENTS_MODE === "live"],
    ["Your own account needs no plan", (process.env.WEPOSTED_UNLIMITED_EMAILS ?? "").toLowerCase().split(/[\s,;]+/).includes(email.toLowerCase())],
    ["A support address customers can write to", has("WEPOSTED_SUPPORT_EMAIL")],
    ["Sign-in is open to everyone", openToAll()],
  ];
}
