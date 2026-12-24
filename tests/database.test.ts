import { describe, expect, it } from "vitest";
import postgres from "postgres";
import { sql } from "drizzle-orm";
import { getDb, rowsOf } from "@/db";
import { databaseUrl, isPooled } from "@/db/url";

const POOLED = "postgres://postgres.ref:p%40ss@aws-0-us-east-1.pooler.supabase.com:6543/postgres?sslmode=require&supa=base-pooler.x";

describe("database address", () => {
  it("uses Supabase's setting when DATABASE_URL is missing", () => {
    expect(databaseUrl({})).toBeUndefined();
    expect(databaseUrl({ DATABASE_URL: "", POSTGRES_URL: "postgres://b" })).toBe("postgres://b");
    expect(databaseUrl({ DATABASE_URL: "postgres://a", POSTGRES_URL: "postgres://b" })).toBe("postgres://a");
  });
  it("doesn't pass other tools' notes to the server", () => {
    const url = databaseUrl({ POSTGRES_URL: POOLED })!;
    const { host, port, ssl, pass, connection } = postgres(url).options;
    expect([host[0], port[0], ssl, pass]).toEqual(["aws-0-us-east-1.pooler.supabase.com", 6543, "require", "p@ss"]);
    expect(Object.keys(connection)).toEqual(["application_name"]);
  });
  it("spots transaction poolers", () => {
    expect(isPooled(POOLED)).toBe(true);
    expect(isPooled("postgres://a:b@localhost:5432/db")).toBe(false);
  });
});

it("locks every table against a host's own web API", async () => {
  const open = await (await getDb()).execute(sql`SELECT relname FROM pg_class WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace AND NOT relrowsecurity`);
  expect(rowsOf(open)).toEqual([]);
});

it("hides rows from a role that was given access to the tables", async () => {
  const db = await getDb();
  await db.execute(sql`INSERT INTO users (id, email) VALUES ('rls-check', 'rls@example.com') ON CONFLICT DO NOTHING`);
  await db.transaction(async (tx) => {
    await tx.execute(sql`CREATE ROLE rls_visitor`);
    await tx.execute(sql`GRANT USAGE ON SCHEMA public TO rls_visitor`);
    await tx.execute(sql`GRANT ALL ON ALL TABLES IN SCHEMA public TO rls_visitor`);
    await tx.execute(sql`SET LOCAL ROLE rls_visitor`);
    expect(rowsOf(await tx.execute(sql`SELECT id FROM users`))).toEqual([]);
    await tx.execute(sql`RESET ROLE`);
    expect(rowsOf(await tx.execute(sql`SELECT id FROM users`)).length).toBeGreaterThan(0);
    throw new Error("undo");
  }).catch((e: Error) => { if (e.message !== "undo") throw e; });
});
