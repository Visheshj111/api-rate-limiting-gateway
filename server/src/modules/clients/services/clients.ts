import { randomBytes } from "node:crypto";
import { httpError } from "../../../lib/errors.js";
import { insertClient, listClients, removeClient, updateClient } from "../repository/clients.js";
import { createBody, patchBody } from "../schemas/client.js";
import { hashKey, publicClient, sealKey } from "./keys.js";

export async function getClients(adminId: number) {
  return (await listClients(adminId)).map(publicClient);
}

export async function createClient(adminId: number, body: unknown) {
  const parsed = createBody.safeParse(body);
  if (!parsed.success) throw httpError(400, "invalid input");
  const apiKey = `qs_${randomBytes(20).toString("hex")}`;
  const client = await insertClient(adminId, parsed.data, sealKey(apiKey), hashKey(apiKey));
  return publicClient(client);
}

export async function editClient(adminId: number, clientId: number, body: unknown) {
  const parsed = patchBody.safeParse(body);
  if (!parsed.success) throw httpError(400, "invalid input");
  const client = await updateClient(adminId, clientId, parsed.data);
  if (!client) throw httpError(404, "not found");
  return publicClient(client);
}

export async function deleteClient(adminId: number, clientId: number) {
  if (!await removeClient(adminId, clientId)) throw httpError(404, "Client not found.");
}
