require("ts-node/register/transpile-only");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcrypt");
const { featuresFor, validFeatures, scheduleAllowed } = require("../src/services/plan-features");
const { createBrowserSession, sessionCookieName } = require("../src/utils/browser-session");

// Use isolated fixtures. No database or session writes.
const admin = { id: 1, email: "admin@example.test", role_id: 1, password: bcrypt.hashSync("test-password", 4) };
let actor = admin;
let writes = 0;
const db = { users: { findMany: async () => [admin], findFirst: async () => actor } };
function stub(path, exports) {
  const filename = require.resolve(path);
  require.cache[filename] = { filename, loaded: true, exports };
}
stub("../src/app", { PrismaDBClient: db });
stub("../src/utils/logger", { info() {}, error() {}, loginRecords: { info() {} } });
stub("../src/repository/users.repository", { update: async () => ++writes });
stub("../src/utils/env-vars", { token: { accessTokenExpiry: "1h" } });
let plan = { id: 1, name: "Basic", tier: "BASIC", price: 299, yearly_price: 2999, features: null };
stub("../src/repository/subscription.repository", {
  findById: async () => plan, getAll: async () => [plan],
  update: async data => (plan = { ...plan, ...data }),
});
const users = require("../src/services/users.service");
const subscriptions = require("../src/services/subscription.service");
const authenticate = require("../src/middleware/Authorization/verifyToken").default;

async function access(native, path) {
  const token = createBrowserSession(actor.id, Date.now() + 60000);
  const headers = native ? { Authorization: "Bearer " + token, "X-Finserv-Client": "native" } : {};
  const req = { path, get: key => headers[key], cookies: native ? {} : { [sessionCookieName]: token } };
  let status;
  const res = { status(code) { status = code; return this; }, json() {} };
  await authenticate(req, res, () => { status = 200; });
  return status;
}

test("web Super Admin signs in, native login cannot rotate the session or resume it", async () => {
  const web = await users.login(admin.email, "test-password");
  assert.equal(web.status, 200);
  assert.equal(writes, 1);
  const mobile = await users.login(admin.email, "test-password", true);
  assert.equal(mobile.status, 403);
  assert.equal(mobile.sessionId, undefined);
  assert.equal(writes, 1);
  assert.equal(await access(true, "/auth/mobile/unlock"), 401);
  assert.equal(await access(false, "/subscription-plans"), 200);
});

test("plan defaults, dependencies and schedules", () => {
  for (const tier of ["BASIC", "STANDARD", "PREMIUM", "ENTERPRISE"]) {
    const f = featuresFor({ tier });
    assert.ok(validFeatures(f));
    assert.equal(f.settlement, tier !== "BASIC");
    assert.equal(f.auditExport, ["PREMIUM", "ENTERPRISE"].includes(tier));
    assert.equal(validFeatures({ ...f, recovery: true, settlement: false }), false);
    assert.equal(validFeatures({ ...f, reports: false, employeeReports: true }), false);
    assert.equal(validFeatures({ ...f, daily: false, monthly: false, weekly: false }), false);
    assert.equal(scheduleAllowed({ ...f, weekly: false }, 2), false);
  }
});

test("plan round trip, invalid settings rejected, current plan checked on existing sessions", async () => {
  const flags = { ...featuresFor(plan), expenses: false, map: true, reports: false };
  assert.equal((await subscriptions.update({ features: { ...flags, map: "false" } }, 1)).status, 400);
  assert.equal((await subscriptions.update({ features: { ...flags, role_id: 1 } }, 1)).status, 400);
  assert.equal((await subscriptions.update({ features: flags }, 1)).status, 200);
  assert.deepEqual((await subscriptions.getAll()).message[0].features, flags);
  actor = { id: 2, role_id: 2, org_id: 1, organizations: { subscription_plans: plan } };
  assert.equal(await access(true, "/expenses/5/review"), 403);
  assert.equal(await access(false, "/reports/loans"), 403);
  assert.equal(await access(true, "/customers"), 200);
});
