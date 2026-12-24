import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

Object.assign(process.env, {
  NODE_ENV: "test", DATABASE_URL: process.env.TEST_DATABASE_URL ?? "", WEPOSTED_PGLITE_DIR: "memory://", WEPOSTED_MEDIA_DIR: mkdtempSync(path.join(tmpdir(), "weposted-test-")),
  AUTH_SECRET: "test-secret-that-is-long-enough-for-aes", WEPOSTED_AI: "demo", WEPOSTED_SANDBOX: "true", WEPOSTED_URL: "https://weposted.example.com",
});
