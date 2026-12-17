import { MongoClient, MongoServerError, type ClientSession, type IndexDescription } from "mongodb";
import { env } from "../../../env.js";

export const mongo = new MongoClient(env.databaseUrl, {
  maxPoolSize: env.dbPoolSize,
  serverSelectionTimeoutMS: 5_000,
});
export const db = mongo.db(env.databaseName);

const counterNames = ["admins", "clients", "gateway_routes", "request_logs", "jobs", "reports"];
const counters = db.collection<{ _id: string; value: number }>("counters");

const indexes: Record<string, IndexDescription[]> = {
  admins: [
    { key: { adminId: 1 }, unique: true },
    { key: { username: 1 }, unique: true },
    { key: { email: 1 }, unique: true },
  ],
  sessions: [
    { key: { sessionId: 1 }, unique: true },
    { key: { adminId: 1 } },
    { key: { expiresAt: 1 }, expireAfterSeconds: 0 },
  ],
  clients: [
    { key: { clientId: 1 }, unique: true },
    { key: { apiKeyHash: 1 }, unique: true },
    { key: { adminId: 1, clientId: -1 } },
  ],
  gateway_routes: [
    { key: { routeId: 1 }, unique: true },
    { key: { slug: 1 }, unique: true },
    { key: { adminId: 1, routeId: -1 } },
  ],
  request_logs: [
    { key: { logId: 1 }, unique: true },
    { key: { clientId: 1, createdAt: -1, logId: -1 } },
    { key: { routeId: 1, createdAt: -1 } },
  ],
  jobs: [
    { key: { jobId: 1 }, unique: true },
    { key: { clientId: 1, createdAt: -1, jobId: -1 } },
    { key: { jobType: 1, status: 1, jobId: 1 } },
  ],
  reports: [
    { key: { reportId: 1 }, unique: true },
    { key: { adminId: 1 } },
  ],
};

export async function prepareDatabase() {
  await mongo.connect();
  await Promise.all(Object.entries(indexes).map(([name, definitions]) =>
    db.collection(name).createIndexes(definitions),
  ));
  for (const name of counterNames) {
    try {
      await counters.updateOne({ _id: name }, { $setOnInsert: { value: 0 } }, { upsert: true });
    } catch (error) {
      if (!(error instanceof MongoServerError) || error.code !== 11000) throw error;
    }
  }
}

export async function nextId(name: string, session?: ClientSession) {
  const result = await counters.findOneAndUpdate(
    { _id: name },
    { $inc: { value: 1 } },
    { returnDocument: "after", session },
  );
  if (!result || !Number.isSafeInteger(result.value)) throw new Error(`Invalid counter: ${name}`);
  return result.value;
}

export function transaction<T>(work: (session: ClientSession) => Promise<T>) {
  return mongo.withSession(session => session.withTransaction(() => work(session)));
}
