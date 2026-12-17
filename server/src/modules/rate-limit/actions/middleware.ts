import type { Request, Response } from "express";
import { wrap } from "../../accounts/actions/middleware.js";
import type { GatewayRoute } from "../../database/types/documents.js";
import { admitRequest, authenticateKey } from "../services/admission.js";

export const requireApiKey = wrap(async (req, res, next) => {
  res.locals.client = await authenticateKey(req.header("x-api-key"));
  next();
});

export async function consumeLimit(req: Request, res: Response, route?: GatewayRoute) {
  const result = await admitRequest(res.locals.client, req.path, route);
  res.set({
    "X-RateLimit-Remaining": String(result.remaining),
    "X-RateLimit-Limit": String(result.limit),
    "X-RateLimit-Status": result.status,
    "X-RateLimit-Scope": result.limitingIndex === 1 ? "route" : "client",
    "X-RateLimit-Client-Remaining": String(result.remainingByLimit[0]),
  });
  if (route) res.set("X-RateLimit-Route-Remaining", String(result.remainingByLimit[1]));
  if (!result.allowed) {
    res.set("Retry-After", String(Math.ceil(result.retryAfterMs / 1000)));
    res.status(429).json({ error: "rate limit exceeded", status: result.status });
  }
  return result;
}

export const rateLimit = [requireApiKey, wrap(async (req, res, next) => {
  if ((await consumeLimit(req, res)).allowed) next();
})];
