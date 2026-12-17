"use client";

import { Icon } from "@/shared/ui/Icon";
import { SegmentedControl } from "@/modules/history/components/SegmentedControl";
import { HistoryLoading, HistorySearch, Pagination } from "@/modules/history/components/HistoryTools";
import { useHistory } from "@/modules/history/hooks/useHistory";
import { downloadCsv } from "@/modules/activity/utils/csv";

type Decision = { logId: number; clientId: number; clientName: string; endpoint: string; status: string; algorithmUsed: string; responseStatus: number | null; durationMs: number | null; createdAt: string };

export default function Activity() {
  const { data, filters, update, setPage, loading, error, refresh } = useHistory<Decision>("activity");
  return <>
    <div className="page-head"><div><div className="eyebrow mb-2">Traffic / Activity</div><h1>The decision trail</h1><p>Follow a request from client to verdict.</p></div><button className="btn !text-xs" disabled={loading || !data.rows.length} onClick={() => downloadCsv("gateway-activity-page.csv", [["ID", "Client", "Endpoint", "Decision", "Algorithm", "HTTP status", "Duration ms", "Time"], ...data.rows.map(r => [r.logId, r.clientName, r.endpoint, r.status, r.algorithmUsed, r.responseStatus ?? "", r.durationMs ?? "", r.createdAt])])}>Export this page <Icon name="arrow" size={14} /></button></div>
    <div className="flex flex-wrap items-center justify-between gap-4 mb-5"><SegmentedControl label="Decision filter" value={filters.status} onChange={status => update({ status })} options={[{ value: "all", label: "Every decision" }, { value: "allowed", label: "Allowed" }, { value: "blocked", label: "Blocked" }]} /><div className="flex gap-3 text-[11px] num"><span className="text-mint">{data.counts.allowed || 0} allowed</span><span className="text-rose">{data.counts.blocked || 0} blocked</span><span className="text-muted">Current filters</span></div></div>
    <section className="panel overflow-hidden">
      <div className="grid md:grid-cols-[1fr_180px] gap-3 p-5 border-b border-line"><HistorySearch value={filters.q} onChange={q => update({ q })} period={filters.period} onPeriod={period => update({ period })} placeholder="Search client or endpoint…" /><select aria-label="Algorithm filter" className="field !text-xs" value={filters.algorithm} onChange={e => update({ algorithm: e.target.value })}><option value="all">Both algorithms</option><option value="token_bucket">Token bucket</option><option value="sliding_window">Sliding window</option></select></div>
      {error && <p role="alert" className="error m-5">{error} <button onClick={refresh} className="underline">Try again</button></p>}
      {loading ? <HistoryLoading /> : data.rows.length ? <div className="overflow-x-auto"><table className="data-table"><thead><tr><th>Decision</th><th>Client</th><th>Endpoint</th><th>Algorithm</th><th>HTTP response</th><th>Recorded at</th></tr></thead><tbody>{data.rows.map(row => <tr key={row.logId}><td><span className={`badge ${row.status === "allowed" ? "badge-green" : "badge-red"}`}><span className="capitalize">{row.status}</span></span></td><td><span className="block font-medium text-xs">{row.clientName}</span><span className="num text-[10px] text-muted">#{row.logId}</span></td><td className="num text-xs">{row.endpoint}</td><td className="text-xs text-muted">{row.algorithmUsed === "token_bucket" ? "Token bucket" : "Sliding window"}</td><td className="num text-[11px]"><span className={row.responseStatus !== null && row.responseStatus >= 500 ? "text-rose" : "text-muted"}>{row.responseStatus ?? "—"}</span>{row.durationMs !== null && <span className="ml-2 text-muted">{row.durationMs}ms</span>}</td><td className="num text-[11px] text-muted">{new Date(row.createdAt).toLocaleString()}</td></tr>)}</tbody></table></div> : !error && <div className="empty !min-h-72"><Icon name="activity" size={28} /><span className="font-medium text-ink">No decisions here yet.</span><span className="text-xs">Try another filter, or send traffic from Overview.</span></div>}
      <Pagination page={filters.page} total={data.total} limit={data.limit} loading={loading} onChange={setPage} />
    </section><p className="mt-4 text-[11px] text-muted">Newest first · Refreshes every 5 seconds · Exports contain the current page only</p>
  </>;
}
