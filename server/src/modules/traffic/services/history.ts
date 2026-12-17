import type { ActivityFilters, JobFilters } from "../schemas/history.js";
import { readActivity, readJobs } from "../repository/traffic.js";

const PAGE_SIZE = 25;
const HOUR_MS = 3_600_000;

function historyQuery(filters: ActivityFilters | JobFilters) {
  const { page, q, period, status } = filters;
  return {
    page,
    limit: PAGE_SIZE,
    search: q ? new RegExp(q.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&"), "i") : undefined,
    since: period === "all" ? undefined : new Date(Date.now() - (period === "24h" ? 24 : 168) * HOUR_MS),
    status: status === "all" ? undefined : status,
  };
}

function pageResult(page: number, result: Awaited<ReturnType<typeof readActivity>>) {
  const counts = Object.fromEntries(result.totals.map(entry => [entry._id, entry.count]));
  return { rows: result.rows, counts, total: result.totals.reduce((sum, entry) => sum + entry.count, 0), page, limit: PAGE_SIZE };
}

export async function activityHistory(adminId: number, filters: ActivityFilters) {
  return pageResult(filters.page, await readActivity(adminId, {
    ...historyQuery(filters),
    algorithm: filters.algorithm === "all" ? undefined : filters.algorithm,
  }));
}

export async function jobHistory(adminId: number, filters: JobFilters) {
  const candidate = Number(filters.q);
  const jobId = Number.isSafeInteger(candidate) && candidate > 0 && String(candidate) === filters.q ? candidate : undefined;
  return pageResult(filters.page, await readJobs(adminId, { ...historyQuery(filters), jobId }));
}
