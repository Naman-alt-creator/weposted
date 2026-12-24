/** The Postgres address: ours, or the one Supabase's Vercel integration sets. */
export function databaseUrl(env: Record<string, string | undefined> = process.env): string | undefined {
  const raw = env.DATABASE_URL?.trim() || env.POSTGRES_URL?.trim();
  if (!raw) return undefined;
  // Notes for other tools. The driver would send them to the server as settings, which can refuse the connection.
  const [base, query] = raw.split("?");
  const kept = (query ?? "").split("&").filter((p) => p && !/^(supa|workaround|pgbouncer|connection_limit)=/.test(p));
  return kept.length ? `${base}?${kept.join("&")}` : base;
}

/** Transaction poolers (Supabase uses port 6543) can't keep prepared statements. */
export const isPooled = (url: string) => /:6543(\/|\?|$)/.test(url);
