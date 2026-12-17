import { env } from "../../../env.js";
import { consumeCounters } from "../repository/counters.js";

export type Decision = { allowed: boolean; remaining: number; retryAfterMs: number };
export type LimitConfig = {
  clientId: number;
  rateLimit: number;
  windowSeconds: number;
  algorithm: string;
  revision?: number;
  scope?: string;
};

export async function checkLimits(configs: LimitConfig[]) {
  if (!configs.length || configs.length > 2) throw new Error("Expected one or two rate-limit policies.");
  const keys = configs.map(cfg => `qs:${env.databaseName}:rl:${cfg.algorithm === "sliding_window" ? "sw" : "tb"}:${cfg.clientId}:${cfg.revision || 1}${cfg.scope ? `:${cfg.scope}` : ""}`);
  const args = configs.flatMap(cfg => [cfg.algorithm, cfg.rateLimit, cfg.windowSeconds * 1000]);
  const raw = await consumeCounters(keys, args);
  const limitingIndex = raw[1] - 1;
  return { allowed: raw[0] === 1, remaining: raw[3 + limitingIndex], retryAfterMs: Math.max(0, raw[2]), limitingIndex, remainingByLimit: raw.slice(3) };
}

export async function checkLimit(config: LimitConfig): Promise<Decision> {
  const { allowed, remaining, retryAfterMs } = await checkLimits([config]);
  return { allowed, remaining, retryAfterMs };
}
