import { Queue, Worker, type Job } from "bullmq";
import Redis from "ioredis";
import { env } from "../../../env.js";
import { redis } from "../../../redis.js";
import { createProbe, pendingJobs, setJobStatus } from "../repository/jobs.js";

const prefix = `qs:${env.databaseName}`;
export const jobQueue = new Queue("background", {
  prefix,
  connection: redis,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: "exponential", delay: 1000 },
    removeOnComplete: { age: 3600, count: 1000 },
    removeOnFail: { age: 604800, count: 1000 },
  },
});
jobQueue.on("error", () => console.error("Job queue unavailable"));

export function enqueueJob(jobId: number) {
  return jobQueue.add("probe", { jobId }, { jobId: `db-${jobId}` });
}

export async function submitProbe(adminId: number, clientId: number) {
  const jobId = await createProbe(adminId, clientId);
  try {
    await enqueueJob(jobId);
    return { jobId, queued: true };
  } catch {
    return { jobId, queued: false };
  }
}

async function processProbe(job: Job<{ jobId: number }>) {
  const { jobId } = job.data;
  if (!await setJobStatus(jobId, "processing", job.attemptsMade)) return;
  try {
    await new Promise(resolve => setTimeout(resolve, 200));
    await setJobStatus(jobId, "completed", job.attemptsMade, new Date());
  } catch (error) {
    const attempts = job.attemptsMade + 1;
    const final = attempts >= (job.opts.attempts || 1);
    await setJobStatus(jobId, final ? "failed" : "queued", attempts);
    throw error;
  }
}

async function reconcileJobs() {
  for (const { jobId } of await pendingJobs()) {
    const queued = await jobQueue.getJob(`db-${jobId}`);
    if (!queued) {
      await enqueueJob(jobId);
      continue;
    }
    const state = await queued.getState();
    if (state === "failed") {
      await setJobStatus(jobId, "failed", queued.attemptsMade);
    } else if (state === "completed") {
      await setJobStatus(jobId, "completed", Math.max(0, queued.attemptsMade - 1), new Date(queued.finishedOn || Date.now()));
    }
  }
}

let worker: Worker | undefined;
let workerRedis: Redis | undefined;
let timer: NodeJS.Timeout | undefined;
let reconciling: Promise<void> | undefined;

function reconcile() {
  if (reconciling) return;
  reconciling = reconcileJobs()
    .catch(() => { console.error("Pending jobs await dependency recovery"); })
    .finally(() => { reconciling = undefined; });
}

export function startWorker() {
  workerRedis = new Redis(env.redisUrl, { maxRetriesPerRequest: null, connectTimeout: 3000 });
  workerRedis.on("error", () => console.error("Worker Redis connection unavailable"));
  worker = new Worker("background", processProbe, { prefix, connection: workerRedis, concurrency: 5 });
  worker.on("error", () => console.error("Background worker error"));
  worker.on("failed", () => console.error("Background job failed, check Jobs"));
  timer = setInterval(reconcile, 5000);
  reconcile();
}

export async function stopWorker() {
  clearInterval(timer);
  await reconciling;
  await worker?.close();
  await jobQueue.close();
  await workerRedis?.quit();
}
