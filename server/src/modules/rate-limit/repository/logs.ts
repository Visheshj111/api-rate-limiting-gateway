import { db, nextId } from "../../database/repository/mongo.js";
import type { RequestLog } from "../../database/types/documents.js";

const logs = db.collection<RequestLog>("request_logs");

export async function insertLog(entry: Omit<RequestLog, "logId" | "createdAt" | "durationMs">) {
  const logId = await nextId("request_logs");
  await logs.insertOne({ ...entry, logId, durationMs: null, createdAt: new Date() });
  return logId;
}

export function recordOutcome(logId: number, responseStatus: number, durationMs: number) {
  return logs.updateOne({ logId }, { $set: { responseStatus, durationMs } });
}
