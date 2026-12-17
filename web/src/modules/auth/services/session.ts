import { api } from "@/shared/services/api";

export type Admin = { adminId: number; name: string; username: string; email: string; phone: string; avatar: string | null; createdAt: string; notifications: { securityAlerts: boolean; trafficAlerts: boolean; productUpdates: boolean } };
export type Session = { remember: boolean; expiresAt: string };
export type Registration = { name: string; username: string; email: string; password: string; confirmPassword: string; remember: boolean };

export async function getSession(): Promise<{ admin: Admin; session: Session } | null> {
  const response = await fetch("/api/auth/me", {
    credentials: "include",
    cache: "no-store",
    signal: AbortSignal.timeout(25000),
  });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error();
  return response.json();
}

export function startSession(path: "login" | "register", body: Registration | Pick<Registration, "email" | "password" | "remember">) {
  return api(`/api/auth/${path}`, { method: "POST", body, auth: false });
}

export function endSession() {
  return api("/api/auth/logout", { method: "POST" });
}
