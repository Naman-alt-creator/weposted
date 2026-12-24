import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

Object.assign(process.env, {
  NODE_ENV: "test", DATABASE_URL: process.env.TEST_DATABASE_URL ?? "", CADENCE_PGLITE_DIR: "memory://", CADENCE_MEDIA_DIR: mkdtempSync(path.join(tmpdir(), "cadence-test-")),
  AUTH_SECRET: "test-secret-that-is-long-enough-for-aes", CADENCE_AI: "demo", CADENCE_SANDBOX: "true", CADENCE_URL: "https://cadence.example.com",
});
