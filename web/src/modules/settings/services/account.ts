import type { Admin } from "@/modules/auth/services/session";
import { api } from "@/shared/services/api";

type Profile = Pick<Admin, "name" | "email" | "username" | "phone" | "avatar">;

export function updateProfile(profile: Profile, currentPassword?: string) {
  return api<{ admin: Admin }>("/api/auth/me", { method: "PATCH", body: { ...profile, currentPassword } });
}

export function savePreferences(body: Admin["notifications"]) {
  return api<{ admin: Admin }>("/api/auth/notifications", { method: "PATCH", body });
}

export function updatePassword(currentPassword: string, newPassword: string, confirmPassword: string) {
  return api("/api/auth/password", { method: "POST", body: { currentPassword, newPassword, confirmPassword } });
}

export function deleteAccount(currentPassword: string, confirmation: string) {
  return api("/api/auth/me", { method: "DELETE", body: { currentPassword, confirmation } });
}
