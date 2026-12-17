import "dotenv/config";
import { z } from "zod";
import { upstreamOrigins } from "./modules/gateway/services/upstream.js";

const settings = z.object({
  MONGODB_URI: z.string().regex(/^mongodb(?:\+srv)?:\/\//),
  MONGODB_DATABASE: z.string().regex(/^[A-Za-z0-9_-]+$/).default("api_rate_limiting_gateway"),
  REDIS_URL: z.string().url().refine(value => /^rediss?:/.test(value)),
  JWT_SECRET: z.string().min(1),
  HOST: z.string().min(1).default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  TRUST_PROXY: z.coerce.number().int().min(0).max(2).default(0),
  DB_POOL_SIZE: z.coerce.number().int().min(1).max(50).default(10),
  APP_PROXY_SECRET: z.string().default(""),
  API_KEY_SECRET: z.string().default(""),
  ALLOW_REGISTRATION: z.enum(["true", "false"]).default("true"),
}).safeParse(process.env);

if (!settings.success) {
  throw new Error(`Invalid environment: ${settings.error.issues.map(issue => issue.path.join(".")).join(", ")}`);
}

const values = settings.data;
const production = process.env.NODE_ENV === "production";
if (production && [values.JWT_SECRET, values.APP_PROXY_SECRET, values.API_KEY_SECRET].some(value => value.length < 32)) {
  throw new Error("Production JWT_SECRET, APP_PROXY_SECRET, and API_KEY_SECRET must each contain at least 32 characters.");
}

export const env = {
  databaseUrl: values.MONGODB_URI,
  databaseName: values.MONGODB_DATABASE,
  redisUrl: values.REDIS_URL,
  jwtSecret: values.JWT_SECRET,
  proxySecret: values.APP_PROXY_SECRET,
  apiKeySecret: values.API_KEY_SECRET || values.JWT_SECRET,
  allowRegistration: values.ALLOW_REGISTRATION === "true",
  gatewayOrigins: upstreamOrigins(process.env.GATEWAY_UPSTREAM_ORIGINS || ""),
  trustProxy: values.TRUST_PROXY,
  dbPoolSize: values.DB_POOL_SIZE,
  host: values.HOST,
  port: values.PORT,
  webOrigins: (process.env.WEB_ORIGINS || "http://localhost:3000,http://localhost:3001").split(",").map(value => value.trim()),
  production,
};
