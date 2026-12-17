import http, { type IncomingHttpHeaders } from "node:http";
import https from "node:https";

export class GatewayError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function upstreamOrigins(value: string) {
  return [...new Set(value.split(",").map(v => v.trim()).filter(Boolean).map(value => {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.pathname !== "/" || url.search || url.hash)
      throw new Error("GATEWAY_UPSTREAM_ORIGINS must contain only HTTP(S) origins.");
    return url.origin;
  }))];
}

export function upstreamTarget(base: string, origins: string[], tail = "", search = "") {
  let target: URL;
  try { target = new URL(base); }
  catch { throw new GatewayError(400, "Enter a valid upstream URL."); }
  if (!origins.includes(target.origin) || target.username || target.password || target.search || target.hash)
    throw new GatewayError(400, "Choose an upstream from the configured origins, without credentials, query, or fragment.");
  const parts = tail.split("/");
  if (parts.some(part => part === "." || part === ".." || /[\\\x00-\x1f\x7f]/.test(part)))
    throw new GatewayError(400, "Invalid gateway path.");
  if (tail) target.pathname = target.pathname.replace(/\/$/, "") + "/" + parts.map(encodeURIComponent).join("/");
  target.search = search;
  return target;
}

const requestHeaders = ["accept", "accept-language", "content-type", "if-match", "if-none-match", "if-modified-since", "idempotency-key"];
const responseHeaders = ["content-type", "content-encoding", "etag", "last-modified", "retry-after", "content-language"];
export const maxUpstreamBytes = 2 * 1024 * 1024;

export function forwardRequest(target: URL, method: string, incoming: IncomingHttpHeaders, body: Buffer | undefined, timeoutMs: number, signal?: AbortSignal) {
  return new Promise<{ status: number; headers: Record<string, string>; body: Buffer }>((resolve, reject) => {
    const headers: Record<string, string> = {};
    const hopHeaders = String(incoming.connection || "").toLowerCase().split(",").map(value => value.trim());
    for (const key of requestHeaders) if (typeof incoming[key] === "string" && !hopHeaders.includes(key)) headers[key] = incoming[key];
    if (body?.length) headers["content-length"] = String(body.length);
    const transport = target.protocol === "https:" ? https : http;
    const request = transport.request(target, { method, headers, signal }, response => {
      const status = response.statusCode || 502;
      if ([301, 302, 303, 307, 308].includes(status)) {
        response.destroy();
        reject(new GatewayError(502, "Upstream redirects are not supported."));
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      response.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > maxUpstreamBytes) {
          const error = new GatewayError(502, "Upstream response exceeds 2 MiB.");
          reject(error); request.destroy(error);
        }
        else chunks.push(chunk);
      });
      response.on("error", () => reject(new GatewayError(502, "Upstream connection ended before the response completed.")));
      response.on("end", () => {
        const safeHeaders: Record<string, string> = {};
        for (const key of responseHeaders) if (typeof response.headers[key] === "string") safeHeaders[key] = response.headers[key];
        resolve({ status, headers: safeHeaders, body: Buffer.concat(chunks) });
      });
    });
    const timer = setTimeout(() => request.destroy(new GatewayError(504, "Upstream timed out. The request was not retried.")), timeoutMs);
    request.on("error", error => reject(error instanceof GatewayError ? error : new GatewayError(502, "Upstream service is unavailable. The request was not retried.")));
    request.on("close", () => clearTimeout(timer));
    request.end(body);
  });
}
