import { z } from "zod";

const reserved = new Set(["admin", "administrator", "support", "root", "moderator", "null", "undefined", "system", "api_rate_limiting_gateway", "staff", "help", "security"]);
const name = z.string().trim().min(1).max(100);
const currentPassword = z.string().min(1, "Enter your current password.").max(200);
const remember = z.boolean().default(false);

export const usernameSchema = z.string().trim().toLowerCase().min(3).max(24)
  .regex(/^[a-z0-9_-]+$/, "Use letters, numbers, underscores, or hyphens.")
  .regex(/[a-z]/, "Include at least one letter.")
  .refine(v => !reserved.has(v), "This username is reserved.");
export const emailSchema = z.string().trim().toLowerCase().email().max(100);
export const passwordSchema = z.string().min(12, "Use at least 12 characters.")
  .max(72, "Use no more than 72 characters.")
  .regex(/[a-z]/, "Include a lowercase letter.").regex(/[A-Z]/, "Include an uppercase letter.")
  .regex(/[0-9]/, "Include a number.").regex(/[^a-zA-Z0-9\s]/, "Include a symbol.")
  .refine(v => Buffer.byteLength(v, "utf8") <= 72, "Password must fit within 72 UTF-8 bytes.");

const avatar = z.string().max(200000).regex(/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/]+=*$/).refine(value => {
  const bytes = Buffer.from(value.split(",")[1] || "", "base64");
  if (value.startsWith("data:image/png")) return bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"));
  if (value.startsWith("data:image/jpeg")) return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  return bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
}, "Choose a PNG, JPEG, or WebP image.").nullable();

export const registerBody = z.object({
  name, username: usernameSchema, email: emailSchema, password: passwordSchema, confirmPassword: z.string(), remember,
}).refine(v => v.password === v.confirmPassword, { message: "Passwords do not match.", path: ["confirmPassword"] });

export const loginBody = z.object({ email: emailSchema, password: currentPassword, remember });
export const profileBody = z.object({
  name, username: usernameSchema, email: emailSchema,
  phone: z.string().trim().max(24).regex(/^[+\d\s()-]*$/, "Enter a valid phone number."),
  avatar, currentPassword: currentPassword.optional(),
});
export const notificationBody = z.object({
  securityAlerts: z.boolean(), trafficAlerts: z.boolean(), productUpdates: z.boolean(),
});
export const passwordBody = z.object({
  currentPassword, newPassword: passwordSchema, confirmPassword: z.string(),
}).refine(v => v.newPassword === v.confirmPassword, { message: "New passwords do not match.", path: ["confirmPassword"] });
export const deleteBody = z.object({ currentPassword, confirmation: z.literal("DELETE") });
