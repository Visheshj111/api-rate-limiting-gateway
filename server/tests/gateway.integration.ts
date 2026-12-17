import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { once } from "node:events";
import { fork } from "node:child_process";
import { randomBytes } from "node:crypto";
import { performance } from "node:perf_hooks";
import { setTimeout as sleep } from "node:timers/promises";
import type { AddressInfo } from "node:net";
import { startTestApi, testServicesAvailable } from "./support/api.js";

test("gateway protects real upstreams with owner isolation and atomic budgets across two API processes", {
  skip: !testServicesAvailable, timeout: 60_000,
}, async t => {
  const tag = randomBytes(6).toString("hex");
  let hits = 0;
  const upstream = http.createServer(async (req, res) => {
    hits++;
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk);
    if (req.url === "/v1/slow") return void setTimeout(() => res.end("late"), 500).unref();
    if (req.url === "/v1/drop") return void req.socket.destroy();
    if (req.url === "/v1/redirect") { res.writeHead(302, { location: "http://169.254.169.254/" }); return void res.end(); }
    if (req.url === "/v1/large") return void res.end(Buffer.alloc(2 * 1024 * 1024 + 1));
    res.writeHead(req.url === "/v1/unavailable" ? 503 : 200, { "content-type": "application/json", "set-cookie": "upstream=private", "x-ratelimit-limit": "999999" });
    res.end(JSON.stringify({ url: req.url, method: req.method, headers: req.headers, raw: Buffer.concat(chunks).toString("hex") }));
  });
  upstream.listen(0, "127.0.0.1");
  await once(upstream, "listening");
  t.after(async () => {
    upstream.closeAllConnections();
    await new Promise<void>(resolve => upstream.close(() => resolve()));
  });
  const origin = new URL(`http://127.0.0.1:${(upstream.address() as AddressInfo).port}`);
  const { db, base, call: request, nextId } = await startTestApi(t, { GATEWAY_UPSTREAM_ORIGINS: origin.origin });
  const call = (path: string, cookie = "", method = "GET", body?: unknown) => request(path, { cookie, method, body });
  const register = async (suffix: string) => {
    const password = `Test-${randomBytes(14).toString("hex")}!A9`;
    const username = `gateway_${suffix}_${tag}`;
    const result = await call("/api/auth/register", "", "POST", {
      name: "Gateway QA", username, email: `${username}@example.com`, password, confirmPassword: password,
    });
    assert.equal(result.status, 201);
    return result.cookie;
  };
  const child = fork(new URL("./support/second-api.ts", import.meta.url), [], {
    execArgv: ["--import", "tsx"], stdio: ["ignore", "ignore", "inherit", "ipc"],
  });
  try {
    const [second] = await once(child, "message", { signal: AbortSignal.timeout(15_000) });
    assert.equal((await fetch(second + "/ready")).status, 200);
    const a = await register("a"), b = await register("b");
    let serial = 0;
    const client = async (rateLimit = 100, algorithm = "sliding_window", cookie = a) => {
      const result = await call("/api/clients", cookie, "POST", { name: `Gateway ${tag}`, tier: "pro", rateLimit, windowSeconds: 9999, algorithm });
      assert.equal(result.status, 201);
      return result.data;
    };
    const route = async (options: Record<string, unknown> = {}) => {
      const result = await call("/api/gateway-routes", a, "POST", { name: `Orders ${tag}`, slug: `orders-${tag}-${++serial}`, upstreamUrl: `${origin.origin}/v1`, rateLimit: 100, windowSeconds: 9999, ...options });
      assert.equal(result.status, 201, JSON.stringify(result.data));
      assert.equal(result.data._id, undefined);
      return result.data;
    };
    const send = (r: { slug: string }, c: { apiKey: string }, options: RequestInit = {}, address = base, tail = "") => fetch(`${address}/gateway/${r.slug}${tail}`, { ...options, headers: { "x-api-key": c.apiKey, ...options.headers } });

    await t.test("route management rejects unapproved destinations and enforces ownership", async () => {
      assert.equal((await call("/api/gateway-routes")).status, 401);
      const r = await route();
      for (const upstreamUrl of ["http://169.254.169.254/", `${origin.origin}.evil.test/`, `${origin.protocol}//user:pass@${origin.host}/`])
        assert.equal((await call(`/api/gateway-routes/${r.routeId}`, a, "PATCH", { upstreamUrl })).status, 400);
      assert.equal((await call("/api/gateway-routes", a, "POST", { name: "duplicate", slug: r.slug, upstreamUrl: r.upstreamUrl, rateLimit: 1, windowSeconds: 60 })).status, 409);
      assert.deepEqual((await call("/api/gateway-routes", b)).data.routes, []);
      for (const method of ["PATCH", "DELETE"]) assert.equal((await call(`/api/gateway-routes/${r.routeId}`, b, method, method === "PATCH" ? { enabled: false } : undefined)).status, 404);
      assert.equal((await call(`/api/gateway-routes/${r.routeId}`, a, "PATCH", { adminId: 2 })).status, 400);
      const other = await client(10, "sliding_window", b), before = hits;
      assert.equal((await send(r, other)).status, 404);
      assert.equal(hits, before);
    });

    await t.test("forwards exact JSON and binary payloads, paths, queries, statuses, and safe headers", async () => {
      const r = await route(), c = await client();
      for (const [contentType, raw] of [
        ["application/json", Buffer.from(' { "name": "अ", "n": 1 }\n')],
        ["application/octet-stream", Buffer.from([0, 255, 128, 42])],
      ] as const) {
        const response = await send(r, c, { method: "POST", headers: { "content-type": contentType, authorization: "Bearer private", cookie: "private=true", "x-proxy-secret": "private", "idempotency-key": "attempt-123" }, body: raw }, base, "/resource%20name?tag=a&tag=b");
        assert.equal(response.status, 200);
        assert.equal(response.headers.get("set-cookie"), null);
        assert.equal(response.headers.get("x-ratelimit-limit"), "100");
        const data = await response.json();
        assert.equal(data.raw, raw.toString("hex"));
        assert.equal(data.headers["content-type"], contentType);
        assert.equal(data.url, "/v1/resource%20name?tag=a&tag=b");
        for (const key of ["x-api-key", "authorization", "cookie", "x-proxy-secret"]) assert.equal(data.headers[key], undefined);
        assert.equal(data.headers["idempotency-key"], "attempt-123");
      }
      const head = await send(r, c, { method: "HEAD" });
      assert.equal(head.status, 200); assert.equal(await head.text(), "");
      const before = hits;
      assert.equal((await send(r, c, { method: "POST", body: Buffer.alloc(262145) })).status, 413);
      assert.equal((await send(r, c, {}, base, "/a%2f..%2fsecret")).status, 400);
      assert.equal((await send(r, c, { method: "POST", headers: { "content-encoding": "gzip" }, body: "no" })).status, 415);
      assert.equal(hits, before);
      assert.equal((await fetch(`${base}/gateway/${r.slug}`)).status, 401);
    });

    await t.test("mixed client/route algorithms share one atomic budget across instances", async () => {
      for (const clientAlgorithm of ["token_bucket", "sliding_window"]) {
        for (const routeAlgorithm of ["token_bucket", "sliding_window"]) {
          const c = await client(5, clientAlgorithm), r = await route({ rateLimit: 2, algorithm: routeAlgorithm });
          const before = hits, started = performance.now();
          const responses = await Promise.all(Array.from({ length: 30 }, (_, i) => send(r, c, {}, i % 2 ? second : base)));
          assert.equal(responses.filter(response => response.status === 200).length, 2);
          assert.equal(responses.filter(response => response.status === 429).length, 28);
          assert.equal(hits, before + 2);
          for (const response of responses.filter(response => response.status === 429)) {
            assert.equal(response.headers.get("x-ratelimit-scope"), "route");
            assert(Number(response.headers.get("retry-after")) > 0);
          }
          await Promise.all(responses.map(response => response.arrayBuffer()));
          const another = await route({ rateLimit: 50, algorithm: routeAlgorithm });
          const remaining = await Promise.all(Array.from({ length: 5 }, (_, i) => send(another, c, {}, i % 2 ? second : base)));
          assert.equal(remaining.filter(response => response.status === 200).length, 3);
          assert.equal(remaining.filter(response => response.status === 429).length, 2);
          assert(remaining.filter(response => response.status === 429).every(response => response.headers.get("x-ratelimit-scope") === "client"));
          await Promise.all(remaining.map(response => response.arrayBuffer()));
          t.diagnostic(JSON.stringify({ clientAlgorithm, routeAlgorithm, burst: 30, admitted: 2, blocked: 28, subsequentAdmitted: 3, elapsedMs: Math.round(performance.now() - started) }));
          const otherClient = await client(5, clientAlgorithm);
          assert.equal((await send(r, otherClient)).status, 200);
        }
      }
    });

    await t.test("only policy changes reset route budgets and probes share the client budget", async () => {
      const c = await client(10), r = await route({ rateLimit: 1 });
      assert.equal((await send(r, c)).status, 200);
      const edited = await call(`/api/gateway-routes/${r.routeId}`, a, "PATCH", {
        timeoutMs: 2000, name: "$newName", rateLimit: 1, windowSeconds: r.windowSeconds, algorithm: r.algorithm,
      });
      assert.equal(edited.status, 200);
      assert.equal(edited.data.revision, r.revision);
      assert.equal(edited.data.name, "$newName");
      assert.equal(edited.data._id, undefined);
      assert.equal((await send(r, c)).status, 429);
      await call(`/api/gateway-routes/${r.routeId}`, a, "PATCH", { enabled: false });
      assert.equal((await send(r, c)).status, 503);
      await call(`/api/gateway-routes/${r.routeId}`, a, "PATCH", { enabled: true, method: "POST" });
      const denied = await send(r, c);
      assert.equal(denied.status, 405);
      assert.equal(denied.headers.get("allow"), "POST");
      await call(`/api/gateway-routes/${r.routeId}`, a, "PATCH", { rateLimit: 3, method: "ANY" });
      const changed = await send(r, c);
      assert.equal(changed.status, 200);
      assert.equal(changed.headers.get("x-ratelimit-route-remaining"), "2");
      assert.equal(changed.headers.get("x-ratelimit-client-remaining"), "8");
      const probe = await fetch(`${second}/api/probe`, { headers: { "x-api-key": c.apiKey } });
      assert([200, 202].includes(probe.status));
      assert.equal(probe.headers.get("x-ratelimit-remaining"), "7");
      const { jobId } = await probe.json();
      const jobs = db.collection("jobs");
      const orphan = await nextId("jobs");
      await jobs.insertOne({
        jobId: orphan, clientId: c.clientId, adminId: c.adminId, jobType: "probe",
        payload: {}, status: "queued", retryCount: 0, createdAt: new Date(), completedAt: null,
      });
      const filter = { jobId: { $in: [jobId, orphan] }, status: "completed", completedAt: { $type: "date" } };
      const deadline = Date.now() + 12_000;
      while (await jobs.countDocuments(filter) !== 2 && Date.now() < deadline) await sleep(150);
      assert.equal(await jobs.countDocuments(filter), 2, "worker completes both enqueued and recovered jobs");
    });

    await t.test("upstream failures are bounded, recorded, and never automatically retried", async () => {
      const c = await client();
      for (const [path, status] of [["slow", 504], ["drop", 502], ["redirect", 502], ["large", 502], ["unavailable", 503]] as const) {
        const r = await route({ upstreamUrl: `${origin.origin}/v1/${path}`, timeoutMs: path === "slow" ? 100 : 5000 });
        const before = hits;
        const response = await send(r, c, { method: "POST", body: "write" });
        assert.equal(response.status, status, path);
        await response.arrayBuffer();
        assert.equal(hits, before + 1, path);
        const row = await db.collection("request_logs").findOne({ routeId: r.routeId }, { sort: { logId: -1 } });
        assert.equal(row?.responseStatus, status);
        assert(row && row.durationMs >= 0);
        const listed = (await call("/api/gateway-routes", a)).data.routes.find((item: { routeId: number }) => item.routeId === r.routeId);
        assert.equal(listed.traffic.failed, 1);
      }
      assert.deepEqual((await call("/api/gateway-routes", b)).data.routes, []);
      const history = await call(`/api/history/activity?q=orders-${tag}`, a);
      assert(history.data.rows.some((row: { responseStatus: number }) => row.responseStatus >= 500));
      const r = await route();
      await send(r, c);
      assert.equal((await call(`/api/gateway-routes/${r.routeId}`, a, "DELETE")).status, 204);
      assert.equal((await send(r, c)).status, 404);
      assert.equal(await db.collection("request_logs").countDocuments({ endpoint: `/gateway/${r.slug}`, routeId: null }), 1);
    });
  } finally {
    if (child.exitCode === null && !child.signalCode) {
      const exited = once(child, "exit");
      child.kill();
      await exited;
    }
  }
});
