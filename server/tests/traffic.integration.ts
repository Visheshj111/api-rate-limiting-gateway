import assert from "node:assert/strict";
import { test } from "node:test";
import { startTestApi, testServicesAvailable } from "./support/api.js";

test("MongoDB reports keep decisions, filters and job history scoped to their owner", {
  skip: !testServicesAvailable,
  timeout: 60_000,
}, async t => {
  const { call, db } = await startTestApi(t);
  const password = "Traffic-Verification!9";

  async function register(username: string) {
    const result = await call("/api/auth/register", {
      method: "POST",
      body: { name: username, username, email: username + "@example.com", password, confirmPassword: password },
    });
    assert.equal(result.status, 201);
    return result.cookie;
  }

  const owner = await register("traffic_owner");
  const other = await register("traffic_other");
  const created = await call("/api/clients", {
    method: "POST",
    cookie: owner,
    body: { name: "Checkout [EU]", tier: "pro", rateLimit: 1, windowSeconds: 60, algorithm: "sliding_window" },
  });
  assert.equal(created.status, 201);

  const headers = { "x-api-key": created.data.apiKey };
  const admitted = await call("/api/probe", { headers });
  assert.equal(admitted.status, 200);
  assert.equal((await call("/api/probe", { headers })).status, 429);

  const activity = await call("/api/history/activity?q=%5B&status=blocked&algorithm=sliding_window&period=24h", { cookie: owner });
  assert.equal(activity.status, 200);
  assert.equal(activity.data.total, 1);
  assert.deepEqual(activity.data.counts, { blocked: 1 });
  assert.equal(activity.data.rows[0].clientName, "Checkout [EU]");
  assert.equal(activity.data.rows[0].status, "blocked");
  assert.equal(await call("/api/history/activity", { cookie: other }).then(result => result.data.total), 0);

  const totals = await call("/api/reports/stats", { cookie: owner });
  assert.deepEqual(totals.data, { allowed: 1, blocked: 1 });
  const perClient = await call("/api/reports/per-client", { cookie: owner });
  assert.deepEqual(perClient.data, [{ clientId: created.data.clientId, name: "Checkout [EU]", allowed: 1, blocked: 1 }]);
  const timeseries = await call("/api/reports/timeseries", { cookie: owner });
  assert.equal(timeseries.status, 200);
  assert.equal(timeseries.data.reduce((total: number, bin: { allowed: number; blocked: number }) =>
    total + bin.allowed + bin.blocked, 0), 2);
  const history = await call("/api/history/jobs?q=" + admitted.data.jobId, { cookie: owner });
  assert.equal(history.status, 200);
  assert.equal(history.data.rows[0].jobId, admitted.data.jobId);
  assert.equal(await call("/api/history/jobs", { cookie: other }).then(result => result.data.total), 0);

  await t.test("deleting one account preserves the other account's existing traffic and access", async () => {
    const survivor = await call("/api/clients", {
      method: "POST",
      cookie: other,
      body: { name: "Surviving client", tier: "pro", rateLimit: 5, windowSeconds: 60 },
    });
    assert.equal(survivor.status, 201);
    const clientId = survivor.data.clientId;
    const survivorHeaders = { "x-api-key": survivor.data.apiKey };
    const probe = await call("/api/probe", { headers: survivorHeaders });
    assert.equal(probe.status, 200);

    const savedLog = await db.collection("request_logs").findOne({ clientId });
    const savedJob = await db.collection("jobs").findOne({ clientId, jobId: probe.data.jobId });
    assert.ok(savedLog);
    assert.ok(savedJob);

    const removed = await call("/api/auth/me", {
      method: "DELETE",
      cookie: owner,
      body: { currentPassword: password, confirmation: "DELETE" },
    });
    assert.equal(removed.status, 204);
    const deletedClient = { clientId: created.data.clientId };
    for (const collection of ["clients", "request_logs", "jobs"]) {
      assert.equal(await db.collection(collection).countDocuments(deletedClient), 0, collection);
    }

    assert.ok(await db.collection("clients").findOne({ clientId }));
    assert.ok(await db.collection("request_logs").findOne({ _id: savedLog._id, clientId }));
    assert.ok(await db.collection("jobs").findOne({ _id: savedJob._id, clientId }));
    assert.equal((await call("/api/auth/me", { cookie: owner })).status, 401);
    assert.equal((await call("/api/probe", { headers })).status, 401);
    assert.equal((await call("/api/auth/me", { cookie: other })).status, 200);
    assert.equal((await call("/api/probe", { headers: survivorHeaders })).status, 200);
  });
});
