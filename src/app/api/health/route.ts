import { sql } from "drizzle-orm";
import { getDb, rowsOf } from "@/db";
import { lastSwept } from "@/core/status";

export const dynamic = "force-dynamic";

/** For an uptime check: 200 while the database answers, approved posts go out on time and the hourly work runs, else 503. Says nothing about anyone. */
export async function GET() {
  let database = false, publishing = false, background = false;
  try {
    const [row] = rowsOf<{ late: number }>(await (await getDb()).execute(sql`SELECT count(*)::int AS late FROM versions WHERE status = 'scheduled' AND scheduled_at < now() - interval '30 minutes'`));
    database = true;
    publishing = Number(row.late) === 0;
    const last = await lastSwept();
    background = !last || Date.now() - +last < 3 * 3600_000; // a new server hasn't had its first hour yet
  } catch (e) {
    console.error("[health]", e instanceof Error ? e.message : e);
  }
  // A computer that was asleep is only late, so there this is told but isn't an outage.
  const ok = database && publishing && (background || !process.env.VERCEL);
  return Response.json({ ok, database, publishing, background }, { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } });
}
