// Standalone worker: `npm run worker`. Use with a real Postgres (DATABASE_URL) and WEPOSTED_INLINE_WORKER=false.
import { startWorker } from "./loop";

if (!process.env.DATABASE_URL) {
  console.error("The standalone worker needs DATABASE_URL. With the built-in database, keep WEPOSTED_INLINE_WORKER=true instead.");
  process.exit(1);
}
startWorker({ concurrency: Number(process.env.WEPOSTED_WORKER_CONCURRENCY ?? 4) });
