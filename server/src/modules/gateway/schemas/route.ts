import { z } from "zod";

const routeFields = z.strictObject({
  name: z.string().trim().min(1).max(100),
  slug: z.string().min(2).max(64).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  upstreamUrl: z.string().trim().max(1000),
  method: z.enum(["ANY", "GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"]),
  rateLimit: z.number().int().min(1).max(9999),
  windowSeconds: z.number().int().min(1).max(9999),
  algorithm: z.enum(["token_bucket", "sliding_window"]),
  timeoutMs: z.number().int().min(100).max(20000),
  enabled: z.boolean(),
});

export const routeBody = routeFields.extend({
  method: routeFields.shape.method.default("ANY"),
  algorithm: routeFields.shape.algorithm.default("sliding_window"),
  timeoutMs: routeFields.shape.timeoutMs.default(5000),
  enabled: routeFields.shape.enabled.default(true),
});

export const routePatch = routeFields.omit({ slug: true }).partial().refine(data => Object.keys(data).length > 0);
