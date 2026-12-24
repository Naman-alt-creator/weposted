import { handleCallback } from "@vercel/queue";
import { wake } from "@/worker/serverless";

/** Only Vercel Queues can call this: its trigger in vercel.json makes the route private. */
export const POST = handleCallback<{ scheduledAt?: string }>(async (message) => {
  // The 15-minute schedule sends scheduledAt. Its first run each hour also collects numbers and refreshes sign-ins.
  await wake({ sweep: Boolean(message?.scheduledAt) && new Date(message.scheduledAt!).getUTCMinutes() < 15 });
});
export const maxDuration = 300;
