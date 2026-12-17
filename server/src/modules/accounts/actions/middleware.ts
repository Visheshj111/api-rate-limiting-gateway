import { isIP } from "node:net";
import type { RequestHandler, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../../../env.js";
import { redis } from "../../../redis.js";
import type { Session } from "../../database/types/documents.js";
import { findSession } from "../repository/accounts.js";

const options = { httpOnly: true, secure: env.production, sameSite: "lax" as const, path: "/api" };
const recordAttempt = "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],900) end; return n";

export const wrap = (handler: RequestHandler): RequestHandler => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};

export function setSession(res: Response, { adminId, sessionId, expiresAt, remember }: Session) {
  const exp = Math.floor(expiresAt.getTime() / 1000);
  const token = jwt.sign({ adminId, sessionId, exp }, env.jwtSecret, { algorithm: "HS256" });
  res.cookie("qs_session", token, { ...options, ...(remember ? { maxAge: 30 * 86400 * 1000 } : {}) });
}

export function clearSession(res: Response) {
  res.clearCookie("qs_session", options);
}

export const requireAuth = wrap(async (req, res, next) => {
  const cookie = req.headers.cookie?.split(";").map(value => value.trim()).find(value => value.startsWith("qs_session="))?.slice(11);
  const token = req.header("authorization")?.replace(/^Bearer /, "") || cookie;
  let payload: jwt.JwtPayload;
  try {
    const verified = jwt.verify(token || "", env.jwtSecret, { algorithms: ["HS256"] });
    if (typeof verified === "string" || !Number.isInteger(verified.adminId) || typeof verified.sessionId !== "string") throw new Error();
    payload = verified;
  } catch {
    clearSession(res);
    return res.status(401).json({ error: "Please sign in again." });
  }
  const row = await findSession(payload.adminId, payload.sessionId);
  if (!row) {
    clearSession(res);
    return res.status(401).json({ error: "Your session has expired. Please sign in again." });
  }
  res.locals.admin = row.admin;
  res.locals.session = row.session;
  next();
});

export const throttleAuth = wrap(async (req, res, next) => {
  const forwarded = req.header("x-client-ip") || "";
  const ip = env.proxySecret && req.header("x-proxy-secret") === env.proxySecret && isIP(forwarded) ? forwarded : req.ip;
  const count = Number(await redis.eval(recordAttempt, 1, `qs:${env.databaseName}:auth:${req.path}:${ip}`));
  if (count > 30) {
    res.set("Retry-After", "900");
    return res.status(429).json({ error: "Too many attempts. Try again in 15 minutes." });
  }
  next();
});
