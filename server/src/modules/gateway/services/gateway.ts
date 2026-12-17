import type { IncomingHttpHeaders } from "node:http";
import { env } from "../../../env.js";
import { recordOutcome } from "../../rate-limit/repository/logs.js";
import { findRoute } from "../repository/routes.js";
import { forwardRequest, GatewayError, upstreamTarget } from "./upstream.js";

const methods = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"];

export async function resolveDestination(adminId: number, slug: string, method: string, tail: string, search: string) {
  const route = await findRoute(adminId, slug);
  if (!route) throw new GatewayError(404, "Gateway route not found.");
  if (!route.enabled) throw new GatewayError(503, "This gateway route is paused.");
  const allowed = route.method === "ANY" ? methods : [route.method];
  if (!allowed.includes(method)) return { allow: allowed.join(", ") };

  try {
    const target = upstreamTarget(route.upstreamUrl, env.gatewayOrigins, tail, search);
    return { route, target };
  } catch (error) {
    if (!(error instanceof GatewayError) || error.message === "Invalid gateway path.") throw error;
    throw new GatewayError(503, "This upstream is no longer enabled by the operator.");
  }
}

interface ForwardInput {
  target: URL;
  logId: number;
  method: string;
  headers: IncomingHttpHeaders;
  body?: Buffer;
  timeoutMs: number;
  signal: AbortSignal;
}

export async function proxyRequest({ target, logId, method, headers, body, timeoutMs, signal }: ForwardInput) {
  const started = Date.now();
  let result;
  try {
    result = await forwardRequest(target, method, headers, body, timeoutMs, signal);
  } catch (error) {
    const message = error instanceof GatewayError ? error.message : "Upstream service is unavailable.";
    result = {
      status: error instanceof GatewayError ? error.status : 502,
      headers: { "content-type": "application/json" },
      body: Buffer.from(JSON.stringify({ error: message })),
    };
  }
  try {
    await recordOutcome(logId, result.status, Date.now() - started);
  } catch {
    console.error("Gateway outcome could not be recorded", logId);
  }
  return result;
}
