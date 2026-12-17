import { Router } from "express";
import { wrap } from "../../accounts/actions/middleware.js";
import { rateLimit } from "../../rate-limit/actions/middleware.js";
import { submitProbe } from "../services/queue.js";

export const probeRouter = Router();
probeRouter.get("/probe", rateLimit, wrap(async (_req, res) => {
  const { adminId, clientId } = res.locals.client;
  const { jobId, queued } = await submitProbe(adminId, clientId);
  const message = queued ? "request accepted and queued" : "Accepted. Durable job awaits queue recovery.";
  res.status(queued ? 200 : 202).json({ status: "allowed", jobId, message });
}));
