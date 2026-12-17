import { z } from "zod";

const clientFields = z.object({
  name: z.string().trim().min(1).max(100),
  tier: z.enum(["free", "pro", "enterprise"]),
  rateLimit: z.number().int().positive().max(9999),
  windowSeconds: z.number().int().positive().max(9999),
  algorithm: z.enum(["token_bucket", "sliding_window"]),
});

export const createBody = clientFields.extend({
  algorithm: clientFields.shape.algorithm.default("token_bucket"),
});

export const patchBody = clientFields.partial().refine(value => Object.keys(value).length > 0);
export type ClientInput = z.infer<typeof createBody>;
