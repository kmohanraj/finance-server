require("ts-node/register/transpile-only");
const test = require("node:test");
const assert = require("node:assert/strict");
const moment = require("moment-timezone");
const { subscriptionReadOnly, allowedWhileExpired } = require("../src/services/subscription-access");
const org = { status: "ACTIVE", plan_end: new Date("2026-12-15T00:00:00Z") };
const at = time => moment.tz(time, "Asia/Kolkata");
test("India midnight switches all organization roles to view only until renewed", () => {
  for (const role of [2, 3, 4]) {
    assert.equal(subscriptionReadOnly(role, org, at("2026-12-15 23:59:59")), false);
    assert.equal(subscriptionReadOnly(role, org, at("2026-12-16 00:00:00")), true);
    assert.equal(subscriptionReadOnly(role, { ...org, plan_end: new Date("2027-01-15") }, at("2026-12-16")), false);
    assert.equal(subscriptionReadOnly(role, { status: "EXPIRED", plan_end: null }), true);
  }
  assert.equal(subscriptionReadOnly(1, org, at("2026-12-16")), false);
});
test("allow reads and account security only", () => {
  for (const path of ["/expenses", "/customers", "/users/register", "/loans/1/collections", "/work-days", "/user/profile"]) {
    assert.equal(allowedWhileExpired("GET", path), true);
    for (const method of ["POST", "PATCH", "PUT", "DELETE"]) assert.equal(allowedWhileExpired(method, path), false);
  }
  for (const path of ["/auth/logout","/auth/mobile/unlock","/user/change-password","/user/reset-password-first-login"])
    assert.equal(allowedWhileExpired("POST", path), true);
});
