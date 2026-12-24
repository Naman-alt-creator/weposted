import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import postgres from "postgres";
import { afterAll } from "vitest";

/** Each test file starts with an empty database of its own, on a real server too. */
async function ownDatabase(server: string) {
  const name = `weposted_test_${crypto.randomUUID().replaceAll("-", "")}`;
  const admin = postgres(server, { max: 1, onnotice: () => {} });
  await admin.unsafe(`CREATE DATABASE ${name}`);
  afterAll(async () => {
    await admin.unsafe(`DROP DATABASE ${name} WITH (FORCE)`);
    await admin.end();
  });
  const url = new URL(server);
  url.pathname = `/${name}`;
  return url.href;
}
const server = process.env.TEST_DATABASE_URL;

Object.assign(process.env, {
  NODE_ENV: "test", DATABASE_URL: server ? await ownDatabase(server) : "", WEPOSTED_PGLITE_DIR: "memory://", WEPOSTED_MEDIA_DIR: mkdtempSync(path.join(tmpdir(), "weposted-test-")),
  AUTH_SECRET: "test-secret-that-is-long-enough-for-aes", WEPOSTED_AI: "demo", WEPOSTED_SANDBOX: "true", WEPOSTED_URL: "https://weposted.example.com",
});
