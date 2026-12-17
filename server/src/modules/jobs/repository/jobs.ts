import { db, nextId } from "../../database/repository/mongo.js";
import type { Job } from "../../database/types/documents.js";

const jobs = db.collection<Job>("jobs");
const pending = { jobType: "probe", status: { $in: ["queued", "processing"] as Job["status"][] } };

export async function createProbe(adminId: number, clientId: number) {
  const jobId = await nextId("jobs");
  const createdAt = new Date();
  await jobs.insertOne({
    jobId, adminId, clientId, jobType: "probe", payload: { at: createdAt.getTime() },
    createdAt, status: "queued", retryCount: 0, completedAt: null,
  });
  return jobId;
}

export function pendingJobs() {
  return jobs.find<Pick<Job, "jobId">>(pending, { projection: { _id: 0, jobId: 1 } })
    .sort({ jobId: 1 }).limit(100).toArray();
}

export async function setJobStatus(jobId: number, status: Job["status"], retryCount: number, completedAt: Date | null = null) {
  const result = await jobs.updateOne(
    { ...pending, jobId },
    { $set: { status, retryCount, completedAt } },
  );
  return result.matchedCount > 0;
}
