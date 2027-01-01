// Once an hour, remove what nobody needs any more, so the database stays small and quick.
import { and, eq, lt, sql, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { getDb, schema } from "@/db";

const older = (column: PgColumn, days: number): SQL => lt(column, sql`now() - make_interval(days => ${days})`);

export async function tidy() {
  const db = await getDb(), { jobs: j, rateLimits: r, trouble: t, notifications: n } = schema;
  await db.delete(j).where(and(eq(j.status, "done"), older(j.createdAt, 30)));
  await db.delete(j).where(and(eq(j.status, "failed"), older(j.createdAt, 90)));
  await db.delete(r).where(older(r.since, 2));
  await db.delete(t).where(older(t.lastAt, 30));
  await db.delete(n).where(older(n.createdAt, 180));
}
