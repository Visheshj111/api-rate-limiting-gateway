import { routeBody, routePatch } from "../schemas/route.js";
import { env } from "../../../env.js";
import { deleteRoute, findRoutes, insertRoute, routeTraffic, updateRoute } from "../repository/routes.js";
import { GatewayError, upstreamTarget } from "./upstream.js";

export async function listRoutes(adminId: number) {
  const routes = await findRoutes(adminId);
  const since = new Date(Date.now() - 86_400_000);
  const totals = await routeTraffic(routes.map(route => route.routeId), since);
  const byRoute = new Map(totals.map(row => [row.routeId, row]));
  return {
    routes: routes.map(route => ({
      ...route,
      traffic: byRoute.get(route.routeId) ?? { allowed: 0, blocked: 0, failed: 0, averageMs: 0 },
    })),
    upstreamOrigins: env.gatewayOrigins,
  };
}

export async function createRoute(adminId: number, body: unknown) {
  const parsed = routeBody.safeParse(body);
  if (!parsed.success) throw new GatewayError(400, "Check the route name, slug, policy, and timeout.");
  const upstreamUrl = upstreamTarget(parsed.data.upstreamUrl, env.gatewayOrigins).href;
  const route = await insertRoute(adminId, { ...parsed.data, upstreamUrl });
  if (!route) throw new GatewayError(409, "That gateway slug is already in use.");
  return route;
}

export async function editRoute(adminId: number, routeId: number, body: unknown) {
  const parsed = routePatch.safeParse(body);
  if (!parsed.success) throw new GatewayError(400, "Check the route settings.");
  const data = parsed.data;
  if (data.upstreamUrl !== undefined) {
    data.upstreamUrl = upstreamTarget(data.upstreamUrl, env.gatewayOrigins).href;
  }
  const route = await updateRoute(adminId, routeId, data);
  if (!route) throw new GatewayError(404, "Route not found.");
  return route;
}

export async function removeRoute(adminId: number, routeId: number) {
  if (!await deleteRoute(adminId, routeId)) throw new GatewayError(404, "Route not found.");
}
