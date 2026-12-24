import { drizzle as drizzlePg, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { sql } from "drizzle-orm";
import postgres from "postgres";
import { readdir, readFile, mkdir } from "node:fs/promises";
import path from "node:path";
import * as schema from "./schema";
import { databaseUrl, isPooled } from "./url";

export type DB = PostgresJsDatabase<typeof schema>;

type Holder = { db?: Promise<DB> };
const g = globalThis as unknown as { __wepostedDb?: Holder };
const holder: Holder = (g.__wepostedDb ??= {});

async function connect(): Promise<DB> {
  const url = databaseUrl();
  let db: DB;
  if (url) {
    // Many small servers share one database on Vercel, usually through a pooler that can't keep prepared statements.
    const shared = process.env.VERCEL ? { max: Number(process.env.WEPOSTED_DB_POOL || 5), idle_timeout: 20, prepare: false } : { max: Number(process.env.WEPOSTED_DB_POOL || 10), prepare: !isPooled(url) };
    db = drizzlePg(postgres(url, { ...shared, onnotice: () => {} }), { schema });
  } else if (process.env.VERCEL) {
    throw new Error("Set DATABASE_URL (or connect Supabase, which sets POSTGRES_URL). The built-in database can't store anything on Vercel.");
  } else {
    // Embedded Postgres (WebAssembly). Single process only: run the worker inline.
    const inMemory = process.env.WEPOSTED_PGLITE_DIR === "memory://"; // used by the tests
    const dir = inMemory ? "memory://" : path.resolve(/*turbopackIgnore: true*/ process.env.WEPOSTED_PGLITE_DIR ?? ".data/pglite");
    if (!inMemory) await mkdir(dir, { recursive: true });
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle } = await import("drizzle-orm/pglite");
    // The query API is the same; the cast keeps one DB type across both drivers.
    db = drizzle(new PGlite(dir), { schema }) as unknown as DB;
  }
  await migrate(db);
  return db;
}

/** The shared database handle. Applies pending migrations on first use. */
export function getDb(): Promise<DB> {
  return (holder.db ??= connect().catch((e) => {
    holder.db = undefined;
    throw e;
  }));
}

/** Rows from db.execute(), which differs between postgres-js (array) and PGlite ({ rows }). */
export function rowsOf<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  return ((result as { rows?: T[] }).rows ?? []) as T[];
}

export async function migrate(db: DB) {
  const dir = path.resolve(/*turbopackIgnore: true*/ process.env.WEPOSTED_MIGRATIONS_DIR ?? "migrations");
  const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
  await db.transaction(async (tx) => {
    // The web server and workers may start together. The lock lets one migrate while the others wait.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(727274)`);
    await tx.execute(sql`CREATE TABLE IF NOT EXISTS _migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
    const done = new Set(rowsOf<{ name: string }>(await tx.execute(sql`SELECT name FROM _migrations`)).map((r) => r.name));
    for (const file of files) {
      if (done.has(file)) continue;
      const statements = (await readFile(path.join(dir, file), "utf8")).split("--> statement-breakpoint").map((s) => s.trim()).filter(Boolean);
      for (const s of statements) await tx.execute(sql.raw(s));
      await tx.execute(sql`INSERT INTO _migrations (name) VALUES (${file})`);
      console.log(`[db] applied ${file}`);
    }
  });
}

export { schema };
