import { Router } from "express";
import { requireAuth, wrap } from "../../accounts/actions/middleware.js";
import { createRoute, editRoute, listRoutes, removeRoute } from "../services/routes.js";

export const gatewayRouteRouter = Router();
gatewayRouteRouter.use(requireAuth);
gatewayRouteRouter.param("id", (_req, res, next, raw) => {
  if (!/^[1-9]\d*$/.test(raw) || Number(raw) > 2147483647) {
    return res.status(400).json({ error: "Invalid route ID." });
  }
  next();
});

gatewayRouteRouter.get("/", wrap(async (_req, res) => {
  res.json(await listRoutes(res.locals.admin.adminId));
}));

gatewayRouteRouter.post("/", wrap(async (req, res) => {
  const route = await createRoute(res.locals.admin.adminId, req.body);
  res.status(201).json(route);
}));

gatewayRouteRouter.patch("/:id", wrap(async (req, res) => {
  res.json(await editRoute(res.locals.admin.adminId, Number(req.params.id), req.body));
}));

gatewayRouteRouter.delete("/:id", wrap(async (req, res) => {
  await removeRoute(res.locals.admin.adminId, Number(req.params.id));
  res.status(204).end();
}));
