require("ts-node/register/transpile-only");
const test = require("node:test");
const assert = require("node:assert/strict");
const { cleanupWindow, cleanAnnouncements } = require("../src/services/announcement-cleanup");

test("startup catches up only through the most recent 2 AM India time", () => {
  const before = cleanupWindow(new Date("2026-12-16T01:59:59.999+05:30"));
  const at = cleanupWindow(new Date("2026-12-16T02:00:00+05:30"));
  assert.equal(before.next.toISOString(), "2026-12-15T20:30:00.000Z");
  assert.deepEqual(before.next, at.scheduled);
  assert.equal(at.cutoff.toISOString(), "2026-12-08T20:30:00.000Z");
  assert.equal(at.next.toISOString(), "2026-12-16T20:30:00.000Z");
});

test("only announcements hidden for seven days are eligible", async () => {
  const { cutoff } = cleanupWindow(new Date("2026-12-16T02:00:00+05:30"));
  const recent = new Date(cutoff.getTime() + 1);
  const rows = [
    { expires_at: cutoff }, { withdrawn_at: cutoff, expires_at: recent },
    { expires_at: recent }, { withdrawn_at: recent }, { expires_at: null, withdrawn_at: null }
  ];
  const db = { announcements: { deleteMany({where}) {
    return rows.filter(row => where.OR.some(condition => {
      const [field, filter] = Object.entries(condition)[0];
      return row[field] != null && row[field] <= filter.lte;
    }));
  } } };
  assert.deepEqual(await cleanAnnouncements(db, cutoff), rows.slice(0, 2));
});
