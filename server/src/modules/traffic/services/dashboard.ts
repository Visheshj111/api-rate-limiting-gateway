import { readPerClient, readRecentLogs, readTimeSeries, readTotals } from "../repository/traffic.js";

const HOUR_MS = 3_600_000;
const RECENT_LOG_LIMIT = 50;

export async function trafficTotals(adminId: number) {
  return (await readTotals(adminId)) ?? { allowed: 0, blocked: 0 };
}

export function recentTimeSeries(adminId: number) {
  return readTimeSeries(adminId, new Date(Date.now() - HOUR_MS));
}

export async function clientTraffic(adminId: number) {
  const clients = await readPerClient(adminId);
  return clients.sort((first, second) => first.clientId - second.clientId);
}

export function recentTraffic(adminId: number) {
  return readRecentLogs(adminId, RECENT_LOG_LIMIT);
}
