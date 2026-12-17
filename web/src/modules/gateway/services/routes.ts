import { api } from "@/shared/services/api";

export type Route = {
  routeId: number;
  name: string;
  slug: string;
  upstreamUrl: string;
  method: string;
  rateLimit: number;
  windowSeconds: number;
  algorithm: string;
  timeoutMs: number;
  enabled: boolean;
  traffic: {
    allowed: number;
    blocked: number;
    failed: number;
    averageMs: number;
  };
};
export type Directory = { routes: Route[]; upstreamOrigins: string[] };
type RouteInput = Omit<Route, "routeId" | "traffic" | "enabled">;

export function listRoutes() {
  return api<Directory>("/api/gateway-routes");
}

export function createRoute(body: RouteInput) {
  return api("/api/gateway-routes", { method: "POST", body });
}

export function updateRoute(
  id: number,
  body: Partial<Omit<RouteInput, "slug"> & { enabled: boolean }>,
) {
  return api(`/api/gateway-routes/${id}`, { method: "PATCH", body });
}

export function removeRoute(id: number) {
  return api<void>(`/api/gateway-routes/${id}`, { method: "DELETE" });
}
