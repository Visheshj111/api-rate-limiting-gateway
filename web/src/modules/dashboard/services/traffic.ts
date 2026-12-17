import { listClients } from "@/modules/clients/services/clients";
import { api } from "@/shared/services/api";

type Stats = { allowed: number; blocked: number };
export type Point = Stats & { bucket: string };
type PerClient = Stats & { clientId: number; name: string };
type LogRow = { logId: number; endpoint: string; status: string; algorithmUsed: string; createdAt: string };

export async function getTraffic(signal?: AbortSignal) {
  const [stats, series, perClient, logs, clients] = await Promise.all([
    api<Stats>("/api/reports/stats", { signal }),
    api<Point[]>("/api/reports/timeseries", { signal }),
    api<PerClient[]>("/api/reports/per-client", { signal }),
    api<LogRow[]>("/api/reports/logs", { signal }),
    listClients(signal),
  ]);
  return { stats, series, perClient, logs, clients };
}

export async function probe(apiKey: string, signal?: AbortSignal): Promise<{ ok: boolean; status: number }> {
  const res = await fetch("/api/probe", {
    headers: { "x-api-key": apiKey },
    cache: "no-store",
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(25000)]) : AbortSignal.timeout(25000),
  });
  return { ok: res.ok, status: res.status };
}
