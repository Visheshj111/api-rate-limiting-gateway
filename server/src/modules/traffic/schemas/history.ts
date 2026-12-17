import { z } from "zod";

const historyFilters = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  q: z.string().trim().max(100).default(""),
  period: z.enum(["all", "24h", "7d"]).default("all"),
});

export const activityFilters = historyFilters.extend({
  status: z.enum(["all", "allowed", "blocked"]).default("all"),
  algorithm: z.enum(["all", "token_bucket", "sliding_window"]).default("all"),
});

export const jobFilters = historyFilters.extend({
  status: z.enum(["all", "queued", "processing", "completed", "failed"]).default("all"),
});

export type ActivityFilters = z.infer<typeof activityFilters>;
export type JobFilters = z.infer<typeof jobFilters>;
