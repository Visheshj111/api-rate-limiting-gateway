import { testServicesAvailable } from "./support/api.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

test("Redis atomically caps concurrent traffic, refills, expires, and resets revisions", { skip: !testServicesAvailable, timeout: 15000 }, async () => {
  const database = `qs_rl_test_${randomBytes(12).toString("hex")}`;
  Object.assign(process.env, {
    NODE_ENV: "test", JWT_SECRET: randomBytes(32).toString("hex"),
    MONGODB_URI: process.env.TEST_MONGODB_URI, MONGODB_DATABASE: database, REDIS_URL: process.env.TEST_REDIS_URL,
  });
  const { checkLimit } = await import("../src/modules/rate-limit/services/limits.js");
  const { redis } = await import("../src/redis.js");
  const id = -randomBytes(4).readUInt32BE(0);
  const keys: string[] = [];
  try {
    if (redis.status !== "ready") await new Promise<void>((resolve, reject) => { redis.once("ready", resolve); redis.once("error", reject); });
    for (const algorithm of ["token_bucket", "sliding_window"]) {
      const kind = algorithm === "token_bucket" ? "tb" : "sw";
      keys.push(`qs:${database}:rl:${kind}:${id}:1`, `qs:${database}:rl:${kind}:${id}:2`, `qs:${database}:rl:${kind}:${id}:3`);
      const cfg = { clientId: id, rateLimit: 20, windowSeconds: 60, algorithm };
      const decisions = await Promise.all(Array.from({ length: 100 }, () => checkLimit(cfg)));
      assert.equal(decisions.filter(r => r.allowed).length, 20);
      assert(decisions.filter(r => !r.allowed).every(r => r.remaining === 0 && r.retryAfterMs > 0));
      assert.equal((await checkLimit({ ...cfg, revision: 2 })).remaining, 19);
      const small = { ...cfg, rateLimit: 1, windowSeconds: 1, revision: 3 };
      assert.equal((await checkLimit(small)).allowed, true);
      assert.equal((await checkLimit(small)).allowed, false);
      await new Promise(r => setTimeout(r, 1100));
      assert.equal((await checkLimit(small)).allowed, true);
    }
  } finally { if (keys.length) await redis.del(...keys); await redis.quit(); }
});
