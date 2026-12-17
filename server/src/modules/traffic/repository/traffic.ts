import type { Document } from "mongodb";
import { db } from "../../database/repository/mongo.js";
import type { Client, Job, RequestLog } from "../../database/types/documents.js";

const clients = db.collection<Client>("clients");
const logs = db.collection<RequestLog>("request_logs");
const jobs = db.collection<Job>("jobs");
const joinClient = {
  $lookup: {
    from: "clients",
    localField: "clientId",
    foreignField: "clientId",
    as: "client",
  },
};
const clientRows = [joinClient, { $unwind: "$client" }];
const totals = {
  allowed: { $sum: { $cond: [{ $eq: ["$status", "allowed"] }, 1, 0] } },
  blocked: { $sum: { $cond: [{ $eq: ["$status", "blocked"] }, 1, 0] } },
};

const logFields = {
  _id: 0, logId: 1, clientId: 1, endpoint: 1, status: 1, algorithmUsed: 1,
  responseStatus: 1, durationMs: 1, createdAt: 1,
};

interface HistoryQuery {
  page: number;
  limit: number;
  status?: string;
  algorithm?: string;
  since?: Date;
  search?: RegExp;
  jobId?: number;
}

interface HistoryResult {
  rows: Document[];
  totals: { _id: string; count: number }[];
}

async function ownedClientIds(adminId: number) {
  return clients.distinct("clientId", { adminId });
}

function historyMatch(clientIds: number[], query: HistoryQuery) {
  return {
    clientId: { $in: clientIds },
    ...(query.status ? { status: query.status } : {}),
    ...(query.algorithm ? { algorithmUsed: query.algorithm } : {}),
    ...(query.since ? { createdAt: { $gte: query.since } } : {}),
  };
}

function pageRows(query: HistoryQuery, sort: Document, fields: Document) {
  return [
    { $sort: sort },
    { $skip: (query.page - 1) * query.limit },
    { $limit: query.limit },
    { $project: fields },
  ];
}

export async function readActivity(adminId: number, query: HistoryQuery) {
  const ids = await ownedClientIds(adminId);
  const search = query.search ? [{
    $match: { $or: [{ endpoint: query.search }, { "client.name": query.search }] },
  }] : [];

  const [result] = await logs.aggregate<HistoryResult>([
    { $match: historyMatch(ids, query) },
    ...clientRows,
    ...search,
    {
      $facet: {
        rows: pageRows(query, { createdAt: -1, logId: -1 }, {
          ...logFields,
          clientName: "$client.name",
        }),
        totals: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
      },
    },
  ]).toArray();

  return result ?? { rows: [], totals: [] };
}

export async function readJobs(adminId: number, query: HistoryQuery) {
  const ids = await ownedClientIds(adminId);
  const search = query.search ? [{
    $match: {
      $or: [
        { "client.name": query.search },
        { jobType: query.search },
        ...(query.jobId === undefined ? [] : [{ jobId: query.jobId }]),
      ],
    },
  }] : [];

  const [result] = await jobs.aggregate<HistoryResult>([
    { $match: historyMatch(ids, query) },
    ...clientRows,
    ...search,
    {
      $facet: {
        rows: pageRows(query, { createdAt: -1, jobId: -1 }, {
          _id: 0, jobId: 1, clientName: "$client.name", jobType: 1,
          status: 1, retryCount: 1, createdAt: 1, completedAt: 1,
        }),
        totals: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
      },
    },
  ]).toArray();

  return result ?? { rows: [], totals: [] };
}

export async function readTotals(adminId: number) {
  const ids = await ownedClientIds(adminId);
  const [result] = await logs.aggregate<{ allowed: number; blocked: number }>([
    { $match: { clientId: { $in: ids } } },
    { $group: { _id: null, ...totals } },
    { $project: { _id: 0 } },
  ]).toArray();
  return result;
}

export async function readTimeSeries(adminId: number, since: Date) {
  const ids = await ownedClientIds(adminId);
  return logs.aggregate([
    { $match: { clientId: { $in: ids }, createdAt: { $gte: since } } },
    { $group: { _id: { $dateTrunc: { date: "$createdAt", unit: "minute", timezone: "UTC" } }, ...totals } },
    { $sort: { _id: 1 } },
    { $limit: 61 },
    { $project: { _id: 0, bucket: { $dateToString: { date: "$_id", format: "%Y-%m-%dT%H:%M:%SZ" } }, allowed: 1, blocked: 1 } },
  ]).toArray();
}

export async function readPerClient(adminId: number) {
  const ids = await ownedClientIds(adminId);
  return logs.aggregate([
    { $match: { clientId: { $in: ids } } },
    { $group: { _id: "$clientId", ...totals } },
    { $lookup: { ...joinClient.$lookup, localField: "_id" } },
    { $unwind: "$client" },
    { $project: { _id: 0, clientId: "$_id", name: "$client.name", allowed: 1, blocked: 1 } },
  ]).toArray();
}

export async function readRecentLogs(adminId: number, limit: number) {
  const ids = await ownedClientIds(adminId);
  return logs.find({ clientId: { $in: ids } }, { projection: { ...logFields, routeId: 1 } }).sort({ logId: -1 }).limit(limit).toArray();
}
