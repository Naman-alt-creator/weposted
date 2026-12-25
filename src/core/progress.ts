import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { PlatformError } from "./errors";

const PENDING = "pending:";
const COMMITTED = "commit:";

/** Remembers finished steps on the version, so a retry after a crash continues where it stopped. */
export function progressTracker(v: { id: string; progress: Record<string, unknown> }) {
  const progress = { ...v.progress };
  const save = async () => {
    const db = await getDb();
    await db.update(schema.versions).set({ progress }).where(eq(schema.versions.id, v.id));
  };
  return {
    async step<T>(key: string, run: () => Promise<T>): Promise<T> {
      if (key in progress) return progress[key] as T;
      progress[key] = await run();
      await save();
      return progress[key] as T;
    },
    async commit<T>(key: string, run: () => Promise<T>): Promise<T> {
      const done = COMMITTED + key;
      const pending = PENDING + key;
      if (done in progress) return progress[done] as T;
      // We sent this before and never learned the result. Sending again could post twice.
      if (pending in progress) throw new PlatformError("uncertain", "Publishing was interrupted. Check the platform to see whether the post went out.");
      progress[pending] = Date.now();
      await save();
      try {
        progress[done] = await run();
      } catch (e) {
        // A clear answer means nothing was published, so trying again is safe.
        if (e instanceof PlatformError && e.kind !== "uncertain") {
          delete progress[pending];
          await save();
        }
        throw e;
      }
      delete progress[pending];
      await save();
      return progress[done] as T;
    },
    async forget(key: string) {
      delete progress[COMMITTED + key];
      await save();
    },
  };
}

/** Progress to keep when a person retries: what is already live stays, uploads start over. */
export function progressForRetry(progress: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(progress).filter(([k]) => k.startsWith(COMMITTED)));
}
