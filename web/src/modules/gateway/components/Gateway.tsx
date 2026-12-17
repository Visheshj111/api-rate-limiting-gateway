"use client";

import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/shared/ui/Icon";
import { FuseDelete } from "@/shared/ui/FuseDelete";
import { RouteForm, message } from "./RouteForm";
import { PageSkeleton } from "@/shared/ui/Skeleton";
import { listRoutes, updateRoute, removeRoute, type Directory, type Route } from "../services/routes";
import { useAuth } from "@/modules/auth/hooks/useAuth";

export default function Gateway() {
  const { admin } = useAuth();
  const [data, setData] = useState<Directory>({ routes: [], upstreamOrigins: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Route | "new" | null>(null);
  const [pending, setPending] = useState<number | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const load = useCallback(async () => {
    try { setData(await listRoutes()); setError(""); }
    catch (error) { setError(message(error)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => {
    if (!admin) return;
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [admin?.adminId, load]);

  async function change(route: Route, body?: { enabled: boolean }) {
    setPending(route.routeId); setError("");
    try {
      if (body) await updateRoute(route.routeId, body);
      else await removeRoute(route.routeId);
      if (!body && editing !== "new" && editing?.routeId === route.routeId) setEditing(null);
      await load();
    } catch (error) { setError(message(error)); }
    finally { setPending(null); }
  }
  async function copy(route: Route) {
    try {
      await navigator.clipboard.writeText(`curl -X ${route.method === "ANY" ? "GET" : route.method} -H "x-api-key: YOUR_CLIENT_KEY" "$GATEWAY_API_URL/gateway/${route.slug}"`);
      setCopied(route.routeId); setTimeout(() => setCopied(null), 1600);
    } catch { setError("Clipboard access is unavailable in this browser."); }
  }
  if (loading) return <PageSkeleton kind="clients" />;
  const totals = data.routes.reduce((sum, route) => ({ allowed: sum.allowed + route.traffic.allowed, blocked: sum.blocked + route.traffic.blocked, failed: sum.failed + route.traffic.failed }), { allowed: 0, blocked: 0, failed: 0 });
  return <>
    <div className="page-head"><div><div className="eyebrow mb-2">Traffic / Gateway</div><h1>A front door for your API.</h1><p>Connect a service. Give each client a fair share of every route.</p></div><button className="btn btn-primary" disabled={!data.upstreamOrigins.length} onClick={() => setEditing(editing === "new" ? null : "new")}><Icon name="plus" size={16} />Add route</button></div>
    {error && <p role="alert" className="error mb-5">{error} <button className="underline" onClick={load}>Refresh</button></p>}
    <div className="metric-grid">
      {[{ label: "Active routes", value: data.routes.filter(route => route.enabled).length }, { label: "Admitted · 24h", value: totals.allowed }, { label: "Rate limited · 24h", value: totals.blocked }, { label: "Failed responses · 24h", value: totals.failed }].map(item => <div className="metric" key={item.label}><div className="eyebrow">{item.label}</div><div className="metric-value num">{item.value.toLocaleString()}</div></div>)}
    </div>
    {!data.upstreamOrigins.length && <section className="panel p-6 mb-5"><h2 className="font-medium">Choose which services the gateway can reach.</h2><p className="mt-2 text-sm text-muted leading-relaxed">Set <code>GATEWAY_UPSTREAM_ORIGINS</code> on the API to a comma-separated list of trusted HTTP(S) origins, then restart the API. Only those destinations can be registered here.</p><p className="num mt-3 text-xs break-all">Example: https://api.example.com,http://orders:5000</p></section>}
    {editing && <RouteForm key={editing === "new" ? "new" : editing.routeId} route={editing === "new" ? undefined : editing} origins={data.upstreamOrigins} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    <div className="grid gap-5">
      {data.routes.map(route => <section key={route.routeId} className="panel overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-4 p-5 sm:p-6 border-b border-line">
          <div className="min-w-0"><div className="flex items-center flex-wrap gap-2"><span className={`badge ${route.enabled ? "badge-green" : "bg-surface2 text-muted"}`}>{route.enabled ? "Live" : "Paused"}</span><span className="num text-[11px] text-muted">{route.method}</span></div><h2 className="mt-3 font-semibold text-lg tracking-tight">{route.name}</h2><p className="mt-1 num text-xs text-muted break-all">{route.upstreamUrl}</p></div>
          <div className="flex flex-wrap gap-2"><button className="btn !text-xs" disabled={pending !== null} onClick={() => setEditing(route)}>Edit <span className="sr-only">{route.name}</span></button><button className="btn !text-xs" disabled={pending !== null} onClick={() => change(route, { enabled: !route.enabled })}>{route.enabled ? "Pause" : "Enable"}<span className="sr-only"> {route.name}</span></button><FuseDelete label={route.name} disabled={pending !== null} onDelete={() => change(route)} /></div>
        </div>
        <div className="grid lg:grid-cols-[1fr_1fr]">
          <div className="p-5 sm:p-6 min-w-0"><div className="eyebrow">Public path · on your API Rate Limiting Gateway API</div><div className="mt-3 flex items-center gap-3"><code className="text-sm break-all">/gateway/{route.slug}</code><button className="btn !px-2 !py-2 shrink-0" aria-label={`Copy request for ${route.name}`} onClick={() => copy(route)}><Icon name={copied === route.routeId ? "check" : "copy"} size={14} /></button></div><p className="mt-3 text-xs text-muted leading-relaxed">Append a resource path or query. Send the client’s API key in <code>x-api-key</code>. The key stays at the gateway.</p></div>
          <div className="border-t lg:border-t-0 lg:border-l border-line p-5 sm:p-6"><div className="eyebrow">Per client · this route</div><p className="mt-3 text-sm"><strong className="num text-lg">{route.rateLimit}</strong> requests / <span className="num">{route.windowSeconds}s</span></p><p className="mt-2 text-xs text-muted">{route.algorithm === "sliding_window" ? "Sliding window" : "Token bucket"} · <span className="num">{route.timeoutMs / 1000}s</span> timeout</p><div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs num"><span className="text-mint">{route.traffic.allowed} admitted</span><span className="text-rose">{route.traffic.blocked} blocked</span><span>{route.traffic.failed} failed</span><span className="text-muted">{route.traffic.averageMs}ms avg</span></div></div>
        </div>
      </section>)}
      {!data.routes.length && <section className="panel empty !min-h-64"><Icon name="gateway" size={30} /><h2 className="font-medium text-ink">Your next request can go somewhere real.</h2><p className="max-w-md text-xs leading-relaxed">Register an upstream service and use an existing client key to call it through API Rate Limiting Gateway.</p></section>}
    </div>
    <p className="mt-5 text-xs text-muted leading-relaxed">The client’s overall budget is shared across all routes and the probe. Each route adds its own budget per client. A blocked request consumes neither budget. Metrics cover the last 24 hours and refresh every 5 seconds; failures count admitted requests ending in HTTP 5xx.</p>
  </>;
}
