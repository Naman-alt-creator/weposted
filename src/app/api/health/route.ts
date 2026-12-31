import { sql } from "drizzle-orm";
import { getDb, rowsOf } from "@/db";

export const dynamic = "force-dynamic";

/** For an uptime check: 200 while the database answers and approved posts go out on time, else 503. Says nothing about anyone. */
export async function GET() {
  let database = false, publishing = false;
  try {
    const [row] = rowsOf<{ late: number }>(await (await getDb()).execute(sql`SELECT count(*)::int AS late FROM versions WHERE status = 'scheduled' AND scheduled_at < now() - interval '30 minutes'`));
    database = true;
    publishing = Number(row.late) === 0;
  } catch (e) {
    console.error("[health]", e instanceof Error ? e.message : e);
  }
  const ok = database && publishing;
  return Response.json({ ok, database, publishing }, { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } });
}
