import { Router } from "express";
import { requireAuth, wrap } from "../../accounts/actions/middleware.js";
import { createClient, deleteClient, editClient, getClients } from "../services/clients.js";

export const clientRouter = Router();
clientRouter.use(requireAuth);

clientRouter.param("id", (_req, res, next, raw) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) return res.status(400).json({ error: "Invalid client ID." });
  next();
});

clientRouter.get("/", wrap(async (_req, res) => {
  res.json(await getClients(res.locals.admin.adminId));
}));

clientRouter.post("/", wrap(async (req, res) => {
  res.status(201).json(await createClient(res.locals.admin.adminId, req.body));
}));

clientRouter.patch("/:id", wrap(async (req, res) => {
  res.json(await editClient(res.locals.admin.adminId, Number(req.params.id), req.body));
}));

clientRouter.delete("/:id", wrap(async (req, res) => {
  await deleteClient(res.locals.admin.adminId, Number(req.params.id));
  res.status(204).end();
}));
