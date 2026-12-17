import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import type { z } from "zod";
import { env } from "../../../env.js";
import { errorCode, httpError } from "../../../lib/errors.js";
import type { Admin, Session } from "../../database/types/documents.js";
import { createAdmin, createSession, deleteAdmin, findAdmin, findIdentity, replacePassword, updateNotifications, updateProfile } from "../repository/accounts.js";
import { deleteBody, loginBody, notificationBody, passwordBody, profileBody, registerBody } from "../schemas/account.js";
import { checkPassword } from "./password.js";

const dummyHash = bcrypt.hashSync("invalid-account-placeholder", 12);
const identityConflict = () => httpError(409, "That email or username is already in use.");

function parse<T extends z.ZodTypeAny>(schema: T, body: unknown, message?: string): z.infer<T> {
  const result = schema.safeParse(body);
  if (!result.success) throw httpError(400, message ?? result.error.issues[0].message);
  return result.data;
}

function newSession(remember: boolean) {
  const seconds = remember ? 30 * 86400 : 12 * 3600;
  return { sessionId: randomBytes(32).toString("hex"), remember, expiresAt: new Date(Date.now() + seconds * 1000) };
}

async function saveIdentity<T>(work: Promise<T>) {
  try {
    return await work;
  } catch (error) {
    if (errorCode(error) === 11000) throw identityConflict();
    throw error;
  }
}

export function publicAdmin(admin: Admin) {
  const { adminId, name, username, email, phone, avatar, notifications, createdAt } = admin;
  return { adminId, name, username, email, phone, avatar, notifications, createdAt };
}

export async function register(body: unknown) {
  if (!env.allowRegistration) throw httpError(403, "Registration is currently closed.");
  const { name, username, email, password, remember } = parse(registerBody, body);
  if (await findIdentity(email, username)) throw identityConflict();
  await checkPassword(password);
  const passwordHash = await bcrypt.hash(password, 12);
  return saveIdentity(createAdmin({ name, username, email, passwordHash }, newSession(remember)));
}

export async function signIn(body: unknown) {
  const { email, password, remember } = parse(loginBody, body, "Enter a valid email and password.");
  const admin = await findAdmin(email);
  const valid = await bcrypt.compare(password, admin?.passwordHash || dummyHash);
  if (!admin || !valid) throw httpError(401, "Email or password is incorrect.");
  return createSession(admin, newSession(remember));
}

export async function saveProfile(admin: Admin, session: Session, body: unknown) {
  const { currentPassword, ...profile } = parse(profileBody, body);
  if (profile.email !== admin.email && (!currentPassword || !await bcrypt.compare(currentPassword, admin.passwordHash))) {
    throw httpError(403, "Enter your current password to change your email.");
  }
  return saveIdentity(updateProfile(admin, session.sessionId, profile));
}

export function saveNotifications(admin: Admin, body: unknown) {
  const notifications = parse(notificationBody, body, "Invalid notification preferences.");
  return updateNotifications(admin, notifications);
}

async function verifyPassword(admin: Admin, currentPassword: string) {
  if (!await bcrypt.compare(currentPassword, admin.passwordHash)) throw httpError(403, "Current password is incorrect.");
}

export async function changePassword(admin: Admin, body: unknown) {
  const { currentPassword, newPassword } = parse(passwordBody, body);
  await verifyPassword(admin, currentPassword);
  if (await bcrypt.compare(newPassword, admin.passwordHash)) throw httpError(400, "Choose a password different from your current one.");
  await checkPassword(newPassword);
  await replacePassword(admin, await bcrypt.hash(newPassword, 12));
}

export async function deleteAccount(admin: Admin, body: unknown) {
  const { currentPassword } = parse(deleteBody, body, "Enter your current password and type DELETE.");
  await verifyPassword(admin, currentPassword);
  await deleteAdmin(admin);
}
