import { runFollowers, runMetrics, sweepMetrics } from "@/core/analytics";
import { accountsToRefresh, freshAccount } from "@/core/accounts";
import { sweepSubscriptions } from "@/core/billing";
import { StillProcessing } from "@/core/errors";
import { claimJob, enqueue, finishJob, heartbeat, type Job } from "@/core/jobs";
import { runAgent, sweepAgents } from "@/core/auto";
import { runLearn, sweepEdits } from "@/core/learn";
import { runPublish } from "@/core/publish";
import { runReleases, sweepReleases } from "@/core/releases";
import { releaseDue } from "@/core/schedule";
import { announceChanges } from "@/core/site";
import { tellSummaries } from "@/core/summary";
import { runPlanWeek, runWriteAhead, runWritePost, sweepAhead } from "@/core/week";
import { runSiteStep } from "@/core/analysis";

const HANDLERS: Record<Job["type"], (job: Job) => Promise<unknown>> = {
  publish: runPublish,
  metrics: runMetrics,
  followers: runFollowers,
  refresh_token: (job) => freshAccount(String(job.payload.accountId)),
  plan_week: runPlanWeek,
  write_post: runWritePost,
  learn: runLearn,
  agent_run: runAgent,
  write_ahead: runWriteAhead,
  site_step: runSiteStep,
  releases: runReleases,
};

export async function runNext(): Promise<boolean> {
  const job = await claimJob(Object.keys(HANDLERS));
  if (!job) return false;
  const beat = setInterval(() => void heartbeat(job.id).catch(() => {}), 60_000);
  try {
    await HANDLERS[job.type](job);
    await finishJob(job);
  } catch (e) {
    if (!(e instanceof StillProcessing)) console.warn(`[worker] ${job.type} ${job.id}: ${e instanceof Error ? e.message : e}`);
    await finishJob(job, e);
  } finally {
    clearInterval(beat);
  }
  return true;
}

export async function hourly() {
  await sweepSubscriptions();
  await sweepMetrics();
  for (const a of await accountsToRefresh()) await enqueue(a.workspaceId, "refresh_token", { accountId: a.id }, `refresh:${a.id}`);
  await sweepEdits();
  await sweepAhead();
  await sweepAgents();
  await sweepReleases();
  await tellSummaries();
  await announceChanges();
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function forever(name: string, ms: number, run: () => Promise<unknown>) {
  for (;;) {
    await run().catch((e) => console.error(`[worker] ${name}:`, e instanceof Error ? e.message : e));
    await pause(ms);
  }
}

const g = globalThis as unknown as { __wepostedWorker?: boolean };
/** Releases due posts every few seconds and runs jobs. Several processes can share one Postgres. */
export function startWorker({ concurrency = 3 } = {}) {
  if (g.__wepostedWorker) return;
  g.__wepostedWorker = true;
  console.log(`[worker] started (${concurrency} at a time)`);
  void forever("scheduler", 5_000, releaseDue);
  void forever("hourly", 3600_000, hourly);
  for (let i = 0; i < concurrency; i++) void forever("jobs", 1_500, async () => { while (await runNext()); });
}
