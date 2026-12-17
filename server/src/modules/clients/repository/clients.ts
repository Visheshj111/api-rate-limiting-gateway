import { lockOwner } from "../../accounts/repository/accounts.js";
import { db, nextId, transaction } from "../../database/repository/mongo.js";
import type { Client } from "../../database/types/documents.js";
import { policyUpdate } from "../../rate-limit/repository/policy.js";
import type { ClientInput } from "../schemas/client.js";
import { deleteActivity, deleteClient } from "./deletion.js";

const clients = db.collection<Client>("clients");
const projection = { _id: 0 };

export function findClientByHash(apiKeyHash: string): Promise<Client | null> {
  return clients.findOne({ apiKeyHash }, { projection });
}

export async function findClientOwner(clientId: number, adminId: number) {
  return Boolean(await clients.findOne({ clientId, adminId }, { projection: { _id: 1 } }));
}

export function listClients(adminId: number): Promise<Client[]> {
  return clients.find({ adminId }, { projection }).sort({ clientId: -1 }).toArray();
}

export function insertClient(adminId: number, data: ClientInput, apiKey: string, apiKeyHash: string) {
  return transaction(async session => {
    await lockOwner(adminId, session);
    const client: Client = {
      ...data, adminId, apiKey, apiKeyHash, clientId: await nextId("clients", session), revision: 1, createdAt: new Date(),
    };
    await clients.insertOne({ ...client }, { session });
    return client;
  });
}

export function updateClient(adminId: number, clientId: number, data: Partial<ClientInput>) {
  return clients.findOneAndUpdate(
    { adminId, clientId },
    [{ $set: policyUpdate(data) }],
    { projection, returnDocument: "after" },
  );
}

export async function removeClient(adminId: number, clientId: number) {
  const removed = await transaction(session => deleteClient(adminId, clientId, session));
  if (removed) await deleteActivity([clientId]);
  return removed;
}
