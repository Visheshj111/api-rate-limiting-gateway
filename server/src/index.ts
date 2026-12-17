import { once } from "node:events";
import { app } from "./app.js";
import { env } from "./env.js";
import { mongo, prepareDatabase } from "./modules/database/repository/mongo.js";
import { startWorker, stopWorker } from "./modules/jobs/services/queue.js";
import { redis } from "./redis.js";

async function start() {
  await prepareDatabase();
  const server = app.listen(env.port, env.host);
  server.requestTimeout = 30_000;
  server.headersTimeout = 10_000;
  await once(server, "listening");
  startWorker();
  console.log(`API Rate Limiting Gateway listening http://${env.host}:${env.port}`);

  let closing = false;
  async function shutdown() {
    if (closing) return;
    closing = true;
    const deadline = setTimeout(() => process.exit(1), 25_000).unref();
    try {
      await new Promise<void>((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
      });
      await stopWorker();
      await redis.quit();
      await mongo.close();
    } catch {
      process.exitCode = 1;
      redis.disconnect();
      await mongo.close();
    } finally {
      clearTimeout(deadline);
    }
  }

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

void start().catch(async error => {
  console.error("API Rate Limiting Gateway startup failed", error.code || error.name);
  redis.disconnect();
  await Promise.allSettled([stopWorker(), mongo.close()]);
  process.exitCode = 1;
});
