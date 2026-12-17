import { Router } from "express";
import { requireAuth, wrap } from "../../accounts/actions/middleware.js";
import { activityFilters, jobFilters } from "../schemas/history.js";
import { activityHistory, jobHistory } from "../services/history.js";
import { clientTraffic, recentTimeSeries, recentTraffic, trafficTotals } from "../services/dashboard.js";

export const historyRouter = Router();
historyRouter.use(requireAuth);

historyRouter.get("/activity", wrap(async (req, res) => {
  const input = activityFilters.safeParse(req.query);
  if (!input.success) return res.status(400).json({ error: "Invalid activity filters." });
  res.set("Cache-Control", "private, no-store").json(await activityHistory(res.locals.admin.adminId, input.data));
}));

historyRouter.get("/jobs", wrap(async (req, res) => {
  const input = jobFilters.safeParse(req.query);
  if (!input.success) return res.status(400).json({ error: "Invalid job filters." });
  res.set("Cache-Control", "private, no-store").json(await jobHistory(res.locals.admin.adminId, input.data));
}));

export const reportRouter = Router();
reportRouter.use(requireAuth);

reportRouter.get("/stats", wrap(async (_req, res) => res.json(await trafficTotals(res.locals.admin.adminId))));
reportRouter.get("/timeseries", wrap(async (_req, res) => res.json(await recentTimeSeries(res.locals.admin.adminId))));
reportRouter.get("/per-client", wrap(async (_req, res) => res.json(await clientTraffic(res.locals.admin.adminId))));
reportRouter.get("/logs", wrap(async (_req, res) => res.json(await recentTraffic(res.locals.admin.adminId))));
