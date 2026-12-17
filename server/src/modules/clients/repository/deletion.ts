import type { ClientSession } from "mongodb";
import { db } from "../../database/repository/mongo.js";
import type { Client, Job, RequestLog } from "../../database/types/documents.js";

const clients = db.collection<Client>("clients");

export async function deleteActivity(clientIds: number[], session?: ClientSession) {
  if (!clientIds.length) return;
  const filter = { clientId: { $in: clientIds } };
  await db.collection<RequestLog>("request_logs").deleteMany(filter, { session });
  await db.collection<Job>("jobs").deleteMany(filter, { session });
}

export async function deleteClient(adminId: number, clientId: number, session: ClientSession) {
  const result = await clients.deleteOne({ adminId, clientId }, { session });
  if (!result.deletedCount) return false;
  await deleteActivity([clientId], session);
  return true;
}

export async function deleteOwnerClients(adminId: number, session: ClientSession) {
  const ids = await clients.distinct("clientId", { adminId }, { session });
  await clients.deleteMany({ adminId }, { session });
  await deleteActivity(ids, session);
  return ids;
}
