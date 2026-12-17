import { performance } from "node:perf_hooks";

const origins = (process.env.BENCH_API_URLS || "http://localhost:4000").split(",").map(value => new URL(value.trim()));
const path = process.env.BENCH_GATEWAY_PATH || "";
const key = process.env.BENCH_API_KEY;
const requests = Number(process.env.BENCH_REQUESTS || 100);
const concurrency = Number(process.env.BENCH_CONCURRENCY || 10);
const expected = process.env.BENCH_EXPECT_ALLOWED === undefined ? undefined : Number(process.env.BENCH_EXPECT_ALLOWED);
if (!key || !/^\/gateway\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[^?#]*)?(?:\?[^#]*)?$/.test(path)) throw new Error("Set BENCH_API_KEY and BENCH_GATEWAY_PATH=/gateway/YOUR_SLUG.");
if (origins.some(url => !["http:", "https:"].includes(url.protocol) || url.username || url.password || url.pathname !== "/" || url.search || url.hash)) throw new Error("BENCH_API_URLS must contain only HTTP(S) origins.");
if (!Number.isInteger(requests) || requests < 1 || requests > 10000 || !Number.isInteger(concurrency) || concurrency < 1 || concurrency > 100 || (expected !== undefined && (!Number.isInteger(expected) || expected < 0 || expected > requests))) throw new Error("Use 1–10,000 requests, 1–100 concurrent requests, and an expected count within the request count.");

let next = 0, networkErrors = 0;
const statuses = {}, latencies = [];
const started = performance.now();
await Promise.all(Array.from({ length: Math.min(concurrency, requests) }, async () => {
  while (next < requests) {
    const index = next++, start = performance.now();
    try {
      const response = await fetch(origins[index % origins.length].origin + path, { headers: { "x-api-key": key }, redirect: "manual", signal: AbortSignal.timeout(30000) });
      await response.arrayBuffer();
      statuses[response.status] = (statuses[response.status] || 0) + 1;
      latencies.push(performance.now() - start);
    } catch { networkErrors++; }
  }
}));
const elapsedMs = performance.now() - started;
latencies.sort((a, b) => a - b);
const percentile = fraction => Number((latencies[Math.max(0, Math.ceil(latencies.length * fraction) - 1)] || 0).toFixed(2));
const admitted = Object.entries(statuses).filter(([status]) => Number(status) >= 200 && Number(status) < 300).reduce((sum, [, count]) => sum + count, 0);
console.log(JSON.stringify({ timestamp: new Date().toISOString(), node: process.version, origins: origins.map(url => url.origin), path, requests, concurrency, elapsedMs: Math.round(elapsedMs), observedRequestsPerSecond: Number((requests * 1000 / elapsedMs).toFixed(2)), statuses, admitted, networkErrors, latencyMs: { p50: percentile(.5), p95: percentile(.95), p99: percentile(.99) }, ...(expected === undefined ? {} : { expectedAdmitted: expected, expectationMet: admitted === expected }) }, null, 2));
if (networkErrors || Object.keys(statuses).some(status => !(Number(status) >= 200 && Number(status) < 300) && status !== "429") || (expected !== undefined && expected !== admitted)) process.exitCode = 1;
