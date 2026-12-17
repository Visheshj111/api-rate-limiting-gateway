import { Router } from "express";
import { endSession } from "../repository/accounts.js";
import { changePassword, deleteAccount, publicAdmin, register, saveNotifications, saveProfile, signIn } from "../services/accounts.js";
import { clearSession, requireAuth, setSession, throttleAuth, wrap } from "./middleware.js";

export const authRouter = Router();
authRouter.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

authRouter.post("/register", throttleAuth, wrap(async (req, res) => {
  const { admin, login } = await register(req.body);
  setSession(res, login);
  res.status(201).json({ admin: publicAdmin(admin) });
}));

authRouter.post("/login", throttleAuth, wrap(async (req, res) => {
  const { admin, login } = await signIn(req.body);
  setSession(res, login);
  res.json({ admin: publicAdmin(admin) });
}));

authRouter.get("/me", requireAuth, (_req, res) => {
  const { remember, expiresAt } = res.locals.session;
  res.json({ admin: publicAdmin(res.locals.admin), session: { remember, expiresAt } });
});

authRouter.post("/logout", requireAuth, wrap(async (_req, res) => {
  await endSession(res.locals.session);
  clearSession(res);
  res.status(204).end();
}));

authRouter.patch("/me", requireAuth, wrap(async (req, res) => {
  const admin = await saveProfile(res.locals.admin, res.locals.session, req.body);
  res.json({ admin: publicAdmin(admin) });
}));

authRouter.patch("/notifications", requireAuth, wrap(async (req, res) => {
  const admin = await saveNotifications(res.locals.admin, req.body);
  res.json({ admin: publicAdmin(admin) });
}));

authRouter.post("/password", requireAuth, throttleAuth, wrap(async (req, res) => {
  await changePassword(res.locals.admin, req.body);
  clearSession(res);
  res.json({ message: "Password changed. Sign in with your new password." });
}));

authRouter.delete("/me", requireAuth, throttleAuth, wrap(async (req, res) => {
  await deleteAccount(res.locals.admin, req.body);
  clearSession(res);
  res.status(204).end();
}));
