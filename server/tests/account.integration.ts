import assert from "node:assert/strict";
import { test } from "node:test";
import { startTestApi, testServicesAvailable } from "./support/api.js";

test("account registration, session expiry, protected changes and revocation", {
  skip: !testServicesAvailable, timeout: 60_000,
}, async t => {
  const { db, call, base, nextId } = await startTestApi(t);
  const email = "account@example.com";
  const password = "Integration-Password!9";
  const nextPassword = "Changed-Password!8";
  const registration = { name: "QA Account", username: "qa_account", email, password, confirmPassword: password };
  const register = (patch = {}) => call("/api/auth/register", { method: "POST", body: { ...registration, ...patch } });
  const login = (email: string, password: string, remember = false) =>
    call("/api/auth/login", { method: "POST", body: { email, password, remember } });
  const me = (cookie: string) => call("/api/auth/me", { cookie });

  assert.equal((await me("")).status, 401);
  for (const invalid of [
    { username: "123456" }, { username: "ADMIN" }, { confirmPassword: "different" },
    { email: { $ne: null } }, { password: "Password123!", confirmPassword: "Password123!" },
  ]) assert.equal((await register(invalid)).status, 400);
  const attempts = await Promise.all([register(), register()]);
  assert.deepEqual(attempts.map(r => r.status).sort(), [201, 409]);
  const created = attempts.find(r => r.status === 201)!;
  const first = created.cookie;
  const { adminId } = created.data.admin;
  assert.equal(await db.collection("admins").countDocuments(), 1);
  assert.equal(await db.collection("sessions").countDocuments(), 1);
  assert.deepEqual(Object.keys(created.data.admin).sort(), [
    "adminId", "avatar", "createdAt", "email", "name", "notifications", "phone", "username",
  ]);
  const cookie = created.headers.get("set-cookie")!;
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Path=\/api/);
  assert.doesNotMatch(cookie, /Max-Age/);
  assert.equal((await me(first)).status, 200);
  assert.equal((await call("/api/auth/me", { headers: { Authorization: `Bearer ${first.slice(11)}` } })).status, 200);
  assert.equal((await register({ email: "other@example.com", username: registration.username.toUpperCase() })).status, 409);
  assert.equal((await register({ username: "qa_b", email: email.toUpperCase() })).status, 409);
  const remembered = await login(email.toUpperCase(), password, true);
  assert.equal(remembered.status, 200);
  assert.match(remembered.headers.get("set-cookie")!, /Max-Age=2592000/);
  assert.equal((await me(remembered.cookie)).data.session.remember, true);
  const expiring = await login(email, password);
  const { sessionId } = JSON.parse(Buffer.from(expiring.cookie.split(".")[1], "base64url").toString());
  await db.collection("sessions").updateOne({ adminId, sessionId }, { $set: { expiresAt: new Date(0) } });
  assert.equal((await me(expiring.cookie)).status, 401);

  const profile = { name: "Updated QA", username: "edited_qa", email: "updated@example.com", phone: "+91 12345", avatar: null };
  const edit = (changes = {}, headers = {}) => call("/api/auth/me", {
    method: "PATCH", cookie: first, body: { ...profile, ...changes }, headers,
  });
  assert.equal((await edit()).status, 403);
  assert.equal((await edit({ currentPassword: "incorrect" })).status, 403);
  assert.equal((await edit({ currentPassword: password }, { Origin: "https://untrusted.example" })).status, 403);
  assert.equal((await edit({ currentPassword: password, avatar: "bogus" })).status, 400);
  const saved = await edit({ currentPassword: password });
  assert.equal(saved.status, 200);
  assert.equal(saved.data.admin.phone, profile.phone);
  assert.equal((await me(remembered.cookie)).status, 401);
  assert.equal((await login(email, password)).status, 401);
  const notifications = { securityAlerts: false, trafficAlerts: false, productUpdates: true };
  assert.equal((await call("/api/auth/notifications", { method: "PATCH", body: notifications, cookie: first })).status, 200);
  assert.deepEqual((await me(first)).data.admin.notifications, notifications);

  const extra = await login(profile.email, password);
  const changePassword = (changes = {}) => call("/api/auth/password", {
    method: "POST", cookie: first, body: { currentPassword: password, newPassword: nextPassword, confirmPassword: nextPassword, ...changes },
  });
  assert.equal((await changePassword({ currentPassword: "wrong" })).status, 403);
  for (const changes of [
    { confirmPassword: "mismatch" }, { newPassword: password, confirmPassword: password },
    { newPassword: "Password123!", confirmPassword: "Password123!" },
  ]) assert.equal((await changePassword(changes)).status, 400);
  const [changed, overlapping] = await Promise.all([changePassword(), login(profile.email, password)]);
  assert.equal(changed.status, 200);
  assert.ok([200, 401, 409].includes(overlapping.status));
  for (const token of [first, extra.cookie, overlapping.cookie]) assert.equal((await me(token)).status, 401);
  assert.equal(await db.collection("sessions").countDocuments({ adminId }), 0);
  assert.equal((await login(profile.email, password)).status, 401);
  const fourth = await login(profile.email, nextPassword);
  assert.equal(fourth.status, 200);
  assert.equal((await call("/api/auth/logout", { method: "POST", cookie: fourth.cookie })).status, 204);
  assert.equal((await me(fourth.cookie)).status, 401);

  const final = await login(profile.email, nextPassword);
  await db.collection("reports").insertOne({
    reportId: await nextId("reports"), adminId, reportType: "qa", dateFrom: "2026-01-01", dateTo: "2026-01-01", generatedAt: new Date(),
  });
  const remove = (currentPassword: string, confirmation: string) => call("/api/auth/me", {
    method: "DELETE", cookie: final.cookie, body: { currentPassword, confirmation },
  });
  assert.equal((await remove(nextPassword, "no")).status, 400);
  assert.equal((await remove("wrong", "DELETE")).status, 403);
  assert.equal((await remove(nextPassword, "DELETE")).status, 204);
  assert.equal((await me(final.cookie)).status, 401);
  for (const collection of ["admins", "sessions", "reports"])
    assert.equal(await db.collection(collection).countDocuments({ adminId }), 0, collection);

  const malformed = await fetch(`${base}/api/auth/login`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: "{",
  });
  assert.equal(malformed.status, 400);
  assert.deepEqual(await malformed.json(), { error: "Invalid JSON." });
});
