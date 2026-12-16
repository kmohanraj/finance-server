const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { settings, run, businessDate } = require("./backup-worker.cjs");
test("opt-in only and India date boundary", () => {
  assert.equal(settings({}), null);
  assert.throws(() => settings({ BACKUP_ENABLED: "true" }));
  assert.equal(businessDate(new Date("2026-12-31T18:30:00Z")), "2027-01-01");
});
test("encrypted upload verification, one run per date, alerts and failures", async (t) => {
  const state = fs.mkdtempSync(path.join(os.tmpdir(), "finserv-worker-"));
  t.after(() => fs.rmSync(state, { recursive: true, force: true }));
  const c = {
    state,
    region: "ap-south-1",
    bucket: "test",
    prefix: "finserv",
    kms: "test-key",
    topic: "test"
  };
  const file = path.join(state, "test.sql.gz.enc");
  fs.writeFileSync(file, crypto.randomBytes(60));
  let uploads = 0,
    alerts = 0,
    checksum;
  const clients = {
    archive: async () => file,
    s3: {
      send: async (cmd) => {
        const i = cmd.input;
        if (i.Body) {
          uploads++;
          assert.equal(i.IfNoneMatch, "*");
          const hash = crypto.createHash("sha256");
          for await (const part of i.Body) hash.update(part);
          checksum = hash.digest("base64");
          assert.equal(checksum, i.ChecksumSHA256);
        } else
          return {
            ContentLength: 60,
            ChecksumSHA256: checksum,
            SSEKMSKeyId: c.kms,
            ServerSideEncryption: "aws:kms"
          };
      }
    },
    sns: {
      send: async (cmd) => {
        alerts++;
        assert.ok(!cmd.input.Message.includes(state));
      }
    }
  };
  const date = new Date("2026-01-01T09:30:00Z");
  const results = await Promise.all([
    run(c, clients, date),
    run(c, clients, date)
  ]);
  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(results.find(Boolean).status, "Verified");
  assert.equal(uploads, 1);
  const bad = await run(
    c,
    {
      ...clients,
      s3: {
        send: async (cmd) => {
          if (cmd.input.Body) await cmd.input.Body.toArray();
          return {};
        }
      }
    },
    new Date("2026-01-02")
  );
  assert.equal(bad.status, "Failed");
  assert.equal(bad.stage, "Upload");
  assert.equal(alerts, 2);
  const offline = await run(
    c,
    {
      ...clients,
      archive: async () => {
        throw Error("private");
      },
      sns: {
        send: async () => {
          throw Error("private");
        }
      }
    },
    new Date("2026-01-03")
  );
  assert.equal(offline.notice, "Failed");
  assert.equal(offline.stage, "Archive");
  assert.ok(!JSON.stringify(offline).includes("private"));
});
