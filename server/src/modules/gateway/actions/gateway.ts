import { Router } from "express";
import { wrap } from "../../accounts/actions/middleware.js";
import { consumeLimit, requireApiKey } from "../../rate-limit/actions/middleware.js";
import { proxyRequest, resolveDestination } from "../services/gateway.js";

export const gatewayRouter = Router();
gatewayRouter.use(requireApiKey);

const handle = wrap(async (req, res) => {
  const search = new URL(req.originalUrl, "http://gateway").search;
  const destination = await resolveDestination(
    res.locals.client.adminId, req.params.slug, req.method, req.params[0] || "", search,
  );
  if (!destination.route) {
    return res.set("Allow", destination.allow).status(405).json({ error: "Method not allowed for this route." });
  }
  const { route, target } = destination;
  const { allowed, logId } = await consumeLimit(req, res, route);
  if (!allowed || res.destroyed) return;

  const controller = new AbortController();
  const cancel = () => controller.abort();
  res.once("close", cancel);
  try {
    const result = await proxyRequest({
      target, logId, method: req.method, headers: req.headers,
      body: Buffer.isBuffer(req.body) ? req.body : undefined,
      timeoutMs: route.timeoutMs, signal: controller.signal,
    });
    if (!res.destroyed) {
      res.status(result.status).set(result.headers).set("Content-Security-Policy", "default-src 'none'; sandbox").send(result.body);
    }
  } finally {
    res.off("close", cancel);
  }
});

gatewayRouter.all("/:slug", handle);
gatewayRouter.all("/:slug/*", handle);
