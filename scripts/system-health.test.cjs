require("ts-node/register/transpile-only");
const test = require("node:test");
const assert = require("node:assert/strict");
const { createTrafficMonitor, systemSnapshot } = require("../src/services/system-health");

test("traffic expires after five minutes and separates 4xx and 5xx", () => {
  const monitor = createTrafficMonitor();
  monitor.record(500, 900, 0);
  monitor.record(201, 15, 1);
  monitor.record(404, 30, 240);
  monitor.record(503, 45, 299);
  const data = monitor.snapshot(300);
  assert.deepEqual(data.minutes.map(m => m.requests), [1,0,0,1,1]);
  assert.deepEqual([data.requests,data.clientErrors,data.serverErrors,data.averageMs], [3,1,1,30]);
  assert.equal(monitor.snapshot(600).averageMs, null);
  monitor.record(200, 5, 601);
  assert.equal(monitor.snapshot(601).requests, 1);
});

test("failed database checks expose no driver information", async () => {
  const failed = await systemSnapshot(async () => { throw Error("private database information"); });
  assert.equal(failed.databaseMs, null);
  assert.ok(!JSON.stringify(failed).includes("private"));
  const ok = await systemSnapshot(async () => 1);
  assert.ok(Number.isFinite(ok.databaseMs));
  assert.ok(ok.server.processBytes > 0);
});
