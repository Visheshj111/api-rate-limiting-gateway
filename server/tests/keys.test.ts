import { test } from "node:test";
import assert from "node:assert/strict";
import { createBody, patchBody } from "../src/modules/clients/schemas/client.js";

test("client policies validate limits and ignore caller-supplied ownership, revision, and keys", () => {
  const data = { name: "  Worker  ", tier: "pro", rateLimit: 20, windowSeconds: 60 };
  const extra = { adminId: 99, revision: 120, apiKey: "fake", apiKeyHash: "fake" };
  assert.deepEqual(createBody.parse({ ...data, ...extra }), { ...data, name: "Worker", algorithm: "token_bucket" });
  assert.deepEqual(patchBody.parse({ ...extra, name: "Updated" }), { name: "Updated" });
  for (const invalid of [{}, extra, { rateLimit: 10000 }, { windowSeconds: 0 }, { tier: "other" }, { algorithm: "other" }])
    assert.equal(patchBody.safeParse(invalid).success, false);
});

test("API keys are encrypted with unique IVs and authenticated against tampering", async () => {
  process.env.MONGODB_URI ||= "mongodb://localhost:27017";
  process.env.MONGODB_DATABASE ||= "gateway_test";
  process.env.REDIS_URL ||= "redis://localhost:6379";
  process.env.JWT_SECRET ||= "unit-test-secret-that-is-never-used-in-production";
  const { sealKey, openKey, hashKey, publicClient } = await import("../src/modules/clients/services/keys.js");
  const value = "qs_private_test_key", sealed = sealKey(value);
  assert(!sealed.includes(value));
  assert.notEqual(sealed, sealKey(value));
  assert.equal(openKey(sealed), value);
  const parts = sealed.split(".");
  parts[2] = (parts[2][0] === "A" ? "B" : "A") + parts[2].slice(1);
  assert.throws(() => openKey(parts.join(".")));
  assert.throws(() => openKey(value));
  assert.equal(hashKey(value).length, 64);
  assert.notEqual(hashKey(value), hashKey(value + "x"));
  const client = {
    clientId: 1, adminId: 2, name: "Worker", tier: "free", rateLimit: 1, windowSeconds: 60,
    algorithm: "token_bucket" as const, revision: 1, createdAt: new Date(),
  };
  const stored = { ...client, _id: "internal", apiKey: sealed, apiKeyHash: hashKey(value) };
  assert.deepEqual(publicClient(stored), { ...client, apiKey: value });
});
