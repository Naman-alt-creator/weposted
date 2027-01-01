// Next.js runs this once when the server starts.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // Servers on Vercel start and stop all the time: they connect on first use, and worker/serverless.ts publishes.
  if (process.env.VERCEL) return;
  const { getDb } = await import("./db");
  await getDb(); // applies migrations
  if ((process.env.WEPOSTED_INLINE_WORKER ?? "true") !== "false") {
    const { startWorker } = await import("./worker/loop");
    startWorker();
  }
}

/** An error while drawing a page. Requests to the API handle theirs in src/server/api.ts. */
export async function onRequestError(e: unknown, _request: unknown, context: { routePath: string }) {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { report } = await import("./core/trouble");
  await report(`the page ${context.routePath}`, e);
}
