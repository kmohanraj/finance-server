require("ts-node/register/transpile-only");
const test = require("node:test");
const assert = require("node:assert/strict");
const moment = require("moment-timezone");
const {
  defaults,
  validSettings,
  publicSettings,
} = require("../src/services/application-settings");
const { subscriptionReadOnly } = require("../src/services/subscription-access");
const { cleanupWindow } = require("../src/services/announcement-cleanup");

test("settings reject malformed policies and unknown configuration keys", () => {
  assert.equal(validSettings(defaults), true);
  for (const change of [
    { appName: " " },
    { language: "other" },
    { passwordLength: 7 },
    { loginAttempts: 0 },
    { sessionMinutes: 1 },
    { dashboardDays: 14 },
    { urgentDays: 7 },
    { graceDays: -1 },
    { maintenance: "false" },
    { retentionDays: 0 },
    { globalLimit: 1.5 },
    { teamLimit: 0 },
    { supportEmail: "bad" },
    { supportPhone: "bad" },
    { logo: "http://invalid" },
    { token: "test" },
  ])
    assert.equal(validSettings({ ...defaults, ...change }), false);
});
test("public branding never includes security settings or inactive maintenance notices", () => {
  const data = publicSettings(defaults);
  assert.deepEqual(Object.keys(data).sort(), [
    "appName",
    "language",
    "logo",
    "maintenance",
    "maintenanceMessage",
    "supportEmail",
    "supportPhone",
  ]);
  assert.equal(data.maintenanceMessage, "");
  assert.equal(
    publicSettings({ ...defaults, maintenance: true }).maintenanceMessage,
    defaults.maintenanceMessage,
  );
});
test("grace days extend through the last day in India, and never block a Super Admin", () => {
  const org = { status: "ACTIVE", plan_end: new Date("2026-12-15T00:00:00Z") };
  const date = (s) => moment.tz(s, "Asia/Kolkata");
  assert.equal(
    subscriptionReadOnly(2, org, date("2026-12-22 23:59"), 7),
    false,
  );
  assert.equal(subscriptionReadOnly(2, org, date("2026-12-23 00:00"), 7), true);
  assert.equal(
    subscriptionReadOnly(1, org, date("2026-12-23 00:00"), 7),
    false,
  );
});
test("configured announcement retention controls the scheduled deletion boundary", () => {
  const { scheduled, cutoff } = cleanupWindow(new Date(), 30);
  assert.equal(+scheduled - +cutoff, 30 * 86400000);
});
