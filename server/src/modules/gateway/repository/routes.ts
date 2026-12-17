import { policyUpdate } from "../../rate-limit/repository/policy.js";
import { MongoServerError } from "mongodb";
import { lockOwner } from "../../accounts/repository/accounts.js";
import { db, nextId, transaction } from "../../database/repository/mongo.js";
import type { GatewayRoute, RequestLog } from "../../database/types/documents.js";

const routes = db.collection<GatewayRoute>("gateway_routes");
const logs = db.collection<RequestLog>("request_logs");

type NewRoute = Omit<GatewayRoute, "routeId" | "adminId" | "revision" | "createdAt">;
type RouteChanges = Partial<Omit<NewRoute, "slug">>;
type Traffic = { routeId: number; allowed: number; blocked: number; failed: number; averageMs: number };

export function findRoutes(adminId: number) {
  return routes.find<GatewayRoute>({ adminId }, { projection: { _id: 0 } })
    .sort({ routeId: -1 }).toArray();
}

export function findRoute(adminId: number, slug: string) {
  return routes.findOne<GatewayRoute>({ slug, adminId }, { projection: { _id: 0 } });
}

export async function routeTraffic(routeIds: number[], since: Date) {
  if (!routeIds.length) return [];
  const admitted = { $eq: ["$status", "allowed"] };
  const blocked = { $eq: ["$status", "blocked"] };
  const failed = { $and: [admitted, { $gte: ["$responseStatus", 500] }] };
  return logs.aggregate<Traffic>([
    { $match: { routeId: { $in: routeIds }, createdAt: { $gt: since } } },
    { $group: {
      _id: "$routeId",
      allowed: { $sum: { $cond: [admitted, 1, 0] } },
      blocked: { $sum: { $cond: [blocked, 1, 0] } },
      failed: { $sum: { $cond: [failed, 1, 0] } },
      duration: { $avg: "$durationMs" },
    } },
    { $project: {
      _id: 0, routeId: "$_id", allowed: 1, blocked: 1, failed: 1,
      averageMs: { $round: [{ $ifNull: ["$duration", 0] }] },
    } },
  ]).toArray();
}

export async function insertRoute(adminId: number, data: NewRoute) {
  try {
    return await transaction(async session => {
      await lockOwner(adminId, session);
      const routeId = await nextId("gateway_routes", session);
      const route = { ...data, adminId, routeId, revision: 1, createdAt: new Date() };
      await routes.insertOne({ ...route }, { session });
      return route;
    });
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000 && error.keyPattern?.slug) return null;
    throw error;
  }
}

export function updateRoute(adminId: number, routeId: number, changes: RouteChanges) {
  return routes.findOneAndUpdate(
    { adminId, routeId },
    [{ $set: policyUpdate(changes) }],
    { projection: { _id: 0 }, returnDocument: "after" },
  );
}

export function deleteRoute(adminId: number, routeId: number) {
  return transaction(async session => {
    const result = await routes.deleteOne({ adminId, routeId }, { session });
    if (!result.deletedCount) return false;
    await logs.updateMany({ routeId }, { $set: { routeId: null } }, { session });
    return true;
  });
}
