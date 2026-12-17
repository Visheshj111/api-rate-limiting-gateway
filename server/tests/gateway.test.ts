import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { forwardRequest, GatewayError, maxUpstreamBytes, upstreamOrigins, upstreamTarget } from "../src/modules/gateway/services/upstream.js";

test("gateway destinations require an exact operator-approved origin", () => {
  const origins = upstreamOrigins(" https://api.example.com/,https://api.example.com,http://orders:5000 ");
  assert.deepEqual(origins, ["https://api.example.com", "http://orders:5000"]);
  for (const value of ["file:///etc/passwd", "https://api.example.com/path", "https://user:pass@api.example.com", "https://api.example.com?q=1"])
    assert.throws(() => upstreamOrigins(value));
  for (const value of ["http://169.254.169.254/latest/meta-data", "https://api.example.com.evil.test", "https://api.example.com:444", "https://user:pass@api.example.com", "https://api.example.com?q=1", "https://api.example.com/#fragment", "file:///etc/passwd"])
    assert.throws(() => upstreamTarget(value, origins), GatewayError);
  assert.throws(() => upstreamTarget("http://orders:5000/api", []), GatewayError);
});

test("gateway paths preserve the configured prefix and encode resource segments", () => {
  const base = "https://api.example.com/v1";
  const origins = ["https://api.example.com"];
  assert.equal(upstreamTarget(base, origins).href, base);
  assert.equal(upstreamTarget(base, origins, "orders/a b", "?page=2&tag=a&tag=b").href, `${base}/orders/a%20b?page=2&tag=a&tag=b`);
  assert.equal(upstreamTarget(base, origins, "https://other.example/path").origin, origins[0]);
  for (const path of ["../secret", "a/../../secret", "a/./b", "a\\b", "a\u0000b"])
    assert.throws(() => upstreamTarget(base, origins, path), GatewayError);
});

test("gateway forwards bytes and safe headers without forwarding gateway credentials", async () => {
  const server = http.createServer(async (req, res) => {
    const parts: Buffer[] = [];
    for await (const part of req) parts.push(part);
    assert.equal(req.url, "/api/resource?x=1");
    assert.equal(req.headers["x-api-key"], undefined);
    assert.equal(req.headers.authorization, undefined);
    assert.equal(req.headers.cookie, undefined);
    assert.equal(req.headers["x-proxy-secret"], undefined);
    assert.equal(req.headers["x-forwarded-for"], undefined);
    assert.equal(req.headers["idempotency-key"], "request-123");
    assert.deepEqual(Buffer.concat(parts), Buffer.from([0, 255, 128, 42]));
    res.writeHead(201, { "content-type": "application/octet-stream", "set-cookie": "upstream=secret", "x-ratelimit-limit": "999" });
    res.end(Buffer.from([255, 0, 42]));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    const { port } = server.address() as { port: number };
    const result = await forwardRequest(new URL(`http://127.0.0.1:${port}/api/resource?x=1`), "POST", {
      "content-type": "application/octet-stream", "x-api-key": "secret", authorization: "Bearer secret", cookie: "qs_session=secret", "x-proxy-secret": "secret", "x-forwarded-for": "spoofed", "idempotency-key": "request-123",
    }, Buffer.from([0, 255, 128, 42]), 1000);
    assert.equal(result.status, 201);
    assert.deepEqual(result.body, Buffer.from([255, 0, 42]));
    assert.deepEqual(result.headers, { "content-type": "application/octet-stream" });
  } finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
});

test("gateway bounds slow and oversized responses and never follows redirects or retries writes", async () => {
  let calls = 0;
  const server = http.createServer((req, res) => {
    calls++;
    if (req.url === "/slow") return void setTimeout(() => res.end("late"), 200).unref();
    if (req.url === "/large") return void res.end(Buffer.alloc(maxUpstreamBytes + 1));
    if (req.url === "/redirect") { res.writeHead(302, { location: "/destination" }); return void res.end(); }
    req.socket.destroy();
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    const { port } = server.address() as { port: number };
    for (const [path, status] of [["slow", 504], ["large", 502], ["redirect", 502], ["drop", 502]] as const) {
      const before = calls;
      await assert.rejects(forwardRequest(new URL(`http://127.0.0.1:${port}/${path}`), "POST", {}, Buffer.from("write"), 50), (error: unknown) => error instanceof GatewayError && error.status === status);
      assert.equal(calls, before + 1);
    }
  } finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
});
