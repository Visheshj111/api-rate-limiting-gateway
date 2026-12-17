import { randomUUID } from "node:crypto";
import cors from "cors";
import express from "express";
import { env } from "./env.js";
import { errorCause } from "./lib/errors.js";
import { authRouter } from "./modules/accounts/actions/auth.js";
import { wrap } from "./modules/accounts/actions/middleware.js";
import { clientRouter } from "./modules/clients/actions/clients.js";
import { db } from "./modules/database/repository/mongo.js";
import { gatewayRouter } from "./modules/gateway/actions/gateway.js";
import { gatewayRouteRouter } from "./modules/gateway/actions/routes.js";
import { probeRouter } from "./modules/jobs/actions/probe.js";
import { historyRouter, reportRouter } from "./modules/traffic/actions/traffic.js";
import { redis } from "./redis.js";

export const app = express();
app.disable("x-powered-by");
app.set("trust proxy", env.trustProxy);

app.use((req, res, next) => {
  const id = randomUUID();
  const started = Date.now();
  const path = req.path;
  res.set({
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "X-Request-ID": id,
  });
  if (env.production) res.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  if (!["/health", "/ready"].includes(path)) {
    res.on("finish", () => console.log(JSON.stringify({ id, method: req.method, path, status: res.statusCode, ms: Date.now() - started })));
  }
  next();
});

app.use(cors({
  origin: env.webOrigins,
  credentials: true,
  exposedHeaders: [
    "X-Request-ID", "Retry-After", "X-RateLimit-Limit", "X-RateLimit-Remaining",
    "X-RateLimit-Status", "X-RateLimit-Scope", "X-RateLimit-Client-Remaining", "X-RateLimit-Route-Remaining",
  ],
}));

app.use((req, res, next) => {
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && req.headers.origin && !env.webOrigins.includes(req.headers.origin)) {
    return res.status(403).json({ error: "Origin not allowed" });
  }
  next();
});

app.use("/gateway", express.raw({ type: () => true, limit: "256kb", inflate: false }), gatewayRouter);
app.use(express.json({ limit: "256kb" }));

app.get("/health", (_req, res) => res.json({ ok: true, service: "api-rate-limiting-gateway-api", uptime: Math.floor(process.uptime()) }));
app.get("/ready", wrap(async (_req, res) => {
  try {
    await Promise.all([db.command({ ping: 1 }), redis.ping()]);
    res.json({ ok: true });
  } catch {
    res.status(503).json({ ok: false });
  }
}));

app.use("/api/auth", authRouter);
app.use("/api/clients", clientRouter);
app.use("/api/gateway-routes", gatewayRouteRouter);
app.use("/api", probeRouter);
app.use("/api/reports", reportRouter);
app.use("/api/history", historyRouter);
app.use((_req, res) => res.status(404).json({ error: "Endpoint not found." }));

app.use(((error, _req, res, _next) => {
  const cause = errorCause(error);
  const dependencyFailure =
    ["ECONNREFUSED", "ETIMEDOUT"].includes(cause?.code) ||
    ["MaxRetriesPerRequestError", "MongoServerSelectionError", "MongoNetworkError", "MongoNetworkTimeoutError"].includes(cause?.name) ||
    /Connection is closed|Stream isn't writeable|Command timed out|^READONLY|^OOM|^LOADING/i.test(cause?.message || "");
  const status = dependencyFailure ? 503 : error.status || 500;
  if (status === 500) console.error("API request failed", error.code || error.name);
  if (dependencyFailure) return res.status(503).json({ error: "A required service is unavailable. Please retry shortly." });
  if (status === 500) return res.status(500).json({ error: "Something went wrong. Please try again." });
  if (status === 413) return res.status(413).json({ error: "Request is too large." });
  if (status === 400 && error.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON." });
  res.status(status).json({ error: error.message });
}) as express.ErrorRequestHandler);
