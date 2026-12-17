import { httpError } from "../../../lib/errors.js";
import { findClientByHash } from "../../clients/repository/clients.js";
import { hashKey } from "../../clients/services/keys.js";
import type { Client, GatewayRoute } from "../../database/types/documents.js";
import { insertLog } from "../repository/logs.js";
import { checkLimits, type LimitConfig } from "./limits.js";

export async function authenticateKey(apiKey?: string) {
  if (!apiKey || apiKey.length > 64) throw httpError(401, "Invalid API key.");
  const client = await findClientByHash(hashKey(apiKey));
  if (!client?.adminId) throw httpError(401, "Invalid API key.");
  return client;
}

export async function admitRequest(client: Client, path: string, route?: GatewayRoute) {
  const policies: LimitConfig[] = [client];
  if (route) policies.push({ ...route, clientId: client.clientId, scope: `route:${route.routeId}` });
  const decision = await checkLimits(policies);
  const policy = decision.limitingIndex === 0 ? client : route!;
  const status = decision.allowed ? "allowed" : "blocked";
  const logId = await insertLog({
    adminId: client.adminId,
    clientId: client.clientId,
    routeId: route?.routeId ?? null,
    endpoint: route ? `/gateway/${route.slug}` : path.slice(0, 200),
    algorithmUsed: policy.algorithm,
    status,
    responseStatus: decision.allowed ? null : 429,
  });
  return { ...decision, logId, status, limit: policy.rateLimit };
}
