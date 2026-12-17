export async function api<T = unknown>(
  path: string,
  opts: { method?: string; body?: unknown; auth?: boolean; signal?: AbortSignal } = {}
): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const res = await fetch(path, {
    method: opts.method || "GET",
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    cache: "no-store",
    credentials: "include",
    signal: opts.signal ? AbortSignal.any([opts.signal, AbortSignal.timeout(25000)]) : AbortSignal.timeout(25000),
  });
  if (!res.ok) {
    if (res.status === 401 && opts.auth !== false && typeof window !== "undefined") window.dispatchEvent(new Event("qs:unauthorized"));
    const payload = await res.json().catch(() => null);
    const message = typeof payload?.error === "string" ? payload.error.trim() : "";
    throw new Error(message || res.statusText || `Request failed (HTTP ${res.status})`);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}
