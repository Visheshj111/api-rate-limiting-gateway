import { randomBytes, createHash } from "node:crypto";
import { once } from "node:events";
import type { TestContext } from "node:test";
import type { AddressInfo } from "node:net";
import "dotenv/config";

export const testServicesAvailable = Boolean(process.env.TEST_MONGODB_URI && process.env.TEST_REDIS_URL);

type CallOptions = {
  method?: string;
  body?: unknown;
  cookie?: string;
  headers?: Record<string, string>;
  base?: string;
};

function stubBreachCheck(t: TestContext) {
  const request = globalThis.fetch;
  const leaked = createHash("sha1").update("Password123!").digest("hex").toUpperCase();
  t.mock.method(globalThis, "fetch", async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const endpoint = /^https:\/\/api\.pwnedpasswords\.com\/range\/([A-F0-9]{5})$/.exec(String(input));
    if (!endpoint) return request(input, init);
    return new Response(endpoint[1] === leaked.slice(0, 5) ? `${leaked.slice(5)}:123` : `${"0".repeat(35)}:0`);
  });
}

export async function startTestApi(t: TestContext, overrides: NodeJS.ProcessEnv = {}) {
  if (!testServicesAvailable) throw new Error("Set TEST_MONGODB_URI and TEST_REDIS_URL to run integration tests.");
  const databaseName = `qs_test_${randomBytes(12).toString("hex")}`;
  Object.assign(process.env, {
    NODE_ENV: "test",
    JWT_SECRET: randomBytes(32).toString("hex"),
    APP_PROXY_SECRET: randomBytes(32).toString("hex"),
    API_KEY_SECRET: randomBytes(32).toString("hex"),
    ALLOW_REGISTRATION: "true",
    ...overrides,
    MONGODB_URI: process.env.TEST_MONGODB_URI,
    REDIS_URL: process.env.TEST_REDIS_URL,
    MONGODB_DATABASE: databaseName,
  });
  stubBreachCheck(t);
  const { mongo, db, prepareDatabase, nextId } = await import("../../src/modules/database/repository/mongo.js");
  if (db.databaseName !== databaseName) throw new Error("Test API must start before database imports.");
  await prepareDatabase();
  const { app } = await import("../../src/app.js");
  const { redis } = await import("../../src/redis.js");
  const { startWorker, stopWorker } = await import("../../src/modules/jobs/services/queue.js");
  const server = app.listen(0, "127.0.0.1");
  t.after(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await stopWorker();
    try {
      let cursor = "0";
      do {
        const [next, keys] = await redis.scan(cursor, "MATCH", `qs:${databaseName}:*`, "COUNT", 100);
        if (keys.length) await redis.del(...keys);
        cursor = next;
      } while (cursor !== "0");
      await db.dropDatabase();
    } finally {
      redis.disconnect();
      await mongo.close();
    }
  });
  await once(server, "listening");
  if (redis.status !== "ready") await once(redis, "ready");
  startWorker();
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  async function call(path: string, options: CallOptions = {}) {
    const response = await fetch((options.base || base) + path, {
      method: options.method || "GET",
      headers: { "Content-Type": "application/json", Cookie: options.cookie || "", ...options.headers },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    const { status, headers } = response;
    const data = status === 204 ? null : await response.json();
    const cookie = headers.get("set-cookie")?.split(";")[0] || "";
    return { status, headers, cookie, data };
  }

  return { db, base, call, nextId };
}
