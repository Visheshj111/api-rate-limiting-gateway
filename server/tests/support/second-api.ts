import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { app } from "../../src/app.js";
import { mongo } from "../../src/modules/database/repository/mongo.js";
import { redis } from "../../src/redis.js";

await mongo.connect();
if (redis.status !== "ready") await once(redis, "ready");
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
process.once("disconnect", () => process.exit(0));
process.send?.(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
