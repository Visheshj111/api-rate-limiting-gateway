import type { ClientSession } from "mongodb";
import { httpError } from "../../../lib/errors.js";
import { deleteActivity, deleteOwnerClients } from "../../clients/repository/deletion.js";
import { db, nextId, transaction } from "../../database/repository/mongo.js";
import type { Admin, GatewayRoute, Report, Session } from "../../database/types/documents.js";

const admins = db.collection<Admin>("admins");
const sessions = db.collection<Session>("sessions");
const projection = { _id: 0 };
const changed = () => httpError(409, "Your account changed. Sign in and try again.");
const credentials = ({ adminId, email, passwordHash }: Admin) => ({ adminId, email, passwordHash });

type Registration = Pick<Admin, "name" | "username" | "email" | "passwordHash">;
type Profile = Pick<Admin, "name" | "username" | "email" | "phone" | "avatar">;

export async function lockOwner(adminId: number, session: ClientSession) {
  const result = await admins.updateOne({ adminId }, { $inc: { authVersion: 1 } }, { session });
  if (!result.matchedCount) throw changed();
}

export function findAdmin(email: string): Promise<Admin | null> {
  return admins.findOne({ email }, { projection });
}

export function findIdentity(email: string, username: string) {
  return admins.findOne({ $or: [{ email }, { username }] }, { projection: { _id: 0, adminId: 1 } });
}

export function createAdmin(data: Registration, initial: Omit<Session, "adminId">) {
  return transaction(async session => {
    const admin: Admin = {
      ...data,
      adminId: await nextId("admins", session),
      phone: "",
      avatar: null,
      notifications: { securityAlerts: true, trafficAlerts: true, productUpdates: false },
      authVersion: 0,
      createdAt: new Date(),
    };
    const login = { ...initial, adminId: admin.adminId };
    await admins.insertOne({ ...admin }, { session });
    await sessions.insertOne({ ...login }, { session });
    return { admin, login };
  });
}

export function createSession(account: Admin, initial: Omit<Session, "adminId">) {
  return transaction(async session => {
    const admin = await admins.findOneAndUpdate(credentials(account), { $inc: { authVersion: 1 } }, {
      session, projection, returnDocument: "after",
    });
    if (!admin) throw httpError(409, "Your account changed. Please sign in again.");
    const login = { ...initial, adminId: admin.adminId };
    await sessions.insertOne({ ...login }, { session });
    return { admin, login };
  });
}

export async function findSession(adminId: number, sessionId: string) {
  const row = await sessions.aggregate<Session & { admin: Admin }>([
    { $match: { adminId, sessionId, expiresAt: { $gt: new Date() } } },
    { $lookup: { from: "admins", localField: "adminId", foreignField: "adminId", as: "admin" } },
    { $unwind: "$admin" },
    { $project: { _id: 0, "admin._id": 0 } },
  ]).next();
  if (!row) return null;
  const { admin, ...session } = row;
  return { admin, session };
}

export function endSession({ sessionId, adminId }: Session) {
  return sessions.deleteOne({ sessionId, adminId });
}

export function updateProfile(admin: Admin, sessionId: string, profile: Profile) {
  return transaction(async session => {
    const updated = await admins.findOneAndUpdate(credentials(admin), { $set: profile }, {
      session, projection, returnDocument: "after",
    });
    if (!updated) throw changed();
    if (profile.email !== admin.email) {
      await sessions.deleteMany({ adminId: admin.adminId, sessionId: { $ne: sessionId } }, { session });
    }
    return updated;
  });
}

export async function updateNotifications(admin: Admin, notifications: Admin["notifications"]) {
  const updated = await admins.findOneAndUpdate(credentials(admin), { $set: { notifications } }, {
    projection, returnDocument: "after",
  });
  if (!updated) throw httpError(409, "Your account changed. Please sign in again.");
  return updated;
}

export function replacePassword(admin: Admin, passwordHash: string) {
  return transaction(async session => {
    const result = await admins.updateOne(credentials(admin), { $set: { passwordHash } }, { session });
    if (!result.matchedCount) throw changed();
    await sessions.deleteMany({ adminId: admin.adminId }, { session });
  });
}

export async function deleteAdmin(admin: Admin) {
  const clientIds = await transaction(async session => {
    const { adminId } = admin;
    const result = await admins.deleteOne(credentials(admin), { session });
    if (!result.deletedCount) throw changed();
    await sessions.deleteMany({ adminId }, { session });
    const ids = await deleteOwnerClients(adminId, session);
    await db.collection<GatewayRoute>("gateway_routes").deleteMany({ adminId }, { session });
    await db.collection<Report>("reports").deleteMany({ adminId }, { session });
    return ids;
  });
  await deleteActivity(clientIds);
}
